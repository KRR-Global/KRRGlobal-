import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { BACKUPS_DIR, db, getDatabaseAdapter } from '../db.ts';
import { ALL_TABLES_IN_FK_ORDER } from '../db/schema.ts';
import {
  ensureSupabaseBucket,
  getSupabaseAdminClient,
  isStrictCloudStorageRequired,
  isSupabaseConfigured,
} from './storageService.ts';

export interface CloudBackupRecord {
  id: number;
  backup_id: string;
  backup_type: string;
  storage_provider: string;
  storage_bucket: string;
  object_key: string;
  checksum_sha256: string;
  size_bytes: number;
  tables_count: number;
  total_rows: number;
  status: string;
  notes: string;
  triggered_by: number | null;
  created_at: string;
}

function quoteIdent(ident: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(ident)) {
    throw new Error(`Invalid SQL identifier: ${ident}`);
  }
  return `"${ident}"`;
}

export async function createVerifiedSnapshotBackup(params: {
  triggeredByUserId: number | null;
  notes?: string;
  backupType?: 'FULL_SNAPSHOT' | 'PRE_MIGRATION' | 'SCHEDULED';
}): Promise<CloudBackupRecord> {
  const backupId = `bkp_${new Date().toISOString().replace(/[:.]/g, '-')}_${crypto
    .randomBytes(3)
    .toString('hex')}`;
  const adapter = getDatabaseAdapter();

  const tablesData: Record<string, unknown[]> = {};
  let totalRows = 0;
  let tablesCount = 0;

  for (const table of ALL_TABLES_IN_FK_ORDER) {
    try {
      // Never dump raw active password hashes? Actually full backup snapshot must preserve recoverable state,
      // and access is strictly restricted to authenticated platform_super_admin.
      const rows = await adapter
        .prepare(`SELECT * FROM ${quoteIdent(table)}`)
        .all<Record<string, unknown>>();
      tablesData[table] = rows;
      totalRows += rows.length;
      tablesCount += 1;
    } catch {
      // skip table if absent in older dev SQLite state
    }
  }

  const payload = {
    backupId,
    createdAt: new Date().toISOString(),
    driver: adapter.driver,
    tablesCount,
    totalRows,
    tables: tablesData,
  };

  const jsonBuffer = Buffer.from(JSON.stringify(payload, null, 2), 'utf8');
  const checksumSha256 = crypto.createHash('sha256').update(jsonBuffer).digest('hex');
  const objectKey = `snapshots/${backupId}.json`;

  const strictCloud = isStrictCloudStorageRequired();
  let storageProvider: 'SUPABASE' | 'LOCAL_PRIVATE' = 'LOCAL_PRIVATE';
  let status = 'VERIFIED';

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdminClient()!;
    await ensureSupabaseBucket(supabase, 'system-backups', false);
    const { error: upErr } = await supabase.storage
      .from('system-backups')
      .upload(objectKey, jsonBuffer, {
        contentType: 'application/json',
        upsert: true,
      });
    if (upErr) {
      throw new Error(`Failed to upload backup snapshot to Supabase: ${upErr.message}`);
    }
    // Verify read-back checksum before marking VERIFIED
    const { data: dlData, error: dlErr } = await supabase.storage
      .from('system-backups')
      .download(objectKey);
    if (dlErr || !dlData) {
      status = 'FAILED_VERIFICATION';
      throw new Error(`Backup uploaded to Supabase but verification read-back failed: ${dlErr?.message}`);
    }
    const dlBuf = Buffer.from(await dlData.arrayBuffer());
    const dlHash = crypto.createHash('sha256').update(dlBuf).digest('hex');
    if (dlHash !== checksumSha256) {
      status = 'FAILED_VERIFICATION';
      throw new Error('Backup checksum mismatch on Supabase verification read-back.');
    }
    storageProvider = 'SUPABASE';
  } else if (strictCloud) {
    throw new Error(
      'Supabase Storage credentials (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) are required to create verified cloud backups in production.'
    );
  }

  // Write local verified copy only outside strict cloud production mode
  if (!strictCloud) {
    try {
      if (!fs.existsSync(BACKUPS_DIR)) {
        fs.mkdirSync(BACKUPS_DIR, { recursive: true });
      }
      const localFile = path.join(BACKUPS_DIR, `${backupId}.json`);
      fs.writeFileSync(localFile, jsonBuffer);
      const readBackHash = crypto.createHash('sha256').update(fs.readFileSync(localFile)).digest('hex');
      if (readBackHash !== checksumSha256) {
        throw new Error('Local backup checksum verification failed.');
      }
    } catch (err) {
      if (storageProvider === 'LOCAL_PRIVATE') {
        throw err;
      }
    }
  }

  const res = await db
    .prepare(
      `INSERT INTO cloud_backup_records (
        backup_id, backup_type, storage_provider, storage_bucket, object_key,
        checksum_sha256, size_bytes, tables_count, total_rows, status, notes, triggered_by
      ) VALUES (?, ?, ?, 'system-backups', ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      backupId,
      params.backupType || 'FULL_SNAPSHOT',
      storageProvider,
      objectKey,
      checksumSha256,
      jsonBuffer.length,
      tablesCount,
      totalRows,
      status,
      params.notes || 'Administrator triggered verified snapshot',
      params.triggeredByUserId
    );

  const row = await db
    .prepare(`SELECT * FROM cloud_backup_records WHERE id = ?`)
    .get<CloudBackupRecord>(res.lastInsertRowid);
  if (!row) {
    throw new Error('Failed to record cloud backup entry.');
  }
  return row;
}

export async function listCloudBackups(limit = 30): Promise<CloudBackupRecord[]> {
  return db
    .prepare(`SELECT * FROM cloud_backup_records ORDER BY id DESC LIMIT ?`)
    .all<CloudBackupRecord>(limit);
}

export async function readBackupSnapshotBuffer(backupId: string): Promise<{
  record: CloudBackupRecord;
  buffer: Buffer;
}> {
  const record = await db
    .prepare(`SELECT * FROM cloud_backup_records WHERE backup_id = ?`)
    .get<CloudBackupRecord>(backupId);
  if (!record) {
    throw new Error('Backup record not found.');
  }

  if (record.storage_provider === 'SUPABASE') {
    if (!isSupabaseConfigured()) {
      throw new Error('Supabase Storage credentials missing to download backup snapshot.');
    }
    const supabase = getSupabaseAdminClient()!;
    const { data, error } = await supabase.storage
      .from(record.storage_bucket)
      .download(record.object_key);
    if (error || !data) {
      throw new Error(`Failed to download backup snapshot from Supabase: ${error?.message || 'empty payload'}`);
    }
    return { record, buffer: Buffer.from(await data.arrayBuffer()) };
  }

  if (isStrictCloudStorageRequired()) {
    throw new Error('Legacy local disk backups are unavailable in strict cloud production mode.');
  }

  const localPath = path.join(BACKUPS_DIR, `${path.basename(backupId)}.json`);
  if (fs.existsSync(localPath)) {
    return { record, buffer: fs.readFileSync(localPath) };
  }

  throw new Error('Backup snapshot file is unavailable on local or cloud storage.');
}
