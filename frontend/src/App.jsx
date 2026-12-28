import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { heartbeatSession, signalSessionDisconnect } from './services/sessionService';
import { getUser } from './services/auth';
import useAuthStore, { FORCED_LOGOUT_KEY, SESSION_ENDED_MESSAGE, SESSION_LOST_EVENT } from './store/authStore';
import { formatDurationLabel, formatLimit, limitCheckDelayMs, limitWarningMessage } from './utils/connectionLimit';
import { setNotificationSound, unlockAlarmSound } from './utils/alarmSound';
import { enablePush, getPermission, isPushSupported, isSubscribed } from './services/push';
import { getSocket } from './services/socket';
import WorkAlarm from './components/WorkAlarm';
import * as alarmSoundService from './services/alarmSoundService';
import InstallPrompt from './components/InstallPrompt';
import AnnouncementPopup from './components/AnnouncementPopup';
import DeadlineReminder from './components/DeadlineReminder';
import BirthdayPoster from './components/BirthdayPoster';
import NewYearGreeting from './components/NewYearGreeting';
import MessagingDock from './components/messaging/MessagingDock';
import Login from './pages/Login';
import AdminLayout from './components/admin/AdminLayout';
import ProtectedRoute from './components/ProtectedRoute';
import RouteFallback from './components/RouteFallback';

