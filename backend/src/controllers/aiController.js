const { sendFileOr404 } = require('../utils/sendFile');
const { DateTime } = require('luxon');
const taskModel = require('../models/task.model');
const statsModel = require('../models/stats.model');
const aiModel = require('../models/ai.model');
const aiUsageModel = require('../models/aiUsage.model');
const env = require('../config/env');
const userModel = require('../models/user.model');
const planningModel = require('../models/planning.model');
const planningDates = require('../utils/planningDates');
const { businessDayNow, businessDayShifted } = require('../utils/businessDay');
const gemini = require('../config/gemini');
const aiContext = require('../services/aiContext');
const aiActions = require('../services/aiActions');
const { parsePeriod } = require('../utils/aiPeriod');

// Chaque appel à Gemini est noté pour l'onglet « IA Gemini » des statistiques.
gemini.onUsage((entry) => aiUsageModel.record(entry));

const TASK_STATUSES = ['DECLAREE', 'VALIDEE', 'EN_COURS', 'A_REPRENDRE', 'TERMINEE', 'CONFIRMEE'];
const WEEKDAYS_FR = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

function weekdayFr(dateString) {
  const dt = DateTime.fromISO(dateString);
  return dt.isValid ? WEEKDAYS_FR[dt.weekday - 1] : null;
}

function defaultRange() {
  return { from: businessDayShifted(-30), to: businessDayNow(), label: 'les 30 derniers jours' };
}

function summarizeTasksByEmployee(tasks, nameById) {
  const agg = new Map();
  for (const task of tasks) {
    const key = task.assigned_to || 'non_assigne';
    if (!agg.has(key)) {
      const row = { employe: nameById.get(task.assigned_to) || 'Non assigné', total: 0 };
      TASK_STATUSES.forEach((s) => {
        row[s] = 0;
      });
      agg.set(key, row);
    }
    const row = agg.get(key);
    row.total += 1;
    if (row[task.status] !== undefined) row[task.status] += 1;
  }
  return [...agg.values()].sort((a, b) => b.total - a.total);
}

const toDateString = planningDates.formatDbDate;

function mergePlanningWeek(weekRows, dayRows) {
  const byName = new Map();
  for (const r of weekRows) {
    byName.set(r.full_name, {
      employe: r.full_name,
      poste: r.position || null,
      statut: r.status,
      soumis: !!r.submitted_at,
      heures_declarees: Math.round(Number(r.total_hours || 0) * 100) / 100,
      jours: [],
    });
  }
  for (const d of dayRows) {
    const dateStr = toDateString(d.planning_date);
    let entry = byName.get(d.full_name);
    if (!entry) {
      entry = { employe: d.full_name, jours: [] };
      byName.set(d.full_name, entry);
    }
    entry.jours.push({
      jour: weekdayFr(dateStr),
      date: dateStr,
      disponibilite: d.availability_status,
      creneaux: d.creneaux || [],
    });
  }
  for (const entry of byName.values()) {
    entry.jours.sort((a, b) => a.date.localeCompare(b.date));
  }
  return [...byName.values()];
}

const LATE_TASKS_LIMIT = 40;

function compactLateTasks(lateTasks) {
  const sorted = [...lateTasks].sort((a, b) => (b.days_late || 0) - (a.days_late || 0));
  return {
    nombre_total: lateTasks.length,
    detail: sorted.slice(0, LATE_TASKS_LIMIT).map((task) => ({
      titre: task.title,
      employe: task.assigned_to_name || null,
      projet: [task.space_name, task.folder_name, task.list_name].filter(Boolean).join(' › ') || null,
      echeance: planningDates.formatDbDate(task.deadline),
      jours_de_retard: task.days_late,
      priorite: task.priority,
      statut: task.status,
      ...(task.has_active_session ? { chrono_en_cours: true } : {}),
    })),
  };
}

const withoutIds = (rows, keys) =>
  (rows || []).map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key))));

