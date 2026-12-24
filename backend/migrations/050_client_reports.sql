-- Espace « clients » : dans cet espace, un dossier = un client et une liste = un projet.
ALTER TABLE task_spaces ADD COLUMN IF NOT EXISTS is_client_space boolean NOT NULL DEFAULT false;
UPDATE task_spaces SET is_client_space = true
 WHERE deleted_at IS NULL AND lower(trim(name)) = 'clients actifs';

-- Personnalisation du rapport « État des projets » de chaque client.
ALTER TABLE task_folders ADD COLUMN IF NOT EXISTS report_logo text;
ALTER TABLE task_folders ADD COLUMN IF NOT EXISTS report_brand varchar(7);
ALTER TABLE task_folders ADD COLUMN IF NOT EXISTS report_accent varchar(7);
ALTER TABLE task_folders ADD COLUMN IF NOT EXISTS report_footer varchar(150);
-- Textes du rapport modifiés par l'admin (titres, intitulés) ; absent = texte par défaut.
ALTER TABLE task_folders ADD COLUMN IF NOT EXISTS report_texts jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Objectif d'un projet, affiché dans le rapport client.
ALTER TABLE task_lists ADD COLUMN IF NOT EXISTS objective text;

-- Tâche bloquée en attente d'une action du client.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS waiting_client boolean NOT NULL DEFAULT false;
