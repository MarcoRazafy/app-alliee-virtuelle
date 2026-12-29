/** Code d'erreur posé quand l'outil PDF (html2pdf.js, ~650 Ko) n'a pas pu être téléchargé. */
export const PDF_MODULE_LOAD = 'PDF_MODULE_LOAD';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Charge html2pdf.js à la demande ; en cas d'échec réseau, réessaie une fois avant d'abandonner.
 * `importer` est remplaçable pour les tests.
 */
export async function loadHtml2pdf(importer = () => import('html2pdf.js'), { retries = 1, delayMs = 800 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const mod = await importer();
      return mod.default || mod;
    } catch (err) {
      lastError = err;
      if (attempt < retries) await wait(delayMs);
    }
  }
  const error = new Error("L'outil PDF n'a pas pu être chargé");
  error.code = PDF_MODULE_LOAD;
  error.cause = lastError;
  throw error;
}

/** Message clair pour un PDF qui n'a pas pu être créé, avec un court détail technique pour le diagnostic. */
export function pdfErrorMessage(err) {
  if (err?.code === PDF_MODULE_LOAD) {
    return "L'outil PDF n'a pas pu se charger : vérifiez votre connexion, rechargez la page (F5) puis réessayez.";
  }
  const detail = String(err?.message || err || '').replace(/\s+/g, ' ').trim();
  if (/insecure|SecurityError|tainted/i.test(detail)) {
    return 'Le navigateur ou une extension (anti-pistage, VPN) bloque la création du PDF. Essayez sans extension ou avec un autre navigateur.';
  }
  const short = detail.length > 90 ? `${detail.slice(0, 89)}…` : detail;
  return `Le PDF n'a pas pu être créé par le navigateur. Réessayez${short ? ` (détail : ${short})` : ''}.`;
}
