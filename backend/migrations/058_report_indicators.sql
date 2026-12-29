-- Tableau « Indicateurs » sous l'objectif d'un projet, dans le rapport client.
-- Lignes saisies à la main, dans l'ordre d'affichage : [{ "label": "...", "done": "...", "target": "..." }].
ALTER TABLE task_lists ADD COLUMN IF NOT EXISTS indicators jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE task_projects ADD COLUMN IF NOT EXISTS indicators jsonb NOT NULL DEFAULT '[]'::jsonb;
