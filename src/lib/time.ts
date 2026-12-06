/** Parse Postgres/ISO timestamps safely in every browser (Safari dislikes >3 fraction digits). */
export function parseTs(iso: string | null | undefined): number {
  if (!iso) return 0;
  let s = iso.replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1');
  // timestamps without zone are UTC in our database
  if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) s += 'Z';
  const t = Date.parse(s);
  return Number.isNaN(t) ? 0 : t;
}

/** Microsecond-precision sort key for timestamps coming from Postgres. */
export function tsKey(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = parseTs(iso);
  const m = /\.(\d+)/.exec(iso);
  const micro = m ? Number((m[1] + '000000').slice(3, 6)) : 0;
  return ms * 1000 + micro;
}

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const dayMonthFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const fullDateFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const weekdayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long' });
const shortWeekdayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const longDateFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function daysAgo(t: number): number {
  return Math.round((startOfDay(Date.now()) - startOfDay(t)) / 86_400_000);
}

export function formatTime(iso: string): string {
  return timeFmt.format(parseTs(iso));
}

/** Chat list: 10:42 / Yesterday / Mon / 12 Mar */
export function formatListTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const t = parseTs(iso);
  const d = daysAgo(t);
  if (d <= 0) return timeFmt.format(t);
  if (d === 1) return 'Yesterday';
  if (d < 7) return shortWeekdayFmt.format(t);
  if (new Date(t).getFullYear() === new Date().getFullYear()) return dayMonthFmt.format(t);
  return fullDateFmt.format(t);
}

/** Day separators in a conversation */
export function formatDayLabel(iso: string): string {
  const t = parseTs(iso);
  const d = daysAgo(t);
  if (d <= 0) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d < 7) return weekdayFmt.format(t);
  if (new Date(t).getFullYear() === new Date().getFullYear()) {
    return new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(t);
  }
  return fullDateFmt.format(t);
}

export function sameDay(a: string, b: string): boolean {
  return startOfDay(parseTs(a)) === startOfDay(parseTs(b));
}

/** Feed: just now / 5m / 3h / 2d / 12 Mar */
export function formatRelative(iso: string): string {
  const t = parseTs(iso);
  const diff = Math.max(0, Date.now() - t);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  if (new Date(t).getFullYear() === new Date().getFullYear()) return dayMonthFmt.format(t);
  return fullDateFmt.format(t);
}

export function formatLongDate(iso: string): string {
  return longDateFmt.format(parseTs(iso));
}

export function formatLastSeen(iso: string | null | undefined): string {
  if (!iso) return 'Offline';
  const t = parseTs(iso);
  const diff = Date.now() - t;
  if (diff < 60_000) return 'Last seen just now';
  if (diff < 3_600_000) return `Last seen ${Math.floor(diff / 60_000)} min ago`;
  const d = daysAgo(t);
  if (d <= 0) return `Last seen today at ${timeFmt.format(t)}`;
  if (d === 1) return `Last seen yesterday at ${timeFmt.format(t)}`;
  return `Last seen ${dayMonthFmt.format(t)}`;
}

/** joining_date is a plain date "YYYY-MM-DD" */
export function parseDateOnly(value: string | null | undefined): Date | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function formatDateOnly(value: string | null | undefined): string {
  const d = parseDateOnly(value);
  return d ? fullDateFmt.format(d) : '';
}

export function todayISODate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "2 yrs 3 mos at the company" style tenure */
export function formatTenure(value: string | null | undefined): string {
  const start = parseDateOnly(value);
  if (!start) return '';
  const now = new Date();
  if (start > now) {
    const days = Math.ceil((start.getTime() - now.getTime()) / 86_400_000);
    return days <= 1 ? 'Joins tomorrow' : `Joins in ${days} days`;
  }
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) months -= 1;
  const years = Math.floor(months / 12);
  const rem = months % 12;
  if (years === 0 && rem === 0) return 'Joined this month';
  const parts: string[] = [];
  if (years > 0) parts.push(`${years} yr${years === 1 ? '' : 's'}`);
  if (rem > 0) parts.push(`${rem} mo${rem === 1 ? '' : 's'}`);
  return parts.join(' ');
}

/** Upcoming work anniversary within `withinDays` (0 = today). */
export function upcomingAnniversary(value: string | null | undefined, withinDays = 7): { inDays: number; years: number } | null {
  const start = parseDateOnly(value);
  if (!start) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = 0; i <= withinDays; i++) {
    const day = new Date(today);
    day.setDate(today.getDate() + i);
    if (day.getMonth() === start.getMonth() && day.getDate() === start.getDate()) {
      const years = day.getFullYear() - start.getFullYear();
      if (years >= 1) return { inDays: i, years };
    }
  }
  return null;
}
