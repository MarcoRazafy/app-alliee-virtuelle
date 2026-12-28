require('./setupTestDb');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../../src/app');
const db = require('../../src/config/database');
const { seedAll, PASSWORD, ADMIN, EMPLOYEE } = require('./seed');

const OTHER = { email: 'itest.other.time@alliee.test', username: 'itest_other_time' };

let adminToken;
let employeeToken;
let otherToken;
let employeeId;
let otherId;
let taskId;
let otherTaskId;

const as = (token) => ({ Authorization: `Bearer ${token}` });
const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();

async function login(identifier) {
  const res = await request(app).post('/api/auth/login').send({ identifier, password: PASSWORD });
  return res.body.token;
}

async function createTask(assignee, listId) {
  const res = await request(app)
    .post('/api/tasks')
    .set(as(adminToken))
    .send({
      title: `Temps ${assignee}`,
      priority: 'NORMALE',
      deadline: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      assigned_to: assignee,
      list_id: listId,
    });
  assert.equal(res.status, 201);
  return res.body.id;
}

async function closedSession(userId) {
  const res = await db.query(
    `INSERT INTO user_sessions (user_id, login_at, logout_at) VALUES ($1, $2, $3) RETURNING id`,
    [userId, hoursAgo(30), hoursAgo(28)]
  );
  return res.rows[0].id;
}

before(async () => {
  const ids = await seedAll();
  employeeId = ids.employeeId;
  const other = await db.query(
    `INSERT INTO users (email, password_hash, full_name, first_name, last_name, username, role, status)
     VALUES ($1, $2, 'Autre Employé', 'Autre', 'Employé', $3, 'EMPLOYEE', 'ACTIF') RETURNING id`,
    [OTHER.email, bcrypt.hashSync(PASSWORD, 10), OTHER.username]
  );
  otherId = other.rows[0].id;

  const space = await db.query("INSERT INTO task_spaces (name) VALUES ('ITEST temps') RETURNING id");
  const folder = await db.query("INSERT INTO task_folders (space_id, name) VALUES ($1, 'Dossier') RETURNING id", [
    space.rows[0].id,
  ]);
  const list = await db.query("INSERT INTO task_lists (folder_id, name) VALUES ($1, 'Liste') RETURNING id", [
    folder.rows[0].id,
  ]);

  adminToken = await login(ADMIN.email);
  employeeToken = await login(EMPLOYEE.email);
  otherToken = await login(OTHER.email);
  taskId = await createTask(employeeId, list.rows[0].id);
  otherTaskId = await createTask(otherId, list.rows[0].id);
});

after(async () => {
  await db.pool.end();
});

test('sans autorisation, un employé ne peut pas toucher à ses heures', async () => {
  const add = await request(app)
    .post(`/api/timelog/${taskId}/manual`)
    .set(as(employeeToken))
    .send({ start_time: hoursAgo(3), end_time: hoursAgo(2) });
  assert.equal(add.status, 403);
  const list = await request(app)
    .get('/api/sessions/admin/list')
    .set(as(employeeToken))
    .query({ user_id: employeeId, start: '2020-01-01', end: '2100-01-01' });
  assert.equal(list.status, 403);
});

test('seul un admin donne l’autorisation, et seulement à un employé', async () => {
  const byEmployee = await request(app)
    .put(`/api/users/${employeeId}/time-edit-access`)
    .set(as(employeeToken))
    .send({ enabled: true });
  assert.equal(byEmployee.status, 403);

  const admin = await db.query('SELECT id FROM users WHERE email = $1', [ADMIN.email]);
  const toAdmin = await request(app)
    .put(`/api/users/${admin.rows[0].id}/time-edit-access`)
    .set(as(adminToken))
    .send({ enabled: true });
  assert.equal(toAdmin.status, 400);

  const granted = await request(app)
    .put(`/api/users/${employeeId}/time-edit-access`)
    .set(as(adminToken))
    .send({ enabled: true });
  assert.equal(granted.status, 200);
  assert.equal(granted.body.can_edit_own_time, true);

  const me = await request(app).get('/api/auth/me').set(as(employeeToken));
  assert.equal(me.body.can_edit_own_time, true);
});

