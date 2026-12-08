import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import BottomNav from '../../components/BottomNav';
import SwapCard, { SWAP_SELECT } from '../../components/SwapCard';

export default function StaffSwaps() {
  const { profile, loading } = useAuth();
  const router = useRouter();
  const [swaps, setSwaps] = useState([]);

  useEffect(() => { if (!loading && !profile) router.replace('/'); }, [profile, loading]);
  useEffect(() => { if (profile) fetchSwaps(); }, [profile]);

  async function fetchSwaps() {
    const { data } = await supabase.from('swap_requests').select(SWAP_SELECT)
      .or(`requester_id.eq.${profile.id},target_staff_id.eq.${profile.id}`)
      .order('created_at', { ascending: false }).limit(30);
    setSwaps((data || []).filter(s => s.shift));
  }

  async function answer(id, yes) {
    const { error } = await supabase.rpc('answer_swap', { request: id, yes });
    if (error) alert(error.message);
    fetchSwaps();
  }

  async function cancel(id) {
    if (!confirm('Cancel this request?')) return;
    const { error } = await supabase.from('swap_requests').delete().eq('id', id);
    if (error) alert('Could not cancel. Please try again.');
    fetchSwaps();
  }

  if (loading || !profile) return <div className="spinner" />;

  return (
    <div className="container page-content">
      <div className="page-header"><h1>Shift Swaps</h1></div>
      {swaps.length === 0 ? (
        <div className="empty-state"><p>No swap requests yet.<br />Tap Swap on one of your shifts to make one.</p></div>
      ) : swaps.map(swap => (
        <SwapCard key={swap.id} swap={swap}>
          {swap.status === 'pending' && swap.target_staff_id === profile.id && !swap.target_answer && (
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem' }}>
              <button className="btn btn-success" style={{ flex: 1 }} onClick={() => answer(swap.id, true)}>Yes, I can</button>
              <button className="btn btn-danger" style={{ flex: 1 }} onClick={() => answer(swap.id, false)}>No</button>
            </div>
          )}
          {swap.status === 'pending' && swap.requester_id === profile.id && (
            <button className="btn btn-ghost btn-full" style={{ marginTop: '0.6rem' }} onClick={() => cancel(swap.id)}>Cancel request</button>
          )}
        </SwapCard>
      ))}
      <BottomNav />
    </div>
  );
}
