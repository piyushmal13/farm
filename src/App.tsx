import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Home, Languages, PlusSquare, RefreshCw, ShoppingBag, Syringe, Thermometer } from 'lucide-react';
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
import { Dashboard } from './screens/Dashboard';
import { Entry } from './screens/Entry';
import { Health } from './screens/Health';
import { Sales } from './screens/Sales';
import { Money } from './screens/Money';
import { IoT } from './screens/IoT';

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
    () => (localStorage.getItem('gavran_lang') as Language) || 'hi'
  );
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
    loadLocal().then(() => {
      if (navigator.onLine) triggerCloudSync();
    });
    const onOnline = () => triggerCloudSync();
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
      if (autoSyncTimer.current) clearTimeout(autoSyncTimer.current);
    };
  }, [loadLocal, triggerCloudSync]);

  useEffect(() => {
    const unsubscribe = subscribeLiveServerUpdates(async () => {
      await triggerCloudSync();
    });
    return unsubscribe;
  }, [triggerCloudSync]);

  function navigate(nextTab: string, nextSub?: string) {
    setTab(nextTab);
    setSubTab(nextSub);
  }

  function toggleLang() {
    const next: Language = lang === 'en' ? 'hi' : 'en';
    setLang(next);
    localStorage.setItem('gavran_lang', next);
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
            {lang === 'en' ? 'हिं' : 'EN'}
          </button>
        </div>
      </header>

      <main className="main-content">
        {tab === 'home' && (
          <Dashboard
            lang={lang}
            data={data}
            metricsList={metricsList}
            alerts={alerts}
            balances={balances}
            eggSummary={eggSummary}
            onNavigate={navigate}
            onRefresh={refresh}
          />
        )}
        {tab === 'entry' && (
          <Entry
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
            batches={data.batches}
            logs={data.daily_logs}
            healthEvents={data.health_events}
            inventory={data.inventory}
            visitorLogs={data.visitor_logs}
            onRefresh={refresh}
          />
        )}
        {tab === 'sales' && (
          <Sales
            lang={lang}
            initialSub={subTab}
            batches={data.batches}
            parties={data.parties}
            orders={data.orders}
            ledgers={ledgers}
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
        {tab === 'iot' && (
          <IoT
            lang={lang}
            iotDevices={data.iot_devices}
            iotReadings={data.iot_readings}
            liveConnected={liveConnected}
            onRefresh={refresh}
          />
        )}
      </main>

      <nav className="bottom-nav">
        <button className={`nav-btn ${tab === 'home' ? 'active' : ''}`} onClick={() => navigate('home')}>
          <Home size={19} />
          <span>{t('navHome', lang)}</span>
        </button>
        <button className={`nav-btn ${tab === 'entry' ? 'active' : ''}`} onClick={() => navigate('entry')}>
          <PlusSquare size={19} />
          <span>{t('navEntry', lang)}</span>
        </button>
        <button className={`nav-btn ${tab === 'health' ? 'active' : ''}`} onClick={() => navigate('health')}>
          <Syringe size={19} />
          <span>{t('navHealth', lang)}</span>
        </button>
        <button className={`nav-btn ${tab === 'sales' ? 'active' : ''}`} onClick={() => navigate('sales')}>
          <ShoppingBag size={19} />
          <span>{t('navSales', lang)}</span>
        </button>
        <button className={`nav-btn ${tab === 'money' ? 'active' : ''}`} onClick={() => navigate('money')}>
          <BookOpen size={19} />
          <span>{t('navMoney', lang)}</span>
        </button>
        <button className={`nav-btn ${tab === 'iot' ? 'active' : ''}`} onClick={() => navigate('iot')}>
          <Thermometer size={19} />
          <span>{t('navIot', lang)}</span>
        </button>
      </nav>
    </div>
  );
}
