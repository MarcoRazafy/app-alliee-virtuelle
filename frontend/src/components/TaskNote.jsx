import { useEffect, useRef, useState } from 'react';
import * as taskService from '../services/taskService';
import { formatDateTime } from '../utils/formatters';
import { notifyError } from '../utils/toast';
import { linkifyText } from './Linkify';

const MAX_LENGTH = 2000;

// Note de la tâche : un seul petit texte partagé (pas un fil de commentaires).
function TaskNote({ taskId, note, canEdit, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef(null);

  useEffect(() => {
    if (!editing) return;
    const el = textareaRef.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);

  function startEdit() {
    if (!canEdit) return;
    setDraft(note?.content || '');
    setEditing(true);
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      const { note: saved } = await taskService.updateTaskNote(taskId, draft);
      onSaved?.(saved);
      setEditing(false);
    } catch (err) {
      notifyError(err.response?.data?.error || "Impossible d'enregistrer la note");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="tk-card-section tk-note">
      <p className="side-card-title tk-note-title">Note</p>

      {editing ? (
        <div>
          <textarea
            ref={textareaRef}
            className="tk-note-input"
            value={draft}
            maxLength={MAX_LENGTH}
            rows={4}
            placeholder="Écrivez une note pour cette tâche…"
            aria-label="Note de la tâche"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setEditing(false);
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save();
            }}
          />
          <div className="tk-note-actions">
            <span className="tk-note-count">
              {draft.length} / {MAX_LENGTH}
            </span>
            <button type="button" className="btn-outline btn-sm" onClick={() => setEditing(false)}>
              Annuler
            </button>
            <button type="button" className="btn-primary btn-sm" onClick={save} disabled={saving}>
              {saving ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </div>
      ) : note ? (
        <div className="tk-note-text">
          <p
            className={canEdit ? 'tk-editable' : undefined}
            onClick={(e) => {
              if (!e.target.closest('a')) startEdit();
            }}
            title={canEdit ? 'Cliquer pour modifier' : undefined}
          >
            {linkifyText(note.content)}
          </p>
          <div className="tk-note-meta">
            <span>
              {note.updated_by_name ? `${note.updated_by_name} · ` : ''}
              {formatDateTime(note.updated_at)}
            </span>
            {canEdit && (
              <button type="button" className="tk-prop-edit" onClick={startEdit}>
                Modifier
              </button>
            )}
          </div>
        </div>
      ) : canEdit ? (
        <button type="button" className="tk-desc-empty" onClick={startEdit}>
          + Ajouter une note
        </button>
      ) : (
        <p className="tk-empty">Aucune note.</p>
      )}
    </div>
  );
}

export default TaskNote;
