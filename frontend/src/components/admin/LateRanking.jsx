import { Link } from 'react-router-dom';
import { rankLate } from '../../utils/teamDay';

const HIGHLIGHTED = 3;

/** Qui a du retard : une barre par personne, les premiers en rouge. */
function LateRanking({ rows, total, onOpenEmployee }) {
  const { top, max, others } = rankLate(rows);

  return (
    <section className="tday-panel" aria-labelledby="tday-late-title">
      <div className="tday-head">
        <h2 id="tday-late-title">Qui a du retard</h2>
        {total > 0 && (
          <Link to="/admin/late" className="app-link">
            {total === 1 ? 'Voir la tâche' : `Voir les ${total}`}
          </Link>
        )}
      </div>
      {top.length === 0 ? (
        <div className="tday-empty tday-empty--padded">Aucune tâche en retard.</div>
      ) : (
        <ul className="tday-rank">
          {top.map((row, index) => (
            <li key={row.id}>
              <button
                type="button"
                className={`tday-rank-row${index < HIGHLIGHTED ? ' tday-rank-row--top' : ''}`}
                onClick={() => onOpenEmployee(row.id)}
                title={row.full_name}
                aria-label={`${row.full_name} : ${row.count} ${row.count > 1 ? 'tâches' : 'tâche'} en retard`}
              >
                <span className="tday-rank-name">{row.full_name}</span>
                <span className="tday-rank-track">
                  <i style={{ width: `${(row.count / max) * 100}%` }} />
                </span>
                <span className="tday-rank-count">{row.count}</span>
              </button>
            </li>
          ))}
          {others && (
            <li className="tday-rank-others">
              <span>{others.people} autres personnes</span>
              <span className="tday-rank-count">{others.count}</span>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

export default LateRanking;
