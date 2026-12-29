import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadHtml2pdf, pdfErrorMessage, PDF_MODULE_LOAD } from './pdfExport.js';
import { requestErrorMessage } from './requestError.js';

const FALLBACK = "La personnalisation n'a pas été enregistrée";

test("l'outil PDF est réessayé une fois si le premier téléchargement échoue", async () => {
  let calls = 0;
  const html2pdf = () => 'pdf';
  const loaded = await loadHtml2pdf(
    async () => {
      calls += 1;
      if (calls === 1) throw new TypeError('error loading dynamically imported module');
      return { default: html2pdf };
    },
    { delayMs: 0 }
  );
  assert.equal(loaded, html2pdf);
  assert.equal(calls, 2);
});

test("après deux échecs, l'erreur est marquée « outil PDF non chargé »", async () => {
  let calls = 0;
  await assert.rejects(
    loadHtml2pdf(async () => {
      calls += 1;
      throw new TypeError('Failed to fetch dynamically imported module');
    }, { delayMs: 0 }),
    (err) => err.code === PDF_MODULE_LOAD && err.cause instanceof TypeError
  );
  assert.equal(calls, 2);
  assert.match(pdfErrorMessage({ code: PDF_MODULE_LOAD }), /n'a pas pu se charger.*rechargez la page/);
});

test('message PDF : blocage du navigateur ou détail technique court', () => {
  assert.match(pdfErrorMessage(new Error('The operation is insecure.')), /bloque la création du PDF/);
  const long = pdfErrorMessage(new Error(`Canvas trop grand ${'x'.repeat(200)}`));
  assert.match(long, /^Le PDF n'a pas pu être créé par le navigateur\. Réessayez \(détail : Canvas trop grand x+…\)\.$/);
  assert.equal(pdfErrorMessage(null), "Le PDF n'a pas pu être créé par le navigateur. Réessayez.");
});

test("enregistrement : le message du serveur passe en premier", () => {
  assert.equal(requestErrorMessage({ response: { status: 400, data: { error: 'Logo trop lourd (400 Ko maximum)' } } }, FALLBACK), 'Logo trop lourd (400 Ko maximum)');
});

test('enregistrement : délai dépassé, serveur injoignable, serveur indisponible, autre statut', () => {
  assert.match(requestErrorMessage({ code: 'ECONNABORTED' }, FALLBACK), /^La personnalisation n'a pas été enregistrée : la connexion est trop lente/);
  assert.match(requestErrorMessage({ code: 'ERR_NETWORK' }, FALLBACK), /le serveur est injoignable/);
  assert.match(requestErrorMessage({ response: { status: 502, data: '<html>' } }, FALLBACK), /ne répond pas pour le moment/);
  assert.match(requestErrorMessage({ response: { status: 413, data: '' } }, FALLBACK), /trop lourdes/);
  assert.equal(requestErrorMessage({ response: { status: 500, data: {} } }, FALLBACK), `${FALLBACK} (erreur 500).`);
});
