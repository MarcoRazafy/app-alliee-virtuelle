const test = require('node:test');
const assert = require('node:assert');
const { buildClientReport, parseBranding, parseLogo, decodeLogo, parseIndicators, parseActionPlan } = require('../src/utils/clientReport');

test('parseIndicators : nettoie les lignes, ignore les vides, exige un nom', () => {
  const ok = parseIndicators([
    { label: ' 1. Résultat final  (Ventes) ', done: '[X] ventes', target: '[12] ventes' },
    { label: '', done: ' ', target: '' },
    { label: '2. Opportunités', done: null, target: '50 appels' },
  ]);
  assert.deepStrictEqual(ok.value, [
    { label: '1. Résultat final (Ventes)', done: '[X] ventes', target: '[12] ventes' },
    { label: '2. Opportunités', done: '', target: '50 appels' },
  ]);
  assert.deepStrictEqual(parseIndicators([]).value, []);
  assert.ok(parseIndicators([{ label: '', done: '3', target: '' }]).error);
  assert.ok(parseIndicators([{ label: 'x'.repeat(121) }]).error);
  assert.ok(parseIndicators([{ label: 'A', done: 3 }]).error);
  assert.ok(parseIndicators('pas un tableau').error);
  assert.ok(parseIndicators(Array.from({ length: 21 }, (_, i) => ({ label: `L${i}` }))).error);
});

test('parseActionPlan : garde les lignes, nettoie les blancs, vide = null, limite 2000', () => {
  assert.deepStrictEqual(parseActionPlan('  1. Relancer le client  \r\n\r\n\r\n\r\n2. Valider la maquette \n'), {
    value: '1. Relancer le client\n\n2. Valider la maquette',
  });
  assert.deepStrictEqual(parseActionPlan('   \n '), { value: null });
  assert.deepStrictEqual(parseActionPlan(null), { value: null });
  assert.ok(parseActionPlan(42).error);
  assert.ok(parseActionPlan('x'.repeat(2001)).error);
  assert.strictEqual(parseActionPlan('x'.repeat(2000)).value.length, 2000);
});

test('le rapport reprend le plan d’action de chaque projet', () => {
  const r = buildClientReport({
    projects: [{ id: 'P1', name: 'Site', action_plan: 'Relancer' }],
    lists: [{ id: 'L1', name: 'Pages', project_id: 'P1' }, { id: 'L2', name: 'Seule' }],
    tasks: [],
    today: '2026-12-24',
  });
  assert.deepStrictEqual(r.projects.map((p) => p.action_plan), ['Relancer', '']);
});

test('le rapport reprend les indicateurs de chaque projet', () => {
  const r = buildClientReport({
    projects: [{ id: 'P1', name: 'Lancement', objective: 'Ouvrir', indicators: [{ label: 'Ventes', done: '3', target: '12' }] }],
    lists: [
      { id: 'L1', name: 'Contenu', project_id: 'P1' },
      { id: 'L2', name: 'Seule', indicators: null },
    ],
    tasks: [],
    today: '2026-12-29',
  });
  assert.deepStrictEqual(r.projects[0].indicators, [{ label: 'Ventes', done: '3', target: '12' }]);
  assert.deepStrictEqual(r.projects[1].indicators, []);
});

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

