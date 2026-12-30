const db = require('../config/database');
const sessionModel = require('./session.model');
const businessDay = require('../utils/businessDay');
const { sqlIsLate } = require('../utils/lateTasks');

const CHART_DAYS = 8;
const LOOKBACK_DAYS = 14;
// Les heures de timelog sont enregistrées sans fuseau, à l'heure de l'équipe.
const NAIVE_FORMAT = 'yyyy-MM-dd HH:mm:ss';

function groupByUser(rows, key) {
  const map = new Map();
  rows.forEach((row) => {
    if (!map.has(row[key])) map.set(row[key], []);
    map.get(row[key]).push(row);
  });
  return map;
}

/** Heures de connexion de l'équipe : les derniers jours ouvrés (un week-end n'apparaît que s'il est travaillé). */
function hoursByDay(sessions, firstDay, today) {
  const totals = {};
  sessions.forEach((session) => {
    const buckets = businessDay.splitSecondsByBusinessDay(session.login_at, session.effective_logout_at);
    Object.entries(buckets).forEach(([day, seconds]) => {
      totals[day] = (totals[day] || 0) + seconds;
    });
  });
  const days = [];
  for (let i = 0; i <= LOOKBACK_DAYS; i += 1) {
    const day = firstDay.plus({ days: i });
    const date = day.toFormat('yyyy-MM-dd');
    if (day.weekday <= 5 || totals[date] || date === today) days.push({ date, seconds: totals[date] || 0 });
  }
  return days.slice(-CHART_DAYS);
}

/** La journée de l'équipe (vue d'ensemble admin) : connexions et chronos avec leurs heures, retards, à valider. */
async function computeTeamDay() {
  const today = businessDay.businessDayNow();
  const dayStart = businessDay.businessDayStart(today);
  const dayEnd = dayStart.plus({ days: 1 });
  const firstDay = dayStart.minus({ days: LOOKBACK_DAYS });

  const employeesResult = await db.query(
    `SELECT u.id, u.full_name, u.position, u.role,
            EXISTS (SELECT 1 FROM user_avatars ua WHERE ua.user_id = u.id) AS has_avatar
     FROM users u WHERE u.role IN ('EMPLOYEE', 'ADMIN') AND u.status = 'ACTIF' ORDER BY u.full_name ASC`
  );
  const ids = employeesResult.rows.map((employee) => employee.id);

  const [sessions, entriesResult, liveIds, countsResult, lateResult] = await Promise.all([
    sessionModel.findSessionsForUsersOverlapping(ids, firstDay.toISO(), dayEnd.toISO()),
    db.query(
      `SELECT tle.id, tle.employee_id, tle.task_id, tle.start_time, tle.end_time, t.title AS task_title
       FROM timelog tle
       JOIN tasks t ON t.id = tle.task_id
       WHERE tle.employee_id = ANY($1::uuid[])
         AND tle.start_time < $3
         AND (tle.end_time IS NULL OR tle.end_time > $2)
       ORDER BY tle.start_time ASC`,
      [ids, dayStart.toFormat(NAIVE_FORMAT), dayEnd.toFormat(NAIVE_FORMAT)]
    ),
    sessionModel.findLiveUserIds(ids),
    db.query(
      `SELECT COUNT(*) FILTER (WHERE ${sqlIsLate()})::INTEGER AS tasks_late,
              COUNT(*) FILTER (WHERE status IN ('DECLAREE', 'TERMINEE'))::INTEGER AS tasks_to_validate
       FROM tasks`
    ),
    db.query(
      `SELECT u.id, u.full_name, COUNT(*)::INTEGER AS count
       FROM tasks t JOIN users u ON u.id = t.assigned_to
       WHERE ${sqlIsLate('t')}
       GROUP BY u.id, u.full_name
       ORDER BY count DESC, u.full_name ASC`
    ),
  ]);

  const live = new Set(liveIds);
  const sessionsByUser = groupByUser(
    sessions.filter((session) => new Date(session.effective_logout_at) > dayStart.toJSDate()),
    'user_id'
  );
  const entriesByUser = groupByUser(entriesResult.rows, 'employee_id');

  return {
    date: today,
    range_start: dayStart.toJSDate(),
    range_end: dayEnd.toJSDate(),
    stats: {
      connected: live.size,
      team: ids.length,
      timers_running: entriesResult.rows.filter((entry) => !entry.end_time).length,
      tasks_late: countsResult.rows[0].tasks_late,
      tasks_to_validate: countsResult.rows[0].tasks_to_validate,
    },
    employees: employeesResult.rows.map((employee) => ({
      ...employee,
      is_connected: live.has(employee.id),
      sessions: (sessionsByUser.get(employee.id) || []).map((session) => ({
        start: session.login_at,
        end: session.effective_logout_at,
        live: session.is_live,
      })),
      entries: (entriesByUser.get(employee.id) || []).map((entry) => ({
        id: entry.id,
        task_id: entry.task_id,
        task_title: entry.task_title,
        start: entry.start_time,
        end: entry.end_time,
      })),
    })),
    hours_by_day: hoursByDay(sessions, firstDay, today),
    late_by_employee: lateResult.rows,
  };
}

module.exports = { computeTeamDay };
