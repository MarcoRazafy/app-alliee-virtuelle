const test = require('node:test');
const assert = require('node:assert/strict');
const { pickModel } = require('../src/config/groq');

test('choisit un modèle de discussion actif, dans l’ordre de préférence', () => {
  const models = [
    { id: 'whisper-large-v3', active: true },
    { id: 'meta-llama/llama-prompt-guard-2-86m', active: true },
    { id: 'llama-3.1-8b-instant', active: true },
    { id: 'openai/gpt-oss-120b', active: false },
    { id: 'llama-3.3-70b-versatile', active: true },
  ];
  assert.equal(pickModel(models), 'llama-3.3-70b-versatile');
  assert.equal(pickModel([...models, { id: 'openai/gpt-oss-120b', active: true }]), 'openai/gpt-oss-120b');
  assert.equal(pickModel([{ id: 'openai/gpt-oss-120b' }, { id: 'llama-3.3-70b-versatile' }]), 'openai/gpt-oss-120b');
});

test('se rabat sur n’importe quel modèle de discussion, ou rien', () => {
  assert.equal(pickModel([{ id: 'whisper-large-v3' }, { id: 'nouveau-modele' }]), 'nouveau-modele');
  assert.equal(pickModel([{ id: 'whisper-large-v3' }]), null);
  assert.equal(pickModel(undefined), null);
});
