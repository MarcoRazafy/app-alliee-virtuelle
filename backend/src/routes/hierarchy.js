const express = require('express');
const hierarchyController = require('../controllers/hierarchyController');
const authMiddleware = require('../middleware/auth.middleware');

const router = express.Router();

router.use(authMiddleware);

const requireAdmin = authMiddleware.requireRole('ADMIN');

router.get('/spaces/tree', hierarchyController.getSpacesTree);

router.get('/spaces', hierarchyController.listSpaces);
router.post('/spaces', requireAdmin, hierarchyController.createSpace);
router.put('/spaces/:id', requireAdmin, hierarchyController.updateSpace);
router.delete('/spaces/:id', requireAdmin, hierarchyController.deleteSpace);

router.get('/folders', hierarchyController.listFolders);
router.post('/folders', requireAdmin, hierarchyController.createFolder);
router.put('/folders/:id', requireAdmin, hierarchyController.updateFolder);
router.delete('/folders/:id', requireAdmin, hierarchyController.deleteFolder);

router.get('/lists', hierarchyController.listLists);
router.post('/lists', requireAdmin, hierarchyController.createList);
router.put('/lists/:id', requireAdmin, hierarchyController.updateList);
router.delete('/lists/:id', requireAdmin, hierarchyController.deleteList);

// Projets d'un client (espace clients) et déplacements dans l'arborescence.
router.post('/client-projects', requireAdmin, hierarchyController.createProject);
router.put('/client-projects/:id', requireAdmin, hierarchyController.updateProject);
router.delete('/client-projects/:id', requireAdmin, hierarchyController.deleteProject);
router.put('/client-projects/:id/move', requireAdmin, hierarchyController.moveProject);
router.put('/folders/:id/move', requireAdmin, hierarchyController.moveFolder);
router.put('/lists/:id/move', requireAdmin, hierarchyController.moveList);

module.exports = router;
