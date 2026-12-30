import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as hierarchyService from '../../services/hierarchyService';
import { notifySuccess, notifyError } from '../../utils/toast';
import {
  IconSpace,
  IconFolder,
  IconFolderOpen,
  IconUser,
  IconUsers,
  IconChecklist,
  IconChevronRight,
  IconPlus,
  IconPencil,
  IconTrash,
  IconDots,
  IconSearch,
  IconArrowRight,
  IconBriefcase,
  IconCheck,
  IconX,
  IconImage,
} from '../icons';
import MoveNodeDialog from './MoveNodeDialog';
import { filterTree } from '../../utils/projectOverview';
import { LOGO_ACCEPT, LOGO_FILE_TYPES, LOGO_MAX_LENGTH, processLogo, readAsDataUrl } from '../../utils/clientLogo';
import { requestErrorMessage } from '../../utils/requestError';

// Espace normal : Espace › Dossier › Liste.
// Espace « clients » : Espace › Client › Projet › Liste(s) (ou liste sans projet).
const TEXTS = {
  space: { title: 'Nouvel espace', name: 'Nom de l’espace', ph: 'ex. Équipe support', done: 'Espace créé' },
  folder: { title: 'Nouveau dossier', name: 'Nom du dossier', ph: 'ex. Ressources humaines', done: 'Dossier créé' },
  client: { title: 'Nouveau client', name: 'Nom du client', ph: 'ex. Cabinet Rasoa', done: 'Client créé' },
  project: { title: 'Nouveau projet', name: 'Nom du projet', ph: 'ex. Lancement février', done: 'Projet créé' },
  list: { title: 'Nouvelle liste', name: 'Nom de la liste', ph: 'ex. Publicités', done: 'Liste créée' },
};

// Où la carte de création s'affiche, selon le type créé.
const CREATE_AT = { space: 'root', folder: 'space', list: 'folder', project: 'folder', plist: 'project' };

const sum = (lists, key) => lists.reduce((n, l) => n + Number(l[key] || 0), 0);

