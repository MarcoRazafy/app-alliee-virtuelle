const express = require('express');
const userController = require('../controllers/userController');
const authMiddleware = require('../middleware/auth.middleware');

const router = express.Router();

router.use(authMiddleware);

router.get('/users/directory', userController.listDirectory);
router.get('/users/birthdays/today', userController.listTodayBirthdays);
router.get('/users/me/evaluations', userController.listMyEvaluations);
router.get('/users/:id/avatar', userController.getUserAvatar);

router.get('/users/pending', authMiddleware.requireRole('ADMIN'), userController.listPending);
router.get('/users', authMiddleware.requireRole('ADMIN'), userController.listUsers);
router.get('/users/:id/detail', authMiddleware.requireRole('ADMIN'), userController.getUserDetail);
router.post('/users/:id/approve', authMiddleware.requireRole('ADMIN'), userController.approveUser);
router.post('/users/:id/reject', authMiddleware.requireRole('ADMIN'), userController.rejectUser);
router.post('/users/:id/suspend', authMiddleware.requireRole('ADMIN'), userController.suspendUser);
router.post('/users/:id/activate', authMiddleware.requireRole('ADMIN'), userController.activateUser);
router.post('/users/:id/ring', authMiddleware.requireRole('ADMIN'), userController.ringUser);
router.post('/users/:id/promote', authMiddleware.requireRole('ADMIN'), userController.promoteUser);
router.put('/users/:id/all-tasks-access', authMiddleware.requireRole('ADMIN'), userController.setAllTasksAccess);
router.put('/users/:id/time-edit-access', authMiddleware.requireRole('ADMIN'), userController.setTimeEditAccess);

router.get('/users/:id/notes', authMiddleware.requireRole('ADMIN'), userController.listUserNotes);
router.post('/users/:id/notes', authMiddleware.requireRole('ADMIN'), userController.createUserNote);
router.delete('/users/:id/notes/:noteId', authMiddleware.requireRole('ADMIN'), userController.deleteUserNote);

router.get('/users/:id/evaluations', authMiddleware.requireRole('ADMIN'), userController.listUserEvaluations);
router.put('/users/:id/evaluations/:month', authMiddleware.requireRole('ADMIN'), userController.upsertUserEvaluation);

module.exports = router;
