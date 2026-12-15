export const BIRTHDAY_PENDING_KEY = 'birthday-poster:pending';

export function markBirthdayPending(storage) {
  try {
    storage.setItem(BIRTHDAY_PENDING_KEY, '1');
  } catch {
  }
}

export function consumeBirthdayPending(storage) {
  try {
    if (storage.getItem(BIRTHDAY_PENDING_KEY) !== '1') return false;
    storage.removeItem(BIRTHDAY_PENDING_KEY);
    return true;
  } catch {
    return false;
  }
}

function seenKey(userId) {
  return `birthday-poster:seen:${userId}`;
}

export function wasSeenOn(storage, userId, date) {
  try {
    return storage.getItem(seenKey(userId)) === date;
  } catch {
    return false;
  }
}

export function markSeenOn(storage, userId, date) {
  try {
    storage.setItem(seenKey(userId), date);
  } catch {
  }
}

export function firstNameOf(person) {
  const first = String(person?.first_name || '').trim();
  if (first) return first;
  return String(person?.full_name || '').trim().split(/\s+/)[0] || '';
}

export function splitBirthdays(people, meId) {
  const list = people || [];
  return {
    me: list.find((p) => p.id === meId) || null,
    others: list.filter((p) => p.id !== meId),
  };
}

export function joinNames(names) {
  const list = (names || []).filter(Boolean);
  if (list.length <= 1) return list[0] || '';
  return `${list.slice(0, -1).join(', ')} et ${list[list.length - 1]}`;
}

function withDe(text) {
  return /^[aeiouyhàâäéèêëîïôöùûü]/i.test(text) ? `d’${text}` : `de ${text}`;
}

export function birthdayHeadline(others) {
  const names = joinNames((others || []).map(firstNameOf));
  if (!names) return '';
  return `C’est l’anniversaire ${withDe(names)} aujourd’hui !`;
}