function NodeActionsMenu({ open, onToggle, onClose, actions, disabled, triggerLabel }) {
  const panelRef = useRef(null);

  // L'arbre défile dans son cadre : un menu ouvert en bas d'un arbre court y serait coupé.
  // On agrandit le cadre juste assez, puis on fait défiler pour montrer tout le menu.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const scroller = panel?.closest('.tree-scroll');
    if (!open || !panel || !scroller) return undefined;
    const overflow = Math.ceil(panel.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom) + 8;
    const previous = scroller.style.paddingBottom;
    if (overflow > 0) scroller.style.paddingBottom = `${overflow}px`;
    panel.scrollIntoView({ block: 'nearest' });
    return () => {
      scroller.style.paddingBottom = previous;
    };
  }, [open]);

  return (
    <span className="tree-menu">
      <button
        type="button"
        className="tree-act"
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
        <div className="tree-menu-panel" role="menu" ref={panelRef}>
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

// Photos des clients déjà téléchargées (id du client → version et adresse locale de l'image).
const clientPhotos = new Map();

// Icône d'un client : sa photo (aussi logo du rapport PDF) s'il en a une, sinon le pictogramme.
function ClientAvatar({ folderId, version }) {
  const cached = clientPhotos.get(folderId);
  const [url, setUrl] = useState(cached && cached.version === version ? cached.url : null);

  useEffect(() => {
    if (!version) {
      setUrl(null);
      return undefined;
    }
    const known = clientPhotos.get(folderId);
    if (known?.version === version) {
      setUrl(known.url);
      return undefined;
    }
    let alive = true;
    hierarchyService
      .getClientLogoBlob(folderId, version)
      .then((blob) => {
        const next = URL.createObjectURL(blob);
        const previous = clientPhotos.get(folderId);
        if (previous) URL.revokeObjectURL(previous.url);
        clientPhotos.set(folderId, { version, url: next });
        if (alive) setUrl(next);
      })
      .catch(() => {
        // Photo indisponible : le pictogramme reste affiché.
      });
    return () => {
      alive = false;
    };
  }, [folderId, version]);

  if (!version || !url) return <IconUser />;
  return <img className="tree-photo" src={url} alt="" draggable="false" />;
}

// Une ligne de l'arbre : le compteur laisse la place aux boutons + et ⋮ au survol.
function TreeRow({ depth, kind, icon, label, badge, active, open, onToggle, onSelect, count, late, addLabel, onAdd, menu, menuOpen, dataListId, dnd }) {
  return (
    <div
      className={`tree-node tree-node--${kind}${active ? ' is-active' : ''}${menuOpen ? ' is-menu' : ''}${dnd?.dragging ? ' is-dragging' : ''}${dnd?.over ? ' is-drop' : ''}`}
      style={{ '--d': depth }}
      draggable={dnd?.draggable || undefined}
      onDragStart={dnd?.onDragStart}
      onDragEnd={dnd?.onDragEnd}
      onDragOver={dnd?.onDragOver}
      onDragLeave={dnd?.onDragLeave}
      onDrop={dnd?.onDrop}
    >
      {onToggle ? (
        <button
          type="button"
          className={`tree-chev${open ? ' is-open' : ''}`}
          onClick={onToggle}
          aria-label={open ? `Replier ${label}` : `Déplier ${label}`}
          aria-expanded={open}
        >
          <IconChevronRight />
        </button>
      ) : (
        <span className="tree-chev-sp" aria-hidden="true" />
      )}
      <button type="button" className="tree-main" onClick={onSelect || onToggle} title={label} data-list-id={dataListId}>
        <span className="tree-ic">{icon}</span>
        <span className="tree-label">{label}</span>
        {badge}
      </button>
      <span className="tree-meta">
        {late > 0 && (
          <span className="tree-late" title={`${late} tâche${late > 1 ? 's' : ''} en retard`}>
            {late}
          </span>
        )}
        {count != null && <span className="tree-num">{count}</span>}
      </span>
      <span className="tree-acts">
        {onAdd && (
          <button type="button" className="tree-act" onClick={onAdd} title={addLabel} aria-label={addLabel}>
            <IconPlus />
          </button>
        )}
        {menu}
      </span>
    </div>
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
  onSelectClientProject,
  selectedClientProjectId = null,
  refreshKey = 0,
  logoRefreshKey = 0,
  onClientLogoChanged,
}) {
  const [tree, setTree] = useState([]);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(null);
  const [newName, setNewName] = useState('');
  const [clientSpaceFlag, setClientSpaceFlag] = useState(false);
  const [formError, setFormError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [renaming, setRenaming] = useState(null);
  const [renameName, setRenameName] = useState('');
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [busyId, setBusyId] = useState(null);
  const [openMenu, setOpenMenu] = useState(null);
  const [moving, setMoving] = useState(null);
  // Glisser-déposer : élément saisi et cible survolée.
  const [drag, setDrag] = useState(null);
  const [dropKey, setDropKey] = useState(null);
  const expandTimer = useRef(null);
  const photoInput = useRef(null);
  const photoTarget = useRef(null);
  const dragTimer = useRef(null);

  useEffect(() => {
    if (!openMenu) return undefined;
    function handleClickOutside(e) {
      if (!e.target.closest('.tree-menu')) setOpenMenu(null);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [openMenu]);

  // La carte de création ou de renommage reste visible, même en bas de l'arbre.
  useEffect(() => {
    if (!creating && !renaming) return;
    document.querySelector('.lists-tree .tree-create')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [creating?.at, creating?.parentId, renaming?.id]);

  function loadTree() {
    hierarchyService
      .getSpacesTree()
      .then((data) => {
        setTree(data);
        onTreeLoaded?.(data);
      })
      .catch((err) => notifyError(err.response?.data?.error || "Impossible de charger l'arborescence"));
  }

  useEffect(loadTree, [refreshKey, logoRefreshKey]);

  function toggle(id) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function expand(id) {
    setCollapsed((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }

  // type : space | folder | list | project | plist (liste dans un projet).
  // display : le texte affiché (« client » pour un dossier d'espace clients).
  function startCreating(type, parentId, extra = {}) {
    setCreating({ type, parentId, at: CREATE_AT[type], ...extra });
    setNewName('');
    setClientSpaceFlag(false);
    setFormError(false);
    setRenaming(null);
    if (parentId) expand(parentId);
  }

  function cancelCreating() {
    setCreating(null);
    setFormError(false);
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
      if (type === 'project') await hierarchyService.updateClientProject(id, renameName.trim());
      notifySuccess('Nom modifié');
      setRenaming(null);
      loadTree();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de renommer cet élément');
    }
  }

  async function handleCreate(e) {
    e.preventDefault();
    if (!creating || saving) return;
    const name = newName.trim();
    if (!name) {
      setFormError(true);
      return;
    }
    const display = creating.display || (creating.type === 'plist' ? 'list' : creating.type);
    setSaving(true);
    try {
      if (creating.type === 'space') {
        const space = await hierarchyService.createSpace({ name });
        if (clientSpaceFlag && space?.id) await hierarchyService.setClientSpace(space.id, true);
      } else if (creating.type === 'folder') {
        await hierarchyService.createFolder({ name, space_id: creating.parentId });
      } else if (creating.type === 'list') {
        await hierarchyService.createList({ name, folder_id: creating.parentId });
      } else if (creating.type === 'project') {
        await hierarchyService.createClientProject({ name, folder_id: creating.parentId });
      } else if (creating.type === 'plist') {
        await hierarchyService.createList({ name, folder_id: creating.folderId, project_id: creating.parentId });
      }
      notifySuccess(`${TEXTS[display].done} : « ${name} »`);
      setCreating(null);
      setNewName('');
      loadTree();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de créer cet élément');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleClientSpace(space) {
    if (busyId) return;
    setBusyId(space.id);
    try {
      await hierarchyService.setClientSpace(space.id, !space.is_client_space);
      notifySuccess(space.is_client_space ? 'Espace repassé en mode normal' : 'Espace clients activé : dossier = client, avec ses projets et listes');
      loadTree();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de modifier cet espace');
    } finally {
      setBusyId(null);
    }
  }

  function pickClientPhoto(folder) {
    if (busyId) return;
    photoTarget.current = folder;
    photoInput.current?.click();
  }

  async function saveClientPhoto(folder, logo) {
    setBusyId(folder.id);
    try {
      await hierarchyService.saveClientLogo(folder.id, logo);
      notifySuccess(logo ? `Photo de ${folder.name} enregistrée : elle sert aussi de logo dans le PDF` : `Photo de ${folder.name} retirée`);
      // La page recharge l'arbre et le rapport du client ; sans elle, l'arbre se recharge seul.
      if (onClientLogoChanged) onClientLogoChanged(folder.id);
      else loadTree();
    } catch (err) {
      notifyError(requestErrorMessage(err, 'La photo n’a pas été enregistrée'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleClientPhoto(e) {
    const file = e.target.files?.[0];
    const folder = photoTarget.current;
    e.target.value = '';
    photoTarget.current = null;
    if (!file || !folder) return;
    if (!LOGO_FILE_TYPES.test(file.type)) {
      notifyError('Choisissez une image PNG, JPG, WEBP ou SVG');
      return;
    }
    let logo;
    try {
      ({ logo } = await processLogo(await readAsDataUrl(file), false));
    } catch {
      notifyError('Impossible de lire cette image');
      return;
    }
    if (logo.length > LOGO_MAX_LENGTH) {
      notifyError('Image trop lourde : 400 Ko maximum');
      return;
    }
    await saveClientPhoto(folder, logo);
  }

  async function handleDelete(type, item, space) {
    if (busyId) return;
    const folderWord = space?.is_client_space ? 'client' : 'dossier';
    const messages = {
      space: `Supprimer l’espace « ${item.name} » ?\n\nIl disparaîtra avec son contenu de l’arborescence. Les tâches resteront conservées dans l’historique.`,
      folder: `Supprimer le ${folderWord} « ${item.name} » ?\n\nIl disparaîtra avec son contenu de l’arborescence. Les tâches resteront conservées dans l’historique.`,
      list: `Supprimer la liste « ${item.name} » ?\n\nSes tâches resteront conservées dans l’historique.`,
      project: `Supprimer le projet « ${item.name} » ?\n\nSes listes et leurs tâches ne sont pas supprimées : elles repassent directement sous le client.`,
    };
    if (!window.confirm(messages[type])) return;

    setBusyId(item.id);
    try {
      if (type === 'space') await hierarchyService.deleteSpace(item.id);
      if (type === 'folder') await hierarchyService.deleteFolder(item.id);
      if (type === 'list') await hierarchyService.deleteList(item.id);
      if (type === 'project') await hierarchyService.deleteClientProject(item.id);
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

  // Ce que fait un dépôt de l'élément saisi sur une cible, ou null si ce n'est pas permis.
  // Liste → dossier ou projet ; projet → dossier ; dossier → espace.
  function dropAction(target) {
    if (!drag) return null;
    if (drag.type === 'list') {
      if (target.type === 'folder' && (target.id !== drag.folderId || drag.projectId)) {
        return () => hierarchyService.moveList(drag.id, target.id, null);
      }
      if (target.type === 'project' && target.id !== drag.projectId) {
        return () => hierarchyService.moveList(drag.id, target.folderId, target.id);
      }
    }
    if (drag.type === 'project' && target.type === 'folder' && target.id !== drag.folderId) {
      return () => hierarchyService.moveClientProject(drag.id, target.id);
    }
    if (drag.type === 'folder' && target.type === 'space' && target.id !== drag.spaceId) {
      return () => hierarchyService.moveFolder(drag.id, target.id);
    }
    return null;
  }

  function endDrag() {
    clearTimeout(dragTimer.current);
    setDrag(null);
    setDropKey(null);
    clearTimeout(expandTimer.current);
  }

  // source : l'élément de la ligne s'il peut être saisi ; target : la ligne comme cible de dépôt.
  function dndProps(source, target) {
    const key = `${target.type}:${target.id}`;
    return {
      draggable: Boolean(source) && !creating && !renaming && !searching,
      dragging: Boolean(drag && source && drag.id === source.id),
      over: dropKey === key,
      onDragStart: source
        ? (e) => {
            e.stopPropagation();
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', source.name);
            // Chrome annule le glisser si la page change pendant dragstart (consigne affichée,
            // ligne estompée) : on met l'écran à jour juste après.
            dragTimer.current = setTimeout(() => {
              setOpenMenu(null);
              setDrag(source);
            }, 0);
          }
        : undefined,
      onDragEnd: endDrag,
      onDragOver: (e) => {
        if (!dropAction(target)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (dropKey !== key) {
          setDropKey(key);
          clearTimeout(expandTimer.current);
          // Une cible repliée s'ouvre si on la survole un instant.
          if (collapsed.has(target.id)) expandTimer.current = setTimeout(() => expand(target.id), 700);
        }
      },
      onDragLeave: (e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        if (dropKey === key) {
          setDropKey(null);
          clearTimeout(expandTimer.current);
        }
      },
      onDrop: async (e) => {
        e.preventDefault();
        const run = dropAction(target);
        const source = drag;
        endDrag();
        if (!run) return;
        if (
          source.type === 'folder' &&
          !window.confirm(`Déplacer « ${source.name} » et tout son contenu vers l’espace « ${target.name} » ?`)
        ) {
          return;
        }
        try {
          await run();
          notifySuccess(`« ${source.name} » déplacé dans « ${target.name} »`);
          loadTree();
          onHierarchyDeleted?.();
        } catch (err) {
          notifyError(err.response?.data?.error || 'Déplacement impossible');
        }
      },
    };
  }

  function menuProps(key, label) {
    return {
      open: openMenu === key,
      onToggle: () => setOpenMenu((cur) => (cur === key ? null : key)),
      onClose: () => setOpenMenu(null),
      disabled: Boolean(busyId),
      triggerLabel: `Actions pour ${label}`,
    };
  }

  // Carte de création, affichée à l'endroit où l'élément apparaîtra.
  function renderCreateCard(at, parentId, depth, parentName, clientChoice = false) {
    if (!creating || creating.at !== at || creating.parentId !== parentId) return null;
    const display = creating.display || (creating.type === 'plist' ? 'list' : creating.type);
    const t = TEXTS[display];
    return (
      <form className={`tree-create${formError ? ' has-error' : ''}`} style={{ '--d': depth }} onSubmit={handleCreate} noValidate>
        {clientChoice && (
          <div className="tree-create-types" role="group" aria-label="Type à créer">
            {[
              ['project', 'Projet', IconBriefcase],
              ['list', 'Liste', IconChecklist],
            ].map(([type, text, Icon]) => (
              <button
                key={type}
                type="button"
                aria-pressed={creating.type === type}
                onClick={() => setCreating((c) => ({ ...c, type, display: undefined }))}
              >
                <Icon />
                {text}
              </button>
            ))}
          </div>
        )}
        <div className="tree-create-title">
          <span>{t.title}{parentName ? ' dans' : ''}</span>
          {parentName && <b title={parentName}>{parentName}</b>}
        </div>
        <div className="tree-create-field">
          <input
            value={newName}
            onChange={(e) => {
              setNewName(e.target.value);
              if (formError && e.target.value.trim()) setFormError(false);
            }}
            onKeyDown={(e) => e.key === 'Escape' && cancelCreating()}
            placeholder={t.ph}
            aria-label={t.name}
            aria-invalid={formError}
            maxLength={150}
            autoFocus
          />
          <button type="submit" className="tree-create-ok" aria-label="Créer" title="Créer" disabled={saving}>
            <IconCheck />
          </button>
          <button type="button" className="tree-create-no" aria-label="Annuler" title="Annuler" onClick={cancelCreating}>
            <IconX />
          </button>
        </div>
        {creating.type === 'space' && (
          <label className="tree-create-check">
            <input type="checkbox" checked={clientSpaceFlag} onChange={(e) => setClientSpaceFlag(e.target.checked)} />
            <span>
              Espace clients
              <small>On y crée des clients, puis leurs projets.</small>
            </span>
          </label>
        )}
        <p className="tree-create-hint" role={formError ? 'alert' : undefined}>
          {formError ? <span className="tree-create-err">Donnez un nom. </span> : null}
          <kbd>Entrée</kbd> créer · <kbd>Échap</kbd> annuler
        </p>
      </form>
    );
  }

  function renderRenameCard(type, id, depth) {
    return (
      <form className="tree-create" style={{ '--d': depth }} onSubmit={(e) => handleRename(e, type, id)}>
        <div className="tree-create-title">
          <span>Renommer</span>
        </div>
        <div className="tree-create-field">
          <input
            value={renameName}
            onChange={(e) => setRenameName(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setRenaming(null)}
            aria-label="Nouveau nom"
            maxLength={150}
            autoFocus
          />
          <button type="submit" className="tree-create-ok" aria-label="Renommer" title="Renommer">
            <IconCheck />
          </button>
          <button type="button" className="tree-create-no" aria-label="Annuler" title="Annuler" onClick={() => setRenaming(null)}>
            <IconX />
          </button>
        </div>
      </form>
    );
  }

  const isRenaming = (type, id) => renaming && renaming.type === type && renaming.id === id;

  function renderEmpty(depth, text, onClick) {
    return (
      <p className="tree-void" style={{ '--d': depth }}>
        Vide ·{' '}
        <button type="button" onClick={onClick}>
          {text}
        </button>
      </p>
    );
  }

  function renderList(list, space, folder, depth) {
    if (isRenaming('list', list.id)) return <div key={list.id}>{renderRenameCard('list', list.id, depth)}</div>;
    const payload = { ...list, spaceId: space.id, folderId: folder.id };
    const key = `list:${list.id}`;
    return (
      <TreeRow
        key={list.id}
        depth={depth}
        kind="list"
        icon={<IconChecklist />}
        label={list.name}
        active={selectedListId === list.id}
        onSelect={() => onSelectList?.(list.id, payload)}
        dataListId={list.id}
        dnd={dndProps(
          { type: 'list', id: list.id, name: list.name, folderId: folder.id, projectId: list.project_id || null },
          { type: 'list', id: list.id }
        )}
        count={Number(list.task_count || 0)}
        late={Number(list.late_count || 0)}
        menuOpen={openMenu === key}
        menu={
          <NodeActionsMenu
            {...menuProps(key, `la liste ${list.name}`)}
            actions={[
              { label: 'Ajouter une tâche', icon: IconPlus, onClick: () => onAddTask?.(list.id, payload) },
              { label: 'Renommer la liste', icon: IconPencil, onClick: () => startRenaming('list', list) },
              { label: 'Déplacer…', icon: IconArrowRight, onClick: () => setMoving({ type: 'list', item: list, space, folder }) },
              { label: 'Supprimer la liste', icon: IconTrash, danger: true, onClick: () => handleDelete('list', list, space) },
            ]}
          />
        }
      />
    );
  }

  function renderProject(project, projectLists, space, folder, depth, searching) {
    const isClient = Boolean(space.is_client_space);
    const open = searching || !collapsed.has(project.id);
    const key = `project:${project.id}`;
    const creatingHere = creating && creating.at === 'project' && creating.parentId === project.id;
    return (
      <div key={project.id} className="tree-group">
        {isRenaming('project', project.id) ? (
          renderRenameCard('project', project.id, depth)
        ) : (
          <TreeRow
            depth={depth}
            kind="project"
            icon={<IconBriefcase />}
            label={project.name}
            active={isClient && selectedClientProjectId === project.id && !selectedListId}
            open={open}
            onToggle={() => toggle(project.id)}
            // Dans un espace clients, cliquer sur un projet ouvre son tableau de bord (la flèche replie/déplie).
            onSelect={isClient ? () => onSelectClientProject?.(project, folder, space) : undefined}
            dnd={dndProps(
              { type: 'project', id: project.id, name: project.name, folderId: folder.id },
              { type: 'project', id: project.id, name: project.name, folderId: folder.id }
            )}
            count={sum(projectLists, 'task_count')}
            late={sum(projectLists, 'late_count')}
            addLabel={`Ajouter une liste dans ${project.name}`}
            onAdd={() => startCreating('plist', project.id, { folderId: folder.id })}
            menuOpen={openMenu === key}
            menu={
              <NodeActionsMenu
                {...menuProps(key, `le projet ${project.name}`)}
                actions={[
                  { label: 'Ajouter une liste', icon: IconPlus, onClick: () => startCreating('plist', project.id, { folderId: folder.id }) },
                  { label: 'Renommer le projet', icon: IconPencil, onClick: () => startRenaming('project', project) },
                  { label: 'Déplacer vers un autre client…', icon: IconArrowRight, onClick: () => setMoving({ type: 'project', item: project, space, folder }) },
                  { label: 'Supprimer le projet', icon: IconTrash, danger: true, onClick: () => handleDelete('project', project, space) },
                ]}
              />
            }
          />
        )}
        {(open || creatingHere) && (
          <div className="tree-kids" style={{ '--d': depth }}>
            {renderCreateCard('project', project.id, depth + 1, project.name)}
            {projectLists.map((list) => renderList(list, space, folder, depth + 1))}
            {projectLists.length === 0 &&
              !creatingHere &&
              renderEmpty(depth + 1, 'ajouter une liste', () => startCreating('plist', project.id, { folderId: folder.id }))}
          </div>
        )}
      </div>
    );
  }

  function renderFolder(folder, space, searching) {
    const isClient = Boolean(space.is_client_space);
    const open = searching || !collapsed.has(folder.id);
    const key = `folder:${folder.id}`;
    const word = isClient ? 'client' : 'dossier';
    const creatingHere = creating && creating.at === 'folder' && creating.parentId === folder.id;
    const projects = folder.projects || [];
    const looseLists = folder.lists.filter((list) => !list.project_id);
    const addFirst = () => startCreating(isClient ? 'project' : 'list', folder.id);

    return (
      <div key={folder.id} className="tree-group">
        {isRenaming('folder', folder.id) ? (
          renderRenameCard('folder', folder.id, 1)
        ) : (
          <TreeRow
            depth={1}
            kind={isClient ? 'client' : 'folder'}
            icon={isClient ? <ClientAvatar folderId={folder.id} version={folder.logo_version} /> : open ? <IconFolderOpen /> : <IconFolder />}
            label={folder.name}
            active={isClient && selectedClientId === folder.id && !selectedListId && !selectedClientProjectId}
            open={open}
            onToggle={() => toggle(folder.id)}
            onSelect={isClient ? () => onSelectClient?.(folder, space) : undefined}
            dnd={dndProps(
              { type: 'folder', id: folder.id, name: folder.name, spaceId: space.id },
              { type: 'folder', id: folder.id, name: folder.name }
            )}
            count={sum(folder.lists, 'task_count')}
            late={sum(folder.lists, 'late_count')}
            addLabel={`Ajouter un projet ou une liste dans ${folder.name}`}
            onAdd={addFirst}
            menuOpen={openMenu === key}
            menu={
              <NodeActionsMenu
                {...menuProps(key, `le ${word} ${folder.name}`)}
                actions={[
                  { label: 'Ajouter un projet', icon: IconPlus, onClick: () => startCreating('project', folder.id) },
                  { label: 'Ajouter une liste', icon: IconPlus, onClick: () => startCreating('list', folder.id) },
                  { label: `Renommer le ${word}`, icon: IconPencil, onClick: () => startRenaming('folder', folder) },
                  ...(isClient
                    ? [
                        { label: folder.logo_version ? 'Changer la photo' : 'Ajouter une photo', icon: IconImage, onClick: () => pickClientPhoto(folder) },
                        ...(folder.logo_version
                          ? [{ label: 'Retirer la photo', icon: IconX, onClick: () => saveClientPhoto(folder, null) }]
                          : []),
                      ]
                    : []),
                  { label: 'Déplacer vers un autre espace…', icon: IconArrowRight, onClick: () => setMoving({ type: 'folder', item: folder, space, folder }) },
                  { label: `Supprimer le ${word}`, icon: IconTrash, danger: true, onClick: () => handleDelete('folder', folder, space) },
                ]}
              />
            }
          />
        )}
        {(open || creatingHere) && (
          <div className="tree-kids" style={{ '--d': 1 }}>
            {renderCreateCard('folder', folder.id, 2, folder.name, true)}
            {projects.map((project) => {
              const projectLists = folder.lists.filter((l) => l.project_id === project.id);
              // Pendant une recherche, un projet sans liste trouvée est masqué.
              if (searching && projectLists.length === 0) return null;
              return renderProject(project, projectLists, space, folder, 2, searching);
            })}
            {looseLists.map((list) => renderList(list, space, folder, 2))}
            {folder.lists.length === 0 &&
              projects.length === 0 &&
              !creatingHere &&
              renderEmpty(2, isClient ? 'ajouter un projet' : 'ajouter une liste', addFirst)}
          </div>
        )}
      </div>
    );
  }

  function renderSpace(space, searching) {
    const isClient = Boolean(space.is_client_space);
    const open = searching || !collapsed.has(space.id);
    const key = `space:${space.id}`;
    const allLists = space.folders.flatMap((f) => f.lists);
    const creatingHere = creating && creating.at === 'space' && creating.parentId === space.id;
    const addChild = () => startCreating('folder', space.id, isClient ? { display: 'client' } : {});
    const addText = isClient ? 'Ajouter un client' : 'Ajouter un dossier';

    return (
      <div key={space.id} className="tree-group">
        {isRenaming('space', space.id) ? (
          renderRenameCard('space', space.id, 0)
        ) : (
          <TreeRow
            depth={0}
            kind="space"
            icon={isClient ? <IconUsers /> : <IconSpace />}
            label={space.name}
            badge={isClient ? <span className="tree-tag">Clients</span> : null}
            active={selectedSpaceId === space.id && !selectedListId && !selectedClientId}
            open={open}
            onToggle={() => toggle(space.id)}
            onSelect={() => onSelectSpace?.(space)}
            dnd={dndProps(null, { type: 'space', id: space.id, name: space.name })}
            count={sum(allLists, 'task_count')}
            late={sum(allLists, 'late_count')}
            addLabel={`${addText} dans ${space.name}`}
            onAdd={addChild}
            menuOpen={openMenu === key}
            menu={
              <NodeActionsMenu
                {...menuProps(key, `l’espace ${space.name}`)}
                actions={[
                  { label: addText, icon: IconPlus, onClick: addChild },
                  { label: 'Renommer l’espace', icon: IconPencil, onClick: () => startRenaming('space', space) },
                  {
                    label: isClient ? 'Repasser en espace normal' : 'Utiliser comme espace clients',
                    icon: IconUsers,
                    onClick: () => handleToggleClientSpace(space),
                  },
                  { label: 'Supprimer l’espace', icon: IconTrash, danger: true, onClick: () => handleDelete('space', space, space) },
                ]}
              />
            }
          />
        )}
        {(open || creatingHere) && (
          <div className="tree-kids" style={{ '--d': 0 }}>
            {renderCreateCard('space', space.id, 1, space.name)}
            {space.folders.map((folder) => renderFolder(folder, space, searching))}
            {space.folders.length === 0 &&
              !creatingHere &&
              renderEmpty(1, isClient ? 'ajouter un client' : 'ajouter un dossier', addChild)}
          </div>
        )}
      </div>
    );
  }

  const visibleTree = filterTree(tree, query);
  const searching = query.trim().length > 0;

  return (
    <div className="lists-tree">
      {/* Photo d'un client, choisie depuis son menu ⋮ (elle sert aussi de logo du rapport PDF). */}
      <input ref={photoInput} type="file" accept={LOGO_ACCEPT} hidden onChange={handleClientPhoto} />
      {/* En-tête fixe : seules les lignes de l'arbre défilent. */}
      <div className="tree-toolbar">
        <div className="tree-head">
          <h2 className="lists-panel-title">Arborescence</h2>
          <button
            type="button"
            className="tree-head-add"
            onClick={() => startCreating('space', null)}
            title="Créer un espace"
            aria-label="Créer un espace"
          >
            <IconPlus />
          </button>
        </div>

        {tree.length > 0 && (
          <label className="tree-search">
            <IconSearch />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrer…"
              aria-label="Filtrer l’arborescence"
            />
          </label>
        )}
        {drag && (
          <p className="tree-drag-hint" role="status">
            {drag.type === 'list' && 'Déposez la liste sur un dossier ou un projet'}
            {drag.type === 'project' && 'Déposez le projet sur un dossier'}
            {drag.type === 'folder' && 'Déposez le dossier sur un espace'}
          </p>
        )}
      </div>

      <div className="tree-scroll" onScroll={(e) => e.currentTarget.classList.toggle('is-scrolled', e.currentTarget.scrollTop > 0)}>
        {renderCreateCard('root', null, 0, null)}
        {tree.length === 0 && !creating && (
          <p className="tree-empty">
            Aucun espace pour le moment.{' '}
            <button type="button" className="tree-link" onClick={() => startCreating('space', null)}>
              Créer un espace
            </button>
          </p>
        )}
        {tree.length > 0 && visibleTree.length === 0 && <p className="tree-empty">Aucun résultat pour « {query.trim()} ».</p>}
        {visibleTree.map((space) => renderSpace(space, searching))}
      </div>
      {moving && (
        <MoveNodeDialog
          node={moving}
          tree={tree}
          onClose={() => setMoving(null)}
          onMoved={() => {
            setMoving(null);
            loadTree();
            onHierarchyDeleted?.();
          }}
        />
      )}
    </div>
  );
}

export default HierarchyTree;
