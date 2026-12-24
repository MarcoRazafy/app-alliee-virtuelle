-- Hauteur du logo dans l'en-tête du rapport client, en pixels (NULL = taille par défaut).
ALTER TABLE task_folders ADD COLUMN IF NOT EXISTS report_logo_size smallint;
