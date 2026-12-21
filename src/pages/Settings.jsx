import AiSettings from '../components/settings/AiSettings';
import AdvisorSettings from '../components/settings/AdvisorSettings';
import { useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useFinance } from '../hooks/useFinance';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { usePaymentReturn } from '../hooks/usePaymentReturn';
import { User, Users, Wallet, Palette, Bell, Bot } from 'lucide-react';
import SettingsHero from '../components/settings/SettingsHero';
import TabPerfil from '../components/settings/TabPerfil';
import TabFinancas from '../components/settings/TabFinancas';
import TabPreferences from '../components/settings/TabPreferences';
import SettingsSidebar from '../components/settings/SettingsSidebar';
import PasswordSettings from '../components/settings/PasswordSettings';
import PasskeySettings from '../components/settings/PasskeySettings';
import IdentitySettings from '../components/settings/IdentitySettings';
import DeleteAccountSettings from '../components/settings/DeleteAccountSettings';
import ExportDataSettings from '../components/settings/ExportDataSettings';
import HouseholdSettings from '../components/settings/HouseholdSettings';
import { prepareProfilePhoto } from '../utils/avatar';
import { settingsForm, changedSettings, validateSettings, settingsActions } from '../utils/settingsForm';

export default function Settings() {
  const { t } = useTranslation();
  const { state, dispatch } = useFinance();
  const { showToast } = useOutletContext();
  const pushProps = usePushNotifications();
  usePaymentReturn({ onPending: () => showToast(t('pricing.payment.pending')) });
  const [activeTab, setActiveTab] = useState(() => {
    const requested = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('tab');
    return ['perfil', 'financas', 'familia', 'pref', 'notifications', 'ai'].includes(requested) ? requested : 'perfil';
  });
  const [showAvatarGallery, setShowAvatarGallery] = useState(false);
  const [form, setForm] = useState(() => settingsForm(state));
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [saveStatus, setSaveStatus] = useState('saved');
  const [error, setError] = useState('');
  const dirty = useRef(new Set());
  const lock = useRef(false);
  const fileInputRef = useRef(null);
  const { user, settings } = state;
  const base = settingsForm({ user, settings });
  const pending = changedSettings(form, base).length;
  useEffect(() => {
    const incoming = settingsForm({ user, settings });
    setForm(previous => Object.fromEntries(Object.entries(incoming).map(([key, value]) => [key, dirty.current.has(key) ? previous[key] : value])));
  }, [user, settings]);
  const setFormDirty = updater => {
    setForm(previous => {
      const next = typeof updater === 'function' ? updater(previous) : updater;
      for (const key of Object.keys(next)) if (String(next[key]) !== String(previous[key])) dirty.current.add(key);
      return next;
    });
    setSaveStatus('pending'); setError('');
  };
  async function save() {
    if (lock.current || !pending) return;
    const invalid = validateSettings(form, state.contas);
    if (invalid) { setError(invalid); setSaveStatus('error'); return; }
    lock.current = true; setBusy(true); setSaveStatus('saving'); setError('');
    const actions = settingsActions(form, base);
    const results = await Promise.allSettled(actions.map(action => dispatch(action)));
    results.forEach((result, index) => {
      if (result.status !== 'fulfilled') return;
      const action = actions[index];
      const keys = action.type === 'UPDATE_SETTING' ? [action.payload.key] : action.type === 'UPDATE_USER' ? Object.keys(action.payload).map(key => key === 'name' ? 'user_name' : key) : Object.keys(action.payload).map(key => key === 'name' ? 'household_name' : key);
      keys.forEach(key => dirty.current.delete(key));
      const confirmed = action.type === 'UPDATE_SETTING' ? { [action.payload.key]: action.payload.value } : Object.fromEntries(keys.map(key => [key, action.payload[key === 'user_name' || key === 'household_name' ? 'name' : key]]));
      setForm(previous => ({ ...previous, ...confirmed }));
    });
    const failed = results.some(result => result.status === 'rejected');
    setSaveStatus(failed ? 'error' : 'saved');
    if (failed) setError('partial_error');
    else { dirty.current.clear(); showToast(t('settings.toasts.save_success'), 'success'); }
    lock.current = false; setBusy(false);
  }
  function discard() { dirty.current.clear(); setForm(settingsForm(state)); setSaveStatus('saved'); setError(''); }
  // The photo is shrunk on the phone (any size, any format the phone can show) and
  // saved right away, so it does not wait for the main Save button.
  async function saveProfilePhoto(value) {
    setPhotoBusy(true);
    try {
      await dispatch({ type: 'UPDATE_SETTING', payload: { key: 'profile_pic', value } });
      showToast(t(value ? 'settings.reliable.photo_saved' : 'settings.reliable.photo_removed'), 'success');
      setShowAvatarGallery(false);
    } catch {
      showToast(t('settings.reliable.photo_save_error'), 'error');
    } finally {
      setPhotoBusy(false);
    }
  }
  async function handleImageUpload(file) {
    if (!file || photoBusy) return;
    setPhotoBusy(true);
    let photo;
    try {
      photo = await prepareProfilePhoto(file);
    } catch (error) {
      setPhotoBusy(false);
      showToast(t(error?.code === 'too_large' ? 'settings.reliable.image_too_large' : 'settings.reliable.image_unsupported'), 'error');
      return;
    }
    await saveProfilePhoto(photo);
  }
  const tabs = [{ id: 'perfil', icon: User }, { id: 'financas', icon: Wallet }, { id: 'familia', icon: Users }, { id: 'pref', icon: Palette }, { id: 'notifications', icon: Bell }, { id: 'ai', icon: Bot }];
  const status = busy ? 'saving' : saveStatus === 'error' ? 'error' : pending ? 'pending' : 'saved';
  return <div className="settings-surface section-fade max-w-6xl mx-auto">
    <SettingsHero form={form} state={state} isSaving={busy} saveStatus={status} showAvatarGallery={showAvatarGallery} setShowAvatarGallery={setShowAvatarGallery} photoBusy={photoBusy} onRemovePhoto={() => saveProfilePhoto('')} fileInputRef={fileInputRef} handleImageUpload={handleImageUpload} />
    <nav aria-label={t('settings.reliable.navigation')} className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-8">
      {tabs.map(tab => <button key={tab.id} aria-pressed={activeTab === tab.id} onClick={() => setActiveTab(tab.id)} className={`btn ${activeTab === tab.id ? 'btn-primary' : 'btn-ghost'}`}><tab.icon size={18} />{t(`settings.reliable.tabs.${tab.id}`)}</button>)}
    </nav>
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-8">
        <p className="text-xs text-slate-600 dark:text-slate-400 mb-4">{t(['perfil', 'ai'].includes(activeTab) ? 'settings.reliable.account_scope' : activeTab === 'notifications' ? 'settings.reliable.device_scope' : 'settings.reliable.household_scope')}</p>
        {activeTab === 'ai' ? <><AiSettings /><AdvisorSettings /></> : null}
        {activeTab === 'familia' ? <HouseholdSettings showToast={showToast} /> : null}
        <fieldset disabled={busy} className="min-w-0 disabled:opacity-60">
          {activeTab === 'perfil' ? <TabPerfil form={form} setFormDirty={setFormDirty} state={state} /> : null}
          {activeTab === 'financas' ? <TabFinancas form={form} setFormDirty={setFormDirty} state={state} /> : null}
          {['pref', 'notifications'].includes(activeTab) ? <TabPreferences section={activeTab} form={form} setFormDirty={setFormDirty} state={state} dispatch={dispatch} pushProps={pushProps} showToast={showToast} /> : null}
        </fieldset>
        {activeTab === 'perfil' ? <><PasswordSettings /><PasskeySettings showToast={showToast} /><IdentitySettings showToast={showToast} /><ExportDataSettings /><DeleteAccountSettings /></> : null}
        <section className="glass-card p-6 mt-6" aria-live="polite">
          <p className="text-sm font-bold">{t(`settings.reliable.status.${status}`)}</p>
          {error ? <p role="alert" className="text-sm text-red-600 dark:text-red-400 mt-2">{t(`settings.reliable.${error}`)}</p> : null}
          <div className="flex flex-wrap gap-3 mt-4"><button disabled={busy || !pending} onClick={save} className="btn btn-primary disabled:opacity-50">{t('settings.reliable.save')}</button><button disabled={busy || !pending} onClick={discard} className="btn btn-ghost disabled:opacity-50">{t('settings.reliable.discard')}</button></div>
        </section>
      </div>
      <SettingsSidebar t={t} />
    </div>
  </div>;
}