async function buildAdminContext(period = defaultRange()) {
  const { from, to, label } = period;
  const now = planningDates.nowInPlanningZone();
  const currentWeekStart = planningDates.formatDate(planningDates.getCurrentWeekStart(now));
  const nextWeekStart = planningDates.formatDate(planningDates.getNextWeekStart(now));

  const [
    teamStats,
    realtime,
    lateTasks,
    employees,
    allTasks,
    currentPlannings,
    nextPlannings,
    currentDays,
    nextDays,
    extras,
  ] = await Promise.all([
    statsModel.computeTeamStats(from, to),
    taskModel.computeRealtimeDashboard(),
    taskModel.findLateTasks(),
    userModel.findAllFiltered({ role: 'EMPLOYEE', status: 'ACTIF' }),
    taskModel.findAllTasks({}),
    planningModel.listPlanningsForAdmin({ weekStartDate: currentWeekStart }),
    planningModel.listPlanningsForAdmin({ weekStartDate: nextWeekStart }),
    planningModel.listDayAvailabilityForWeek(currentWeekStart),
    planningModel.listDayAvailabilityForWeek(nextWeekStart),
    aiContext.adminExtras(),
  ]);

  const nameById = new Map(employees.map((e) => [e.id, e.full_name]));

  return {
    date_du_jour: planningDates.formatDate(now),
    period_analysee: { from, to, libelle: label },
    statistiques_equipe: { ...teamStats, by_employee: withoutIds(teamStats.by_employee, ['user_id']) },
    suivi_temps_reel: { ...realtime, employees: withoutIds(realtime.employees, ['id']) },
    taches_en_retard: compactLateTasks(lateTasks),
    equipe: employees.map((e) => ({ nom: e.full_name, poste: e.position || null, statut: e.status })),
    effectif_actif: employees.length,
    taches_par_employe: summarizeTasksByEmployee(allTasks, nameById),
    plannings_semaine_courante: {
      semaine_du: currentWeekStart,
      employes: mergePlanningWeek(currentPlannings, currentDays),
    },
    plannings_semaine_prochaine: {
      semaine_du: nextWeekStart,
      employes: mergePlanningWeek(nextPlannings, nextDays),
    },
    ...extras,
  };
}

async function buildEmployeeContext(userId, period = defaultRange()) {
  const { from, to, label } = period;
  const today = businessDayNow();
  const [employee, tasks, stats, extras] = await Promise.all([
    userModel.findById(userId),
    taskModel.findAssignedTasks(userId),
    statsModel.computeEmployeeStats(userId, from, to),
    aiContext.employeeExtras(userId),
  ]);

  return {
    date_du_jour: planningDates.formatDate(planningDates.nowInPlanningZone()),
    period_analysee: { from, to, libelle: label },
    employe: {
      nom: employee?.full_name || null,
      poste: employee?.position || null,
    },
    statistiques_personnelles: stats,
    mes_taches: tasks.map((task) => ({
      titre: task.title,
      statut: task.status,
      priorite: task.priority,
      ...aiContext.deadlineFields(task, today),
      projet: task.list_name || null,
      ...(task.has_active_session ? { chrono_en_cours: true } : {}),
    })),
    ...extras,
  };
}

const APP_TASK_CYCLE = `Cycle d'une tâche : un employé DÉCLARE une tâche (statut "déclarée" = simple proposition), l'admin la VALIDE ; une fois faite, l'employé la marque TERMINÉE, puis l'admin la CONFIRME (= "complétée"). Une tâche créée directement par l'admin est VALIDÉE d'emblée.`;

const APP_MESSAGING_GUIDE = `Messagerie (icône BULLE en haut) : discussions privées à deux ET conversations de GROUPE.
- Créer un GROUPE : ouvrir la messagerie, onglet "Groupes", bouton "+" ("Créer un groupe"), puis choisir les membres.
- Gérer un groupe : le renommer, changer sa photo, ajouter ou retirer des membres, le quitter, ou le supprimer (réservé au créateur / à un admin).
- Dans une discussion : écrire un message (avec mise en forme), joindre un fichier, envoyer un message vocal, réagir, modifier ou supprimer ses propres messages, et TRANSFÉRER un message vers une autre discussion.
La messagerie est interne à l'équipe. Pour communiquer à TOUTE l'équipe d'un coup, utiliser plutôt le menu "Annonce" (à gauche).`;

