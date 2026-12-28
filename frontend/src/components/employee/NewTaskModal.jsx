import { useEffect, useMemo, useRef, useState } from 'react';
import * as taskService from '../../services/taskService';
import * as hierarchyService from '../../services/hierarchyService';
import { formatBytes } from '../../utils/formatters';
import {
  IconX,
  IconAlert,
  IconCalendarWeek,
  IconFolder,
  IconUser,
  IconPaperclip,
  IconArrowRight,
  IconCheck,
} from '../icons';
import RichTextEditor from '../RichTextEditor';
import ProjectPicker from '../ProjectPicker';
import { flattenLists } from '../../utils/projectSearch';
import { htmlToText } from '../../utils/sanitizeHtml';
import { notifySuccess, notifyError } from '../../utils/toast';
import '../../styles/task-detail.css';
import '../../styles/admin-create-task.css';
import '../../styles/new-task-modal.css';

const PRIORITIES = [
  { value: 'URGENT', label: 'Urgent' },
  { value: 'HAUTE', label: 'Haute' },
  { value: 'NORMALE', label: 'Normale' },
  { value: 'FAIBLE', label: 'Faible' },
];

const EMPTY_NEW_TASK = {
  title: '',
  description: '',
  priority: 'NORMALE',
  deadline: '',
  start_date: '',
  list_id: '',
  client_name: '',
  client_email: '',
};

const MAX_ATTACH_SIZE = 5 * 1024 * 1024;

