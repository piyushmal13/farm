import { getSyncConfig } from './lib/sync';

export function subscribeLiveServerUpdates(onUpdate: () => void): () => void {
  const { serverUrl } = getSyncConfig();
  const base = serverUrl.replace(/\/+$/, '');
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
          // ignore keepalive/non-json
        }
      };
      source.onerror = () => {
        source?.close();
        if (!stopped) {
          retryTimer = setTimeout(connect, 10000);
        }
      };
    } catch {
      // offline or no server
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
  const { serverUrl } = getSyncConfig();
  const base = serverUrl.replace(/\/+$/, '');
  try {
    const res = await fetch(`${base}/api/iot/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, state })
    });
    return res.ok;
  } catch {
    return false;
  }
}
