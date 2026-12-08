const ALARM_SOUNDS = ['bip', 'reveil', 'carillon', 'telephone', 'sirene', 'coucou', 'canard', 'laser', 'boing'];
const DEFAULT_ALARM_SOUND = 'bip';
const NOTIFICATION_SOUNDS = ['ding', 'pop', 'clochette', 'gouttes', 'aucun'];
const MAX_ALARM_FILE_BYTES = 1.5 * 1024 * 1024;

function detectAudioType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  const ascii = (start, end) => buffer.toString('latin1', start, end);
  if (ascii(0, 3) === 'ID3' || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return 'audio/wav';
  if (ascii(0, 4) === 'OggS') return 'audio/ogg';
  if (ascii(0, 4) === 'fLaC') return 'audio/flac';
  if (ascii(4, 8) === 'ftyp') return 'audio/mp4';
  if (buffer.readUInt32BE(0) === 0x1a45dfa3) return 'audio/webm';
  return null;
}

module.exports = { ALARM_SOUNDS, NOTIFICATION_SOUNDS, DEFAULT_ALARM_SOUND, MAX_ALARM_FILE_BYTES, detectAudioType };
