require('./setupTestDb');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../../src/app');
const db = require('../../src/config/database');
const userModel = require('../../src/models/user.model');
const { businessDayNow } = require('../../src/utils/businessDay');
const { seedAll, createTestList, PASSWORD, ADMIN, EMPLOYEE } = require('./seed');

let ids;
let employeeToken;
let adminToken;
const as = (token) => ({ Authorization: `Bearer ${token}` });

async function login(identifier) {
  const res = await request(app).post('/api/auth/login').send({ identifier, password: PASSWORD });
  return res.body.token;
}

function sameDayYearsAgo(ymd, years) {
  const [y, m, d] = ymd.split('-');
  return `${Number(y) - years}-${m}-${d}`;
}

before(async () => {
  ids = await seedAll();
  employeeToken = await login(EMPLOYEE.email);
  adminToken = await login(ADMIN.email);
});

after(async () => {
  await db.pool.end();
});

test('l’anniversaire du jour est renvoyé à tout utilisateur connecté, sans l’année de naissance', async () => {
  const today = businessDayNow();
  await db.query('UPDATE users SET birth_date = $1 WHERE id = $2', [sameDayYearsAgo(today, 30), ids.employeeId]);
  await db.query('UPDATE users SET birth_date = $1 WHERE id = $2', [sameDayYearsAgo(today, 25), ids.pendingId]);
  await db.query("UPDATE users SET birth_date = '1990-01-01' WHERE id = $1", [ids.adminId]);
  if (today.slice(5) === '01-01') await db.query("UPDATE users SET birth_date = '1990-06-15' WHERE id = $1", [ids.adminId]);

  for (const token of [employeeToken, adminToken]) {
    const res = await request(app).get('/api/users/birthdays/today').set(as(token));
    assert.equal(res.status, 200);
    assert.equal(res.body.date, today);
    assert.deepEqual(res.body.people.map((p) => p.id), [ids.employeeId], 'seul le compte actif né ce jour-là');
    const person = res.body.people[0];
    assert.equal(person.first_name, 'Employe');
    assert.equal(typeof person.has_avatar, 'boolean');
    assert.equal(person.birth_date, undefined);
  }

  assert.equal((await request(app).get('/api/users/birthdays/today')).status, 401);
});

test('aucun anniversaire : la liste est vide', async () => {
  await db.query('UPDATE users SET birth_date = NULL');
  const res = await request(app).get('/api/users/birthdays/today').set(as(employeeToken));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.people, []);
});

test('un anniversaire du 29 février est fêté le 28 les années non bissextiles', async () => {
  await db.query("UPDATE users SET birth_date = '2000-02-29' WHERE id = $1", [ids.employeeId]);
  assert.deepEqual((await userModel.findBirthdaysOn('2027-02-28')).map((p) => p.id), [ids.employeeId]);
  assert.deepEqual(await userModel.findBirthdaysOn('2028-02-28'), []);
  assert.deepEqual((await userModel.findBirthdaysOn('2028-02-29')).map((p) => p.id), [ids.employeeId]);
  assert.deepEqual(await userModel.findBirthdaysOn('2027-03-01'), []);
});

test('les nouveaux emojis sont acceptés en réaction aux messages, les autres refusés', async () => {
  const sent = await request(app)
    .post(`/api/messages/private/${ids.adminId}`)
    .set(as(employeeToken))
    .send({ content: 'Bonjour !' });
  assert.equal(sent.status, 201);

  const love = await request(app).post(`/api/messages/${sent.body.id}/react`).set(as(adminToken)).send({ emoji: '🥰' });
  assert.equal(love.status, 200);
  assert.ok(love.body.reactions.some((r) => r.emoji === '🥰' && r.count === 1));

  const old = await request(app).post(`/api/messages/${sent.body.id}/react`).set(as(adminToken)).send({ emoji: '👍' });
  assert.equal(old.status, 200);

  const refused = await request(app).post(`/api/messages/${sent.body.id}/react`).set(as(adminToken)).send({ emoji: '🤖' });
  assert.equal(refused.status, 400);
});

test('les commentaires de tâche acceptent ✔️ et les nouveaux emojis', async () => {
  const listId = await createTestList('Réactions');
  const { rows } = await db.query(
    `INSERT INTO tasks (title, priority, status, deadline, assigned_to, created_by, list_id)
     VALUES ('Tâche commentée', 'NORMALE', 'VALIDEE', '2026-12-31', $1, $2, $3) RETURNING id`,
    [ids.employeeId, ids.adminId, listId]
  );
  const taskId = rows[0].id;
  await db.query('INSERT INTO task_assignees (task_id, user_id) VALUES ($1, $2)', [taskId, ids.employeeId]);

  const comment = await request(app).post(`/api/tasks/${taskId}/comments`).set(as(employeeToken)).send({ content: 'Terminé ✅' });
  assert.equal(comment.status, 201);
  const url = `/api/tasks/${taskId}/comments/${comment.body.id}/reactions`;

  for (const emoji of ['✔️', '🥰', '🎉']) {
    const res = await request(app).post(url).set(as(adminToken)).send({ emoji });
    assert.equal(res.status, 200, emoji);
  }
  const last = await request(app).post(url).set(as(employeeToken)).send({ emoji: '🥰' });
  assert.deepEqual(
    last.body.reactions.map((r) => [r.emoji, r.count]),
    [['✔️', 1], ['🥰', 2], ['🎉', 1]]
  );

  assert.equal((await request(app).post(url).set(as(adminToken)).send({ emoji: '🤖' })).status, 400);
});
