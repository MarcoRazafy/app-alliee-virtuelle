const taskModel = require('../models/task.model');
const sessionModel = require('../models/session.model');
const planningDates = require('../utils/planningDates');
const connectionLimit = require('../services/connectionLimit.service');
const { AUTH_COOKIE, authCookieOptions } = require('../utils/cookies');
const env = require('../config/env');

async function buildWeekSegments(userId, requestedDate) {
  const weekStartDT = planningDates.getCurrentWeekStart(planningDates.parsePlanningDate(requestedDate));
  const weekEndDT = planningDates.getWeekEnd(weekStartDT).plus({ days: 1 });

  const sessions = await sessionModel.findSessionsOverlappingRange(userId, weekStartDT.toISO(), weekEndDT.toISO());
  const weekDates = planningDates.getWeekDates(planningDates.formatDate(weekStartDT));

  return sessions
    .flatMap((session) => {
      const segs = planningDates.splitRangeIntoDaySegments(
        session.login_at.toISOString(),
        session.effective_logout_at.toISOString()
      );
      if (session.is_live && segs.length > 0) {
        segs[segs.length - 1].is_live = true;
      }
      return segs;
    })
    .filter((segment) => weekDates.includes(segment.date));
}

async function getMySessionsForWeek(req, res, next) {
  try {
    const { week_start_date: requestedDate } = req.query;
    if (!requestedDate) {
      return res.status(400).json({ error: 'Le paramètre week_start_date est requis.' });
    }
    const segments = await buildWeekSegments(req.user.id, requestedDate);
    res.status(200).json(segments);
  } catch (err) {
    next(err);
  }
}

async function getUserSessionsForWeekAdmin(req, res, next) {
  try {
    const { user_id: userId, week_start_date: requestedDate } = req.query;
    if (!userId || !requestedDate) {
      return res.status(400).json({ error: 'Les paramètres user_id et week_start_date sont requis.' });
    }
    const segments = await buildWeekSegments(userId, requestedDate);
    res.status(200).json(segments);
  } catch (err) {
    next(err);
  }
}

async function closeMySession(req, res, next) {
  try {
    await sessionModel.closeOpenSessions(req.user.id);
    res.status(200).json({ closed: true });
  } catch (err) {
    next(err);
  }
}

