import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';

// Always-visible way into swap requests, highlighted when one is waiting on you.
export default function SwapLink({ manager }) {
  const { profile } = useAuth();
  const [waiting, setWaiting] = useState(0);

  useEffect(() => {
    if (!profile) return;
    let q = supabase.from('swap_requests').select('id, shift:shift_id(id)').eq('status', 'pending');
    if (!manager) q = q.eq('target_staff_id', profile.id).is('target_answer', null);
    q.then(({ data }) => setWaiting((data || []).filter(s => s.shift).length));
  }, [profile, manager]);

  return (
    <Link href={manager ? '/manager/swaps' : '/staff/swaps'} className="card"
      style={{ display: 'flex', justifyContent: 'space-between', padding: '0.8rem 1rem', marginBottom: '1rem', fontWeight: 700, fontSize: '0.9rem', borderColor: waiting ? 'var(--accent)' : 'var(--border)' }}>
      <span>🔁 Swap requests{waiting > 0 && `: ${waiting} waiting for you`}</span>
      <span style={{ color: 'var(--accent)' }}>→</span>
    </Link>
  );
}
