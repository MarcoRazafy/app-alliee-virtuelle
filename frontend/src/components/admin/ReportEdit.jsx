import { createContext, useContext } from 'react';
import { IconX } from '../icons';
import { isHidden, resolveStyle, rewritten, toCss } from '../../utils/reportLayout';

/**
 * Personnalisation du rapport client, partagée par tous ses morceaux :
 * { editing, selected, layout: { styles, hidden, rewrites }, describe(clé), remove(clé), rewrite(clé, texte d'origine, texte) }.
 */
const ReportEditContext = createContext(null);
export const ReportEditProvider = ReportEditContext.Provider;

export function useReportEdit() {
  const ctx = useContext(ReportEditContext);
  return {
    ...ctx,
    gone: (key) => isHidden(ctx.layout.hidden, key),
    textOf: (key, value) => rewritten(ctx.layout.rewrites, key, value),
  };
}

const cleanText = (raw, multiline, max) => {
  const text = String(raw || '');
  return (multiline ? text.replace(/[ \t]+$/gm, '') : text.replace(/\s+/g, ' ')).trim().slice(0, max);
};

/**
 * Texte du rapport : mis en forme, retirable, et modifiable sur place en mode Personnaliser.
 * k : clé de l'élément ; original : texte remis quand on vide le champ.
 */
export function EditableText({ k, value, original = value, onChange, multiline = false, max = 160, placeholder, className = '', href, lead }) {
  const { editing, selected, layout, describe, gone } = useReportEdit();
  if (gone(k)) return null;
  const style = toCss(resolveStyle(layout.styles, k));
  // lead : début du texte mis en avant (« 17 » dans « 17 à faire »).
  const content =
    lead && value.startsWith(lead) ? (
      <>
        <b>{lead}</b>
        {value.slice(lead.length)}
      </>
    ) : (
      value
    );
  if (!editing) {
    if (href) {
      return (
        <a className={className} style={style} href={href} target="_blank" rel="noopener noreferrer">
          {content}
        </a>
      );
    }
    return style || className ? (
      <span className={className || undefined} style={style}>
        {content}
      </span>
    ) : (
      content
    );
  }
  const pick = `text:${k}`;
  return (
    <span
      key={value}
      className={`cr-edit${selected === pick ? ' cr-edit--on' : ''}${className ? ` ${className}` : ''}`}
      style={style}
      data-pick={pick}
      data-placeholder={placeholder}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-multiline={multiline || undefined}
      aria-label={`Modifier : ${describe(k)}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !(multiline && !e.ctrlKey && !e.metaKey)) {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === 'Escape') {
          e.currentTarget.textContent = value;
          e.currentTarget.blur();
        }
      }}
      onInput={(e) => {
        e.currentTarget.dataset.typed = 'true';
      }}
      onBlur={(e) => {
        delete e.currentTarget.dataset.typed;
        // Un texte vidé reprend le texte d'origine (pour l'enlever : le « x » ou « Retirer »).
        const next = cleanText(e.currentTarget.textContent, multiline, max) || original;
        if (e.currentTarget.textContent !== next) e.currentTarget.textContent = next;
        if (next !== value) onChange(next);
      }}
    >
      {content}
    </span>
  );
}

/** Texte venu des données (titre de tâche, date, chiffre…) : réécrit seulement dans ce rapport. textKey : clé de la réécriture, si partagée. */
export function Txt({ k, textKey = k, value, ...rest }) {
  const { textOf, rewrite } = useReportEdit();
  const original = String(value);
  return <EditableText k={k} value={textOf(textKey, original)} original={original} onChange={(text) => rewrite(textKey, original, text)} {...rest} />;
}

/** Le « x » d'un projet, d'une section ou d'un cadre : n'existe qu'en mode Personnaliser, jamais dans le PDF. */
export function RemoveButton({ k, className = '' }) {
  const { editing, describe, remove } = useReportEdit();
  if (!editing) return null;
  const label = `Retirer du rapport : ${describe(k)}`;
  return (
    <button
      type="button"
      className={`cr-x${className ? ` ${className}` : ''}`}
      aria-label={label}
      title={label}
      data-html2canvas-ignore="true"
      onClick={(e) => {
        e.stopPropagation();
        remove(k);
      }}
    >
      <IconX />
    </button>
  );
}

/** Morceau du rapport qu'on peut retirer. corner={false} : le « x » est posé ailleurs par l'appelant. */
export function Block({ k, as: Tag = 'div', className = '', corner = true, children, ...rest }) {
  const { editing, selected, gone } = useReportEdit();
  if (gone(k)) return null;
  if (!editing) {
    return (
      <Tag className={className || undefined} {...rest}>
        {children}
      </Tag>
    );
  }
  const pick = `block:${k}`;
  return (
    <Tag className={`${className} cr-block${selected === pick ? ' cr-block--on' : ''}`.trim()} data-pick={pick} {...rest}>
      {children}
      {corner && <RemoveButton k={k} />}
    </Tag>
  );
}
