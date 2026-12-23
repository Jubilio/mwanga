import { useTranslation } from 'react-i18next';
import { MAP_THEMES, useMapTheme } from '../../hooks/useMapPreferences';

/** Colour theme of the spending map on the Início. Saved on the device as soon as it is tapped. */
export default function MapThemePicker() {
  const { t } = useTranslation();
  const [theme, setTheme] = useMapTheme();
  return (
    <div role="group" aria-labelledby="map-theme-label" aria-describedby="map-theme-note">
      <p id="map-theme-label" className="text-xs font-bold text-slate-600 dark:text-slate-400">{t('settings.pref.map_theme_label')}</p>
      <p id="map-theme-note" className="mt-1 text-xs text-slate-600 dark:text-slate-400">{t('settings.pref.map_theme_note')}</p>
      {/* Inline grid: on phones the unlayered .grid rule forces a single column. */}
      <div className="mt-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        {Object.entries(MAP_THEMES).map(([id, colours]) => {
          const on = theme === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              onClick={() => setTheme(id)}
              className={`rounded-xl border-2 p-2 text-left text-sm text-slate-800 dark:text-slate-100 ${on ? 'border-ocean font-bold dark:border-sky-light' : 'border-slate-200 dark:border-slate-700'}`}
            >
              <span aria-hidden="true" className="flex gap-1 rounded-lg bg-midnight p-2">
                {colours.map(colour => <span key={colour} className="aspect-square flex-1 rounded-[4px]" style={{ background: colour, maxWidth: 28 }} />)}
              </span>
              <span className="mt-2 block px-1">{t(`settings.pref.map_themes.${id}`)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