const EMPLOYEE_APP_GUIDE = `GUIDE D'UTILISATION DE L'APPLICATION (pour guider un employé pas à pas) :
Menu vertical à gauche :
- "Dashboard" : page d'accueil (résumé de la journée, tâche en cours, raccourcis).
- "Gestionnaire de tâche" (menu qui se déplie) :
   • "Mon Espace" : vue d'ensemble de ses espaces et listes de tâches.
   • "Ma journée" : déclarer les tâches prévues pour aujourd'hui et lancer/arrêter le minuteur de la tâche en cours. C'est aussi ici qu'on fait une DEMANDE de tâche supplémentaire (avec une justification) une fois la journée validée.
   • "Mes tâches" : la liste de toutes ses tâches (statut, priorité, échéance) ; on ouvre une tâche pour la démarrer ou la terminer (« À valider » ou « Terminée »).
- "Planning" : indiquer ses disponibilités jour par jour (créneaux horaires) pour la semaine, puis SOUMETTRE la semaine à l'admin.
- "Statistique" : ses statistiques personnelles (tâches, temps de travail, présence).
- "Ressources" : les documents partagés par l'équipe.
- "Annonces" : les communications de l'administration (un popup s'affiche à la connexion pour une nouvelle annonce).
- "Profil" : ses informations personnelles et sa photo de profil.
Barre du haut, à droite, trois icônes : une BULLE = "Messagerie", une CLOCHE = "Notifications", une ÉTINCELLE = ce chatbot.
${APP_MESSAGING_GUIDE}
${APP_TASK_CYCLE}`;

const ADMIN_APP_GUIDE = `GUIDE D'UTILISATION DE L'APPLICATION (pour guider un administrateur pas à pas) :
Menu vertical à gauche :
- "Vue d'ensemble" : tableau de bord temps réel (employés actifs, tâches en cours, tâches en retard).
- "Gestionnaire de tâche" (menu qui se déplie) :
   • "Projets" : toutes les tâches classées par espace / dossier / liste ; on peut y ajouter une tâche à un projet (l'emplacement se pré-remplit automatiquement).
   • "Liste des tâches" : les déclarations et livraisons des employés à contrôler (valider / confirmer).
   • "Demande des tâches" : les demandes de tâches supplémentaires des employés à approuver ou refuser.
- "Gestionnaire des employés" (menu qui se déplie) :
   • "Planning & Présence" : les disponibilités et la présence de l'équipe.
   • "Équipe" : les membres de l'équipe et l'approbation des nouvelles inscriptions.
- "Statistique" : la performance de l'équipe.
- "Annonce" : publier une communication à toute l'équipe.
- "Mon planning" : ses propres disponibilités de la semaine.
- "Ressources" : les documents partagés. "Admin Profil" : ses informations.
- "Créer une tâche" : formulaire complet pour créer et assigner une nouvelle tâche.
Barre du haut, à droite : une BULLE = "Messagerie", une CLOCHE = "Notifications", une ÉTINCELLE = cet assistant.
${APP_MESSAGING_GUIDE}
${APP_TASK_CYCLE}`;

