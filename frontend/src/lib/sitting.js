/* One sitting of quizzes on this device: how many were finished and for how
   long, so the results page can suggest a break. Kept per learner, because
   phones are shared. Away for 30 minutes = a new sitting. */
export const BREAK_AFTER_QUIZZES = 3;
export const BREAK_AFTER_MINUTES = 45;
const AWAY = 30 * 60 * 1000;

const keyOf = (userId) => `ss-sitting-${userId}`;
const save = (userId, s) => { try { localStorage.setItem(keyOf(userId), JSON.stringify(s)); } catch {} };
const load = (userId) => { try { return JSON.parse(localStorage.getItem(keyOf(userId))); } catch { return null; } };

/** Called while a quiz is on the screen: the sitting is still going. */
export function stillHere(userId) {
  if (!userId) return null;
  const now = Date.now();
  let s = load(userId);
  // "now < last": the phone's clock was moved back.
  if (!s || !s.last || now - s.last > AWAY || now < s.last) s = { start: now, quizzes: 0, due: null };
  s.last = now;
  save(userId, s);
  return s;
}

/** A quiz was handed in. After enough of them, the break belongs to its results. */
export function quizDone(userId, attemptId) {
  const s = stillHere(userId);
  if (!s) return;
  s.quizzes += 1;
  const minutes = Math.round((s.last - s.start) / 60000);
  if (s.quizzes >= BREAK_AFTER_QUIZZES || minutes >= BREAK_AFTER_MINUTES) {
    s.due = { attempt: String(attemptId), quizzes: s.quizzes, minutes };
    s.quizzes = 0;                       // the next one comes after as many again
    s.start = s.last;
  }
  save(userId, s);
}

/** {quizzes, minutes} when a break is due on this attempt's results, else null. */
export function breakDue(userId, attemptId) {
  const due = userId ? load(userId)?.due : null;
  return due && due.attempt === String(attemptId) ? due : null;
}

export function breakAnswered(userId) {
  const s = load(userId);
  if (s) save(userId, { ...s, due: null });
}