test('autorisé, l’employé ajoute, corrige et supprime son temps de tâche', async () => {
  const add = await request(app)
    .post(`/api/timelog/${taskId}/manual`)
    .set(as(employeeToken))
    .send({ start_time: hoursAgo(3), end_time: hoursAgo(2) });
  assert.equal(add.status, 201);
  const stored = await db.query('SELECT employee_id FROM timelog WHERE id = $1', [add.body.id]);
  assert.equal(stored.rows[0].employee_id, employeeId);

  const future = await request(app)
    .patch(`/api/timelog/entry/${add.body.id}`)
    .set(as(employeeToken))
    .send({ start_time: hoursAgo(1), end_time: new Date(Date.now() + 3 * 3600000).toISOString() });
  assert.equal(future.status, 400);

  const fixed = await request(app)
    .patch(`/api/timelog/entry/${add.body.id}`)
    .set(as(employeeToken))
    .send({ start_time: hoursAgo(4), end_time: hoursAgo(2) });
  assert.equal(fixed.status, 200);
  assert.equal(fixed.body.duration_seconds, 7200);

  const removed = await request(app).delete(`/api/timelog/entry/${add.body.id}`).set(as(employeeToken));
  assert.equal(removed.status, 200);
});

test('autorisé, l’employé ne touche jamais au temps d’un autre', async () => {
  const onOtherTask = await request(app)
    .post(`/api/timelog/${otherTaskId}/manual`)
    .set(as(employeeToken))
    .send({ start_time: hoursAgo(3), end_time: hoursAgo(2) });
  assert.equal(onOtherTask.status, 403);

  const otherEntry = await request(app)
    .post(`/api/timelog/${otherTaskId}/manual`)
    .set(as(adminToken))
    .send({ start_time: hoursAgo(3), end_time: hoursAgo(2) });
  assert.equal(otherEntry.status, 201);
  const patch = await request(app)
    .patch(`/api/timelog/entry/${otherEntry.body.id}`)
    .set(as(employeeToken))
    .send({ start_time: hoursAgo(5), end_time: hoursAgo(2) });
  assert.equal(patch.status, 403);
  assert.equal((await request(app).delete(`/api/timelog/entry/${otherEntry.body.id}`).set(as(employeeToken))).status, 403);

  const otherSession = await closedSession(otherId);
  const sessionPatch = await request(app)
    .patch(`/api/sessions/admin/${otherSession}`)
    .set(as(employeeToken))
    .send({ login_at: hoursAgo(31), logout_at: hoursAgo(28) });
  assert.equal(sessionPatch.status, 403);
  const otherList = await request(app)
    .get('/api/sessions/admin/list')
    .set(as(employeeToken))
    .query({ user_id: otherId, start: '2020-01-01', end: '2100-01-01' });
  assert.equal(otherList.status, 403);

  // L'autre employé, lui, n'a pas reçu l'autorisation.
  assert.equal((await request(app).delete(`/api/sessions/admin/${otherSession}`).set(as(otherToken))).status, 403);
});

test('autorisé, l’employé corrige et supprime ses connexions passées', async () => {
  const sessionId = await closedSession(employeeId);
  const list = await request(app)
    .get('/api/sessions/admin/list')
    .set(as(employeeToken))
    .query({ user_id: employeeId, start: '2020-01-01', end: '2100-01-01' });
  assert.equal(list.status, 200);
  assert.ok(list.body.some((s) => s.id === sessionId));

  const fixed = await request(app)
    .patch(`/api/sessions/admin/${sessionId}`)
    .set(as(employeeToken))
    .send({ login_at: hoursAgo(31), logout_at: hoursAgo(28) });
  assert.equal(fixed.status, 200);

  assert.equal((await request(app).delete(`/api/sessions/admin/${sessionId}`).set(as(employeeToken))).status, 200);
});

test('le retrait de l’autorisation s’applique tout de suite', async () => {
  const revoked = await request(app)
    .put(`/api/users/${employeeId}/time-edit-access`)
    .set(as(adminToken))
    .send({ enabled: false });
  assert.equal(revoked.status, 200);

  const add = await request(app)
    .post(`/api/timelog/${taskId}/manual`)
    .set(as(employeeToken))
    .send({ start_time: hoursAgo(3), end_time: hoursAgo(2) });
  assert.equal(add.status, 403);
});
