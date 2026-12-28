import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  IconChat, IconChevronLeft, IconClock, IconImage, IconPaperclip, IconPencil, IconPlus,
  IconSearch, IconSend, IconSparkle, IconTrash, IconX,
} from '../icons';
import AiQuotaBar from '../AiQuotaBar';
import { formatRelativeTime } from '../../utils/formatters';
import { filesFromPaste } from '../../utils/clipboardFiles';
import { notifyError } from '../../utils/toast';
import { filterSessions, groupByPeriod } from '../../utils/assistantSessions';
import '../../styles/assistant.css';

const HIDDEN = { 'aria-hidden': 'true' };
const ATTACH_TYPES = 'image/png,image/jpeg,application/pdf,.doc,.docx,.xls,.xlsx';

function MicIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Modèle « B · Conversation centrée » de l'assistant IA (admin et employé) :
 * barre du haut (Historique · titre · Nouveau), colonne de conversation centrée,
 * zone de saisie en bas et historique dans un panneau glissant.
 */
export function AssistantShell({ title, backTo, onNew, historyOpen, onOpenHistory, onCloseHistory, history, bodyRef, dock, children }) {
  const navigate = useNavigate();
  const drawerRef = useRef(null);

  useEffect(() => {
    document.body.classList.add('chat-fullscreen');
    return () => document.body.classList.remove('chat-fullscreen');
  }, []);

  useEffect(() => {
    if (!historyOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') onCloseHistory();
    };
    document.addEventListener('keydown', onKey);
    const opener = document.activeElement;
    // Sur ordinateur on peut chercher tout de suite ; sur téléphone on évite d'ouvrir le clavier.
    const canType = window.matchMedia?.('(hover: hover)').matches;
    drawerRef.current?.querySelector(canType ? 'input' : 'button')?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [historyOpen, onCloseHistory]);

  return (
    <div className="asb">
      <header className="asb-top">
        {backTo && (
          <button type="button" className="asb-btn asb-btn--icon asb-back" onClick={() => navigate(backTo)} aria-label="Retour" title="Retour">
            <IconChevronLeft {...HIDDEN} />
          </button>
        )}
        <button type="button" className="asb-btn" onClick={onOpenHistory} aria-label="Ouvrir l'historique des conversations" aria-expanded={historyOpen}>
          <IconClock {...HIDDEN} />
          <span className="asb-btn-text">Historique</span>
        </button>
        <h1 className="asb-title" title={title}>{title}</h1>
        <button type="button" className="asb-btn" onClick={onNew} aria-label="Nouvelle conversation">
          <IconPlus {...HIDDEN} />
          <span className="asb-btn-text">Nouveau</span>
        </button>
      </header>

      <div className="asb-body" ref={bodyRef}>
        <div className="asb-inner">{children}</div>
      </div>

      <div className="asb-dock">
        <div className="asb-dock-in">{dock}</div>
      </div>

      {createPortal(
        <>
          {historyOpen && <div className="asb-backdrop" onClick={onCloseHistory} aria-hidden="true" />}
          <aside
            ref={drawerRef}
            className={`asb-drawer${historyOpen ? ' asb-drawer--open' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label="Historique des conversations"
            aria-hidden={!historyOpen}
          >
            {history}
          </aside>
        </>,
        document.body
      )}
    </div>
  );
}

/** Historique groupé (Aujourd'hui, Cette semaine, Plus ancien) avec recherche, renommage et jauge. */
export function AssistantHistory({ sessions, activeId, onSelect, onNew, onRename, onDelete, onClose, quotaKey }) {
  const [search, setSearch] = useState('');
  const [renamingId, setRenamingId] = useState(null);
  const [renameText, setRenameText] = useState('');

  const groups = useMemo(() => groupByPeriod(filterSessions(sessions, search)), [sessions, search]);

  function startRename(session) {
    setRenamingId(session.id);
    setRenameText(session.title);
  }

  function saveRename(id) {
    const value = renameText.trim();
    setRenamingId(null);
    if (value) onRename(id, value);
  }

  return (
    <div className="asb-hist">
      <div className="asb-hist-head">
        <h2>Historique</h2>
        <button type="button" className="asb-tool" onClick={onClose} aria-label="Fermer l'historique">
          <IconX {...HIDDEN} />
        </button>
      </div>
      <button type="button" className="asb-hist-new" onClick={onNew}>
        <IconPlus {...HIDDEN} />
        Nouvelle conversation
      </button>
      <label className="asb-hist-search">
        <IconSearch {...HIDDEN} />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Rechercher une conversation"
          aria-label="Rechercher une conversation"
        />
      </label>

      <div className="asb-hist-list">
        {sessions.length === 0 && <p className="asb-hist-empty">Aucune conversation pour le moment.</p>}
        {sessions.length > 0 && groups.length === 0 && <p className="asb-hist-empty">Aucun résultat pour « {search} ».</p>}
        {groups.map((group) => (
          <section key={group.key} className="asb-hist-group" aria-label={group.label}>
            <h3>{group.label}</h3>
            {group.items.map((session) => (
              <div key={session.id} className={`asb-hist-item${session.id === activeId ? ' asb-hist-item--active' : ''}`}>
                {renamingId === session.id ? (
                  <input
                    className="asb-hist-rename"
                    value={renameText}
                    onChange={(event) => setRenameText(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') saveRename(session.id);
                      if (event.key === 'Escape') {
                        event.stopPropagation();
                        setRenamingId(null);
                      }
                    }}
                    onBlur={() => saveRename(session.id)}
                    aria-label="Nouveau titre de la conversation"
                    autoFocus
                  />
                ) : (
                  <button type="button" className="asb-hist-main" onClick={() => onSelect(session.id)} aria-current={session.id === activeId ? 'true' : undefined}>
                    <IconChat className="asb-hist-icon" {...HIDDEN} />
                    <span className="asb-hist-text">
                      <span className="asb-hist-row">
                        <b>{session.title}</b>
                        <time dateTime={session.lastAt}>{formatRelativeTime(session.lastAt)}</time>
                      </span>
                      {session.subtitle && <small>{session.subtitle}</small>}
                    </span>
                  </button>
                )}
                {renamingId !== session.id && (onRename || onDelete) && (
                  <span className="asb-hist-tools">
                    {onRename && (
                      <button type="button" className="asb-tool" onClick={() => startRename(session)} aria-label={`Renommer « ${session.title} »`} title="Renommer">
                        <IconPencil {...HIDDEN} />
                      </button>
                    )}
                    {onDelete && (
                      <button type="button" className="asb-tool" onClick={() => onDelete(session.id)} aria-label={`Supprimer « ${session.title} »`} title="Supprimer">
                        <IconTrash {...HIDDEN} />
                      </button>
                    )}
                  </span>
                )}
              </div>
            ))}
          </section>
        ))}
      </div>

      <AiQuotaBar refreshKey={quotaKey} />
    </div>
  );
}

/** Écran d'accueil : orbe, titre et trois familles de questions prêtes à poser. */
export function AssistantWelcome({ title, subtitle, categories, onPick, disabled }) {
  return (
    <div className="asb-hero">
      <span className="asb-orb" aria-hidden="true">
        <IconSparkle />
      </span>
      <h2>{title}</h2>
      <p>{subtitle}</p>
      <div className="asb-cats">
        {categories.map((category) => {
          const Icon = category.icon;
          return (
            <section key={category.label} className="asb-cat" aria-label={category.label}>
              <h3>
                <Icon {...HIDDEN} />
                {category.label}
              </h3>
              {category.prompts.map((prompt) => (
                <button key={prompt} type="button" onClick={() => onPick(prompt)} disabled={disabled}>
                  {prompt}
                </button>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** Bulle « l'assistant réfléchit ». */
export function AssistantTyping({ label }) {
  return (
    <div className="ai-msg ai-msg--bot" role="status">
      <span className="ai-msg-avatar ai-msg-avatar--live">
        <img src="/agentIAImage-removebg-preview.png" alt="" className="ai-msg-avatar-img" />
      </span>
      <div className="ai-bubble ai-bubble--bot ai-typing">
        <span className="ai-typing-label">{label}</span>
        <span className="ai-typing-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </div>
    </div>
  );
}

/**
 * Zone de saisie : raccourcis, texte, pièce jointe (si onFileChange), dictée, jauge et envoi.
 * Entrée envoie, Maj+Entrée va à la ligne.
 */
export function AssistantComposer({
  value, onChange, onSubmit, loading, placeholder, chips = [], file = null, onFileChange = null,
  quotaKey, hint, maxLength, inputRef,
}) {
  const ownRef = useRef(null);
  const textRef = inputRef || ownRef;
  const fileRef = useRef(null);
  const recognitionRef = useRef(null);
  const [recognizing, setRecognizing] = useState(false);

  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [value, textRef]);

  useEffect(() => () => recognitionRef.current?.stop(), []);

  useEffect(() => {
    if (!file && fileRef.current) fileRef.current.value = '';
  }, [file]);

  const canSend = !loading && (value.trim().length > 0 || Boolean(file));

  function submit(event) {
    event.preventDefault();
    if (canSend) onSubmit();
  }

  function pickChip(text) {
    onChange(text);
    requestAnimationFrame(() => {
      const el = textRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(text.length, text.length);
    });
  }

  function toggleDictation() {
    if (recognizing) {
      recognitionRef.current?.stop();
      setRecognizing(false);
      return;
    }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      notifyError("La dictée vocale n'est pas supportée par ce navigateur");
      return;
    }
    const rec = new Recognition();
    rec.lang = 'fr-FR';
    rec.interimResults = true;
    rec.continuous = false;
    const start = value ? `${value} ` : '';
    rec.onresult = (event) => {
      let text = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) text += event.results[i][0].transcript;
      onChange(start + text);
    };
    rec.onend = () => setRecognizing(false);
    rec.onerror = () => setRecognizing(false);
    recognitionRef.current = rec;
    setRecognizing(true);
    rec.start();
  }

  return (
    <>
      {chips.length > 0 && (
        <div className="asb-chips" role="group" aria-label="Raccourcis">
          {chips.map((chip) => {
            const Icon = chip.icon;
            return (
              <button key={chip.label} type="button" className="asb-chip" onClick={() => pickChip(chip.text)} disabled={loading}>
                {Icon && <Icon {...HIDDEN} />}
                {chip.label}
              </button>
            );
          })}
        </div>
      )}

      <form className="asb-composer" onSubmit={submit}>
        {file && (
          <div className="asb-file">
            {file.type?.startsWith('image/') ? <IconImage {...HIDDEN} /> : <IconPaperclip {...HIDDEN} />}
            <span className="asb-file-name">{file.name}</span>
            <button type="button" onClick={() => onFileChange(null)} aria-label="Retirer la pièce jointe">
              <IconX {...HIDDEN} />
            </button>
          </div>
        )}
        <textarea
          ref={textRef}
          rows={1}
          value={value}
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event);
          }}
          onPaste={(event) => {
            if (!onFileChange) return;
            const pasted = filesFromPaste(event);
            if (pasted.length === 0) return;
            event.preventDefault();
            onFileChange(pasted[0]);
          }}
          placeholder={recognizing ? 'Parlez…' : placeholder}
          aria-label="Votre message à l'assistant"
          disabled={loading}
        />
        <div className="asb-tools">
          {onFileChange && (
            <>
              <input ref={fileRef} type="file" hidden accept={ATTACH_TYPES} onChange={(event) => onFileChange(event.target.files?.[0] || null)} />
              <button type="button" className="asb-tool" onClick={() => fileRef.current?.click()} disabled={loading} aria-label="Joindre un fichier" title="Joindre un fichier">
                <IconPaperclip {...HIDDEN} />
              </button>
            </>
          )}
          <button
            type="button"
            className={`asb-tool${recognizing ? ' asb-tool--rec' : ''}`}
            onClick={toggleDictation}
            disabled={loading}
            aria-label={recognizing ? 'Arrêter la dictée' : 'Dicter'}
            aria-pressed={recognizing}
            title="Dicter"
          >
            <MicIcon />
          </button>
          <span className="asb-grow" />
          <AiQuotaBar variant="ring" refreshKey={quotaKey} />
          <button type="submit" className="asb-send" disabled={!canSend} aria-label="Envoyer">
            {loading ? <span className="asb-send-spinner" aria-hidden="true" /> : <IconSend {...HIDDEN} />}
          </button>
        </div>
      </form>
      {hint && <p className="asb-hint">{hint}</p>}
    </>
  );
}
