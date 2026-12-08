const path = require('path');
const multer = require('multer');
const alarmSoundModel = require('../models/alarmSound.model');
const { ALARM_SOUNDS, NOTIFICATION_SOUNDS, MAX_ALARM_FILE_BYTES, detectAudioType } = require('../utils/alarmSounds');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_ALARM_FILE_BYTES } });

function handleUpload(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'Sonnerie trop lourde (1,5 Mo au plus).' });
    if (err) return res.status(400).json({ error: 'Envoi invalide' });
    if (!req.file) return res.status(400).json({ error: 'Aucun fichier reçu' });
    return next();
  });
}

const view = (row) => ({ sound: row.sound, notification_sound: row.notification_sound, custom: row.has_file ? { file_name: row.file_name } : null });

async function getMine(req, res, next) {
  try {
    return res.status(200).json(view(await alarmSoundModel.findByUserId(req.user.id)));
  } catch (err) {
    return next(err);
  }
}

async function choose(req, res, next) {
  try {
    const sound = String(req.body?.sound || '');
    if (sound === 'custom') {
      const current = await alarmSoundModel.findByUserId(req.user.id);
      if (!current.has_file) return res.status(400).json({ error: 'Importez d’abord votre sonnerie.' });
    } else if (!ALARM_SOUNDS.includes(sound)) {
      return res.status(400).json({ error: 'Sonnerie inconnue' });
    }
    return res.status(200).json(view(await alarmSoundModel.setSound(req.user.id, sound)));
  } catch (err) {
    return next(err);
  }
}

async function chooseNotification(req, res, next) {
  try {
    const sound = String(req.body?.sound || '');
    if (!NOTIFICATION_SOUNDS.includes(sound)) return res.status(400).json({ error: 'Son inconnu' });
    return res.status(200).json(view(await alarmSoundModel.setNotificationSound(req.user.id, sound)));
  } catch (err) {
    return next(err);
  }
}

async function uploadFile(req, res, next) {
  try {
    const mimeType = detectAudioType(req.file.buffer);
    if (!mimeType) return res.status(400).json({ error: 'Ce fichier n’est pas un son lisible (MP3, WAV, OGG, M4A, WebM ou FLAC).' });
    const fileName = path.basename(req.file.originalname || 'sonnerie').slice(0, 200);
    return res.status(200).json(view(await alarmSoundModel.setFile(req.user.id, { fileName, mimeType, data: req.file.buffer })));
  } catch (err) {
    return next(err);
  }
}

async function getFile(req, res, next) {
  try {
    const file = await alarmSoundModel.findFile(req.user.id);
    if (!file) return res.status(404).json({ error: 'Aucune sonnerie importée' });
    res.setHeader('Content-Type', file.mime_type);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(file.data);
  } catch (err) {
    return next(err);
  }
}

async function removeFile(req, res, next) {
  try {
    return res.status(200).json(view(await alarmSoundModel.clearFile(req.user.id)));
  } catch (err) {
    return next(err);
  }
}

module.exports = { handleUpload, getMine, choose, chooseNotification, uploadFile, getFile, removeFile };