test('détail : En cours / À faire / Retour attendu, triés par priorité puis échéance', () => {
  const own = [
    { id: 'p1', title: 'Sans date', status: 'VALIDEE', priority: 'HAUTE', deadline: null, list_id: 'L1' },
    { id: 'p2', title: 'Normale tôt', status: 'VALIDEE', priority: 'NORMALE', deadline: '2027-01-02', list_id: 'L1' },
    { id: 'p3', title: 'Haute tard', status: 'DECLAREE', priority: 'HAUTE', deadline: '2027-02-01', list_id: 'L1' },
    { id: 'p4', title: 'Urgente', status: 'VALIDEE', priority: 'URGENT', deadline: '2027-03-01', list_id: 'L1' },
    { id: 'p5', title: 'Haute tôt', status: 'VALIDEE', priority: 'HAUTE', deadline: '2027-01-15', list_id: 'L1' },
    { id: 'c1', title: 'En cours', status: 'EN_COURS', priority: 'FAIBLE', deadline: null, list_id: 'L1',
      note: 'Brouillon envoyé', links: ['https://docs.example.com/d'] },
    { id: 'w1', title: 'À valider', status: 'EN_COURS', priority: 'NORMALE', deadline: '2027-01-05', list_id: 'L1', waiting_client: true },
    { id: 'f1', title: 'Fini', status: 'CONFIRMEE', priority: 'URGENT', deadline: '2026-12-01', list_id: 'L1' },
  ];
  const [p] = buildClientReport({ lists: [lists[0]], tasks: own, today: '2026-12-24' }).projects;
  assert.deepStrictEqual(p.planned.map((t) => t.id), ['p4', 'p5', 'p3', 'p1', 'p2']);
  assert.deepStrictEqual(p.doing.map((t) => t.id), ['c1']);
  assert.deepStrictEqual(p.feedback.map((t) => t.id), ['w1']);
  assert.deepStrictEqual(p.done.map((t) => t.id), ['f1']);
  assert.strictEqual(p.doing[0].note, 'Brouillon envoyé');
  assert.deepStrictEqual(p.doing[0].links, ['https://docs.example.com/d']);
  assert.deepStrictEqual(p.planned[0].links, []);
  assert.strictEqual(p.planned[0].note, null);
});

test('tableau de bord d’un seul projet : chiffres, échéances et attentes de ce projet uniquement', () => {
  const r = buildClientReport({ lists, tasks, today: '2026-12-24', onlyUnit: 'L2' });
  assert.deepStrictEqual(r.projects.map((p) => p.id), ['L2']);
  assert.deepStrictEqual(r.kpis, { done: 0, todo: 2, projects: 1, late: 1, waiting: 1 });
  assert.deepStrictEqual(r.deadlines.map((t) => t.id), ['d', 'e']);
  assert.deepStrictEqual(r.waiting.map((t) => t.id), ['d']);
  assert.deepStrictEqual(buildClientReport({ lists, tasks, today: '2026-12-24', onlyUnit: 'inconnu' }).projects, []);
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
  assert.deepStrictEqual(ok.value, { brand: '#12faf3', accent: '#e8643a', logo: 'data:image/png;base64,iVBORw0KGgo=', footer: 'vision-pv.com', logo_size: null, texts: {}, layout: null });
  assert.deepStrictEqual(parseBranding({}).value, { brand: null, accent: null, logo: null, footer: null, logo_size: null, texts: {}, layout: null });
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

test('parseBranding garde la mise en forme, les éléments retirés et les textes réécrits', () => {
  const layout = {
    styles: { title: { b: false, color: '#EF9212', size: 40 }, 'all:task-title': { i: true }, month: {} },
    hidden: ['project:7b0e', 'all:task-note', 'project:7b0e'],
    rewrites: { 'task:7b0e:title': { from: 'Site', text: 'Le site' }, month: { from: 'Mai', text: '  ' } },
  };
  assert.deepStrictEqual(parseBranding({ layout }).value.layout, {
    styles: { title: { b: false, color: '#ef9212', size: 40 }, 'all:task-title': { i: true } },
    hidden: ['project:7b0e', 'all:task-note'],
    rewrites: { 'task:7b0e:title': { from: 'Site', text: 'Le site' } },
  });
});

test('parseBranding refuse une mise en page invalide', () => {
  const bad = [
    [],
    { hidden: 'title' },
    { hidden: ['<b>'] },
    { hidden: [3] },
    { styles: { title: { color: 'red;background:url(x)' } } },
    { styles: { title: { size: 500 } } },
    { styles: { title: { b: 'oui' } } },
    { styles: { title: { position: 'fixed' } } },
    { styles: { __proto__x: { b: true } } },
    { rewrites: { title: 'x' } },
    { rewrites: { title: { from: 'a', text: 'x'.repeat(2001) } } },
    { hidden: Array.from({ length: 1001 }, (_, i) => `task:${i}`) },
  ];
  for (const layout of bad) assert.ok(parseBranding({ layout }).error, JSON.stringify(layout).slice(0, 80));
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
