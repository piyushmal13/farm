import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Home, Languages, RefreshCw, ShieldCheck, ShoppingBag, Sprout } from 'lucide-react';
import type { FarmData, Language } from './types';
import { t } from './lib/i18n';
import { loadAllData, seedStarterDataIfEmpty } from './lib/idb';
import {
  auditFarmMistakes,
  computeAccountBalances,
  computeBatchMetrics,
  computeEggSummary,
  computePartyLedgers
} from './lib/poultry';
import { getSyncConfig, syncWithCloudOrServer } from './lib/sync';
import { subscribeLiveServerUpdates } from './api';

const CustomerPortal = lazy(() => import('./components/CustomerPortal'));
const Dashboard = lazy(() =>
  import('./screens/Dashboard').then((m) => ({ default: m.Dashboard }))
);
const Entry = lazy(() =>
  import('./screens/Entry').then((m) => ({ default: m.Entry }))
);
const Health = lazy(() =>
  import('./screens/Health').then((m) => ({ default: m.Health }))
);
const Sales = lazy(() =>
  import('./screens/Sales').then((m) => ({ default: m.Sales }))
);
const Money = lazy(() =>
  import('./screens/Money').then((m) => ({ default: m.Money }))
);

const EMPTY_DATA: FarmData = {
  batches: [],
  daily_logs: [],
  egg_logs: [],
  incubator_batches: [],
  health_events: [],
  inventory: [],
  parties: [],
  orders: [],
  transactions: [],
  staff_attendance: [],
  hydroponic_trays: [],
  hydroponic_calls: [],
  visitor_logs: [],
  iot_devices: [],
  iot_readings: [],
  media_items: []
};

