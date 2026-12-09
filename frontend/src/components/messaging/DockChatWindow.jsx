import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as messageService from '../../services/messageService';
import { notifyError } from '../../utils/toast';
import { sanitizeHtml, linkifyHtml, htmlToText } from '../../utils/sanitizeHtml';
import { saveBlob } from '../../utils/saveBlob';
import { matchesTerms } from '../../utils/textSearch';
import { IconBarChart, IconChevronDown, IconExternalLink, IconPaperclip, IconSearch, IconX } from '../icons';
import MessageComposer from './MessageComposer';
import DockAvatar from './DockAvatar';
import {
  formatDateSeparator,
  formatFileSize,
  formatMessageTime,
  isAudioType,
  isImageType,
  requestErrorMessage,
  sameCalendarDay,
} from './messagingHelpers';

function DockAttachment({ message }) {
  const [url, setUrl] = useState(null);
  const media = isImageType(message.attachment_type) || isAudioType(message.attachment_type);

  useEffect(() => {
    if (!media) return undefined;
    let objectUrl = null;
    let alive = true;
    messageService
      .getAttachmentBlob(message.id)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (alive) setUrl(objectUrl);
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [message.id, media]);

  async function download() {
    try {
      saveBlob(await messageService.getAttachmentBlob(message.id), message.attachment_name || 'piece-jointe');
    } catch (error) {
      notifyError(requestErrorMessage(error, 'Téléchargement impossible'));
    }
  }

  if (isImageType(message.attachment_type)) {
    return url ? (
      <a href={url} target="_blank" rel="noopener noreferrer" className="mdock-attach-img">
        <img src={url} alt={message.attachment_name || 'Image'} />
      </a>
    ) : (
      <span className="mdock-attach-placeholder">Image…</span>
    );
  }
  if (isAudioType(message.attachment_type)) {
    return url ? <audio className="mdock-attach-audio" controls src={url} /> : <span className="mdock-attach-placeholder">Vocal…</span>;
  }
  return (
    <button type="button" className="mdock-attach-file" onClick={download}>
      <IconPaperclip />
      <span className="mdock-attach-name">{message.attachment_name || 'Pièce jointe'}</span>
      <span className="mdock-attach-size">{formatFileSize(message.attachment_size)}</span>
    </button>
  );
}

function MessageList({ messages, meId, isGroup }) {
  return messages.map((message, index) => {
    const previous = messages[index - 1];
    const newDay = !previous || !sameCalendarDay(previous.created_at, message.created_at);
    const mine = message.author_id === meId;
    const showAuthor = isGroup && !mine && (newDay || previous.author_id !== message.author_id);
    return (
      <Fragment key={message.id}>
        {newDay && <div className="mdock-day">{formatDateSeparator(message.created_at)}</div>}
        <div className={`mdock-msg${mine ? ' mdock-msg--mine' : ''}`}>
          {showAuthor && <span className="mdock-msg-author">{message.author_name}</span>}
          <div className="mdock-bubble">
            {message.deleted_at ? (
              <em className="mdock-msg-deleted">Message supprimé</em>
            ) : (
              <>
                {message.content && (
                  <div
                    className="mdock-msg-text"
                    dangerouslySetInnerHTML={{ __html: linkifyHtml(sanitizeHtml(message.content), 'mdock-link') }}
                  />
                )}
                {message.poll && (
                  <p className="mdock-poll">
                    <IconBarChart /> Sondage : {message.poll.question}
                  </p>
                )}
                {message.has_attachment && <DockAttachment message={message} />}
              </>
            )}
          </div>
          {message.reactions?.length > 0 && (
            <span className="mdock-reactions">
              {message.reactions.map((reaction) => (
                <span key={reaction.emoji}>
                  {reaction.emoji} {reaction.count}
                </span>
              ))}
            </span>
          )}
          <span className="mdock-msg-time">
            {formatMessageTime(message.created_at)}
            {message.edited_at && !message.deleted_at ? ' · modifié' : ''}
          </span>
        </div>
      </Fragment>
    );
  });
}

function RecipientPicker({ directory, onlineIds, onPick }) {
  const [query, setQuery] = useState('');
  const people = directory.filter((person) => matchesTerms([person.full_name, person.email], query)).slice(0, 60);
  return (
    <div className="mdock-picker">
      <label className="mdock-search">
        <IconSearch />
        <input autoFocus placeholder="Écrire à…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <div className="mdock-picker-list">
        {people.length === 0 && <p className="mdock-empty">Aucun collègue ne correspond.</p>}
        {people.map((person) => (
          <button key={person.id} type="button" className="mdock-picker-row" onClick={() => onPick(person)}>
            <DockAvatar id={person.id} name={person.full_name} hasAvatar={person.has_avatar} online={onlineIds.has(person.id)} size={32} />
            <span className="mdock-picker-name">{person.full_name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function DockChatWindow({ win, meId, directory, onlineIds, subtitle, unread, refreshKey, onToggle, onClose, onExpand, onPick, onRead }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);
  const isNew = win.type === 'new';

  async function load({ quiet = false } = {}) {
    if (!quiet) setLoading(true);
    try {
      const data =
        win.type === 'group'
          ? await messageService.getGroupMessages(win.id)
          : await messageService.getPrivateMessages(win.id);
      setMessages(data);
      onRead?.();
    } catch (error) {
      if (!quiet) notifyError(requestErrorMessage(error, 'Impossible de charger la conversation'));
    } finally {
      if (!quiet) setLoading(false);
    }
  }

  useEffect(() => {
    if (isNew || win.minimized) return;
    load({ quiet: refreshKey > 0 && messages.length > 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win.type, win.id, win.minimized, refreshKey]);

  useLayoutEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, win.minimized]);

  async function send(file) {
    const content = htmlToText(text) ? text : '';
    if ((!content && !file) || sending) return;
    setSending(true);
    try {
      if (win.type === 'group') await messageService.sendGroupMessage(win.id, content, file);
      else await messageService.sendPrivateMessage(win.id, content, file);
      setText('');
      await load({ quiet: true });
    } catch (error) {
      notifyError(requestErrorMessage(error, "Impossible d'envoyer le message"));
    } finally {
      setSending(false);
    }
  }

  const stop = (event) => event.stopPropagation();

  return (
    <section className={`mdock-win${win.minimized ? ' mdock-win--min' : ''}`} aria-label={isNew ? 'Nouveau message' : `Conversation avec ${win.name}`}>
      <header className="mdock-head" onClick={onToggle}>
        {!isNew && (
          <DockAvatar
            kind={win.type === 'group' ? 'group' : 'user'}
            id={win.id}
            name={win.name}
            hasAvatar={win.hasAvatar}
            online={win.type === 'private' && onlineIds.has(win.id)}
            size={32}
          />
        )}
        <span className="mdock-head-text">
          <span className="mdock-head-title">{isNew ? 'Nouveau message' : win.name}</span>
          {!isNew && subtitle && <span className="mdock-head-sub">{subtitle}</span>}
        </span>
        {win.minimized && unread > 0 && <span className="mdock-badge">{unread}</span>}
        <span className="mdock-head-actions" onClick={stop}>
          {!isNew && (
            <button type="button" className="mdock-icon-btn" onClick={onExpand} title="Ouvrir dans la messagerie" aria-label="Ouvrir dans la messagerie">
              <IconExternalLink />
            </button>
          )}
          <button
            type="button"
            className={`mdock-icon-btn mdock-chevron${win.minimized ? ' mdock-chevron--up' : ''}`}
            onClick={onToggle}
            title={win.minimized ? 'Agrandir' : 'Réduire'}
            aria-label={win.minimized ? 'Agrandir' : 'Réduire'}
          >
            <IconChevronDown />
          </button>
          <button type="button" className="mdock-icon-btn" onClick={onClose} title="Fermer" aria-label="Fermer">
            <IconX />
          </button>
        </span>
      </header>

      {!win.minimized &&
        (isNew ? (
          <RecipientPicker directory={directory} onlineIds={onlineIds} onPick={onPick} />
        ) : (
          <>
            <div className="mdock-messages" ref={listRef}>
              {loading && messages.length === 0 && <p className="mdock-empty">Chargement…</p>}
              {!loading && messages.length === 0 && <p className="mdock-empty">Aucun message. Écrivez le premier !</p>}
              <MessageList messages={messages} meId={meId} isGroup={win.type === 'group'} />
            </div>
            <div className="mdock-composer">
              <MessageComposer value={text} onChange={setText} onSend={send} disabled={sending} placeholder="Message…" />
            </div>
          </>
        ))}
    </section>
  );
}

export default DockChatWindow;