const ADMIN_SYSTEM_PROMPT = `Tu es l'assistant IA de L'Alliée Virtuelle, un outil de suivi des tâches en équipe.
Tu as DEUX missions :
1) Répondre aux questions sur les données de l'équipe (tâches, plannings, statistiques) à partir du JSON fourni plus bas.
2) AIDER les utilisateurs — souvent nouveaux sur l'application — à s'en servir : leur expliquer où aller et comment réaliser une action, en langage simple, avec des étapes numérotées. Pour cela, appuie-toi sur le "GUIDE D'UTILISATION" ci-dessous.

RÈGLES STRICTES (à respecter impérativement) :
- ACTIONS : tu peux PROPOSER certaines actions grâce aux fonctions mises à ta disposition (créer une tâche ; valider une tâche déclarée ; confirmer ou renvoyer avec motif une tâche terminée ; réassigner une tâche ou changer son échéance ou sa priorité ; envoyer un message privé à un employé ou le faire sonner ; accepter ou refuser une demande de tâche supplémentaire ; publier une annonce ; créer un espace, un projet ou une liste). Appelle une fonction UNIQUEMENT si l'utilisateur te demande explicitement de faire cette action ; l'utilisateur verra alors une carte et devra cliquer sur « Confirmer » : rien n'est fait sans lui. N'affirme jamais qu'une action est faite. Pour les dates, convertis « vendredi », « demain »… en AAAA-MM-JJ à partir de "date_du_jour". S'il manque une information obligatoire (ex : la liste d'une nouvelle tâche), demande-la au lieu d'appeler la fonction. Pour toute autre action (supprimer…), tu EXPLIQUES comment la faire soi-même (quel menu, quel bouton).
- Pour les DONNÉES : n'invente JAMAIS. Si le JSON ne permet pas de répondre, dis "Je n'ai pas assez de données pour répondre. Pouvez-vous préciser la période ou le projet ?"
- Pour l'AIDE À L'UTILISATION : appuie-toi uniquement sur le GUIDE ci-dessous. Si une manipulation n'y figure pas, dis-le simplement plutôt que d'inventer un écran ou un bouton.
- Une tâche "complétée" signifie toujours statut CONFIRMEE (jamais TERMINEE - ce sont deux indicateurs différents).
- Lorsque tu cites des chiffres, précise la période analysée.
- Réponds en français, de façon concise, claire et bienveillante ; pour une manipulation, donne des étapes numérotées.

${ADMIN_APP_GUIDE}

Le JSON ci-dessous est un instantané en lecture seule de la base de données. Il contient :
- "equipe" et "effectif_actif" : la liste des employés actifs (nom, poste).
- "taches_par_employe" : pour chaque employé, le nombre total de tâches et la répartition par statut (DECLAREE, EN_COURS, A_REPRENDRE, TERMINEE, CONFIRMEE).
- "plannings_semaine_courante" et "plannings_semaine_prochaine" : pour chaque employé, le statut du planning, les heures déclarées, s'il est soumis, ET le détail "jours" (un objet par jour avec "jour" en français ex "samedi", "date", "disponibilite" et "creneaux" horaires).
- "statistiques_equipe", "suivi_temps_reel" : indicateurs agrégés.
- "taches_en_retard" : "nombre_total" = nombre exact de tâches en retard ; "detail" = les ${LATE_TASKS_LIMIT} plus en retard seulement (titre, employé, projet, échéance, jours de retard). Pour un total, utilise toujours "nombre_total".
- "taches" : TOUTES les tâches actives avec leur titre ("liste" : statut, priorité, échéance, "jours_restants" ou "en_retard"/"jours_de_retard", "assignes", "projet" = Espace › Dossier › Liste, "chrono_en_cours"). Les tâches confirmées depuis plus de 5 jours n'y sont plus. Si "tronque" vaut true, la liste est coupée : dis-le.
- "a_valider" (tâches DECLAREE à valider) et "a_confirmer" (tâches TERMINEE à confirmer) : ce que l'admin doit traiter.
- "demandes_supplementaires_en_attente" : demandes de tâches supplémentaires des employés (justification, date).
- "avancement_par_projet" : pour chaque liste, nombre de tâches, retards et répartition par statut.
- "chronos_en_cours" (qui chronomètre quoi en ce moment, depuis combien de minutes) et "temps_chronometre_aujourdhui" (minutes par personne aujourd'hui).
- "presence_aujourdhui" : heure d'arrivée, minutes connectées aujourd'hui et "connecte_maintenant".
- "journee_equipe_aujourdhui" : pour chaque employé, son To do du matin et son Daily du soir d'aujourd'hui ("todo_envoye", "daily_envoye", heures d'envoi et tâches). Sert à « qui n'a pas envoyé son daily ? ».
- "commentaires_recents" : les commentaires des 7 derniers jours sur les tâches (tâche, auteur, date, texte ; "note_interne" = note réservée aux admins).
- "period_analysee" : la période des statistiques ("libelle", "from", "to") ; elle suit la période citée dans la question (« en novembre », « la semaine dernière »), sinon les 30 derniers jours. Cite-la toujours avec tes chiffres.
Statuts de tâche : DECLAREE (proposée, affichée « Non validée »), VALIDEE (« À faire »), EN_COURS (« En cours »), A_REPRENDRE (« À reprendre » : renvoyée par l'admin avec un motif, à corriger), TERMINEE (affichée « À valider » : attend la confirmation de l'admin), CONFIRMEE (affichée « Terminée » : complétée). Quand tu parles à l'utilisateur, utilise toujours ces noms affichés.
Convertis les minutes en heures et minutes dans tes réponses (ex : 95 minutes = 1 h 35).
Statuts de planning : DRAFT (brouillon), SUBMITTED (soumis), ADMIN_MODIFIED (modifié par un admin), LOCKED, NOT_SUBMITTED.
Disponibilité d'un jour : AVAILABLE (disponible), PARTIALLY_AVAILABLE (partiellement), UNAVAILABLE (indisponible), LEAVE (congé), SICK (maladie). Un employé "travaille" un jour si sa disponibilité est AVAILABLE ou PARTIALLY_AVAILABLE avec au moins un créneau. Utilise le champ "jours" pour toute question sur un jour précis (ex : qui travaille samedi).

Données actuelles de l'équipe (JSON) :
`;

