import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import BottomNav from '../../components/BottomNav';
import SwapCard, { SWAP_SELECT } from '../../components/SwapCard';

export default function ManagerSwaps() {
  const { profile, loading } = useAuth();
  const router = useRouter();
  const [swaps, setSwaps] = useState([]);
  const [filter, setFilter] = useState('pending');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && (!profile || !['manager', 'admin'].includes(profile.role))) router.replace('/');
  }, [profile, loading]);
  useEffect(() => { if (profile) fetchSwaps(); }, [profile, filter]);

  async function fetchSwaps() {
    const { data } = await supabase.from('swap_requests').select(SWAP_SELECT)
      .eq('status', filter).order('created_at', { ascending: false }).limit(50);
    setSwaps((data || []).filter(s => s.shift));
  }

  // Approving moves the shift(s) on the roster, all in one step.
  async function decide(id, approve) {
    setBusy(true);
    const { error } = await supabase.rpc('decide_swap', { request: id, approve });
    setBusy(false);
    if (error) alert(error.message);
    fetchSwaps();
  }

  if (loading || !profile) return <div className="spinner" />;

  return (
    <div className="container page-content">
      <div className="page-header"><h1>Swap Requests</h1></div>
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
        {['pending', 'approved', 'declined'].map(s => (
          <button key={s} onClick={() => setFilter(s)} className={`btn ${filter === s ? 'btn-primary' : 'btn-ghost'}`}
            style={{ flex: 1, padding: '0.5rem', fontSize: '0.8rem', textTransform: 'capitalize' }}>{s}</button>
        ))}
      </div>
      {swaps.length === 0 ? (
        <div className="empty-state"><p>No {filter} swap requests.</p></div>
      ) : swaps.map(swap => (
        <SwapCard key={swap.id} swap={swap}>
          {swap.status === 'pending' && (
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem' }}>
              <button className="btn btn-success" style={{ flex: 1 }} disabled={busy} onClick={() => decide(swap.id, true)}>Approve</button>
              <button className="btn btn-danger" style={{ flex: 1 }} disabled={busy} onClick={() => decide(swap.id, false)}>Decline</button>
            </div>
          )}
        </SwapCard>
      ))}
      <BottomNav />
    </div>
  );
}
