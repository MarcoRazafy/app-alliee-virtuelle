import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import * as messageService from '../../services/messageService';
import * as userService from '../../services/userService';
import { getSocket } from '../../services/socket';
import useAuthStore from '../../store/authStore';
import { IconChevronDown, IconPencil, IconSearch } from '../icons';
import DockAvatar from './DockAvatar';
import DockChatWindow from './DockChatWindow';
import { formatConversationTime } from './messagingHelpers';
import {
  buildThreads,
  filterThreads,
  isDockHiddenOn,
  maxWindowsFor,
  openWindow,
  replaceWindow,
  threadKey,
  totalUnread,
  windowConcerned,
} from './dockHelpers';
import '../../styles/messaging.css';
import '../../styles/messaging-dock.css';

const OPEN_KEY = 'msg-dock-open';
const NEW_KEY = 'new:new';

function readOpen() {
  try {
    return localStorage.getItem(OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

// Messagerie flottante façon LinkedIn : barre en bas à droite, conversations à côté.
// Montée une seule fois dans App pour rester ouverte d'une page à l'autre.
function MessagingDock() {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const [open, setOpen] = useState(readOpen);
  const [conversations, setConversations] = useState([]);
  const [groups, setGroups] = useState([]);
  const [directory, setDirectory] = useState([]);
  const [onlineIds, setOnlineIds] = useState(() => new Set());
  const [search, setSearch] = useState('');
  const [windows, setWindows] = useState([]);
  const [refreshKeys, setRefreshKeys] = useState({});
  const [maxWindows, setMaxWindows] = useState(() => maxWindowsFor(typeof window === 'undefined' ? 1440 : window.innerWidth));
  const windowsRef = useRef(windows);
  windowsRef.current = windows;

  const userId = user?.id;
  const hidden = !userId || isDockHiddenOn(location.pathname);

  const loadLists = useCallback(() => {
    Promise.all([messageService.getConversations(), messageService.getMessageGroups()])
      .then(([convs, grps]) => {
        setConversations(convs);
        setGroups(grps);
      })
      .catch(() => {});
  }, []);

  const loadOnline = useCallback(() => {
    messageService.getOnlineUsers().then((ids) => setOnlineIds(new Set(ids))).catch(() => {});
  }, []);

  // Changement de compte : on repart de zéro.
  useEffect(() => {
    setWindows([]);
    setRefreshKeys({});
    setConversations([]);
    setGroups([]);
    setDirectory([]);
    if (!userId) return undefined;
    userService.getUsers().then(setDirectory).catch(() => {});
    loadOnline();
    const timer = window.setInterval(loadOnline, 60000);
    return () => window.clearInterval(timer);
  }, [userId, loadOnline]);

  // Revenir d'une autre page (ex. la messagerie complète) : les non-lus ont pu changer.
  useEffect(() => {
    if (!hidden) loadLists();
  }, [hidden, loadLists]);

  useEffect(() => {
    if (!userId) return undefined;
    const socket = getSocket();
    function bump(payload) {
      const concerned = windowsRef.current.filter((win) => win.type !== 'new' && windowConcerned(win, payload));
      if (concerned.length === 0) return;
      setRefreshKeys((keys) => {
        const next = { ...keys };
        concerned.forEach((win) => {
          next[threadKey(win)] = (next[threadKey(win)] || 0) + 1;
        });
        return next;
      });
    }
    function onMessage(payload) {
      loadLists();
      bump(payload);
    }
    function onGroupDeleted(payload) {
      loadLists();
      setWindows((current) => current.filter((win) => !(win.type === 'group' && win.id === payload?.groupId)));
    }
    socket.on('message:new', onMessage);
    socket.on('poll:update', bump);
    socket.on('group:changed', loadLists);
    socket.on('group:deleted', onGroupDeleted);
    socket.on('presence:update', loadOnline);
    return () => {
      socket.off('message:new', onMessage);
      socket.off('poll:update', bump);
      socket.off('group:changed', loadLists);
      socket.off('group:deleted', onGroupDeleted);
      socket.off('presence:update', loadOnline);
    };
  }, [userId, loadLists, loadOnline]);

  useEffect(() => {
    function onResize() {
      const max = maxWindowsFor(window.innerWidth);
      setMaxWindows(max);
      setWindows((current) => current.slice(0, max));
    }
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Le chrono de connexion (bas droite par défaut) se décale au-dessus de la barre.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('has-msg-dock', !hidden);
    root.classList.toggle('has-msg-dock-open', !hidden && open);
    return () => root.classList.remove('has-msg-dock', 'has-msg-dock-open');
  }, [hidden, open]);

  const threads = useMemo(() => buildThreads(conversations, groups), [conversations, groups]);
  const threadsByKey = useMemo(() => new Map(threads.map((t) => [threadKey(t), t])), [threads]);
  const people = useMemo(() => new Map(directory.map((p) => [p.id, p])), [directory]);
  const visibleThreads = useMemo(() => filterThreads(threads, search), [threads, search]);
  const unread = totalUnread(threads);

  if (hidden) return null;

  function toggleOpen() {
    setOpen((value) => {
      try {
        localStorage.setItem(OPEN_KEY, value ? '0' : '1');
      } catch {
        // stockage indisponible : l'état n'est simplement pas retenu
      }
      return !value;
    });
  }

  function withAvatar(thread) {
    return thread.type === 'private' ? { ...thread, hasAvatar: Boolean(people.get(thread.id)?.has_avatar) } : thread;
  }

  function openThread(thread) {
    setWindows((current) => openWindow(current, withAvatar(thread), maxWindows));
  }

  function openNew() {
    setWindows((current) => openWindow(current, { type: 'new', id: 'new', name: 'Nouveau message' }, maxWindows));
  }

  function pickRecipient(person) {
    const thread = { type: 'private', id: person.id, name: person.full_name, hasAvatar: Boolean(person.has_avatar) };
    setWindows((current) => replaceWindow(current, NEW_KEY, thread));
  }

  function toggleWindow(key) {
    setWindows((current) => current.map((win) => (threadKey(win) === key ? { ...win, minimized: !win.minimized } : win)));
  }

  function closeWindow(key) {
    setWindows((current) => current.filter((win) => threadKey(win) !== key));
  }

  function expand(win) {
    const path = user.role === 'ADMIN' ? '/admin/messaging' : '/messaging';
    navigate(path, win.type === 'private' ? { state: { employeeId: win.id } } : undefined);
  }

  function subtitleOf(win) {
    if (win.type === 'private') return onlineIds.has(win.id) ? 'En ligne' : 'Hors ligne';
    const count = threadsByKey.get(threadKey(win))?.memberCount;
    return count ? `${count} membres` : 'Groupe';
  }

  return (
    <div className="mdock-root">
      <section className={`mdock-panel${open ? ' mdock-panel--open' : ''}`} aria-label="Messagerie">
        <header className="mdock-head" onClick={toggleOpen}>
          <DockAvatar id={user.id} name={user.full_name} hasAvatar={user.has_avatar !== false} online size={32} />
          <span className="mdock-head-text">
            <span className="mdock-head-title">Messagerie</span>
          </span>
          {unread > 0 && <span className="mdock-badge" aria-label={`${unread} message(s) non lu(s)`}>{unread}</span>}
          <span className="mdock-head-actions" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="mdock-icon-btn" onClick={openNew} title="Nouveau message" aria-label="Nouveau message">
              <IconPencil />
            </button>
            <button
              type="button"
              className={`mdock-icon-btn mdock-chevron${open ? '' : ' mdock-chevron--up'}`}
              onClick={toggleOpen}
              title={open ? 'Réduire' : 'Agrandir'}
              aria-label={open ? 'Réduire la messagerie' : 'Agrandir la messagerie'}
              aria-expanded={open}
            >
              <IconChevronDown />
            </button>
          </span>
        </header>

        {open && (
          <>
            <label className="mdock-search">
              <IconSearch />
              <input placeholder="Rechercher dans les messages" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            <div className="mdock-list">
              {visibleThreads.length === 0 && (
                <p className="mdock-empty">
                  {threads.length === 0 ? 'Aucune conversation. Écrivez à un collègue avec le crayon ci-dessus.' : 'Aucun résultat.'}
                </p>
              )}
              {visibleThreads.map((thread) => {
                const shown = withAvatar(thread);
                return (
                  <button
                    key={threadKey(thread)}
                    type="button"
                    className={`mdock-row${thread.unread > 0 ? ' mdock-row--unread' : ''}`}
                    onClick={() => openThread(thread)}
                  >
                    <DockAvatar
                      kind={thread.type === 'group' ? 'group' : 'user'}
                      id={thread.id}
                      name={thread.name}
                      hasAvatar={shown.hasAvatar}
                      online={thread.type === 'private' && onlineIds.has(thread.id)}
                      size={40}
                    />
                    <span className="mdock-row-body">
                      <span className="mdock-row-top">
                        <span className="mdock-row-name">{thread.name}</span>
                        <span className="mdock-row-time">{formatConversationTime(thread.lastAt)}</span>
                      </span>
                      <span className="mdock-row-bottom">
                        <span className="mdock-row-preview">{thread.preview || (thread.type === 'group' ? 'Groupe' : 'Aucun message')}</span>
                        {thread.unread > 0 && <span className="mdock-badge mdock-badge--sm">{thread.unread}</span>}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            <button type="button" className="mdock-footer" onClick={() => navigate(user.role === 'ADMIN' ? '/admin/messaging' : '/messaging')}>
              Ouvrir la messagerie complète
            </button>
          </>
        )}
      </section>

      {windows.map((win) => {
        const key = threadKey(win);
        return (
          <DockChatWindow
            key={key}
            win={win}
            meId={user.id}
            directory={directory}
            onlineIds={onlineIds}
            subtitle={subtitleOf(win)}
            unread={threadsByKey.get(key)?.unread || 0}
            refreshKey={refreshKeys[key] || 0}
            onToggle={() => toggleWindow(key)}
            onClose={() => closeWindow(key)}
            onExpand={() => expand(win)}
            onPick={pickRecipient}
            onRead={loadLists}
          />
        );
      })}
    </div>
  );
}

export default MessagingDock;
