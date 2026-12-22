require('dotenv').config();

const base = process.env.DATABASE_URL || '';
const testUrl = base.replace(/\/[^/]*$/, '/alliee_virtuelle_test');

if (!/\/alliee_virtuelle_test$/.test(testUrl)) {
  throw new Error(
    "Impossible de déterminer la base de test (attendu : .../alliee_virtuelle_test). " +
      "Abandon pour ne pas toucher une vraie base."
  );
}

process.env.DATABASE_URL = testUrl;

for (const key of [
  'BREVO_API_KEY',
  'SMTP_HOST',
  'SMTP_USER',
  'SMTP_PASS',
  'IMAP_USER',
  'IMAP_PASS',
  'VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
  'GEMINI_API_KEY',
  'REGISTRATION_NOTIFY_EMAILS',
]) {
  process.env[key] = '';
}
