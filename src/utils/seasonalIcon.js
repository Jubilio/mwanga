// Ícone de Natal (gorro do Pai Natal) de 1 de dezembro a 1 de janeiro.
// O APK troca o ícone do ecrã inicial em SeasonalIcon.java; aqui trocamos o da web.

export function isChristmasSeason(date = new Date()) {
  const month = date.getMonth(); // 0 = janeiro, 11 = dezembro
  return month === 11 || (month === 0 && date.getDate() === 1);
}

export function faviconHref(date = new Date()) {
  return isChristmasSeason(date) ? '/favicon-48-xmas.png' : '/favicon-48.png';
}

export function appleTouchIconHref(date = new Date()) {
  return isChristmasSeason(date) ? '/apple-touch-icon-xmas.png' : '/apple-touch-icon.png';
}

export function applySeasonalIcons(doc = document, date = new Date()) {
  const favicon = doc.getElementById('favicon');
  if (favicon) favicon.setAttribute('href', faviconHref(date));
  const touch = doc.querySelector('link[rel="apple-touch-icon"]');
  if (touch) touch.setAttribute('href', appleTouchIconHref(date));
}
