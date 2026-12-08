const express = require('express');
const rateLimit = require('express-rate-limit');
const authController = require('../controllers/authController');
const alarmSoundController = require('../controllers/alarmSoundController');
const reminderController = require('../controllers/reminderController');
const authMiddleware = require('../middleware/auth.middleware');
const avatarUpload = require('../config/avatarUpload');
const { validateRegister, validateLogin, validateUpdateProfile } = require('../middleware/validation.middleware');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de tentatives. Réessayez dans quelques minutes.' },
  skip: () => process.env.NODE_ENV !== 'production',
});

router.post('/register', authLimiter, validateRegister, authController.register);
router.post('/login', authLimiter, validateLogin, authController.login);
router.get('/me', authMiddleware, authController.me);
router.put('/me', authMiddleware, validateUpdateProfile, authController.updateProfile);
router.post('/me/avatar', authMiddleware, avatarUpload.handleSingleUpload, authController.uploadAvatar);
router.get('/me/avatar', authMiddleware, authController.getMyAvatar);
router.post('/logout', authMiddleware, authController.logout);
router.post('/change-password', authMiddleware, authController.changePassword);
router.get('/me/alarm-sound', authMiddleware, alarmSoundController.getMine);
router.put('/me/alarm-sound', authMiddleware, alarmSoundController.choose);
router.put('/me/notification-sound', authMiddleware, alarmSoundController.chooseNotification);
router.post('/me/alarm-sound/file', authMiddleware, alarmSoundController.handleUpload, alarmSoundController.uploadFile);
router.get('/me/alarm-sound/file', authMiddleware, alarmSoundController.getFile);
router.delete('/me/alarm-sound/file', authMiddleware, alarmSoundController.removeFile);
router.get('/me/reminders', authMiddleware, reminderController.list);
router.post('/me/reminders', authMiddleware, reminderController.create);
router.patch('/me/reminders/:id', authMiddleware, reminderController.toggle);
router.delete('/me/reminders/:id', authMiddleware, reminderController.remove);

module.exports = router;
