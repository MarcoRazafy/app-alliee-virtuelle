import { useEffect, useRef, useState } from 'react';
import * as service from '../services/alarmSoundService';
import { ALARM_SOUNDS, NOTIFICATION_SOUNDS, findAlarmSound, findNotificationSound } from '../utils/alarmSounds';
import { playNotificationSound, startAlarm, unlockAlarmSound } from '../utils/alarmSound';
import { formatDurationLabel } from '../utils/connectionLimit';
import { notifyError, notifySuccess } from '../utils/toast';
import { IconBell, IconClock, IconPlay, IconPlus, IconStop, IconTrash, IconX } from './icons';
import '../styles/work-alarm.css';

const MAX_BYTES = 8 * 1024 * 1024;

function Modal({ title, eyebrow, onClose, children, footer }) {
  useEffect(() => {
    const onKey = (event) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop alarm-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div className="modal-card alarm-modal" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-card-head">
          <div>
            <p className="modal-card-eyebrow">{eyebrow}</p>
            <h2>{title}</h2>
          </div>
          <button type="button" className="modal-card-close alarm-icon-btn" onClick={onClose} aria-label="Fermer">
            <IconX />
          </button>
        </div>
        <div className="alarm-modal-body">{children}</div>
        {footer && <div className="alarm-modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

const describe = (r) => (r.kind === 'time' ? `Tous les jours à ${r.at_time}` : `Après ${formatDurationLabel(r.after_minutes * 60)} de connexion`);

export default function AlarmSoundSettings() {
  const [state, setState] = useState(null);
  const [reminders, setReminders] = useState([]);
  const [picker, setPicker] = useState(false);
  const [notifPicker, setNotifPicker] = useState(false);
  const [reminderForm, setReminderForm] = useState(null);
  const [playing, setPlaying] = useState(null);
  const [busy, setBusy] = useState(false);
  const preview = useRef(null);
  const customUrl = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    service.getAlarmSound().then(setState).catch(() => setState({ sound: 'bip', custom: null }));
    service.getReminders().then(setReminders).catch(() => setReminders([]));
    return () => {
      preview.current?.stop();
      if (customUrl.current) URL.revokeObjectURL(customUrl.current);
    };
  }, []);

  const changed = () => service.notifyAlarmSoundChanged();
  const soundLabel = (id) => (id === 'custom' ? state?.custom?.file_name || 'Ma sonnerie' : findAlarmSound(id).label);

  function stopPreview() {
    preview.current?.stop();
    preview.current = null;
    setPlaying(null);
  }

  async function listen(id) {
    unlockAlarmSound();
    if (playing === id) return stopPreview();
    stopPreview();
    let url = null;
    if (id === 'custom') {
      if (!customUrl.current) customUrl.current = URL.createObjectURL(await service.getAlarmSoundFile());
      url = customUrl.current;
    }
    // Sonnerie intégrée : un extrait de 4 s. Musique importée : jouée en entier.
    preview.current = startAlarm({
      soundId: id,
      customUrl: url,
      maxSeconds: 4,
      repeat: false,
      onEnd: () => setPlaying((current) => (current === id ? null : current)),
    });
    setPlaying(id);
    return undefined;
  }

  async function choose(id) {
    try {
      setState(await service.chooseAlarmSound(id));
      changed();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible d’enregistrer la sonnerie');
    }
  }

  async function importFile(file) {
    if (!file) return undefined;
    if (file.size > MAX_BYTES) return notifyError('Sonnerie trop lourde (8 Mo au plus).');
    setBusy(true);
    try {
      setState(await service.uploadAlarmSoundFile(file));
      if (customUrl.current) URL.revokeObjectURL(customUrl.current);
      customUrl.current = null;
      changed();
      notifySuccess('Votre sonnerie est enregistrée');
    } catch (err) {
      notifyError(err.response?.data?.error || 'Import impossible');
    } finally {
      setBusy(false);
    }
    return undefined;
  }

  async function removeFile() {
    stopPreview();
    try {
      setState(await service.deleteAlarmSoundFile());
      changed();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Suppression impossible');
    }
  }

  async function saveReminder(event) {
    event.preventDefault();
    const f = reminderForm;
    const payload = f.kind === 'time'
      ? { kind: 'time', label: f.label, at_time: f.at_time }
      : { kind: 'worked', label: f.label, after_minutes: Number(f.hours || 0) * 60 + Number(f.minutes || 0) };
    try {
      const created = await service.createReminder(payload);
      setReminders((list) => [...list, created]);
      setReminderForm(null);
      changed();
      notifySuccess('Rappel ajouté');
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible d’ajouter le rappel');
    }
  }

  async function toggle(reminder) {
    try {
      const updated = await service.toggleReminder(reminder.id, !reminder.enabled);
      setReminders((list) => list.map((r) => (r.id === updated.id ? updated : r)));
      changed();
    } catch {
      notifyError('Modification impossible');
    }
  }

  async function remove(reminder) {
    if (!window.confirm(`Supprimer le rappel « ${reminder.label} » ?`)) return;
    try {
      await service.deleteReminder(reminder.id);
      setReminders((list) => list.filter((r) => r.id !== reminder.id));
      changed();
    } catch {
      notifyError('Suppression impossible');
    }
  }

  const listenButton = (id, label) => (
    <button type="button" className="alarm-icon-btn" onClick={() => listen(id)} aria-label={`${playing === id ? 'Arrêter' : 'Écouter'} : ${label}`}>
      {playing === id ? <IconStop /> : <IconPlay />}
    </button>
  );

  const soundOption = (id, label, extra = null) => (
    <li key={id} className={`alarm-option${state?.sound === id ? ' alarm-option--active' : ''}`}>
      <label className="alarm-option-choice">
        <input type="radio" name="alarm-sound" checked={state?.sound === id} onChange={() => choose(id)} />
        <span>{label}</span>
      </label>
      {extra}
      {listenButton(id, label)}
    </li>
  );

  return (
    <article className="profile-panel alarm-settings">
      <header className="profile-panel-header">
        <span><IconClock /></span>
        <div>
          <p>Alarme et rappels</p>
          <h2>Sonnerie et rappels</h2>
        </div>
      </header>

      <div className="alarm-rows">
        <div className="alarm-row">
          <div className="alarm-row-text">
            <span className="alarm-row-label">Sonnerie</span>
            <strong>{state ? soundLabel(state.sound) : '…'}</strong>
            <small>Pour l’alarme des 8 h et vos rappels.</small>
          </div>
          <div className="alarm-row-actions">
            {state && listenButton(state.sound, soundLabel(state.sound))}
            <button type="button" className="profile-secondary-button" onClick={() => setPicker(true)} disabled={!state}>
              Choisir la sonnerie
            </button>
          </div>
        </div>

        <div className="alarm-row">
          <div className="alarm-row-text">
            <span className="alarm-row-label">Son des notifications</span>
            <strong>{state ? findNotificationSound(state.notification_sound).label : '…'}</strong>
            <small>À l’arrivée d’une notification ou d’un message.</small>
          </div>
          <div className="alarm-row-actions">
            {state && state.notification_sound !== 'aucun' && (
              <button type="button" className="alarm-icon-btn" onClick={() => { unlockAlarmSound(); playNotificationSound(state.notification_sound); }} aria-label="Écouter le son des notifications">
                <IconPlay />
              </button>
            )}
            <button type="button" className="profile-secondary-button" onClick={() => setNotifPicker(true)} disabled={!state}>
              Choisir le son
            </button>
          </div>
        </div>
      </div>

      <div className="alarm-section-head">
        <h3 className="alarm-section-title">Mes rappels</h3>
        <button type="button" className="profile-secondary-button alarm-add" onClick={() => setReminderForm({ kind: 'time', label: '', at_time: '12:00', hours: 4, minutes: 0 })}>
          <IconPlus /> Ajouter un rappel
        </button>
      </div>
      {reminders.length === 0 ? (
        <p className="alarm-empty">
          <IconBell />
          <span>Aucun rappel. Ajoutez un réveil à une heure précise ou une alerte après un temps de travail.</span>
        </p>
      ) : (
        <ul className="alarm-options alarm-reminders">
          {reminders.map((r) => (
            <li key={r.id} className={`alarm-option alarm-reminder${r.enabled ? '' : ' alarm-reminder--off'}`}>
              <span className="alarm-reminder-icon" aria-hidden="true">{r.kind === 'time' ? <IconBell /> : <IconClock />}</span>
              <span className="alarm-reminder-text">
                <strong>{r.label}</strong>
                <small>{describe(r)}</small>
              </span>
              <label className="alarm-switch">
                <input type="checkbox" role="switch" checked={r.enabled} onChange={() => toggle(r)} aria-label={`${r.enabled ? 'Désactiver' : 'Activer'} « ${r.label} »`} />
                <span aria-hidden="true" />
              </label>
              <button type="button" className="alarm-icon-btn alarm-icon-btn--danger" onClick={() => remove(r)} aria-label={`Supprimer « ${r.label} »`}>
                <IconTrash />
              </button>
            </li>
          ))}
        </ul>
      )}

      {picker && state && (
        <Modal title="Choisir la sonnerie" eyebrow="Alarme et rappels" onClose={() => { stopPreview(); setPicker(false); }}
          footer={<button type="button" className="btn-primary alarm-choose" onClick={() => { stopPreview(); setPicker(false); }}>Terminé</button>}>
          <ul className="alarm-options">{ALARM_SOUNDS.map((s) => soundOption(s.id, s.label))}</ul>
          <section>
            <h3 className="alarm-group">Ma sonnerie</h3>
            {state.custom && (
              <ul className="alarm-options">
                {soundOption('custom', state.custom.file_name, (
                  <button type="button" className="alarm-icon-btn alarm-icon-btn--danger" onClick={removeFile} aria-label="Supprimer ma sonnerie"><IconTrash /></button>
                ))}
              </ul>
            )}
            <button type="button" className="btn-outline alarm-import" onClick={() => inputRef.current?.click()} disabled={busy}>
              {busy ? 'Envoi…' : state.custom ? 'Remplacer ma sonnerie' : 'Importer une sonnerie (MP3, WAV…)'}
            </button>
            <input ref={inputRef} type="file" accept="audio/*" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; importFile(file); }} />
            <p className="alarm-settings-hint">Téléchargez une sonnerie sur internet, puis importez le fichier (8 Mo au plus). La musique est jouée jusqu’à la fin.</p>
          </section>
        </Modal>
      )}

      {notifPicker && state && (
        <Modal title="Son des notifications" eyebrow="Notifications" onClose={() => setNotifPicker(false)}
          footer={<button type="button" className="btn-primary alarm-choose" onClick={() => setNotifPicker(false)}>Terminé</button>}>
          <ul className="alarm-options">
            {NOTIFICATION_SOUNDS.map((s) => (
              <li key={s.id} className={`alarm-option${state.notification_sound === s.id ? ' alarm-option--active' : ''}`}>
                <label className="alarm-option-choice">
                  <input type="radio" name="notification-sound" checked={state.notification_sound === s.id}
                    onChange={async () => {
                      try {
                        setState(await service.chooseNotificationSound(s.id));
                        changed();
                      } catch {
                        notifyError('Impossible d’enregistrer le son');
                      }
                    }} />
                  <span>{s.label}</span>
                </label>
                {s.id !== 'aucun' && (
                  <button type="button" className="alarm-icon-btn" onClick={() => { unlockAlarmSound(); playNotificationSound(s.id); }} aria-label={`Écouter : ${s.label}`}>
                    <IconPlay />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Modal>
      )}

      {reminderForm && (
        <Modal title="Nouveau rappel" eyebrow="Alarme et rappels" onClose={() => setReminderForm(null)}>
          <form className="alarm-form" onSubmit={saveReminder}>
            <div className="alarm-segmented" role="radiogroup" aria-label="Type de rappel">
              {[['time', 'À une heure précise'], ['worked', 'Après un temps de travail']].map(([kind, label]) => (
                <button key={kind} type="button" role="radio" aria-checked={reminderForm.kind === kind}
                  className={reminderForm.kind === kind ? 'is-active' : ''} onClick={() => setReminderForm((f) => ({ ...f, kind }))}>
                  {label}
                </button>
              ))}
            </div>
            <label className="alarm-field">
              <span>Nom du rappel</span>
              <input className="modal-input" value={reminderForm.label} maxLength={80} required placeholder={reminderForm.kind === 'time' ? 'Ex. Pause déjeuner' : 'Ex. Mi-journée'}
                onChange={(e) => setReminderForm((f) => ({ ...f, label: e.target.value }))} />
            </label>
            {reminderForm.kind === 'time' ? (
              <label className="alarm-field">
                <span>Heure (tous les jours)</span>
                <input className="modal-input" type="time" required value={reminderForm.at_time} onChange={(e) => setReminderForm((f) => ({ ...f, at_time: e.target.value }))} />
              </label>
            ) : (
              <div className="alarm-field">
                <span>Après combien de temps de connexion ?</span>
                <div className="alarm-duration">
                  <label><input className="modal-input" type="number" min="0" max="23" value={reminderForm.hours} onChange={(e) => setReminderForm((f) => ({ ...f, hours: e.target.value }))} aria-label="Heures" /> h</label>
                  <label><input className="modal-input" type="number" min="0" max="59" value={reminderForm.minutes} onChange={(e) => setReminderForm((f) => ({ ...f, minutes: e.target.value }))} aria-label="Minutes" /> min</label>
                </div>
              </div>
            )}
            <p className="alarm-settings-hint">Le rappel sonne avec votre sonnerie, une fois par jour, si l’application est ouverte.</p>
            <div className="alarm-modal-foot">
              <button type="button" className="btn-outline" onClick={() => setReminderForm(null)}>Annuler</button>
              <button type="submit" className="btn-primary">Ajouter le rappel</button>
            </div>
          </form>
        </Modal>
      )}
    </article>
  );
}
