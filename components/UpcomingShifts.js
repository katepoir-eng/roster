import { addDays, endOfWeek, format } from 'date-fns';

// Last day shown: six full weeks after the current Monday-to-Sunday week.
export const upcomingEnd = () => addDays(endOfWeek(new Date(), { weekStartsOn: 1 }), 42);

const label = { fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.06em' };

export default function UpcomingShifts({ shifts, myId, thisWeekOnly, nextOnly }) {
  const today = new Date();
  const weekEnd = endOfWeek(today, { weekStartsOn: 1 });
  const lastThisWeek = format(weekEnd, 'yyyy-MM-dd');
  const sections = [
    { title: 'This Week', range: `${format(today, 'd MMM')} to ${format(weekEnd, 'd MMM')}`, empty: 'No more shifts this week.',
      list: shifts.filter(s => s.date <= lastThisWeek) },
    { title: 'Next 6 Weeks', range: `${format(addDays(weekEnd, 1), 'd MMM')} to ${format(upcomingEnd(), 'd MMM')}`, empty: 'No shifts scheduled yet.',
      list: shifts.filter(s => s.date > lastThisWeek) },
  ];

  return sections.filter((_, i) => (i === 0 ? !nextOnly : !thisWeekOnly)).map(section => {
    const byDate = {};
    section.list.forEach(s => { (byDate[s.date] = byDate[s.date] || []).push(s); });
    return (
      <div key={section.title} style={{ marginTop: section.title === 'This Week' ? 0 : '2rem' }}>
        <h2 style={{ fontWeight: 800, fontSize: '1.15rem' }}>{section.title}</h2>
        <div className="section-title" style={{ ...label, marginBottom: '0.8rem' }}>{section.range}</div>
        {section.list.length === 0 && <p style={{ color: 'var(--text-dim)', fontSize: '0.9rem' }}>{section.empty}</p>}
        {Object.entries(byDate).map(([date, dayShifts]) => (
          <div key={date} style={{ marginBottom: '0.8rem' }}>
            <div className="section-title" style={{ ...label, marginBottom: '0.3rem' }}>
              {date === format(today, 'yyyy-MM-dd') ? '📍 Today' : format(new Date(date + 'T12:00:00'), 'EEE d MMM')}
            </div>
            {dayShifts.map(shift => {
              const isMe = shift.staff_id === myId;
              return (
                <div key={shift.id} style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.3rem 0', borderBottom: '1px solid var(--border)', fontSize: '0.85rem' }}>
                  <span style={{ color: 'var(--text-dim)', fontFamily: 'monospace', fontSize: '0.8rem', flexShrink: 0 }}>
                    {shift.start_time.slice(0,5)}–{shift.end_time.slice(0,5)}
                  </span>
                  <span style={{ fontWeight: isMe ? 800 : 600, flex: 1, color: isMe ? 'var(--accent)' : undefined }}>
                    {shift.staff?.full_name || 'Open shift'}{isMe ? ' (you)' : ''}
                  </span>
                  {shift.title && <span style={{ color: 'var(--text-dim)', fontSize: '0.78rem' }}>{shift.title}</span>}
                  {shift.is_recurring && <span style={{ fontSize: '0.7rem', color: 'var(--accent)' }}>🔁</span>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    );
  });
}
