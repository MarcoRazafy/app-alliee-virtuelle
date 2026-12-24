import { Fragment, useEffect, useState } from 'react';
import * as hierarchyService from '../../services/hierarchyService';
import { notifySuccess, notifyError } from '../../utils/toast';
import { IconLayers, IconFolder, IconUser, IconUsers, IconChecklist, IconChevronDown, IconPlus, IconPencil, IconTrash, IconDots, IconSearch } from '../icons';
import { filterTree } from '../../utils/projectOverview';

// Dans un espace « clients », un dossier est un client et une liste est un projet.
const LABELS = {
  default: { folder: 'projet', list: 'liste', addFolder: 'Ajouter un projet', addList: 'Ajouter une liste', folderPh: 'Nom du projet', listPh: 'Nom de la liste', emptyFolder: 'Aucune liste' },
  client: { folder: 'client', list: 'projet', addFolder: 'Ajouter un client', addList: 'Ajouter un projet', folderPh: 'Nom du client', listPh: 'Nom du projet', emptyFolder: 'Aucun projet' },
};

function labelsFor(space) {
  return space?.is_client_space ? LABELS.client : LABELS.default;
}

function NodeActionsMenu({ open, onToggle, onClose, actions, disabled, triggerLabel }) {
  return (
    <span className="tree-node-actions tree-menu">
      <button
        type="button"
        className="tree-menu-trigger"
        title={triggerLabel}
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={onToggle}
      >
        <IconDots />
      </button>
      {open && (
        <div className="tree-menu-panel" role="menu">
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              role="menuitem"
              className={`tree-menu-item${action.danger ? ' tree-menu-item--danger' : ''}`}
              onClick={() => {
                onClose();
                action.onClick();
              }}
            >
              <action.icon />
              <span>{action.label}</span>
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

function HierarchyTree({
  onSelectList,
  onAddTask,
  onHierarchyDeleted,
  selectedListId,
  selectedSpaceId = null,
  onSelectSpace,
  onTreeLoaded,
  onSelectClient,
  selectedClientId = null,
  refreshKey = 0,
}) {
  const [tree, setTree] = useState([]);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(null);
  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState(null);
  const [renameName, setRenameName] = useState('');
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [busyId, setBusyId] = useState(null);
  const [openMenu, setOpenMenu] = useState(null);

  useEffect(() => {
    if (!openMenu) return undefined;
    function handleClickOutside(e) {
      if (!e.target.closest('.tree-menu')) setOpenMenu(null);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [openMenu]);

  function loadTree() {
    hierarchyService
      .getSpacesTree()
      .then((data) => {
        setTree(data);
        onTreeLoaded?.(data);
      })
      .catch((err) => notifyError(err.response?.data?.error || "Impossible de charger l'arborescence"));
  }

  useEffect(loadTree, [refreshKey]);

  function toggle(id) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function startCreating(type, parentId) {
    setCreating({ type, parentId });
    setNewName('');
    setRenaming(null);
  }

  function startRenaming(type, item) {
    setRenaming({ type, id: item.id });
    setRenameName(item.name);
    setCreating(null);
  }

  async function handleRename(e, type, id) {
    e.preventDefault();
    if (!renameName.trim()) return;
    try {
      if (type === 'space') await hierarchyService.updateSpace(id, { name: renameName.trim() });
      if (type === 'folder') await hierarchyService.updateFolder(id, renameName.trim());
      if (type === 'list') await hierarchyService.updateList(id, renameName.trim());
      notifySuccess('Nom modifié');
      setRenaming(null);
      loadTree();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de renommer cet élément');
    }
  }

  function renderRenameForm(type, id) {
    if (!renaming || renaming.type !== type || renaming.id !== id) return null;
    return (
      <form className="tree-create-form" onSubmit={(e) => handleRename(e, type, id)}>
        <input
          className="form-input"
          value={renameName}
          onChange={(e) => setRenameName(e.target.value)}
          autoFocus
        />
        <button type="submit" className="tree-create-save">
          Renommer
        </button>
        <button type="button" className="tree-create-cancel" onClick={() => setRenaming(null)}>
          Annuler
        </button>
      </form>
    );
  }

  async function handleCreate(e) {
    e.preventDefault();
    if (!newName.trim() || !creating) return;
    try {
      if (creating.type === 'space') {
        await hierarchyService.createSpace({ name: newName });
        notifySuccess('Espace créé');
      } else if (creating.type === 'folder') {
        await hierarchyService.createFolder({ name: newName, space_id: creating.parentId });
        notifySuccess('Créé');
      } else if (creating.type === 'list') {
        await hierarchyService.createList({ name: newName, folder_id: creating.parentId });
        notifySuccess('Créé');
      }
      setCreating(null);
      setNewName('');
      loadTree();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de créer cet élément');
    }
  }

  async function handleToggleClientSpace(space) {
    if (busyId) return;
    setBusyId(space.id);
    try {
      await hierarchyService.setClientSpace(space.id, !space.is_client_space);
      notifySuccess(space.is_client_space ? 'Espace repassé en mode normal' : 'Espace clients activé : dossier = client, liste = projet');
      loadTree();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de modifier cet espace');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(type, item, space) {
    if (busyId) return;
    const L = labelsFor(space);
    const messages = {
      space: `Supprimer l’espace « ${item.name} » ?\n\nIl disparaîtra avec son contenu de l’arborescence. Les tâches resteront conservées dans l’historique.`,
      folder: `Supprimer le ${L.folder} « ${item.name} » ?\n\nIl disparaîtra avec son contenu de l’arborescence. Les tâches resteront conservées dans l’historique.`,
      list: `Supprimer « ${item.name} » ?\n\nSes tâches resteront conservées dans l’historique.`,
    };
    if (!window.confirm(messages[type])) return;

    setBusyId(item.id);
    try {
      if (type === 'space') await hierarchyService.deleteSpace(item.id);
      if (type === 'folder') await hierarchyService.deleteFolder(item.id);
      if (type === 'list') await hierarchyService.deleteList(item.id);
      notifySuccess('Supprimé');
      setCreating(null);
      onHierarchyDeleted?.();
      loadTree();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de supprimer cet élément');
    } finally {
      setBusyId(null);
    }
  }

  function renderCreateForm(type, parentId, placeholder) {
    if (!creating || creating.type !== type || creating.parentId !== parentId) return null;
    return (
      <form className="tree-create-form" onSubmit={handleCreate}>
        <input
          className="form-input"
          placeholder={placeholder}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          autoFocus
        />
        <button type="submit" className="tree-create-save">
          Créer
        </button>
        <button type="button" className="tree-create-cancel" onClick={() => setCreating(null)}>
          Annuler
        </button>
      </form>
    );
  }

  const visibleTree = filterTree(tree, query);
  const searching = query.trim().length > 0;

  return (
    <div className="lists-tree">
      {/* En-tête fixe : seules les lignes de l'arbre défilent (sinon elles passaient sous le bouton). */}
      <div className="tree-toolbar">
        <button type="button" className="tree-add-root" onClick={() => startCreating('space', null)}>
          + Nouvel espace
        </button>
        {renderCreateForm('space', null, "Nom de l'espace")}

        {tree.length > 0 && (
          <label className="tree-search">
            <IconSearch />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrer les listes…"
              aria-label="Filtrer l’arborescence"
            />
          </label>
        )}
      </div>

      <div className="tree-scroll" onScroll={(e) => e.currentTarget.classList.toggle('is-scrolled', e.currentTarget.scrollTop > 0)}>
      {tree.length === 0 && <p className="tree-empty">Aucun espace créé pour le moment.</p>}
      {tree.length > 0 && visibleTree.length === 0 && <p className="tree-empty">Aucun résultat pour « {query.trim()} ».</p>}

      {visibleTree.map((space) => {
        // Pendant une recherche, tout est déplié pour montrer les résultats.
        const spaceOpen = searching || !collapsed.has(space.id);
        const L = labelsFor(space);
        return (
          <div key={space.id} className="tree-space">
            <div className="tree-row tree-row--space">
              <button
                type="button"
                className={`tree-toggle${spaceOpen ? ' tree-toggle--open' : ''}`}
                onClick={() => toggle(space.id)}
                aria-label={spaceOpen ? 'Replier' : 'Déplier'}
              >
                <IconChevronDown />
              </button>
              <span className="tree-icon">
                {space.is_client_space ? <IconUsers /> : <IconLayers />}
              </span>
              <button
                type="button"
                className={`tree-space-select${selectedSpaceId === space.id && !selectedListId && !selectedClientId ? ' tree-space-select--active' : ''}`}
                onClick={() => onSelectSpace?.(space)}
                title={`Vue d’ensemble de ${space.name}`}
              >
                <span className="tree-label">{space.name}</span>
                {space.is_client_space && <span className="tree-badge">Clients</span>}
              </button>
              <NodeActionsMenu
                open={openMenu === `space:${space.id}`}
                onToggle={() => setOpenMenu((cur) => (cur === `space:${space.id}` ? null : `space:${space.id}`))}
                onClose={() => setOpenMenu(null)}
                disabled={Boolean(busyId)}
                triggerLabel={`Actions pour l’espace ${space.name}`}
                actions={[
                  { label: L.addFolder, icon: IconPlus, onClick: () => startCreating('folder', space.id) },
                  { label: 'Renommer l’espace', icon: IconPencil, onClick: () => startRenaming('space', space) },
                  {
                    label: space.is_client_space ? 'Repasser en espace normal' : 'Utiliser comme espace clients',
                    icon: IconUsers,
                    onClick: () => handleToggleClientSpace(space),
                  },
                  { label: 'Supprimer l’espace', icon: IconTrash, danger: true, onClick: () => handleDelete('space', space, space) },
                ]}
              />
            </div>
            {renderRenameForm('space', space.id)}
            {renderCreateForm('folder', space.id, L.folderPh)}

            {spaceOpen &&
              space.folders.map((folder) => {
                const folderOpen = searching || !collapsed.has(folder.id);
                return (
                  <div key={folder.id} className="tree-folder">
                    <div className="tree-row tree-row--folder">
                      <button
                        type="button"
                        className={`tree-toggle${folderOpen ? ' tree-toggle--open' : ''}`}
                        onClick={() => toggle(folder.id)}
                        aria-label={folderOpen ? 'Replier' : 'Déplier'}
                      >
                        <IconChevronDown />
                      </button>
                      {space.is_client_space ? (
                        <button
                          type="button"
                          className={`tree-client-select${selectedClientId === folder.id && !selectedListId ? ' tree-client-select--active' : ''}`}
                          onClick={() => onSelectClient?.(folder, space)}
                          title={`État des projets de ${folder.name}`}
                        >
                          <span className="tree-icon">
                            <IconUser />
                          </span>
                          <span className="tree-label">{folder.name}</span>
                        </button>
                      ) : (
                        <>
                          <span className="tree-icon">
                            <IconFolder />
                          </span>
                          <span className="tree-label" title={folder.name}>{folder.name}</span>
                        </>
                      )}
                      <NodeActionsMenu
                        open={openMenu === `folder:${folder.id}`}
                        onToggle={() => setOpenMenu((cur) => (cur === `folder:${folder.id}` ? null : `folder:${folder.id}`))}
                        onClose={() => setOpenMenu(null)}
                        disabled={Boolean(busyId)}
                        triggerLabel={`Actions pour le ${L.folder} ${folder.name}`}
                        actions={[
                          { label: L.addList, icon: IconPlus, onClick: () => startCreating('list', folder.id) },
                          { label: `Renommer le ${L.folder}`, icon: IconPencil, onClick: () => startRenaming('folder', folder) },
                          { label: `Supprimer le ${L.folder}`, icon: IconTrash, danger: true, onClick: () => handleDelete('folder', folder, space) },
                        ]}
                      />
                    </div>
                    {renderRenameForm('folder', folder.id)}
                    {renderCreateForm('list', folder.id, L.listPh)}

                    {folderOpen && folder.lists.length === 0 && (
                      <p className="tree-empty tree-empty--nested">{L.emptyFolder}</p>
                    )}
                    {folderOpen &&
                      folder.lists.map((list) => (
                        <Fragment key={list.id}>
                        <div
                          className={`tree-row tree-list-item${
                            selectedListId === list.id ? ' tree-list-item--active' : ''
                          }`}
                        >
                          <button
                            type="button"
                            data-list-id={list.id}
                            className="tree-list-main"
                            onClick={() => onSelectList?.(list.id, { ...list, spaceId: space.id, folderId: folder.id })}
                          >
                            <span className="tree-icon">
                              <IconChecklist />
                            </span>
                            <span className="tree-label" title={list.name}>{list.name}</span>
                            {list.late_count > 0 && (
                              <span
                                className="tree-late-dot"
                                title={`${list.late_count} tâche${list.late_count > 1 ? 's' : ''} en retard`}
                                aria-label={`${list.late_count} en retard`}
                              />
                            )}
                            <span className="tree-count">{list.task_count}</span>
                          </button>
                          <NodeActionsMenu
                            open={openMenu === `list:${list.id}`}
                            onToggle={() => setOpenMenu((cur) => (cur === `list:${list.id}` ? null : `list:${list.id}`))}
                            onClose={() => setOpenMenu(null)}
                            disabled={Boolean(busyId)}
                            triggerLabel={`Actions pour ${list.name}`}
                            actions={[
                              { label: 'Ajouter une tâche', icon: IconPlus, onClick: () => onAddTask?.(list.id, { ...list, spaceId: space.id, folderId: folder.id }) },
                              { label: `Renommer ${space.is_client_space ? 'le projet' : 'la liste'}`, icon: IconPencil, onClick: () => startRenaming('list', list) },
                              { label: `Supprimer ${space.is_client_space ? 'le projet' : 'la liste'}`, icon: IconTrash, danger: true, onClick: () => handleDelete('list', list, space) },
                            ]}
                          />
                        </div>
                        {renderRenameForm('list', list.id)}
                        </Fragment>
                      ))}
                  </div>
                );
              })}
          </div>
        );
      })}
      </div>
    </div>
  );
}

export default HierarchyTree;
