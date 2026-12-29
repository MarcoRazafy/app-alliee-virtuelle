-- « Plan d'action proposé » d'un projet du rapport client : texte libre écrit à la main par l'admin.
ALTER TABLE task_lists ADD COLUMN IF NOT EXISTS action_plan text;
ALTER TABLE task_projects ADD COLUMN IF NOT EXISTS action_plan text;
