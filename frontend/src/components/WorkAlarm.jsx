import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { startAlarm } from '../utils/alarmSound';
import { IconBell, IconClock } from './icons';
import '../styles/work-alarm.css';

export default function WorkAlarm({ alarm, onClose }) {
  useEffect(() => {
    if (!alarm) return undefined;
    const sound = startAlarm({ soundId: alarm.sound?.soundId, customUrl: alarm.sound?.customUrl });
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(alarm.title, { body: alarm.message, tag: 'work-alarm' });
      } catch {
        // Notification système indisponible : la fenêtre et le son suffisent.
      }
    }
    function onKey(event) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => {
      sound.stop();
      document.removeEventListener('keydown', onKey);
    };
  }, [alarm, onClose]);

  if (!alarm) return null;
  return createPortal(
    <div className="work-alarm-backdrop" role="presentation">
      <div
        className={`work-alarm work-alarm--${alarm.kind}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="work-alarm-title"
        aria-describedby="work-alarm-text"
      >
        <span className="work-alarm-icon" aria-hidden="true">
          {alarm.kind === 'ring' ? <IconBell /> : <IconClock />}
        </span>
        <h2 id="work-alarm-title">{alarm.title}</h2>
        <p id="work-alarm-text">{alarm.message}</p>
        <button type="button" className="btn-primary work-alarm-stop" onClick={onClose} autoFocus>
          Arrêter l’alarme
        </button>
      </div>
    </div>,
    document.body
  );
}
