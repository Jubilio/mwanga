import { useState } from 'react';

/** Colours of the spending map, dark to light on the midnight card. No gold: gold is only today. */
export const MAP_THEMES = {
  ocean: ['#0f4a5f', '#14788f', '#2bb3cf', '#a5f0ff'],
  leaf: ['#1e4a2b', '#2f7a43', '#5cc17a', '#b6f5c6'],
  coral: ['#5e2c22', '#a84a35', '#f09e88', '#ffd9ce'],
  moon: ['#33475a', '#5a7289', '#a9bccd', '#ffffff'],
};
export const MAP_VIEWS = ['month', 'weeks'];

/** A choice remembered on this device; anything unknown falls back to the first option. */
function useDeviceChoice(key, allowed) {
  const [value, setValue] = useState(() => {
    let saved = null;
    try { saved = localStorage.getItem(key); } catch { /* storage unavailable */ }
    return allowed.includes(saved) ? saved : allowed[0];
  });
  const save = (next) => {
    setValue(next);
    try { localStorage.setItem(key, next); } catch { /* storage unavailable */ }
  };
  return [value, save];
}

export const useMapView = () => useDeviceChoice('mwanga-map-view', MAP_VIEWS);
/** Chosen in Definições, Idioma e aparência. */
export const useMapTheme = () => useDeviceChoice('mwanga-map-theme', Object.keys(MAP_THEMES));
