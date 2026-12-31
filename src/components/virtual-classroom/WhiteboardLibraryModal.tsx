import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  PenTool,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { apiJson, getAuthToken, openBlobDocument } from '../../api';
import type { WhiteboardLibraryItem } from './types';

interface WhiteboardLibraryModalProps {
  language: 'en' | 'fr';
  isTeacherOrAdmin: boolean;
  onClose: () => void;
  onOpenBoard: (classroomId: number, boardTitle: string) => void;
}

export const WhiteboardLibraryModal: React.FC<WhiteboardLibraryModalProps> = ({
  language,
  isTeacherOrAdmin,
  onClose,
  onOpenBoard,
}) => {
  const isFr = language === 'fr';
  const [boards, setBoards] = useState<WhiteboardLibraryItem[]>([]);
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadBoards = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (showArchived) qs.set('archived', '1');
      const res = await apiJson<{ boards: WhiteboardLibraryItem[] }>(
        `/api/virtual-classrooms/whiteboards/library?${qs.toString()}`
      );
      setBoards(res.boards || []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [search, showArchived]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadBoards(), 200);
    return () => window.clearTimeout(t);
  }, [loadBoards]);

  const handleTogglePublish = async (board: WhiteboardLibraryItem) => {
    setBusyId(board.classroom_id);
    try {
      await apiJson(`/api/virtual-classrooms/${board.classroom_id}/whiteboard/meta`, {
        method: 'PATCH',
        body: JSON.stringify({ is_published_to_students: !board.is_published_to_students }),
      });
      await loadBoards();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleArchive = async (board: WhiteboardLibraryItem) => {
    setBusyId(board.classroom_id);
    try {
      await apiJson(`/api/virtual-classrooms/${board.classroom_id}/whiteboard/meta`, {
        method: 'PATCH',
        body: JSON.stringify({ is_archived: !board.is_archived }),
      });
      await loadBoards();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (board: WhiteboardLibraryItem) => {
    setBusyId(board.classroom_id);
    try {
      await apiJson(`/api/virtual-classrooms/${board.classroom_id}/whiteboard/duplicate`, {
        method: 'POST',
        body: JSON.stringify({ title: `${board.title} (Copy)` }),
      });
      await loadBoards();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadPdf = async (board: WhiteboardLibraryItem) => {
    setBusyId(board.classroom_id);
    try {
      const token = getAuthToken() || '';
      const res = await fetch(`/api/virtual-classrooms/${board.classroom_id}/whiteboard/export-pdf`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ title: board.title }),
      });
      if (!res.ok) throw new Error('Unable to export PDF.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      openBlobDocument(url, `${board.title.replace(/[^a-z0-9_-]+/gi, '-')}.pdf`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="w-full max-w-4xl max-h-[86vh] flex flex-col rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <PenTool className="w-5 h-5 text-emerald-700" />
              {isFr ? 'Bibliothèque des Tableaux Blancs' : 'Saved Whiteboards Library'}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {isTeacherOrAdmin
                ? (isFr ? 'Rouvrir, dupliquer, publier aux élèves ou exporter en PDF.' : 'Reopen, duplicate, publish to students, archive, or export to PDF.')
                : (isFr ? 'Notes de tableau publiées par vos enseignants.' : 'Published lesson whiteboards shared by your teachers.')}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-lg hover:bg-slate-200 text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-5 py-3 border-b border-slate-100">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isFr ? 'Rechercher par titre, classe, matière...' : 'Search by title, class, subject, or teacher...'}
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs"
            />
          </div>
          {isTeacherOrAdmin && (
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`px-3 py-2 rounded-lg text-xs font-semibold border ${
                showArchived
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-white border-slate-300 text-slate-700'
              }`}
            >
              <Archive className="w-3.5 h-3.5 inline mr-1" />
              {showArchived ? (isFr ? 'Archivés' : 'Showing Archived') : (isFr ? 'Voir archivés' : 'Show Archived')}
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadBoards()}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5 inline mr-1" />
            {isFr ? 'Actualiser' : 'Refresh'}
          </button>
        </div>

        {error && (
          <div className="mx-5 mt-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-800">
            {error}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <p className="text-center text-sm text-slate-500 py-8">{isFr ? 'Chargement...' : 'Loading whiteboards...'}</p>
          ) : boards.length === 0 ? (
            <div className="text-center py-12 text-slate-500 space-y-2">
              <PenTool className="w-10 h-10 mx-auto text-slate-300" />
              <p className="text-sm font-semibold">{isFr ? 'Aucun tableau blanc trouvé' : 'No saved whiteboards found'}</p>
              <p className="text-xs">
                {isTeacherOrAdmin
                  ? (isFr ? 'Les tableaux sont automatiquement sauvegardés depuis chaque classe virtuelle.' : 'Whiteboards save automatically inside every virtual classroom.')
                  : (isFr ? 'Aucun tableau publié pour votre classe pour le moment.' : 'Your teachers have not published any lesson boards yet.')}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {boards.map((b) => (
                <div key={b.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="font-bold text-sm text-slate-900 truncate">{b.title}</h4>
                      <p className="text-[11px] text-slate-600 truncate">
                        {b.class_name || b.education_level_code}
                        {b.subject_name ? ` · ${b.subject_name}` : ''}
                        {b.teacher_name ? ` · ${b.teacher_name}` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {b.page_count} {b.page_count === 1 ? 'page' : 'pages'} · v{b.version}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                    <span>{b.term_label || 'Term 1'}</span>
                    <span>·</span>
                    <span>{b.is_published_to_students ? (isFr ? 'Publié aux élèves' : 'Published to students') : (isFr ? 'Privé (enseignant)' : 'Teacher only')}</span>
                    <span>·</span>
                    <span>{String(b.last_saved_at || b.updated_at || '').slice(0, 16)}</span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => onOpenBoard(b.classroom_id, b.title)}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {isTeacherOrAdmin ? (isFr ? 'Ouvrir' : 'Open Board') : (isFr ? 'Consulter' : 'View Board')}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === b.classroom_id}
                      onClick={() => void handleDownloadPdf(b)}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" /> PDF
                    </button>
                    {isTeacherOrAdmin && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === b.classroom_id}
                          onClick={() => void handleTogglePublish(b)}
                          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                            b.is_published_to_students
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                              : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                          }`}
                          title="Toggle student visibility"
                        >
                          {b.is_published_to_students ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          {b.is_published_to_students ? (isFr ? 'Publié' : 'Published') : (isFr ? 'Publier' : 'Publish')}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === b.classroom_id}
                          onClick={() => void handleDuplicate(b)}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold"
                          title="Duplicate board"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === b.classroom_id}
                          onClick={() => void handleToggleArchive(b)}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold"
                          title={b.is_archived ? 'Restore board' : 'Archive board'}
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
