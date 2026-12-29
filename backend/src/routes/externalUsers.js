const express = require('express');
const externalUserController = require('../controllers/externalUserController');
const authMiddleware = require('../middleware/auth.middleware');

const router = express.Router();

router.use(authMiddleware);

// Utilisateurs externes : sans compte, gérés uniquement par l'admin.
router.get('/external-users', authMiddleware.requireRole('ADMIN'), externalUserController.listExternalUsers);
router.post('/external-users', authMiddleware.requireRole('ADMIN'), externalUserController.createExternalUser);
router.patch('/external-users/:id', authMiddleware.requireRole('ADMIN'), externalUserController.updateExternalUser);

router.post('/tasks/:id/external-assignees', authMiddleware.requireRole('ADMIN'), externalUserController.addExternalToTask);
router.delete(
  '/tasks/:id/external-assignees/:externalId',
  authMiddleware.requireRole('ADMIN'),
  externalUserController.removeExternalFromTask
);

module.exports = router;
