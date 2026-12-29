require('./setupTestDb');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../../src/app');
const db = require('../../src/config/database');
const { seedAll, createTestList, PASSWORD, ADMIN, EMPLOYEE } = require('./seed');

let adminToken;
let employeeToken;
let listId;

const as = (token) => ({ Authorization: `Bearer ${token}` });

async function login(identifier) {
  const res = await request(app).post('/api/auth/login').send({ identifier, password: PASSWORD });
  return res.body.token;
}

before(async () => {
  await seedAll();
  listId = await createTestList('Indicateurs');
  adminToken = await login(ADMIN.email);
  employeeToken = await login(EMPLOYEE.email);
});

after(async () => {
  await db.pool.end();
});

test("l'admin enregistre le tableau d'indicateurs d'une liste ; les lignes vides sont ignorées", async () => {
  const res = await request(app)
    .put(`/api/client-reports/lists/${listId}/indicators`)
    .set(as(adminToken))
    .send({
      indicators: [
        { label: ' 1. Résultat final (Ventes) ', done: '8 ventes', target: '12 ventes' },
        { label: '', done: '', target: '' },
        { label: '4. Portée globale', done: '10 000 vues', target: '100 000 vues' },
      ],
    });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.indicators, [
    { label: '1. Résultat final (Ventes)', done: '8 ventes', target: '12 ventes' },
    { label: '4. Portée globale', done: '10 000 vues', target: '100 000 vues' },
  ]);

  const stored = await db.query('SELECT indicators FROM task_lists WHERE id = $1', [listId]);
  assert.equal(stored.rows[0].indicators.length, 2);
});

test("une ligne remplie sans nom d'indicateur est refusée", async () => {
  const res = await request(app)
    .put(`/api/client-reports/lists/${listId}/indicators`)
    .set(as(adminToken))
    .send({ indicators: [{ label: '', done: '8', target: '12' }] });
  assert.equal(res.status, 400);
});

test("l'employé ne peut pas modifier les indicateurs", async () => {
  const res = await request(app)
    .put(`/api/client-reports/lists/${listId}/indicators`)
    .set(as(employeeToken))
    .send({ indicators: [] });
  assert.equal(res.status, 403);
});

test('le rapport range la tâche dans « À faire » avec sa priorité, son lien et sa note', async () => {
  const { rows } = await db.query('SELECT folder_id FROM task_lists WHERE id = $1', [listId]);
  const employee = await db.query('SELECT id FROM users WHERE email = $1', [EMPLOYEE.email]);
  const created = await request(app)
    .post('/api/tasks')
    .set(as(adminToken))
    .send({ title: 'Fiche produit', priority: 'HAUTE', deadline: '2099-01-20', assigned_to: employee.rows[0].id, list_id: listId });
  assert.equal(created.status, 201);
  const taskId = created.body.id;
  assert.equal((await request(app).post(`/api/tasks/${taskId}/links`).set(as(adminToken)).send({ url: 'https://docs.example.com/fiche' })).status, 201);
  assert.equal((await request(app).put(`/api/tasks/${taskId}/note`).set(as(adminToken)).send({ content: 'À relire avant envoi' })).status, 200);

  const res = await request(app).get(`/api/client-reports/folders/${rows[0].folder_id}`).set(as(adminToken));
  assert.equal(res.status, 200);
  const project = res.body.projects.find((p) => p.id === listId);
  const task = project.planned.find((t) => t.id === taskId);
  assert.equal(task.priority, 'HAUTE');
  assert.deepEqual(task.links, ['https://docs.example.com/fiche']);
  assert.equal(task.note, 'À relire avant envoi');
  assert.deepEqual(project.doing, []);
  assert.deepEqual(project.feedback, []);
});

test("l'admin écrit le plan d'action proposé ; vide l'efface ; trop long refusé ; employé refusé", async () => {
  const url = `/api/client-reports/lists/${listId}/action-plan`;
  const saved = await request(app).put(url).set(as(adminToken)).send({ action_plan: '1. Relancer le client\n2. Valider la maquette  ' });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.action_plan, '1. Relancer le client\n2. Valider la maquette');

  const { rows } = await db.query('SELECT folder_id FROM task_lists WHERE id = $1', [listId]);
  const report = await request(app).get(`/api/client-reports/folders/${rows[0].folder_id}`).set(as(adminToken));
  assert.equal(report.body.projects.find((p) => p.id === listId).action_plan, '1. Relancer le client\n2. Valider la maquette');

  assert.equal((await request(app).put(url).set(as(adminToken)).send({ action_plan: 'x'.repeat(2001) })).status, 400);
  assert.equal((await request(app).put(url).set(as(employeeToken)).send({ action_plan: 'Non' })).status, 403);

  const cleared = await request(app).put(url).set(as(adminToken)).send({ action_plan: '   ' });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.action_plan, null);
});

test('un projet inconnu renvoie 404', async () => {
  const res = await request(app)
    .put('/api/client-reports/projects/00000000-0000-4000-8000-000000000000/indicators')
    .set(as(adminToken))
    .send({ indicators: [] });
  assert.equal(res.status, 404);
});
