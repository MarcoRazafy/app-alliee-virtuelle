import { useCallback, useEffect, useRef, useState } from 'react';
import * as taskService from '../services/taskService';
import { formatDateTime } from '../utils/formatters';
import { notifyError } from '../utils/toast';
import useAuthStore from '../store/authStore';
import { IconLink, IconPlus, IconTrash } from './icons';

// « https://www.site.com/page/ » → « site.com/page » : plus lisible dans la liste.
function shortUrl(url) {
  return url.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
}

function TaskLinks({ taskId, canAdd }) {
  const currentUser = useAuthStore((state) => state.user);
  const [links, setLinks] = useState([]);
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);

  const loadLinks = useCallback(async () => {
    try {
      setLinks(await taskService.getLinks(taskId));
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de charger les liens');
    }
  }, [taskId]);

  useEffect(() => {
    loadLinks();
  }, [loadLinks]);

  useEffect(() => {
    if (adding) inputRef.current?.focus();
  }, [adding]);

  function closeForm() {
    setAdding(false);
    setValue('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!value.trim() || saving) return;
    setSaving(true);
    try {
      await taskService.addLink(taskId, value.trim());
      closeForm();
      await loadLinks();
    } catch (err) {
      notifyError(err.response?.data?.error || "Impossible d'ajouter le lien");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(link) {
    if (!window.confirm(`Supprimer le lien « ${shortUrl(link.url)} » ?`)) return;
    try {
      await taskService.deleteLink(taskId, link.id);
      await loadLinks();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de supprimer le lien');
    }
  }

  const canDelete = (link) => canAdd && (currentUser?.role === 'ADMIN' || link.added_by === currentUser?.id);

  if (!canAdd && links.length === 0) return null;

  return (
    <div className="tk-links">
      {links.map((link) => (
        <div key={link.id} className="attachment-row">
          <span className="attachment-icon">
            <IconLink />
          </span>
          <div className="attachment-info">
            <a className="attachment-name tk-link-url" href={link.url} target="_blank" rel="noopener noreferrer" title={link.url}>
              {shortUrl(link.url)}
            </a>
            <div className="attachment-meta">
              {link.added_by_name ? `${link.added_by_name} · ` : ''}
              {formatDateTime(link.created_at)}
            </div>
          </div>
          {canDelete(link) && (
            <div className="attachment-actions">
              <button className="icon-link-btn" onClick={() => handleDelete(link)} aria-label="Supprimer le lien" title="Supprimer le lien">
                <IconTrash />
              </button>
            </div>
          )}
        </div>
      ))}

      {canAdd && !adding && (
        <button type="button" className="tk-link-add" onClick={() => setAdding(true)}>
          <IconPlus />
          Ajouter un lien
        </button>
      )}

      {canAdd && adding && (
        <form className="tk-link-form" onSubmit={handleSubmit} noValidate>
          <input
            ref={inputRef}
            className="tk-link-input"
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="Collez le lien (https://…)"
            aria-label="Adresse du lien"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') closeForm();
            }}
            maxLength={2000}
          />
          <button type="submit" className="btn-primary btn-sm" disabled={!value.trim() || saving}>
            {saving ? 'Ajout…' : 'Ajouter'}
          </button>
          <button type="button" className="btn-outline btn-sm" onClick={closeForm}>
            Annuler
          </button>
        </form>
      )}
    </div>
  );
}

export default TaskLinks;
