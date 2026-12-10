import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  REMINDER_PENDING_KEY,
  consumeReminderPending,
  formatDueDate,
  hasReminderContent,
  lateLabel,
  markReminderPending,
  reminderSummary,
  taskLocation,
} from './deadlineReminder.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

test('le rappel est consommé une seule fois après la connexion', () => {
  const storage = memoryStorage();
  assert.equal(consumeReminderPending(storage), false);
  markReminderPending(storage);
  assert.equal(storage.getItem(REMINDER_PENDING_KEY), '1');
  assert.equal(consumeReminderPending(storage), true);
  assert.equal(consumeReminderPending(storage), false);
});

test('un stockage indisponible ne fait pas planter le rappel', () => {
  const broken = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
    removeItem() { throw new Error('denied'); },
  };
  assert.doesNotThrow(() => markReminderPending(broken));
  assert.equal(consumeReminderPending(broken), false);
});

test('la fenêtre ne s’ouvre que s’il y a au moins une tâche', () => {
  assert.equal(hasReminderContent(null), false);
  assert.equal(hasReminderContent({ today: [], late: [] }), false);
  assert.equal(hasReminderContent({ today: [{ id: 1 }], late: [] }), true);
  assert.equal(hasReminderContent({ today: [], late: [{ id: 2 }] }), true);
});

test('le chemin de la tâche ignore les niveaux absents', () => {
  assert.equal(taskLocation({ space_name: 'Client', folder_name: 'Site', list_name: 'Sprint 1' }), 'Client › Site › Sprint 1');
  assert.equal(taskLocation({ space_name: null, folder_name: null, list_name: 'Inbox' }), 'Inbox');
  assert.equal(taskLocation({}), '');
});

test('le libellé de retard accorde le pluriel', () => {
  assert.equal(lateLabel(0), '');
  assert.equal(lateLabel(1), 'En retard de 1 jour');
  assert.equal(lateLabel(4), 'En retard de 4 jours');
  assert.equal(lateLabel('2'), 'En retard de 2 jours');
});

test('la date d’échéance est formatée sans décalage de fuseau', () => {
  assert.equal(formatDueDate('2026-12-09'), '9 décembre');
  assert.equal(formatDueDate('2026-01-01T00:00:00.000Z'), '1 janvier');
  assert.equal(formatDueDate(''), '');
  assert.equal(formatDueDate(null), '');
});

test('le résumé accorde les verbes selon le nombre de tâches', () => {
  assert.equal(reminderSummary(0, 0), '');
  assert.equal(reminderSummary(1, 0), '1 tâche est à rendre aujourd’hui.');
  assert.equal(reminderSummary(3, 0), '3 tâches sont à rendre aujourd’hui.');
  assert.equal(reminderSummary(0, 1), '1 tâche a dépassé son échéance.');
  assert.equal(reminderSummary(0, 2), '2 tâches ont dépassé leur échéance.');
  assert.equal(reminderSummary(2, 1), '2 tâches sont à rendre aujourd’hui et 1 a dépassé son échéance.');
  assert.equal(reminderSummary(1, 4), '1 tâche est à rendre aujourd’hui et 4 ont dépassé leur échéance.');
});
