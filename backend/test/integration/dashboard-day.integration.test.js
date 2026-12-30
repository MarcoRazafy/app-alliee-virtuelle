require('./setupTestDb');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../../src/app');
const db = require('../../src/config/database');
const businessDay = require('../../src/utils/businessDay');
const { seedAll, PASSWORD, ADMIN, EMPLOYEE } = require('./seed');

const today = businessDay.businessDayNow();
const dayStart = businessDay.businessDayStart(today);
const naive = (dt) => dt.toFormat('yyyy-MM-dd HH:mm:ss');
const as = (token) => ({ Authorization: `Bearer ${token}` });
let adminToken;
let employeeToken;
let workerId; // jamais connecté par l'API : ses sessions sont écrites ici, avec des heures connues
let adminId;

async function login(identifier) {
  return (await request(app).post('/api/auth/login').send({ identifier, password: PASSWORD })).body.token;
}

async function task(title, status, deadline) {
  const { rows } = await db.query(
    `INSERT INTO tasks (title, priority, status, deadline, assigned_to, created_by)
     VALUES ($1, 'NORMALE', $2, $3, $4, $5) RETURNING id`,
    [title, status, deadline, workerId, adminId]
  );
  return rows[0].id;
}

const logTime = (taskId, start, end) =>
  db.query('INSERT INTO timelog (task_id, employee_id, start_time, end_time) VALUES ($1, $2, $3, $4)', [
    taskId,
    workerId,
    naive(start),
    end ? naive(end) : null,
  ]);

const session = (start, end) =>
  db.query('INSERT INTO user_sessions (user_id, login_at, logout_at, last_seen_at) VALUES ($1, $2, $3, $3)', [
    workerId,
    start.toISO(),
    end.toISO(),
  ]);

const getDay = (token) => request(app).get('/api/dashboard/day').set(as(token));

before(async () => {
  adminId = (await seedAll()).adminId;
  adminToken = await login(ADMIN.email);
  employeeToken = await login(EMPLOYEE.email);
  const worker = await db.query(
    `INSERT INTO users (email, password_hash, full_name, first_name, last_name, username, role, status)
     VALUES ('itest.worker@alliee.test', 'x', 'Zoé Journée', 'Zoé', 'Journée', 'itest_worker', 'EMPLOYEE', 'ACTIF') RETURNING id`
  );
  workerId = worker.rows[0].id;
  const lateDate = dayStart.minus({ days: 3 }).toFormat('yyyy-MM-dd');
  const running = await task('En cours', 'EN_COURS', today);
  const late = await task('En retard', 'VALIDEE', lateDate);
  await task('À valider', 'TERMINEE', lateDate);
  await task('Déclarée', 'DECLAREE', today);
  await session(dayStart.minus({ hours: 10 }), dayStart.minus({ hours: 8 }));
  await session(dayStart.minus({ minutes: 30 }), dayStart.plus({ minutes: 1 }));
  await logTime(late, dayStart.minus({ hours: 9 }), dayStart.minus({ hours: 8 }));
  await logTime(late, dayStart, dayStart.plus({ seconds: 30 }));
  await logTime(running, dayStart.plus({ seconds: 40 }), null);
});
after(async () => {
  await db.pool.end();
});

test('la journée de l’équipe est réservée à l’administrateur', async () => {
  assert.equal((await getDay(employeeToken)).status, 403);
  assert.equal((await request(app).get('/api/dashboard/day')).status, 401);
});

test('les chronos et connexions du jour sont renvoyés avec leurs heures, pas ceux d’hier', async () => {
  const { status, body } = await getDay(adminToken);
  assert.equal(status, 200);
  assert.equal(body.date, today);
  const worker = body.employees.find((e) => e.id === workerId);
  assert.deepEqual(worker.entries.map((e) => e.task_title), ['En retard', 'En cours']);
  assert.equal(worker.entries[0].start, dayStart.toJSDate().toISOString(), 'l’heure du chrono est la bonne');
  assert.equal(worker.entries[1].end, null);
  assert.equal(worker.sessions.length, 1, 'la connexion terminée hier ne compte pas');
  assert.equal(worker.is_connected, false);
  assert.equal(body.employees.find((e) => e.id === adminId).is_connected, true);
});

test('les compteurs : connectés, chronos, retards par personne et tâches à valider', async () => {
  const { stats, late_by_employee: late } = (await getDay(adminToken)).body;
  assert.equal(stats.connected, 2);
  assert.equal(stats.team, 3);
  assert.equal(stats.timers_running, 1);
  assert.equal(stats.tasks_late, 1, 'une tâche terminée n’est plus en retard');
  assert.equal(stats.tasks_to_validate, 2);
  assert.deepEqual(late.map((row) => [row.id, row.count]), [[workerId, 1]]);
});

test('les heures par jour finissent par aujourd’hui et comptent hier à part', async () => {
  const { hours_by_day: hours } = (await getDay(adminToken)).body;
  assert.ok(hours.length <= 8);
  assert.equal(hours.at(-1).date, today);
  assert.ok(hours.at(-1).seconds >= 60);
  const yesterday = hours.find((d) => d.date === businessDay.businessDayShifted(-1));
  assert.equal(yesterday.seconds, 2 * 3600 + 30 * 60);
});

test('la fiche d’un employé donne le temps passé et la date de rendu de chaque tâche', async () => {
  const { rows } = await db.query("SELECT id FROM tasks WHERE title = 'À valider'");
  await db.query(
    `INSERT INTO audit_log (user_id, action, entity_type, entity_id) VALUES ($1, 'COMPLETE_TASK', 'task', $2)`,
    [workerId, rows[0].id]
  );
  await db.query("UPDATE timelog SET duration_seconds = 3600 WHERE end_time = $1", [naive(dayStart.minus({ hours: 8 }))]);
  const { status, body } = await request(app).get(`/api/users/${workerId}/detail`).set(as(adminToken));
  assert.equal(status, 200);
  const byTitle = Object.fromEntries(body.tasks.map((t) => [t.title, t]));
  assert.equal(body.tasks.length, 4, 'une ligne par tâche');
  assert.equal(byTitle['En retard'].time_spent_seconds, 3600);
  assert.ok(byTitle['À valider'].completed_at);
  assert.equal(byTitle['En cours'].completed_at, null);
  assert.equal(byTitle['En cours'].time_spent_seconds, 0);
});
