import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const memory = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key) => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => memory.set(key, String(value)),
    removeItem: (key) => memory.delete(key),
  },
});
globalThis.window ??= { matchMedia: () => ({ matches: false }) };

const { default: About, PORTFOLIO_URL } = await import('./About.jsx');
const { default: AuthLayout } = await import('../components/auth/AuthLayout.jsx');

function render(element) {
  return renderToStaticMarkup(<MemoryRouter>{element}</MemoryRouter>);
}

test('la page À propos crédite TwinsDev, ses deux développeurs et le portfolio', () => {
  const html = render(<About />);
  assert.match(html, /La conception, le design et le développement de l&#x27;application web/);
  assert.match(html, /TwinsDev/);
  assert.match(html, /RAZAFIMAMONJY Faneva Loic/);
  assert.match(html, /RAZAFIMAMONJY Fahendrena Marco/);
  assert.equal(PORTFOLIO_URL, 'https://twinsdev.ucan-mih.com');
  assert.match(html, /href="https:\/\/twinsdev\.ucan-mih\.com"/);
});

test('les pages d’authentification affichent le lien discret vers /a-propos', () => {
  const html = render(<AuthLayout title="Connexion">contenu</AuthLayout>);
  assert.match(html, /<a class="auth-about-link" href="\/a-propos">À propos<\/a>/);
});

test('la page À propos ne se relie pas à elle-même', () => {
  const html = render(<About />);
  assert.doesNotMatch(html, /auth-about-link/);
  assert.match(html, /href="\/login"/);
});
