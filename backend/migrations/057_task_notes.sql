-- Note d'une tâche : un seul petit texte libre partagé (admin + personnes de la tâche), différent des commentaires.
CREATE TABLE IF NOT EXISTS task_notes (
  task_id uuid PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
  content text NOT NULL CHECK (length(btrim(content)) BETWEEN 1 AND 2000),
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
