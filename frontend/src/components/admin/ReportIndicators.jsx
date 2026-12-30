import { useEffect, useRef, useState } from 'react';
import * as hierarchyService from '../../services/hierarchyService';
import { notifyError } from '../../utils/toast';
import { IconPencil } from '../icons';
import { rowCode } from '../../utils/reportLayout';
import { Block, RemoveButton, Txt, useReportEdit } from './ReportEdit';

const MAX_ROWS = 20;
let rowKey = 0;
const newRow = (row = {}) => ({ key: ++rowKey, label: row.label || '', done: row.done || '', target: row.target || '' });

/**
 * Tableau « Indicateurs » sous l'objectif d'un projet du rapport client.
 * La ligne d'en-tête (Indicateur / Réalisé / Cible) est fixe ; les lignes sont saisies à la main.
 */
function ReportIndicators({ project, exporting, onSaved }) {
  const rows = project.indicators || [];
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const focusKey = useRef(null);
  const formRef = useRef(null);
  const { gone } = useReportEdit();
  const prefix = `project:${project.id}:`;

  useEffect(() => {
    if (!draft || focusKey.current === null) return;
    formRef.current?.querySelector(`[data-row="${focusKey.current}"] input`)?.focus();
    focusKey.current = null;
  }, [draft]);

  function start() {
    const initial = rows.length ? rows.map(newRow) : [newRow()];
    focusKey.current = initial[0].key;
    setDraft(initial);
  }

  function setCell(key, field, value) {
    setDraft((d) => d.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
  }

  function addRow() {
    const row = newRow();
    focusKey.current = row.key;
    setDraft((d) => [...d, row]);
  }

  async function save(e) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const indicators = draft.map(({ label, done, target }) => ({ label, done, target }));
      await hierarchyService.saveProjectIndicators(project.id, indicators, project.kind);
      setDraft(null);
      onSaved?.();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible d’enregistrer les indicateurs');
    } finally {
      setSaving(false);
    }
  }

  if (draft) {
    return (
      <form ref={formRef} className="cr-ind-form" data-html2canvas-ignore="true" onSubmit={save}>
        <div className="cr-ind-row cr-ind-row--head" aria-hidden="true">
          <span>Indicateur</span>
          <span>Réalisé</span>
          <span>Cible</span>
        </div>
        {draft.map((r, i) => (
          <div key={r.key} className="cr-ind-row" data-row={r.key}>
            <input
              className="cr-ind-label"
              value={r.label}
              maxLength={120}
              placeholder="Ex. 1. Résultat final (Ventes)"
              aria-label={`Indicateur, ligne ${i + 1}`}
              onChange={(e) => setCell(r.key, 'label', e.target.value)}
            />
            <div className="cr-ind-cell">
              {/* Légende visible seulement sur mobile, où la ligne d'en-tête est masquée. */}
              <span className="cr-ind-cap" aria-hidden="true">Réalisé</span>
              <input
                value={r.done}
                maxLength={60}
                placeholder="Ex. 8 ventes"
                aria-label={`Réalisé, ligne ${i + 1}`}
                onChange={(e) => setCell(r.key, 'done', e.target.value)}
              />
            </div>
            <div className="cr-ind-cell">
              <span className="cr-ind-cap" aria-hidden="true">Cible</span>
              <input
                value={r.target}
                maxLength={60}
                placeholder="Ex. 12 ventes"
                aria-label={`Cible, ligne ${i + 1}`}
                onChange={(e) => setCell(r.key, 'target', e.target.value)}
              />
            </div>
            <button
              type="button"
              className="cr-ind-remove"
              onClick={() => setDraft((d) => d.filter((x) => x.key !== r.key))}
              aria-label={`Supprimer la ligne ${i + 1}`}
              title="Supprimer la ligne"
            >
              ×
            </button>
          </div>
        ))}
        {draft.length < MAX_ROWS && (
          <button type="button" className="cr-ind-addrow" onClick={addRow}>
            + Ajouter une ligne
          </button>
        )}
        <div className="cr-ind-actions">
          <button type="button" className="btn-outline" onClick={() => setDraft(null)}>
            Annuler
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    );
  }

  // Lignes toutes retirées une à une : le tableau vide ne reste pas.
  if (rows.length > 0 && rows.every((r) => gone(`${prefix}ind-${rowCode(r.label)}`))) return null;
  if (rows.length === 0) {
    if (exporting) return null;
    return (
      <button type="button" className="cr-goal-add" data-html2canvas-ignore="true" onClick={start}>
        + Ajouter un tableau d’indicateurs
      </button>
    );
  }

  return (
    <Block k={`${prefix}indicators`} className="cr-ind cr-avoid">
      <table className="cr-ind-table">
        <thead>
          <tr>
            <th scope="col">
              <Txt k="indLabel" value="Indicateur" />
            </th>
            <th scope="col">
              <Txt k="indDone" value="Réalisé" />
            </th>
            <th scope="col">
              <Txt k="indTarget" value="Cible" />
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const key = `${prefix}ind-${rowCode(r.label)}`;
            return (
              <Block key={i} k={key} as="tr" corner={false}>
                <th scope="row">
                  <Txt k={`${key}-label`} value={r.label} />
                </th>
                <td>{r.done && <Txt k={`${key}-done`} value={r.done} />}</td>
                <td>
                  {r.target && <Txt k={`${key}-target`} value={r.target} />}
                  <RemoveButton k={key} />
                </td>
              </Block>
            );
          })}
        </tbody>
      </table>
      {!exporting && (
        <button
          type="button"
          className="cr-ind-edit"
          data-html2canvas-ignore="true"
          onClick={start}
          aria-label={`Modifier les indicateurs de ${project.name}`}
        >
          <IconPencil />
          Modifier les indicateurs
        </button>
      )}
    </Block>
  );
}

export default ReportIndicators;
