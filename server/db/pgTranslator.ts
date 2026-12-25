import { TABLES_WITHOUT_ID } from './schema.ts';

/**
 * Converts SQLite-style parameterized SQL (? placeholders, INSERT OR IGNORE, datetime('now'))
 * to standard PostgreSQL SQL ($1, $2, ..., ON CONFLICT DO NOTHING, RETURNING id) while
 * leaving string literals intact.
 */
export function translateSqliteToPostgres(sqlInput: string): string {
  let out = '';
  let paramIndex = 0;
  let i = 0;
  const len = sqlInput.length;

  // Outside string literals we normalize SQLite idioms cleanly
  const segments: Array<{ isLiteral: boolean; text: string }> = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;

  while (i < len) {
    const ch = sqlInput[i];
    if (!inDouble && ch === "'") {
      if (!inSingle) {
        if (current) segments.push({ isLiteral: false, text: current });
        current = ch;
        inSingle = true;
      } else if (sqlInput[i + 1] === "'") {
        current += "''";
        i += 2;
        continue;
      } else {
        current += ch;
        segments.push({ isLiteral: true, text: current });
        current = '';
        inSingle = false;
      }
      i += 1;
      continue;
    }
    if (!inSingle && ch === '"') {
      if (!inDouble) {
        if (current) segments.push({ isLiteral: false, text: current });
        current = ch;
        inDouble = true;
      } else if (sqlInput[i + 1] === '"') {
        current += '""';
        i += 2;
        continue;
      } else {
        current += ch;
        segments.push({ isLiteral: true, text: current });
        current = '';
        inDouble = false;
      }
      i += 1;
      continue;
    }
    current += ch;
    i += 1;
  }
  if (current) {
    segments.push({ isLiteral: inSingle || inDouble, text: current });
  }

  // First pass on joined non-literal markers: handle datetime('now', ...) across literal boundaries
  let combined = '';
  for (let idx = 0; idx < segments.length; idx += 1) {
    const seg = segments[idx];
    if (!seg.isLiteral) {
      let txt = seg.text;

      // Replace INSERT OR IGNORE INTO with INSERT INTO (append ON CONFLICT DO NOTHING at end if missing)
      // Handled at outer query level as well.
      let replaced = '';
      for (let j = 0; j < txt.length; j += 1) {
        if (txt[j] === '?') {
          paramIndex += 1;
          replaced += `$${paramIndex}`;
        } else {
          replaced += txt[j];
        }
      }
      txt = replaced;

      // Check for trailing `datetime(` right before `'now'` literal
      const nextSeg = segments[idx + 1];
      if (nextSeg && nextSeg.isLiteral && /\bdatetime\s*\(\s*$/i.test(txt) && nextSeg.text === "'now'") {
        const afterNext = segments[idx + 2];
        // Case 1: datetime('now')
        if (afterNext && !afterNext.isLiteral && /^\s*\)/.test(afterNext.text)) {
          txt = txt.replace(/\bdatetime\s*\(\s*$/i, "to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')");
          afterNext.text = afterNext.text.replace(/^\s*\)/, '');
          idx += 1; // skip 'now'
          combined += txt;
          continue;
        }
        // Case 2: datetime('now', '+30 days') or similar offset
        const offsetSeg = segments[idx + 3];
        const closeSeg = segments[idx + 4];
        if (
          afterNext &&
          !afterNext.isLiteral &&
          /^\s*,\s*$/.test(afterNext.text) &&
          offsetSeg?.isLiteral &&
          closeSeg &&
          !closeSeg.isLiteral &&
          /^\s*\)/.test(closeSeg.text)
        ) {
          const offsetVal = offsetSeg.text.slice(1, -1).replace(/^\+/, '').trim();
          txt = txt.replace(
            /\bdatetime\s*\(\s*$/i,
            `to_char((CURRENT_TIMESTAMP + INTERVAL '${offsetVal}') AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')`
          );
          closeSeg.text = closeSeg.text.replace(/^\s*\)/, '');
          idx += 3; // skip 'now', ',', offset
          combined += txt;
          continue;
        }
      }

      // Check for trailing `date(` right before `'now'` literal
      const nextDateSeg = segments[idx + 1];
      if (nextDateSeg && nextDateSeg.isLiteral && /\bdate\s*\(\s*$/i.test(txt) && nextDateSeg.text === "'now'") {
        const afterNextDate = segments[idx + 2];
        if (afterNextDate && !afterNextDate.isLiteral && /^\s*\)/.test(afterNextDate.text)) {
          txt = txt.replace(/\bdate\s*\(\s*$/i, 'CURRENT_DATE');
          afterNextDate.text = afterNextDate.text.replace(/^\s*\)/, '');
          idx += 1;
          combined += txt;
          continue;
        }
      }

      combined += txt;
    } else {
      combined += seg.text;
    }
  }

  out = combined.trim();

  // Convert INSERT OR IGNORE INTO <table> ... -> INSERT INTO <table> ... ON CONFLICT DO NOTHING
  if (/^\s*INSERT\s+OR\s+IGNORE\s+INTO\b/i.test(out)) {
    out = out.replace(/^\s*INSERT\s+OR\s+IGNORE\s+INTO\b/i, 'INSERT INTO');
    if (!/\bON\s+CONFLICT\b/i.test(out)) {
      out = `${out} ON CONFLICT DO NOTHING`;
    }
  }

  return out;
}

/**
 * Adds `RETURNING id` to INSERT statements targeting tables that have a serial `id` primary key
 * so `lastInsertRowid` behaves identically to SQLite `better-sqlite3`.
 */
export function maybeAppendReturningId(pgSql: string): { sql: string; hasReturningId: boolean } {
  const trimmed = pgSql.trim().replace(/;+$/, '');
  if (!/^INSERT\s+INTO\s+/i.test(trimmed)) {
    return { sql: trimmed, hasReturningId: false };
  }
  if (/\bRETURNING\b/i.test(trimmed)) {
    return { sql: trimmed, hasReturningId: true };
  }
  const match = trimmed.match(/^INSERT\s+INTO\s+"?([a-zA-Z0-9_]+)"?/i);
  const tableName = match?.[1]?.toLowerCase() ?? '';
  if (!tableName || TABLES_WITHOUT_ID.has(tableName)) {
    return { sql: trimmed, hasReturningId: false };
  }
  return { sql: `${trimmed} RETURNING id`, hasReturningId: true };
}
