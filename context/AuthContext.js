import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const AuthContext = createContext({});

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [staffViewMode, setStaffViewMode] = useState(false);
  const [markets, setMarkets] = useState([]); // markets this person belongs to

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      if (session?.user) fetchProfile(session.user.id);
      else setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) fetchProfile(session.user.id);
      else { setProfile(null); setMarkets([]); setLoading(false); setStaffViewMode(false); }
    });
    return () => subscription.unsubscribe();
  }, []);

  async function fetchProfile(userId) {
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).single();
    setProfile(data);
    setLoading(false);
    const { data: rows } = await supabase.from('memberships').select('market:markets(*)').eq('user_id', userId);
    setMarkets((rows || []).map(r => r.market).sort((a, b) => a.name.localeCompare(b.name)));
  }

  // The database only shows the market stored on your profile, so switching
  // saves the choice and reloads every screen.
  async function switchMarket(marketId) {
    const { error } = await supabase.from('profiles').update({ market_id: marketId }).eq('id', profile.id);
    if (error) { alert('Could not switch market: ' + error.message); return; }
    window.location.reload();
  }

  async function signIn(email, password) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error };
  }

  async function signOut() {
    await supabase.auth.signOut();
    setStaffViewMode(false);
  }

  // effectiveProfile: in staffViewMode, pretend role is 'staff'
  const effectiveProfile = profile && staffViewMode
    ? { ...profile, role: 'staff' }
    : profile;

  return (
    <AuthContext.Provider value={{
      user,
      profile: effectiveProfile,
      realProfile: profile, // always the real profile, used for DB writes
      loading,
      signIn,
      signOut,
      staffViewMode,
      setStaffViewMode,
      market: markets.find(m => m.id === profile?.market_id) || null,
      markets,
      switchMarket,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
