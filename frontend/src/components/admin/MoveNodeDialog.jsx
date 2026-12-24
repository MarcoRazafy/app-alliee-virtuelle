import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import * as hierarchyService from '../../services/hierarchyService';
import { notifyError, notifySuccess } from '../../utils/toast';
import { IconX } from '../icons';

const TITLES = {
  folder: (n, isClient) => `${isClient ? 'Le client' : 'Le dossier'} « ${n} » vers un autre espace`,
  project: (n) => `Le projet « ${n} » vers un autre client`,
  list: (n) => `La liste « ${n} » vers un autre emplacement`,
};

const HINTS = {
  folder: 'Tout son contenu (projets, listes et tâches) le suit.',
  project: 'Ses listes et toutes leurs tâches le suivent.',
  list: 'Toutes ses tâches la suivent, avec leurs commentaires et le temps passé.',
};

/**
 * Déplace un élément de l'arborescence :
 * - folder : vers un autre espace ;
 * - project : vers un autre client (dossier d'un espace clients) ;
 * - list : vers un autre dossier/client, et éventuellement dans un de ses projets.
 * node = { type, item, space, folder }.
 */
export default function MoveNodeDialog({ node, tree, onClose, onMoved }) {
  const { type, item, space, folder } = node;
  const [spaceId, setSpaceId] = useState('');
  const [folderId, setFolderId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [moving, setMoving] = useState(false);

  const allFolders = useMemo(
    () => tree.flatMap((s) => s.folders.map((f) => ({ ...f, space: s }))),
    [tree]
  );
  const targetFolder = allFolders.find((f) => f.id === folderId) || null;
  const targetProjects = targetFolder?.space.is_client_space ? targetFolder.projects || [] : [];

  // Choix proposés selon le type d'élément.
  const folderGroups = tree
    .filter((s) => (type === 'project' ? s.is_client_space : true))
    .map((s) => ({
      space: s,
      folders: s.folders.filter((f) => !(type === 'project' && f.id === folder.id)),
    }))
    .filter((g) => g.folders.length > 0);

  const unchanged =
    type === 'list' && folderId === folder.id && (projectId || null) === (item.project_id || null);
  const ready = type === 'folder' ? Boolean(spaceId) : Boolean(folderId) && !unchanged;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!ready || moving) return;
    setMoving(true);
    try {
      if (type === 'folder') await hierarchyService.moveFolder(item.id, spaceId);
      if (type === 'project') await hierarchyService.moveClientProject(item.id, folderId);
      if (type === 'list') await hierarchyService.moveList(item.id, folderId, projectId || null);
      notifySuccess(`« ${item.name} » déplacé`);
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
            <h2 id="move-node-title">{TITLES[type](item.name, space?.is_client_space)}</h2>
          </div>
          <button type="button" className="modal-card-close" onClick={onClose} aria-label="Fermer" disabled={moving}>
            <IconX />
          </button>
        </div>
        <p className="modal-card-hint">{HINTS[type]}</p>
        <form className="modal-card-form move-node-form" onSubmit={handleSubmit}>
          {type === 'folder' && (
            <label>
              Espace de destination
              <select className="form-input" value={spaceId} onChange={(e) => setSpaceId(e.target.value)} required autoFocus>
                <option value="">Choisir un espace…</option>
                {tree
                  .filter((s) => s.id !== space.id)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.is_client_space ? ' (espace clients)' : ''}
                    </option>
                  ))}
              </select>
            </label>
          )}

          {type !== 'folder' && (
            <label>
              {type === 'project' ? 'Client de destination' : 'Client ou dossier de destination'}
              <select
                className="form-input"
                value={folderId}
                onChange={(e) => {
                  setFolderId(e.target.value);
                  setProjectId('');
                }}
                required
                autoFocus
              >
                <option value="">Choisir…</option>
                {folderGroups.map((g) => (
                  <optgroup key={g.space.id} label={g.space.name}>
                    {g.folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                        {f.id === folder.id ? ' (actuel)' : ''}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          )}

          {type === 'list' && targetProjects.length > 0 && (
            <label>
              Projet
              <select className="form-input" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">Sans projet (directement sous le client)</option>
                {targetProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {unchanged && <p className="move-node-warn">C’est déjà l’emplacement actuel.</p>}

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
