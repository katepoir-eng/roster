import { useEffect, useState } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import { supabase } from '../lib/supabase';

// Shifts with nobody on them yet: pick a name from the drop-down to fill each one.
export default function OpenShifts({ staff, refreshKey, onAssigned }) {
  const [open, setOpen] = useState(false);
  const [shifts, setShifts] = useState([]);
  const [taken, setTaken] = useState({}); // 'date|person' -> why they may not be free

  useEffect(() => { load(); }, [refreshKey]);

  async function load() {
    const today = format(new Date(), 'yyyy-MM-dd');
    const [all, away] = await Promise.all([
      supabase.from('shifts').select('id, date, start_time, end_time, staff_id').gte('date', today).order('date').order('start_time'),
      supabase.from('availability').select('date, staff_id').eq('available', false).gte('date', today),
    ]);
    const why = {};
    (all.data || []).forEach(s => { if (s.staff_id) why[`${s.date}|${s.staff_id}`] = 'already on'; });
    (away.data || []).forEach(a => { why[`${a.date}|${a.staff_id}`] = 'unavailable'; });
    setTaken(why);
    setShifts((all.data || []).filter(s => !s.staff_id));
  }

  async function assign(shift, staffId) {
    const { error } = await supabase.from('shifts').update({ staff_id: staffId }).eq('id', shift.id);
    if (error) { alert('Could not save. Please try again.'); return; }
    // Only near-term shifts send a notification, so filling months ahead stays quiet.
    if (shift.date <= format(addDays(new Date(), 14), 'yyyy-MM-dd')) {
      supabase.from('notifications').insert({
        user_id: staffId,
        title: 'New shift assigned',
        message: `You have a new shift on ${format(parseISO(shift.date), 'EEE d MMM')}: ${shift.start_time.slice(0,5)}–${shift.end_time.slice(0,5)}`,
      }).then(() => {});
    }
    load();
    onAssigned();
  }

  if (!shifts.length) return null;
  const byDate = {};
  shifts.forEach(s => { (byDate[s.date] = byDate[s.date] || []).push(s); });

  return (
    <div className="card" style={{ marginBottom: '1rem', padding: '0.8rem 1rem' }}>
      <button onClick={() => setOpen(!open)}
        style={{ background: 'none', color: 'var(--text)', width: '100%', display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '0.9rem' }}>
        <span>Open shifts to fill: {shifts.length}</span>
        <span style={{ color: 'var(--accent)' }}>{open ? '▲' : '▼'}</span>
      </button>
      {open && Object.entries(byDate).map(([date, list]) => (
        <div key={date} style={{ marginTop: '0.8rem' }}>
          <div className="section-title" style={{ fontSize: '0.8rem', textTransform: 'uppercase', color: 'var(--text-dim)', marginBottom: '0.3rem' }}>
            {format(parseISO(date), 'EEE d MMM yyyy')}
          </div>
          {list.map(shift => (
            <div key={shift.id} style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', marginBottom: '0.4rem' }}>
              <span className="mono" style={{ fontSize: '0.8rem', color: 'var(--text-dim)', flexShrink: 0 }}>
                {shift.start_time.slice(0,5)}–{shift.end_time.slice(0,5)}
              </span>
              <select value="" onChange={e => assign(shift, e.target.value)} style={{ padding: '0.4rem 0.6rem' }}>
                <option value="">Choose a person…</option>
                {staff.map(p => {
                  const why = taken[`${date}|${p.id}`];
                  return <option key={p.id} value={p.id} disabled={why === 'already on'}>{p.full_name}{why ? ` (${why})` : ''}</option>;
                })}
              </select>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
