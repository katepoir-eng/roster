import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import { addDays, format, parseISO, subDays } from 'date-fns';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { hoursWorked, payPeriod, payrollCsv } from '../lib/hours';
import BottomNav from '../components/BottomNav';

const ymd = d => format(d, 'yyyy-MM-dd');
const t5 = t => t.slice(0, 5);
const day = d => format(parseISO(d), 'EEE d MMM');
const blank = () => ({ work_date: ymd(new Date()), start_time: '', end_time: '', break_minutes: 0, note: '' });
const small = { fontSize: '0.82rem', color: 'var(--text-dim)' };

export default function Hours() {
  const { profile, loading, staffViewMode } = useAuth();
  const router = useRouter();
  const isManager = ['manager', 'admin'].includes(profile?.role) && !staffViewMode;
  const [tab, setTab] = useState('mine');
  const [mine, setMine] = useState([]);
  const [unreported, setUnreported] = useState([]);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [anchor, setAnchor] = useState(null);
  const [newAnchor, setNewAnchor] = useState('');
  const [offset, setOffset] = useState(0);
  const [report, setReport] = useState([]);
  const [missing, setMissing] = useState([]);

  useEffect(() => { if (!loading && !profile) router.replace('/'); }, [profile, loading]);
  useEffect(() => { if (profile) fetchMine(); }, [profile]);
  useEffect(() => { if (profile && isManager) fetchAnchor(); }, [profile, isManager]);
  useEffect(() => { if (anchor && tab === 'report') fetchReport(); }, [anchor, offset, tab]);

  const period = anchor ? payPeriod(anchor, new Date(), offset) : null;

  async function fetchMine() {
    const since = ymd(subDays(new Date(), 30));
    const [entries, shifts] = await Promise.all([
      supabase.from('time_entries').select('*').eq('staff_id', profile.id).gte('work_date', since)
        .order('work_date', { ascending: false }).order('start_time'),
      supabase.from('shifts').select('*').eq('staff_id', profile.id)
        .gte('date', ymd(subDays(new Date(), 14))).lte('date', ymd(new Date())).order('date', { ascending: false }),
    ]);
    if (entries.error) { setError('Could not load your hours. Please try again.'); return; }
    setMine(entries.data);
    const done = new Set(entries.data.map(e => e.shift_id));
    const doneDays = new Set(entries.data.map(e => e.work_date));
    setUnreported((shifts.data || []).filter(s => !done.has(s.id) && !doneDays.has(s.date)));
  }

  async function fetchAnchor() {
    const { data } = await supabase.from('pay_settings').select('period_start').maybeSingle();
    setAnchor(data?.period_start || null);
  }

  async function saveAnchor() {
    const { error } = await supabase.from('pay_settings').upsert({ market_id: profile.market_id, period_start: newAnchor });
    if (error) { setError('Could not save the date.'); return; }
    setError(''); setOffset(0); setAnchor(newAnchor); setNewAnchor('');
  }

  async function fetchReport() {
    const from = ymd(period.start), to = ymd(period.end);
    const lastDue = to < ymd(new Date()) ? to : ymd(new Date());
    const [entries, shifts] = await Promise.all([
      supabase.from('time_entries').select('*, staff:profiles!time_entries_staff_id_fkey(full_name)')
        .gte('work_date', from).lte('work_date', to).order('work_date'),
      supabase.from('shifts').select('*, staff:profiles!shifts_staff_id_fkey(full_name)')
        .not('staff_id', 'is', null).gte('date', from).lte('date', lastDue).order('date'),
    ]);
    if (entries.error) { setError('Could not load the report. Please try again.'); return; }
    setReport(entries.data);
    const done = new Set(entries.data.map(e => e.staff_id + e.work_date));
    setMissing((shifts.data || []).filter(s => !done.has(s.staff_id + s.date)));
  }

  async function save() {
    if (!form.work_date || !form.start_time || !form.end_time) { setError('Add the date, start and end time.'); return; }
    if (form.end_time <= form.start_time) { setError('End time must be after start time.'); return; }
    if (form.work_date > ymd(new Date())) { setError('You can only report hours already worked.'); return; }
    setSaving(true); setError('');
    const row = {
      work_date: form.work_date, start_time: form.start_time, end_time: form.end_time,
      break_minutes: Number(form.break_minutes) || 0, note: form.note?.trim() || null,
      shift_id: form.shift_id || null, updated_at: new Date().toISOString(),
    };
    const { error } = form.id
      ? await supabase.from('time_entries').update(row).eq('id', form.id)
      : await supabase.from('time_entries').insert({ ...row, staff_id: profile.id });
    setSaving(false);
    if (error) { setError('Could not save. Check the times and break, then try again.'); return; }
    setForm(null); fetchMine(); if (anchor && isManager) fetchReport();
  }

  async function remove() {
    if (!confirm('Delete these hours?')) return;
    const { error } = await supabase.from('time_entries').delete().eq('id', form.id);
    if (error) { setError('Could not delete.'); return; }
    setForm(null); fetchMine(); if (anchor && isManager) fetchReport();
  }

  async function exportReport() {
    const name = `hours-${ymd(period.start)}-to-${ymd(period.end)}.csv`;
    const file = new File([payrollCsv(report, period)], name, { type: 'text/csv' });
    // Phones get the share sheet (email, Files); computers download the file.
    if (navigator.canShare?.({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      try { await navigator.share({ files: [file] }); } catch (e) {}
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const open = values => { setError(''); setForm(values); };
  const edit = e => open({ ...e, start_time: t5(e.start_time), end_time: t5(e.end_time), note: e.note || '' });

  if (loading || !profile) return <div className="spinner" />;

  const people = {};
  report.forEach(e => {
    const p = people[e.staff_id] = people[e.staff_id] || { name: e.staff?.full_name, total: 0, list: [] };
    p.total += hoursWorked(e); p.list.push(e);
  });

  const row = (e, showDate = true) => (
    <div key={e.id} className="shift-item" onClick={() => edit(e)} style={{ cursor: 'pointer' }}>
      <div className="shift-time mono">{t5(e.start_time)}–{t5(e.end_time)}</div>
      <div className="shift-info">
        <div className="shift-name">{showDate && day(e.work_date)}</div>
        <div className="shift-role">{e.break_minutes > 0 && `${e.break_minutes} min break. `}{e.note}</div>
      </div>
      <div style={{ fontWeight: 800 }}>{hoursWorked(e).toFixed(2)} h</div>
    </div>
  );

  return (
    <div className="container page-content">
      <div className="page-header">
        <h1>Hours</h1>
        <button className="btn btn-primary" onClick={() => open(blank())}>+ Add hours</button>
      </div>

      {isManager && (
        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
          {[['mine', 'My hours'], ['report', 'Payroll report']].map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={`btn ${tab === k ? 'btn-primary' : 'btn-ghost'}`}
              style={{ flex: 1, padding: '0.5rem', fontSize: '0.85rem' }}>{label}</button>
          ))}
        </div>
      )}

      {error && !form && <p style={{ color: 'var(--danger)', marginBottom: '0.8rem' }}>{error}</p>}

      {(!isManager || tab === 'mine') && (
        <>
          {unreported.length > 0 && (
            <div style={{ marginBottom: '1.2rem' }}>
              <p style={{ ...small, marginBottom: '0.5rem' }}>Scheduled shifts you haven't reported. Tap one, then change the times to what you actually worked.</p>
              {unreported.map(s => (
                <div key={s.id} className="shift-item" style={{ cursor: 'pointer', borderColor: 'var(--accent)' }}
                  onClick={() => open({ ...blank(), work_date: s.date, start_time: t5(s.start_time), end_time: t5(s.end_time), shift_id: s.id })}>
                  <div className="shift-time mono">{t5(s.start_time)}–{t5(s.end_time)}</div>
                  <div className="shift-info"><div className="shift-name">{day(s.date)}</div><div className="shift-role">{s.title || 'Shift'}</div></div>
                  <span style={{ color: 'var(--accent)', fontWeight: 700, fontSize: '0.85rem' }}>Report →</span>
                </div>
              ))}
            </div>
          )}
          <p style={{ ...small, marginBottom: '0.5rem' }}>Reported in the last 30 days (tap to fix a mistake). Worked a day that isn't on the schedule? Use + Add hours.</p>
          {mine.length === 0 ? <div className="empty-state"><p>No hours reported yet.</p></div> : mine.map(e => row(e))}
        </>
      )}

      {isManager && tab === 'report' && (
        <>
          {period && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.8rem' }}>
                <button className="btn btn-ghost" style={{ padding: '0.4rem 0.8rem' }} onClick={() => setOffset(offset - 1)}>‹</button>
                <span style={{ fontWeight: 700 }}>{format(period.start, 'd MMM')} to {format(period.end, 'd MMM yyyy')}</span>
                <button className="btn btn-ghost" style={{ padding: '0.4rem 0.8rem' }} onClick={() => setOffset(offset + 1)}>›</button>
              </div>
              <button className="btn btn-primary btn-full" onClick={exportReport} disabled={!report.length} style={{ marginBottom: '1rem' }}>
                Export this pay period
              </button>
              {Object.entries(people).sort((a, b) => (a[1].name || '').localeCompare(b[1].name || '')).map(([id, p]) => (
                <div key={id} style={{ marginBottom: '1.2rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, marginBottom: '0.4rem' }}>
                    <span>{p.name}</span><span>{p.total.toFixed(2)} h</span>
                  </div>
                  {p.list.map(e => row(e))}
                </div>
              ))}
              {report.length === 0 && <div className="empty-state"><p>No hours reported for this period.</p></div>}
              {missing.length > 0 && (
                <div className="card" style={{ marginBottom: '1rem', borderColor: 'var(--warning)' }}>
                  <div style={{ fontWeight: 700, marginBottom: '0.4rem' }}>Scheduled but not reported</div>
                  {missing.map(s => <div key={s.id} style={small}>{day(s.date)}: {s.staff?.full_name}</div>)}
                </div>
              )}
            </>
          )}
          <div className="card">
            <p style={{ ...small, marginBottom: '0.6rem' }}>
              {anchor ? 'Dates not matching QuickBooks? Enter the first day of any QuickBooks pay period.'
                : 'To start, enter the first day of any QuickBooks pay period. The app counts every 2 weeks from there.'}
            </p>
            <input type="date" value={newAnchor} onChange={e => setNewAnchor(e.target.value)} />
            <button className="btn btn-ghost btn-full" onClick={saveAnchor} disabled={!newAnchor} style={{ marginTop: '0.5rem' }}>Save pay period start</button>
          </div>
        </>
      )}

      {form && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setForm(null)}>
          <div className="modal-sheet">
            <div className="modal-handle" />
            <h2 style={{ fontWeight: 800, marginBottom: '1rem' }}>
              {form.id ? 'Edit hours' : 'Hours worked'}{form.staff && ` for ${form.staff.full_name}`}
            </h2>
            <div className="form-group"><label>Date</label>
              <input type="date" max={ymd(new Date())} value={form.work_date} onChange={e => setForm({ ...form, work_date: e.target.value })} /></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
              <div className="form-group"><label>Started</label>
                <input type="time" value={form.start_time} onChange={e => setForm({ ...form, start_time: e.target.value })} /></div>
              <div className="form-group"><label>Finished</label>
                <input type="time" value={form.end_time} onChange={e => setForm({ ...form, end_time: e.target.value })} /></div>
            </div>
            <div className="form-group"><label>Unpaid break (minutes)</label>
              <input type="number" min="0" inputMode="numeric" value={form.break_minutes} onChange={e => setForm({ ...form, break_minutes: e.target.value })} /></div>
            <div className="form-group"><label>Note (optional)</label>
              <input type="text" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} /></div>
            {error && <p style={{ color: 'var(--danger)', marginBottom: '0.6rem' }}>{error}</p>}
            <button className="btn btn-primary btn-full" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
            {form.id && <button className="btn btn-ghost btn-full" onClick={remove} style={{ marginTop: '0.5rem', color: 'var(--danger)' }}>Delete</button>}
          </div>
        </div>
      )}

      <BottomNav />
    </div>
  );
}
