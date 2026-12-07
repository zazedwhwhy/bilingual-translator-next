import { localDate } from "./course.js";

export const defaultReminder = "19:30";
export const validTime = value => typeof value === "string" && (value === "" || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value));

// Evaluate again on library changes, local midnight and wake from sleep.
export function reminderStatus(prefs, hasTasks, now = Date.now()) {
  const time = prefs.reminderTime ?? defaultReminder;
  const date = localDate(now);
  const muted = prefs.mutedDate === date;
  if (!time || !hasTasks || muted) return {active:false, ring:false, next:Infinity, muted};
  const target = new Date(now);
  const [h,m] = time.split(":").map(Number);
  target.setHours(h,m,0,0);
  const snooze = prefs.snoozeUntil || 0;
  const nextTime = snooze > now || (snooze && localDate(snooze) === date) ? snooze : +target;
  if (nextTime > now) return {active:false, ring:false, next:nextTime, muted};
  return {active:true, ring:prefs.announcedDate !== date, next:Infinity, muted};
}
