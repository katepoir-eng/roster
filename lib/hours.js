import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';

const minutes = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

export const hoursWorked = e => Math.max(0, minutes(e.end_time) - minutes(e.start_time) - (e.break_minutes || 0)) / 60;

// The 14-day pay period containing `date`, counted from any known first day.
export function payPeriod(anchor, date, offset = 0) {
  const index = Math.floor(differenceInCalendarDays(date, parseISO(anchor)) / 14) + offset;
  const start = addDays(parseISO(anchor), index * 14);
  return { start, end: addDays(start, 13) };
}

// Stops spreadsheet programs treating typed text as a formula.
const cell = v => {
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
};

export function payrollCsv(entries, period) {
  const week2 = format(addDays(period.start, 7), 'yyyy-MM-dd');
  const sorted = [...entries].sort((a, b) =>
    (a.staff?.full_name || '').localeCompare(b.staff?.full_name || '') || a.work_date.localeCompare(b.work_date) || a.start_time.localeCompare(b.start_time));
  const totals = {};
  sorted.forEach(e => {
    const t = totals[e.staff_id] = totals[e.staff_id] || { name: e.staff?.full_name || 'Unknown', w1: 0, w2: 0 };
    t[e.work_date < week2 ? 'w1' : 'w2'] += hoursWorked(e);
  });
  const rows = [
    ['Pay period', format(period.start, 'yyyy-MM-dd'), 'to', format(period.end, 'yyyy-MM-dd')],
    [],
    ['Employee', 'Week 1 hours', 'Week 2 hours', 'Total hours'],
    ...Object.values(totals).map(t => [t.name, t.w1.toFixed(2), t.w2.toFixed(2), (t.w1 + t.w2).toFixed(2)]),
    [],
    ['Employee', 'Date', 'Day', 'Start', 'End', 'Unpaid break (min)', 'Hours', 'Note'],
    ...sorted.map(e => [e.staff?.full_name || 'Unknown', e.work_date, format(parseISO(e.work_date), 'EEE'),
      e.start_time.slice(0, 5), e.end_time.slice(0, 5), e.break_minutes, hoursWorked(e).toFixed(2), e.note || '']),
  ];
  return '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n');
}
