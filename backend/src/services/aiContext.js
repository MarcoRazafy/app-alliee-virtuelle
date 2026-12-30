// Informations supplémentaires données à l'assistant IA (lecture seule).
// Chaque bloc reste compact : on n'envoie que ce qui sert à répondre.
const db = require('../config/database');
const taskModel = require('../models/task.model');
const hierarchyModel = require('../models/hierarchy.model');
const extraTaskRequestModel = require('../models/extraTaskRequest.model');
const dailyModel = require('../models/daily.model');
const planningModel = require('../models/planning.model');
const userModel = require('../models/user.model');
const announcementModel = require('../models/announcement.model');
const sessionModel = require('../models/session.model');
const planningDates = require('../utils/planningDates');
const { businessDayNow } = require('../utils/businessDay');
const { sqlBusinessDay: DAY, sqlBusinessDayNaive: DAYN, sqlToday } = require('../utils/businessDay');

const TODAY = sqlToday();
const TASKS_LIMIT = 250;
const FINISHED = ['TERMINEE', 'CONFIRMEE'];

const ymd = (value) => (value ? planningDates.formatDbDate(value) : null);
const minutes = (seconds) => Math.round(Number(seconds || 0) / 60);

/** Jours entre aujourd'hui (jour ouvré) et l'échéance : négatif = en retard. */
function daysUntil(deadline, today = businessDayNow()) {
  const due = ymd(deadline);
  if (!due) return null;
  return Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
}

/** Échéance lisible pour l'IA : en retard / jours restants, sauf pour une tâche finie. */
function deadlineFields(task, today) {
  const diff = daysUntil(task.deadline, today);
  if (diff === null) return { echeance: null };
  if (FINISHED.includes(task.status)) return { echeance: ymd(task.deadline) };
  if (diff < 0) return { echeance: ymd(task.deadline), en_retard: true, jours_de_retard: -diff };
  return { echeance: ymd(task.deadline), jours_restants: diff };
}

const projectPath = (task) => [task.space_name, task.folder_name, task.list_name].filter(Boolean).join(' › ') || null;

/* ------------------------------------------------------------------ */
/* Admin                                                              */
/* ------------------------------------------------------------------ */

// A1 + A3 : toutes les tâches actives avec leur titre.
function compactAllTasks(tasks, today) {
  const sorted = [...tasks].sort((a, b) => String(ymd(a.deadline) || '9999').localeCompare(String(ymd(b.deadline) || '9999')));
  return {
    nombre_total: tasks.length,
    tronque: tasks.length > TASKS_LIMIT,
    liste: sorted.slice(0, TASKS_LIMIT).map((task) => ({
      titre: task.title,
      statut: task.status,
      priorite: task.priority,
      ...deadlineFields(task, today),
      assignes: (task.assignees || []).map((a) => a.full_name).filter(Boolean),
      projet: projectPath(task),
      ...(task.has_active_session ? { chrono_en_cours: true } : {}),
    })),
  };
}

// A2 : chronos en cours et temps chronométré aujourd'hui, par personne.
async function timeToday() {
  const [running, worked] = await Promise.all([
    db.query(
      `SELECT u.full_name, t.title,
              EXTRACT(EPOCH FROM (now() - tl.start_time))::BIGINT AS seconds
         FROM timelog tl
         JOIN tasks t ON t.id = tl.task_id
         JOIN users u ON u.id = tl.employee_id
        WHERE tl.end_time IS NULL
        ORDER BY u.full_name`
    ),
    db.query(
      `SELECT u.full_name,
              SUM(COALESCE(tl.duration_seconds, EXTRACT(EPOCH FROM (now() - tl.start_time))))::BIGINT AS seconds
         FROM timelog tl
         JOIN users u ON u.id = tl.employee_id
        WHERE ${DAYN('tl.start_time')} = ${TODAY}
        GROUP BY u.full_name
        ORDER BY u.full_name`
    ),
  ]);
  return {
    chronos_en_cours: running.rows.map((r) => ({
      employe: r.full_name,
      tache: r.title,
      depuis_minutes: minutes(r.seconds),
    })),
    temps_chronometre_aujourdhui: worked.rows.map((r) => ({ employe: r.full_name, minutes: minutes(r.seconds) })),
  };
}

// A4 : demandes de tâches supplémentaires en attente.
async function pendingExtraRequests() {
  const rows = await extraTaskRequestModel.findForAdmin({ status: 'PENDING' });
  return rows.map((r) => ({
    employe: r.full_name,
    tache: r.title,
    justification: r.message || null,
    pour_le: ymd(r.date),
    projet: r.list_name || null,
  }));
}

// A6 : avancement de chaque liste (mêmes compteurs que la page Projets).
async function projectProgress() {
  const tree = await hierarchyModel.getTree();
  return tree.flatMap((space) =>
    space.folders.flatMap((folder) =>
      folder.lists.map((list) => ({
        projet: [space.name, folder.name, list.name].join(' › '),
        taches: list.task_count,
        en_retard: list.late_count,
        par_statut: list.status_counts,
      }))
    )
  );
}

