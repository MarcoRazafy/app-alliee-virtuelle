require('./setupTestDb');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../../src/app');
const db = require('../../src/config/database');
const { seedAll, PASSWORD, ADMIN, EMPLOYEE } = require('./seed');

let adminToken;
let employeeToken;
let taskId;
let otherTaskId;

const as = (token) => ({ Authorization: `Bearer ${token}` });

async function login(identifier) {
  const res = await request(app).post('/api/auth/login').send({ identifier, password: PASSWORD });
  return res.body.token;
}

function futureDate(daysAhead = 7) {
  return new Date(Date.now() + daysAhead * 86400000).toISOString().slice(0, 10);
}

before(async () => {
  const { employeeId } = await seedAll();
  const space = await db.query("INSERT INTO task_spaces (name) VALUES ('ITEST externes') RETURNING id");
  const folder = await db.query("INSERT INTO task_folders (space_id, name) VALUES ($1, 'Projet') RETURNING id", [
    space.rows[0].id,
  ]);
  const list = await db.query("INSERT INTO task_lists (folder_id, name) VALUES ($1, 'Liste') RETURNING id", [
    folder.rows[0].id,
  ]);
  adminToken = await login(ADMIN.email);
  employeeToken = await login(EMPLOYEE.email);

  const makeTask = async (title) => {
    const res = await request(app)
      .post('/api/tasks')
      .set(as(adminToken))
      .send({ title, priority: 'NORMALE', deadline: futureDate(), assigned_to: employeeId, list_id: list.rows[0].id });
    assert.equal(res.status, 201);
    return res.body.id;
  };
  taskId = await makeTask('Maquette avec un prestataire');
  otherTaskId = await makeTask('Autre tâche');
});

after(async () => {
  await db.pool.end();
});

test("l'admin crée un externe ; le nom est obligatoire et l'e-mail doit être valide", async () => {
  const noName = await request(app).post('/api/external-users').set(as(adminToken)).send({ full_name: '   ' });
  assert.equal(noName.status, 400);
  assert.match(noName.body.error, /nom est obligatoire/);

  const badEmail = await request(app)
    .post('/api/external-users')
    .set(as(adminToken))
    .send({ full_name: 'Julien Morel', email: 'pas-un-email' });
  assert.equal(badEmail.status, 400);

  const created = await request(app)
    .post('/api/external-users')
    .set(as(adminToken))
    .send({ full_name: '  Julien Morel ', company: 'Studio Pixel', email: 'julien@studiopixel.test', phone: '' });
  assert.equal(created.status, 201);
  assert.equal(created.body.full_name, 'Julien Morel');
  assert.equal(created.body.phone, null);
  assert.equal(created.body.is_active, true);
});

test("un employé ne peut ni voir ni créer d'externes", async () => {
  assert.equal((await request(app).get('/api/external-users').set(as(employeeToken))).status, 403);
  const res = await request(app).post('/api/external-users').set(as(employeeToken)).send({ full_name: 'X' });
  assert.equal(res.status, 403);
});

test("un externe s'ajoute à une tâche ; l'employé voit son nom mais pas son contact", async () => {
  const [external] = (await request(app).get('/api/external-users').set(as(adminToken))).body;

  const added = await request(app)
    .post(`/api/tasks/${taskId}/external-assignees`)
    .set(as(adminToken))
    .send({ external_user_id: external.id });
  assert.equal(added.status, 200);
  assert.deepEqual(added.body.external_assignees.map((e) => e.full_name), ['Julien Morel']);

  const again = await request(app)
    .post(`/api/tasks/${taskId}/external-assignees`)
    .set(as(adminToken))
    .send({ external_user_id: external.id });
  assert.equal(again.status, 400);

  const seen = await request(app).get(`/api/tasks/${taskId}`).set(as(employeeToken));
  assert.equal(seen.status, 200);
  assert.equal(seen.body.external_assignees.length, 1);
  assert.equal(seen.body.external_assignees[0].company, 'Studio Pixel');
  assert.equal(seen.body.external_assignees[0].email, undefined, 'le contact reste réservé à l’admin');
  assert.equal(seen.body.assignees.length, 1, 'les assignés de l’équipe ne changent pas');

  const forbidden = await request(app)
    .post(`/api/tasks/${otherTaskId}/external-assignees`)
    .set(as(employeeToken))
    .send({ external_user_id: external.id });
  assert.equal(forbidden.status, 403);

  const list = (await request(app).get('/api/external-users').set(as(adminToken))).body;
  assert.equal(list[0].open_tasks, 1);
});

test('un externe archivé sort de la liste, reste sur ses tâches et ne peut plus être assigné', async () => {
  const [external] = (await request(app).get('/api/external-users').set(as(adminToken))).body;
  const archived = await request(app)
    .patch(`/api/external-users/${external.id}`)
    .set(as(adminToken))
    .send({ is_active: false });
  assert.equal(archived.status, 200);
  assert.equal(archived.body.is_active, false);
  assert.equal(archived.body.full_name, 'Julien Morel', 'une modification partielle garde le nom');

  assert.equal((await request(app).get('/api/external-users').set(as(adminToken))).body.length, 0);
  assert.equal((await request(app).get('/api/external-users?archived=1').set(as(adminToken))).body.length, 1);

  const onTask = await request(app).get(`/api/tasks/${taskId}`).set(as(adminToken));
  assert.equal(onTask.body.external_assignees.length, 1);

  const refused = await request(app)
    .post(`/api/tasks/${otherTaskId}/external-assignees`)
    .set(as(adminToken))
    .send({ external_user_id: external.id });
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, /archivé/);
});

test("l'admin retire un externe d'une tâche", async () => {
  const [external] = (await request(app).get('/api/external-users?archived=1').set(as(adminToken))).body;
  const removed = await request(app)
    .delete(`/api/tasks/${taskId}/external-assignees/${external.id}`)
    .set(as(adminToken));
  assert.equal(removed.status, 200);
  assert.deepEqual(removed.body.external_assignees, []);

  const twice = await request(app)
    .delete(`/api/tasks/${taskId}/external-assignees/${external.id}`)
    .set(as(adminToken));
  assert.equal(twice.status, 400);
});
