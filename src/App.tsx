import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Home, Languages, PlusSquare, RefreshCw, ShoppingBag, Syringe, Thermometer } from 'lucide-react';
import type { FarmData, Language } from './types';
import { t } from './lib/i18n';
import { loadAllData, seedStarterDataIfEmpty } from './lib/idb';
import {
  auditFarmMistakes,
  computeAccountBalances,
  computeBatchMetrics,
  computePartyLedgers
} from './lib/poultry';
import { syncWithPhoneServer } from './lib/sync';
import { Dashboard } from './screens/Dashboard';
import { Entry } from './screens/Entry';
import { Health } from './screens/Health';
import { Sales } from './screens/Sales';
import { Money } from './screens/Money';
import { IoT } from './screens/IoT';

const EMPTY_DATA: FarmData = {
  batches: [],
  daily_logs: [],
  health_events: [],
  inventory: [],
  parties: [],
  transactions: [],
  iot_readings: [],
  media_items: []
};

export default function App() {
  const [lang, setLang] = useState<Language>(
    () => (localStorage.getItem('gavran_lang') as Language) || 'en'
  );
  const [tab, setTab] = useState('home');
  const [data, setData] = useState<FarmData>(EMPTY_DATA);
  const [syncing, setSyncing] = useState(false);

  const refresh = useCallback(async () => {
    await seedStarterDataIfEmpty();
    const all = await loadAllData();
    setData(all);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  function toggleLang() {
    const next: Language = lang === 'en' ? 'hi' : 'en';
    setLang(next);
    localStorage.setItem('gavran_lang', next);
  }

  async function quickSync() {
    setSyncing(true);
    const res = await syncWithPhoneServer();
    if (res.ok) await refresh();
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

  const alerts = useMemo(
    () => auditFarmMistakes(data, metricsList, ledgers),
    [data, metricsList, ledgers]
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <div className="topbar-title">{t('appTitle', lang)}</div>
          <div className="topbar-sub">{t('subtitle', lang)}</div>
        </div>
        <div className="topbar-actions">
          <button className="pill-btn" onClick={quickSync} title="Sync with Host Phone">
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
            metricsList={metricsList}
            alerts={alerts}
            balances={balances}
            onNavigate={setTab}
            onRefresh={refresh}
          />
        )}
        {tab === 'entry' && (
          <Entry
            lang={lang}
            batches={data.batches}
            logs={data.daily_logs}
            inventory={data.inventory}
            mediaItems={data.media_items}
            onRefresh={refresh}
          />
        )}
        {tab === 'health' && (
          <Health
            lang={lang}
            batches={data.batches}
            healthEvents={data.health_events}
            inventory={data.inventory}
            onRefresh={refresh}
          />
        )}
        {tab === 'sales' && (
          <Sales
            lang={lang}
            batches={data.batches}
            parties={data.parties}
            ledgers={ledgers}
            onRefresh={refresh}
          />
        )}
        {tab === 'money' && (
          <Money
            lang={lang}
            batches={data.batches}
            parties={data.parties}
            transactions={data.transactions}
            balances={balances}
            onRefresh={refresh}
          />
        )}
        {tab === 'iot' && (
          <IoT lang={lang} iotReadings={data.iot_readings} onRefresh={refresh} />
        )}
      </main>

      <nav className="bottom-nav">
        <button className={`nav-btn ${tab === 'home' ? 'active' : ''}`} onClick={() => setTab('home')}>
          <Home size={19} />
          <span>{t('navHome', lang)}</span>
        </button>
        <button className={`nav-btn ${tab === 'entry' ? 'active' : ''}`} onClick={() => setTab('entry')}>
          <PlusSquare size={19} />
          <span>{t('navEntry', lang)}</span>
        </button>
        <button className={`nav-btn ${tab === 'health' ? 'active' : ''}`} onClick={() => setTab('health')}>
          <Syringe size={19} />
          <span>{t('navHealth', lang)}</span>
        </button>
        <button className={`nav-btn ${tab === 'sales' ? 'active' : ''}`} onClick={() => setTab('sales')}>
          <ShoppingBag size={19} />
          <span>{t('navSales', lang)}</span>
        </button>
        <button className={`nav-btn ${tab === 'money' ? 'active' : ''}`} onClick={() => setTab('money')}>
          <BookOpen size={19} />
          <span>{t('navMoney', lang)}</span>
        </button>
        <button className={`nav-btn ${tab === 'iot' ? 'active' : ''}`} onClick={() => setTab('iot')}>
          <Thermometer size={19} />
          <span>{t('navIot', lang)}</span>
        </button>
      </nav>
    </div>
  );
}
