import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as aiService from '../../services/aiService';
import { formatDateTime } from '../../utils/formatters';
import { notifyError, notifySuccess } from '../../utils/toast';
import { groupSessions, newSessionId, shortTitle } from '../../utils/assistantSessions';
import { IconDownload, IconImage, IconPaperclip, IconPencil, IconTrash } from '../icons';
import Markdown from '../Markdown';
import AiActionCard from '../AiActionCard';
import MediaPreview from '../MediaPreview';
import { AssistantComposer, AssistantHistory, AssistantShell, AssistantTyping, AssistantWelcome } from './AssistantShell';

const HIDDEN = { 'aria-hidden': 'true' };
const isImageType = (type) => typeof type === 'string' && type.startsWith('image/');

/**
 * Page de conversation avec l'assistant IA (modèle « B · Conversation centrée »),
 * partagée par l'admin et l'employé : seuls les textes et les options changent.
 */
function AssistantPage({
  backTo, categories, chips, welcomeTitle, welcomeSubtitle, placeholder, hint, typingLabel,
  allowAttachments = false, maxLength,
}) {
  const [history, setHistory] = useState([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [quotaKey, setQuotaKey] = useState(0);
  const [pending, setPending] = useState(null);
  const [activeSessionId, setActiveSessionId] = useState(() => newSessionId());
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');
  const [pendingFile, setPendingFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [attachmentUrls, setAttachmentUrls] = useState({});

  const bodyRef = useRef(null);
  const questionRef = useRef(null);
  const attachmentFetchedRef = useRef(new Set());

  function loadHistory() {
    return aiService
      .getAiHistory()
      .then(setHistory)
      .catch((err) => notifyError(err.response?.data?.error || "Impossible de charger l'historique"));
  }

  useEffect(() => {
    loadHistory();
  }, []);

  const sessions = useMemo(() => groupSessions(history), [history]);
  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const activeMessages = activeSession ? activeSession.messages : [];
  const isEmpty = activeMessages.length === 0 && !loading;
  const title = activeSession ? shortTitle(activeSession.title) : pending ? shortTitle(pending) : 'Nouvelle conversation';

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    // Conversation vide : on garde l'accueil en haut ; sinon on suit le dernier message.
    el.scrollTop = activeMessages.length === 0 && !loading ? 0 : el.scrollHeight;
  }, [activeMessages.length, loading, activeSessionId]);

  useEffect(() => {
    activeMessages
      .filter((m) => m.has_attachment && isImageType(m.attachment_type) && !attachmentFetchedRef.current.has(m.id))
      .forEach(async (m) => {
        attachmentFetchedRef.current.add(m.id);
        try {
          const url = URL.createObjectURL(await aiService.getConversationAttachmentBlob(m.id));
          setAttachmentUrls((current) => ({ ...current, [m.id]: url }));
        } catch {
          attachmentFetchedRef.current.delete(m.id);
        }
      });
  }, [activeMessages]);

  async function ask(text) {
    const q = text.trim();
    if ((!q && !pendingFile) || loading) return;
    const fileToSend = pendingFile;
    setLoading(true);
    setPending(q || (fileToSend ? `📎 ${fileToSend.name}` : ''));
    setQuestion('');
    setPendingFile(null);
    try {
      await aiService.askAssistant(q || 'Analyse ce fichier.', activeSessionId, fileToSend);
      await loadHistory();
    } catch (err) {
      notifyError(
        err.response?.data?.error ||
          (err.code === 'ECONNABORTED'
            ? "L'assistant met trop de temps à répondre. Réessayez ou posez une question plus courte."
            : "Impossible d'interroger l'assistant")
      );
      setQuestion(q);
      setPendingFile(fileToSend);
    } finally {
      setLoading(false);
      setPending(null);
      setQuotaKey((k) => k + 1);
    }
  }

  function handleNewConversation() {
    setActiveSessionId(newSessionId());
    setQuestion('');
    setPending(null);
    setPendingFile(null);
    setEditingId(null);
    setHistoryOpen(false);
    // Sur ordinateur, on peut écrire tout de suite ; sur téléphone, on évite d'ouvrir le clavier.
    if (window.matchMedia?.('(hover: hover)').matches) requestAnimationFrame(() => questionRef.current?.focus());
  }

  function handleSelectSession(id) {
    setActiveSessionId(id);
    setQuestion('');
    setEditingId(null);
    setHistoryOpen(false);
  }

  const closeHistory = useCallback(() => setHistoryOpen(false), []);

  function startEdit(entry) {
    setEditingId(entry.id);
    setEditText(entry.question);
  }

  async function saveEdit(id) {
    const q = editText.trim();
    if (!q) return;
    setEditingId(null);
    setLoading(true);
    setPending(q);
    try {
      await aiService.editConversation(id, q);
      await loadHistory();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de modifier le message');
    } finally {
      setLoading(false);
      setPending(null);
      setQuotaKey((k) => k + 1);
    }
  }

  async function handleDeleteExchange(id) {
    if (!window.confirm('Supprimer cet échange ?')) return;
    try {
      await aiService.deleteConversation(id);
      await loadHistory();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de supprimer');
    }
  }

  async function handleRenameSession(id, value) {
    try {
      await aiService.renameSession(id, value);
      await loadHistory();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de renommer');
    }
  }

  async function handleDeleteSession(id) {
    if (!window.confirm('Supprimer toute cette discussion ?')) return;
    try {
      await aiService.deleteSession(id);
      if (id === activeSessionId) setActiveSessionId(newSessionId());
      await loadHistory();
      notifySuccess('Discussion supprimée');
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de supprimer la discussion');
    }
  }

  async function downloadAttachment(entry) {
    try {
      const blob = await aiService.getConversationAttachmentBlob(entry.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = entry.attachment_name || 'attachment';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      notifyError('Impossible de télécharger la pièce jointe');
    }
  }

  function renderAttachment(entry) {
    if (!entry.has_attachment) return null;
    if (isImageType(entry.attachment_type)) {
      return attachmentUrls[entry.id] ? (
        <button
          type="button"
          className="ai-attach-image"
          onClick={() => setImagePreview({ url: attachmentUrls[entry.id], name: entry.attachment_name, entry })}
          aria-label={`Afficher l'image ${entry.attachment_name || ''}`}
        >
          <img src={attachmentUrls[entry.id]} alt={entry.attachment_name || ''} />
        </button>
      ) : (
        <div className="ai-attach-loading"><IconImage {...HIDDEN} /> Chargement…</div>
      );
    }
    return (
      <button type="button" className="ai-attach-file" onClick={() => downloadAttachment(entry)}>
        <IconPaperclip {...HIDDEN} />
        <span className="ai-attach-name">{entry.attachment_name}</span>
        <IconDownload {...HIDDEN} />
      </button>
    );
  }

  function renderExchange(entry) {
    const isEditing = editingId === entry.id;
    return (
      <div key={entry.id} className="asb-exchange">
        <div className="ai-msg ai-msg--user">
          <div className="ai-user-wrap">
            {isEditing ? (
              <div className="ai-edit">
                <textarea value={editText} onChange={(ev) => setEditText(ev.target.value)} rows={2} autoFocus aria-label="Modifier la question" />
                <div className="ai-edit-actions">
                  <button type="button" className="ai-edit-cancel" onClick={() => setEditingId(null)}>Annuler</button>
                  <button type="button" className="ai-edit-save" onClick={() => saveEdit(entry.id)} disabled={!editText.trim()}>
                    Relancer
                  </button>
                </div>
              </div>
            ) : (
              <div className="ai-bubble ai-bubble--user">
                {renderAttachment(entry)}
                {entry.question && <span>{entry.question}</span>}
              </div>
            )}
            {!isEditing && (
              <div className="ai-msg-actions">
                <button type="button" onClick={() => startEdit(entry)} title="Modifier" aria-label="Modifier la question" disabled={loading}><IconPencil {...HIDDEN} /></button>
                <button type="button" onClick={() => handleDeleteExchange(entry.id)} title="Supprimer" aria-label="Supprimer l'échange" disabled={loading}><IconTrash {...HIDDEN} /></button>
              </div>
            )}
          </div>
        </div>
        <div className="ai-msg ai-msg--bot">
          <span className="ai-msg-avatar">
            <img src="/agentIAImage-removebg-preview.png" alt="" className="ai-msg-avatar-img" />
          </span>
          <div className="ai-bubble ai-bubble--bot">
            <Markdown text={entry.answer} />
            <AiActionCard
              action={entry.action}
              onChange={(action) =>
                setHistory((current) => current.map((item) => (item.id === entry.id ? { ...item, action } : item)))
              }
            />
            <time className="ai-bubble-time" dateTime={entry.created_at}>{formatDateTime(entry.created_at)}</time>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <AssistantShell
        title={title}
        backTo={backTo}
        onNew={handleNewConversation}
        historyOpen={historyOpen}
        onOpenHistory={() => setHistoryOpen(true)}
        onCloseHistory={closeHistory}
        bodyRef={bodyRef}
        history={
          <AssistantHistory
            sessions={sessions}
            activeId={activeSessionId}
            onSelect={handleSelectSession}
            onNew={handleNewConversation}
            onRename={handleRenameSession}
            onDelete={handleDeleteSession}
            onClose={closeHistory}
            quotaKey={quotaKey}
          />
        }
        dock={
          <AssistantComposer
            inputRef={questionRef}
            value={question}
            onChange={setQuestion}
            onSubmit={() => ask(question)}
            loading={loading}
            placeholder={placeholder}
            chips={chips}
            file={pendingFile}
            onFileChange={allowAttachments ? setPendingFile : null}
            maxLength={maxLength}
            quotaKey={quotaKey}
            hint={hint}
          />
        }
      >
        {isEmpty && (
          <AssistantWelcome
            title={welcomeTitle}
            subtitle={welcomeSubtitle}
            categories={categories}
            onPick={ask}
            disabled={loading}
          />
        )}

        {activeMessages.map(renderExchange)}

        {loading && (
          <>
            {pending && (
              <div className="ai-msg ai-msg--user">
                <div className="ai-bubble ai-bubble--user">{pending}</div>
              </div>
            )}
            <AssistantTyping label={typingLabel} />
          </>
        )}
      </AssistantShell>

      {imagePreview && (
        <MediaPreview
          url={imagePreview.url}
          type="image"
          name={imagePreview.name}
          onClose={() => setImagePreview(null)}
          onDownload={() => downloadAttachment(imagePreview.entry)}
        />
      )}
    </>
  );
}

export default AssistantPage;
