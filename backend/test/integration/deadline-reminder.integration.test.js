require('./setupTestDb');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../../src/app');
const db = require('../../src/config/database');
const { sqlToday } = require('../../src/utils/businessDay');
const { seedAll, createTestList, PASSWORD, ADMIN, EMPLOYEE } = require('./seed');

const TODAY = sqlToday();
let ids;
let listId;
let employeeToken;
let adminToken;
const as = (token) => ({ Authorization: `Bearer ${token}` });

async function login(identifier) {
  const res = await request(app).post('/api/auth/login').send({ identifier, password: PASSWORD });
  return res.body.token;
}

async function task(title, { dayOffset, status = 'VALIDEE', priority = 'NORMALE', assignees }) {
  const { rows } = await db.query(
    `INSERT INTO tasks (title, priority, status, deadline, assigned_to, created_by, list_id)
     VALUES ($1, $2, $3, ${TODAY} + $4::int, $5, $6, $7) RETURNING id`,
    [title, priority, status, dayOffset, assignees[0], ids.adminId, listId]
  );
  for (const userId of assignees) {
    await db.query('INSERT INTO task_assignees (task_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [rows[0].id, userId]);
  }
  return rows[0].id;
}

before(async () => {
  ids = await seedAll();
  listId = await createTestList('Sprint rappel');
  employeeToken = await login(EMPLOYEE.email);
  adminToken = await login(ADMIN.email);

  const employee = [ids.employeeId];
  await task('Rapport du jour', { dayOffset: 0, priority: 'NORMALE', assignees: employee });
  const urgentId = await task('Livraison client', { dayOffset: 0, priority: 'URGENT', status: 'EN_COURS', assignees: employee });
  await db.query(
    "INSERT INTO timelog (task_id, employee_id, start_time) VALUES ($1, $2, now() - interval '10 minutes')",
    [urgentId, ids.employeeId]
  );
  await task('Facture oubliée', { dayOffset: -3, assignees: employee });
  await task('Relance d’hier', { dayOffset: -1, priority: 'HAUTE', assignees: employee });
  await task('Partagée avec l’admin', { dayOffset: 0, assignees: [ids.adminId, ids.employeeId] });
  await task('Prévue demain', { dayOffset: 1, assignees: employee });
  await task('Déjà terminée', { dayOffset: -2, status: 'TERMINEE', assignees: employee });
  await task('Déjà confirmée', { dayOffset: 0, status: 'CONFIRMEE', assignees: employee });
  await task('Tâche de l’admin', { dayOffset: 0, assignees: [ids.adminId] });
});

after(async () => {
  await db.pool.end();
});

test('l’employé reçoit ses tâches du jour et ses tâches en retard, triées', async () => {
  const res = await request(app).get('/api/tasks/deadline-reminder').set(as(employeeToken));
  assert.equal(res.status, 200);

  assert.deepEqual(
    res.body.today.map((t) => t.title),
    ['Livraison client', 'Partagée avec l’admin', 'Rapport du jour']
  );
  assert.deepEqual(
    res.body.late.map((t) => [t.title, t.days_late]),
    [['Facture oubliée', 3], ['Relance d’hier', 1]]
  );
});

test('chaque tâche porte son chemin, sa session active et sa date au format AAAA-MM-JJ', async () => {
  const res = await request(app).get('/api/tasks/deadline-reminder').set(as(employeeToken));
  const urgent = res.body.today.find((t) => t.title === 'Livraison client');
  assert.equal(urgent.has_active_session, true);
  assert.equal(urgent.days_late, 0);
  assert.equal(urgent.list_name, 'Sprint rappel');
  assert.equal(urgent.folder_name, 'Dossier');
  assert.equal(urgent.space_name, 'ITEST');
  assert.match(urgent.deadline, /^\d{4}-\d{2}-\d{2}$/);
  const plain = res.body.today.find((t) => t.title === 'Rapport du jour');
  assert.equal(plain.has_active_session, false);
});

test('les tâches terminées, futures ou d’un autre utilisateur sont exclues', async () => {
  const res = await request(app).get('/api/tasks/deadline-reminder').set(as(employeeToken));
  const titles = [...res.body.today, ...res.body.late].map((t) => t.title);
  for (const excluded of ['Prévue demain', 'Déjà terminée', 'Déjà confirmée', 'Tâche de l’admin']) {
    assert.ok(!titles.includes(excluded), `${excluded} ne devrait pas apparaître`);
  }
});

test('le rappel est réservé aux employés connectés', async () => {
  assert.equal((await request(app).get('/api/tasks/deadline-reminder').set(as(adminToken))).status, 403);
  assert.equal((await request(app).get('/api/tasks/deadline-reminder')).status, 401);
});
