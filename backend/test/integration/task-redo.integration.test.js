require('./setupTestDb');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../../src/app');
const db = require('../../src/config/database');
const { seedAll, PASSWORD, ADMIN, EMPLOYEE } = require('./seed');

let adminToken;
let employeeToken;
let adminId;
let employeeId;
let listId;

const as = (token) => ({ Authorization: `Bearer ${token}` });

async function login(identifier) {
  const res = await request(app).post('/api/auth/login').send({ identifier, password: PASSWORD });
  return res.body.token;
}

async function newTask(title) {
  const res = await request(app)
    .post('/api/tasks')
    .set(as(adminToken))
    .send({
      title,
      priority: 'NORMALE',
      deadline: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      assigned_to: employeeId,
      list_id: listId,
    });
  assert.equal(res.status, 201);
  return res.body.id;
}

/** Tâche commencée, rendue « À valider », puis renvoyée par l'admin. */
async function rejectedTask(title, motif) {
  const id = await newTask(title);
  await db.query("UPDATE tasks SET status = 'TERMINEE' WHERE id = $1", [id]);
  const res = await request(app).post(`/api/tasks/${id}/reject`).set(as(adminToken)).send({ motif });
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'A_REPRENDRE');
  return id;
}

const getTask = (id, token = employeeToken) => request(app).get(`/api/tasks/${id}`).set(as(token));

before(async () => {
  const ids = await seedAll();
  employeeId = ids.employeeId;
  const admin = await db.query('SELECT id FROM users WHERE email = $1', [ADMIN.email]);
  adminId = admin.rows[0].id;
  const space = await db.query("INSERT INTO task_spaces (name) VALUES ('ITEST redo') RETURNING id");
  const folder = await db.query("INSERT INTO task_folders (space_id, name) VALUES ($1, 'Projet') RETURNING id", [space.rows[0].id]);
  const list = await db.query("INSERT INTO task_lists (folder_id, name) VALUES ($1, 'Liste') RETURNING id", [folder.rows[0].id]);
  listId = list.rows[0].id;
  adminToken = await login(ADMIN.email);
  employeeToken = await login(EMPLOYEE.email);
});

after(async () => {
  await db.pool.end();
});

test('une tâche renvoyée passe « À reprendre », avec son motif visible par l’employé', async () => {
  const id = await rejectedTask('Bannière', 'Logo trop petit (voir charte)');
  const detail = await getTask(id);
  assert.equal(detail.body.status, 'A_REPRENDRE');
  assert.equal(detail.body.redo.motif, 'Logo trop petit (voir charte)');
  assert.ok(detail.body.redo.by);

  const list = await request(app).get('/api/tasks').set(as(employeeToken));
  assert.equal(list.body.find((t) => t.id === id).redo.motif, 'Logo trop petit (voir charte)');

  const tree = await request(app).get('/api/spaces/tree').set(as(adminToken));
  const counts = tree.body.flatMap((s) => s.folders).flatMap((f) => f.lists).find((l) => l.id === listId).status_counts;
  assert.equal(counts.A_REPRENDRE, 1);
});

test('relancer le chrono repasse la tâche « En cours » ; le motif reste jusqu’à la remise', async () => {
  const id = await rejectedTask('Affiche', 'Date fausse');
  const start = await request(app).post(`/api/timelog/${id}/start`).set(as(employeeToken));
  assert.equal(start.status, 201);
  const detail = await getTask(id);
  assert.equal(detail.body.status, 'EN_COURS');
  assert.equal(detail.body.redo.motif, 'Date fausse');

  await request(app).post(`/api/tasks/${id}/complete`).set(as(employeeToken)).send({ status: 'TERMINEE' });
  assert.equal((await getTask(id)).body.redo, null);
});

test('une tâche commencée mais jamais renvoyée n’a pas de motif', async () => {
  const id = await newTask('Carte de visite');
  await request(app).post(`/api/timelog/${id}/start`).set(as(employeeToken));
  const detail = await getTask(id);
  assert.equal(detail.body.status, 'EN_COURS');
  assert.equal(detail.body.redo, null);
});

test('une tâche « À reprendre » peut être rendue sans relancer le chrono', async () => {
  const id = await rejectedTask('Flyer', 'Faute de frappe');
  const res = await request(app).post(`/api/tasks/${id}/complete`).set(as(employeeToken)).send({ status: 'TERMINEE' });
  assert.equal(res.status, 200);
  assert.equal((await getTask(id)).body.status, 'TERMINEE');
});

test('l’admin choisit « À reprendre » à la main : le chrono en cours s’arrête', async () => {
  const id = await newTask('Vidéo');
  await request(app).post(`/api/timelog/${id}/start`).set(as(employeeToken));
  const res = await request(app).patch(`/api/tasks/${id}/status`).set(as(adminToken)).send({ status: 'A_REPRENDRE' });
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'A_REPRENDRE');
  const open = await db.query('SELECT 1 FROM timelog WHERE task_id = $1 AND end_time IS NULL', [id]);
  assert.equal(open.rowCount, 0);
  const detail = await getTask(id);
  assert.equal(detail.body.redo.motif, null);
});

test('réassigner une tâche « À reprendre » la remet « À faire »', async () => {
  const id = await rejectedTask('Brochure', 'À refaire');
  const res = await request(app).post(`/api/tasks/${id}/reassign`).set(as(adminToken)).send({ assigned_to: adminId });
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'VALIDEE');
});