function NewTaskModal({ open, onClose, onCreated }) {
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);
  const [newTask, setNewTask] = useState(EMPTY_NEW_TASK);
  const [pendingFiles, setPendingFiles] = useState([]);
  const [projectLists, setProjectLists] = useState([]);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    if (!open) return;
    hierarchyService
      .getSpacesTree()
      .then((tree) => setProjectLists(flattenLists(tree)))
      .catch(() => setProjectLists([]));
  }, [open]);

  const minDeadline = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  }, []);

  function handleFilesSelected(e) {
    const chosen = Array.from(e.target.files || []);
    e.target.value = '';
    addPendingFiles(chosen);
  }

  function addPendingFiles(chosen) {
    if (chosen.length === 0) return;
    const tooBig = chosen.filter((f) => f.size > MAX_ATTACH_SIZE);
    if (tooBig.length) {
      notifyError(`Fichier(s) trop volumineux (max 5 Mo) : ${tooBig.map((f) => f.name).join(', ')}`);
    }
    const ok = chosen.filter((f) => f.size <= MAX_ATTACH_SIZE);
    if (ok.length) setPendingFiles((cur) => [...cur, ...ok]);
  }
  function removePendingFile(index) {
    setPendingFiles((cur) => cur.filter((_, i) => i !== index));
  }

  async function handleCreateTask(e) {
    e.preventDefault();
    if (!newTask.title.trim() || !newTask.deadline || !newTask.list_id) return;
    if (creatingRef.current) return;
    creatingRef.current = true;
    setCreating(true);
    try {
      const created = await taskService.createTask({
        title: newTask.title.trim(),
        description: htmlToText(newTask.description) ? newTask.description : '',
        priority: newTask.priority,
        deadline: newTask.deadline,
        start_date: newTask.start_date || null,
        list_id: newTask.list_id || null,
        client_name: newTask.client_name.trim() || null,
        client_email: newTask.client_email.trim() || null,
      });

      let attachFailed = 0;
      if (created?.id && pendingFiles.length > 0) {
        const results = await Promise.allSettled(
          pendingFiles.map((file) => taskService.uploadAttachment(created.id, file))
        );
        attachFailed = results.filter((r) => r.status === 'rejected').length;
      }

      notifySuccess('Tâche créée : elle est « À faire », vous pouvez la démarrer');
      if (attachFailed > 0) notifyError(`${attachFailed} pièce(s) jointe(s) n'ont pas pu être envoyées.`);
      setNewTask(EMPTY_NEW_TASK);
      setPendingFiles([]);
      onClose();
      await onCreated?.(created);
    } catch (err) {
      const data = err.response?.data;
      notifyError(data?.errors?.join(', ') || data?.error || 'Impossible de créer la tâche');
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  }

  if (!open) return null;

  const canSubmit = Boolean(newTask.title.trim() && newTask.deadline && newTask.list_id);

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <form
        className="ntm"
        role="dialog"
        aria-modal="true"
        aria-label="Créer une tâche"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={handleCreateTask}
      >
        <div className="ntm-main">
          <p className="ntm-crumb">
            <span>Nouvelle tâche</span>
            <IconArrowRight />
            <span>À faire</span>
          </p>
          <input
            className="ntm-title"
            value={newTask.title}
            onChange={(e) => setNewTask((c) => ({ ...c, title: e.target.value }))}
            placeholder="Nom de la tâche…"
            aria-label="Nom de la tâche"
            maxLength={255}
            required
            autoFocus
          />
          <p className="ntm-hint">Elle sera tout de suite « À faire » : vous pourrez la démarrer aussitôt.</p>

          <div className="ntm-editor">
            <RichTextEditor
              value={newTask.description}
              onChange={(html) => setNewTask((c) => ({ ...c, description: html }))}
              placeholder="Détails (facultatif, mise en forme disponible)"
              onPasteFiles={addPendingFiles}
            />
          </div>

          <label
            className={`ntm-drop${dragOver ? ' ntm-drop--over' : ''}`}
            onDragOver={(e) => {
              if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              addPendingFiles(Array.from(e.dataTransfer?.files || []));
            }}
          >
            <IconPaperclip />
            <span>
              Glissez des pièces jointes ou <b>parcourez</b>
              <small>PDF, images, Word, Excel · 5 Mo max par fichier</small>
            </span>
            <input
              type="file"
              multiple
              accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp"
              onChange={handleFilesSelected}
              className="attach-hidden-input"
            />
          </label>
          {pendingFiles.length > 0 && (
            <div className="create-attach-list ntm-files">
              {pendingFiles.map((file, index) => (
                <div key={`${file.name}-${index}`} className="create-attach-item">
                  <IconPaperclip />
                  <span className="create-attach-name">{file.name}</span>
                  <span className="create-attach-size">{formatBytes(file.size)}</span>
                  <button
                    type="button"
                    className="create-attach-remove"
                    onClick={() => removePendingFile(index)}
                    aria-label={`Retirer ${file.name}`}
                  >
                    <IconX />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <aside className="ntm-side" aria-label="Propriétés de la tâche">
          <div className="ntm-side-head">
            <p>Propriétés</p>
            <button type="button" className="modal-card-close" onClick={onClose} aria-label="Fermer">
              <IconX />
            </button>
          </div>

          <div className="ntm-props">
            <div className="ntm-prop">
              <p className="ntm-prop-label">
                <IconFolder /> Projet <span className="form-required">*</span>
              </p>
              <ProjectPicker
                projects={projectLists}
                value={newTask.list_id}
                onChange={(listId) => setNewTask((c) => ({ ...c, list_id: listId }))}
                required
              />
            </div>

            <div className="ntm-prop">
              <p className="ntm-prop-label">
                <IconAlert /> Priorité
              </p>
              <div className="ntm-prio" role="group" aria-label="Priorité">
                {PRIORITIES.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    aria-pressed={newTask.priority === p.value}
                    className={`priority-option priority-option--${p.value.toLowerCase()}${
                      newTask.priority === p.value ? ' priority-option--active' : ''
                    }`}
                    onClick={() => setNewTask((c) => ({ ...c, priority: p.value }))}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="ntm-prop">
              <p className="ntm-prop-label">
                <IconCalendarWeek /> Dates
              </p>
              <div className="ntm-stack">
                <label className="ntm-field">
                  <span>Début</span>
                  <input
                    type="date"
                    className="tk-date-input"
                    value={newTask.start_date}
                    max={newTask.deadline || undefined}
                    onChange={(e) => setNewTask((c) => ({ ...c, start_date: e.target.value }))}
                  />
                </label>
                <label className="ntm-field">
                  <span>
                    Échéance <span className="form-required">*</span>
                  </span>
                  <input
                    type="date"
                    className="tk-date-input tk-date-due"
                    value={newTask.deadline}
                    min={newTask.start_date || minDeadline}
                    onChange={(e) => setNewTask((c) => ({ ...c, deadline: e.target.value }))}
                    required
                  />
                </label>
              </div>
            </div>

            <div className="ntm-prop">
              <p className="ntm-prop-label">
                <IconUser /> Client <small>optionnel</small>
              </p>
              <div className="ntm-stack">
                <input
                  className="tk-date-input"
                  value={newTask.client_name}
                  onChange={(e) => setNewTask((c) => ({ ...c, client_name: e.target.value }))}
                  placeholder="Nom"
                  aria-label="Nom du client"
                />
                <input
                  className="tk-date-input"
                  type="email"
                  value={newTask.client_email}
                  onChange={(e) => setNewTask((c) => ({ ...c, client_email: e.target.value }))}
                  placeholder="Email"
                  aria-label="Email du client"
                />
              </div>
            </div>
          </div>

          <div className="ntm-actions">
            <button type="submit" className="btn-primary" disabled={creating || !canSubmit}>
              <IconCheck /> {creating ? 'Création…' : 'Créer la tâche'}
            </button>
            <button type="button" className="btn-outline" onClick={onClose}>
              Annuler
            </button>
          </div>
        </aside>
      </form>
    </div>
  );
}

export default NewTaskModal;
