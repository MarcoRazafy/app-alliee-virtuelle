-- Mise en page du rapport client : { styles: mise en forme par élément, hidden: éléments retirés, rewrites: textes réécrits }.
ALTER TABLE task_folders ADD COLUMN IF NOT EXISTS report_layout jsonb NOT NULL DEFAULT '{}'::jsonb;
