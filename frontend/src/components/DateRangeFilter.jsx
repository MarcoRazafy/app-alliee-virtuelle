import { IconX } from './icons';

export default function DateRangeFilter({ label, from, to, onChange }) {
  const active = Boolean(from || to);
  return (
    <div className={`filter-date-range${active ? ' filter-date-range--active' : ''}`} role="group" aria-label={`${label} : période personnalisée`}>
      <span className="filter-date-range-label">{label}</span>
      <input
        type="date"
        className="filter-date-input"
        value={from}
        max={to || undefined}
        onChange={(event) => onChange({ from: event.target.value, to })}
        aria-label={`${label} : du`}
      />
      <span className="filter-date-range-sep" aria-hidden="true">
        →
      </span>
      <input
        type="date"
        className="filter-date-input"
        value={to}
        min={from || undefined}
        onChange={(event) => onChange({ from, to: event.target.value })}
        aria-label={`${label} : au`}
      />
      {active && (
        <button type="button" className="filter-date-clear" onClick={() => onChange({ from: '', to: '' })} aria-label="Effacer la période">
          <IconX />
        </button>
      )}
    </div>
  );
}
