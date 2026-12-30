import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import DayLane from './DayLane';
import HoverTips from './HoverTips';
import RunningClock from './RunningClock';
import { formatSpan } from '../../utils/employeePanel';
import { axisPercent, buildAxis, edgeShift, formatHour } from '../../utils/teamDay';

const PREVIEW = 5;

/** La journée d'une personne : son temps de chrono, sa frise, et le détail de ses chronos. */
function EmployeeDayView({ person, day, now, summary }) {
  const location = useLocation();
  const [showAll, setShowAll] = useState(false);
  const axis = useMemo(() => buildAxis({ ...day, employees: [person] }, now), [day, person, now]);
  const { sessions, entries, connectedSeconds, timerSeconds } = summary;
  const shown = showAll ? entries : entries.slice(0, PREVIEW);

  return (
    <section className="epan-day" aria-labelledby="epan-day-title">
      <h3 id="epan-day-title">Temps de chrono</h3>
      <p className="epan-total">
        {formatSpan(timerSeconds)}{' '}
        <small>{connectedSeconds > 0 ? `sur ${formatSpan(connectedSeconds)} de connexion` : 'aucune connexion'}</small>
      </p>
      <HoverTips className="epan-lane">
        <DayLane axis={axis} now={now} sessions={sessions} entries={person.entries} />
      </HoverTips>
      <div className="epan-axis" aria-hidden="true">
        {axis.ticks.map((tick) => {
          const left = axisPercent(axis, tick);
          return (
            <span key={tick} style={{ left: `${left}%`, transform: `translateX(${edgeShift(left)})` }}>
              {new Date(tick).getHours()}h
            </span>
          );
        })}
      </div>
      {entries.length === 0 ? (
        <p className="epan-muted">Aucun chrono lancé aujourd’hui.</p>
      ) : (
        <ul className="epan-entries">
          {shown.map((entry) => (
            <li key={entry.id}>
              <span className="epan-entry-hours">
                {entry.running ? `Depuis ${formatHour(entry.start)}` : `${formatHour(entry.start)} – ${formatHour(entry.end)}`}
              </span>
              <Link to={`/tasks/${entry.taskId}`} state={{ backgroundLocation: location }} className="epan-entry-title">
                {entry.title}
              </Link>
              {entry.running ? (
                <RunningClock start={entry.start} />
              ) : (
                <span className="epan-row-info">{formatSpan((entry.end - entry.start) / 1000)}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {!showAll && entries.length > PREVIEW && (
        <button type="button" className="epan-link epan-more" onClick={() => setShowAll(true)}>
          Voir les {entries.length - PREVIEW} autres
        </button>
      )}
    </section>
  );
}

export default EmployeeDayView;
