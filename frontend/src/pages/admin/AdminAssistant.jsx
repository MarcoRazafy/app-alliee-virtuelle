import {
  IconAlert, IconBarChart, IconCheckCircle, IconClock, IconMegaphone, IconPencil, IconPlus, IconSparkle, IconUsers,
} from '../../components/icons';
import AssistantPage from '../../components/assistant/AssistantPage';

const CATEGORIES = [
  {
    label: 'Analyser',
    icon: IconBarChart,
    prompts: [
      'Qui est en retard sur ses tâches en ce moment ?',
      "Résume l'activité de l'équipe sur les 7 derniers jours",
      "Quel employé a travaillé le plus d'heures cette semaine ?",
    ],
  },
  {
    label: 'Agir',
    icon: IconSparkle,
    prompts: [
      'Crée une tâche pour un employé',
      'Quelles tâches attendent ma confirmation ?',
      'Envoie un rappel aux employés en retard',
    ],
  },
  {
    label: 'Rédiger',
    icon: IconPencil,
    prompts: [
      "Rédige une annonce pour l'équipe",
      'Écris un message de félicitations',
      'Prépare le bilan du mois',
    ],
  },
];

const CHIPS = [
  { label: 'Créer une tâche', icon: IconPlus, text: 'Crée une tâche pour ' },
  { label: 'Qui est en retard ?', icon: IconAlert, text: 'Qui est en retard sur ses tâches en ce moment ?' },
  { label: 'Résumé de semaine', icon: IconBarChart, text: "Résume l'activité de l'équipe sur les 7 derniers jours" },
  { label: 'Annonce', icon: IconMegaphone, text: "Rédige une annonce pour l'équipe : " },
  { label: 'Présence', icon: IconUsers, text: "Qui est connecté aujourd'hui et depuis combien de temps ?" },
  { label: 'À confirmer', icon: IconCheckCircle, text: 'Quelles tâches attendent ma confirmation ?' },
  { label: 'Heures', icon: IconClock, text: "Combien d'heures l'équipe a travaillé cette semaine ?" },
];

function AdminAssistant() {
  return (
    <AssistantPage
      backTo="/admin"
      categories={CATEGORIES}
      chips={CHIPS}
      welcomeTitle="Bonjour, que voulez-vous savoir ?"
      welcomeSubtitle="Analyse de l'équipe, actions sur les tâches ou rédaction : je prépare, vous confirmez."
      placeholder="Demandez une analyse, une action ou un texte…"
      hint="L'assistant peut proposer une action : rien n'est fait sans votre confirmation."
      typingLabel="Analyse des données"
      allowAttachments
    />
  );
}

export default AdminAssistant;
