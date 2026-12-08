import { useEffect, useState } from 'react';
import { pushSupported, registerDevice } from '../lib/push';

// Shown on the first page until this phone is set up for notifications.
export default function NotifyPrompt() {
  const [state, setState] = useState(null);

  useEffect(() => {
    if (!pushSupported()) {
      // iPhones only offer notifications to apps added to the home screen.
      if (/iPhone|iPad/.test(navigator.userAgent) && !window.navigator.standalone) setState('install');
    } else if (Notification.permission === 'default') setState('ask');
  }, []);

  async function turnOn() {
    const result = await Notification.requestPermission();
    if (result !== 'granted') { setState('blocked'); return; }
    setState((await registerDevice()) ? 'done' : 'failed');
  }

  if (!state) return null;
  return (
    <div className="card" style={{ marginBottom: '1rem', borderColor: 'var(--accent)', fontSize: '0.88rem' }}>
      {state === 'ask' && (
        <>
          <div style={{ marginBottom: '0.6rem', fontWeight: 700 }}>Get shift changes and messages on this phone</div>
          <button className="btn btn-primary btn-full" onClick={turnOn}>🔔 Turn on notifications</button>
        </>
      )}
      {state === 'install' && 'To get notifications on iPhone: in Safari tap Share, then "Add to Home Screen". Open Roster from that new icon and turn notifications on.'}
      {state === 'blocked' && 'Notifications are blocked. Allow them for Roster in your phone settings.'}
      {state === 'done' && '✓ Notifications are on for this phone.'}
      {state === 'failed' && 'Could not finish setting up. Close the app, open it again and retry.'}
    </div>
  );
}
