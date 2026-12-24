// Effacement automatique du fond d'un logo : la couleur du fond est lue sur les bords de l'image,
// puis tout ce qui est relié aux bords et proche de cette couleur devient transparent.
// Les zones de même couleur à l'intérieur du logo (ex. le blanc d'une lettre) sont conservées.

const DEFAULT_TOLERANCE = 48;

function distance(data, i, [r, g, b]) {
  return Math.max(Math.abs(data[i] - r), Math.abs(data[i + 1] - g), Math.abs(data[i + 2] - b));
}

/** Couleur dominante du contour, ou null si le fond est déjà transparent ou trop varié. */
export function detectBackground(data, width, height, tolerance = DEFAULT_TOLERANCE) {
  const samples = [];
  const step = Math.max(1, Math.floor((width + height) / 200));
  for (let x = 0; x < width; x += step) samples.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y += step) samples.push(y * width, y * width + width - 1);

  const opaque = samples.filter((p) => data[p * 4 + 3] > 200);
  if (opaque.length < samples.length * 0.6) return null;

  const groups = new Map();
  for (const p of opaque) {
    const i = p * 4;
    const key = `${data[i] >> 4},${data[i + 1] >> 4},${data[i + 2] >> 4}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  }
  const best = [...groups.values()].sort((a, b) => b.length - a.length)[0];
  const avg = [0, 1, 2].map((c) => Math.round(best.reduce((s, i) => s + data[i + c], 0) / best.length));
  const close = opaque.filter((p) => distance(data, p * 4, avg) <= tolerance).length;
  return close >= opaque.length * 0.7 ? avg : null;
}

/**
 * Rend transparent le fond relié aux bords. Modifie `data` (RGBA) sur place.
 * Renvoie true si un fond a été effacé.
 */
export function clearBackground(data, width, height, tolerance = DEFAULT_TOLERANCE) {
  const bg = detectBackground(data, width, height, tolerance);
  if (!bg) return false;

  const visited = new Uint8Array(width * height);
  const stack = [];
  const push = (p) => {
    if (visited[p]) return;
    visited[p] = 1;
    if (distance(data, p * 4, bg) <= tolerance) stack.push(p);
  };
  for (let x = 0; x < width; x += 1) {
    push(x);
    push((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 1) {
    push(y * width);
    push(y * width + width - 1);
  }

  let cleared = 0;
  while (stack.length) {
    const p = stack.pop();
    const i = p * 4;
    // Bord doux : plus le pixel est proche du fond, plus il devient transparent.
    const d = distance(data, i, bg);
    data[i + 3] = Math.round(data[i + 3] * Math.min(1, d / tolerance) ** 2);
    cleared += 1;
    const x = p % width;
    if (x > 0) push(p - 1);
    if (x < width - 1) push(p + 1);
    if (p >= width) push(p - width);
    if (p < width * (height - 1)) push(p + width);
  }
  return cleared > 0;
}
