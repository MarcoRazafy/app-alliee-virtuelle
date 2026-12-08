const db = require('../config/database');
const { DEFAULT_ALARM_SOUND } = require('../utils/alarmSounds');

async function findByUserId(userId) {
  const { rows } = await db.query(
    `SELECT sound, notification_sound, file_name, (data IS NOT NULL) AS has_file FROM user_alarm_sounds WHERE user_id = $1`,
    [userId]
  );
  return rows[0] || { sound: DEFAULT_ALARM_SOUND, notification_sound: 'ding', file_name: null, has_file: false };
}

async function setSound(userId, sound) {
  await db.query(
    `INSERT INTO user_alarm_sounds (user_id, sound) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET sound = EXCLUDED.sound, updated_at = now()`,
    [userId, sound]
  );
  return findByUserId(userId);
}

async function setNotificationSound(userId, sound) {
  await db.query(
    `INSERT INTO user_alarm_sounds (user_id, notification_sound) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET notification_sound = EXCLUDED.notification_sound, updated_at = now()`,
    [userId, sound]
  );
  return findByUserId(userId);
}

async function setFile(userId, { fileName, mimeType, data }) {
  await db.query(
    `INSERT INTO user_alarm_sounds (user_id, sound, file_name, mime_type, data) VALUES ($1, 'custom', $2, $3, $4)
     ON CONFLICT (user_id) DO UPDATE
       SET sound = 'custom', file_name = EXCLUDED.file_name, mime_type = EXCLUDED.mime_type, data = EXCLUDED.data, updated_at = now()`,
    [userId, fileName, mimeType, data]
  );
  return findByUserId(userId);
}

async function findFile(userId) {
  const { rows } = await db.query(
    'SELECT file_name, mime_type, data FROM user_alarm_sounds WHERE user_id = $1 AND data IS NOT NULL',
    [userId]
  );
  return rows[0] || null;
}

async function clearFile(userId) {
  await db.query(
    `UPDATE user_alarm_sounds
     SET file_name = NULL, mime_type = NULL, data = NULL,
         sound = CASE WHEN sound = 'custom' THEN $2 ELSE sound END, updated_at = now()
     WHERE user_id = $1`,
    [userId, DEFAULT_ALARM_SOUND]
  );
  return findByUserId(userId);
}

module.exports = { findByUserId, setSound, setNotificationSound, setFile, findFile, clearFile };
