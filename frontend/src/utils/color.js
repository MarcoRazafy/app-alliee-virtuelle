// Couleurs : passage entre #rrggbb et teinte / saturation / luminosité (sélecteur de couleur).

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/** « 2E2562 », « #abc »… → « #rrggbb » en minuscules, ou null si ce n'est pas une couleur. */
export function normalizeHex(value) {
  let v = String(value || '').trim().toLowerCase();
  if (v && v[0] !== '#') v = `#${v}`;
  if (/^#[0-9a-f]{3}$/.test(v)) v = `#${[...v.slice(1)].map((c) => c + c).join('')}`;
  return /^#[0-9a-f]{6}$/.test(v) ? v : null;
}

/** h : 0 à 360 ; s et v : 0 à 1. */
export function hexToHsv(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { h: h * 60, s: max === 0 ? 0 : d / max, v: max };
}

export function hsvToHex({ h, s, v }) {
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return `#${[f(5), f(3), f(1)]
    .map((c) => Math.round(clamp(c, 0, 1) * 255).toString(16).padStart(2, '0'))
    .join('')}`;
}

/** « rgb(12, 34, 56) » (style calculé par le navigateur) → « #0c2238 ». */
export function rgbToHex(rgb) {
  const m = /^rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)/.exec(String(rgb || ''));
  if (!m) return null;
  return `#${m.slice(1, 4).map((c) => Number(c).toString(16).padStart(2, '0')).join('')}`;
}
