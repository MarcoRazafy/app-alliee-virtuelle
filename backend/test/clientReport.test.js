const test = require('node:test');
const assert = require('node:assert');
const { buildClientReport, parseBranding, parseLogo, decodeLogo } = require('../src/utils/clientReport');

const lists = [
  { id: 'L1', name: 'Vision Focus', objective: 'Plateforme prête' },
  { id: 'L2', name: 'Cohorte', objective: null },
  { id: 'L3', name: 'Vide', objective: '' },
];
const tasks = [
  { id: 'a', title: 'Tutoriel', status: 'VALIDEE', deadline: '2027-01-04', list_id: 'L1', waiting_client: false },
  { id: 'b', title: 'Accès', status: 'TERMINEE', deadline: '2026-12-10', list_id: 'L1', waiting_client: false },
  { id: 'c', title: 'Classement', status: 'CONFIRMEE', deadline: '2026-12-01', list_id: 'L1', waiting_client: false },
  { id: 'd', title: 'Paiements', status: 'EN_COURS', deadline: '2026-12-20', list_id: 'L2', waiting_client: true },
  { id: 'e', title: 'Courriel', status: 'DECLAREE', deadline: '2027-01-12', list_id: 'L2', waiting_client: false },
];

test('Fait = Terminée/Confirmée, À faire = le reste, par projet', () => {
  const r = buildClientReport({ lists, tasks, today: '2026-12-24' });
  const vf = r.projects[0];
  assert.deepStrictEqual(vf.done.map((t) => t.id), ['b', 'c']);
  assert.deepStrictEqual(vf.todo.map((t) => t.id), ['a']);
  assert.strictEqual(vf.percent, 67);
  assert.strictEqual(vf.objective, 'Plateforme prête');
  assert.strictEqual(r.projects[2].percent, 0);
  assert.deepStrictEqual(r.kpis, { done: 2, todo: 3, projects: 3, late: 1, waiting: 1 });
});

test('échéances triées par date et retard calculé', () => {
  const r = buildClientReport({ lists, tasks, today: '2026-12-24' });
  assert.deepStrictEqual(r.deadlines.map((t) => t.id), ['d', 'a', 'e']);
  assert.strictEqual(r.deadlines[0].late, true);
  assert.strictEqual(r.deadlines[0].project, 'Cohorte');
  assert.deepStrictEqual(r.waiting.map((t) => t.id), ['d']);
});

test('parseBranding accepte les couleurs hexadécimales et un logo image', () => {
  const ok = parseBranding({ brand: '#12FAF3', accent: '#e8643a', logo: 'data:image/png;base64,iVBORw0KGgo=', footer: ' vision-pv.com ' });
  assert.deepStrictEqual(ok.value, { brand: '#12faf3', accent: '#e8643a', logo: 'data:image/png;base64,iVBORw0KGgo=', footer: 'vision-pv.com', logo_size: null, texts: {} });
  assert.deepStrictEqual(parseBranding({}).value, { brand: null, accent: null, logo: null, footer: null, logo_size: null, texts: {} });
});

test('parseBranding refuse les valeurs invalides', () => {
  assert.ok(parseBranding({ brand: 'rgb(0,0,0)' }).error);
  assert.ok(parseBranding({ accent: '#12faf' }).error);
  assert.ok(parseBranding({ logo: 'javascript:alert(1)' }).error);
  assert.ok(parseBranding({ logo: 'data:text/html;base64,PGgxPg==' }).error);
  assert.ok(parseBranding({ logo: `data:image/png;base64,${'A'.repeat(410 * 1024)}` }).error);
  assert.ok(parseBranding({ footer: 'x'.repeat(151) }).error);
});

test('parseBranding garde les textes modifiés et ignore les textes vides', () => {
  const r = parseBranding({ texts: { title: '  Bilan   de décembre ', sec1: '', done: null } });
  assert.deepStrictEqual(r.value.texts, { title: 'Bilan de décembre' });
  assert.ok(parseBranding({ texts: { inconnu: 'x' } }).error);
  assert.ok(parseBranding({ texts: { title: 'x'.repeat(161) } }).error);
  assert.ok(parseBranding({ texts: ['x'] }).error);
});

test('parseBranding valide la taille du logo', () => {
  assert.strictEqual(parseBranding({ logo_size: 80 }).value.logo_size, 80);
  assert.ok(parseBranding({ logo_size: 10 }).error);
  assert.ok(parseBranding({ logo_size: 500 }).error);
  assert.ok(parseBranding({ logo_size: '80' }).error);
});

test('un projet regroupe ses listes ; une liste sans projet reste une unité', () => {
  const projects = [{ id: 'P1', name: 'Lancement', objective: 'Ouvrir en janvier' }];
  const lists2 = [
    { id: 'L1', name: 'Contenu', project_id: 'P1' },
    { id: 'L2', name: 'Pub', project_id: 'P1' },
    { id: 'L3', name: 'Tâches', project_id: null },
  ];
  const tasks2 = [
    { id: 'a', title: 'A', status: 'TERMINEE', deadline: '2026-12-01', list_id: 'L1' },
    { id: 'b', title: 'B', status: 'VALIDEE', deadline: '2027-01-02', list_id: 'L2' },
    { id: 'c', title: 'C', status: 'VALIDEE', deadline: '2027-01-03', list_id: 'L3' },
  ];
  const r = buildClientReport({ projects, lists: lists2, tasks: tasks2, today: '2026-12-24' });
  assert.deepStrictEqual(r.projects.map((p) => [p.kind, p.name, p.done.length, p.todo.length]), [
    ['project', 'Lancement', 1, 1],
    ['list', 'Tâches', 0, 1],
  ]);
  assert.strictEqual(r.projects[0].objective, 'Ouvrir en janvier');
  assert.strictEqual(r.projects[0].percent, 50);
});

test('parseLogo accepte une image ou null, refuse le reste', () => {
  assert.deepStrictEqual(parseLogo(null), { value: null });
  assert.deepStrictEqual(parseLogo(''), { value: null });
  assert.strictEqual(parseLogo('data:image/webp;base64,UklGRg==').value, 'data:image/webp;base64,UklGRg==');
  assert.ok(parseLogo('data:text/html;base64,PGgxPg==').error);
  assert.ok(parseLogo(42).error);
  assert.ok(parseLogo(`data:image/png;base64,${'A'.repeat(410 * 1024)}`).error);
});

test('decodeLogo rend le type et les octets de l’image', () => {
  const png = decodeLogo('data:image/png;base64,iVBORw0KGgo=');
  assert.strictEqual(png.type, 'image/png');
  assert.deepStrictEqual([...png.buffer.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  assert.strictEqual(decodeLogo('data:image/svg+xml;base64,PHN2Zy8+').type, 'image/svg+xml');
  assert.strictEqual(decodeLogo(null), null);
  assert.strictEqual(decodeLogo('data:text/html;base64,PGgxPg=='), null);
});
