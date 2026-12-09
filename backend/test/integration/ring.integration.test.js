require('./setupTestDb');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../../src/app');
const db = require('../../src/config/database');
const { seedAll, PASSWORD, ADMIN, EMPLOYEE } = require('./seed');

let ids;
let employeeToken;
let adminToken;
const as = (token) => ({ Authorization: `Bearer ${token}` });

async function login(identifier) {
  const res = await request(app).post('/api/auth/login').send({ identifier, password: PASSWORD });
  return res.body.token;
}

before(async () => {
  ids = await seedAll();
  employeeToken = await login(EMPLOYEE.email);
  adminToken = await login(ADMIN.email);
});

after(async () => {
  await db.pool.end();
});

test('un admin fait sonner un employé actif : réponse hors ligne et trace dans le journal', async () => {
  const res = await request(app).post(`/api/users/${ids.employeeId}/ring`).set(as(adminToken));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { online: false, push: false });

  const audit = await db.query("SELECT user_id, entity_id FROM audit_log WHERE action = 'RING_USER'");
  assert.equal(audit.rows.length, 1);
  assert.equal(audit.rows[0].user_id, ids.adminId);
  assert.equal(audit.rows[0].entity_id, ids.employeeId);
});

test('un employé ne peut pas faire sonner un collègue', async () => {
  const res = await request(app).post(`/api/users/${ids.adminId}/ring`).set(as(employeeToken));
  assert.equal(res.status, 403);
});

test('refus : soi-même, compte non actif, utilisateur inconnu ou identifiant invalide', async () => {
  assert.equal((await request(app).post(`/api/users/${ids.adminId}/ring`).set(as(adminToken))).status, 400);
  assert.equal((await request(app).post(`/api/users/${ids.pendingId}/ring`).set(as(adminToken))).status, 400);
  const unknown = '00000000-0000-4000-8000-000000000000';
  assert.equal((await request(app).post(`/api/users/${unknown}/ring`).set(as(adminToken))).status, 404);
  assert.equal((await request(app).post('/api/users/pas-un-uuid/ring').set(as(adminToken))).status, 404);
});
