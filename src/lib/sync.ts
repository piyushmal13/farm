import type { FarmData } from '../types';
import { getMediaBlob, loadAllData, mergeRemoteData, saveMediaBlob } from './idb';

export interface SyncConfig {
  serverUrl: string;
  googleSyncUrl: string;
}

export function getSyncConfig(): SyncConfig {
  return {
    serverUrl: localStorage.getItem('gavran_server_url') || '',
    googleSyncUrl: localStorage.getItem('gavran_google_sync_url') || ''
  };
}

export function saveSyncConfig(cfg: SyncConfig): void {
  localStorage.setItem('gavran_server_url', cfg.serverUrl.trim().replace(/\/+$/, ''));
  localStorage.setItem('gavran_google_sync_url', cfg.googleSyncUrl.trim());
}

export async function syncWithPhoneServer(serverUrlOverride?: string): Promise<{
  ok: boolean;
  pushed: number;
  pulled: number;
  error?: string;
}> {
  const cfg = getSyncConfig();
  const base = (serverUrlOverride !== undefined ? serverUrlOverride : cfg.serverUrl).replace(/\/+$/, '');
  const localData = await loadAllData();

  try {
    const pushRes = await fetch(`${base}/api/sync/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: localData })
    });
    if (!pushRes.ok) throw new Error(`Server push HTTP ${pushRes.status}`);
    const pushJson = await pushRes.json();

    for (const item of localData.media_items) {
      if (item.deleted) continue;
      const blobUrl = await getMediaBlob(item.id);
      if (blobUrl) {
        await fetch(`${base}/api/media`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: item.id,
            dataUrl: blobUrl,
            mimeType: item.mime_type,
            filename: item.filename
          })
        }).catch(() => {});
      }
    }

    const lastSync = localStorage.getItem('gavran_last_sync_at') || '';
    const pullRes = await fetch(`${base}/api/sync/pull?since=${encodeURIComponent(lastSync)}`);
    if (!pullRes.ok) throw new Error(`Server pull HTTP ${pullRes.status}`);
    const pullJson = await pullRes.json();

    const pulled = await mergeRemoteData(pullJson.data || {});

    const remoteMedia = pullJson.data?.media_items || [];
    for (const m of remoteMedia) {
      if (m.deleted) continue;
      const existing = await getMediaBlob(m.id);
      if (!existing) {
        try {
          const mediaRes = await fetch(`${base}/api/media/${m.id}`);
          if (mediaRes.ok) {
            const blob = await mediaRes.blob();
            const dataUrl = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(String(reader.result || ''));
              reader.readAsDataURL(blob);
            });
            if (dataUrl) await saveMediaBlob(m.id, dataUrl);
          }
        } catch {
          // ignore media fetch failure
        }
      }
    }

    localStorage.setItem('gavran_last_sync_at', pullJson.serverTime || new Date().toISOString());
    return { ok: true, pushed: pushJson.applied || 0, pulled };
  } catch (err) {
    return {
      ok: false,
      pushed: 0,
      pulled: 0,
      error: err instanceof Error ? err.message : 'Sync failed'
    };
  }
}

export async function syncWithGoogleSheets(): Promise<{
  ok: boolean;
  pushed: number;
  pulled: number;
  error?: string;
}> {
  const { googleSyncUrl } = getSyncConfig();
  if (!googleSyncUrl) {
    return { ok: false, pushed: 0, pulled: 0, error: 'Google Apps Script URL not set' };
  }
  try {
    const localData = await loadAllData();

    // Upload photos without drive_url directly to Google Drive folder via Apps Script
    for (const m of localData.media_items) {
      if (m.deleted || m.drive_url) continue;
      const blob = await getMediaBlob(m.id);
      if (blob && m.media_type === 'image') {
        const upRes = await fetch(googleSyncUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'upload_media',
            id: m.id,
            dataUrl: blob,
            mimeType: m.mime_type,
            filename: m.filename
          })
        }).catch(() => null);
        if (upRes?.ok) {
          const upJson = await upRes.json().catch(() => null);
          if (upJson?.drive_url) {
            m.drive_url = upJson.drive_url;
          }
        }
      }
    }

    const pushRes = await fetch(googleSyncUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ data: localData })
    });
    const pushJson = await pushRes.json();

    const pullRes = await fetch(googleSyncUrl);
    const pullJson = await pullRes.json();
    const pulled = await mergeRemoteData(pullJson.data || {});

    return { ok: true, pushed: pushJson.applied || 0, pulled };
  } catch (err) {
    return {
      ok: false,
      pushed: 0,
      pulled: 0,
      error: err instanceof Error ? err.message : 'Google Sync failed'
    };
  }
}

export async function exportFullBackupJson(): Promise<string> {
  const data: FarmData = await loadAllData();
  const mediaBlobs: Record<string, string> = {};
  for (const m of data.media_items) {
    const b = await getMediaBlob(m.id);
    if (b) mediaBlobs[m.id] = b;
  }
  return JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), data, mediaBlobs }, null, 2);
}

export async function importFullBackupJson(jsonText: string): Promise<number> {
  const parsed = JSON.parse(jsonText);
  const applied = await mergeRemoteData(parsed.data || {});
  if (parsed.mediaBlobs && typeof parsed.mediaBlobs === 'object') {
    for (const [id, dataUrl] of Object.entries(parsed.mediaBlobs)) {
      if (typeof dataUrl === 'string') {
        await saveMediaBlob(id, dataUrl);
      }
    }
  }
  return applied;
}

export function exportRowsToCsv<T extends object>(rows: T[]): string {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const s = String(v ?? '').replace(/"/g, '""');
    return /[",\n]/.test(s) ? `"${s}"` : s;
  };
  return [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => escape((r as Record<string, unknown>)[h])).join(','))
  ].join('\n');
}
