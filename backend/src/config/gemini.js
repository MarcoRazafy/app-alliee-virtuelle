const env = require('./env');

const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta';
const PLACEHOLDER_KEY = 'your_gemini_key_here';
// Le navigateur abandonne la requête au bout de 60 s : on reste en dessous.
const ATTEMPT_TIMEOUT_MS = 20000;
const TOTAL_BUDGET_MS = 50000;
const MAX_CANDIDATES = 4;
const MODELS_CACHE_MS = 6 * 60 * 60 * 1000;
// Seuls les modèles stables de discussion « gemini-<version>-flash-lite | flash | pro » sont retenus :
// les alias « -latest », les « preview », les modèles image/audio/TTS et les noms de code sont écartés.
const STABLE_CHAT_RE = /^gemini-(\d+(?:\.\d+)?)-(flash-lite|flash|pro)$/i;
// Flash-Lite d'abord : c'est le modèle que Google ouvre aux nouvelles clés gratuites, rapide et disponible.
const FAMILY_ORDER = ['flash-lite', 'flash', 'pro'];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let lastWorkingModel = null;
let modelsCache = { at: 0, ids: null };

// Suivi d'utilisation : chaque essai de modèle (réussi ou non) est signalé aux écouteurs,
// qui l'enregistrent (voir models/aiUsage.model.js). Un écouteur en échec ne bloque jamais la réponse.
const usageListeners = new Set();

function onUsage(listener) {
  usageListeners.add(listener);
  return () => usageListeners.delete(listener);
}

/** Prévient les écouteurs ; la promesse renvoyée ne rejette jamais (une erreur de suivi ne bloque pas l'IA). */
function emitUsage(entry) {
  return Promise.all(
    [...usageListeners].map((listener) =>
      Promise.resolve()
        .then(() => listener(entry))
        .catch((err) => console.warn("Suivi d'utilisation Gemini impossible :", err.message))
    )
  );
}

function tokensOf(data) {
  const meta = data?.usageMetadata || {};
  const prompt = Number(meta.promptTokenCount) || 0;
  const output = (Number(meta.candidatesTokenCount) || 0) + (Number(meta.thoughtsTokenCount) || 0);
  return { promptTokens: prompt, outputTokens: output, totalTokens: Number(meta.totalTokenCount) || prompt + output };
}

function errorKind(status, body) {
  if (status === 429) return 'quota';
  if (isInvalidKey(status, body)) return 'cle';
  if (status === 413 || /exceeds the maximum number of tokens|too large|token count/i.test(body)) return 'trop_long';
  if (status >= 500) return 'surcharge';
  if (status === 404) return 'modele_absent';
  return 'autre';
}

function geminiError(message, status, details) {
  const err = new Error(message);
  err.status = status;
  if (details) err.details = details;
  return err;
}

