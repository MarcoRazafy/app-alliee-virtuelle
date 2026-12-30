require('./setupTestDb');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../../src/app');
const db = require('../../src/config/database');
const { seedAll, createTestList, PASSWORD, ADMIN, EMPLOYEE } = require('./seed');

let adminToken;
let employeeToken;
let folderId;

const as = (token) => ({ Authorization: `Bearer ${token}` });
const url = () => `/api/client-reports/folders/${folderId}`;

async function login(identifier) {
  const res = await request(app).post('/api/auth/login').send({ identifier, password: PASSWORD });
  return res.body.token;
}

before(async () => {
  await seedAll();
  const listId = await createTestList('Mise en page');
  const { rows } = await db.query('SELECT folder_id FROM task_lists WHERE id = $1', [listId]);
  folderId = rows[0].folder_id;
  adminToken = await login(ADMIN.email);
  employeeToken = await login(EMPLOYEE.email);
});

after(async () => {
  await db.pool.end();
});

const layout = {
  styles: { title: { b: false, i: true, color: '#c02626', size: 42 } },
  hidden: ['secDates', 'all:task-note'],
  rewrites: { month: { from: 'Décembre 2026', text: 'Fin 2026' } },
};

test('la mise en page du rapport est enregistrée puis relue', async () => {
  const saved = await request(app).put(`${url()}/branding`).set(as(adminToken)).send({ layout });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.layout, layout);
  const read = await request(app).get(url()).set(as(adminToken));
  assert.deepEqual(read.body.branding.layout, layout);
});

test('un enregistrement sans mise en page garde celle qui existe', async () => {
  const saved = await request(app).put(`${url()}/branding`).set(as(adminToken)).send({ brand: '#112233' });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.layout, layout);
});

test('une mise en page invalide est refusée', async () => {
  const res = await request(app)
    .put(`${url()}/branding`)
    .set(as(adminToken))
    .send({ layout: { styles: { title: { color: 'red' } } } });
  assert.equal(res.status, 400);
});

test("l'employé ne peut pas changer la mise en page", async () => {
  const res = await request(app).put(`${url()}/branding`).set(as(employeeToken)).send({ layout });
  assert.equal(res.status, 403);
});