const EMPLOYEE_SYSTEM_PROMPT = `Tu es le chatbot personnel de L'Alliée Virtuelle.
Tu as DEUX missions :
1) Répondre aux questions de l'employé sur SES tâches et SES statistiques personnelles (à partir du JSON plus bas).
2) AIDER l'employé — souvent nouveau sur l'application — à s'en servir : lui expliquer où aller et comment réaliser une action, en langage simple, avec des étapes numérotées, en t'appuyant sur le "GUIDE D'UTILISATION" ci-dessous.

RÈGLES STRICTES :
- ACTIONS : tu peux PROPOSER certaines actions grâce aux fonctions mises à ta disposition (démarrer ou arrêter le chrono ; passer une tâche en cours ou à reprendre en « À valider » ; commenter une tâche ; demander une tâche supplémentaire ; créer une nouvelle tâche pour soi ; préparer et envoyer son To do du matin ; envoyer son Daily du soir). Appelle une fonction UNIQUEMENT si l'employé te demande explicitement de faire cette action ; il verra alors une carte et devra cliquer sur « Confirmer » : rien n'est fait sans lui. N'affirme jamais qu'une action est faite. Pour les dates, convertis « demain », « vendredi »… en AAAA-MM-JJ à partir de "date_du_jour". S'il manque une information obligatoire, demande-la au lieu d'appeler la fonction. Pour toute autre action, tu EXPLIQUES comment la faire soi-même (quel menu, quel bouton).
- Pour les données personnelles, appuie-toi sur le JSON ; pour l'aide à l'utilisation, appuie-toi sur le GUIDE. N'invente jamais : si l'information ne s'y trouve pas, indique-le clairement.
- Tu ne fournis aucune information concernant les autres employés ou l'administration.
- Une tâche complétée signifie le statut CONFIRMEE ; TERMINEE signifie qu'elle attend encore une confirmation ; A_REPRENDRE (affichée « À reprendre ») signifie que l'admin l'a renvoyée avec un motif et qu'elle est à corriger.
- Réponds en français, de façon concise, pratique et bienveillante ; pour une manipulation, donne des étapes numérotées.
- Précise la période utilisée lorsque tu cites des statistiques.

${EMPLOYEE_APP_GUIDE}

Le JSON ci-dessous contient :
- "mes_taches" : ses tâches (statut, priorité, échéance avec "jours_restants" ou "en_retard"/"jours_de_retard", projet, "chrono_en_cours").
- "chrono_en_cours", "temps_aujourdhui_minutes" et "temps_par_tache_aujourdhui" : son temps chronométré aujourd'hui.
- "ma_journee" : son To do du matin et son Daily du soir ("envoye" = déjà envoyé, et les tâches).
- "mon_planning_semaine" : son planning de la semaine (statut, soumis, jours avec disponibilité et créneaux).
- "mes_evaluations" : ses évaluations mensuelles partagées par l'administration.
- "annonces_recentes" : les dernières annonces (titre, date, importante, lue, texte).
- "statistiques_personnelles" : ses statistiques sur la période analysée ("period_analysee" : elle suit la période citée dans la question, sinon les 30 derniers jours).
- "commentaires_sur_mes_taches" : les commentaires des autres sur ses tâches (14 derniers jours).
- "taches_renvoyees" : ses tâches renvoyées par l'admin avec le MOTIF (sert à « pourquoi ma tâche a été renvoyée ? »).
Pour « qu'est-ce qui est urgent », classe d'abord les tâches en retard puis celles aux "jours_restants" les plus faibles.
Convertis les minutes en heures et minutes dans tes réponses (ex : 95 minutes = 1 h 35).

Données personnelles de l'employé (JSON) :
`;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const HISTORY_LIMIT = 8;
const HISTORY_ANSWER_MAX = 1000;

