// Logo (ou photo) d'un client : préparé dans le navigateur avant l'envoi au serveur.
// Le même logo sert d'icône du client dans l'arborescence et de logo du rapport PDF.
import { clearBackground } from './logoBackground';

export const LOGO_MAX_LENGTH = 400 * 1024;
// Hauteur du logo dans l'en-tête du rapport, en pixels.
export const LOGO_SIZE = { min: 24, max: 200, default: 44 };
export const LOGO_FILE_TYPES = /^image\/(png|jpeg|webp|svg\+xml)$/;
export const LOGO_ACCEPT = 'image/png,image/jpeg,image/webp,image/svg+xml';

export function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lecture impossible'));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
}

/**
 * Réduit le logo pour qu'il reste léger et, si demandé, efface son fond uni.
 * Un SVG est gardé tel quel (il a déjà en général un fond transparent).
 */
export function processLogo(dataUrl, clear) {
  if (dataUrl.startsWith('data:image/svg+xml')) return Promise.resolve({ logo: dataUrl, cleared: false });
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Image illisible'));
    img.onload = () => {
      const scale = Math.min(1, 600 / img.width, 240 / img.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      let cleared = false;
      if (clear) {
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
        cleared = clearBackground(pixels.data, canvas.width, canvas.height);
        if (cleared) ctx.putImageData(pixels, 0, 0);
      }
      resolve({ logo: canvas.toDataURL('image/png'), cleared });
    };
    img.src = dataUrl;
  });
}
