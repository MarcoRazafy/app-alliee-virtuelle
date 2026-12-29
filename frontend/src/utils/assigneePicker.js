import { matchesTerms, normalize } from './textSearch.js';

/**
 * Liste « Ajouter / transférer à… » : l'équipe en haut, les externes en bas.
 * Les personnes déjà sur la tâche sont retirées. La recherche ignore accents et majuscules.
 * canCreate : le texte tapé ne correspond exactement à aucun externe, on peut le créer.
 */
export function buildPickerGroups({ employees = [], externals = [], takenEmployeeIds = [], takenExternalIds = [], query = '' }) {
  const takenEmployees = new Set(takenEmployeeIds);
  const takenExternals = new Set(takenExternalIds);
  const team = employees
    .filter((person) => !takenEmployees.has(person.id))
    .filter((person) => matchesTerms(person.full_name, query))
    .map((person) => ({ kind: 'employee', id: person.id, full_name: person.full_name, meta: 'Employé' }));
  const outside = externals
    .filter((person) => person.is_active !== false && !takenExternals.has(person.id))
    .filter((person) => matchesTerms([person.full_name, person.company], query))
    .map((person) => ({ kind: 'external', id: person.id, full_name: person.full_name, meta: person.company || 'Externe' }));
  const typed = normalize(query);
  const canCreate = typed.length >= 2 && !externals.some((person) => normalize(person.full_name) === typed);
  return { team, externals: outside, canCreate };
}

export function initialsOf(name) {
  return String(name || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() || '')
    .join('');
}
