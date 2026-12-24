import test from 'node:test';
import assert from 'node:assert/strict';
import { clearBackground, detectBackground } from './logoBackground.js';

// Image 10×10 : fond blanc, carré noir 6×6 au centre avec un trou blanc 2×2 au milieu.
function logoOnWhite() {
  const w = 10;
  const h = 10;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const inSquare = x >= 2 && x <= 7 && y >= 2 && y <= 7;
      const inHole = x >= 4 && x <= 5 && y >= 4 && y <= 5;
      const v = inSquare && !inHole ? 0 : 255;
      data.set([v, v, v, 255], i);
    }
  }
  return { data, w, h };
}
const alpha = (data, w, x, y) => data[(y * w + x) * 4 + 3];

test('le fond blanc relié aux bords devient transparent, le logo reste', () => {
  const { data, w, h } = logoOnWhite();
  assert.equal(clearBackground(data, w, h), true);
  assert.equal(alpha(data, w, 0, 0), 0);
  assert.equal(alpha(data, w, 9, 5), 0);
  assert.equal(alpha(data, w, 3, 3), 255);
});

test('le blanc à l’intérieur du logo est conservé', () => {
  const { data, w, h } = logoOnWhite();
  clearBackground(data, w, h);
  assert.equal(alpha(data, w, 4, 4), 255);
});

test('image déjà transparente : rien n’est modifié', () => {
  const data = new Uint8ClampedArray(4 * 4 * 4);
  assert.equal(detectBackground(data, 4, 4), null);
  assert.equal(clearBackground(data, 4, 4), false);
});

test('fond trop varié (photo) : rien n’est modifié', () => {
  const w = 8;
  const data = new Uint8ClampedArray(w * w * 4);
  for (let p = 0; p < w * w; p += 1) data.set([(p * 53) % 256, (p * 97) % 256, (p * 31) % 256, 255], p * 4);
  const before = Uint8ClampedArray.from(data);
  assert.equal(clearBackground(data, w, w), false);
  assert.deepEqual(data, before);
});
