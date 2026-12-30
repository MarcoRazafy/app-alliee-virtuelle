import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import * as hierarchyService from '../../services/hierarchyService';
import { notifyError, notifyInfo, notifySuccess } from '../../utils/toast';
import { IconArrowLeft, IconArrowRight, IconDownload, IconPencil, IconSettings, IconUser } from '../icons';
import { LOGO_FILE_TYPES, LOGO_MAX_LENGTH, LOGO_SIZE, processLogo, readAsDataUrl } from '../../utils/clientLogo';
import { requestErrorMessage } from '../../utils/requestError';
import { loadHtml2pdf, pdfErrorMessage } from '../../utils/pdfExport';
import ReportIndicators from './ReportIndicators';
import ReportStatusBoxes, { ReportTaskTitle } from './ReportStatusBoxes';
import ReportActionPlan from './ReportActionPlan';
import ReportToolbar from './ReportToolbar';
import ReportSelection from './ReportSelection';
import { Block, EditableText, RemoveButton, ReportEditProvider, Txt } from './ReportEdit';
import { describeKey, groupOf, isHidden, patchStyle, pruneLayout, rewritten, visibleReport } from '../../utils/reportLayout';
import { rgbToHex } from '../../utils/color';
import { FINISHED_STATUSES, STATUS_PILL } from '../../utils/taskStatus';
import '../../styles/client-report.css';

// Couleurs de L'Alliée Virtuelle par défaut (bleu nuit + orange) ; chaque client peut les changer.
const DEFAULT_BRANDING = {
  brand: '#072144',
  accent: '#ef9212',
  logo: null,
  footer: '',
  texts: {},
  logo_size: LOGO_SIZE.default,
  // Mise en forme des textes, éléments retirés et textes réécrits (voir utils/reportLayout).
  styles: {},
  hidden: [],
  rewrites: {},
};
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
  doing: 'EN COURS',
  todo: 'À FAIRE · PAR ORDRE DE PRIORITÉ',
  feedback: 'RETOUR ATTENDU · AVIS OU VALIDATION CLIENT REQUIS',
  plan: 'PLAN D’ACTION PROPOSÉ',
  // Tableau de bord d'un seul projet.
  projectSubtitle: 'Point d’avancement du projet',
  projectTitle: 'ÉTAT DU PROJET',
  projectSec1: 'L’avancement du projet',
  projectSec3: 'Le détail du projet',
  waitingBadge: 'À VALIDER',
};
// Dans le tableau de bord d'un projet, ces textes ont leur propre version (modifiable à part).
const PROJECT_TEXT_KEYS = { subtitle: 'projectSubtitle', title: 'projectTitle', sec1: 'projectSec1', sec3: 'projectSec3' };
function mixWithWhite(hex, weight) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (255 - c) * weight));
  return `rgb(${ch.join(',')})`;
}

function mixWithBlack(hex, weight) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c * (1 - weight)));
  return `rgb(${ch.join(',')})`;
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
  const layout = raw.layout || {};
  return {
    brand: raw.brand || DEFAULT_BRANDING.brand,
    accent: raw.accent || DEFAULT_BRANDING.accent,
    logo: raw.logo || null,
    footer: raw.footer || '',
    texts: raw.texts && typeof raw.texts === 'object' ? raw.texts : {},
    logo_size: raw.logo_size || LOGO_SIZE.default,
    styles: layout.styles || {},
    hidden: layout.hidden || [],
    rewrites: layout.rewrites || {},
  };
}

/** Mise en forme telle qu'elle se voit à l'écran (réglée ou d'origine) : c'est ce que montre la barre d'outils. */
function readFormat(el) {
  const css = window.getComputedStyle(el);
  return {
    b: Number(css.fontWeight) >= 600,
    i: css.fontStyle === 'italic',
    u: css.textDecorationLine.includes('underline'),
    s: css.textDecorationLine.includes('line-through'),
    color: rgbToHex(css.color) || '#000000',
    size: Math.round(parseFloat(css.fontSize)),
  };
}

// Sans logo du client, le rapport porte celui de L'Alliée Virtuelle (pictogramme + nom, sur une ligne).
function ReportLogo({ branding, clientName }) {
  if (branding.logo) return <img src={branding.logo} alt={`Logo ${clientName}`} />;
  return (
    <span className="cr-logo-default">
      <img src="/logo-mark.png" alt="" aria-hidden="true" />
      <span>L’Alliée Virtuelle</span>
    </span>
  );
}