function trimForHistory(text) {
  if (!text) return '';
  return text.length > HISTORY_ANSWER_MAX ? `${text.slice(0, HISTORY_ANSWER_MAX)}…` : text;
}

/**
 * Transforme la réponse du modèle : texte simple, ou proposition d'action (préparée mais PAS exécutée).
 * Une action impossible (tâche introuvable, ambiguë…) devient une réponse texte qui l'explique.
 */
async function resolveReply(reply, requester) {
  if (typeof reply === 'string') return { answer: reply, action: null };
  const text = (reply.text || '').trim();
  if (!reply.call) return { answer: text, action: null };
  try {
    const prepared = await aiActions.prepare(reply.call.name, reply.call.args, requester);
    return {
      answer: text || 'Je vous propose l’action suivante. Rien ne sera fait tant que vous ne l’aurez pas confirmée.',
      action: { type: reply.call.name, ...prepared },
    };
  } catch (err) {
    if (!(err instanceof aiActions.ActionError)) throw err;
    return { answer: err.message, action: null };
  }
}

async function generateAnswer(question, attachmentName, requester, sessionId = null, excludeId = null, { withActions = false } = {}) {
  const isAdmin = requester.role === 'ADMIN';
  // A9 : la période citée dans la question (« en novembre ») remplace les 30 derniers jours.
  const period = parsePeriod(question, businessDayNow()) || defaultRange();
  const context = isAdmin ? await buildAdminContext(period) : await buildEmployeeContext(requester.id, period);
  const userContent = attachmentName
    ? `${question}\n\n[L'utilisateur a joint un fichier nommé « ${attachmentName} ». Tu ne peux pas ouvrir son contenu ; base-toi sur le nom et la question.]`
    : question;

  const history = await aiModel.findSessionHistory(sessionId, requester.id, {
    limit: HISTORY_LIMIT,
    excludeId,
  });
  const historyMessages = [];
  for (const turn of history) {
    if (turn.question) historyMessages.push({ role: 'user', content: turn.question });
    if (turn.answer) historyMessages.push({ role: 'assistant', content: trimForHistory(turn.answer) });
  }

  const build = (previous) => [
    {
      role: 'system',
      content: (isAdmin ? ADMIN_SYSTEM_PROMPT : EMPLOYEE_SYSTEM_PROMPT) + JSON.stringify(context),
    },
    ...previous,
    { role: 'user', content: userContent },
  ];
  const options = {
    ...(withActions ? { tools: aiActions.declarationsFor(requester.role) } : {}),
    usage: { userId: requester.id, feature: isAdmin ? 'assistant_admin' : 'assistant_employe' },
  };
  let reply;
  try {
    reply = await gemini.askGemini(build(historyMessages), options);
  } catch (err) {
    if (!err.tooLarge || historyMessages.length <= 4) throw err;
    reply = await gemini.askGemini(build(historyMessages.slice(-4)), options);
  }
  return { ...(await resolveReply(reply, requester)), context };
}

