-- Autorisation donnée par un admin : l'employé peut corriger, supprimer et ajouter
-- ses propres temps (chrono des tâches et sessions de connexion).
ALTER TABLE users ADD COLUMN IF NOT EXISTS can_edit_own_time boolean NOT NULL DEFAULT false;
