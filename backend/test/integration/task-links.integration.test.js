require('./setupTestDb');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../../src/app');
const db = require('../../src/config/database');
const { seedAll, createTestList, PASSWORD, ADMIN, EMPLOYEE } = require('./seed');

let adminToken;
let employeeToken;
let taskId;
let privateTaskId;

const as = (token) => ({ Authorization: `Bearer ${token}` });

async function login(identifier) {
  const res = await request(app).post('/api/auth/login').send({ identifier, password: PASSWORD });
  return res.body.token;
}

function futureDate(daysAhead = 7) {
  return new Date(Date.now() + daysAhead * 86400000).toISOString().slice(0, 10);
}

before(async () => {
  const { adminId, employeeId } = await seedAll();
  const listId = await createTestList('Liens');
  adminToken = await login(ADMIN.email);
  employeeToken = await login(EMPLOYEE.email);

  const makeTask = async (title, assignedTo) => {
    const res = await request(app)
      .post('/api/tasks')
      .set(as(adminToken))
      .send({ title, priority: 'NORMALE', deadline: futureDate(), assigned_to: assignedTo, list_id: listId });
    assert.equal(res.status, 201);
    return res.body.id;
  };
  taskId = await makeTask('Maquette du site', employeeId);
  privateTaskId = await makeTask("Tâche de l'admin", adminId);
});

after(async () => {
  await db.pool.end();
});

test("l'employé ajoute un lien à sa tâche ; « www… » reçoit https://", async () => {
  const res = await request(app)
    .post(`/api/tasks/${taskId}/links`)
    .set(as(employeeToken))
    .send({ url: ' www.canva.com/design/maquette ' });
  assert.equal(res.status, 201);
  assert.equal(res.body.url, 'https://www.canva.com/design/maquette');

  const list = await request(app).get(`/api/tasks/${taskId}/links`).set(as(adminToken));
  assert.equal(list.status, 200);
  assert.equal(list.body.length, 1);
  assert.equal(list.body[0].added_by_name, 'Employe Integration');
});

test('un lien qui n’est pas une adresse web est refusé', async () => {
  for (const url of ['javascript:alert(1)', 'pas un lien', '', 'ftp://serveur.test/x']) {
    const res = await request(app).post(`/api/tasks/${taskId}/links`).set(as(employeeToken)).send({ url });
    assert.equal(res.status, 400, url);
  }
});

test("l'employé ne voit pas les liens d'une tâche qui n'est pas la sienne", async () => {
  assert.equal((await request(app).get(`/api/tasks/${privateTaskId}/links`).set(as(employeeToken))).status, 403);
  const add = await request(app)
    .post(`/api/tasks/${privateTaskId}/links`)
    .set(as(employeeToken))
    .send({ url: 'https://exemple.test' });
  assert.equal(add.status, 403);
});

test("l'employé supprime seulement ses liens ; l'admin peut tout supprimer", async () => {
  const adminLink = await request(app)
    .post(`/api/tasks/${taskId}/links`)
    .set(as(adminToken))
    .send({ url: 'https://docs.google.com/document/d/brief' });
  assert.equal(adminLink.status, 201);

  const refused = await request(app).delete(`/api/tasks/${taskId}/links/${adminLink.body.id}`).set(as(employeeToken));
  assert.equal(refused.status, 403);

  const list = await request(app).get(`/api/tasks/${taskId}/links`).set(as(employeeToken));
  const ownLink = list.body.find((l) => l.url.includes('canva'));
  assert.equal((await request(app).delete(`/api/tasks/${taskId}/links/${ownLink.id}`).set(as(employeeToken))).status, 200);
  assert.equal((await request(app).delete(`/api/tasks/${taskId}/links/${adminLink.body.id}`).set(as(adminToken))).status, 200);

  const remaining = await request(app).get(`/api/tasks/${taskId}/links`).set(as(adminToken));
  assert.equal(remaining.body.length, 0);
});

test("la note de la tâche est partagée : l'employé l'écrit, l'admin la voit et la modifie", async () => {
  const empty = await request(app).get(`/api/tasks/${taskId}`).set(as(employeeToken));
  assert.equal(empty.body.note, null);

  const written = await request(app)
    .put(`/api/tasks/${taskId}/note`)
    .set(as(employeeToken))
    .send({ content: '  Le client veut la V2 avant vendredi.  ' });
  assert.equal(written.status, 200);
  assert.equal(written.body.note.content, 'Le client veut la V2 avant vendredi.');
  assert.equal(written.body.note.updated_by_name, 'Employe Integration');

  const seen = await request(app).get(`/api/tasks/${taskId}`).set(as(adminToken));
  assert.equal(seen.body.note.content, 'Le client veut la V2 avant vendredi.');

  const edited = await request(app).put(`/api/tasks/${taskId}/note`).set(as(adminToken)).send({ content: 'Validé avec le client.' });
  assert.equal(edited.body.note.content, 'Validé avec le client.');
  assert.equal(edited.body.note.updated_by_name, 'Admin Integration');
});

test('une note vide efface la note ; trop longue ou tâche d’un autre : refusé', async () => {
  const cleared = await request(app).put(`/api/tasks/${taskId}/note`).set(as(employeeToken)).send({ content: '   ' });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.note, null);
  assert.equal((await request(app).get(`/api/tasks/${taskId}`).set(as(adminToken))).body.note, null);

  const tooLong = await request(app).put(`/api/tasks/${taskId}/note`).set(as(employeeToken)).send({ content: 'x'.repeat(2001) });
  assert.equal(tooLong.status, 400);

  const notMine = await request(app).put(`/api/tasks/${privateTaskId}/note`).set(as(employeeToken)).send({ content: 'Coucou' });
  assert.equal(notMine.status, 403);
});
