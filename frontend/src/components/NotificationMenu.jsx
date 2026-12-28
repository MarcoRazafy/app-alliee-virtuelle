import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as notificationService from '../services/notificationService';
import { getSocket } from '../services/socket';
import { playNotificationSound } from '../utils/alarmSound';
import { getUser } from '../services/auth';
import { formatRelativeTime } from '../utils/formatters';
import {
  IconBell,
  IconCalendarWeek,
  IconCheckCircle,
  IconChat,
  IconClock,
  IconFolder,
  IconMegaphone,
  IconTrash,
  IconUser,
  IconUsers,
  IconWorkspace,
} from './icons';
import '../styles/notifications.css';

const ACTION_LABELS = {
  CREATE_TASK: 'a créé une tâche',
  DELETE_TASK: 'a supprimé une tâche',
  MOVE_TASK: 'a déplacé une tâche vers un autre projet',
  START_TIMELOG: 'a démarré un chrono',
  ADD_MANUAL_TIMELOG: 'a ajouté du temps manuellement',
  STOP_TIMELOG: 'a arrêté un chrono',
  AUTO_STOP_TIMELOG: 'a arrêté automatiquement un chrono',
  AUTO_STOP_TIMELOG_LOGOUT: 'a arrêté un chrono en se déconnectant',
  AUTO_STOP_TIMELOG_DISCONNECT: 'a arrêté un chrono après une déconnexion',
  COMPLETE_TASK: 'a terminé une tâche',
  CONFIRM_TASK: 'a confirmé une tâche',
  REJECT_TASK: 'a renvoyé une tâche en cours',
  VALIDATE_MY_DAY: 'a validé sa journée',
  REQUEST_EXTRA_TASK: 'a demandé une tâche supplémentaire',
  APPROVE_EXTRA_TASK: 'a approuvé une demande de tâche',
  REJECT_EXTRA_TASK: 'a refusé une demande de tâche',
  DELETE_TASK_ATTACHMENT: 'a supprimé une pièce jointe',
  REGISTER_USER: "s'est inscrit et attend une validation",
  APPROVE_USER: 'a approuvé un compte',
  REJECT_USER: 'a refusé un compte',
  SUSPEND_USER: 'a suspendu un compte',
  ACTIVATE_USER: 'a réactivé un compte',
  PROMOTE_USER: 'a nommé un administrateur',
  GRANT_ALL_TASKS_ACCESS: 'a donné l’accès à toutes les tâches',
  REVOKE_ALL_TASKS_ACCESS: 'a retiré l’accès à toutes les tâches',
  GRANT_TIME_EDIT_ACCESS: 'a autorisé la modification des heures',
  REVOKE_TIME_EDIT_ACCESS: 'a retiré la modification des heures',
  UPDATE_TIMELOG: 'a corrigé un temps de tâche',
  DELETE_TIMELOG: 'a supprimé un temps de tâche',
  UPDATE_USER_SESSION: 'a corrigé une heure de connexion',
  DELETE_USER_SESSION: 'a supprimé une connexion',
  CREATE_SPACE: 'a créé un espace client',
  UPDATE_SPACE: 'a modifié un espace client',
  DELETE_SPACE: 'a supprimé un espace client',
  CREATE_FOLDER: 'a créé un projet',
  UPDATE_FOLDER: 'a modifié un projet',
  DELETE_FOLDER: 'a supprimé un projet',
  CREATE_LIST: 'a créé une liste',
  UPDATE_LIST: 'a renommé une liste',
  DELETE_PROJECT: 'a supprimé une liste',
  CREATE_RESOURCE_FOLDER: 'a créé un dossier de ressources',
  RENAME_RESOURCE_FOLDER: 'a renommé un dossier de ressources',
  TRASH_RESOURCE_FOLDER: 'a placé un dossier dans la corbeille',
  RESTORE_RESOURCE_FOLDER: 'a restauré un dossier',
  PERMANENT_DELETE_RESOURCE_FOLDER: 'a supprimé définitivement un dossier',
  UPLOAD_RESOURCE_FILE: 'a ajouté un fichier',
  CREATE_RESOURCE_DOCUMENT: 'a créé un document',
  CREATE_RESOURCE_PAGE: 'a créé une page de ressources',
  UPDATE_RESOURCE_PAGE: 'a modifié une page de ressources',
  TRASH_RESOURCE_FILE: 'a placé un fichier dans la corbeille',
  RESTORE_RESOURCE_FILE: 'a restauré un fichier',
  PERMANENT_DELETE_RESOURCE_FILE: 'a supprimé définitivement un fichier',
  SHARE_FOLDER: 'a partagé un dossier',
  REVOKE_SHARE: 'a retiré un partage',
  CREATE_WEEKLY_PLANNING: 'a créé un planning',
  UPDATE_WEEKLY_PLANNING: 'a modifié un planning',
  SUBMIT_WEEKLY_PLANNING: 'a soumis un planning',
  ADMIN_UPDATE_WEEKLY_PLANNING: 'a corrigé un planning',
  SET_ATTENDANCE_OVERRIDE: 'a corrigé une présence',
  RESET_ATTENDANCE_OVERRIDE: 'a rétabli le calcul automatique de présence',
  PUBLISH_ANNOUNCEMENT: 'a publié une annonce',
  MENTION_IN_COMMENT: 'vous a mentionné dans un commentaire',
};

function getEventIcon(item) {
  if (item.entity_type === 'announcement') return IconMegaphone;
  if (item.action.includes('TIMELOG')) return IconClock;
  if (item.entity_type === 'task_comment') return IconChat;
  if (item.entity_type === 'task') return IconCheckCircle;
  if (item.entity_type === 'weekly_planning' || item.entity_type === 'attendance_override') return IconCalendarWeek;
  if (item.entity_type.startsWith('resources_')) return IconFolder;
  if (item.entity_type === 'user') return IconUsers;
  if (item.entity_type.startsWith('task_')) return IconWorkspace;
  if (item.action.includes('DELETE') || item.action.includes('TRASH')) return IconTrash;
  return IconUser;
}

