import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import DayAvatar from './DayAvatar';
import DayLane from './DayLane';
import HoverTips from './HoverTips';
import useElementWidth from '../../hooks/useElementWidth';
import { IconChevronDown, IconRefresh } from '../icons';
import { axisPercent, buildAxis, edgeShift, formatHour, mergeSessions, roleOf, splitTeam } from '../../utils/teamDay';

const AWAY_PREVIEW = 8;
// En dessous de cet écart, l'heure de l'axe passerait sous l'étiquette de l'heure actuelle.
const NOW_LABEL_SPACE = 42;

function EmployeeRow({ employee, axis, now, avatarUrl, onOpen }) {
  const sessions = mergeSessions(employee.sessions, now);
  const connected = sessions.map(
    (session) => `de ${formatHour(session.start)} à ${session.live ? 'maintenant' : formatHour(session.end)}`
  );

  return (
    <li className="tday-row">
      <button type="button" className="tday-who" onClick={() => onOpen(employee.id)}>
        <DayAvatar name={employee.full_name} online={employee.is_connected} url={avatarUrl} />
        <span className="tday-who-text">
          <span className="tday-name">{employee.full_name}</span>
          <span className="tday-role">{roleOf(employee)}</span>
          <span className="tday-sr">
            {employee.is_connected ? 'Connecté en ce moment. ' : ''}
            {connected.length > 0 ? `Connexion ${connected.join(', ')}.` : ''}
          </span>
        </span>
      </button>
      <DayLane axis={axis} now={now} sessions={sessions} entries={employee.entries} />
    </li>
  );
}

function AwayTeam({ employees, avatarUrls, onOpen }) {
  const [open, setOpen] = useState(false);
  const count = employees.length;
  const hidden = count - AWAY_PREVIEW;

  return (
    <div className="tday-away">
      <button type="button" className="tday-away-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span>{count === 1 ? '1 pas encore connecté' : `${count} pas encore connectés`}</span>
        {!open && (
          <span className="tday-stack" aria-hidden="true">
            {employees.slice(0, AWAY_PREVIEW).map((employee) => (
              <DayAvatar key={employee.id} name={employee.full_name} url={avatarUrls[employee.id]} />
            ))}
            {hidden > 0 && <span className="tday-avatar">+{hidden}</span>}
          </span>
        )}
        <IconChevronDown className={`tday-chevron${open ? ' tday-chevron--open' : ''}`} />
      </button>
      {open && (
        <ul className="tday-away-list">
          {employees.map((employee) => (
            <li key={employee.id}>
              <button type="button" className="tday-who" onClick={() => onOpen(employee.id)}>
                <DayAvatar name={employee.full_name} url={avatarUrls[employee.id]} />
                <span className="tday-who-text">
                  <span className="tday-name">{employee.full_name}</span>
                  <span className="tday-role">{roleOf(employee)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TeamDayTimeline({ day, now, avatarUrls, stale, refreshing, onRefresh, onOpenEmployee }) {
  const [axisRef, axisWidth] = useElementWidth(700);
  const axis = useMemo(() => buildAxis(day, now), [day, now]);
  const { present, away } = useMemo(() => splitTeam(day.employees), [day.employees]);
  const nowPercent = axisPercent(axis, now);
  const hasEntries = present.some((employee) => employee.entries.length > 0);

  return (
    <section className="tday-panel" aria-labelledby="tday-title">
      <div className="tday-head">
        <h2 id="tday-title">La journée de l’équipe</h2>
        <div className="tday-legend">
          <span>
            <i className="tday-key tday-key--session" />
            Connecté
          </span>
          <span>
            <i className="tday-key tday-key--block" />
            Chrono sur une tâche
          </span>
        </div>
        <div className="tday-live">
          <span className={`tday-live-text${stale ? ' tday-live-text--stale' : ''}`}>
            {stale ? 'Dernière mise à jour' : 'En direct'} · {formatHour(now)}
          </span>
          <button
            type="button"
            className="tday-refresh"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label="Actualiser la journée de l’équipe"
            title="Actualiser"
          >
            {refreshing ? <span className="btn-spinner btn-spinner--dark" /> : <IconRefresh />}
          </button>
        </div>
      </div>

      <HoverTips className="tday-body">
        {present.length > 0 && (
          <>
            <div className="tday-axis" aria-hidden="true">
              <div ref={axisRef} className="tday-axis-line">
                {axis.ticks.map((tick) => {
                  const left = axisPercent(axis, tick);
                  if ((Math.abs(left - nowPercent) / 100) * axisWidth < NOW_LABEL_SPACE) return null;
                  return (
                    <span key={tick} style={{ left: `${left}%`, transform: `translateX(${edgeShift(left)})` }}>
                      {new Date(tick).getHours()}h
                    </span>
                  );
                })}
                <span
                  className="tday-now-label"
                  style={{ left: `${nowPercent}%`, transform: `translateX(${edgeShift(nowPercent)})` }}
                >
                  {formatHour(now)}
                </span>
              </div>
            </div>
            <ul className="tday-rows">
              {present.map((employee) => (
                <EmployeeRow
                  key={employee.id}
                  employee={employee}
                  axis={axis}
                  now={now}
                  avatarUrl={avatarUrls[employee.id]}
                  onOpen={onOpenEmployee}
                />
              ))}
            </ul>
          </>
        )}
        {!hasEntries && (
          <div className="tday-empty">
            <span>Personne n’a encore lancé de chrono aujourd’hui.</span>
            <Link to="/admin/daily" className="btn-outline">
              Voir les To Do
            </Link>
          </div>
        )}
        {away.length > 0 && <AwayTeam employees={away} avatarUrls={avatarUrls} onOpen={onOpenEmployee} />}
      </HoverTips>
    </section>
  );
}

export default TeamDayTimeline;
