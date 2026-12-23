import { getSyncConfig } from './lib/sync';

export function subscribeLiveServerUpdates(onUpdate: () => void): () => void {
  const { serverUrl } = getSyncConfig();
  const base = serverUrl.trim().replace(/\/+$/, '');
  const isStatic =
    typeof window !== 'undefined' &&
    (window.location.hostname.endsWith('github.io') ||
      window.location.protocol === 'capacitor:' ||
      window.location.protocol === 'file:');

  if (!base && isStatic) {
    return () => {};
  }

  let source: EventSource | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const connect = () => {
    if (stopped) return;
    try {
      source = new EventSource(`${base}/api/events`);
      source.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'farm-update') {
            onUpdate();
          }
        } catch {
          // ignore ping
        }
      };
      source.onerror = () => {
        source?.close();
        if (!stopped) {
          retryTimer = setTimeout(connect, 15000);
        }
      };
    } catch {
      // offline
    }
  };

  connect();

  return () => {
    stopped = true;
    if (retryTimer) clearTimeout(retryTimer);
    source?.close();
  };
}

export async function sendIotRelayCommand(id: string, state: 'on' | 'off' | 'auto'): Promise<boolean> {
  const { serverUrl, farmPin } = getSyncConfig();
  const base = serverUrl.trim().replace(/\/+$/, '');
  if (!base && typeof window !== 'undefined' && (window.location.hostname.endsWith('github.io') || window.location.protocol === 'capacitor:')) {
    return false;
  }
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (farmPin) headers['X-Farm-Key'] = farmPin;
    const res = await fetch(`${base}/api/iot/command`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ id, state })
    });
    return res.ok;
  } catch {
    return false;
  }
}