/**
 * Colle le pied de page en bas de la dernière page du PDF : ajoute un espace blanc juste avant lui.
 * container : copie de la feuille que html2pdf va capturer ; pageHeight : hauteur d'une page, en pixels.
 */
function pinFooterToPageBottom(container, pageHeight) {
  const foot = container.querySelector('.cr-foot');
  if (!foot) return;
  // Le contenu laisse juste la place du pied de page : on prend sur la marge du bas,
  // au lieu d'envoyer le pied de page seul sur une page vide.
  const body = container.querySelector('.cr-body');
  const last = body?.lastElementChild;
  if (last) {
    const end = last.getBoundingClientRect().bottom - container.getBoundingClientRect().top;
    const footHeight = foot.getBoundingClientRect().height;
    const room = pageHeight - (end % pageHeight) - footHeight - 2;
    if (room >= 8) {
      while (body.nextElementSibling && body.nextElementSibling !== foot) body.nextElementSibling.remove();
      body.style.paddingBottom = `${Math.floor(room)}px`;
      return;
    }
  }
  const used = (foot.getBoundingClientRect().bottom - container.getBoundingClientRect().top) % pageHeight;
  // 2 px de marge : un arrondi ne doit pas ajouter une page blanche.
  const gap = Math.floor(pageHeight - used) - 2;
  if (used === 0 || gap <= 0) return;
  const spacer = document.createElement('div');
  spacer.style.height = `${gap}px`;
  foot.before(spacer);
}

/**
 * Rapport « État des projets » d'un client ; avec projectId, tableau de bord de ce seul projet.
 * onOpenDashboard(projet) ouvre le tableau de bord d'un projet ; onBack revient au rapport du client.
 */
