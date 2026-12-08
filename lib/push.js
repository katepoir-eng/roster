import { supabase } from './supabase';

// Public half of the notification key. The private half lives only in Vercel.
const PUBLIC_KEY = 'BBMI6GQPtAChDtwVT0H7IkepBfGq4fmhidU3lsqFfcfoDWkoKEZSTD3macBJGIHFz-07r1tqLjpjmc04f1f3g0A';

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const keyBytes = key => {
  const base = (key + '='.repeat((4 - (key.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base), c => c.charCodeAt(0));
};

// Registers this phone for the signed-in person. Permission must already be granted.
export async function registerDevice() {
  if (!pushSupported() || Notification.permission !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ||
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY) }));
    const { endpoint, keys } = sub.toJSON();
    const { error } = await supabase.rpc('save_device', { p_endpoint: endpoint, p_key: keys.p256dh, p_auth: keys.auth });
    return !error;
  } catch (e) {
    return false;
  }
}

// On sign out, stop sending this person's alerts to this phone.
export async function forgetDevice() {
  if (!pushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  } catch (e) {}
}
