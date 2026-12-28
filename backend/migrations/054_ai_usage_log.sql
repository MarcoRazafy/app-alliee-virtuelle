-- Journal des appels à l'API Gemini : un enregistrement par essai de modèle.
-- Google ne fournit pas le quota restant d'une clé : l'app compte donc sa propre utilisation.
CREATE TABLE IF NOT EXISTS ai_usage_log (
  id bigserial PRIMARY KEY,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  feature text NOT NULL DEFAULT 'assistant',
  model text NOT NULL,
  ok boolean NOT NULL,
  http_status integer,
  error_kind text,
  latency_ms integer,
  prompt_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  total_tokens integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_log_created_at ON ai_usage_log (created_at);
