import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import * as hierarchyService from '../../services/hierarchyService';
import { notifyError, notifySuccess } from '../../utils/toast';
import { IconX } from '../icons';

const WORD = { folder: 'Le dossier', project: 'Le projet', list: 'La liste' };

const HINTS = {
  folder: 'Tout son contenu (projets, listes et tâches) le suit.',
  project: 'Ses listes et toutes leurs tâches le suivent.',
  list: 'Toutes ses tâches la suivent, avec leurs commentaires et le temps passé.',
};

/**
 * Déplace un élément de l'arborescence, avec des champs en cascade :
 * - folder : Espace ;
 * - project : Espace › Dossier ;
 * - list : Espace › Dossier › Projet (facultatif).
 * Les champs partent de l'emplacement actuel : on ne change que ce qu'il faut.
 * node = { type, item, space, folder }.
 */
export default function MoveNodeDialog({ node, tree, onClose, onMoved }) {
  const { type, item, space, folder } = node;
  const [spaceId, setSpaceId] = useState(space?.id || '');
  const [folderId, setFolderId] = useState(type === 'folder' ? '' : folder?.id || '');
  const [projectId, setProjectId] = useState(type === 'list' ? item.project_id || '' : '');
  const [moving, setMoving] = useState(false);

  const targetSpace = tree.find((s) => s.id === spaceId) || null;
  const targetFolders = targetSpace?.folders || [];
  const targetFolder = targetFolders.find((f) => f.id === folderId) || null;
  const targetProjects = targetFolder?.projects || [];
  const folderWord = targetSpace?.is_client_space ? 'Client' : 'Dossier';

  const unchanged = useMemo(() => {
    if (type === 'folder') return spaceId === space.id;
    if (type === 'project') return folderId === folder.id;
    return folderId === folder.id && (projectId || null) === (item.project_id || null);
  }, [type, spaceId, folderId, projectId, space, folder, item]);

  const ready = (type === 'folder' ? Boolean(spaceId) : Boolean(folderId)) && !unchanged;

  // Nouvel emplacement, en clair.
  const path = [
    targetSpace?.name,
    type !== 'folder' ? targetFolder?.name : null,
    type === 'list' ? targetProjects.find((p) => p.id === projectId)?.name : null,
  ]
    .filter(Boolean)
    .join(' › ');

  async function handleSubmit(e) {
    e.preventDefault();
    if (!ready || moving) return;
    setMoving(true);
    try {
      if (type === 'folder') await hierarchyService.moveFolder(item.id, spaceId);
      if (type === 'project') await hierarchyService.moveClientProject(item.id, folderId);
      if (type === 'list') await hierarchyService.moveList(item.id, folderId, projectId || null);
      notifySuccess(`« ${item.name} » déplacé vers ${path}`);
      onMoved?.();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Déplacement impossible');
      setMoving(false);
    }
  }

  // Rendu au niveau de la page : le panneau de l'arborescence ne doit pas limiter la fenêtre.
  return createPortal(
    <div className="modal-backdrop" role="presentation" onMouseDown={moving ? undefined : onClose}>
      <div
        className="modal-card modal-card--move"
        role="dialog"
        aria-modal="true"
        aria-labelledby="move-node-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-card-head">
          <div>
            <p className="modal-card-eyebrow">Déplacer</p>
            <h2 id="move-node-title">
              {type === 'folder' && space?.is_client_space ? 'Le client' : WORD[type]} « {item.name} »
            </h2>
          </div>
          <button type="button" className="modal-card-close" onClick={onClose} aria-label="Fermer" disabled={moving}>
            <IconX />
          </button>
        </div>
        <p className="modal-card-hint">{HINTS[type]}</p>
        <form className="modal-card-form move-node-form" onSubmit={handleSubmit}>
          <label>
            Espace
            <select
              className="form-input"
              value={spaceId}
              onChange={(e) => {
                setSpaceId(e.target.value);
                setFolderId('');
                setProjectId('');
              }}
              required
              autoFocus
            >
              <option value="">Choisir un espace…</option>
              {tree.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.is_client_space ? ' (espace clients)' : ''}
                  {s.id === space?.id ? ' — actuel' : ''}
                </option>
              ))}
            </select>
          </label>

          {type !== 'folder' && (
            <label>
              {folderWord}
              <select
                className="form-input"
                value={folderId}
                onChange={(e) => {
                  setFolderId(e.target.value);
                  setProjectId('');
                }}
                required
                disabled={!targetSpace}
              >
                <option value="">
                  {!targetSpace
                    ? 'Choisissez d’abord un espace'
                    : targetFolders.length
                      ? `Choisir un ${folderWord.toLowerCase()}…`
                      : 'Aucun dossier dans cet espace'}
                </option>
                {targetFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                    {f.id === folder?.id ? ' — actuel' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}

          {type === 'list' && (
            <label>
              <span>
                Projet <span className="move-node-optional">(facultatif)</span>
              </span>
              <select
                className="form-input"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                disabled={!targetFolder || targetProjects.length === 0}
              >
                <option value="">
                  {targetFolder && targetProjects.length === 0
                    ? 'Ce dossier n’a pas de projet'
                    : 'Aucun projet (directement dans le dossier)'}
                </option>
                {targetProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.id === item.project_id ? ' — actuel' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}

          {ready && path && (
            <p className="move-node-path">
              Nouvel emplacement : <strong>{path}</strong>
            </p>
          )}
          {unchanged && <p className="move-node-warn">C’est l’emplacement actuel : changez au moins un champ.</p>}

          <div className="move-dialog-actions">
            <button type="button" className="btn-outline" onClick={onClose} disabled={moving}>
              Annuler
            </button>
            <button type="submit" className="btn-primary" disabled={!ready || moving}>
              {moving ? 'Déplacement…' : 'Déplacer'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
