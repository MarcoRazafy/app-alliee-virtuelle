const { verifyToken } = require('../utils/jwt.util');
const { AUTH_COOKIE, parseCookieHeader } = require('../utils/cookies');
const userModel = require('../models/user.model');

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  const bearer = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const token = parseCookieHeader(req.headers.cookie)[AUTH_COOKIE] || bearer;

  if (!token) {
    return res.status(401).json({ error: "Jeton d'authentification manquant" });
  }

  try {
    req.user = verifyToken(token);
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Token invalide ou expiré' });
  }
}

function requireRole(...roles) {
  return function (req, res, next) {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Accès refusé' });
    }
    next();
  };
}

// Corrections de temps : un admin, ou un employé à qui un admin l'a permis.
// L'employé ne touche qu'à ses propres temps : req.timeEditSelfOnly le signale aux contrôleurs.
// Le droit est relu en base à chaque requête, pour qu'un retrait s'applique tout de suite.
async function requireTimeEditor(req, res, next) {
  if (req.user?.role === 'ADMIN') return next();
  try {
    if (req.user?.role === 'EMPLOYEE' && (await userModel.canEditOwnTime(req.user.id))) {
      req.timeEditSelfOnly = true;
      return next();
    }
    return res.status(403).json({ error: 'Accès refusé' });
  } catch (err) {
    return next(err);
  }
}

module.exports = authMiddleware;
module.exports.requireRole = requireRole;
module.exports.requireTimeEditor = requireTimeEditor;
