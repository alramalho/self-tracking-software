const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Whole calendar days from `date` to `now`, in local time (DST-safe). */
export function daysAgo(date: Date, now = new Date()) {
  return Math.round((startOfDay(now).getTime() - startOfDay(date).getTime()) / 86_400_000);
}

export const sameDay = (a: Date, b: Date) => daysAgo(a, b) === 0;

/**
 * The divider above a chat day, like WhatsApp: "Today", "Yesterday", the weekday within the last week
 * ("Wednesday"), then "26 Nov", with the year once it isn't this year ("26 Nov 2025").
 */
export function chatDayLabel(value: Date | string, now = new Date()) {
  const date = new Date(value);
  const ago = daysAgo(date, now);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  if (ago > 1 && ago < 7) return WEEKDAYS[date.getDay()]!;
  const day = `${date.getDate()} ${MONTHS[date.getMonth()]}`;
  return date.getFullYear() === now.getFullYear() ? day : `${day} ${date.getFullYear()}`;
}
