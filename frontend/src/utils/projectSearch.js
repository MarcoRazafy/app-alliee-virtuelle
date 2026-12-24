import { matchesTerms } from './textSearch.js';

export { normalize } from './textSearch.js';

export function flattenLists(tree) {
  const out = [];
  (tree || []).forEach((space) => {
    (space.folders || []).forEach((folder) => {
      (folder.lists || []).forEach((list) => {
        const project = list.project_id ? (folder.projects || []).find((p) => p.id === list.project_id) : null;
        const middle = project ? `${folder.name} › ${project.name}` : folder.name;
        out.push({ id: list.id, path: `${space.name} › ${middle} › ${list.name}` });
      });
    });
  });
  return out;
}

export function filterProjects(projects, query) {
  return (projects || []).filter((project) => matchesTerms(project?.path, query));
}
