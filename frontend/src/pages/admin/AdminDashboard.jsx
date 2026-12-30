import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import * as dashboardService from '../../services/dashboardService';
import * as avatarService from '../../services/avatarService';
import { getSocket } from '../../services/socket';
import AnimatedNumber from '../../components/AnimatedNumber';
import EmployeeDetailPanel from '../../components/admin/EmployeeDetailPanel';
import LateRanking from '../../components/admin/LateRanking';
import TeamDayTimeline from '../../components/admin/TeamDayTimeline';
import TeamHoursChart from '../../components/admin/TeamHoursChart';
import { PageSkeleton } from '../../components/Skeleton';
import { IconAlert, IconChevronRight, IconPlus } from '../../components/icons';
import { notifyError } from '../../utils/toast';
import '../../styles/admin.css';
import '../../styles/admin-day.css';

const POLL_MS = 30000;
const LOAD_ERROR = 'Impossible de charger le tableau de bord';

const plural = (count, one, many) => (count > 1 ? many : one);

/** Les photos des employés, téléchargées une seule fois chacune. */
function useAvatarUrls(employees) {
  const [urls, setUrls] = useState({});
  const cacheRef = useRef(new Map());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const cache = cacheRef.current;
    return () => {
      mountedRef.current = false;
      cache.forEach((url) => url && URL.revokeObjectURL(url));
      cache.clear();
    };
  }, []);

  useEffect(() => {
    const cache = cacheRef.current;
    const missing = (employees || []).filter((employee) => employee.has_avatar && !cache.has(employee.id));
    missing.forEach((employee) => cache.set(employee.id, null));
    missing.forEach(async (employee) => {
      try {
        const url = URL.createObjectURL(await avatarService.getUserAvatarBlob(employee.id));
        if (!mountedRef.current) {
          URL.revokeObjectURL(url);
          return;
        }
        cache.set(employee.id, url);
        setUrls((current) => ({ ...current, [employee.id]: url }));
      } catch {
        cache.delete(employee.id);
      }
    });
  }, [employees]);

  return urls;
}

function AdminDashboard() {
  const location = useLocation();
  const [day, setDay] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(null);
  const avatarUrls = useAvatarUrls(day?.employees);
  const requestRef = useRef({ running: false, again: false });

  // Plusieurs signaux peuvent arriver en même temps : une seule demande à la fois, puis une dernière si besoin.
  const load = useCallback(async () => {
    const request = requestRef.current;
    if (request.running) {
      request.again = true;
      return true;
    }
    request.running = true;
    let ok = true;
    do {
      request.again = false;
      try {
        // eslint-disable-next-line no-await-in-loop
        const payload = await dashboardService.getTeamDay();
        setDay(payload);
        setNow(Date.now());
        setFailed(false);
        ok = true;
      } catch (err) {
        ok = Boolean(err.isAuthError);
        if (!ok) setFailed(true);
      }
    } while (request.again);
    request.running = false;
    return ok;
  }, []);

  async function refresh() {
    setRefreshing(true);
    const ok = await load();
    setRefreshing(false);
    if (!ok) notifyError(LOAD_ERROR);
  }

  useEffect(() => {
    load();
    const poll = setInterval(load, POLL_MS);
    const socket = getSocket();
    window.addEventListener('tasks:changed', load);
    socket.on('notification:new', load);
    socket.on('presence:update', load);
    return () => {
      clearInterval(poll);
      window.removeEventListener('tasks:changed', load);
      socket.off('notification:new', load);
      socket.off('presence:update', load);
    };
  }, [load]);

  const closeEmployee = useCallback(() => setSelectedEmployeeId(null), []);

  if (!day) {
    if (!failed) return <PageSkeleton variant="dashboard" />;
    return (
      <div className="tday-panel tday-error" role="alert">
        <p>{LOAD_ERROR}. Vérifiez la connexion, puis réessayez.</p>
        <button type="button" className="btn-outline" onClick={refresh} disabled={refreshing}>
          Réessayer
        </button>
      </div>
    );
  }

  const { stats } = day;

  return (
    <div className="tday">
      <section className="tday-panel tday-band" aria-label="L’équipe en ce moment">
        <div className="tday-figure">
          <strong>
            <AnimatedNumber value={stats.connected} />
            <small>sur {stats.team}</small>
          </strong>
          <span>{plural(stats.connected, 'connecté', 'connectés')}</span>
        </div>
        <div className="tday-figure">
          <strong>
            <AnimatedNumber value={stats.timers_running} />
          </strong>
          <span>{plural(stats.timers_running, 'chrono en cours', 'chronos en cours')}</span>
        </div>
        <Link to="/admin/late" className="tday-figure tday-figure--link">
          <strong className={stats.tasks_late > 0 ? 'tday-figure--late' : undefined}>
            {stats.tasks_late > 0 && <IconAlert />}
            <AnimatedNumber value={stats.tasks_late} />
          </strong>
          <span>
            {plural(stats.tasks_late, 'tâche en retard', 'tâches en retard')} <IconChevronRight />
          </span>
        </Link>
        <Link to="/admin/validate" className="tday-figure tday-figure--link">
          <strong>
            <AnimatedNumber value={stats.tasks_to_validate} />
          </strong>
          <span>
            {plural(stats.tasks_to_validate, 'tâche à valider', 'tâches à valider')} <IconChevronRight />
          </span>
        </Link>
        <div className="tday-create">
          <Link to="/admin/create-task" state={{ backgroundLocation: location }} className="btn-primary">
            <IconPlus />
            Créer une tâche
          </Link>
        </div>
      </section>

      <TeamDayTimeline
        day={day}
        now={now}
        avatarUrls={avatarUrls}
        stale={failed}
        refreshing={refreshing}
        onRefresh={refresh}
        onOpenEmployee={setSelectedEmployeeId}
      />

      <div className="tday-split">
        <TeamHoursChart days={day.hours_by_day} today={day.date} />
        <LateRanking rows={day.late_by_employee} total={stats.tasks_late} onOpenEmployee={setSelectedEmployeeId} />
      </div>

      {selectedEmployeeId && (
        <EmployeeDetailPanel
          key={selectedEmployeeId}
          employeeId={selectedEmployeeId}
          day={day}
          now={now}
          avatarUrl={avatarUrls[selectedEmployeeId]}
          onClose={closeEmployee}
        />
      )}
    </div>
  );
}

export default AdminDashboard;