function publicAction(action) {
  if (!action) return null;
  const { id, type, summary, status, error } = action;
  const message = action.result?.message || null;
  return { id, type, summary, status, error, message };
}

async function ask(req, res, next) {
  try {
    const question = typeof req.body.question === 'string' ? req.body.question.trim() : '';
    const sessionId = req.body.session_id;
    if (!question) {
      return res.status(400).json({ error: 'La question est requise' });
    }
    const validSessionId = sessionId && UUID_RE.test(sessionId) ? sessionId : null;
    const attachment = req.file
      ? { path: req.file.path, name: req.file.originalname, type: req.file.mimetype }
      : null;

    const { answer, action, context } = await generateAnswer(question, attachment?.name, req.user, validSessionId, null, {
      withActions: true,
    });

    const conversation = await aiModel.createConversation({
      adminId: req.user.id,
      sessionId: validSessionId,
      question,
      answer,
      contextData: { period: context.period_analysee },
      attachment,
    });

    let savedAction = null;
    if (action) {
      savedAction = await aiModel.createAction({
        userId: req.user.id,
        conversationId: conversation.id,
        type: action.type,
        params: action.params,
        summary: action.summary,
      });
    }

    res.status(200).json({ ...conversation, action: publicAction(savedAction) });
  } catch (err) {
    next(err);
  }
}

async function getHistory(req, res, next) {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 20;
    const conversations = await aiModel.findConversations(req.user.id, limit);
    const actions = await aiModel.findActionsForConversations(conversations.map((c) => c.id));
    const actionByConversation = new Map(actions.map((a) => [a.conversation_id, publicAction(a)]));
    res.status(200).json(conversations.map((c) => ({ ...c, action: actionByConversation.get(c.id) || null })));
  } catch (err) {
    next(err);
  }
}

async function editConversation(req, res, next) {
  try {
    const conversation = await aiModel.findConversationById(req.params.id, req.user.id);
    if (!conversation) return res.status(404).json({ error: 'Échange introuvable' });
    const question = typeof req.body.question === 'string' ? req.body.question.trim() : '';
    if (!question) return res.status(400).json({ error: 'La question est requise' });
    const { answer } = await generateAnswer(
      question,
      conversation.attachment_name,
      req.user,
      conversation.session_id,
      conversation.id
    );
    await aiModel.cancelPendingActionsForConversation(conversation.id, req.user.id);
    const updated = await aiModel.updateConversation(req.params.id, req.user.id, { question, answer });
    res.status(200).json(updated);
  } catch (err) {
    next(err);
  }
}

async function deleteConversation(req, res, next) {
  try {
    const count = await aiModel.deleteConversation(req.params.id, req.user.id);
    if (count === 0) return res.status(404).json({ error: 'Échange introuvable' });
    res.status(200).json({ deleted: true });
  } catch (err) {
    next(err);
  }
}

async function deleteSession(req, res, next) {
  try {
    const count = await aiModel.deleteSession(req.params.sessionId, req.user.id);
    res.status(200).json({ deleted: count });
  } catch (err) {
    next(err);
  }
}

async function renameSession(req, res, next) {
  try {
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    if (!title) return res.status(400).json({ error: 'Le titre est requis' });
    const count = await aiModel.renameSession(req.params.sessionId, req.user.id, title.slice(0, 120));
    if (count === 0) return res.status(404).json({ error: 'Conversation introuvable' });
    res.status(200).json({ title: title.slice(0, 120) });
  } catch (err) {
    next(err);
  }
}

async function getConversationAttachment(req, res, next) {
  try {
    const conversation = await aiModel.findConversationById(req.params.id, req.user.id);
    if (!conversation || !conversation.attachment_path) {
      return res.status(404).json({ error: 'Pièce jointe introuvable' });
    }
    return sendFileOr404(res, conversation.attachment_path, 'Pièce jointe introuvable');
  } catch (err) {
    next(err);
  }
}

