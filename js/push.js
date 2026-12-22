// Web Push on the client: register the service worker and let a person turn
// phone notifications on or off from a single button.

const SUPPORTED =
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function urlBase64ToUint8Array(base64) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) arr[i] = raw.charCodeAt(i);
  return arr;
}

export async function initPush(btn) {
  if (!btn) return;
  if (!SUPPORTED) {
    btn.hidden = true;
    return;
  }

  let reg;
  try {
    reg = await navigator.serviceWorker.register('/sw.js');
  } catch (err) {
    btn.hidden = true;
    return;
  }

  const paint = async () => {
    const perm = Notification.permission;
    const sub = await reg.pushManager.getSubscription();
    if (perm === 'granted' && sub) {
      btn.textContent = '🔔 Notifications on';
      btn.dataset.state = 'on';
      btn.disabled = false;
      btn.title = 'Tap to turn off notifications on this device';
    } else if (perm === 'denied') {
      btn.textContent = '🔕 Notifications blocked';
      btn.dataset.state = 'denied';
      btn.disabled = true;
      btn.title = 'Allow notifications for this site in your browser or phone settings.';
    } else {
      btn.textContent = '🔔 Turn on notifications';
      btn.dataset.state = 'off';
      btn.disabled = false;
      btn.title = 'Get feed + reminder pop-ups on this device';
    }
    btn.hidden = false;
  };

  await paint();

  btn.addEventListener('click', async () => {
    // Turn OFF.
    if (btn.dataset.state === 'on') {
      btn.disabled = true;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        try {
          await fetch('/api/subscribe', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: sub.endpoint }),
          });
        } catch (err) {
          /* ignore — still unsubscribe locally */
        }
        await sub.unsubscribe();
      }
      await paint();
      return;
    }

    // Turn ON.
    btn.disabled = true;
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        await paint();
        return;
      }
      const keyRes = await fetch('/api/push-key');
      const { key } = await keyRes.json();
      if (!key) {
        btn.textContent = 'Notifications not set up yet';
        return;
      }
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key),
      });
      await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: sub }),
      });
    } catch (err) {
      console.error('Enabling notifications failed', err);
    }
    await paint();
  });
}
