const express = require('express');
const clientReportController = require('../controllers/clientReportController');
const authMiddleware = require('../middleware/auth.middleware');

const router = express.Router();
const requireAdmin = authMiddleware.requireRole('ADMIN');

// Rapport « État des projets » d'un client (dossier d'un espace clients) et sa personnalisation.
router.get('/client-reports/folders/:id', authMiddleware, requireAdmin, clientReportController.getReport);
router.put('/client-reports/folders/:id/branding', authMiddleware, requireAdmin, clientReportController.updateBranding);
router.get('/client-reports/folders/:id/logo', authMiddleware, requireAdmin, clientReportController.getLogo);
router.put('/client-reports/folders/:id/logo', authMiddleware, requireAdmin, clientReportController.updateLogo);
router.put('/client-reports/spaces/:id', authMiddleware, requireAdmin, clientReportController.setClientSpace);
router.put('/client-reports/:kind(lists|projects)/:id/objective', authMiddleware, requireAdmin, clientReportController.updateObjective);
router.put('/client-reports/:kind(lists|projects)/:id/indicators', authMiddleware, requireAdmin, clientReportController.updateIndicators);
router.put('/client-reports/:kind(lists|projects)/:id/action-plan', authMiddleware, requireAdmin, clientReportController.updateActionPlan);
router.put('/client-reports/tasks/:id/waiting', authMiddleware, requireAdmin, clientReportController.setWaiting);

module.exports = router;
