import { useState } from 'react';
import * as hierarchyService from '../../services/hierarchyService';
import { notifyError } from '../../utils/toast';
import { IconLightbulb, IconPencil } from '../icons';
import { Block, Txt, useReportEdit } from './ReportEdit';

const MAX_LENGTH = 2000;
const PLACEHOLDER = 'Ex. :\n1. Valider la maquette d’ici vendredi\n2. Lancer la campagne e-mail le 15 janvier';

/**
 * « Plan d'action proposé » en bas du détail d'un projet du rapport client.
 * L'admin l'écrit à la main ; les retours à la ligne sont gardés tels quels.
 */
function ReportActionPlan({ project, title, exporting, onSaved }) {
  const text = project.action_plan || '';
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const { gone } = useReportEdit();

  async function save(e) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await hierarchyService.saveProjectActionPlan(project.id, draft, project.kind);
      setDraft(null);
      onSaved?.();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible d’enregistrer le plan d’action');
    } finally {
      setSaving(false);
    }
  }

  if (draft !== null) {
    const fieldId = `cr-plan-${project.id}`;
    return (
      <form className="cr-plan-form" data-html2canvas-ignore="true" onSubmit={save}>
        <label htmlFor={fieldId}>Plan d’action proposé</label>
        <textarea
          id={fieldId}
          value={draft}
          maxLength={MAX_LENGTH}
          rows={5}
          placeholder={PLACEHOLDER}
          autoFocus
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setDraft(null);
            else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save(e);
          }}
        />
        <div className="cr-plan-actions">
          <span className="cr-plan-count">
            {draft.length} / {MAX_LENGTH}
          </span>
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

  if (!text) {
    if (exporting) return null;
    return (
      <button type="button" className="cr-goal-add cr-plan-add" data-html2canvas-ignore="true" onClick={() => setDraft('')}>
        + Ajouter un plan d’action proposé
      </button>
    );
  }

  return (
    <div className="cr-plan-wrap">
      <Block k={`project:${project.id}:planbox`} className="cr-plan cr-avoid">
        {!gone('plan') && (
          <h6>
            <IconLightbulb />
            <span>{title}</span>
          </h6>
        )}
        <p className="cr-plan-text">
          <Txt k={`project:${project.id}:plan`} value={text} multiline max={2000} />
        </p>
      </Block>
      {!exporting && !gone(`project:${project.id}:planbox`) && (
        <button
          type="button"
          className="cr-ind-edit"
          data-html2canvas-ignore="true"
          onClick={() => setDraft(text)}
          aria-label={`Modifier le plan d’action de ${project.name}`}
        >
          <IconPencil />
          Modifier le plan d’action
        </button>
      )}
    </div>
  );
}

export default ReportActionPlan;
