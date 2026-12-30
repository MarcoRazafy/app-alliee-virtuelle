// Actions que l'assistant IA peut PROPOSER. Rien n'est exécuté sans confirmation de l'utilisateur.
// Chaque action passe par le même contrôleur que le bouton correspondant de l'application :
// mêmes vérifications, mêmes notifications, même historique.
const taskModel = require('../models/task.model');
const hierarchyModel = require('../models/hierarchy.model');
const extraTaskRequestModel = require('../models/extraTaskRequest.model');
const taskController = require('../controllers/taskController');
const announcementController = require('../controllers/announcementController');
const messageController = require('../controllers/messageController');
const userController = require('../controllers/userController');
const dailyController = require('../controllers/dailyController');
const userModel = require('../models/user.model');
const { DateTime } = require('luxon');
const { businessDayNow } = require('../utils/businessDay');
const { formatDbDate } = require('../utils/planningDates');
const hierarchyController = require('../controllers/hierarchyController');

class ActionError extends Error {}

/** Minuscules, sans accents ni espaces superflus : pour retrouver « Facturation » depuis « facturation ». */
function normalize(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Retrouve UN élément par son nom : égalité exacte d'abord, sinon « contient ».
 * Plusieurs résultats → on demande de préciser plutôt que de deviner.
 */
function findOne(items, query, { label, nameOf = (item) => item.name } = {}) {
  const q = normalize(query);
  if (!q) throw new ActionError(`Précisez ${label}.`);
  const exact = items.filter((item) => normalize(nameOf(item)) === q);
  const matches = exact.length ? exact : items.filter((item) => normalize(nameOf(item)).includes(q));
  if (matches.length === 0) throw new ActionError(`Je ne trouve pas ${label} « ${query} ».`);
  if (matches.length > 1) {
    const names = [...new Set(matches.map(nameOf))].slice(0, 6).join(', ');
    throw new ActionError(`Plusieurs résultats pour « ${query} » (${names}). Pouvez-vous préciser ?`);
  }
  return matches[0];
}

// Le contexte envoyé à Gemini décrit l'emplacement d'une tâche par un chemin « Espace › Projet › Liste » :
// le modèle le recopie souvent tel quel dans « projet » ou « liste ». On accepte donc un chemin complet ou partiel.
const PATH_SEP = /\s*(?:›|»|>|\/|\\)\s*/;

/** « Espace Opérations › Clients », « Facturation » → ['Espace Opérations', 'Clients', 'Facturation'] (doublons retirés). */
function pathSegments(...values) {
  const out = [];
  for (const value of values) {
    for (const part of String(value || '').split(PATH_SEP)) {
      const segment = part.trim();
      if (segment && normalize(segment) !== normalize(out[out.length - 1])) out.push(segment);
    }
  }
  return out;
}

/** Le dernier segment vise le dernier élément du chemin ; les précédents, dans l'ordre, ses parents. */
function pathMatches(parts, segments, exact) {
  const same = (name, segment) =>
    exact ? normalize(name) === normalize(segment) : normalize(name).includes(normalize(segment));
  if (!same(parts[parts.length - 1], segments[segments.length - 1])) return false;
  let i = 0;
  for (const segment of segments.slice(0, -1)) {
    while (i < parts.length - 1 && !same(parts[i], segment)) i += 1;
    if (i >= parts.length - 1) return false;
    i += 1;
  }
  return true;
}

/** Correspondance exacte d'abord, sinon « contient » ; plusieurs résultats → on demande de préciser. */
function matchByPath(items, segments, partsOf) {
  for (const exact of [true, false]) {
    const found = items.filter((item) => pathMatches(partsOf(item), segments, exact));
    if (found.length) return found;
  }
  return [];
}

const treeFolders = (tree) =>
  tree.flatMap((space) => space.folders.map((folder) => ({ ...folder, spaceName: space.name })));
const folderPath = (folder) => `${folder.spaceName} › ${folder.name}`;

function ambiguous(segments, paths) {
  return new ActionError(
    `Plusieurs résultats pour « ${segments.join(' › ')} » (${[...new Set(paths)].slice(0, 6).join(', ')}). Pouvez-vous préciser ?`
  );
}

/** Un projet (dossier) retrouvé par son nom ou son chemin « Espace › Projet ». */
function findFolderByPath(tree, segments) {
  if (!segments.length) throw new ActionError('Précisez le projet.');
  const folders = treeFolders(tree);
  const found = matchByPath(folders, segments, (f) => [f.spaceName, f.name]);
  if (found.length === 1) return found[0];
  if (found.length > 1) throw ambiguous(segments, found.map(folderPath));
  const known = folders.map(folderPath).slice(0, 8).join(', ');
  throw new ActionError(
    `Je ne trouve pas le projet « ${segments.join(' › ')} ».${known ? ` Projets existants : ${known}.` : ''}`
  );
}

/** Une liste retrouvée par son nom ou son chemin ; un projet seul suffit s'il ne contient qu'une liste. */
function findListByPath(tree, segments) {
  if (!segments.length) throw new ActionError('Dans quelle liste faut-il créer la tâche ?');
  const lists = treeFolders(tree).flatMap((folder) =>
    folder.lists.map((list) => ({ ...list, path: `${folderPath(folder)} › ${list.name}`, parts: [folder.spaceName, folder.name, list.name] }))
  );
  const found = matchByPath(lists, segments, (l) => l.parts);
  if (found.length === 1) return found[0];
  if (found.length > 1) throw ambiguous(segments, found.map((l) => l.path));

  // Le chemin s'arrête au projet (« Espace › Interne ») : on prend sa liste, ou on demande laquelle.
  const folders = matchByPath(treeFolders(tree), segments, (f) => [f.spaceName, f.name]);
  if (folders.length === 1) {
    const folder = folders[0];
    if (folder.lists.length === 1) return { ...folder.lists[0], path: `${folderPath(folder)} › ${folder.lists[0].name}` };
    if (folder.lists.length > 1) {
      throw new ActionError(
        `Dans quelle liste du projet « ${folderPath(folder)} » ? (${folder.lists.map((l) => l.name).join(', ')})`
      );
    }
    throw new ActionError(`Le projet « ${folderPath(folder)} » ne contient encore aucune liste.`);
  }
  const known = lists.map((l) => l.path).slice(0, 8).join(', ');
  throw new ActionError(
    `Je ne trouve pas la liste « ${segments.join(' › ')} ».${known ? ` Listes existantes : ${known}.` : ''}`
  );
}

/** Appelle un contrôleur Express en interne et renvoie sa réponse JSON (ou lève son message d'erreur). */
function runHandler(handler, { user, params = {}, body = {} }) {
  return new Promise((resolve, reject) => {
    let statusCode = 200;
    const res = {
      status(code) {
        statusCode = code;
        return res;
      },
      json(payload) {
        if (statusCode >= 400) {
          const message =
            typeof payload?.error === 'string'
              ? payload.error
              : payload?.error?.message || (Array.isArray(payload?.errors) ? payload.errors.join(' ; ') : null);
          reject(new ActionError(message || 'Action refusée.'));
        } else resolve(payload);
        return res;
      },
      send(payload) {
        return res.json(payload);
      },
      sendStatus(code) {
        statusCode = code;
        return res.json({});
      },
    };
    const req = { user, params, body, query: {}, headers: {}, get: () => undefined };
    Promise.resolve(handler(req, res, (err) => reject(err))).catch(reject);
  });
}

const str = (description) => ({ type: 'STRING', description });

/* ------------------------------------------------------------------ */
/* Admin                                                              */
/* ------------------------------------------------------------------ */

async function pendingRequest(args) {
  const pending = await extraTaskRequestModel.findForAdmin({ status: 'PENDING' });
  const byEmployee = args.employe ? pending.filter((r) => normalize(r.full_name).includes(normalize(args.employe))) : pending;
  if (byEmployee.length === 0) throw new ActionError('Aucune demande de tâche supplémentaire en attente ne correspond.');
  if (!args.tache && byEmployee.length === 1) return byEmployee[0];
  return findOne(byEmployee, args.tache, { label: 'la demande', nameOf: (r) => r.title });
}

const ADMIN_ACTIONS = {
  accepter_demande: {
    declaration: {
      description: "Accepter une demande de tâche supplémentaire d'un employé.",
      parameters: {
        type: 'OBJECT',
        properties: { employe: str("Nom de l'employé"), tache: str('Titre de la tâche demandée') },
        required: ['employe'],
      },
    },
    async prepare(args) {
      const request = await pendingRequest(args);
      return {
        params: { request_id: request.id },
        summary: `Accepter la demande de ${request.full_name} : « ${request.title} ».`,
      };
    },
    async run(params, user) {
      await runHandler(taskController.approveExtraTaskRequest, { user, params: { id: params.request_id } });
      return 'Demande acceptée.';
    },
  },

  refuser_demande: {
    declaration: {
      description: "Refuser une demande de tâche supplémentaire d'un employé, avec un motif.",
      parameters: {
        type: 'OBJECT',
        properties: {
          employe: str("Nom de l'employé"),
          tache: str('Titre de la tâche demandée'),
          motif: str('Motif du refus, montré à l’employé'),
        },
        required: ['employe'],
      },
    },
    async prepare(args) {
      const request = await pendingRequest(args);
      const motif = String(args.motif || '').trim();
      return {
        params: { request_id: request.id, motif },
        summary: `Refuser la demande de ${request.full_name} : « ${request.title} »${motif ? ` (motif : ${motif})` : ''}.`,
      };
    },
    async run(params, user) {
      await runHandler(taskController.rejectExtraTaskRequest, {
        user,
        params: { id: params.request_id },
        body: { note: params.motif || undefined },
      });
      return 'Demande refusée.';
    },
  },

  publier_annonce: {
    declaration: {
      description: "Publier une annonce visible par toute l'équipe.",
      parameters: {
        type: 'OBJECT',
        properties: {
          titre: str("Titre de l'annonce (court)"),
          texte: str("Contenu de l'annonce"),
          importante: { type: 'BOOLEAN', description: 'true si l’annonce est importante' },
        },
        required: ['titre', 'texte'],
      },
    },
    async prepare(args) {
      const titre = String(args.titre || '').trim().slice(0, 200);
      const texte = String(args.texte || '').trim();
      if (!titre || !texte) throw new ActionError("Il me faut un titre et un texte pour l'annonce.");
      return {
        params: { titre, texte, importante: Boolean(args.importante) },
        summary: `Publier l'annonce${args.importante ? ' importante' : ''} « ${titre} » : ${texte}`,
      };
    },
    async run(params, user) {
      await runHandler(announcementController.createAnnouncement, {
        user,
        body: { title: params.titre, body: params.texte, is_important: params.importante ? 'true' : 'false' },
      });
      return 'Annonce publiée.';
    },
  },

  creer_espace: {
    declaration: {
      description: "Créer un nouvel espace dans l'arborescence des projets.",
      parameters: { type: 'OBJECT', properties: { nom: str("Nom de l'espace") }, required: ['nom'] },
    },
    async prepare(args) {
      const nom = String(args.nom || '').trim();
      if (!nom) throw new ActionError("Quel nom pour l'espace ?");
      return { params: { nom }, summary: `Créer l'espace « ${nom} ».` };
    },
    async run(params, user) {
      await runHandler(hierarchyController.createSpace, { user, body: { name: params.nom } });
      return 'Espace créé.';
    },
  },

  creer_projet: {
    declaration: {
      description: 'Créer un projet (dossier) dans un espace existant.',
      parameters: {
        type: 'OBJECT',
        properties: { nom: str('Nom du projet'), espace: str("Nom de l'espace qui le contiendra") },
        required: ['nom', 'espace'],
      },
    },
    async prepare(args) {
      const nom = String(args.nom || '').trim();
      if (!nom) throw new ActionError('Quel nom pour le projet ?');
      const space = findOne(await hierarchyModel.getTree(), args.espace, { label: "l'espace" });
      return { params: { nom, space_id: space.id }, summary: `Créer le projet « ${nom} » dans l'espace ${space.name}.` };
    },
    async run(params, user) {
      await runHandler(hierarchyController.createFolder, { user, body: { name: params.nom, space_id: params.space_id } });
      return 'Projet créé.';
    },
  },

  creer_liste: {
    declaration: {
      description: 'Créer une liste de tâches dans un projet (dossier) existant.',
      parameters: {
        type: 'OBJECT',
        properties: {
          nom: str('Nom de la liste'),
          projet: str('Nom du projet (dossier) qui la contiendra'),
          espace: str("Nom de l'espace, si plusieurs projets ont le même nom"),
        },
        required: ['nom', 'projet'],
      },
    },
    async prepare(args) {
      const nom = String(args.nom || '').trim();
      if (!nom) throw new ActionError('Quel nom pour la liste ?');
      const folder = findFolderByPath(await hierarchyModel.getTree(), pathSegments(args.espace, args.projet));
      return {
        params: { nom, folder_id: folder.id },
        summary: `Créer la liste « ${nom} » dans ${folder.spaceName} › ${folder.name}.`,
      };
    },
    async run(params, user) {
      await runHandler(hierarchyController.createList, { user, body: { name: params.nom, folder_id: params.folder_id } });
      return 'Liste créée.';
    },
  },
};

/* ------------------------------------------------------------------ */
/* Employé                                                            */
/* ------------------------------------------------------------------ */

const STATUS_FR = {
  DECLAREE: "en attente de validation par l'admin",
  VALIDEE: 'à faire',
  EN_COURS: 'en cours',
  A_REPRENDRE: '« À reprendre » (renvoyée avec un motif)',
  TERMINEE: '« À valider » (en attente de confirmation)',
  CONFIRMEE: 'déjà « Terminée »',
};

/** Une de MES tâches ; si son statut ne permet pas l'action, on explique pourquoi plutôt que « introuvable ». */
async function myTask(user, title, { statuses = null, verb = 'faire cela' } = {}) {
  const tasks = await taskModel.findAssignedTasks(user.id);
  const task = findOne(tasks, title, { label: 'la tâche', nameOf: (t) => t.title });
  if (statuses && !statuses.includes(task.status)) {
    throw new ActionError(`« ${task.title} » est ${STATUS_FR[task.status] || task.status} : impossible de ${verb}.`);
  }
  return task;
}

const EMPLOYEE_ACTIONS = {
  demarrer_chrono: {
    declaration: {
      description: "Démarrer le chrono sur une de mes tâches (arrête automatiquement le chrono en cours s'il y en a un).",
      parameters: { type: 'OBJECT', properties: { tache: str('Titre de la tâche') }, required: ['tache'] },
    },
    async prepare(args, user) {
      const task = await myTask(user, args.tache, {
        statuses: ['VALIDEE', 'EN_COURS', 'A_REPRENDRE', 'TERMINEE'],
        verb: 'y démarrer le chrono',
      });
      const active = await taskModel.findActiveTaskForEmployee(user.id);
      if (active && active.task_id === task.id) throw new ActionError(`Le chrono tourne déjà sur « ${task.title} ».`);
      return {
        params: { task_id: task.id },
        summary: `Démarrer le chrono sur « ${task.title} »${active ? ` (le chrono de « ${active.title} » sera arrêté)` : ''}.`,
      };
    },
    async run(params, user) {
      await runHandler(taskController.startTimelog, { user, params: { taskId: params.task_id } });
      return 'Chrono démarré.';
    },
  },

  arreter_chrono: {
    declaration: {
      description: 'Arrêter le chrono en cours.',
      parameters: { type: 'OBJECT', properties: {} },
    },
    async prepare(args, user) {
      const active = await taskModel.findActiveTaskForEmployee(user.id);
      if (!active) throw new ActionError("Aucun chrono n'est en cours.");
      return { params: { task_id: active.task_id }, summary: `Arrêter le chrono de « ${active.title} ».` };
    },
    async run(params, user) {
      await runHandler(taskController.stopTimelog, { user, params: { taskId: params.task_id } });
      return 'Chrono arrêté.';
    },
  },

  terminer_tache: {
    declaration: {
      description: "Passer une de mes tâches EN COURS en « À valider » (elle part en vérification chez l'admin).",
      parameters: { type: 'OBJECT', properties: { tache: str('Titre de la tâche') }, required: ['tache'] },
    },
    async prepare(args, user) {
      const task = await myTask(user, args.tache);
      if (!['EN_COURS', 'A_REPRENDRE'].includes(task.status)) {
        throw new ActionError(`« ${task.title} » n'est pas en cours : démarrez-la d'abord pour pouvoir la terminer.`);
      }
      return { params: { task_id: task.id }, summary: `Passer « ${task.title} » en « À valider » (le chrono sera arrêté).` };
    },
    async run(params, user) {
      await runHandler(taskController.completeTask, { user, params: { id: params.task_id } });
      return 'Tâche passée en « À valider » : elle attend maintenant la confirmation de l’admin.';
    },
  },

  commenter_tache: {
    declaration: {
      description: 'Ajouter un commentaire sur une de mes tâches.',
      parameters: {
        type: 'OBJECT',
        properties: { tache: str('Titre de la tâche'), commentaire: str('Texte du commentaire') },
        required: ['tache', 'commentaire'],
      },
    },
    async prepare(args, user) {
      const commentaire = String(args.commentaire || '').trim();
      if (!commentaire) throw new ActionError('Quel commentaire voulez-vous ajouter ?');
      const task = await myTask(user, args.tache);
      return { params: { task_id: task.id, commentaire }, summary: `Commenter « ${task.title} » : ${commentaire}` };
    },
    async run(params, user) {
      await runHandler(taskController.createComment, {
        user,
        params: { id: params.task_id },
        body: { content: params.commentaire },
      });
      return 'Commentaire ajouté.';
    },
  },

  demander_tache_supplementaire: {
    declaration: {
      description:
        "Demander à l'admin d'ajouter une de mes tâches à ma journée déjà validée, avec une justification.",
      parameters: {
        type: 'OBJECT',
        properties: { tache: str('Titre de la tâche'), justification: str('Pourquoi cette tâche est nécessaire') },
        required: ['tache', 'justification'],
      },
    },
    async prepare(args, user) {
      const justification = String(args.justification || '').trim();
      if (!justification) throw new ActionError('Il faut une justification pour la demande.');
      const task = await myTask(user, args.tache, { statuses: ['VALIDEE', 'EN_COURS', 'A_REPRENDRE'], verb: 'la demander en supplément' });
      return {
        params: { task_id: task.id, justification },
        summary: `Demander à ajouter « ${task.title} » à ma journée (justification : ${justification}).`,
      };
    },
    async run(params, user) {
      await runHandler(taskController.createExtraTaskRequest, {
        user,
        body: { task_id: params.task_id, message: params.justification },
      });
      return "Demande envoyée à l'admin.";
    },
  },
};


/* ------------------------------------------------------------------ */
/* Outils communs aux actions « taille M »                            */
/* ------------------------------------------------------------------ */

const arr = (description) => ({ type: 'ARRAY', items: { type: 'STRING' }, description });

const PRIORITIES = {
  URGENT: ['urgent', 'urgente', 'tres urgent', 'critique'],
  HAUTE: ['haute', 'haut', 'elevee', 'importante', 'prioritaire'],
  NORMALE: ['normale', 'normal', 'moyenne', 'standard'],
  FAIBLE: ['faible', 'basse', 'bas', 'pas urgent', 'peu importante'],
};
const PRIORITY_LABEL = { URGENT: 'urgente', HAUTE: 'haute', NORMALE: 'normale', FAIBLE: 'faible' };

function priorityArg(value, fallback = 'NORMALE') {
  const v = normalize(value);
  if (!v) return fallback;
  for (const [code, words] of Object.entries(PRIORITIES)) {
    if (v === code.toLowerCase() || words.includes(v)) return code;
  }
  throw new ActionError(`Priorité « ${value} » inconnue : urgente, haute, normale ou faible.`);
}

/** Date AAAA-MM-JJ, aujourd'hui ou plus tard. */
function dateArg(value, label = "l'échéance") {
  const v = String(value || '').trim();
  if (!v) throw new ActionError(`Précisez ${label} (date).`);
  const dt = DateTime.fromISO(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !dt.isValid) throw new ActionError(`Date invalide pour ${label} : « ${v} ».`);
  if (v < businessDayNow()) throw new ActionError(`${label[0].toUpperCase()}${label.slice(1)} ne peut pas être dans le passé (${frDate(v)}).`);
  return v;
}

const frDate = (isoDate) => (isoDate ? DateTime.fromISO(String(isoDate).slice(0, 10)).toFormat('dd/MM/yyyy') : '');
const ymd = (value) => (value ? formatDbDate(value) : null);

/** Une liste de l'arborescence, retrouvée par son nom (et au besoin celui du projet ou de l'espace). */
async function listArg(args) {
  return findListByPath(await hierarchyModel.getTree(), pathSegments(args.espace, args.projet, args.liste));
}

/** Un utilisateur actif (hors soi-même), retrouvé par son nom. */
async function activeUser(name, self) {
  const users = (await userModel.findAllFiltered({ status: 'ACTIF' })).filter((u) => u.id !== self.id);
  return findOne(users, name, { label: "l'employé", nameOf: (u) => u.full_name || u.username });
}

const STATUS_LABEL_FR = {
  DECLAREE: 'non validée (proposée par l’employé)',
  VALIDEE: 'à faire',
  EN_COURS: 'en cours',
  A_REPRENDRE: '« À reprendre » (renvoyée avec un motif)',
  TERMINEE: '« À valider » (à confirmer)',
  CONFIRMEE: 'déjà « Terminée »',
};

/** Une tâche de l'équipe (admin) par son titre, éventuellement limitée aux tâches d'un employé. */
async function teamTask(title, { statuses = null, employe = null, verb = 'faire cela' } = {}) {
  let tasks = await taskModel.findAllTasks({ activeOnly: true });
  if (employe) tasks = tasks.filter((t) => (t.assignees || []).some((a) => normalize(a.full_name).includes(normalize(employe))));
  const task = findOne(tasks, title, { label: 'la tâche', nameOf: (t) => t.title });
  if (statuses && !statuses.includes(task.status)) {
    throw new ActionError(`« ${task.title} » est ${STATUS_LABEL_FR[task.status] || task.status} : impossible de ${verb}.`);
  }
  return task;
}

const names = (task) => (task.assignees || []).map((a) => a.full_name).join(', ') || task.assigned_to_name || '—';

function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* ------------------------------------------------------------------ */
/* Admin : actions « taille M »                                       */
/* ------------------------------------------------------------------ */

Object.assign(ADMIN_ACTIONS, {
  creer_tache: {
    declaration: {
      description: 'Créer une nouvelle tâche et l’assigner à un ou plusieurs employés.',
      parameters: {
        type: 'OBJECT',
        properties: {
          titre: str('Titre de la tâche'),
          assignes: arr('Noms des employés à qui assigner la tâche'),
          liste: str('Nom de la liste où ranger la tâche'),
          projet: str('Nom du projet (dossier) de la liste, si plusieurs listes portent ce nom'),
          echeance: str('Échéance au format AAAA-MM-JJ'),
          priorite: str('urgente, haute, normale ou faible (normale par défaut)'),
          description: str('Description (facultative)'),
        },
        required: ['titre', 'assignes', 'liste', 'echeance'],
      },
    },
    async prepare(args, user) {
      const titre = String(args.titre || '').trim();
      if (!titre) throw new ActionError('Quel titre pour la tâche ?');
      const wanted = (Array.isArray(args.assignes) ? args.assignes : [args.assignes]).filter(Boolean);
      if (!wanted.length) throw new ActionError('À qui faut-il assigner la tâche ?');
      const people = [];
      for (const name of wanted) people.push(await activeUser(name, user));
      const list = await listArg(args);
      const echeance = dateArg(args.echeance);
      const priorite = priorityArg(args.priorite);
      const description = String(args.description || '').trim();
      return {
        params: {
          titre,
          assignee_ids: [...new Set(people.map((p) => p.id))],
          list_id: list.id,
          echeance,
          priorite,
          description,
        },
        summary:
          `Créer la tâche « ${titre} » pour ${people.map((p) => p.full_name).join(', ')}, dans ${list.path}, ` +
          `échéance ${frDate(echeance)}, priorité ${PRIORITY_LABEL[priorite]}${description ? ` — ${description}` : ''}.`,
      };
    },
    async run(params, user) {
      await runHandler(taskController.createTask, {
        user,
        body: {
          title: params.titre,
          assignee_ids: params.assignee_ids,
          list_id: params.list_id,
          deadline: params.echeance,
          priority: params.priorite,
          description: params.description || null,
        },
      });
      return 'Tâche créée.';
    },
  },

  valider_tache: {
    declaration: {
      description: 'Valider une tâche déclarée par un employé (elle passe « à faire »).',
      parameters: {
        type: 'OBJECT',
        properties: { tache: str('Titre de la tâche'), employe: str("Nom de l'employé, si besoin") },
        required: ['tache'],
      },
    },
    async prepare(args) {
      const task = await teamTask(args.tache, { statuses: ['DECLAREE'], employe: args.employe, verb: 'la valider' });
      return { params: { task_id: task.id }, summary: `Valider la tâche « ${task.title} » (${names(task)}).` };
    },
    async run(params, user) {
      await runHandler(taskController.validateTask, { user, params: { id: params.task_id } });
      return 'Tâche validée.';
    },
  },

  confirmer_taches: {
    declaration: {
      description:
        "Confirmer une ou plusieurs tâches terminées. Donner les titres, ou seulement l'employé pour confirmer toutes ses tâches terminées.",
      parameters: {
        type: 'OBJECT',
        properties: { taches: arr('Titres des tâches à confirmer'), employe: str("Nom de l'employé") },
      },
    },
    async prepare(args) {
      const titles = (Array.isArray(args.taches) ? args.taches : [args.taches]).filter(Boolean);
      let tasks;
      if (titles.length) {
        tasks = [];
        for (const title of titles) {
          tasks.push(await teamTask(title, { statuses: ['TERMINEE'], employe: args.employe, verb: 'la confirmer' }));
        }
      } else if (args.employe) {
        const all = await taskModel.findAllTasks({ status: 'TERMINEE' });
        tasks = all.filter((t) => (t.assignees || []).some((a) => normalize(a.full_name).includes(normalize(args.employe))));
        if (!tasks.length) throw new ActionError(`${args.employe} n'a aucune tâche terminée à confirmer.`);
      } else {
        throw new ActionError('Quelles tâches faut-il confirmer ?');
      }
      tasks = [...new Map(tasks.map((t) => [t.id, t])).values()].slice(0, 20);
      const list = tasks.map((t) => `« ${t.title} » (${names(t)})`).join(', ');
      return {
        params: { task_ids: tasks.map((t) => t.id) },
        summary: tasks.length === 1 ? `Confirmer la tâche ${list}.` : `Confirmer ${tasks.length} tâches : ${list}.`,
      };
    },
    async run(params, user) {
      let done = 0;
      const failed = [];
      for (const id of params.task_ids || []) {
        try {
          await runHandler(taskController.confirmTask, { user, params: { id } });
          done += 1;
        } catch (err) {
          failed.push(err.message);
        }
      }
      if (!done) throw new ActionError(failed[0] || 'Aucune tâche confirmée.');
      const base = done === 1 ? 'Tâche confirmée : elle passe en « Terminée ».' : `${done} tâches confirmées : elles passent en « Terminée ».`;
      return failed.length ? `${base} ${failed.length} non confirmée(s) : ${failed.join(' ; ')}` : base;
    },
  },

  renvoyer_tache: {
    declaration: {
      description: "Renvoyer à l'employé une tâche terminée qui n'est pas acceptée, avec un motif.",
      parameters: {
        type: 'OBJECT',
        properties: { tache: str('Titre de la tâche'), motif: str('Ce qui ne va pas'), employe: str("Nom de l'employé, si besoin") },
        required: ['tache', 'motif'],
      },
    },
    async prepare(args) {
      const motif = String(args.motif || '').trim();
      if (!motif) throw new ActionError('Quel est le motif du renvoi ?');
      const task = await teamTask(args.tache, { statuses: ['TERMINEE'], employe: args.employe, verb: 'la renvoyer' });
      return {
        params: { task_id: task.id, motif },
        summary: `Renvoyer « ${task.title} » à ${names(task)} — motif : ${motif}`,
      };
    },
    async run(params, user) {
      await runHandler(taskController.rejectTask, { user, params: { id: params.task_id }, body: { motif: params.motif } });
      return "Tâche renvoyée : elle passe « À reprendre » chez l'employé, avec votre motif.";
    },
  },

  modifier_tache: {
    declaration: {
      description: "Réassigner une tâche à quelqu'un d'autre, et/ou changer son échéance ou sa priorité.",
      parameters: {
        type: 'OBJECT',
        properties: {
          tache: str('Titre de la tâche'),
          nouvel_assigne: str('Nom de la personne qui reprend la tâche'),
          echeance: str('Nouvelle échéance au format AAAA-MM-JJ'),
          priorite: str('Nouvelle priorité : urgente, haute, normale ou faible'),
        },
        required: ['tache'],
      },
    },
    async prepare(args, user) {
      const task = await teamTask(args.tache, { statuses: ['DECLAREE', 'VALIDEE', 'EN_COURS', 'A_REPRENDRE', 'TERMINEE'], verb: 'la modifier' });
      const params = { task_id: task.id };
      const changes = [];
      if (args.nouvel_assigne) {
        const person = await activeUser(args.nouvel_assigne, user);
        params.assignee_id = person.id;
        changes.push(`la passer à ${person.full_name}${['EN_COURS', 'A_REPRENDRE'].includes(task.status) ? ' (elle repassera « à faire »)' : ''}`);
      }
      if (args.echeance) {
        params.echeance = dateArg(args.echeance, 'la nouvelle échéance');
        changes.push(`échéance au ${frDate(params.echeance)}`);
      }
      if (args.priorite) {
        params.priorite = priorityArg(args.priorite);
        changes.push(`priorité ${PRIORITY_LABEL[params.priorite]}`);
      }
      if (!changes.length) throw new ActionError('Que faut-il changer : la personne, l’échéance ou la priorité ?');
      return { params, summary: `Modifier « ${task.title} » (${names(task)}) : ${changes.join(', ')}.` };
    },
    async run(params, user) {
      const task = await taskModel.findById(params.task_id);
      if (!task) throw new ActionError('Tâche introuvable.');
      if (params.assignee_id) {
        await runHandler(taskController.reassignTask, { user, params: { id: task.id }, body: { assigned_to: params.assignee_id } });
      }
      if (params.priorite) {
        await runHandler(taskController.updateTask, {
          user,
          params: { id: task.id },
          body: {
            title: task.title,
            description: task.description,
            priority: params.priorite,
            deadline: params.echeance || ymd(task.deadline),
          },
        });
      } else if (params.echeance) {
        await runHandler(taskController.updateTaskDeadline, { user, params: { id: task.id }, body: { deadline: params.echeance } });
      }
      return 'Tâche modifiée.';
    },
  },

  envoyer_message: {
    declaration: {
      description: 'Envoyer un message privé (messagerie interne) à un employé, au nom de l’admin.',
      parameters: {
        type: 'OBJECT',
        properties: { employe: str('Nom du destinataire'), message: str('Texte du message') },
        required: ['employe', 'message'],
      },
    },
    async prepare(args, user) {
      const message = String(args.message || '').trim();
      if (!message) throw new ActionError('Quel message faut-il envoyer ?');
      const person = await activeUser(args.employe, user);
      return { params: { user_id: person.id, message }, summary: `Envoyer à ${person.full_name} : « ${message} »` };
    },
    async run(params, user) {
      await runHandler(messageController.postPrivateMessage, {
        user,
        params: { userId: params.user_id },
        body: { content: escapeHtml(params.message).replace(/\n/g, '<br>') },
      });
      return 'Message envoyé.';
    },
  },

  sonner_employe: {
    declaration: {
      description: "Faire sonner l'alarme d'un employé pour l'appeler.",
      parameters: { type: 'OBJECT', properties: { employe: str("Nom de l'employé") }, required: ['employe'] },
    },
    async prepare(args, user) {
      const person = await activeUser(args.employe, user);
      return { params: { user_id: person.id }, summary: `Faire sonner l'alarme de ${person.full_name}.` };
    },
    async run(params, user) {
      const result = await runHandler(userController.ringUser, { user, params: { id: params.user_id } });
      return result?.online ? "Ça sonne chez l'employé." : "L'employé n'est pas connecté : il recevra une notification.";
    },
  },
});

/* ------------------------------------------------------------------ */
/* Employé : actions « taille M »                                     */
/* ------------------------------------------------------------------ */

async function myTasksByTitles(user, titles, options) {
  const list = (Array.isArray(titles) ? titles : [titles]).filter(Boolean);
  if (!list.length) throw new ActionError('Quelles tâches ?');
  const tasks = [];
  for (const title of list) tasks.push(await myTask(user, title, options));
  return [...new Map(tasks.map((t) => [t.id, t])).values()];
}

Object.assign(EMPLOYEE_ACTIONS, {
  creer_ma_tache: {
    declaration: {
      description: 'Créer une nouvelle tâche pour moi-même.',
      parameters: {
        type: 'OBJECT',
        properties: {
          titre: str('Titre de la tâche'),
          liste: str('Nom de la liste où ranger la tâche'),
          projet: str('Nom du projet (dossier), si plusieurs listes portent ce nom'),
          echeance: str('Échéance au format AAAA-MM-JJ'),
          priorite: str('urgente, haute, normale ou faible (normale par défaut)'),
          description: str('Description (facultative)'),
        },
        required: ['titre', 'liste', 'echeance'],
      },
    },
    async prepare(args) {
      const titre = String(args.titre || '').trim();
      if (!titre) throw new ActionError('Quel titre pour la tâche ?');
      const list = await listArg(args);
      const echeance = dateArg(args.echeance);
      const priorite = priorityArg(args.priorite);
      const description = String(args.description || '').trim();
      return {
        params: { titre, list_id: list.id, echeance, priorite, description },
        summary: `Créer ma tâche « ${titre} » dans ${list.path}, échéance ${frDate(echeance)}, priorité ${PRIORITY_LABEL[priorite]}.`,
      };
    },
    async run(params, user) {
      await runHandler(taskController.createTask, {
        user,
        body: {
          title: params.titre,
          list_id: params.list_id,
          deadline: params.echeance,
          priority: params.priorite,
          description: params.description || null,
        },
      });
      return 'Tâche créée.';
    },
  },

  envoyer_todo: {
    declaration: {
      description: "Préparer et envoyer mon To do du matin : la liste des tâches que je prévois de faire aujourd'hui.",
      parameters: { type: 'OBJECT', properties: { taches: arr('Titres des tâches prévues') }, required: ['taches'] },
    },
    async prepare(args, user) {
      const selection = await taskModel.findDailySelection(user.id, businessDayNow());
      if (selection.some((s) => s.validated_at)) {
        throw new ActionError(
          "Votre To do d'aujourd'hui est déjà envoyé. Pour ajouter une tâche, demandez une tâche supplémentaire (avec une justification)."
        );
      }
      const tasks = await myTasksByTitles(user, args.taches, { statuses: ['VALIDEE', 'EN_COURS', 'A_REPRENDRE'], verb: "l'ajouter au To do" });
      return {
        params: { task_ids: tasks.map((t) => t.id) },
        summary: `Envoyer mon To do du ${frDate(businessDayNow())} : ${tasks.map((t) => `« ${t.title} »`).join(', ')}.`,
      };
    },
    async run(params, user) {
      await runHandler(taskController.setMyDay, { user, body: { task_ids: params.task_ids } });
      await runHandler(taskController.validateMyDay, { user });
      return 'To do envoyé.';
    },
  },

  envoyer_daily: {
    declaration: {
      description: "Envoyer mon Daily du soir : la liste des tâches sur lesquelles j'ai vraiment travaillé aujourd'hui.",
      parameters: { type: 'OBJECT', properties: { taches_faites: arr('Titres des tâches travaillées aujourd’hui') }, required: ['taches_faites'] },
    },
    async prepare(args, user) {
      const selection = await taskModel.findDailySelection(user.id, businessDayNow());
      if (!selection.some((s) => s.validated_at)) throw new ActionError("Envoyez d'abord votre To do du matin.");
      const tasks = await myTasksByTitles(user, args.taches_faites, {
        statuses: ['VALIDEE', 'EN_COURS', 'A_REPRENDRE', 'TERMINEE', 'CONFIRMEE'],
        verb: "l'ajouter au Daily",
      });
      return {
        params: { task_ids: tasks.map((t) => t.id) },
        summary: `Envoyer mon Daily du ${frDate(businessDayNow())} : ${tasks.map((t) => `« ${t.title} »`).join(', ')}.`,
      };
    },
    async run(params, user) {
      await runHandler(dailyController.saveMyDailyDone, { user, body: { task_ids: params.task_ids } });
      return 'Daily envoyé.';
    },
  },
});

function actionsFor(role) {
  return role === 'ADMIN' ? ADMIN_ACTIONS : EMPLOYEE_ACTIONS;
}

/** Déclarations de fonctions envoyées à Gemini pour ce rôle. */
function declarationsFor(role) {
  return Object.entries(actionsFor(role)).map(([name, action]) => ({ name, ...action.declaration }));
}

/** Prépare une action proposée par le modèle : { params, summary } ou ActionError. */
async function prepare(type, args, user) {
  const action = actionsFor(user.role)[type];
  if (!action) throw new ActionError("Cette action n'est pas disponible.");
  return action.prepare(args || {}, user);
}

/** Exécute une action confirmée ; renvoie le message à afficher. */
async function execute(type, params, user) {
  const action = actionsFor(user.role)[type];
  if (!action) throw new ActionError("Cette action n'est pas disponible.");
  return action.run(params || {}, user);
}

module.exports = {
  declarationsFor,
  prepare,
  execute,
  ActionError,
  normalize,
  findOne,
  runHandler,
  pathSegments,
  findListByPath,
  findFolderByPath,
};
