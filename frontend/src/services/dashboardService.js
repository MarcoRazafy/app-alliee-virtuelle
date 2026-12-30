import api from './api';

/** La journée de l'équipe : connexions et chronos avec leurs heures, retards, tâches à valider. */
export function getTeamDay() {
  return api.get('/api/dashboard/day').then((res) => res.data);
}
