const express = require('express');
const aiController = require('../controllers/aiController');
const authMiddleware = require('../middleware/auth.middleware');
const { handleSingleUpload } = require('../config/upload');

const router = express.Router();

const authenticatedUser = [authMiddleware, authMiddleware.requireRole('ADMIN', 'EMPLOYEE')];

router.post('/ai/ask', ...authenticatedUser, handleSingleUpload, aiController.ask);
router.get('/ai/quota', authMiddleware, authMiddleware.requireRole('ADMIN'), aiController.getQuota);
router.get('/ai/usage', authMiddleware, authMiddleware.requireRole('ADMIN'), aiController.getUsage);
router.get('/ai/history', ...authenticatedUser, aiController.getHistory);
router.post('/ai/actions/:id/confirm', ...authenticatedUser, aiController.confirmAction);
router.post('/ai/actions/:id/cancel', ...authenticatedUser, aiController.cancelAction);

router.patch('/ai/conversations/:id', ...authenticatedUser, aiController.editConversation);
router.delete('/ai/conversations/:id', ...authenticatedUser, aiController.deleteConversation);
router.get('/ai/conversations/:id/attachment', ...authenticatedUser, aiController.getConversationAttachment);
router.patch('/ai/sessions/:sessionId', ...authenticatedUser, aiController.renameSession);
router.delete('/ai/sessions/:sessionId', ...authenticatedUser, aiController.deleteSession);

module.exports = router;
