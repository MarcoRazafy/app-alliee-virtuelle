import EmployeeLayout from '../components/employee/EmployeeLayout';
import {
  IconAlert, IconBarChart, IconCalendarCheck, IconCheckCircle, IconChecklist, IconClock, IconPlay, IconSparkle, IconTrendingUp,
} from '../components/icons';
import AssistantPage from '../components/assistant/AssistantPage';

const CATEGORIES = [
  {
    label: 'Mes tâches',
    icon: IconChecklist,
    prompts: [
      'Quelles sont mes tâches les plus urgentes ?',
      'Ai-je des tâches en retard ?',
      'Quelles tâches attendent une confirmation ?',
    ],
  },
  {
    label: 'Agir',
    icon: IconSparkle,
    prompts: [
      'Démarre le chrono sur ma tâche en cours',
      'Prépare ma To do du jour',
      'Crée une tâche pour moi',
    ],
  },
  {
    label: 'Mes stats',
    icon: IconBarChart,
    prompts: [
      'Résume ma progression de cette semaine.',
      "Combien d'heures ai-je travaillé cette semaine ?",
      'Quelle tâche dois-je traiter en premier ?',
    ],
  },
];

const CHIPS = [
  { label: 'Urgent', icon: IconAlert, text: 'Quelles sont mes tâches les plus urgentes ?' },
  { label: 'Démarrer le chrono', icon: IconPlay, text: 'Démarre le chrono sur ' },
  { label: 'Ma To do', icon: IconCalendarCheck, text: 'Prépare ma To do du jour' },
  { label: 'Mon Daily', icon: IconCheckCircle, text: "Aide-moi à remplir mon Daily d'aujourd'hui" },
  { label: 'Ma semaine', icon: IconTrendingUp, text: 'Résume ma progression de cette semaine.' },
  { label: 'Mes heures', icon: IconClock, text: "Combien d'heures ai-je travaillé cette semaine ?" },
];

function EmployeeAssistant() {
  return (
    <EmployeeLayout
      title="Chatbot"
      breadcrumb={[{ label: 'Accueil', to: '/dashboard' }, { label: 'Chatbot' }]}
      subtitle="Assistant personnel"
    >
      <AssistantPage
        backTo="/dashboard"
        categories={CATEGORIES}
        chips={CHIPS}
        welcomeTitle="Bonjour, comment puis-je vous aider ?"
        welcomeSubtitle="Vos tâches, votre chrono, votre To do et vos stats : je prépare, vous confirmez. Je n'accède pas aux données privées de vos collègues."
        placeholder="Ex. Quelle tâche dois-je traiter en premier ?"
        hint="Le chatbot peut proposer une action (chrono, To do, Daily, tâche…) : rien n'est fait sans votre confirmation."
        typingLabel="Analyse de vos données"
        maxLength={1200}
      />
    </EmployeeLayout>
  );
}

export default EmployeeAssistant;
