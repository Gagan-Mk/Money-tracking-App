// Returns the VAPID public key so the browser can subscribe. The public key is
// not a secret; the private key stays server-side in VAPID_PRIVATE_KEY.
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({ key: process.env.VAPID_PUBLIC_KEY || '' });
}
