CREATE TABLE IF NOT EXISTS user_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind varchar(10) NOT NULL CHECK (kind IN ('time', 'worked')),
  label varchar(80) NOT NULL,
  at_time varchar(5),
  after_minutes integer,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'time' AND at_time IS NOT NULL) OR (kind = 'worked' AND after_minutes IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_user_reminders_user ON user_reminders (user_id);
