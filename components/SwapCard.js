import { format, parseISO } from 'date-fns';

export const SWAP_SELECT = '*, requester:requester_id(full_name), target:target_staff_id(full_name), shift:shift_id(date, start_time, end_time), other:target_shift_id(date, start_time, end_time)';

const when = s => s ? `${format(parseISO(s.date), 'EEE d MMM')}, ${s.start_time.slice(0,5)}–${s.end_time.slice(0,5)}` : '';

export default function SwapCard({ swap, children }) {
  const who = swap.target?.full_name || 'someone';
  return (
    <div className="card" style={{ marginBottom: '0.8rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.6rem', marginBottom: '0.4rem' }}>
        <div style={{ fontWeight: 800 }}>
          {swap.kind === 'swap' ? `${swap.requester?.full_name} and ${who} swap` : `${who} takes over from ${swap.requester?.full_name}`}
        </div>
        <span className={`badge badge-${swap.status}`}>{swap.status}</span>
      </div>
      <div style={{ fontSize: '0.85rem' }}>{swap.requester?.full_name}'s shift: {when(swap.shift)}</div>
      {swap.kind === 'swap' && <div style={{ fontSize: '0.85rem' }}>{who}'s shift: {when(swap.other)}</div>}
      {swap.note && <div style={{ fontSize: '0.82rem', color: 'var(--text-dim)', fontStyle: 'italic', marginTop: '0.3rem' }}>"{swap.note}"</div>}
      {swap.status === 'pending' && swap.target && (
        <div style={{ fontSize: '0.8rem', color: 'var(--text-dim)', marginTop: '0.3rem' }}>
          {swap.target_answer ? `${who} said ${swap.target_answer}` : `Waiting for ${who} to answer`}
        </div>
      )}
      {children}
    </div>
  );
}