export default function App() {
  const [lang, setLang] = useState<Language>(
    () => (localStorage.getItem('gavran_lang_v2') as Language) || 'en'
  );
  const [urlBatchId, setUrlBatchId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const param = new URLSearchParams(window.location.search).get('batch');
    return param && param.trim() ? param.trim() : null;
  });
  const [previewBatchId, setPreviewBatchId] = useState<string | null>(null);
  const [localReady, setLocalReady] = useState(false);
  const [tab, setTab] = useState('home');
  const [subTab, setSubTab] = useState<string | undefined>(undefined);
  const [data, setData] = useState<FarmData>(EMPTY_DATA);
  const [syncing, setSyncing] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const autoSyncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadLocal = useCallback(async () => {
    await seedStarterDataIfEmpty();
    const all = await loadAllData();
    setData(all);
  }, []);

  const triggerCloudSync = useCallback(async () => {
    const cfg = getSyncConfig();
    if (!cfg.serverUrl && !cfg.googleSyncUrl && window.location.hostname.endsWith('github.io')) {
      return;
    }
    const res = await syncWithCloudOrServer();
    if (res.ok) {
      setLiveConnected(true);
      const all = await loadAllData();
      setData(all);
    }
  }, []);

  const refresh = useCallback(async () => {
    await loadLocal();
    if (autoSyncTimer.current) clearTimeout(autoSyncTimer.current);
    autoSyncTimer.current = setTimeout(() => {
      if (navigator.onLine) triggerCloudSync();
    }, 800);
  }, [loadLocal, triggerCloudSync]);

  useEffect(() => {
    loadLocal()
      .catch(() => {})
      .finally(() => {
        setLocalReady(true);
        if (navigator.onLine) triggerCloudSync();
      });
    const onOnline = () => triggerCloudSync();
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
      if (autoSyncTimer.current) clearTimeout(autoSyncTimer.current);
    };
  }, [loadLocal, triggerCloudSync]);

  const closeCustomerPortal = useCallback(() => {
    setPreviewBatchId(null);
    setUrlBatchId(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('batch')) {
        url.searchParams.delete('batch');
        window.history.replaceState({}, '', url.toString());
      }
    }
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const unsubscribe = subscribeLiveServerUpdates(async () => {
      await triggerCloudSync();
    });
    return unsubscribe;
  }, [triggerCloudSync]);

  function navigate(nextTab: string, nextSub?: string) {
    setTab(nextTab);
    setSubTab(nextSub);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function toggleLang() {
    const next: Language = lang === 'en' ? 'hi' : lang === 'hi' ? 'mr' : 'en';
    setLang(next);
    localStorage.setItem('gavran_lang_v2', next);
  }

  async function quickSync() {
    setSyncing(true);
    await triggerCloudSync();
    setSyncing(false);
  }

  const metricsList = useMemo(
    () =>
      data.batches
        .filter((b) => !b.deleted)
        .map((b) => computeBatchMetrics(b, data.daily_logs, data.health_events, data.transactions)),
    [data]
  );

  const ledgers = useMemo(
    () => computePartyLedgers(data.parties, data.transactions),
    [data.parties, data.transactions]
  );

  const balances = useMemo(
    () => computeAccountBalances(data.transactions, ledgers),
    [data.transactions, ledgers]
  );

  const eggSummary = useMemo(() => computeEggSummary(data), [data]);

  const alerts = useMemo(
    () => auditFarmMistakes(data, metricsList, ledgers),
    [data, metricsList, ledgers]
  );

  const portalLoadingShell = (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <div className="topbar-title">Know Your Gavran Bird</div>
          <div className="topbar-sub">Farm-to-Table Batch Traceability</div>
        </div>
        <button type="button" className="pill-btn" onClick={closeCustomerPortal}>
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Return to Farm App</span>
        </button>
      </header>
      <main className="main-content">
        <section className="card">
          <div style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
            Loading verified batch traceability record...
          </div>
        </section>
      </main>
    </div>
  );

  const activePortalBatchId = previewBatchId || urlBatchId;
  if (activePortalBatchId) {
    if (!localReady && !previewBatchId) {
      return portalLoadingShell;
    }

    return (
      <Suspense fallback={portalLoadingShell}>
        <CustomerPortal
          batchId={activePortalBatchId}
          data={data}
          metrics={metricsList.find((m) => m.batch.id === activePortalBatchId)}
          onCloseToFarm={closeCustomerPortal}
        />
      </Suspense>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <div className="topbar-title">{t('appTitle', lang)}</div>
          <div className="topbar-sub">
            {liveConnected && <span className="live-dot" />}
            {t('subtitle', lang)}
          </div>
        </div>
        <div className="topbar-actions">
          <button className="pill-btn" onClick={quickSync} title="Sync Cloud Now">
            <RefreshCw size={14} className={syncing ? 'spin' : ''} />
            Sync
          </button>
          <button className="pill-btn" onClick={toggleLang}>
            <Languages size={14} />
            {lang === 'en' ? 'हिंदी' : 'EN'}
          </button>
        </div>
      </header>

      <main className="main-content">
        <Suspense
          fallback={
            <section className="card">
              <div style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
                Loading...
              </div>
            </section>
          }
        >
          {tab === 'home' && (
            <Dashboard
              lang={lang}
              data={data}
              metricsList={metricsList}
              alerts={alerts}
              balances={balances}
              eggSummary={eggSummary}
              onNavigate={navigate}
              onPreviewBatch={(id) => setPreviewBatchId(id)}
              onRefresh={refresh}
            />
          )}
          {tab === 'orders' && (
            <Sales metrics={metricsList} eggStock={eggSummary.eggStock}
              lang={lang}
              initialSub={subTab}
              batches={data.batches}
              parties={data.parties}
              orders={data.orders}
              ledgers={ledgers}
              transactions={data.transactions}
              onRefresh={refresh}
            />
          )}
          {tab === 'flock' && (
            <Entry metrics={metricsList}
              lang={lang}
              initialSub={subTab}
              batches={data.batches}
              logs={data.daily_logs}
              eggLogs={data.egg_logs}
              incubatorBatches={data.incubator_batches}
              eggSummary={eggSummary}
              inventory={data.inventory}
              hydroTrays={data.hydroponic_trays}
              hydroCalls={data.hydroponic_calls}
              mediaItems={data.media_items}
              onRefresh={refresh}
            />
          )}
          {tab === 'health' && (
            <Health
              lang={lang}
              initialSub={subTab}
              data={data}
              batches={data.batches}
              logs={data.daily_logs}
              healthEvents={data.health_events}
              inventory={data.inventory}
              visitorLogs={data.visitor_logs}
              iotDevices={data.iot_devices}
              iotReadings={data.iot_readings}
              liveConnected={liveConnected}
              onRefresh={refresh}
            />
          )}
          {tab === 'money' && (
            <Money
              lang={lang}
              data={data}
              metricsList={metricsList}
              eggSummary={eggSummary}
              batches={data.batches}
              parties={data.parties}
              transactions={data.transactions}
              staffAttendance={data.staff_attendance}
              balances={balances}
              onRefresh={refresh}
            />
          )}
        </Suspense>
      </main>

      <nav className="bottom-nav">
        <button className={`nav-btn ${tab === 'home' ? 'active' : ''}`} onClick={() => navigate('home')}>
          <Home size={20} />
          <span>{t('navHome', lang)}</span>
        </button>
        <button className={`nav-btn ${tab === 'orders' ? 'active' : ''}`} onClick={() => navigate('orders')}>
          <ShoppingBag size={20} />
          <span>{t('navOrders', lang)}</span>
        </button>
        <button className={`nav-btn ${tab === 'flock' ? 'active' : ''}`} onClick={() => navigate('flock')}>
          <Sprout size={20} />
          <span>{t('navFlock', lang)}</span>
        </button>
        <button className={`nav-btn ${tab === 'health' ? 'active' : ''}`} onClick={() => navigate('health')}>
          <ShieldCheck size={20} />
          <span>{t('navHealth', lang)}</span>
        </button>
        <button className={`nav-btn ${tab === 'money' ? 'active' : ''}`} onClick={() => navigate('money')}>
          <BookOpen size={20} />
          <span>{t('navMoney', lang)}</span>
        </button>
      </nav>
    </div>
  );
}
