import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as externalUserService from '../../services/externalUserService';
import { matchesTerms } from '../../utils/textSearch';
import { initialsOf } from '../../utils/assigneePicker';
import { notifyError, notifySuccess } from '../../utils/toast';
import { IconPencil, IconPlus, IconSearch, IconX } from '../icons';
import { PageSkeleton } from '../Skeleton';
import '../../styles/assignee-picker.css';
import '../../styles/external-users.css';

const FILTERS = [
  { value: 'active', label: 'Actifs' },
  { value: 'archived', label: 'Archivés' },
  { value: 'all', label: 'Tous' },
];

const EMPTY = { full_name: '', company: '', email: '', phone: '', note: '' };

function errorMessage(err, fallback) {
  const message = err.response?.data?.error;
  return typeof message === 'string' ? message : fallback;
}

/** Fenêtre de création / modification d'un externe. */
function ExternalUserDialog({ external, onClose, onSaved }) {
  const isEdit = Boolean(external);
  const [form, setForm] = useState(() =>
    isEdit
      ? {
          full_name: external.full_name || '',
          company: external.company || '',
          email: external.email || '',
          phone: external.phone || '',
          note: external.note || '',
        }
      : EMPTY
  );
  const [busy, setBusy] = useState(false);
  const nameRef = useRef(null);

  useEffect(() => {
    nameRef.current?.focus();
    function onKeyDown(event) {
      if (event.key === 'Escape' && !busy) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  async function save(event) {
    event.preventDefault();
    if (!form.full_name.trim() || busy) return;
    setBusy(true);
    try {
      const saved = isEdit
        ? await externalUserService.updateExternalUser(external.id, form)
        : await externalUserService.createExternalUser(form);
      notifySuccess(isEdit ? 'Externe modifié' : `${saved.full_name} ajouté aux externes`);
      onSaved();
    } catch (err) {
      notifyError(errorMessage(err, 'Impossible d’enregistrer l’externe'));
      setBusy(false);
    }
  }

  async function toggleArchive() {
    setBusy(true);
    try {
      await externalUserService.updateExternalUser(external.id, { is_active: !external.is_active });
      notifySuccess(external.is_active ? `${external.full_name} archivé` : `${external.full_name} réactivé`);
      onSaved();
    } catch (err) {
      notifyError(errorMessage(err, 'Impossible de changer le statut'));
      setBusy(false);
    }
  }

  return createPortal(
    <div className="modal-backdrop" role="presentation" onMouseDown={busy ? undefined : onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="external-dialog-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-card-head">
          <div>
            <p className="modal-card-eyebrow">{isEdit ? 'Modifier l’externe' : 'Nouvel externe'}</p>
            <h2 id="external-dialog-title">{isEdit ? external.full_name : 'Une personne sans compte'}</h2>
          </div>
          <button type="button" className="modal-card-close" onClick={onClose} aria-label="Fermer" disabled={busy}>
            <IconX />
          </button>
        </div>
        <p className="modal-card-hint">
          Un externe ne se connecte pas à l’appli. Les employés voient seulement son nom et sa société sur les tâches.
        </p>
        <form className="modal-card-form" onSubmit={save}>
          <label className="modal-field">
            <span className="modal-label">
              Nom complet <span className="ap-req">*</span>
            </span>
            <input ref={nameRef} className="modal-input" value={form.full_name} onChange={set('full_name')} maxLength={120} required />
          </label>
          <label className="modal-field">
            <span className="modal-label">Société / client</span>
            <input className="modal-input" value={form.company} onChange={set('company')} maxLength={120} placeholder="ex. Studio Pixel" />
          </label>
          <div className="modal-card-row">
            <label className="modal-field">
              <span className="modal-label">E-mail</span>
              <input className="modal-input" type="email" value={form.email} onChange={set('email')} maxLength={160} />
            </label>
            <label className="modal-field">
              <span className="modal-label">Téléphone</span>
              <input className="modal-input" type="tel" value={form.phone} onChange={set('phone')} maxLength={40} />
            </label>
          </div>
          <label className="modal-field">
            <span className="modal-label">Note (visible par l’admin seulement)</span>
            <textarea
              className="modal-input modal-textarea"
              value={form.note}
              onChange={set('note')}
              maxLength={1000}
              placeholder="ex. Disponible le matin, facture au mois…"
            />
          </label>
          <div className="modal-card-foot ext-dialog-foot">
            {isEdit && (
              <button
                type="button"
                className={`ext-archive-link${external.is_active ? '' : ' ext-archive-link--restore'}`}
                onClick={toggleArchive}
                disabled={busy}
              >
                {external.is_active ? 'Archiver' : 'Réactiver'}
              </button>
            )}
            <button type="button" className="btn-outline" onClick={onClose} disabled={busy}>
              Annuler
            </button>
            <button type="submit" className="btn-primary" disabled={busy || !form.full_name.trim()}>
              {busy ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

/** Onglet « Externes » de la page Équipe : les personnes sans compte gérées par l'admin. */
export default function ExternalUsersTab({ onCountChange }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('active');
  const [dialog, setDialog] = useState(null);

  const load = useCallback(async () => {
    try {
      const list = await externalUserService.listExternalUsers({ includeArchived: true });
      setItems(list);
      onCountChange?.(list.filter((item) => item.is_active).length);
    } catch (err) {
      notifyError(errorMessage(err, 'Impossible de charger les externes'));
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(
    () =>
      items
        .filter((item) => (filter === 'all' ? true : filter === 'active' ? item.is_active : !item.is_active))
        .filter((item) => matchesTerms([item.full_name, item.company, item.email, item.phone], search)),
    [items, filter, search]
  );

  if (loading && items.length === 0) return <PageSkeleton variant="table" />;

  return (
    <div>
      <div className="admin-filter-bar ausers-filters ext-filters">
        <div className="filter-search ausers-search">
          <IconSearch />
          <input
            placeholder="Rechercher un externe…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Rechercher un externe"
          />
        </div>
        <div className="filter-group">
          {FILTERS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`filter-chip${filter === option.value ? ' filter-chip--active' : ''}`}
              onClick={() => setFilter(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <button type="button" className="btn-primary ext-new-btn" onClick={() => setDialog({ external: null })}>
          <IconPlus />
          Nouvel externe
        </button>
      </div>

      {items.length === 0 ? (
        <div className="empty-state ext-empty">
          <strong>Aucun externe pour l’instant.</strong>
          <span>
            Un externe est une personne sans compte (prestataire, freelance…) que vous pouvez ajouter aux tâches, en plus de
            l’équipe.
          </span>
        </div>
      ) : visible.length === 0 ? (
        <div className="empty-state">Aucun externe ne correspond.</div>
      ) : (
        <ul className="ext-list">
          {visible.map((item) => (
            <li key={item.id} className={`ext-row${item.is_active ? '' : ' ext-row--archived'}`}>
              <button type="button" className="ext-row-main" onClick={() => setDialog({ external: item })}>
                <span className="ap-avatar ext-avatar ext-row-avatar" aria-hidden="true">
                  {initialsOf(item.full_name) || '?'}
                </span>
                <span className="ext-row-who">
                  <strong>{item.full_name}</strong>
                  <small>{item.company || 'Sans société'}</small>
                </span>
              </button>
              <span className="ext-row-contact">
                {item.email && <span>{item.email}</span>}
                {item.phone && <span>{item.phone}</span>}
                {!item.email && !item.phone && <span className="ext-muted">Pas de contact</span>}
              </span>
              <span className="ext-row-tasks">
                {item.open_tasks > 0 ? `${item.open_tasks} tâche${item.open_tasks > 1 ? 's' : ''} en cours` : 'Aucune tâche en cours'}
              </span>
              <span className={`ext-status${item.is_active ? ' ext-status--on' : ''}`}>{item.is_active ? 'Actif' : 'Archivé'}</span>
              <button
                type="button"
                className="ext-edit-btn"
                onClick={() => setDialog({ external: item })}
                aria-label={`Modifier ${item.full_name}`}
                title="Modifier"
              >
                <IconPencil />
              </button>
            </li>
          ))}
        </ul>
      )}

      {dialog && (
        <ExternalUserDialog
          external={dialog.external}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            load();
          }}
        />
      )}
    </div>
  );
}
