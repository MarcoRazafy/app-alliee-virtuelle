const env = require('./env');

const GROQ_API_URL = 'https://api.groq.com/openai/v1';
const PLACEHOLDER_KEY = 'your_groq_key_here';
const MAX_RETRIES = 3;
const EXCLUDED_MODEL_RE = /whisper|tts|guard|playai|orpheus|distil|compound|embed|vision/i;
const PREFERRED_MODELS = [/gpt-oss-120b/i, /llama-4-maverick/i, /llama-3\.3-70b/i, /70b/i, /gpt-oss/i, /llama/i, /qwen/i, /kimi/i];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let resolvedModel = null;

function groqError(message, status, details) {
  const err = new Error(message);
  err.status = status;
  if (details) err.details = details;
  return err;
}

function pickModel(models) {
  const usable = (models || []).filter((model) => model && model.id && model.active !== false && !EXCLUDED_MODEL_RE.test(model.id));
  for (const pattern of PREFERRED_MODELS) {
    const found = usable.find((model) => pattern.test(model.id));
    if (found) return found.id;
  }
  return usable[0]?.id || null;
}

function request(path, init = {}) {
  return fetch(`${GROQ_API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.groqApiKey}`, ...init.headers },
  }).catch(() => {
    throw groqError("Impossible de contacter l'API Groq (problème réseau)", 502);
  });
}

async function activeModel() {
  if (env.groqModel) return env.groqModel;
  if (resolvedModel) return resolvedModel;
  const response = await request('/models');
  if (!response.ok) throw await failure(response);
  const data = await response.json();
  resolvedModel = pickModel(data.data);
  if (!resolvedModel) throw groqError('Assistant IA indisponible : aucun modèle de discussion actif chez Groq.', 502);
  return resolvedModel;
}

async function failure(response) {
  const body = await response.text();
  if (response.status === 429) {
    return groqError(
      "L'assistant est momentanément saturé (limite de requêtes Groq atteinte). Patientez quelques secondes puis réessayez.",
      429,
      body
    );
  }
  if (response.status === 401) return groqError('Clé API Groq invalide ou expirée (GROQ_API_KEY).', 502, body);
  if (response.status === 413) {
    console.warn('Groq 413 :', body.slice(0, 300));
    const err = groqError(
      "Trop de données envoyées d'un coup pour la limite gratuite de Groq. Ouvrez une nouvelle conversation ou réessayez dans une minute.",
      502,
      body
    );
    err.tooLarge = true;
    return err;
  }
  return groqError(`Groq API error (${response.status})`, 502, body);
}

const isRetiredModel = (status, body) => (status === 404 || status === 400) && /model_not_found|decommissioned|does not exist/i.test(body);

async function askGroq(messages) {
  if (!env.groqApiKey || env.groqApiKey === PLACEHOLDER_KEY) {
    throw groqError("Assistant IA indisponible : aucune clé API Groq n'est configurée (GROQ_API_KEY)", 503);
  }

  let model = await activeModel();
  let switchedModel = false;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    const response = await request('/chat/completions', {
      method: 'POST',
      body: JSON.stringify({ model, messages, temperature: 0.3 }),
    });

    if (response.ok) {
      const data = await response.json();
      return data.choices[0].message.content;
    }

    if (response.status === 429 || response.status >= 500) {
      if (attempt < MAX_RETRIES) {
        const retryAfter = Number(response.headers.get('retry-after'));
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2 ** attempt * 1000);
        continue;
      }
      throw await failure(response);
    }

    const body = await response.clone().text();
    if (!switchedModel && isRetiredModel(response.status, body)) {
      console.warn(`Modèle Groq « ${model} » indisponible, choix automatique d'un modèle actif.`);
      resolvedModel = null;
      const fallback = pickModel((await (await request('/models')).json()).data);
      if (fallback && fallback !== model) {
        resolvedModel = fallback;
        model = fallback;
        switchedModel = true;
        attempt -= 1;
        continue;
      }
    }
    throw await failure(response);
  }
  throw groqError('Groq API error', 502);
}

module.exports = { askGroq, pickModel };
