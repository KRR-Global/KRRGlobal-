import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, CheckCircle2, ShieldCheck, Video } from 'lucide-react';
import { apiJson } from '../../api';

interface ParentChildItem {
  student_id: number;
  user_id: number;
  full_name: string;
  class_name: string;
  recording_consent: number;
  live_video_consent: number;
}

interface ParentClassItem {
  id: number;
  title: string;
  education_level_code: string;
  status: string;
  scheduled_start: string;
  class_name: string;
  subject_name: string;
  teacher_name: string;
  assignments_count: number;
}

interface ParentAttendanceItem {
  classroom_id: number;
  user_id: number;
  attendance_status: string;
  total_duration_seconds: number;
}

export const ParentVirtualClassroomPanel: React.FC<{ language: 'en' | 'fr' }> = ({ language }) => {
  const isFr = language === 'fr';
  const [children, setChildren] = useState<ParentChildItem[]>([]);
  const [classrooms, setClassrooms] = useState<ParentClassItem[]>([]);
  const [attendance, setAttendance] = useState<ParentAttendanceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const res = await apiJson<{
        children: ParentChildItem[];
        classrooms: ParentClassItem[];
        attendance: ParentAttendanceItem[];
      }>('/api/parent/virtual-classrooms');
      setChildren(res.children || []);
      setClassrooms(res.classrooms || []);
      setAttendance(res.attendance || []);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const updateConsent = async (child: ParentChildItem, field: 'recording_consent' | 'live_video_consent', val: boolean) => {
    setMsg('');
    setErr('');
    try {
      await apiJson(`/api/parent/virtual-classrooms/consent/${child.user_id}`, {
        method: 'PUT',
        body: JSON.stringify({
          recording_consent: field === 'recording_consent' ? val : Boolean(child.recording_consent),
          live_video_consent: field === 'live_video_consent' ? val : Boolean(child.live_video_consent),
        }),
      });
      setMsg(isFr ? 'Consentement mis à jour.' : 'Guardian consent preference saved.');
      void loadData();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        {isFr ? 'Chargement des classes en ligne...' : 'Loading online classes...'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5">
        <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <Video className="w-5 h-5 text-emerald-700" />
          {isFr ? 'Suivi des Classes en Ligne & Consentement' : 'Online Classes Schedule & Guardian Consent'}
        </h3>
        <p className="text-xs text-slate-600 mt-1">
          {isFr
            ? 'Consultez l’emploi du temps, les présences et gérez le consentement d’enregistrement de vos enfants. Les parents ne rejoignent pas automatiquement les salles en direct.'
            : 'Review your children’s scheduled online classes, attendance, and recording consent. Parents do not automatically enter live student rooms.'}
        </p>
      </div>

      {msg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {msg}
        </div>
      )}
      {err && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800">{err}</div>}

      {/* Children Consent Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {children.map((child) => (
          <div key={child.student_id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-bold text-slate-900">{child.full_name}</p>
                <p className="text-xs text-slate-500">{child.class_name || '-'}</p>
              </div>
              <ShieldCheck className="w-5 h-5 text-emerald-700" />
            </div>
            <label className="flex items-center justify-between text-xs font-medium text-slate-700">
              <span>{isFr ? 'Autoriser la vidéo en direct' : 'Allow live classroom video'}</span>
              <input
                type="checkbox"
                checked={Boolean(child.live_video_consent)}
                onChange={(e) => void updateConsent(child, 'live_video_consent', e.target.checked)}
                className="accent-emerald-700"
              />
            </label>
            <label className="flex items-center justify-between text-xs font-medium text-slate-700">
              <span>{isFr ? 'Consentement pour l’enregistrement des cours' : 'Consent for recorded lessons'}</span>
              <input
                type="checkbox"
                checked={Boolean(child.recording_consent)}
                onChange={(e) => void updateConsent(child, 'recording_consent', e.target.checked)}
                className="accent-emerald-700"
              />
            </label>
          </div>
        ))}
      </div>

      {/* Upcoming & Past Classes */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50 font-bold text-sm text-slate-900">
          {isFr ? 'Calendrier & Présence aux Cours en Ligne' : 'Online Class Schedule & Attendance'}
        </div>
        {classrooms.length === 0 ? (
          <p className="p-6 text-xs text-slate-500 text-center">
            {isFr ? 'Aucun cours en ligne programmé.' : 'No online classes scheduled for your children yet.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {classrooms.map((c) => {
              const attRows = attendance.filter((a) => a.classroom_id === c.id);
              return (
                <div key={c.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-slate-900">{c.title}</p>
                    <p className="text-slate-600">
                      {c.class_name || ''} {c.subject_name ? `· ${c.subject_name}` : ''} · {c.teacher_name}
                    </p>
                    <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                      <Calendar className="w-3 h-3" /> {String(c.scheduled_start).slice(0, 16).replace('T', ' ')}
                      {c.assignments_count > 0 ? ` · ${c.assignments_count} homework` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-slate-100 font-semibold text-slate-700">{c.status}</span>
                    {attRows.map((a) => (
                      <span
                        key={a.user_id}
                        className={`px-2 py-0.5 rounded font-bold ${
                          a.attendance_status === 'PRESENT'
                            ? 'bg-emerald-100 text-emerald-800'
                            : a.attendance_status === 'LATE'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {a.attendance_status} ({Math.round(a.total_duration_seconds / 60)}m)
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
