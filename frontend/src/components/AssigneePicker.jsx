import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { buildPickerGroups, initialsOf } from '../utils/assigneePicker';
import { IconChevronDown, IconPlus, IconSearch } from './icons';
import '../styles/assignee-picker.css';

const EMPTY_FORM = { full_name: '', company: '', phone: '', email: '' };

/**
 * Liste « Ajouter / transférer à… » avec recherche : l'équipe en haut, les externes en bas.
 * Si le nom tapé n'existe pas, « Créer l'externe » ouvre un petit formulaire sur place.
 * value : { kind: 'employee' | 'external', id, full_name } ou null.
 * onCreateExternal(fields) renvoie une promesse : le formulaire reste bloqué pendant l'envoi.
 */
export default function AssigneePicker({
  employees,
  externals,
  takenEmployeeIds,
  takenExternalIds,
  value,
  onChange,
  onCreateExternal,
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const nameRef = useRef(null);
  const listId = useId();

  const groups = useMemo(
    () => buildPickerGroups({ employees, externals, takenEmployeeIds, takenExternalIds, query }),
    [employees, externals, takenEmployeeIds, takenExternalIds, query]
  );
  const options = useMemo(() => {
    const list = [...groups.team, ...groups.externals];
    if (groups.canCreate) list.push({ kind: 'create', id: 'create', full_name: query.trim() });
    return list;
  }, [groups, query]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  useEffect(() => {
    if (form) nameRef.current?.focus();
  }, [form !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  function choose(option) {
    if (!option) return;
    if (option.kind === 'create') {
      setForm({ ...EMPTY_FORM, full_name: option.full_name });
      setQuery('');
      setOpen(false);
      return;
    }
    onChange({ kind: option.kind, id: option.id, full_name: option.full_name });
    setQuery('');
    setOpen(false);
  }

  function onInputChange(event) {
    if (value) onChange(null);
    setQuery(event.target.value);
    setOpen(true);
  }

  function onKeyDown(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) setOpen(true);
      else setActive((index) => Math.min(index + 1, options.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      choose(options[active]);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
    }
  }

  async function submitForm(event) {
    event.preventDefault();
    if (!form.full_name.trim() || saving) return;
    setSaving(true);
    try {
      await onCreateExternal(form);
      setForm(null);
      setQuery('');
    } catch {
      // Le parent affiche déjà l'erreur ; on garde le formulaire pour corriger.
    } finally {
      setSaving(false);
    }
  }

  const optionId = (option) => `${listId}-${option.kind}-${option.id}`;
  const activeOption = open ? options[active] : null;
  const renderOption = (option) => {
    const index = options.indexOf(option);
    const external = option.kind === 'external';
    return (
      <li
        key={optionId(option)}
        id={optionId(option)}
        role="option"
        aria-selected={index === active}
        className={`ap-option${index === active ? ' ap-option--active' : ''}`}
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => choose(option)}
        onMouseEnter={() => setActive(index)}
      >
        <span className={`ap-avatar${external ? ' ext-avatar' : ''}`} aria-hidden="true">
          {initialsOf(option.full_name) || '?'}
        </span>
        <span className="ap-option-text">
          <span className="ap-option-name">{option.full_name}</span>
          <span className="ap-option-meta">{option.meta}</span>
        </span>
      </li>
    );
  };

  return (
    <div className="ap" ref={rootRef}>
      <div className={`ap-field${open ? ' ap-field--open' : ''}`}>
        <IconSearch />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeOption ? optionId(activeOption) : undefined}
          aria-label="Choisir une personne de l’équipe ou un externe"
          placeholder="Ajouter / transférer à…"
          value={value ? value.full_name : query}
          onChange={onInputChange}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          autoComplete="off"
        />
        {value?.kind === 'external' && <span className="ext-badge">Externe</span>}
        <button
          type="button"
          className="ap-toggle"
          aria-label={open ? 'Fermer la liste' : 'Ouvrir la liste'}
          tabIndex={-1}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => {
            setOpen((current) => !current);
            inputRef.current?.focus();
          }}
        >
          <IconChevronDown />
        </button>
      </div>

      {open && (
        <ul className="ap-menu" role="listbox" id={listId} aria-label="Personnes">
          {groups.team.length > 0 && (
            <li className="ap-group" role="presentation">
              Équipe
            </li>
          )}
          {groups.team.map(renderOption)}
          {groups.externals.length > 0 && (
            <li className="ap-group" role="presentation">
              Externes
            </li>
          )}
          {groups.externals.map(renderOption)}
          {groups.canCreate && (
            <li
              id={optionId(options[options.length - 1])}
              role="option"
              aria-selected={active === options.length - 1}
              className={`ap-option ap-create${active === options.length - 1 ? ' ap-option--active' : ''}`}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => choose(options[options.length - 1])}
              onMouseEnter={() => setActive(options.length - 1)}
            >
              <IconPlus />
              <span className="ap-option-name">Créer l’externe «&nbsp;{query.trim()}&nbsp;»</span>
            </li>
          )}
          {options.length === 0 && (
            <li className="ap-empty" role="presentation">
              {query.trim().length < 2 ? 'Tapez au moins 2 lettres pour créer un externe.' : 'Personne ne correspond.'}
            </li>
          )}
        </ul>
      )}

      {form && (
        <form className="ap-form" onSubmit={submitForm}>
          <p className="ap-form-title">
            <span className="ap-avatar ext-avatar" aria-hidden="true">
              {initialsOf(form.full_name) || '+'}
            </span>
            Nouvel externe
          </p>
          <label className="ap-input ap-input--full">
            <span>
              Nom complet <span className="ap-req">*</span>
            </span>
            <input
              ref={nameRef}
              value={form.full_name}
              maxLength={120}
              required
              onChange={(event) => setForm({ ...form, full_name: event.target.value })}
            />
          </label>
          <label className="ap-input">
            <span>Société / client</span>
            <input
              value={form.company}
              maxLength={120}
              placeholder="ex. Studio Pixel"
              onChange={(event) => setForm({ ...form, company: event.target.value })}
            />
          </label>
          <label className="ap-input">
            <span>Téléphone</span>
            <input
              type="tel"
              value={form.phone}
              maxLength={40}
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
            />
          </label>
          <label className="ap-input ap-input--full">
            <span>E-mail</span>
            <input
              type="email"
              value={form.email}
              maxLength={160}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          </label>
          <div className="ap-form-actions">
            <button type="button" className="btn-outline" onClick={() => setForm(null)} disabled={saving}>
              Annuler
            </button>
            <button type="submit" className="btn-primary" disabled={saving || !form.full_name.trim()}>
              {saving ? 'Création…' : 'Créer et ajouter'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
