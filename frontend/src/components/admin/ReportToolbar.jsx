import { useEffect, useState } from 'react';
import { LOGO_ACCEPT, LOGO_SIZE } from '../../utils/clientLogo';
import { TEXT_SIZE } from '../../utils/reportLayout';
import ColorPicker from '../ColorPicker';
import { IconBold, IconItalic, IconRedo, IconRestore, IconStrikethrough, IconTrash, IconUnderline, IconUndo } from '../icons';
import '../../styles/report-toolbar.css';

const TABS = [
  { key: 'page', label: 'Couleurs' },
  { key: 'logo', label: 'Logo' },
  { key: 'text', label: 'Textes' },
  { key: 'removed', label: 'Retirés' },
];
const PRESETS = [
  { name: 'L’Alliée Virtuelle', brand: '#072144', accent: '#ef9212' },
  { name: 'Prune & orange', brand: '#3a1030', accent: '#e8643a' },
  { name: 'Forêt & or', brand: '#0f3d2e', accent: '#d4a23a' },
  { name: 'Ardoise & rose', brand: '#1f2937', accent: '#ec4899' },
];
const FORMATS = [
  { name: 'b', label: 'Gras', Icon: IconBold },
  { name: 'i', label: 'Italique', Icon: IconItalic },
  { name: 'u', label: 'Souligné', Icon: IconUnderline },
  { name: 's', label: 'Barré', Icon: IconStrikethrough },
];

// Le texte en cours d'écriture garde le curseur quand on clique sur un bouton de la barre.
const keepFocus = (e) => e.preventDefault();

function SizeField({ value, onChange }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const set = (n) => onChange(Math.min(TEXT_SIZE.max, Math.max(TEXT_SIZE.min, Math.round(n))));
  return (
    <div className="crt-step" role="group" aria-label="Taille du texte">
      <button type="button" onMouseDown={keepFocus} onClick={() => set(value - 1)} disabled={value <= TEXT_SIZE.min} aria-label="Plus petit">
        −
      </button>
      <input
        type="text"
        inputMode="numeric"
        value={draft}
        maxLength={2}
        aria-label="Taille"
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onBlur={() => {
          if (draft && Number(draft) !== value) set(Number(draft));
          setDraft(String(value));
        }}
      />
      <button type="button" onMouseDown={keepFocus} onClick={() => set(value + 1)} disabled={value >= TEXT_SIZE.max} aria-label="Plus grand">
        +
      </button>
    </div>
  );
}

/**
 * Barre d'outils de la personnalisation, au-dessus du rapport : elle ne couvre jamais le document.
 * selected : 'page', 'logo', 'text', 'removed', ou l'élément choisi dans le document ('text:<clé>', 'block:<clé>').
 * text : mise en forme actuelle du texte choisi { b, i, u, s, color, size } ; groupLabel : « Tous les titres de tâche »…
 */
