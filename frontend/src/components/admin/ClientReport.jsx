import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import * as hierarchyService from '../../services/hierarchyService';
import { notifyError, notifyInfo, notifySuccess } from '../../utils/toast';
import { IconDownload, IconPencil, IconSettings, IconUser } from '../icons';
import { clearBackground } from '../../utils/logoBackground';
import '../../styles/client-report.css';

const LOGO_SIZE = { min: 24, max: 120, default: 44 };
const DEFAULT_BRANDING = { brand: '#3a1030', accent: '#e8643a', logo: null, footer: '', texts: {}, logo_size: LOGO_SIZE.default };
// Textes fixes du rapport, réécrits au besoin pour chaque client (clic en mode Personnaliser).
const DEFAULT_TEXTS = {
  subtitle: 'Point d’avancement des projets',
  title: 'ÉTAT DES PROJETS',
  overview: 'La vue d’ensemble',
  kpiDone: 'Tâches réalisées',
  kpiTodo: 'Tâches à venir',
  sec1: 'L’avancement par projet',
  sec2: 'Les prochaines échéances',
  sec3: 'Le détail par projet',
  goal: 'OBJECTIF',
  done: 'FAIT',
  todo: 'À FAIRE',
  waitingBadge: 'À VALIDER',
};
const PRESETS = [
  { name: 'Prune & orange', brand: '#3a1030', accent: '#e8643a' },
  { name: 'L’Alliée Virtuelle', brand: '#07162d', accent: '#256bff' },
  { name: 'Forêt & or', brand: '#0f3d2e', accent: '#d4a23a' },
  { name: 'Ardoise & rose', brand: '#1f2937', accent: '#ec4899' },
];
const STATUS_LABEL = {
  DECLAREE: 'À valider',
  VALIDEE: 'À faire',
  EN_COURS: 'En cours',
  TERMINEE: 'Terminée',
  CONFIRMEE: 'Confirmée',
};
const LOGO_MAX_LENGTH = 400 * 1024;

function mixWithWhite(hex, weight) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (255 - c) * weight));
  return `rgb(${ch.join(',')})`;
}

function normalizeHex(value) {
  let v = String(value || '').trim().toLowerCase();
  if (v && v[0] !== '#') v = `#${v}`;
  if (/^#[0-9a-f]{3}$/.test(v)) v = `#${[...v.slice(1)].map((c) => c + c).join('')}`;
  return /^#[0-9a-f]{6}$/.test(v) ? v : null;
}

function shortDate(iso) {
  if (!iso) return '';
  return new Date(`${iso}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

function monthLabel(iso) {
  const label = new Date(`${iso}T00:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function toBranding(raw = {}) {
  return {
    brand: raw.brand || DEFAULT_BRANDING.brand,
    accent: raw.accent || DEFAULT_BRANDING.accent,
    logo: raw.logo || null,
    footer: raw.footer || '',
    texts: raw.texts && typeof raw.texts === 'object' ? raw.texts : {},
    logo_size: raw.logo_size || LOGO_SIZE.default,
  };
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lecture impossible'));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
}

/**
 * Réduit le logo pour qu'il reste léger et, si demandé, efface son fond uni.
 * Un SVG est gardé tel quel (il a déjà en général un fond transparent).
 */
function processLogo(dataUrl, clear) {
  if (dataUrl.startsWith('data:image/svg+xml')) return Promise.resolve({ logo: dataUrl, cleared: false });
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Image illisible'));
    img.onload = () => {
      const scale = Math.min(1, 600 / img.width, 240 / img.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      let cleared = false;
      if (clear) {
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
        cleared = clearBackground(pixels.data, canvas.width, canvas.height);
        if (cleared) ctx.putImageData(pixels, 0, 0);
      }
      resolve({ logo: canvas.toDataURL('image/png'), cleared });
    };
    img.src = dataUrl;
  });
}

function HexField({ value, onChange, label }) {
  const [draft, setDraft] = useState(value);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    setDraft(value);
    setInvalid(false);
  }, [value]);
  return (
    <input
      type="text"
      className={`cr-hex${invalid ? ' cr-hex--bad' : ''}`}
      value={draft}
      maxLength={7}
      spellCheck={false}
      aria-label={label}
      aria-invalid={invalid}
      onChange={(e) => {
        setDraft(e.target.value);
        const hex = normalizeHex(e.target.value);
        setInvalid(!hex);
        if (hex) onChange(hex);
      }}
      onBlur={() => {
        setDraft(value);
        setInvalid(false);
      }}
    />
  );
}

