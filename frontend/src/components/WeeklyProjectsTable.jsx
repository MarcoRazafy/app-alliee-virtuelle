import { useCallback, useEffect, useMemo, useState } from 'react';
import * as statsService from '../services/statsService';
import { formatDurationShort } from '../utils/formatters';
import { businessDayNow } from '../utils/businessDay';
import { matchesTerms } from '../utils/textSearch';
import { notifyError } from '../utils/toast';
import { IconChevronLeft, IconChevronRight, IconClock, IconFolder, IconSearch } from './icons';
import '../styles/weekly-connections.css';

function shiftDate(dateString, days) {
  const [y, m, d] = String(dateString).split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseLocal(dateString) {
  const [y, m, d] = String(dateString).split('-').map(Number);
  return new Date(y, m - 1, d);
}

function dayHeader(dateString) {
  const date = parseLocal(dateString);
  const weekday = date.toLocaleDateString('fr-FR', { weekday: 'short' });
  const rest = date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return { weekday: weekday.charAt(0).toUpperCase() + weekday.slice(1), rest };
}

function rangeLabel(days) {
  if (!days || days.length === 0) return '';
  const first = parseLocal(days[0]);
  const last = parseLocal(days[days.length - 1]);
  const opts = { day: 'numeric', month: 'short' };
  const sameYear = first.getFullYear() === last.getFullYear();
  const end = last.toLocaleDateString('fr-FR', sameYear ? opts : { ...opts, year: 'numeric' });
  return `${first.toLocaleDateString('fr-FR', opts)} – ${end}`;
}

const duration = (seconds) => (seconds > 0 ? formatDurationShort(seconds) : <span className="wkc-zero">0h</span>);

export default function WeeklyProjectsTable({ initialWeek, onOpenProject, title = 'Temps par projet', emptyLabel = 'Aucun projet.' }) {
  const [weekStart, setWeekStart] = useState(initialWeek || businessDayNow());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const load = useCallback(async (dateInWeek) => {
    setLoading(true);
    try {
      const result = await statsService.getWeeklyProjects(dateInWeek);
      setData(result);
      setWeekStart(result.week_start_date);
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de charger le temps par projet');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(initialWeek || businessDayNow());
  }, [load, initialWeek]);

  const days = data?.days || [];
  const today = businessDayNow();
  const isCurrentWeek = days.includes(today);
  const projects = useMemo(
    () => (data?.projects || []).filter((project) => matchesTerms(project.path.join(' › '), search)),
    [data, search]
  );
  const dayTotals = useMemo(
    () => Object.fromEntries(days.map((day) => [day, projects.reduce((sum, p) => sum + (p.by_day?.[day] || 0), 0)])),
    [days, projects]
  );
  const weekTotal = projects.reduce((sum, p) => sum + (p.total_seconds || 0), 0);

  return (
    <section className="astat-panel wkc-panel">
      <header className="wkc-head">
        <div>
          <p className="astat-panel-eyebrow">Détail</p>
          <h2>{title}</h2>
        </div>

        <div className="wkc-nav">
          <button type="button" className="wkc-nav-btn" onClick={() => load(shiftDate(weekStart, -7))} aria-label="Semaine précédente" title="Semaine précédente">
            <IconChevronLeft />
          </button>
          <span className="wkc-nav-label">{rangeLabel(days)}</span>
          <button type="button" className="wkc-nav-btn" onClick={() => load(shiftDate(weekStart, 7))} aria-label="Semaine suivante" title="Semaine suivante">
            <IconChevronRight />
          </button>
          <label className="wkc-jump" title="Aller à une semaine">
            <input
              type="date"
              value={weekStart}
              onChange={(e) => e.target.value && load(e.target.value)}
              aria-label="Aller à la semaine contenant cette date"
            />
          </label>
          <button type="button" className="wkc-today-btn" onClick={() => load(businessDayNow())} disabled={isCurrentWeek}>
            Cette semaine
          </button>
        </div>
      </header>

      <label className="wkc-search">
        <IconSearch />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher un projet, un client, un espace…"
          aria-label="Rechercher un projet"
        />
      </label>

      <div className="wkc-scroll">
        <table className="wkc-table">
          <thead>
            <tr>
              <th className="wkc-th-name">Projets ({projects.length})</th>
              {days.map((day) => {
                const { weekday, rest } = dayHeader(day);
                return (
                  <th key={day} className={`wkc-th-day${day === today ? ' wkc-th-day--today' : ''}`}>
                    <span className="wkc-th-weekday">{weekday}</span>
                    <span className="wkc-th-date">{rest}</span>
                  </th>
                );
              })}
              <th className="wkc-th-total">Total</th>
            </tr>
          </thead>

          <tbody>
            {projects.length === 0 ? (
              <tr>
                <td colSpan={days.length + 2} className="wkc-empty">
                  {loading ? 'Chargement…' : search.trim() ? `Aucun projet ne correspond à « ${search.trim()} ».` : emptyLabel}
                </td>
              </tr>
            ) : (
              projects.map((project) => (
                <tr key={project.id}>
                  <th scope="row" className="wkc-td-name">
                    <button
                      type="button"
                      className="wkc-person-btn wkc-project-btn"
                      onClick={() => onOpenProject?.(project, weekStart)}
                      title={`Voir le relevé de temps du projet ${project.name}`}
                    >
                      <span className="wkc-avatar wkc-avatar--project">
                        <IconFolder />
                      </span>
                      <span className="wkc-project-text">
                        {project.path.length > 1 && (
                          <span className="wkc-project-path">{project.path.slice(0, -1).join(' › ')}</span>
                        )}
                        <span className="wkc-project-name">{project.name}</span>
                      </span>
                    </button>
                  </th>
                  {days.map((day) => {
                    const seconds = project.by_day?.[day] || 0;
                    return (
                      <td
                        key={day}
                        className={`wkc-cell${seconds > 0 ? ' wkc-cell--filled' : ''}${day === today ? ' wkc-cell--today' : ''}`}
                      >
                        {duration(seconds)}
                      </td>
                    );
                  })}
                  <td className="wkc-cell wkc-cell--total">{duration(project.total_seconds)}</td>
                </tr>
              ))
            )}
          </tbody>

          {projects.length > 1 && (
            <tfoot>
              <tr>
                <th scope="row" className="wkc-td-name wkc-foot-label">
                  <IconClock /> Total{search.trim() ? ' affiché' : ''}
                </th>
                {days.map((day) => (
                  <td key={day} className="wkc-cell wkc-foot-cell">
                    {duration(dayTotals[day])}
                  </td>
                ))}
                <td className="wkc-cell wkc-foot-cell wkc-cell--total">{duration(weekTotal)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
}
