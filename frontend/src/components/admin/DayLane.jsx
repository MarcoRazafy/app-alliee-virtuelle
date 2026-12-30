import { Link, useLocation } from 'react-router-dom';
import { axisPercent, formatHour, placeBar } from '../../utils/teamDay';

/** La frise d'une personne : ses connexions en fond, ses chronos par-dessus, et l'heure actuelle. */
function DayLane({ axis, now, sessions, entries }) {
  const location = useLocation();

  return (
    <div className="tday-lane">
      {axis.ticks.map((tick) => (
        <span key={tick} className="tday-grid" style={{ left: `${axisPercent(axis, tick)}%` }} />
      ))}
      {sessions.map((session) => {
        const { left, width } = placeBar(axis, session.start, session.end);
        const end = session.live ? 'maintenant' : formatHour(session.end);
        return (
          <span
            key={session.start}
            className="tday-session"
            style={{ left: `${left}%`, width: `${width}%` }}
            data-tip={`Connecté de ${formatHour(session.start)} à ${end}`}
          />
        );
      })}
      {entries.map((entry) => {
        const start = new Date(entry.start).getTime();
        const { left, width } = placeBar(axis, start, entry.end ? new Date(entry.end).getTime() : now);
        const hours = `${formatHour(start)} à ${entry.end ? formatHour(entry.end) : 'maintenant'}`;
        return (
          <Link
            key={entry.id}
            to={`/tasks/${entry.task_id}`}
            state={{ backgroundLocation: location }}
            className="tday-block"
            style={{ left: `${left}%`, width: `${width}%` }}
            data-tip={`${entry.task_title}\u00a0· ${hours}`}
            aria-label={`${entry.task_title}, ${hours}`}
          >
            <span>{entry.task_title}</span>
          </Link>
        );
      })}
      <span className="tday-now" style={{ left: `${axisPercent(axis, now)}%` }} />
    </div>
  );
}

export default DayLane;