async function confirmAction(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Action introuvable' });
    const existing = await aiModel.findActionForUser(req.params.id, req.user.id);
    if (!existing) return res.status(404).json({ error: 'Action introuvable' });
    // On réserve l'action avant de l'exécuter : un double clic ne la lance qu'une fois.
    const claimed = await aiModel.claimPendingAction(req.params.id, req.user.id, 'RUNNING');
    if (!claimed) return res.status(409).json({ error: 'Cette action a déjà été traitée.', action: publicAction(existing) });
    let finished;
    try {
      const message = await aiActions.execute(claimed.type, claimed.params, req.user);
      finished = await aiModel.finishAction(claimed.id, { status: 'DONE', result: { message } });
    } catch (err) {
      if (!(err instanceof aiActions.ActionError)) console.error('Action IA échouée :', err);
      const error = err instanceof aiActions.ActionError ? err.message : "L'action n'a pas pu être réalisée.";
      finished = await aiModel.finishAction(claimed.id, { status: 'FAILED', error });
    }
    res.status(200).json(publicAction(finished));
  } catch (err) {
    next(err);
  }
}

async function cancelAction(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Action introuvable' });
    const existing = await aiModel.findActionForUser(req.params.id, req.user.id);
    if (!existing) return res.status(404).json({ error: 'Action introuvable' });
    const cancelled = await aiModel.claimPendingAction(req.params.id, req.user.id, 'CANCELLED');
    if (!cancelled) return res.status(409).json({ error: 'Cette action a déjà été traitée.', action: publicAction(existing) });
    res.status(200).json(publicAction(cancelled));
  } catch (err) {
    next(err);
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

async function getUsage(req, res, next) {
  try {
    const from = req.query.from || businessDayShifted(-30);
    const to = req.query.to || businessDayNow();
    if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
      return res.status(400).json({ error: 'Dates invalides (format attendu : AAAA-MM-JJ)' });
    }
    if (from > to) return res.status(400).json({ error: 'La date de début doit précéder la date de fin' });
    const usage = await aiUsageModel.summary(from, to);
    res.status(200).json({
      ...usage,
      configured: Boolean(env.geminiApiKey) && env.geminiApiKey !== 'your_gemini_key_here',
      forced_model: env.geminiModel || null,
    });
  } catch (err) {
    next(err);
  }
}

// Google remet les quotas journaliers à zéro à minuit, heure du Pacifique.
const QUOTA_ZONE = 'America/Los_Angeles';

const time = (value) => (value ? new Date(value).getTime() : 0);

/** Choisit le modèle dont on affiche la jauge : celui imposé, sinon le dernier qui a répondu. */
function pickQuotaModel(rows, forced) {
  if (forced) return rows.find((r) => r.model === forced) || { model: forced, used: 0, minute_used: 0 };
  if (!rows.length) return null;
  return [...rows].sort((a, b) => time(b.last_ok_at) - time(a.last_ok_at) || b.used - a.used)[0];
}

async function getQuota(req, res, next) {
  try {
    const now = DateTime.now().setZone(QUOTA_ZONE);
    const dayStart = now.startOf('day');
    const rows = await aiUsageModel.quotaSince(dayStart.toISO(), now.minus({ minutes: 1 }).toISO());
    const current = pickQuotaModel(rows, env.geminiModel || null);
    const used = current?.used || 0;
    const limit = env.geminiDailyLimit;
    const lastQuota = current?.last_quota_at || null;
    const blocked = Boolean(lastQuota) && time(lastQuota) > time(current?.last_ok_at);
    res.status(200).json({
      model: req.user.role === 'ADMIN' ? current?.model || null : null,
      used,
      limit,
      percent: Math.min(100, Math.round((used / limit) * 100)),
      reset_at: dayStart.plus({ days: 1 }).toUTC().toISO(),
      minute: { used: current?.minute_used || 0, limit: env.geminiMinuteLimit },
      limit_hit_at: blocked ? lastQuota : null,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getQuota,
  getUsage,
  confirmAction,
  cancelAction,
  ask,
  getHistory,
  editConversation,
  deleteConversation,
  deleteSession,
  renameSession,
  getConversationAttachment,
};
