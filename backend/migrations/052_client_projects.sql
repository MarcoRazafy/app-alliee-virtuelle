-- Espace clients : vrai niveau « Projet » entre le client (dossier) et ses listes.
-- Client › Projet › Liste(s) › Tâches. Une liste sans projet reste directement sous le client.
CREATE TABLE IF NOT EXISTS task_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  folder_id uuid NOT NULL REFERENCES task_folders(id) ON DELETE CASCADE,
  name varchar(150) NOT NULL,
  objective text,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_task_projects_folder ON task_projects (folder_id) WHERE deleted_at IS NULL;

ALTER TABLE task_lists ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES task_projects(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_task_lists_project ON task_lists (project_id);
