-- « À reprendre » : statut d'une tâche « À valider » renvoyée par l'admin avec un motif.
-- L'employé relance le chrono pour la repasser « En cours ».
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_status_check;
ALTER TABLE tasks
  ADD CONSTRAINT tasks_status_check
  CHECK (status IN ('DECLAREE', 'VALIDEE', 'EN_COURS', 'A_REPRENDRE', 'TERMINEE', 'CONFIRMEE'));