const Register = lazy(() => import('./pages/Register'));
const About = lazy(() => import('./pages/About'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Workspace = lazy(() => import('./pages/Workspace'));
const MyTasks = lazy(() => import('./pages/MyTasks'));
const TaskDetail = lazy(() => import('./pages/TaskDetail'));
const TaskDetailModal = lazy(() => import('./pages/TaskDetail').then((m) => ({ default: m.TaskDetailModal })));
const MyDay = lazy(() => import('./pages/MyDay'));
const TaskLists = lazy(() => import('./pages/TaskLists'));
const MyStats = lazy(() => import('./pages/MyStats'));
const Planning = lazy(() => import('./pages/Planning'));
const Messaging = lazy(() => import('./pages/Messaging'));
const Profile = lazy(() => import('./pages/Profile'));
const Resources = lazy(() => import('./pages/Resources'));
const EmployeeAssistant = lazy(() => import('./pages/EmployeeAssistant'));
const Announcements = lazy(() => import('./pages/Announcements'));
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const AdminCreateTask = lazy(() => import('./pages/admin/AdminCreateTask'));
const CreateTaskModal = lazy(() => import('./pages/admin/AdminCreateTask').then((m) => ({ default: m.CreateTaskModal })));
const AdminListView = lazy(() => import('./pages/admin/AdminListView'));
const AdminTasksToValidate = lazy(() => import('./pages/admin/AdminTasksToValidate'));
const AdminDaily = lazy(() => import('./pages/admin/AdminDaily'));
const AdminLateTasks = lazy(() => import('./pages/admin/AdminLateTasks'));
const AdminTaskRequests = lazy(() => import('./pages/admin/AdminTaskRequests'));
const AdminStatistics = lazy(() => import('./pages/admin/AdminStatistics'));
const AdminPlanningPresence = lazy(() => import('./pages/admin/AdminPlanningPresence'));
const AdminAssistant = lazy(() => import('./pages/admin/AdminAssistant'));
const AdminUsers = lazy(() => import('./pages/admin/AdminUsers'));
const AdminUserProfile = lazy(() => import('./pages/admin/AdminUserProfile'));
const AdminMessaging = lazy(() => import('./pages/admin/AdminMessaging'));
const AdminResources = lazy(() => import('./pages/admin/AdminResources'));
const AdminResourcePage = lazy(() => import('./pages/admin/AdminResourcePage'));
const ResourcePageView = lazy(() => import('./pages/ResourcePageView'));
const AdminProfile = lazy(() => import('./pages/admin/AdminProfile'));
const AdminMailbox = lazy(() => import('./pages/admin/AdminMailbox'));

function AdminRoute({ children }) {
  return (
    <ProtectedRoute role="ADMIN">
      <AdminLayout>{children}</AdminLayout>
    </ProtectedRoute>
  );
}

function App() {
  useEffect(() => {
    function onStorage(event) {
      if (event.key !== FORCED_LOGOUT_KEY || !event.newValue) return;
      let message = null;
      try {
        message = JSON.parse(event.newValue).message;
      } catch {
      }
      const store = useAuthStore.getState();
      if (store.isAuthenticated) store.forceLogout(message, { broadcast: false });
      else if (message && message !== SESSION_ENDED_MESSAGE && (!store.error || store.error === SESSION_ENDED_MESSAGE)) {
        useAuthStore.setState({ error: message });
      }
    }
    function onSessionLost() {
      const store = useAuthStore.getState();
      if (store.isAuthenticated) store.forceLogout(SESSION_ENDED_MESSAGE);
    }
    window.addEventListener('storage', onStorage);
    window.addEventListener(SESSION_LOST_EVENT, onSessionLost);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(SESSION_LOST_EVENT, onSessionLost);
    };
  }, []);

  const [workAlarm, setWorkAlarm] = useState(null);
  const limitSecondsRef = useRef(8 * 3600);
  const closeWorkAlarm = useCallback(() => setWorkAlarm(null), []);
  const alarmSoundRef = useRef({ soundId: 'bip', customUrl: null });
  const remindersRef = useRef([]);
  const authUser = useAuthStore((state) => state.user);

  useEffect(() => {
    if (!authUser) return undefined;
    let cancelled = false;
    async function loadAlarmSound() {
      try {
        const pref = await alarmSoundService.getAlarmSound();
        let customUrl = null;
        if (pref.sound === 'custom' && pref.custom) customUrl = URL.createObjectURL(await alarmSoundService.getAlarmSoundFile());
        if (cancelled) return;
        if (alarmSoundRef.current.customUrl) URL.revokeObjectURL(alarmSoundRef.current.customUrl);
        alarmSoundRef.current = { soundId: pref.sound, customUrl };
        setNotificationSound(pref.notification_sound);
        remindersRef.current = await alarmSoundService.getReminders().catch(() => []);
      } catch {
        // Sonnerie par défaut si la préférence ne se charge pas.
      }
    }
    loadAlarmSound();
    window.addEventListener(alarmSoundService.ALARM_SOUND_CHANGED, loadAlarmSound);
    return () => {
      cancelled = true;
      window.removeEventListener(alarmSoundService.ALARM_SOUND_CHANGED, loadAlarmSound);
    };
  }, [authUser?.id, authUser?.role]);

  // Un administrateur peut faire retentir la sonnerie de l'utilisateur depuis la page Équipe.
  useEffect(() => {
    if (!authUser) return undefined;
    const socket = getSocket();
    function onRing({ from } = {}) {
      setWorkAlarm({
        kind: 'ring',
        sound: alarmSoundRef.current,
        title: 'On vous appelle',
        message: `${from || 'Un administrateur'} fait sonner votre alarme.`,
      });
    }
    socket.on('alarm:ring', onRing);
    return () => socket.off('alarm:ring', onRing);
  }, [authUser?.id]);

  useEffect(() => {
    if (!authUser || !isPushSupported()) return undefined;
    const permission = getPermission();
    if (permission === 'denied') return undefined;
    if (permission === 'granted') {
      isSubscribed().then((on) => !on && enablePush()).catch(() => {});
      return undefined;
    }
    let asked = false;
    try {
      asked = localStorage.getItem('push-auto-asked') === '1';
    } catch {
      asked = false;
    }
    if (asked) return undefined;
    function askOnce() {
      window.removeEventListener('pointerdown', askOnce);
      try {
        localStorage.setItem('push-auto-asked', '1');
      } catch {
        // stockage indisponible : on redemandera à la prochaine visite
      }
      enablePush().catch(() => {});
    }
    window.addEventListener('pointerdown', askOnce);
    return () => window.removeEventListener('pointerdown', askOnce);
  }, [authUser?.id]);

  useEffect(() => {
    window.addEventListener('pointerdown', unlockAlarmSound, { passive: true });
    window.addEventListener('keydown', unlockAlarmSound);
    return () => {
      window.removeEventListener('pointerdown', unlockAlarmSound);
      window.removeEventListener('keydown', unlockAlarmSound);
    };
  }, []);

  useEffect(() => {
    let limitTimer = null;
    let warned = false;
    const firedKey = () => `reminders-fired:${new Date().toLocaleDateString('fr-CA')}`;
    const wasFired = (id) => { try { return JSON.parse(localStorage.getItem(firedKey()) || '[]').includes(id); } catch { return false; } };
    function fireReminder(reminder, message) {
      try { localStorage.setItem(firedKey(), JSON.stringify([...JSON.parse(localStorage.getItem(firedKey()) || '[]'), reminder.id])); } catch { /* stockage indisponible */ }
      setWorkAlarm({ kind: 'reminder', sound: alarmSoundRef.current, title: reminder.label, message });
    }
    function checkTimeReminders() {
      const now = new Date();
      const minutes = now.getHours() * 60 + now.getMinutes();
      remindersRef.current
        .filter((r) => r.enabled && r.kind === 'time' && !wasFired(r.id))
        .forEach((r) => {
          const [h, m] = r.at_time.split(':').map(Number);
          if (minutes >= h * 60 + m && minutes < h * 60 + m + 10) fireReminder(r, `Il est ${r.at_time}.`);
        });
    }
    const reminderTimer = window.setInterval(checkTimeReminders, 15000);

    function applyHeartbeat(data) {
      clearTimeout(limitTimer);
      if (data?.forced_logout) {
        setWorkAlarm({
          kind: 'reached',
          sound: alarmSoundRef.current,
          title: `Vous avez déjà travaillé ${formatLimit(limitSecondsRef.current).replace(/ /g, '\u00a0')}`,
          message: data.message,
        });
        useAuthStore.getState().forceLogout(data.message);
        return;
      }
      const limit = data?.connection_limit;
      if (!limit) return;
      if (limit.limit_seconds) limitSecondsRef.current = limit.limit_seconds;
      remindersRef.current
        .filter((r) => r.enabled && r.kind === 'worked' && !wasFired(r.id) && limit.connected_seconds >= r.after_minutes * 60)
        .forEach((r) => fireReminder(r, `Vous êtes connecté depuis ${formatDurationLabel(r.after_minutes * 60)} aujourd’hui.`));
      if (limit.warn && !warned) {
        warned = true;
        setWorkAlarm({
          kind: 'warn',
          sound: alarmSoundRef.current,
          title: `Bientôt ${formatLimit(limit.limit_seconds).replace(/ /g, '\u00a0')} de travail`,
          message: limitWarningMessage(limit),
        });
      } else if (!limit.warn) {
        warned = false;
      }
      const delay = limitCheckDelayMs(limit);
      if (delay !== null) limitTimer = setTimeout(heartbeat, delay);
    }

    function heartbeat() {
      if (!getUser()) return;
      heartbeatSession().then(applyHeartbeat).catch(() => {});
    }
    heartbeat();
    const interval = window.setInterval(heartbeat, 20000);
    function onVisible() {
      if (document.visibilityState === 'visible') heartbeat();
    }
    function onPageHide(event) {
      if (event.persisted) return;
      signalSessionDisconnect();
    }
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.clearInterval(reminderTimer);
      clearTimeout(limitTimer);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  return (
    <BrowserRouter>
      <Toaster position="top-right" />
      <WorkAlarm alarm={workAlarm} onClose={closeWorkAlarm} />
      <InstallPrompt />
      <AnnouncementPopup />
      <BirthdayPoster />
      <NewYearGreeting />
      <DeadlineReminder />
      <MessagingDock />
      <Suspense fallback={<RouteFallback />}>
        <AppRoutes />
      </Suspense>
    </BrowserRouter>
  );
}

function AppRoutes() {
  const location = useLocation();
  const backgroundLocation = location.state?.backgroundLocation;
  return (
    <>
      <Routes location={backgroundLocation || location}>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/a-propos" element={<About />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/workspace"
          element={
            <ProtectedRoute>
              <Workspace />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tasks"
          element={
            <ProtectedRoute>
              <MyTasks />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tasks/:id"
          element={
            <ProtectedRoute>
              <TaskDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/my-day"
          element={
            <ProtectedRoute>
              <MyDay />
            </ProtectedRoute>
          }
        />
        <Route
          path="/task-lists"
          element={
            <ProtectedRoute>
              <TaskLists />
            </ProtectedRoute>
          }
        />
        <Route
          path="/messaging"
          element={
            <ProtectedRoute>
              <Messaging />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <Profile />
            </ProtectedRoute>
          }
        />
        <Route
          path="/resources"
          element={
            <ProtectedRoute>
              <Resources />
            </ProtectedRoute>
          }
        />
        <Route
          path="/resources/:id"
          element={
            <ProtectedRoute>
              <ResourcePageView />
            </ProtectedRoute>
          }
        />
        <Route
          path="/stats"
          element={
            <ProtectedRoute>
              <MyStats />
            </ProtectedRoute>
          }
        />
        <Route
          path="/planning"
          element={
            <ProtectedRoute>
              <Planning />
            </ProtectedRoute>
          }
        />
        <Route
          path="/assistant"
          element={
            <ProtectedRoute>
              <EmployeeAssistant />
            </ProtectedRoute>
          }
        />
        <Route
          path="/announcements"
          element={
            <ProtectedRoute>
              <Announcements />
            </ProtectedRoute>
          }
        />

        <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
        <Route path="/admin/create-task" element={<AdminRoute><AdminCreateTask /></AdminRoute>} />
        <Route path="/admin/lists" element={<AdminRoute><AdminListView /></AdminRoute>} />
        <Route path="/admin/validate" element={<AdminRoute><AdminTasksToValidate /></AdminRoute>} />
        <Route path="/admin/daily" element={<AdminRoute><AdminDaily /></AdminRoute>} />
        <Route path="/admin/late" element={<AdminRoute><AdminLateTasks /></AdminRoute>} />
        <Route path="/admin/task-requests" element={<AdminRoute><AdminTaskRequests /></AdminRoute>} />
        <Route path="/admin/stats" element={<AdminRoute><AdminStatistics /></AdminRoute>} />
        <Route path="/admin/planning" element={<AdminRoute><AdminPlanningPresence /></AdminRoute>} />
        <Route path="/admin/assistant" element={<AdminRoute><AdminAssistant /></AdminRoute>} />
        <Route path="/admin/users" element={<AdminRoute><AdminUsers /></AdminRoute>} />
        <Route path="/admin/users/:id" element={<AdminRoute><AdminUserProfile /></AdminRoute>} />
        <Route path="/admin/messaging" element={<AdminRoute><AdminMessaging /></AdminRoute>} />
        <Route path="/admin/resources" element={<AdminRoute><AdminResources /></AdminRoute>} />
        <Route path="/admin/resources/pages/nouvelle" element={<AdminRoute><AdminResourcePage /></AdminRoute>} />
        <Route path="/admin/resources/pages/:id" element={<AdminRoute><AdminResourcePage /></AdminRoute>} />
        <Route path="/admin/resources/:id" element={<AdminRoute><ResourcePageView admin /></AdminRoute>} />
        <Route path="/admin/mailbox" element={<AdminRoute><AdminMailbox /></AdminRoute>} />
        <Route path="/admin/profile" element={<AdminRoute><AdminProfile /></AdminRoute>} />

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>

      {backgroundLocation && (
        <Routes>
          <Route
            path="/tasks/:id"
            element={
              <ProtectedRoute>
                <TaskDetailModal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/create-task"
            element={
              <ProtectedRoute role="ADMIN">
                <CreateTaskModal />
              </ProtectedRoute>
            }
          />
        </Routes>
      )}
    </>
  );
}

export default App;