function eventText(item) {
  const actor = item.actor_name || 'Le système';
  const action = ACTION_LABELS[item.action] || 'a effectué une action';
  const subject = item.entity_name || item.details?.title || item.details?.task_title || item.details?.file_name;
  return {
    title: `${actor} ${action}`,
    subject: subject ? `« ${subject} »` : null,
  };
}

function resolveLink(item, isAdmin) {
  const { entity_type: type, entity_id: id, action, details } = item;
  if (action === 'DELETE_TASK') return null;
  if (type === 'announcement') return `/announcements?open=${id}`;
  if (type === 'task') return `/tasks/${id}`;
  if (type === 'task_attachment' && details?.task_id) return `/tasks/${details.task_id}`;
  if (type === 'task_comment' && details?.task_id) return `/tasks/${details.task_id}?comment=${id}`;
  if (type === 'extra_task_requests') return isAdmin ? '/admin/task-requests' : '/tasks';
  if (type === 'weekly_planning' || type === 'attendance_override') {
    return isAdmin ? '/admin/planning' : '/planning';
  }
  if (type === 'user') return isAdmin ? '/admin/users' : null;
  if (type && type.startsWith('resources_')) return isAdmin ? '/admin/resources' : '/resources';
  if (type && type.startsWith('task_')) return isAdmin ? '/admin/lists' : '/tasks';
  if (action === 'VALIDATE_MY_DAY') return isAdmin ? '/admin/validate' : null;
  return null;
}

function NotificationMenu() {
  const navigate = useNavigate();
  const isAdmin = getUser()?.role === 'ADMIN';
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const lastUnreadRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const rootRef = useRef(null);

  function handleItemClick(item) {
    const link = resolveLink(item, isAdmin);
    if (!link) return;
    setOpen(false);
    navigate(link);
  }

  async function load() {
    try {
      const data = await notificationService.getNotifications();
      setItems(data.items || []);
      const next = data.unread_count || 0;
      if (lastUnreadRef.current !== null && next > lastUnreadRef.current) playNotificationSound();
      lastUnreadRef.current = next;
      setUnreadCount(next);
      setLoadError(false);
      return data;
    } catch {
      setLoadError(true);
      return null;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      if (cancelled) return;
      await load();
    }

    poll();
    const interval = window.setInterval(poll, 30000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const socket = getSocket();
    const me = getUser();
    function onNotification(payload) {
      if (payload?.actorId && me && payload.actorId === me.id) return;
      load();
    }
    socket.on('notification:new', onNotification);
    return () => socket.off('notification:new', onNotification);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function closeOnOutsideClick(event) {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    }

    function closeOnEscape(event) {
      if (event.key === 'Escape') setOpen(false);
    }

    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, []);

  async function openMenu() {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (!nextOpen) return;

    const data = await load();
    if ((data?.unread_count || unreadCount) > 0) {
      setUnreadCount(0);
      setItems((current) => current.map((item) => ({ ...item, is_unread: false })));
      notificationService.markAllNotificationsRead().catch(() => load());
    }
  }

  return (
    <div className="notification-menu" ref={rootRef}>
      <button
        type="button"
        className={`icon-btn${open ? ' icon-btn--active' : ''}`}
        onClick={openMenu}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} non lues` : 'Notifications'}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Notifications"
      >
        <IconBell />
        {unreadCount > 0 && <span className="icon-btn-badge">{Math.min(unreadCount, 99)}</span>}
      </button>

      {open && (
        <section className="notification-panel" role="dialog" aria-label="Centre de notifications">
          <header className="notification-panel-header">
            <div>
              <h2>Notifications</h2>
              <p>Activité de l’espace, hors messagerie</p>
            </div>
            <span className="notification-read-status">Tout est lu</span>
          </header>

          <div className="notification-list" aria-live="polite">
            {loading && <p className="notification-empty">Chargement…</p>}
            {!loading && loadError && (
              <button type="button" className="notification-retry" onClick={load}>
                Impossible de charger. Réessayer
              </button>
            )}
            {!loading && !loadError && items.length === 0 && (
              <div className="notification-empty">
                <IconBell />
                <strong>Aucun événement</strong>
                <span>Les nouvelles activités apparaîtront ici.</span>
              </div>
            )}
            {!loading &&
              !loadError &&
              items.map((item) => {
                const EventIcon = getEventIcon(item);
                const text = eventText(item);
                const clickable = Boolean(resolveLink(item, isAdmin));
                return (
                  <article
                    key={item.id}
                    className={`notification-item${item.is_unread ? ' notification-item--unread' : ''}${clickable ? ' notification-item--clickable' : ''}`}
                    onClick={clickable ? () => handleItemClick(item) : undefined}
                    role={clickable ? 'button' : undefined}
                    tabIndex={clickable ? 0 : undefined}
                    onKeyDown={
                      clickable
                        ? (event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              handleItemClick(item);
                            }
                          }
                        : undefined
                    }
                  >
                    <span className="notification-item-icon">
                      <EventIcon />
                    </span>
                    <div className="notification-item-copy">
                      <strong>{text.title}</strong>
                      {text.subject && <span>{text.subject}</span>}
                      <time dateTime={item.timestamp}>{formatRelativeTime(item.timestamp)}</time>
                    </div>
                    {item.is_unread && <span className="notification-unread-dot" aria-label="Non lue" />}
                  </article>
                );
              })}
          </div>
        </section>
      )}
    </div>
  );
}

export default NotificationMenu;
