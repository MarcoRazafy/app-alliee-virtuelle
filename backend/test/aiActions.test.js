const test = require('node:test');
const assert = require('node:assert/strict');
const { normalize, findOne, declarationsFor, prepare, runHandler, ActionError } = require('../src/services/aiActions');
const { extractFunctionCall, toGeminiPayload } = require('../src/config/gemini');

test('normalize ignore accents, casse et espaces', () => {
  assert.equal(normalize('  Équipe   Création '), 'equipe creation');
});

test('findOne préfère la correspondance exacte à « contient »', () => {
  const items = [{ name: 'Clients' }, { name: 'Clients VIP' }];
  assert.equal(findOne(items, 'clients', { label: "l'espace" }).name, 'Clients');
});

test('findOne refuse de deviner quand plusieurs éléments correspondent', () => {
  const items = [{ name: 'Site web Hope' }, { name: 'Site web CanCham' }];
  assert.throws(() => findOne(items, 'site web', { label: 'la tâche' }), (err) => {
    assert.ok(err instanceof ActionError);
    assert.match(err.message, /Plusieurs résultats/);
    return true;
  });
});

test('findOne signale un élément introuvable', () => {
  assert.throws(() => findOne([{ name: 'A' }], 'zzz', { label: 'le projet' }), /Je ne trouve pas le projet/);
});

test('chaque rôle ne voit que ses propres actions', () => {
  const admin = declarationsFor('ADMIN').map((d) => d.name);
  const employee = declarationsFor('EMPLOYEE').map((d) => d.name);
  assert.ok(admin.includes('publier_annonce'));
  assert.ok(!admin.includes('demarrer_chrono'));
  assert.ok(employee.includes('demarrer_chrono'));
  assert.ok(!employee.includes('publier_annonce'));
});

test("un employé ne peut pas préparer une action d'admin", async () => {
  await assert.rejects(prepare('publier_annonce', { titre: 'x', texte: 'y' }, { id: 'u', role: 'EMPLOYEE' }), ActionError);
});

test('publier_annonce prépare un résumé sans rien exécuter', async () => {
  const prepared = await prepare('publier_annonce', { titre: 'Réunion', texte: 'Lundi 9 h', importante: true }, { role: 'ADMIN' });
  assert.deepEqual(prepared.params, { titre: 'Réunion', texte: 'Lundi 9 h', importante: true });
  assert.match(prepared.summary, /importante « Réunion »/);
});

test('runHandler renvoie le JSON du contrôleur ou lève son message', async () => {
  const ok = await runHandler((req, res) => res.status(201).json({ id: req.params.id }), { params: { id: 7 } });
  assert.deepEqual(ok, { id: 7 });
  await assert.rejects(
    runHandler((req, res) => res.status(403).json({ error: 'Accès refusé' }), {}),
    (err) => err instanceof ActionError && err.message === 'Accès refusé'
  );
});

test('Gemini : les fonctions sont envoyées et un appel de fonction est lu', () => {
  const payload = toGeminiPayload([{ role: 'user', content: 'salut' }], [{ name: 'arreter_chrono' }]);
  assert.deepEqual(payload.tools, [{ functionDeclarations: [{ name: 'arreter_chrono' }] }]);
  const call = extractFunctionCall({
    candidates: [{ content: { parts: [{ functionCall: { name: 'arreter_chrono', args: {} } }] } }],
  });
  assert.deepEqual(call, { name: 'arreter_chrono', args: {} });
});