export default function ReportToolbar({
  selected,
  onSelect,
  branding,
  onChange,
  text,
  label,
  groupLabel,
  all,
  onAll,
  onFormat,
  canReset,
  onReset,
  onRemove,
  removed,
  onRestore,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  autoClear,
  onAutoClear,
  onLogoFile,
  onLogoRemove,
  saving,
  onCancel,
  onSave,
}) {
  const tab = selected.split(':')[0];
  const element = selected.includes(':');
  const logoGone = removed.some((r) => r.key === 'logo');
  const swatches = [...new Set([branding.brand, branding.accent, '#ffffff', '#1f2533', '#5b6475', '#c02626', '#15803d', '#2563eb'])];

  return (
    <div className="crt" role="region" aria-label="Personnaliser le rapport">
      <div className="crt-top">
        <div className="crt-tabs" role="group" aria-label="Que voulez-vous changer ?">
          {TABS.map((item) => (
            <button key={item.key} type="button" aria-pressed={tab === item.key} onClick={() => onSelect(item.key)}>
              {item.label}
              {item.key === 'removed' && removed.length > 0 && ` (${removed.length})`}
            </button>
          ))}
        </div>
        <div className="crt-actions">
          <button type="button" className="crt-icon" onClick={onUndo} disabled={!canUndo} aria-label="Revenir en arrière" title="Revenir en arrière (Ctrl+Z)">
            <IconUndo />
          </button>
          <button type="button" className="crt-icon" onClick={onRedo} disabled={!canRedo} aria-label="Refaire" title="Refaire (Ctrl+Maj+Z)">
            <IconRedo />
          </button>
          <button type="button" className="btn-outline" onClick={onCancel} disabled={saving}>
            Annuler
          </button>
          <button type="button" className="btn btn-primary" onClick={onSave} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>

      <div className="crt-options">
        {tab === 'page' && (
          <>
            <ColorPicker label="Fond" value={branding.brand} onChange={(brand) => onChange({ brand })} swatches={swatches} />
            <ColorPicker label="Accent" value={branding.accent} onChange={(accent) => onChange({ accent })} swatches={swatches} />
            <div className="crt-presets" role="group" aria-label="Modèles de couleurs">
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  title={p.name}
                  aria-label={`Modèle ${p.name}`}
                  aria-pressed={branding.brand === p.brand && branding.accent === p.accent}
                  style={{ background: `linear-gradient(135deg, ${p.brand} 50%, ${p.accent} 50%)` }}
                  onClick={() => onChange({ brand: p.brand, accent: p.accent })}
                />
              ))}
            </div>
          </>
        )}

        {tab === 'logo' &&
          (logoGone ? (
            <>
              <p>Le logo est retiré de l’en-tête.</p>
              <button type="button" className="crt-btn" onClick={() => onRestore('logo')}>
                <IconRestore /> Remettre
              </button>
            </>
          ) : (
            <>
              <label className="crt-btn crt-file">
                {branding.logo ? 'Changer' : 'Mettre un logo'}
                <input type="file" accept={LOGO_ACCEPT} onChange={onLogoFile} />
              </label>
              {branding.logo && (
                <button type="button" className="crt-btn" onClick={onLogoRemove} title="Revenir au logo de L’Alliée Virtuelle">
                  Logo d’origine
                </button>
              )}
              <label className="crt-size">
                Taille
                <input
                  type="range"
                  min={LOGO_SIZE.min}
                  max={LOGO_SIZE.max}
                  step={2}
                  value={branding.logo_size}
                  onChange={(e) => onChange({ logo_size: Number(e.target.value) })}
                />
                <output>{branding.logo_size} px</output>
              </label>
              <label className="crt-check">
                <input type="checkbox" checked={autoClear} onChange={(e) => onAutoClear(e.target.checked)} />
                Effacer le fond
              </label>
            </>
          ))}

        {tab === 'text' && !element && <p>Cliquez sur un texte du rapport pour l’écrire ou changer sa mise en forme.</p>}
        {tab === 'text' && element && text && (
          <>
            <SizeField value={text.size} onChange={(size) => onFormat({ size })} />
            <div className="crt-formats" role="group" aria-label="Mise en forme">
              {FORMATS.map(({ name, label: title, Icon }) => (
                <button
                  key={name}
                  type="button"
                  className="crt-icon"
                  aria-pressed={text[name]}
                  aria-label={title}
                  title={title}
                  onMouseDown={keepFocus}
                  onClick={() => onFormat({ [name]: !text[name] })}
                >
                  <Icon />
                </button>
              ))}
            </div>
            <ColorPicker label="Couleur du texte" value={text.color} onChange={(color) => onFormat({ color })} swatches={swatches} showLabel={false} />
          </>
        )}
        {tab === 'block' && <p className="crt-name">{label}</p>}
        {element && (
          <>
            {groupLabel && (
              <label className="crt-check">
                <input type="checkbox" checked={all} onChange={(e) => onAll(e.target.checked)} />
                {groupLabel}
              </label>
            )}
            <div className="crt-end">
              {canReset && (
                <button type="button" className="crt-btn" onMouseDown={keepFocus} onClick={onReset} title="Revenir au texte et à la mise en forme d’origine">
                  <IconRestore /> Rétablir
                </button>
              )}
              <button type="button" className="crt-btn crt-btn--remove" onClick={onRemove} title="Retirer du rapport (rien n’est supprimé dans l’application)">
                <IconTrash /> Retirer
              </button>
            </div>
          </>
        )}

        {tab === 'removed' &&
          (removed.length === 0 ? (
            <p>Rien n’est retiré. Le « x » d’un projet, d’une section ou d’un texte l’enlève du rapport, pas de l’application.</p>
          ) : (
            <div className="crt-removed">
              {removed.map((r) => (
                <button key={r.key} type="button" className="crt-btn" onClick={() => onRestore(r.key)} aria-label={`Remettre : ${r.label}`} title="Remettre dans le rapport">
                  <IconRestore /> <span>{r.label}</span>
                </button>
              ))}
              {removed.length > 1 && (
                <button type="button" className="crt-link" onClick={() => onRestore(null)}>
                  Tout remettre
                </button>
              )}
            </div>
          ))}
      </div>
    </div>
  );
}
