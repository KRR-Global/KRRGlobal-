import { FormEvent, useState } from 'react';
import { KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { apiJson } from '../api';
import type { Lang } from '../i18n';
import type { School, User } from '../types';

interface FirstLoginPasswordGateProps {
  user: User;
  school: School | null;
  lang: Lang;
  onPasswordUpdated: (updatedUser: User) => void;
  onLogout: () => void;
}

export function FirstLoginPasswordGate({
  user,
  school,
  lang,
  onPasswordUpdated,
  onLogout,
}: FirstLoginPasswordGateProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) {
      setError(
        lang === 'fr'
          ? 'Le nouveau mot de passe doit contenir au moins 8 caractères.'
          : 'New password must be at least 8 characters.'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(
        lang === 'fr'
          ? 'La confirmation du mot de passe ne correspond pas.'
          : 'New password and confirmation do not match.'
      );
      return;
    }
    if (currentPassword === newPassword) {
      setError(
        lang === 'fr'
          ? 'Veuillez choisir un mot de passe différent du mot de passe temporaire.'
          : 'Please choose a new password different from your temporary password.'
      );
      return;
    }

    setBusy(true);
    try {
      await apiJson('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const me = await apiJson<{ user: User }>('/api/auth/me');
      onPasswordUpdated({ ...me.user, must_change_password: 0 });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 space-y-5 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/aistudio/KRR_Global_Education_Emblem_fc14f529.png"
              alt="KRR GLOBAL"
              className="w-8 h-8 rounded-lg object-contain"
            />
            <div>
              <p className="font-display font-bold text-sm">KRR GLOBAL</p>
              <p className="text-xs text-slate-500">{school?.name || 'Security Verification'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
            <ShieldCheck className="w-4 h-4" />
            <span>First-Login Password Update Required</span>
          </div>
          <h1 className="font-display text-xl font-bold">Set Your Permanent Account Password</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Welcome, <strong>{user.full_name}</strong> ({user.email}). For institutional security, please replace your temporary administrator-issued password before entering your portal.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Temporary / Current Password *</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">New Permanent Password (min 8 characters) *</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Confirm New Password *</label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold hover:opacity-95 disabled:opacity-60"
          >
            <KeyRound className="w-4 h-4" />
            {busy ? 'Updating Password...' : 'Save Password & Enter Portal'}
          </button>
        </form>
      </div>
    </div>
  );
}