function ClientReport({ folderId, projectId = null, refreshKey = 0, onOpenProject, onOpenDashboard, onBack, onBrandingSaved }) {
  const location = useLocation();
  const paperRef = useRef(null);
  const stageRef = useRef(null);
  const customizingRef = useRef(false);
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState('report');
  const [customizing, setCustomizing] = useState(false);
  // Ce qui est choisi : un onglet ('page', 'logo', 'text', 'removed') ou un élément ('text:<clé>', 'block:<clé>').
  const [selected, setSelectedKey] = useState('page');
  // Agir sur tous les éléments du même genre (« Tous les titres de tâche »).
  const [all, setAll] = useState(false);
  const [format, setFormat] = useState(null);
  const [savingBranding, setSavingBranding] = useState(false);
  const [exporting, setExporting] = useState(false);
  // PDF d'un client : tableau de bord de chaque projet, chargé au moment du téléchargement.
  const [exportReports, setExportReports] = useState(null);
  const [branding, setBranding] = useState(DEFAULT_BRANDING);
  const [savedBranding, setSavedBranding] = useState(DEFAULT_BRANDING);
  const [editingObjective, setEditingObjective] = useState(null);
  const [objectiveDraft, setObjectiveDraft] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  // Image d'origine du logo (avant effacement du fond), pour pouvoir revenir en arrière.
  const [logoSource, setLogoSource] = useState(null);
  const [autoClear, setAutoClear] = useState(true);

  customizingRef.current = customizing;
  const brandingRef = useRef(branding);
  brandingRef.current = branding;
  // Pour « Revenir en arrière » ; les petits pas d'un même geste (curseur, couleur) ne comptent qu'une fois.
  const history = useRef({ past: [], future: [], tag: null, at: 0 });

  function setSelected(key) {
    setSelectedKey((old) => {
      if (old !== key) setAll(false);
      return key;
    });
  }

  function change(update, tag = null) {
    const before = brandingRef.current;
    const after = { ...before, ...update(before) };
    if (Object.keys(after).every((k) => after[k] === before[k])) return;
    const h = history.current;
    const sameMove = tag !== null && h.tag === tag && Date.now() - h.at < 800;
    history.current = { past: sameMove ? h.past : [...h.past.slice(-49), before], future: [], tag, at: Date.now() };
    brandingRef.current = after;
    setBranding(after);
  }

  function travel(from, to) {
    const h = history.current;
    const target = h[from][h[from].length - 1];
    if (!target) return;
    history.current = { ...h, [from]: h[from].slice(0, -1), [to]: [...h[to], brandingRef.current], tag: null };
    brandingRef.current = target;
    setBranding(target);
  }
  const undo = () => travel('past', 'future');
  const redo = () => travel('future', 'past');

  /** Retire un élément du rapport (jamais de l'application) ; all : tous ceux du même genre. */
  function remove(key, everywhere = false) {
    const target = (everywhere && groupOf(key)) || key;
    change((b) => ({ hidden: [...b.hidden.filter((k) => k !== target && groupOf(k) !== target), target] }));
    setSelected('page');
  }

  function setText(key, text, fallback) {
    change((b) => {
      const texts = { ...b.texts };
      if (!text || text === fallback) delete texts[key];
      else texts[key] = text;
      return { texts };
    });
  }

  function rewrite(key, from, text) {
    change((b) => {
      const rewrites = { ...b.rewrites };
      if (!text || text === from) delete rewrites[key];
      else rewrites[key] = { from, text };
      return { rewrites };
    });
  }

  function load() {
    hierarchyService
      .getClientReport(folderId, projectId)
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
  useEffect(load, [folderId, projectId, refreshKey]);

  // Clavier : Échap ne choisit plus rien, Suppr retire l'élément choisi, Ctrl+Z revient en arrière.
  const onKeyRef = useRef(null);
  onKeyRef.current = (e) => {
    if (e.key === 'Escape') {
      setSelected('page');
      return;
    }
    const field = e.target.closest?.('input, textarea, [contenteditable]');
    // Pendant qu'on écrit, ces touches agissent sur le texte.
    if (field && !(field.isContentEditable && !field.dataset.typed && e.key.toLowerCase() === 'z')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && (selected === 'logo' || selected.startsWith('block:'))) {
      e.preventDefault();
      remove(selected.replace('block:', ''), all);
    }
  };
  useEffect(() => {
    if (!customizing) return undefined;
    const onKey = (e) => onKeyRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [customizing]);

  // La barre d'outils suit la mise en forme réelle du texte choisi ; un élément disparu n'est plus choisi.
  useLayoutEffect(() => {
    if (!customizing || !selected.includes(':') || !paperRef.current) return;
    const el = paperRef.current.querySelector(`[data-pick="${CSS.escape(selected)}"]`);
    if (!el) setSelected('page');
    else if (selected.startsWith('text:')) {
      const next = readFormat(el);
      setFormat((old) => (old && Object.keys(next).every((k) => old[k] === next[k]) ? old : next));
    }
  });

  const paperStyle = useMemo(
    () => ({
      '--cr-brand': branding.brand,
      '--cr-accent': branding.accent,
      '--cr-soft': mixWithWhite(branding.brand, 0.9),
      // Fond très clair et texte plus foncé de la couleur d'accent (cadre « Retour attendu », liens).
      '--cr-accent-tint': mixWithWhite(branding.accent, 0.92),
      '--cr-accent-ink': mixWithBlack(branding.accent, 0.35),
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
  const projectMode = Boolean(projectId);
  const projectName = projectMode ? data.projects[0]?.name || '' : '';
  const brandingChanged = JSON.stringify(branding) !== JSON.stringify(savedBranding);
  const gone = (key) => isHidden(branding.hidden, key);
  // Le rapport sans les projets ni les tâches retirés (chiffres recomptés).
  const view = visibleReport(data, branding.hidden, projectId);

  async function finishCustomizing() {
    if (!brandingChanged) {
      setCustomizing(false);
      return;
    }
    setSavingBranding(true);
    try {
      const { styles, hidden, rewrites, ...rest } = brandingRef.current;
      // Le rapport du client voit tous les projets : on en profite pour oublier les tâches qui n'y sont plus.
      const layout = projectMode ? { styles, hidden, rewrites } : pruneLayout({ styles, hidden, rewrites }, data);
      const raw = await hierarchyService.saveClientBranding(folderId, { ...rest, layout });
      // Le serveur ne renvoie plus le logo (trajet deux fois plus léger) : on garde celui qu'on vient d'envoyer.
      const saved = toBranding({ ...raw, logo: 'logo' in raw ? raw.logo : raw.has_logo ? branding.logo : null });
      setSavedBranding(saved);
      setBranding(saved);
      setCustomizing(false);
      notifySuccess('Personnalisation enregistrée pour ce client');
      // Le logo est aussi la photo du client dans l'arborescence.
      if (saved.logo !== savedBranding.logo) onBrandingSaved?.();
    } catch (err) {
      notifyError(requestErrorMessage(err, 'La personnalisation n’a pas été enregistrée'));
    } finally {
      setSavingBranding(false);
    }
  }

  /** Clic (ou focus) dans le document : choisit le logo, un texte ou un cadre ; ailleurs, la page. */
  function pickInPaper(e) {
    // Pendant la personnalisation, un lien du rapport ne quitte pas la page.
    if (e.type === 'click' && e.target.closest('a')) e.preventDefault();
    const pick = e.target.closest('[data-pick]')?.dataset.pick;
    if (pick || e.type === 'click') setSelected(pick || 'page');
  }

  /** Choix dans la barre d'outils : montre l'élément concerné dans le document. */
  function selectFromToolbar(key) {
    setSelected(key);
    if (key !== 'logo') return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    paperRef.current?.querySelector('.cr-head')?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'nearest' });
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
      change(() => ({ logo }));
      if (clear) notifyInfo(cleared ? 'Fond du logo effacé automatiquement' : 'Aucun fond uni détecté : logo gardé tel quel');
    } catch {
      notifyError('Impossible de lire cette image');
    }
  }

  async function handleLogo(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!LOGO_FILE_TYPES.test(file.type)) {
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
    const pdfName = projectMode ? `Etat_du_projet_${clientName}_${projectName}` : `Etat_des_projets_${clientName}`;
    try {
      // PDF d'un client : chaque projet a ses propres pages, avec son en-tête et son pied de page.
      if (!projectMode && view.projects.length > 0) {
        const reports = await Promise.all(view.projects.map((p) => hierarchyService.getClientReport(folderId, p.id)));
        setExportReports(reports.map((r) => visibleReport(r, branding.hidden, r.projects[0]?.id)));
      }
      // Laisse React afficher l'en-tête et le pied de page avant la capture.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const html2pdf = await loadHtml2pdf();
      // Une feuille par projet dans le PDF d'un client, sinon la feuille affichée.
      const sheets = [...stageRef.current.querySelectorAll(':scope > .cr-paper')];
      let worker = html2pdf().set({
        margin: [0, 0, 0, 0],
        filename: `${pdfName.replace(/[^\p{L}\p{N}]+/gu, '_')}.pdf`,
        image: { type: 'jpeg', quality: 0.96 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        // Le pied de page n'est jamais coupé en deux.
        pagebreak: { mode: ['css', 'legacy'], avoid: ['.cr-avoid', '.cr-foot'] },
      });
      sheets.forEach((sheet, i) => {
        // Chaque feuille commence sur une nouvelle page.
        if (i > 0) worker = worker.get('pdf').then((pdf) => pdf.addPage());
        worker = worker
          .from(sheet)
          .toContainer()
          // « function » : html2pdf passe son état (copie de la feuille, taille de page) dans this.
          .then(function pinFooter() {
            pinFooterToPageBottom(this.prop.container, this.prop.pageSize.inner.px.height);
          })
          .toCanvas()
          .toPdf();
      });
      await worker.save();
    } catch (err) {
      console.error('Rapport client : PDF impossible', err);
      notifyError(pdfErrorMessage(err));
    } finally {
      setExporting(false);
      setExportReports(null);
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

  const editing = customizing && !exporting;
  // En personnalisation comme dans le PDF, le document est montré tel que le client le recevra.
  const plain = customizing || exporting;
  const defaults = { ...DEFAULT_TEXTS, waitingTitle: `En attente de ${clientName}` };
  // Texte fixe : sa version « projet » reprend ce que l'admin a écrit pour le client, sauf si elle a la sienne.
  const fixedText = (name, asProject) => {
    const key = (asProject && PROJECT_TEXT_KEYS[name]) || name;
    const original = (key !== name && branding.texts[name]) || defaults[key];
    return { key, original, value: branding.texts[key] || original };
  };
  // T('clé') : texte fixe affiché, modifiable en mode Personnaliser.
  const T = (name, asProject = projectMode) => {
    const { key, original, value } = fixedText(name, asProject);
    return <EditableText k={name} value={value} original={original} onChange={(v) => setText(key, v, original)} />;
  };
  const fixedNames = Object.keys(defaults).filter((name) => !name.startsWith('project'));
  const shownTexts = Object.fromEntries(fixedNames.map((name) => [name, fixedText(name, projectMode).value]));
  const describe = (key) => describeKey(key, shownTexts, data.projects);
  const edit = {
    editing,
    selected,
    layout: branding,
    describe,
    remove: (key) => remove(key),
    rewrite,
  };
  // Sur le tableau de bord d'un projet, seulement ce qui le concerne.
  const removed = (projectMode ? pruneLayout(branding, data).hidden.filter((k) => k !== `project:${projectId}`) : branding.hidden).map(
    (key) => ({ key, label: describe(key) })
  );
  const pickedKey = selected.includes(':') ? selected.slice(selected.indexOf(':') + 1) : null;
  const pickedGroup = pickedKey && groupOf(pickedKey);
  // Le même texte (titre d'une tâche, nom d'un projet) peut apparaître à plusieurs endroits : une seule réécriture.
  const rewriteKeyOf = (key) => {
    const [kind, id, part] = key.split(':');
    if (part === 'title') return `task:${id}:title`;
    if (kind === 'card' && part === 'name') return `project:${id}:name`;
    return projectMode && key.startsWith('kpi') ? `${key}:${projectId}` : key;
  };
  const pickedTextKey = pickedKey && (defaults[pickedKey] ? fixedText(pickedKey, projectMode).key : null);
  const canReset =
    selected.startsWith('text:') &&
    Boolean(
      branding.styles[pickedKey] ||
        (all && branding.styles[pickedGroup]) ||
        branding.rewrites[rewriteKeyOf(pickedKey)] ||
        (pickedTextKey && branding.texts[pickedTextKey])
    );

  function resetPicked() {
    change((b) => {
      const styles = { ...b.styles };
      const texts = { ...b.texts };
      const rewrites = { ...b.rewrites };
      delete styles[pickedKey];
      if (all) for (const k of Object.keys(styles)) if (k === pickedGroup || groupOf(k) === pickedGroup) delete styles[k];
      if (pickedTextKey) delete texts[pickedTextKey];
      delete rewrites[rewriteKeyOf(pickedKey)];
      return { styles, texts, rewrites };
    });
  }

  function restore(key) {
    const back = key === null ? new Set(removed.map((r) => r.key)) : new Set([key]);
    change((b) => ({ hidden: b.hidden.filter((k) => !back.has(k)) }));
  }

  function startCustomizing(first = 'page') {
    history.current = { past: [], future: [], tag: null, at: 0 };
    setTab('report');
    setSelected(first);
    setCustomizing(true);
  }
  const visibleTasks = projectFilter ? data.tasks.filter((t) => t.project_id === projectFilter) : data.tasks;
  const paperClass = [
    'cr-paper',
    plain && 'cr-paper--frame',
    editing && 'cr-paper--customizing',
    exporting && 'cr-paper--export',
  ]
    .filter(Boolean)
    .join(' ');

  // Morceaux du rapport ; asProject : version « tableau de bord d'un projet » (titres « État du projet »).
  function renderHeader(report, asProject) {
    const text = (name) => T(name, asProject);
    const names = report.projects.map((p) => rewritten(branding.rewrites, `project:${p.id}:name`, p.name)).join(' · ');
    return (
      <Block k="header" as="header" className="cr-head">
        {!gone('logo') && (
          <div className="cr-logo" data-pick="logo">
            <ReportLogo branding={branding} clientName={clientName} />
          </div>
        )}
        <p>{text('subtitle')}</p>
        <h1>{text('title')}</h1>
        <div className="cr-sub">
          <b>
            <Txt k="month" value={monthLabel(report.generated_on)} />
          </b>
          {names && !gone('month') && !gone('names') && ' · '}
          {names && <Txt k="names" value={names} max={400} />}
        </div>
      </Block>
    );
  }

  function renderBody(report, asProject) {
    const { kpis, projects, deadlines, waiting } = report;
    const text = (name) => T(name, asProject);
    // Un chiffre réécrit sur un projet ne change pas celui du client.
    const kpiKey = (name) => (asProject && projects[0] ? `${name}:${projects[0].id}` : name);
    const numbered = ['secProgress', 'secDates', 'secDetail'].filter((k) => !gone(k));
    const sectionTitle = (section, name, className = 'cr-sec') =>
      !gone(name) && (
        <div className={className}>
          <span className="cr-n">{String(numbered.indexOf(section) + 1).padStart(2, '0')}</span>
          <span className="cr-bar" />
          {text(name)}
        </div>
      );
    const projectOf = (task) => projects.find((p) => [...p.done, ...p.todo].some((t) => t.id === task.id));
    const nameKey = (task) => `project:${projectOf(task)?.id}:name`;
    // Sur son propre tableau de bord, un projet ne se retire pas.
    const Detail = asProject ? 'section' : Block;
    const shownDates = deadlines.filter((t) => !gone(`date:${t.id}`));
    const shownWaiting = waiting.filter((t) => !gone(`wait:${t.id}`));
    return (
      <div className="cr-body">
        <Block k="secOverview" className="cr-section">
          {!gone('overview') && <div className="cr-sec">{text('overview')}</div>}
          <div className="cr-kpis cr-avoid">
            <Block k="kpiDoneBox" className="cr-kpi cr-kpi--dark">
              <small>{text('kpiDone')}</small>
              <b>
                <Txt k="kpiDoneValue" textKey={kpiKey('kpiDoneValue')} value={kpis.done} />
              </b>
              <span>
                <Txt
                  k="kpiDoneSub"
                  textKey={kpiKey('kpiDoneSub')}
                  value={asProject ? '31 derniers jours' : `sur ${kpis.projects} projet${kpis.projects > 1 ? 's' : ''} · 31 derniers jours`}
                />
              </span>
            </Block>
            <Block k="kpiTodoBox" className="cr-kpi">
              <small>{text('kpiTodo')}</small>
              <b>
                <Txt k="kpiTodoValue" textKey={kpiKey('kpiTodoValue')} value={kpis.todo} />
              </b>
              <span>
                <Txt
                  k="kpiTodoSub"
                  textKey={kpiKey('kpiTodoSub')}
                  value={
                    (kpis.late > 0 ? `dont ${kpis.late} en retard` : 'aucune en retard') +
                    (kpis.waiting > 0 ? ` · ${kpis.waiting} en attente de votre retour` : '')
                  }
                />
              </span>
            </Block>
          </div>
        </Block>

        {projects.length === 0 ? (
          <p className="cr-empty">
            {data.projects.length > 0
              ? 'Aucun projet dans ce rapport.'
              : 'Aucun projet pour ce client. Ajoutez-en un depuis le menu ⋮ du client dans l’arborescence.'}
          </p>
        ) : (
          <>
            <Block k="secProgress" className="cr-section">
              {sectionTitle('secProgress', 'sec1')}
              <div className="cr-projects">
                {projects.map((p, i) => (
                  <Block
                    key={p.id}
                    k={asProject ? `card:${p.id}` : `project:${p.id}`}
                    className="cr-proj cr-avoid"
                    {...(customizing
                      ? {}
                      : {
                          as: 'button',
                          type: 'button',
                          onClick: () => onOpenProject?.(p),
                          disabled: p.list_ids.length === 0,
                          title: p.list_ids.length === 0 ? 'Aucune liste dans ce projet' : `Ouvrir ${p.name}`,
                        })}
                  >
                    <span className="cr-proj-name">
                      <span className="cr-num">{i + 1}</span>
                      <Txt k={`card:${p.id}:name`} textKey={`project:${p.id}:name`} value={p.name} />
                    </span>
                    <span className="cr-track">
                      <i style={{ width: `${p.percent}%` }} />
                    </span>
                    <span className="cr-legend">
                      <Txt k={`card:${p.id}:done`} className="cr-legend-done" lead={String(p.done.length)} value={`${p.done.length} fait${p.done.length > 1 ? 's' : ''}`} />
                      <Txt k={`card:${p.id}:todo`} className="cr-legend-todo" lead={String(p.todo.length)} value={`${p.todo.length} à faire`} />
                    </span>
                  </Block>
                ))}
              </div>
            </Block>

            <Block k="secDates" className="cr-section">
              {sectionTitle('secDates', 'sec2')}
              {shownDates.length === 0 ? (
                <p className="cr-empty">
                  <Txt k="noDates" value="Aucune échéance à venir." />
                </p>
              ) : (
                <div className="cr-dates cr-avoid">
                  {shownDates.map((t) => (
                    <Block key={t.id} k={`date:${t.id}`} className={`cr-date${t.late ? ' cr-date--late' : ''}`}>
                      <b>
                        <Txt k={`date:${t.id}:day`} value={shortDate(t.deadline)} />
                      </b>
                      <span>
                        <ReportTaskTitle task={t} exporting={plain} k={`date:${t.id}:title`} />
                      </span>
                      <small>
                        <Txt
                          k={`date:${t.id}:project`}
                          value={`${t.late ? 'En retard · ' : ''}${rewritten(branding.rewrites, nameKey(t), t.project)}`}
                        />
                      </small>
                    </Block>
                  ))}
                </div>
              )}
            </Block>

            <Block k="secDetail" className="cr-section">
              {projects.map((p, i) => (
                <Detail key={p.id} className="cr-detail cr-avoid" {...(asProject ? {} : { k: `project:${p.id}`, as: 'section', corner: false })}>
                  {/* Titre « 03 » dans le premier projet : le PDF ne le laisse pas seul en bas de page. */}
                  {i === 0 && sectionTitle('secDetail', 'sec3')}
                  <div className="cr-detail-head cr-avoid">
                    <span className="cr-big">{i + 1}</span>
                    <span className="cr-bar" />
                    <h3>
                      <Txt k={`project:${p.id}:name`} value={p.name} />
                    </h3>
                    <small>
                      <Txt
                        k={`project:${p.id}:count`}
                        value={`${p.done.length} fait${p.done.length > 1 ? 's' : ''} · ${p.todo.length} à faire`}
                      />
                    </small>
                    {!asProject && <RemoveButton k={`project:${p.id}`} />}
                    {!asProject && onOpenDashboard && !plain && (
                      <button
                        type="button"
                        className="cr-dash-link"
                        data-html2canvas-ignore="true"
                        onClick={() => onOpenDashboard(p)}
                        aria-label={`Ouvrir le tableau de bord du projet ${p.name}`}
                      >
                        Tableau de bord <IconArrowRight />
                      </button>
                    )}
                  </div>
                  {editingObjective === p.id && !customizing ? (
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
                    <Block k={`project:${p.id}:goal`} className="cr-goal cr-avoid">
                      <b>{text('goal')}</b>
                      <span>
                        <Txt k={`project:${p.id}:objective`} value={p.objective} max={500} />
                      </span>
                      {!customizing && (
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
                      )}
                    </Block>
                  ) : (
                    !plain && (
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
                  <ReportIndicators project={p} exporting={plain} onSaved={load} />
                  <ReportStatusBoxes project={p} T={text} exporting={plain} />
                  <ReportActionPlan project={p} title={text('plan')} exporting={plain} onSaved={load} />
                </Detail>
              ))}
            </Block>

            {shownWaiting.length > 0 && (
              <Block k="secWaiting" className="cr-wait cr-avoid">
                {!gone('waitingBadge') && (
                  <div className="cr-who">
                    <IconUser />
                    <small>{text('waitingBadge')}</small>
                  </div>
                )}
                <div className="cr-wait-body">
                  <b className="cr-wait-title">{text('waitingTitle')}</b>
                  <ul>
                    {shownWaiting.map((t) => (
                      <Block key={t.id} as="li" k={`wait:${t.id}`}>
                        <strong>
                          <ReportTaskTitle task={t} exporting={plain} k={`wait:${t.id}:title`} />
                        </strong>
                        {!gone(`wait:${t.id}:project`) && ' · '}
                        <Txt k={`wait:${t.id}:project`} textKey={nameKey(t)} value={t.project} />
                      </Block>
                    ))}
                  </ul>
                </div>
              </Block>
            )}
          </>
        )}
      </div>
    );
  }

  function renderFooter() {
    return (
      <Block k="footer" as="footer" className="cr-foot">
        <Block k="footLogo" className="cr-logo cr-logo--foot">
          <ReportLogo branding={branding} clientName={clientName} />
        </Block>
        <b className="cr-foot-text">
          <EditableText
            k="footerText"
            value={branding.footer}
            original=""
            onChange={(footer) => change(() => ({ footer }))}
            max={150}
            placeholder="Ajouter un texte"
          />
        </b>
        <i>
          <Txt k="clientName" value={clientName} />
        </i>
      </Block>
    );
  }

  return (
    <div className="cr">
      <div className="lists-content-header">
        <div>
          {projectMode && onBack && (
            <button type="button" className="lists-back cr-back" onClick={onBack}>
              <IconArrowLeft /> État des projets de {clientName}
            </button>
          )}
          <span className="lists-content-eyebrow">
            {data.client.space_name} › {projectMode ? `${clientName} › Projet` : 'Client'}
          </span>
          <h2 className="lists-content-title">{projectMode ? projectName : clientName}</h2>
        </div>
        <div className="lists-content-actions">
          {!customizing && (
            <>
              <button
                type="button"
                className="btn-outline"
                onClick={() => startCustomizing()}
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

      {customizing ? (
        <ReportToolbar
          selected={selected}
          onSelect={selectFromToolbar}
          branding={branding}
          onChange={(patch) => change(() => patch, Object.keys(patch).join())}
          text={format}
          label={pickedKey ? describe(pickedKey) : ''}
          groupLabel={pickedGroup ? describe(pickedGroup) : null}
          all={all}
          onAll={setAll}
          onFormat={(patch) => change((b) => ({ styles: patchStyle(b.styles, pickedKey, patch, all) }), `${selected}/${Object.keys(patch)[0]}`)}
          canReset={canReset}
          onReset={resetPicked}
          onRemove={() => remove(pickedKey, all)}
          removed={removed}
          onRestore={restore}
          canUndo={history.current.past.length > 0}
          canRedo={history.current.future.length > 0}
          onUndo={undo}
          onRedo={redo}
          autoClear={autoClear}
          onAutoClear={toggleAutoClear}
          onLogoFile={handleLogo}
          onLogoRemove={() => {
            setLogoSource(null);
            change(() => ({ logo: null }));
          }}
          saving={savingBranding}
          onCancel={cancelCustomizing}
          onSave={finishCustomizing}
        />
      ) : (
        <div className="cr-tabs" role="tablist" aria-label={projectMode ? 'Vues du projet' : 'Vues du client'}>
          <button type="button" role="tab" aria-selected={tab === 'report'} onClick={() => setTab('report')}>
            {projectMode ? 'État du projet' : 'État des projets'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'tasks'}
            onClick={() => setTab('tasks')}
          >
            Toutes les tâches <span className="cr-tab-count">{data.tasks.length}</span>
          </button>
        </div>
      )}

      {tab === 'report' && !plain && removed.length > 0 && (
        <p className="cr-removed-note">
          {removed.length} élément{removed.length > 1 ? 's' : ''} retiré{removed.length > 1 ? 's' : ''} de ce rapport ·{' '}
          <button type="button" onClick={() => startCustomizing('removed')}>
            Voir
          </button>
        </p>
      )}

      {tab === 'report' && (
        <ReportEditProvider value={edit}>
          <div className="cr-stage" ref={stageRef}>
            {exportReports ? (
              // PDF d'un client : une feuille par projet (en-tête, tableau de bord du projet, pied de page).
              exportReports.map((report, i) => (
                <article key={report.projects[0]?.id || i} className={paperClass} style={paperStyle}>
                  {renderHeader(report, true)}
                  {renderBody(report, true)}
                  {renderFooter()}
                </article>
              ))
            ) : (
              <article
                ref={paperRef}
                className={paperClass}
                style={paperStyle}
                data-selected={editing ? (pickedKey ? 'item' : selected) : undefined}
                onClick={editing ? pickInPaper : undefined}
                onFocus={editing ? pickInPaper : undefined}
              >
                {plain && renderHeader(view, projectMode)}
                {renderBody(view, projectMode)}
                {plain && renderFooter()}
              </article>
            )}
            {editing && (
              <ReportSelection
                stageRef={stageRef}
                paperRef={paperRef}
                selected={selected}
                label={selected === 'logo' ? describe('logo') : pickedKey ? describe(pickedKey) : ''}
                logoSize={branding.logo_size}
                onLogoSize={(size) => change(() => ({ logo_size: size }), 'logo_size')}
                onRemove={() => remove(pickedKey || selected, all)}
              />
            )}
          </div>
        </ReportEditProvider>
      )}

      {tab === 'tasks' && (
        <div className="cr-tasks">
          <div className="cr-tasks-bar">
            {!projectMode && (
              <label>
                Projet
                <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
                  <option value="">Tous les projets</option>
                  {data.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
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
                    const finished = FINISHED_STATUSES.includes(t.status);
                    const pill = STATUS_PILL[finished ? 'CONFIRMEE' : t.status];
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
                        <td>
                          {t.assigned_to_name || '—'}
                          {t.external_names && <span className="cr-external"> · {t.external_names} (externe)</span>}
                        </td>
                        <td>{shortDate(t.deadline) || '—'}</td>
                        <td>
                          <span className={`pill ${!finished && t.waiting_client ? 'cr-pill--wait' : pill?.className || ''}`}>
                            {finished ? 'Fait' : t.waiting_client ? 'En attente du client' : pill?.label || t.status}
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
