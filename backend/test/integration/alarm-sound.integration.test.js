require('./setupTestDb');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../../src/app');
const db = require('../../src/config/database');
const { seedAll, PASSWORD, ADMIN, EMPLOYEE } = require('./seed');

let employeeToken;
let adminToken;
const as = (token) => ({ Authorization: `Bearer ${token}` });

function wavBuffer(samples = 800) {
  const buf = Buffer.alloc(44 + samples * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + samples * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(8000, 24);
  buf.writeUInt32LE(16000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples * 2, 40);
  return buf;
}

async function login(identifier) {
  const res = await request(app).post('/api/auth/login').send({ identifier, password: PASSWORD });
  return res.body.token;
}

before(async () => {
  await seedAll();
  await db.query('TRUNCATE user_alarm_sounds, user_reminders');
  employeeToken = await login(EMPLOYEE.email);
  adminToken = await login(ADMIN.email);
});

after(async () => {
  await db.pool.end();
});

test('par défaut « bip » ; choix d’une sonnerie intégrée ; sonnerie inconnue refusée', async () => {
  const initial = await request(app).get('/api/auth/me/alarm-sound').set(as(employeeToken));
  assert.equal(initial.status, 200);
  assert.deepEqual(initial.body, { sound: 'bip', notification_sound: 'ding', custom: null });

  const chosen = await request(app).put('/api/auth/me/alarm-sound').set(as(employeeToken)).send({ sound: 'canard' });
  assert.equal(chosen.status, 200);
  assert.equal(chosen.body.sound, 'canard');

  assert.equal((await request(app).put('/api/auth/me/alarm-sound').set(as(employeeToken)).send({ sound: 'musique' })).status, 400);
  assert.equal((await request(app).put('/api/auth/me/alarm-sound').set(as(employeeToken)).send({ sound: 'custom' })).status, 400);
});

test('sonnerie importée : vrai son accepté et relu, faux son refusé', async () => {
  const fake = await request(app)
    .post('/api/auth/me/alarm-sound/file')
    .set(as(employeeToken))
    .attach('file', Buffer.from('<script>alert(1)</script> pas un son'), { filename: 'piege.mp3', contentType: 'audio/mpeg' });
  assert.equal(fake.status, 400);

  const real = await request(app)
    .post('/api/auth/me/alarm-sound/file')
    .set(as(employeeToken))
    .attach('file', wavBuffer(), { filename: 'ma-sonnerie.wav', contentType: 'audio/wav' });
  assert.equal(real.status, 200, JSON.stringify(real.body));
  assert.deepEqual(real.body, { sound: 'custom', notification_sound: 'ding', custom: { file_name: 'ma-sonnerie.wav' } });

  const file = await request(app).get('/api/auth/me/alarm-sound/file').set(as(employeeToken)).buffer(true);
  assert.equal(file.status, 200);
  assert.equal(file.headers['content-type'], 'audio/wav');
  assert.equal(file.headers['x-content-type-options'], 'nosniff');
  assert.equal(file.body.length, wavBuffer().length);
});

test('une vraie chanson (3 Mo) est acceptée, plus de 8 Mo refusé ; fichier non renvoyé s’il n’a pas changé', async () => {
  const song = wavBuffer(1.5 * 1024 * 1024);
  const ok = await request(app)
    .post('/api/auth/me/alarm-sound/file')
    .set(as(employeeToken))
    .attach('file', song, { filename: 'chanson.wav', contentType: 'audio/wav' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));

  const tooBig = await request(app)
    .post('/api/auth/me/alarm-sound/file')
    .set(as(employeeToken))
    .attach('file', wavBuffer(4.5 * 1024 * 1024), { filename: 'enorme.wav', contentType: 'audio/wav' });
  assert.equal(tooBig.status, 400);
  assert.match(tooBig.body.error, /8 Mo/);

  const first = await request(app).get('/api/auth/me/alarm-sound/file').set(as(employeeToken)).buffer(true);
  assert.equal(first.body.length, song.length);
  assert.ok(first.headers.etag);
  const again = await request(app).get('/api/auth/me/alarm-sound/file').set(as(employeeToken)).set('If-None-Match', first.headers.etag);
  assert.equal(again.status, 304, 'déjà dans le navigateur : rien à retélécharger');

  await request(app)
    .post('/api/auth/me/alarm-sound/file')
    .set(as(employeeToken))
    .attach('file', wavBuffer(), { filename: 'ma-sonnerie.wav', contentType: 'audio/wav' });
});

test('chaque compte a sa propre sonnerie, connexion obligatoire', async () => {
  const other = await request(app).get('/api/auth/me/alarm-sound').set(as(adminToken));
  assert.deepEqual(other.body, { sound: 'bip', notification_sound: 'ding', custom: null });
  assert.equal((await request(app).get('/api/auth/me/alarm-sound/file').set(as(adminToken))).status, 404);
  assert.equal((await request(app).get('/api/auth/me/alarm-sound')).status, 401);
  assert.equal((await request(app).get('/api/auth/me/alarm-sound/file')).status, 401);
});

test('supprimer la sonnerie importée revient à « bip »', async () => {
  const removed = await request(app).delete('/api/auth/me/alarm-sound/file').set(as(employeeToken));
  assert.equal(removed.status, 200);
  assert.deepEqual(removed.body, { sound: 'bip', notification_sound: 'ding', custom: null });
  assert.equal((await request(app).get('/api/auth/me/alarm-sound/file').set(as(employeeToken))).status, 404);
});

test('rappels : création (heure, temps de travail), validation, isolation, activation, suppression', async () => {
  const lunch = await request(app).post('/api/auth/me/reminders').set(as(employeeToken)).send({ kind: 'time', label: 'Pause déjeuner', at_time: '12:30' });
  assert.equal(lunch.status, 201, JSON.stringify(lunch.body));
  const worked = await request(app).post('/api/auth/me/reminders').set(as(employeeToken)).send({ kind: 'worked', label: 'Mi-journée', after_minutes: 240 });
  assert.equal(worked.status, 201);
  for (const bad of [{ kind: 'time', label: 'x', at_time: '25:00' }, { kind: 'worked', label: 'x', after_minutes: 0 }, { kind: 'time', label: '', at_time: '10:00' }, { kind: 'autre', label: 'x' }]) {
    assert.equal((await request(app).post('/api/auth/me/reminders').set(as(employeeToken)).send(bad)).status, 400, JSON.stringify(bad));
  }
  const mine = await request(app).get('/api/auth/me/reminders').set(as(employeeToken));
  assert.deepEqual(mine.body.map((r) => r.label), ['Pause déjeuner', 'Mi-journée']);
  assert.deepEqual((await request(app).get('/api/auth/me/reminders').set(as(adminToken))).body, []);
  assert.equal((await request(app).patch(`/api/auth/me/reminders/${lunch.body.id}`).set(as(adminToken)).send({ enabled: false })).status, 404);
  assert.equal((await request(app).delete(`/api/auth/me/reminders/${lunch.body.id}`).set(as(adminToken))).status, 404);
  const off = await request(app).patch(`/api/auth/me/reminders/${lunch.body.id}`).set(as(employeeToken)).send({ enabled: false });
  assert.equal(off.body.enabled, false);
  assert.equal((await request(app).delete(`/api/auth/me/reminders/${lunch.body.id}`).set(as(employeeToken))).status, 200);
  assert.equal((await request(app).get('/api/auth/me/reminders')).status, 401);
});

test('son des notifications : « ding » par défaut, choix enregistré, son inconnu refusé', async () => {
  const set = await request(app).put('/api/auth/me/notification-sound').set(as(employeeToken)).send({ sound: 'gouttes' });
  assert.equal(set.status, 200);
  assert.equal(set.body.notification_sound, 'gouttes');
  assert.equal((await request(app).put('/api/auth/me/notification-sound').set(as(employeeToken)).send({ sound: 'klaxon' })).status, 400);
  assert.equal((await request(app).put('/api/auth/me/notification-sound').send({ sound: 'pop' })).status, 401);
});
