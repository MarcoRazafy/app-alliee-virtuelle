require('./setupTestDb');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../../src/app');
const db = require('../../src/config/database');
const { seedAll, PASSWORD, ADMIN, EMPLOYEE } = require('./seed');

const WEEK = '2026-11-23';
let adminToken;
let employeeToken;
let employeeId;
let adminId;
let bilanId;
let paieId;
let otherListId;

const as = (token) => ({ Authorization: `Bearer ${token}` });

async function login(identifier) {
  const res = await request(app).post('/api/auth/login').send({ identifier, password: PASSWORD });
  return res.body.token;
}

async function task(title, listId, assignees) {
  const { rows } = await db.query(
    `INSERT INTO tasks (title, priority, status, deadline, assigned_to, created_by, list_id)
     VALUES ($1, 'NORMALE', 'EN_COURS', '2026-12-31', $2, $3, $4) RETURNING id`,
    [title, assignees[0], adminId, listId]
  );
  for (const userId of assignees) {
    await db.query('INSERT INTO task_assignees (task_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [rows[0].id, userId]);
  }
  return rows[0].id;
}

const logTime = (taskId, userId, start, seconds) =>
  db.query(
    `INSERT INTO timelog (task_id, employee_id, start_time, end_time, duration_seconds)
     VALUES ($1, $2, $3::timestamp, $3::timestamp + make_interval(secs => $4), $4)`,
    [taskId, userId, start, seconds]
  );

before(async () => {
  const ids = await seedAll();
  employeeId = ids.employeeId;
  adminId = ids.adminId;
  await db.query('TRUNCATE task_spaces CASCADE');
  const space = await db.query("INSERT INTO task_spaces (name) VALUES ('Clients actifs') RETURNING id");
  const folder = await db.query("INSERT INTO task_folders (space_id, name) VALUES ($1, 'Paule Voisard') RETURNING id", [
    space.rows[0].id,
  ]);
  bilanId = (await db.query("INSERT INTO task_lists (folder_id, name) VALUES ($1, 'Bilan') RETURNING id", [folder.rows[0].id]))
    .rows[0].id;
  paieId = (await db.query("INSERT INTO task_lists (folder_id, name) VALUES ($1, 'Paie') RETURNING id", [folder.rows[0].id]))
    .rows[0].id;

  const todo = await task('TO DO journalier', bilanId, [employeeId, adminId]);
  const loose = await task('Tâche sans projet', null, [employeeId]);
  await logTime(todo, employeeId, '2026-11-24 10:00:00', 3600);
  await logTime(todo, employeeId, '2026-11-24 14:00:00', 1200);
  await logTime(todo, employeeId, '2026-11-26 09:00:00', 600);
  await logTime(loose, employeeId, '2026-11-24 11:00:00', 300);
  await logTime(todo, employeeId, '2026-11-17 10:00:00', 999);
  await logTime(todo, adminId, '2026-11-25 10:00:00', 700);
  otherListId = (await db.query("INSERT INTO task_lists (folder_id, name) VALUES ($1, 'Secret') RETURNING id", [folder.rows[0].id]))
    .rows[0].id;
  const secret = await task('Tâche admin', otherListId, [adminId]);
  await logTime(secret, adminId, '2026-11-24 09:00:00', 400);

  adminToken = await login(ADMIN.email);
  employeeToken = await login(EMPLOYEE.email);
});

after(async () => {
  await db.pool.end();
});

test('temps par projet et par jour : tous les projets, ceux qui ont du temps en tête', async () => {
  const res = await request(app).get(`/api/stats/weekly-projects?week_start_date=${WEEK}`).set(as(adminToken));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.days.length, 7);
  const [first, ...others] = res.body.projects;
  assert.equal(first.id, bilanId);
  assert.deepEqual(first.path, ['Clients actifs', 'Paule Voisard', 'Bilan']);
  assert.equal(first.by_day['2026-11-24'], 4800);
  assert.equal(first.by_day['2026-11-26'], 600);
  assert.equal(first.total_seconds, 6100, 'le temps de la semaine précédente n’est pas compté');
  const paie = others.find((p) => p.id === paieId);
  assert.equal(paie.total_seconds, 0, 'un projet sans temps est quand même listé');
  const none = others.find((p) => p.id === 'sans-projet');
  assert.equal(none.total_seconds, 300);
});

test('relevé d’un projet : tâches par jour avec les personnes assignées', async () => {
  const res = await request(app)
    .get(`/api/stats/project-timelog?list_id=${bilanId}&week_start_date=${WEEK}`)
    .set(as(adminToken));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.project.name, 'Bilan');
  assert.deepEqual(res.body.project.path, ['Clients actifs', 'Paule Voisard']);
  const monday = res.body.entries_by_day['2026-11-24'];
  assert.equal(monday.length, 2);
  assert.equal(monday[0].task_title, 'TO DO journalier');
  assert.deepEqual(monday[0].people, ['Admin Integration', 'Employe Integration']);
  assert.deepEqual([...monday[0].people_ids].sort(), [adminId, employeeId].sort());
  assert.equal(res.body.total_seconds, 6100);

  const none = await request(app)
    .get(`/api/stats/project-timelog?list_id=sans-projet&week_start_date=${WEEK}`)
    .set(as(adminToken));
  assert.equal(none.status, 200);
  assert.equal(none.body.total_seconds, 300);
});

test('employé : seulement ses projets et son propre temps', async () => {
  const res = await request(app).get(`/api/stats/weekly-projects?week_start_date=${WEEK}`).set(as(employeeToken));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const ids = res.body.projects.map((p) => p.id);
  assert.ok(ids.includes(bilanId));
  assert.ok(!ids.includes(paieId), 'un projet où il n’a pas travaillé n’est pas listé');
  assert.equal(res.body.projects.find((p) => p.id === bilanId).total_seconds, 5400);
  assert.ok(!ids.includes(otherListId), 'le projet d’un autre n’apparaît pas');
  const adminView = await request(app).get(`/api/stats/weekly-projects?week_start_date=${WEEK}`).set(as(adminToken));
  assert.equal(adminView.body.projects.find((p) => p.id === bilanId).total_seconds, 6100);

  const sheet = await request(app)
    .get(`/api/stats/project-timelog?list_id=${bilanId}&week_start_date=${WEEK}`)
    .set(as(employeeToken));
  assert.equal(sheet.status, 200);
  assert.equal(sheet.body.total_seconds, 5400, 'le temps de l’admin sur le même projet est exclu');
  const monday = sheet.body.entries_by_day['2026-11-24'];
  assert.ok(monday.every((e) => e.employee_id === employeeId));
  assert.deepEqual(monday[0].people, ['Employe Integration']);

  const forbidden = await request(app)
    .get(`/api/stats/project-timelog?list_id=${otherListId}&week_start_date=${WEEK}`)
    .set(as(employeeToken));
  assert.equal(forbidden.status, 404);
  assert.equal((await request(app).get(`/api/stats/project-timelog?list_id=${paieId}`).set(as(employeeToken))).status, 404);
});

test('paramètres contrôlés', async () => {
  assert.equal((await request(app).get('/api/stats/project-timelog?list_id=x').set(as(adminToken))).status, 400);
  assert.equal(
    (await request(app).get('/api/stats/project-timelog?list_id=00000000-0000-0000-0000-000000000000').set(as(adminToken))).status,
    404
  );
  assert.equal((await request(app).get('/api/stats/weekly-projects?week_start_date=hier').set(as(adminToken))).status, 400);
});
