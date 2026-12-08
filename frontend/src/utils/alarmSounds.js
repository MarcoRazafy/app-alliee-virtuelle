const range = (count, step) => Array.from({ length: count }, (_, i) => i * step);

export const ALARM_SOUNDS = [
  { id: 'bip', label: 'Bip-bip-bip', group: 'Classiques', cycle: 1, notes: [0, 0.18, 0.36].map((at) => ({ at, dur: 0.14, f: 880, type: 'square', gain: 0.2 })) },
  { id: 'reveil', label: 'Réveil à deux notes', group: 'Classiques', cycle: 1, notes: [0, 0.25, 0.5, 0.75].map((at, i) => ({ at, dur: 0.22, f: i % 2 ? 784 : 988, type: 'triangle', gain: 0.4 })) },
  { id: 'carillon', label: 'Carillon doux', group: 'Classiques', cycle: 2, notes: [523, 659, 784, 1047].map((f, i) => ({ at: i * 0.3, dur: 1, f, type: 'sine', bell: true, gain: 0.3 })) },
  { id: 'telephone', label: 'Vieux téléphone', group: 'Classiques', cycle: 3, notes: [0, 1.1].flatMap((start) => range(18, 0.05).flatMap((at) => [520, 650].map((f) => ({ at: start + at, dur: 0.035, f, type: 'sine', gain: 0.2 })))) },
  { id: 'sirene', label: 'Sirène de police', group: 'Drôles', cycle: 1.6, notes: [{ at: 0, dur: 0.8, f: 650, f2: 1300, type: 'triangle', gain: 0.35 }, { at: 0.8, dur: 0.8, f: 1300, f2: 650, type: 'triangle', gain: 0.35 }] },
  { id: 'coucou', label: 'Coucou', group: 'Drôles', cycle: 1.4, notes: [{ at: 0, dur: 0.3, f: 784, type: 'sine', gain: 0.5 }, { at: 0.35, dur: 0.45, f: 659, type: 'sine', gain: 0.5 }] },
  { id: 'canard', label: 'Canard (coin-coin)', group: 'Drôles', cycle: 1.2, notes: [0, 0.3].map((at) => ({ at, dur: 0.22, f: 420, f2: 300, type: 'sawtooth', gain: 0.22, vibrato: { rate: 30, depth: 30 } })) },
  { id: 'laser', label: 'Laser (piou-piou)', group: 'Drôles', cycle: 0.9, notes: [0, 0.25, 0.5].map((at) => ({ at, dur: 0.2, f: 1800, f2: 250, type: 'square', gain: 0.15 })) },
  { id: 'boing', label: 'Ressort (boing)', group: 'Drôles', cycle: 1.5, notes: [{ at: 0, dur: 0.7, f: 180, f2: 520, type: 'sine', gain: 0.5, vibrato: { rate: 14, depth: 40 } }] },
];

export const NOTIFICATION_SOUNDS = [
  { id: 'ding', label: 'Ding', notes: [{ at: 0, dur: 0.6, f: 1318, type: 'sine', bell: true, gain: 0.3 }] },
  { id: 'pop', label: 'Pop', notes: [{ at: 0, dur: 0.09, f: 500, f2: 950, type: 'sine', gain: 0.45 }] },
  { id: 'clochette', label: 'Clochette', notes: [{ at: 0, dur: 0.5, f: 1568, type: 'sine', bell: true, gain: 0.25 }, { at: 0.12, dur: 0.6, f: 2093, type: 'sine', bell: true, gain: 0.22 }] },
  { id: 'gouttes', label: 'Gouttes d’eau', notes: [0, 0.11, 0.22].map((at, i) => ({ at, dur: 0.08, f: 1400 - i * 200, f2: 700 - i * 100, type: 'sine', gain: 0.35 })) },
  { id: 'aucun', label: 'Aucun son', notes: [] },
];
export const findNotificationSound = (id) => NOTIFICATION_SOUNDS.find((sound) => sound.id === id) || NOTIFICATION_SOUNDS[0];

export const DEFAULT_ALARM_SOUND = 'bip';
export const findAlarmSound = (id) => ALARM_SOUNDS.find((sound) => sound.id === id) || ALARM_SOUNDS[0];
