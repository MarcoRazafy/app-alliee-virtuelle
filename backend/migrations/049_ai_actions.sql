-- Actions proposées par l'assistant IA : rien n'est exécuté tant que l'utilisateur n'a pas confirmé.
CREATE TABLE IF NOT EXISTS ai_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES ai_conversations(id) ON DELETE CASCADE,
  type varchar(60) NOT NULL,
  params jsonb NOT NULL DEFAULT '{}'::jsonb,
  summary text NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'PENDING',
  result jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  executed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_ai_actions_user ON ai_actions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_actions_conversation ON ai_actions (conversation_id);
