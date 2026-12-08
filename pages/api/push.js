import webpush from 'web-push';

const PUBLIC_KEY = 'BBMI6GQPtAChDtwVT0H7IkepBfGq4fmhidU3lsqFfcfoDWkoKEZSTD3macBJGIHFz-07r1tqLjpjmc04f1f3g0A';
// Only the real phone notification services may be contacted.
const ALLOWED = /(^|\.)(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;

const allowed = endpoint => {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && ALLOWED.test(url.hostname);
  } catch (e) {
    return false;
  }
};

// Called by the database. Each request carries the device addresses to notify,
// which only the database and the device owner can read.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  if (!process.env.VAPID_PRIVATE_KEY) return res.status(503).json({ error: 'Notification key not set up' });
  const { devices, title, body, link } = req.body || {};
  if (!Array.isArray(devices) || devices.length > 200) return res.status(400).end();

  webpush.setVapidDetails('https://roster-ten-tau.vercel.app', PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  const payload = JSON.stringify({
    title: String(title || 'Roster').slice(0, 100),
    body: String(body || '').slice(0, 200),
    link: typeof link === 'string' && /^\/[a-z/]*$/.test(link) ? link : '/',
  });
  const results = await Promise.allSettled(
    devices.filter(d => allowed(d?.endpoint)).map(d => webpush.sendNotification(d, payload))
  );
  res.status(200).json({ sent: results.filter(r => r.status === 'fulfilled').length });
}
