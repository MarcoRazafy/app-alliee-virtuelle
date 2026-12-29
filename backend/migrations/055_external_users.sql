-- Utilisateurs externes : des personnes sans compte (prestataires, freelances…) que l'admin crée
-- et assigne aux tâches en plus de l'équipe. Ils ne se connectent jamais à l'appli.
CREATE TABLE IF NOT EXISTS external_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL CHECK (length(btrim(full_name)) > 0),
  company text,
  email text,
  phone text,
  note text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_external_users_active_name ON external_users (is_active, full_name);

-- Un externe archivé reste sur ses anciennes tâches : on ne supprime jamais la ligne,
-- d'où ON DELETE RESTRICT côté externe.
CREATE TABLE IF NOT EXISTS task_external_assignees (
  task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  external_user_id uuid NOT NULL REFERENCES external_users(id) ON DELETE RESTRICT,
  added_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (task_id, external_user_id)
);

CREATE INDEX IF NOT EXISTS idx_task_external_assignees_external ON task_external_assignees (external_user_id);
