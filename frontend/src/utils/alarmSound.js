import { findAlarmSound, findNotificationSound } from './alarmSounds';

let context = null;

function audioContext() {
  const AudioCtx = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
  if (!AudioCtx) return null;
  if (!context) context = new AudioCtx();
  return context;
}

export function unlockAlarmSound() {
  const ctx = audioContext();
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
}

function playNote(ctx, note, at) {
  const start = at + note.at;
  const end = start + note.dur;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = note.type;
  oscillator.frequency.setValueAtTime(note.f, start);
  if (note.f2) oscillator.frequency.exponentialRampToValueAtTime(note.f2, end);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(note.gain, start + 0.01);
  if (note.bell) gain.gain.exponentialRampToValueAtTime(0.0001, end);
  else {
    gain.gain.setValueAtTime(note.gain, Math.max(start + 0.01, end - note.dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
  }
  oscillator.connect(gain).connect(ctx.destination);
  const extra = [];
  if (note.vibrato) {
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = note.vibrato.rate;
    depth.gain.value = note.vibrato.depth;
    lfo.connect(depth).connect(oscillator.frequency);
    extra.push(lfo);
  }
  if (note.bell) {
    const partial = ctx.createOscillator();
    const partialGain = ctx.createGain();
    partial.frequency.value = note.f * 2.76;
    partialGain.gain.value = 0.25;
    partial.connect(partialGain).connect(gain);
    extra.push(partial);
  }
  [oscillator, ...extra].forEach((node) => {
    node.start(start);
    node.stop(end + 0.02);
  });
}

let notificationSoundId = 'ding';
export const setNotificationSound = (id) => {
  notificationSoundId = id || 'ding';
};

export function playNotificationSound(id = notificationSoundId) {
  const ctx = audioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  findNotificationSound(id).notes.forEach((note) => playNote(ctx, note, ctx.currentTime + 0.02));
}

// Une musique importée n'est jamais coupée en cours : elle va jusqu'au bout.
// Avec `repeat`, elle est relancée tant que `maxSeconds` n'est pas atteint
// (une sonnerie courte sonne donc assez longtemps). `onEnd` est appelé quand
// le son s'arrête tout seul, pas quand on appelle `stop()`.
export function startAlarm({ soundId, customUrl, maxSeconds = 90, repeat = true, onEnd } = {}) {
  let stopped = false;
  let timer = null;
  let audio = null;
  const startedAt = Date.now();
  const vibrate = (pattern) => typeof navigator !== 'undefined' && navigator.vibrate && navigator.vibrate(pattern);

  function stop() {
    stopped = true;
    clearTimeout(timer);
    if (audio) audio.pause();
    vibrate(0);
  }

  function finish() {
    if (stopped) return;
    stop();
    if (onEnd) onEnd();
  }

  if (customUrl) {
    audio = new Audio(customUrl);
    audio.addEventListener('ended', () => {
      if (stopped) return;
      if (repeat && Date.now() - startedAt < maxSeconds * 1000) {
        audio.currentTime = 0;
        audio.play().catch(finish);
      } else finish();
    });
    audio.addEventListener('error', finish);
    audio.play().catch(finish);
  } else {
    const ctx = audioContext();
    const sound = findAlarmSound(soundId);
    const tick = () => {
      if (stopped || !ctx) return;
      if (Date.now() - startedAt > maxSeconds * 1000) return finish();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      sound.notes.forEach((note) => playNote(ctx, note, ctx.currentTime + 0.02));
      timer = setTimeout(tick, sound.cycle * 1000);
      return undefined;
    };
    tick();
  }
  vibrate([400, 200, 400, 200, 400]);
  return { stop };
}