/** Texte du rapport : simple texte, ou zone modifiable (pointillés) en mode Personnaliser. */
function EditableText({ value, editing, onChange, label }) {
  if (!editing) return value;
  return (
    <span
      key={value}
      className="cr-edit"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-label={`Modifier le texte « ${label} »`}
      title="Cliquer pour modifier ce texte"
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === 'Escape') {
          e.currentTarget.textContent = value;
          e.currentTarget.blur();
        }
      }}
      onBlur={(e) => onChange(e.currentTarget.textContent)}
    >
      {value}
    </span>
  );
}

function ReportLogo({ branding, clientName }) {
  if (branding.logo) return <img src={branding.logo} alt={`Logo ${clientName}`} />;
  return <span className="cr-logo-text">{clientName}</span>;
}

function ClientReport({ folderId, refreshKey = 0, onOpenProject }) {
  const location = useLocation();
  const paperRef = useRef(null);
  const customizingRef = useRef(false);
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState('report');
  const [customizing, setCustomizing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [branding, setBranding] = useState(DEFAULT_BRANDING);
  const [savedBranding, setSavedBranding] = useState(DEFAULT_BRANDING);
  const [editingObjective, setEditingObjective] = useState(null);
  const [objectiveDraft, setObjectiveDraft] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  // Image d'origine du logo (avant effacement du fond), pour pouvoir revenir en arrière.
  const [logoSource, setLogoSource] = useState(null);
  const [autoClear, setAutoClear] = useState(true);

  customizingRef.current = customizing;

  function setText(key, raw, fallback) {
    const v = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    setBranding((b) => {
      const texts = { ...b.texts };
      if (!v || v === fallback) delete texts[key];
      else texts[key] = v;
      return { ...b, texts };
    });
  }

  function load() {
    hierarchyService
      .getClientReport(folderId)
      .then((report) => {
        const b = toBranding(report.branding);
        setData(report);
        setLoadError('');
        setSavedBranding(b);
        // Un rechargement (tâche modifiée ailleurs) n'écrase pas une personnalisation en cours.
        if (!customizingRef.current) setBranding(b);
      })
      .catch((err) => setLoadError(err.response?.data?.error || 'Impossible de charger le rapport'));
  }

  useEffect(() => {
    setData(null);
    setCustomizing(false);
    setTab('report');
    setProjectFilter('');
    setEditingObjective(null);
  }, [folderId]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [folderId, refreshKey]);

  const paperStyle = useMemo(
    () => ({
      '--cr-brand': branding.brand,
      '--cr-accent': branding.accent,
      '--cr-soft': mixWithWhite(branding.brand, 0.9),
      '--cr-logo-h': `${branding.logo_size}px`,
      '--cr-logo-foot-h': `${Math.min(48, Math.round(branding.logo_size * 0.6))}px`,
    }),
    [branding.brand, branding.accent, branding.logo_size]
  );

  if (loadError) {
    return (
      <div className="lists-empty lists-empty--inline">
        <p>{loadError}</p>
      </div>
    );
  }
  if (!data) return <p className="cr-loading">Chargement du rapport…</p>;

  const clientName = data.client.name;
  const brandingChanged = JSON.stringify(branding) !== JSON.stringify(savedBranding);

  async function finishCustomizing() {
    if (!brandingChanged) {
      setCustomizing(false);
      return;
    }
    try {
      const saved = toBranding(await hierarchyService.saveClientBranding(folderId, branding));
      setSavedBranding(saved);
      setBranding(saved);
      setCustomizing(false);
      notifySuccess('Personnalisation enregistrée pour ce client');
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible d’enregistrer la personnalisation');
    }
  }

  function cancelCustomizing() {
    setBranding(savedBranding);
    setCustomizing(false);
  }

  async function applyLogo(source, clear) {
    try {
      const { logo, cleared } = await processLogo(source, clear);
      if (logo.length > LOGO_MAX_LENGTH) {
        notifyError('Logo trop lourd : 400 Ko maximum');
        return;
      }
      setBranding((b) => ({ ...b, logo }));
      if (clear) notifyInfo(cleared ? 'Fond du logo effacé automatiquement' : 'Aucun fond uni détecté : logo gardé tel quel');
    } catch {
      notifyError('Impossible de lire cette image');
    }
  }

  async function handleLogo(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) {
      notifyError('Choisissez une image PNG, JPG, WEBP ou SVG');
      return;
    }
    try {
      const source = await readAsDataUrl(file);
      setLogoSource(source);
      await applyLogo(source, autoClear);
    } catch {
      notifyError('Impossible de lire cette image');
    }
  }

  function toggleAutoClear(next) {
    setAutoClear(next);
    // Sans image d'origine (logo déjà enregistré), on part du logo actuel.
    const source = logoSource || branding.logo;
    if (!source) return;
    if (!logoSource) setLogoSource(source);
    applyLogo(source, next);
  }

  async function downloadPdf() {
    if (!paperRef.current || exporting) return;
    setExporting(true);
    try {
      // Laisse React afficher l'en-tête et le pied de page avant la capture.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const { default: html2pdf } = await import('html2pdf.js');
      await html2pdf()
        .set({
          margin: [0, 0, 0, 0],
          filename: `Etat_des_projets_${clientName.replace(/[^\p{L}\p{N}]+/gu, '_')}.pdf`,
          image: { type: 'jpeg', quality: 0.96 },
          html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
          pagebreak: { mode: ['css', 'legacy'], avoid: ['.cr-avoid'] },
        })
        .from(paperRef.current)
        .save();
    } catch {
      notifyError('Impossible de générer le PDF');
    } finally {
      setExporting(false);
    }
  }

  async function saveObjective(project) {
    try {
      await hierarchyService.saveProjectObjective(project.id, objectiveDraft, project.kind);
      setEditingObjective(null);
      load();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible d’enregistrer l’objectif');
    }
  }

  async function toggleWaiting(task) {
    try {
      await hierarchyService.setTaskWaitingClient(task.id, !task.waiting_client);
      load();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de modifier la tâche');
    }
  }

  const { kpis, projects, deadlines, waiting } = data;
  const editing = customizing && !exporting;
  const defaults = { ...DEFAULT_TEXTS, waitingTitle: `En attente de ${clientName}` };
  // T('clé') : texte affiché, modifiable en mode Personnaliser.
  const T = (key) => (
    <EditableText
      value={branding.texts[key] || defaults[key]}
      editing={editing}
      label={defaults[key]}
      onChange={(v) => setText(key, v, defaults[key])}
    />
  );
  const showFrame = customizing || exporting;
  const visibleTasks = projectFilter ? data.tasks.filter((t) => t.project_id === projectFilter) : data.tasks;
  const paperClass = [
    'cr-paper',
    showFrame && 'cr-paper--frame',
    customizing && !exporting && 'cr-paper--customizing',
    exporting && 'cr-paper--export',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="cr">
      <div className="lists-content-header">
        <div>
          <span className="lists-content-eyebrow">{data.client.space_name} › Client</span>
          <h2 className="lists-content-title">{clientName}</h2>
        </div>
        <div className="lists-content-actions">
          {customizing ? (
            <>
              <button type="button" className="btn-outline" onClick={cancelCustomizing}>
                Annuler
              </button>
              <button type="button" className="btn btn-primary" onClick={finishCustomizing}>
                Terminer la personnalisation
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn-outline"
                onClick={() => {
                  setTab('report');
                  setCustomizing(true);
                }}
              >
                <IconSettings /> Personnaliser le rapport
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setTab('report');
                  downloadPdf();
                }}
                disabled={exporting || tab !== 'report'}
                title={tab !== 'report' ? 'Revenez sur « État des projets » pour télécharger le PDF' : undefined}
              >
                <IconDownload /> {exporting ? 'Génération…' : 'Télécharger le PDF'}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="cr-tabs" role="tablist" aria-label="Vues du client">
        <button type="button" role="tab" aria-selected={tab === 'report'} onClick={() => setTab('report')}>
          État des projets
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'tasks'}
          onClick={() => {
            cancelCustomizing();
            setTab('tasks');
          }}
        >
          Toutes les tâches <span className="cr-tab-count">{data.tasks.length}</span>
        </button>
      </div>

      {tab === 'report' && customizing && (
        <p className="cr-hint" role="note">
          Astuce : cliquez sur un texte souligné en pointillés pour le modifier. Entrée pour valider, Échap pour annuler.
        </p>
      )}

      {tab === 'report' && (
        <div className="cr-stage">
          <article ref={paperRef} className={paperClass} style={paperStyle}>
            {showFrame && (
              <header className="cr-head">
                {customizing && (
                  <>
                    <div className="cr-cm cr-cm--brand" data-html2canvas-ignore="true">
                      <span className="cr-step">1</span>
                      Couleur du fond
                      <input
                        type="color"
                        value={branding.brand}
                        onChange={(e) => setBranding((b) => ({ ...b, brand: e.target.value }))}
                        aria-label="Couleur principale"
                      />
                      <HexField
                        value={branding.brand}
                        label="Code de la couleur principale"
                        onChange={(brand) => setBranding((b) => ({ ...b, brand }))}
                      />
                      <span className="cr-presets">
                        Modèles :
                        {PRESETS.map((p) => (
                          <button
                            key={p.name}
                            type="button"
                            title={p.name}
                            aria-label={`Modèle ${p.name}`}
                            style={{ background: `linear-gradient(135deg, ${p.brand} 50%, ${p.accent} 50%)` }}
                            onClick={() => setBranding((b) => ({ ...b, brand: p.brand, accent: p.accent }))}
                          />
                        ))}
                      </span>
                    </div>
                    <div className="cr-cm cr-cm--logo" data-html2canvas-ignore="true">
                      <div className="cr-cm-row">
                        <span className="cr-arrow" aria-hidden="true">←</span>
                        <span className="cr-step">2</span>
                        Logo du client ·
                        <label className="cr-file">
                          {branding.logo ? 'changer' : 'ajouter'}
                          <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={handleLogo} />
                        </label>
                        {branding.logo && (
                          <button
                            type="button"
                            className="cr-link"
                            onClick={() => {
                              setLogoSource(null);
                              setBranding((b) => ({ ...b, logo: null }));
                            }}
                          >
                            retirer
                          </button>
                        )}
                      </div>
                      <div className="cr-cm-row cr-cm-row--sub">
                        <label className="cr-size">
                          Taille
                          <input
                            type="range"
                            min={LOGO_SIZE.min}
                            max={LOGO_SIZE.max}
                            step={2}
                            value={branding.logo_size}
                            onChange={(e) => setBranding((b) => ({ ...b, logo_size: Number(e.target.value) }))}
                            aria-label="Taille du logo"
                          />
                          <output>{branding.logo_size} px</output>
                        </label>
                        <label className="cr-check-label">
                          <input type="checkbox" checked={autoClear} onChange={(e) => toggleAutoClear(e.target.checked)} />
                          Effacer le fond
                        </label>
                      </div>
                    </div>
                    <div className="cr-cm cr-cm--accent" data-html2canvas-ignore="true">
                      <span className="cr-arrow" aria-hidden="true">↑</span>
                      <span className="cr-step">3</span>
                      Couleur d’accent (titre, traits, badges)
                      <input
                        type="color"
                        value={branding.accent}
                        onChange={(e) => setBranding((b) => ({ ...b, accent: e.target.value }))}
                        aria-label="Couleur d’accent"
                      />
                      <HexField
                        value={branding.accent}
                        label="Code de la couleur d’accent"
                        onChange={(accent) => setBranding((b) => ({ ...b, accent }))}
                      />
                    </div>
                  </>
                )}
                <div className="cr-logo">
                  <ReportLogo branding={branding} clientName={clientName} />
                </div>
                <p>{T('subtitle')}</p>
                <h1>{T('title')}</h1>
                <div className="cr-sub">
                  <b>{monthLabel(data.generated_on)}</b>
                  {projects.length > 0 && ` · ${projects.map((p) => p.name).join(' · ')}`}
                </div>
              </header>
            )}

            <div className="cr-body">
              <div className="cr-sec">{T('overview')}</div>
              <div className="cr-kpis cr-avoid">
                <div className="cr-kpi cr-kpi--dark">
                  <small>{T('kpiDone')}</small>
                  <b>{kpis.done}</b>
                  <span>
                    sur {kpis.projects} projet{kpis.projects > 1 ? 's' : ''} · 31 derniers jours
                  </span>
                </div>
                <div className="cr-kpi">
                  <small>{T('kpiTodo')}</small>
                  <b>{kpis.todo}</b>
                  <span>
                    {kpis.late > 0 ? `dont ${kpis.late} en retard` : 'aucune en retard'}
                    {kpis.waiting > 0 && ` · ${kpis.waiting} en attente de votre retour`}
                  </span>
                </div>
              </div>

              {projects.length === 0 ? (
                <p className="cr-empty">Aucun projet pour ce client. Ajoutez-en un depuis le menu ⋮ du client dans l’arborescence.</p>
              ) : (
                <>
                  <div className="cr-sec">
                    <span className="cr-n">01</span>
                    <span className="cr-bar" />
                    {T('sec1')}
                  </div>
                  <div className="cr-projects">
                    {projects.map((p, i) => (
                      <button
                        key={p.id}
                        type="button"
                        className="cr-proj cr-avoid"
                        onClick={() => onOpenProject?.(p)}
                        disabled={p.list_ids.length === 0}
                        title={p.list_ids.length === 0 ? 'Aucune liste dans ce projet' : `Ouvrir ${p.name}`}
                      >
                        <span className="cr-proj-name">
                          <span className="cr-num">{i + 1}</span>
                          {p.name}
                        </span>
                        <span className="cr-track">
                          <i style={{ width: `${p.percent}%` }} />
                        </span>
                        <span className="cr-legend">
                          <span>
                            <b>{p.done.length}</b> fait{p.done.length > 1 ? 's' : ''}
                          </span>
                          <span className="cr-legend-todo">
                            <b>{p.todo.length}</b> à faire
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>

                  <div className="cr-sec">
                    <span className="cr-n">02</span>
                    <span className="cr-bar" />
                    {T('sec2')}
                  </div>
                  {deadlines.length === 0 ? (
                    <p className="cr-empty">Aucune échéance à venir.</p>
                  ) : (
                    <div className="cr-dates cr-avoid">
                      {deadlines.map((t) => (
                        <div key={t.id} className={`cr-date${t.late ? ' cr-date--late' : ''}`}>
                          <b>{shortDate(t.deadline)}</b>
                          <span>{t.title}</span>
                          <small>
                            {t.late ? 'En retard · ' : ''}
                            {t.project}
                          </small>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="cr-sec">
                    <span className="cr-n">03</span>
                    <span className="cr-bar" />
                    {T('sec3')}
                  </div>
                  {projects.map((p, i) => (
                    <section key={p.id} className="cr-detail cr-avoid">
                      <div className="cr-detail-head cr-avoid">
                        <span className="cr-big">{i + 1}</span>
                        <span className="cr-bar" />
                        <h3>{p.name}</h3>
                        <small>
                          {p.done.length} fait{p.done.length > 1 ? 's' : ''} · {p.todo.length} à faire
                        </small>
                      </div>
                      {editingObjective === p.id ? (
                        <form
                          className="cr-goal-form"
                          data-html2canvas-ignore="true"
                          onSubmit={(e) => {
                            e.preventDefault();
                            saveObjective(p);
                          }}
                        >
                          <textarea
                            value={objectiveDraft}
                            onChange={(e) => setObjectiveDraft(e.target.value)}
                            maxLength={500}
                            rows={2}
                            placeholder="Ex. : Plateforme prête et à jour pour le lancement de janvier."
                            aria-label={`Objectif du projet ${p.name}`}
                            autoFocus
                          />
                          <div>
                            <button type="button" className="btn-outline" onClick={() => setEditingObjective(null)}>
                              Annuler
                            </button>
                            <button type="submit" className="btn btn-primary">
                              Enregistrer
                            </button>
                          </div>
                        </form>
                      ) : p.objective ? (
                        <div className="cr-goal cr-avoid">
                          <b>{T('goal')}</b>
                          <span>{p.objective}</span>
                          <button
                            type="button"
                            className="cr-goal-edit"
                            data-html2canvas-ignore="true"
                            onClick={() => {
                              setEditingObjective(p.id);
                              setObjectiveDraft(p.objective);
                            }}
                            aria-label={`Modifier l’objectif de ${p.name}`}
                          >
                            <IconPencil />
                          </button>
                        </div>
                      ) : (
                        !exporting && (
                          <button
                            type="button"
                            className="cr-goal-add"
                            data-html2canvas-ignore="true"
                            onClick={() => {
                              setEditingObjective(p.id);
                              setObjectiveDraft('');
                            }}
                          >
                            + Ajouter l’objectif de ce projet
                          </button>
                        )
                      )}
                      <div className="cr-cols cr-avoid">
                        <div className="cr-col cr-col--done">
                          <h6>{T('done')}</h6>
                          {p.done.length === 0 && <p className="cr-col-empty">Rien de terminé ces 31 derniers jours.</p>}
                          {p.done.map((t) => (
                            <div key={t.id} className="cr-item">
                              <span className="cr-check" />
                              <span>{t.title}</span>
                            </div>
                          ))}
                        </div>
                        <div className="cr-col cr-col--todo">
                          <h6>{T('todo')}</h6>
                          {p.todo.length === 0 && <p className="cr-col-empty">Tout est fait.</p>}
                          {p.todo.map((t) => (
                            <div key={t.id} className="cr-item">
                              <span className="cr-check" />
                              <span>
                                {t.title}
                                {t.deadline && (
                                  <span className={`cr-badge${t.late ? ' cr-badge--late' : ''}`}>
                                    {t.late ? 'EN RETARD · ' : ''}
                                    {shortDate(t.deadline).toUpperCase()}
                                  </span>
                                )}
                                {t.waiting_client && <span className="cr-badge cr-badge--wait">EN ATTENTE DE VOUS</span>}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </section>
                  ))}

                  {waiting.length > 0 && (
                    <div className="cr-wait cr-avoid">
                      <div className="cr-who">
                        <IconUser />
                        <small>{T('waitingBadge')}</small>
                      </div>
                      <div>
                        <b className="cr-wait-title">{T('waitingTitle')}</b>
                        <ul>
                          {waiting.map((t) => (
                            <li key={t.id}>
                              <strong>{t.title}</strong> · {t.project}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {showFrame && (
              <footer className="cr-foot">
                {customizing && (
                  <div className="cr-cm cr-cm--foot" data-html2canvas-ignore="true">
                    <span className="cr-arrow" aria-hidden="true">↓</span>
                    <span className="cr-step">4</span>
                    Pied de page (logo repris automatiquement) · texte :
                    <input
                      type="text"
                      className="cr-foot-input"
                      value={branding.footer}
                      maxLength={150}
                      placeholder="ex. site-du-client.com"
                      onChange={(e) => setBranding((b) => ({ ...b, footer: e.target.value }))}
                      aria-label="Texte du pied de page"
                    />
                  </div>
                )}
                <div className="cr-logo cr-logo--foot">
                  <ReportLogo branding={branding} clientName={clientName} />
                </div>
                <b className="cr-foot-text">{branding.footer}</b>
                <i>{clientName}</i>
              </footer>
            )}
          </article>
        </div>
      )}

      {tab === 'tasks' && (
        <div className="cr-tasks">
          <div className="cr-tasks-bar">
            <label>
              Projet
              <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
                <option value="">Tous les projets</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <span className="cr-tasks-hint">Cochez « En attente du client » pour faire remonter la tâche dans le rapport.</span>
          </div>
          {visibleTasks.length === 0 ? (
            <p className="lists-group-empty">Aucune tâche.</p>
          ) : (
            <div className="task-table-wrap">
              <table className="task-table">
                <thead>
                  <tr>
                    <th>Tâche</th>
                    <th>Projet</th>
                    <th>Assigné à</th>
                    <th>Échéance</th>
                    <th>Statut</th>
                    <th>En attente du client</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleTasks.map((t) => {
                    const finished = t.status === 'TERMINEE' || t.status === 'CONFIRMEE';
                    return (
                      <tr key={t.id}>
                        <td>
                          <Link to={`/tasks/${t.id}`} state={{ backgroundLocation: location }} className="task-table-title">
                            {t.title}
                          </Link>
                        </td>
                        <td>
                          {t.project}
                          {t.list && t.list !== t.project && <small className="cr-task-list"> · {t.list}</small>}
                        </td>
                        <td>{t.assigned_to_name || '—'}</td>
                        <td>{shortDate(t.deadline) || '—'}</td>
                        <td>
                          <span className={`cr-pill${finished ? ' cr-pill--done' : t.waiting_client ? ' cr-pill--wait' : ''}`}>
                            {finished ? 'Fait' : t.waiting_client ? 'En attente du client' : STATUS_LABEL[t.status] || t.status}
                          </span>
                        </td>
                        <td>
                          {!finished && (
                            <input
                              type="checkbox"
                              checked={t.waiting_client}
                              onChange={() => toggleWaiting(t)}
                              aria-label={`« ${t.title} » en attente du client`}
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default ClientReport;
