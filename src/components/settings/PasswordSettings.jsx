import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiCall } from '../../services/finance.service';
import { getToken, setToken } from '../../utils/authToken';

export default function PasswordSettings() {
  const { t } = useTranslation();
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [status, setStatus] = useState('');
  async function submit(event) {
    event.preventDefault();
    if (lock.current) return;
    if (!currentPassword) { setStatus('current_password_required'); return; }
    if (password.length < 8 || password.length > 100) { setStatus('password_length'); return; }
    if (password !== confirmation) { setStatus('password_mismatch'); return; }
    lock.current = true;
    setBusy(true);
    setStatus('');
    try {
      const session = getToken();
      const result = await apiCall('auth/password', 'PUT', { currentPassword, password });
      if (typeof result?.token !== 'string') throw new Error('Missing session token');
      if (getToken() === session) setToken(result.token);
      setCurrentPassword(''); setPassword(''); setConfirmation(''); setStatus('password_saved');
    } catch (error) {
      setStatus(error.code === 'CURRENT_PASSWORD_INVALID' ? 'current_password_invalid' : 'password_error');
    }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="glass-card p-6 md:p-10 mt-6">
    <h2 className="text-xl font-bold">{t('settings.reliable.password_title')}</h2>
    <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 mb-6">{t('settings.reliable.password_note')}</p>
    <form onSubmit={submit}>
      <fieldset disabled={busy} className="space-y-4 disabled:opacity-60">
        <label className="block text-sm font-bold" htmlFor="settings-password-current">
          {t('settings.reliable.current_password')}
          <input id="settings-password-current" type="password" autoComplete="current-password" required maxLength={100} value={currentPassword} onChange={event => { setCurrentPassword(event.target.value); setStatus(''); }} className="form-input block w-full mt-2" />
        </label>
        <label className="block text-sm font-bold" htmlFor="settings-password">
          {t('settings.reliable.new_password')}
          <input id="settings-password" type="password" autoComplete="new-password" required minLength={8} maxLength={100} value={password} onChange={event => { setPassword(event.target.value); setStatus(''); }} className="form-input block w-full mt-2" />
        </label>
        <label className="block text-sm font-bold" htmlFor="settings-password-confirm">
          {t('settings.reliable.confirm_password')}
          <input id="settings-password-confirm" type="password" autoComplete="new-password" required minLength={8} maxLength={100} value={confirmation} onChange={event => { setConfirmation(event.target.value); setStatus(''); }} className="form-input block w-full mt-2" />
        </label>
        <button type="submit" className="btn btn-secondary">{t(busy ? 'settings.reliable.status.saving' : 'settings.reliable.change_password')}</button>
      </fieldset>
      {status ? <p className="text-sm mt-4" role={status === 'password_saved' ? 'status' : 'alert'}>{t(`settings.reliable.${status}`)}</p> : null}
    </form>
    <Link to="/forgot-password" className="mt-2 inline-flex min-h-12 items-center text-sm font-bold underline">{t('auth.login.forgot_password')}</Link>
  </section>;
}