// A7 : connexions du jour (arrivée, temps connecté, connecté maintenant).
async function presenceToday() {
  const [sessions, liveIds] = await Promise.all([
    db.query(
      `SELECT u.id, u.full_name, MIN(s.login_at) AS first_login,
              SUM(EXTRACT(EPOCH FROM (COALESCE(s.logout_at, now()) - s.login_at)))::BIGINT AS seconds
         FROM user_sessions s
         JOIN users u ON u.id = s.user_id
        WHERE ${DAY('s.login_at')} = ${TODAY} AND u.status = 'ACTIF'
        GROUP BY u.id, u.full_name
        ORDER BY first_login`
    ),
    sessionModel.findLiveUserIds(),
  ]);
  const live = new Set(liveIds);
  return sessions.rows.map((r) => ({
    employe: r.full_name,
    arrivee: new Date(r.first_login).toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Indian/Antananarivo',
    }),
    minutes_connecte: minutes(r.seconds),
    connecte_maintenant: live.has(r.id),
  }));
}


const plainText = (html, max = 300) =>
  String(html || '')
    .replace(/@\[([^\]]+)\]\([0-9a-fA-F-]{36}\)/g, '@$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

const atTime = (value) =>
  value
    ? new Date(value).toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Indian/Antananarivo',
      })
    : null;

// A5 : To do et Daily du jour de chaque employé (envoyé ou pas).
async function teamDayToday(today) {
  // L'aperçu ne contient que ceux qui ont envoyé quelque chose : on part de tous les employés actifs
  // pour pouvoir répondre à « qui n'a pas envoyé son daily ? ».
  const [sent, active] = await Promise.all([
    dailyModel.getDailyOverview(today),
    userModel.findAllFiltered({ role: 'EMPLOYEE', status: 'ACTIF' }),
  ]);
  const sentById = new Map(sent.map((e) => [e.id, e]));
  const employees = active.map((u) => sentById.get(u.id) || { full_name: u.full_name, todo: [], daily: [] });
  const titles = (list) => list.map((t) => t.title);
  return employees.map((e) => ({
    employe: e.full_name,
    todo_envoye: Boolean(e.todo_submitted_at),
    todo_envoye_a: atTime(e.todo_submitted_at),
    todo: titles(e.todo || []),
    daily_envoye: Boolean(e.daily_submitted_at),
    daily_envoye_a: atTime(e.daily_submitted_at),
    daily: titles(e.daily || []),
  }));
}

// A8 : commentaires récents sur les tâches (7 derniers jours, 40 au plus).
async function recentComments() {
  const { rows } = await db.query(
    `SELECT c.content, c.type, c.created_at, u.full_name AS auteur, t.title
       FROM task_comments c
       JOIN users u ON u.id = c.author_id
       JOIN tasks t ON t.id = c.task_id
      WHERE c.created_at > now() - INTERVAL '7 days'
      ORDER BY c.created_at DESC
      LIMIT 40`
  );
  return rows.map((r) => ({
    tache: r.title,
    auteur: r.auteur,
    date: atTime(r.created_at),
    ...(r.type === 'NOTE' ? { note_interne: true } : {}),
    texte: plainText(r.content),
  }));
}

async function adminExtras() {
  const today = businessDayNow();
  const [tasks, time, extraRequests, projects, presence, teamDay, comments] = await Promise.all([
    taskModel.findAllTasks({ activeOnly: true }),
    timeToday(),
    pendingExtraRequests(),
    projectProgress(),
    presenceToday(),
    teamDayToday(today),
    recentComments(),
  ]);
  const titles = (status) =>
    tasks
      .filter((t) => t.status === status)
      .map((t) => ({ titre: t.title, assignes: (t.assignees || []).map((a) => a.full_name), projet: projectPath(t) }));
  return {
    taches: compactAllTasks(tasks, today),
    a_valider: titles('DECLAREE'),
    a_confirmer: titles('TERMINEE'),
    demandes_supplementaires_en_attente: extraRequests,
    avancement_par_projet: projects,
    ...time,
    presence_aujourdhui: presence,
    journee_equipe_aujourdhui: teamDay,
    commentaires_recents: comments,
  };
}

/* ------------------------------------------------------------------ */
/* Employé                                                            */
/* ------------------------------------------------------------------ */

// E1 : chrono en cours et temps du jour par tâche.
async function myTimeToday(userId) {
  const [active, perTask] = await Promise.all([
    taskModel.findActiveTaskForEmployee(userId),
    db.query(
      `SELECT t.title,
              SUM(COALESCE(tl.duration_seconds, EXTRACT(EPOCH FROM (now() - tl.start_time))))::BIGINT AS seconds
         FROM timelog tl JOIN tasks t ON t.id = tl.task_id
        WHERE tl.employee_id = $1 AND ${DAYN('tl.start_time')} = ${TODAY}
        GROUP BY t.title ORDER BY seconds DESC`,
      [userId]
    ),
  ]);
  const total = perTask.rows.reduce((sum, r) => sum + Number(r.seconds || 0), 0);
  return {
    chrono_en_cours: active ? { tache: active.title } : null,
    temps_aujourdhui_minutes: minutes(total),
    temps_par_tache_aujourdhui: perTask.rows.map((r) => ({ tache: r.title, minutes: minutes(r.seconds) })),
  };
}