const modelId = (model) => String(model?.name || model?.id || model || '').replace(/^models\//, '');

function rankModels(models) {
  const usable = (models || [])
    .filter((model) => {
      const methods = model?.supportedGenerationMethods;
      return !Array.isArray(methods) || methods.includes('generateContent');
    })
    .map(modelId)
    .map((id) => {
      const match = id.match(STABLE_CHAT_RE);
      return match ? { id, version: Number(match[1]), family: match[2].toLowerCase() } : null;
    })
    .filter(Boolean);
  usable.sort(
    (a, b) => FAMILY_ORDER.indexOf(a.family) - FAMILY_ORDER.indexOf(b.family) || b.version - a.version
  );
  return [...new Set(usable.map((model) => model.id))];
}

const pickModel = (models) => rankModels(models)[0] || null;

// Messages au format { role: 'system' | 'user' | 'assistant', content } → format Gemini.
function toGeminiPayload(messages, tools = null) {
  const system = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n');
  const contents = [];
  for (const message of messages) {
    if (message.role === 'system' || !message.content) continue;
    const role = message.role === 'assistant' ? 'model' : 'user';
    const last = contents[contents.length - 1];
    // Gemini refuse deux messages consécutifs du même rôle : on les fusionne.
    if (last && last.role === role) last.parts[0].text += `\n\n${message.content}`;
    else contents.push({ role, parts: [{ text: String(message.content) }] });
  }
  return {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents,
    ...(tools && tools.length ? { tools: [{ functionDeclarations: tools }] } : {}),
    generationConfig: { temperature: 0.3 },
  };
}

/** Premier appel de fonction proposé par le modèle, s'il y en a un. */
function extractFunctionCall(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const part = parts.find((p) => p.functionCall && p.functionCall.name);
  return part ? { name: part.functionCall.name, args: part.functionCall.args || {} } : null;
}

function extractText(data) {
  const candidate = data?.candidates?.[0];
  const text = (candidate?.content?.parts || [])
    .filter((part) => typeof part.text === 'string' && !part.thought)
    .map((part) => part.text)
    .join('')
    .trim();
  if (text) return text;
  const reason = candidate?.finishReason || data?.promptFeedback?.blockReason;
  if (reason && /SAFETY|BLOCK|PROHIBITED|RECITATION/i.test(reason)) {
    throw geminiError("L'assistant n'a pas pu répondre à cette question (filtre de sécurité de Gemini). Reformulez-la.", 422);
  }
  throw geminiError("L'assistant n'a renvoyé aucune réponse. Réessayez dans un instant.", 502, JSON.stringify(data).slice(0, 500));
}

function extractTextOrEmpty(data) {
  return (data?.candidates?.[0]?.content?.parts || [])
    .filter((part) => typeof part.text === 'string' && !part.thought)
    .map((part) => part.text)
    .join('')
    .trim();
}

async function request(path, init = {}, timeoutMs = ATTEMPT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(`${GEMINI_API_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.geminiApiKey, ...init.headers },
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeout = geminiError("L'assistant met trop de temps à répondre. Réessayez.", 504);
      timeout.retryable = true;
      throw timeout;
    }
    throw geminiError("Impossible de contacter l'API Gemini (problème réseau)", 502);
  } finally {
    clearTimeout(timer);
  }
}

const isInvalidKey = (status, body) =>
  status === 401 || status === 403 || (status === 400 && /API_KEY_INVALID|API key not valid|API key expired/i.test(body));

// Erreurs propres au modèle : on passe au suivant (surchargé, quota du modèle, retiré, inconnu).
const isModelProblem = (status, body) =>
  status === 429 ||
  status >= 500 ||
  status === 404 ||
  (status === 400 && /not found|not supported|no longer available|is not available|deprecated/i.test(body));

function failure(status, body) {
  if (status === 429) {
    return geminiError(
      "L'assistant est momentanément saturé (limite gratuite de Gemini atteinte). Patientez une minute puis réessayez.",
      429,
      body
    );
  }
  if (isInvalidKey(status, body)) {
    return geminiError('Clé API Gemini invalide, expirée ou non autorisée (GEMINI_API_KEY).', 502, body);
  }
  if (status === 413 || /exceeds the maximum number of tokens|too large|token count/i.test(body)) {
    const err = geminiError(
      "Trop de données envoyées d'un coup. Ouvrez une nouvelle conversation ou réessayez dans une minute.",
      502,
      body
    );
    err.tooLarge = true;
    return err;
  }
  if (status === 503 || status === 500) {
    return geminiError("Gemini est surchargé en ce moment. Réessayez dans quelques instants.", 503, body);
  }
  return geminiError(`Gemini API error (${status})`, 502, body);
}

async function availableModels() {
  if (modelsCache.ids && Date.now() - modelsCache.at < MODELS_CACHE_MS) return modelsCache.ids;
  const response = await request('/models?pageSize=1000', {}, 10000);
  const body = await response.text();
  if (!response.ok) throw failure(response.status, body);
  const ids = rankModels(JSON.parse(body).models);
  if (!ids.length) throw geminiError('Assistant IA indisponible : aucun modèle Gemini de discussion disponible.', 502);
  modelsCache = { at: Date.now(), ids };
  return ids;
}

async function candidateModels() {
  const forced = env.geminiModel ? modelId(env.geminiModel) : null;
  let listed = [];
  try {
    listed = await availableModels();
  } catch (err) {
    if (!forced && !lastWorkingModel) throw err;
  }
  return [...new Set([forced, lastWorkingModel, ...listed].filter(Boolean))].slice(0, MAX_CANDIDATES);
}

/**
 * Pose la question à Gemini. Sans `tools`, renvoie le texte (comportement historique).
 * Avec `tools` (déclarations de fonctions), renvoie { text, call } : `call` est l'action
 * que le modèle propose, ou null.
 */
async function askGemini(messages, { tools = null, usage = null } = {}) {
  if (!env.geminiApiKey || env.geminiApiKey === PLACEHOLDER_KEY) {
    throw geminiError("Assistant IA indisponible : aucune clé API Gemini n'est configurée (GEMINI_API_KEY)", 503);
  }

  const deadline = Date.now() + TOTAL_BUDGET_MS;
  const payload = JSON.stringify(toGeminiPayload(messages, tools));
  const models = await candidateModels();
  let lastError = null;
  const track = (model, startedAt, fields) =>
    emitUsage({
      userId: usage?.userId || null,
      feature: usage?.feature || 'assistant',
      model,
      latencyMs: Date.now() - startedAt,
      promptTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      ...fields,
    });

  for (const model of models) {
    const remaining = deadline - Date.now();
    if (remaining < 3000) break;
    const startedAt = Date.now();
    let response;
    try {
      response = await request(
        `/models/${encodeURIComponent(model)}:generateContent`,
        { method: 'POST', body: payload },
        Math.min(ATTEMPT_TIMEOUT_MS, remaining)
      );
    } catch (err) {
      track(model, startedAt, { ok: false, status: null, errorKind: err.retryable ? 'delai' : 'reseau' });
      if (!err.retryable) throw err;
      console.warn(`Gemini « ${model} » trop lent, essai du modèle suivant.`);
      lastError = err;
      continue;
    }

    if (response.ok) {
      lastWorkingModel = model;
      const data = await response.json();
      // Attendre l'enregistrement : la jauge « Limite du jour », relue juste après la réponse, compte déjà cet appel.
      await track(model, startedAt, { ok: true, status: response.status, errorKind: null, ...tokensOf(data) });
      if (!tools) return extractText(data);
      const call = extractFunctionCall(data);
      return { text: call ? extractTextOrEmpty(data) : extractText(data), call };
    }

    const body = await response.text();
    const err = failure(response.status, body);
    track(model, startedAt, { ok: false, status: response.status, errorKind: errorKind(response.status, body) });
    if (err.tooLarge || isInvalidKey(response.status, body) || !isModelProblem(response.status, body)) throw err;
    console.warn(`Gemini « ${model} » indisponible (${response.status}), essai du modèle suivant.`);
    if (lastWorkingModel === model) lastWorkingModel = null;
    if (response.status === 404) modelsCache = { at: 0, ids: null };
    lastError = err;
    await sleep(300);
  }
  throw lastError || geminiError("L'assistant est indisponible pour le moment. Réessayez dans quelques instants.", 503);
}

module.exports = { askGemini, onUsage, pickModel, rankModels, toGeminiPayload, extractText, extractFunctionCall };