async function heartbeatMySession(req, res, next) {
  try {
    const limit = await connectionLimit.todayStatus(req.user);
    if (limit?.reached) {
      if (await connectionLimit.recordCut(req.user.id, limit.day)) {
        await connectionLimit.endPresence(req.user.id, { timelogAuditAction: 'AUTO_STOP_TIMELOG_DAILY_LIMIT' });
        await taskModel.recordAudit({
          userId: req.user.id,
          action: 'AUTO_LOGOUT_DAILY_LIMIT',
          entityType: 'user',
          entityId: req.user.id,
          details: { business_day: limit.day, connected_seconds: limit.connected_seconds, limit_seconds: limit.limit_seconds },
        });
      }
      res.clearCookie(AUTH_COOKIE, { ...authCookieOptions(env.nodeEnv), maxAge: undefined });
      return res.status(200).json({ forced_logout: true, reason: 'DAILY_CONNECTION_LIMIT', message: limit.message });
    }

    const session = await sessionModel.heartbeatSession(req.user.id);
    res.status(200).json({
      login_at: session ? session.login_at : null,
      last_seen_at: session ? session.last_seen_at : null,
      connection_limit: limit
        ? {
            limit_seconds: limit.limit_seconds,
            connected_seconds: limit.connected_seconds,
            remaining_seconds: limit.remaining_seconds,
            warn: limit.warn,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
}

async function requestMyDisconnect(req, res, next) {
  try {
    await sessionModel.requestDisconnect(req.user.id);
    res.status(202).json({ pending: true });
  } catch (err) {
    next(err);
  }
}

async function getMyCurrentSession(req, res, next) {
  try {
    const session = await sessionModel.findOpenSession(req.user.id);
    const limitHours = req.user.role === 'EMPLOYEE' ? env.employeeDailyConnectionLimitHours : 0;
    res.status(200).json({
      login_at: session ? session.login_at : null,
      daily_limit_seconds: limitHours ? Math.round(limitHours * 3600) : null,
    });
  } catch (err) {
    next(err);
  }
}

async function listUserSessionsAdmin(req, res, next) {
  try {
    const { user_id: userId, start, end } = req.query;
    if (!userId || !start || !end) {
      return res.status(400).json({ error: 'Les paramètres user_id, start et end sont requis.' });
    }
    if (req.timeEditSelfOnly && userId !== req.user.id) {
      return res.status(403).json({ error: 'Accès refusé' });
    }
    const sessions = await sessionModel.findSessionsForUserRange(userId, start, end);
    res.status(200).json(sessions);
  } catch (err) {
    next(err);
  }
}

async function updateUserSessionAdmin(req, res, next) {
  try {
    const { sessionId } = req.params;
    const { login_at: loginAt, logout_at: logoutAt } = req.body;

    const session = await sessionModel.findSessionById(sessionId);
    if (!session) return res.status(404).json({ error: 'Session introuvable' });
    if (req.timeEditSelfOnly && session.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Vous ne pouvez corriger que vos propres connexions' });
    }

    if (!loginAt) return res.status(400).json({ error: "L'heure de connexion est requise" });
    const start = new Date(loginAt);
    if (Number.isNaN(start.getTime())) return res.status(400).json({ error: 'Date de connexion invalide' });

    let end = null;
    if (logoutAt) {
      end = new Date(logoutAt);
      if (Number.isNaN(end.getTime())) return res.status(400).json({ error: 'Date de déconnexion invalide' });
      if (end <= start) {
        return res.status(400).json({ error: "La déconnexion doit être après la connexion" });
      }
    }
    if (req.timeEditSelfOnly && Math.max(start.getTime(), end?.getTime() || 0) > Date.now() + 60 * 1000) {
      return res.status(400).json({ error: 'Une heure ne peut pas être dans le futur' });
    }

    const updated = await sessionModel.updateSessionTimes(sessionId, loginAt, logoutAt || null);

    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'UPDATE_USER_SESSION',
      entityType: 'user',
      entityId: session.user_id,
      details: {
        session_id: sessionId,
        target_user_id: session.user_id,
        before: { login_at: session.login_at, logout_at: session.logout_at },
        after: { login_at: updated.login_at, logout_at: updated.logout_at },
      },
    });

    res.status(200).json(updated);
  } catch (err) {
    next(err);
  }
}

async function deleteUserSessionAdmin(req, res, next) {
  try {
    const { sessionId } = req.params;
    const session = await sessionModel.findSessionById(sessionId);
    if (!session) return res.status(404).json({ error: 'Session introuvable' });
    if (req.timeEditSelfOnly) {
      if (session.user_id !== req.user.id) {
        return res.status(403).json({ error: 'Vous ne pouvez supprimer que vos propres connexions' });
      }
      // La session en cours suit la connexion actuelle : l'employé peut la corriger, pas l'effacer.
      if (!session.logout_at) {
        return res.status(400).json({ error: 'Impossible de supprimer la connexion en cours' });
      }
    }

    await sessionModel.deleteSession(sessionId);
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'DELETE_USER_SESSION',
      entityType: 'user',
      entityId: session.user_id,
      details: {
        session_id: sessionId,
        target_user_id: session.user_id,
        login_at: session.login_at,
        logout_at: session.logout_at,
      },
    });

    res.status(200).json({ deleted: true });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listUserSessionsAdmin,
  updateUserSessionAdmin,
  deleteUserSessionAdmin,
  getMySessionsForWeek,
  getUserSessionsForWeekAdmin,
  closeMySession,
  heartbeatMySession,
  requestMyDisconnect,
  getMyCurrentSession,
};