// E2 : To do du matin et Daily du soir.
async function myDay(userId, today) {
  const [selection, done] = await Promise.all([
    taskModel.findDailySelection(userId, today),
    dailyModel.findDailyDone(userId, today),
  ]);
  return {
    todo_du_matin: {
      envoye: selection.some((s) => s.validated_at),
      taches: selection.map((s) => ({ titre: s.title, statut: s.status, projet: projectPath(s) })),
    },
    daily_du_soir: {
      envoye: done.length > 0,
      taches: done.map((d) => ({ titre: d.title, projet: projectPath(d) })),
    },
  };
}

// E4 : planning de la semaine.
async function myPlanning(userId) {
  const now = planningDates.nowInPlanningZone();
  const weekStart = planningDates.formatDate(planningDates.getCurrentWeekStart(now));
  const weekEnd = planningDates.formatDate(planningDates.getNextWeekStart(now));
  const [planning, days] = await Promise.all([
    planningModel.findPlanningByUserAndWeek(userId, weekStart),
    planningModel.findDayAvailabilityForUserRange(userId, weekStart, weekEnd),
  ]);
  return {
    semaine_du: weekStart,
    statut: planning?.status || 'NOT_SUBMITTED',
    soumis: Boolean(planning?.submitted_at),
    jours: days.map((d) => ({
      date: ymd(d.planning_date),
      disponibilite: d.availability_status,
      creneaux: d.slots || [],
    })),
  };
}

// E6 : évaluations visibles par l'employé (les 3 plus récentes).
async function myEvaluations(userId) {
  const rows = await userModel.listEvaluationsForEmployee(userId);
  return rows.slice(0, 3);
}

// E7 : annonces récentes (les 5 dernières).
async function recentAnnouncements(userId) {
  const rows = await announcementModel.list(userId);
  return rows.slice(0, 5).map((a) => ({
    titre: a.title,
    date: ymd(a.created_at),
    importante: Boolean(a.is_important),
    lue: Boolean(a.is_read),
    texte: String(a.body || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400),
  }));
}


// E5 : retours sur MES tâches — commentaires des autres (14 jours) et renvois avec motif.
async function feedbackOnMyTasks(userId) {
  const [comments, rejections] = await Promise.all([
    db.query(
      `SELECT c.content, c.created_at, u.full_name AS auteur, t.title
         FROM task_comments c
         JOIN users u ON u.id = c.author_id
         JOIN tasks t ON t.id = c.task_id
        WHERE c.type = 'COMMENT'
          AND c.author_id <> $1
          AND c.created_at > now() - INTERVAL '14 days'
          AND EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = $1)
        ORDER BY c.created_at DESC
        LIMIT 20`,
      [userId]
    ),
    db.query(
      `SELECT h.new_value, h.changed_at, u.full_name AS par, t.title
         FROM task_history h
         JOIN tasks t ON t.id = h.task_id
         LEFT JOIN users u ON u.id = h.changed_by
        WHERE h.field_changed = 'status'
          -- « EN_COURS (motif… » : renvois faits avant le statut « À reprendre ».
          AND (h.new_value LIKE 'A_REPRENDRE (motif:%' OR h.new_value LIKE 'EN_COURS (motif:%')
          AND EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = $1)
        ORDER BY h.changed_at DESC
        LIMIT 10`,
      [userId]
    ),
  ]);
  return {
    commentaires_sur_mes_taches: comments.rows.map((r) => ({
      tache: r.title,
      auteur: r.auteur,
      date: atTime(r.created_at),
      texte: plainText(r.content),
    })),
    taches_renvoyees: rejections.rows.map((r) => ({
      tache: r.title,
      par: r.par,
      date: atTime(r.changed_at),
      motif: String(r.new_value).replace(/^(A_REPRENDRE|EN_COURS) \(motif:\s*/, '').replace(/\)$/, ''),
    })),
  };
}

async function employeeExtras(userId) {
  const today = businessDayNow();
  const [time, day, planning, evaluations, announcements, feedback] = await Promise.all([
    myTimeToday(userId),
    myDay(userId, today),
    myPlanning(userId),
    myEvaluations(userId),
    recentAnnouncements(userId),
    feedbackOnMyTasks(userId),
  ]);
  return {
    ...time,
    ma_journee: day,
    mon_planning_semaine: planning,
    mes_evaluations: evaluations,
    annonces_recentes: announcements,
    ...feedback,
  };
}

module.exports = { adminExtras, employeeExtras, deadlineFields, daysUntil };
