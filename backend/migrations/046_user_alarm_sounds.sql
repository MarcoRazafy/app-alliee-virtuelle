CREATE TABLE IF NOT EXISTS user_alarm_sounds (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  sound varchar(30) NOT NULL DEFAULT 'bip',
  file_name varchar(255),
  mime_type varchar(60),
  data bytea,
  updated_at timestamptz NOT NULL DEFAULT now()
);
