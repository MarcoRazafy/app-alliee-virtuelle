// Vue d'ensemble de la page Projets (admin), calculée à partir de /api/spaces/tree.

export const STATUS_ORDER = [
  { key: 'DECLAREE', label: 'Non validée', tone: 'declared' },
  { key: 'VALIDEE', label: 'À faire', tone: 'todo' },
  { key: 'EN_COURS', label: 'En cours', tone: 'progress' },
  { key: 'TERMINEE', label: 'À valider', tone: 'done' },
  { key: 'CONFIRMEE', label: 'Terminée', tone: 'confirmed' },
];

/** Segments de la barre d'avancement, en % du total ; les statuts vides sont omis. */
export function statusSegments(counts = {}) {
  const total = STATUS_ORDER.reduce((sum, s) => sum + Number(counts[s.key] || 0), 0);
  if (total === 0) return [];
  return STATUS_ORDER.filter((s) => Number(counts[s.key] || 0) > 0).map((s) => ({
    ...s,
    count: Number(counts[s.key]),
    percent: (Number(counts[s.key]) / total) * 100,
  }));
}

/** Part des tâches terminées (statut CONFIRMEE), arrondie. */
export function confirmedPercent(counts = {}) {
  const total = STATUS_ORDER.reduce((sum, s) => sum + Number(counts[s.key] || 0), 0);
  return total === 0 ? 0 : Math.round((Number(counts.CONFIRMEE || 0) / total) * 100);
}

/** Listes d'un espace (retards d'abord, puis les plus chargées) et totaux. */
export function spaceOverview(space) {
  const lists = (space?.folders || []).flatMap((folder) =>
    (folder.lists || []).map((list) => ({ ...list, folderId: folder.id, folderName: folder.name, spaceId: space.id }))
  );
  lists.sort(
    (a, b) =>
      Number(b.late_count || 0) - Number(a.late_count || 0) ||
      Number(b.task_count || 0) - Number(a.task_count || 0) ||
      a.name.localeCompare(b.name)
  );
  const totals = lists.reduce(
    (acc, list) => ({
      lists: acc.lists + 1,
      tasks: acc.tasks + Number(list.task_count || 0),
      declared: acc.declared + Number(list.status_counts?.DECLAREE || 0),
      late: acc.late + Number(list.late_count || 0),
    }),
    { lists: 0, tasks: 0, declared: 0, late: 0 }
  );
  return { lists, totals, folderCount: (space?.folders || []).length };
}

/** Espace à montrer par défaut : le premier qui contient au moins une liste. */
export function defaultSpaceId(tree = []) {
  const withLists = tree.find((space) => (space.folders || []).some((folder) => (folder.lists || []).length > 0));
  return (withLists || tree[0])?.id || null;
}

/**
 * Filtre l'arbre sur un texte : un espace ou un dossier qui correspond garde tout son contenu,
 * sinon on ne garde que les listes qui correspondent.
 */
export function filterTree(tree = [], query = '') {
  const q = query.trim().toLocaleLowerCase('fr');
  if (!q) return tree;
  const match = (name) => String(name || '').toLocaleLowerCase('fr').includes(q);
  return tree
    .map((space) => {
      if (match(space.name)) return space;
      const folders = (space.folders || [])
        .map((folder) => {
          if (match(folder.name)) return folder;
          // Un projet trouvé par son nom garde toutes ses listes.
          const hitProjects = new Set((folder.projects || []).filter((p) => match(p.name)).map((p) => p.id));
          const lists = (folder.lists || []).filter((list) => match(list.name) || hitProjects.has(list.project_id));
          return lists.length ? { ...folder, lists } : null;
        })
        .filter(Boolean);
      return folders.length ? { ...space, folders } : null;
    })
    .filter(Boolean);
}
