import { useEffect, useState } from 'react';
import { Icon } from './components/Icon';
import { Sheet, ToastView } from './components/ui';
import { useStore } from './store';
import { todayKey } from './lib/date';
import type { MealId } from './lib/types';
import { Today } from './screens/Today';
import { Stats } from './screens/Stats';
import { Recipes } from './screens/Recipes';
import { Profile } from './screens/Profile';
import { AddFood } from './screens/AddFood';

type Tab = 'today' | 'stats' | 'recipes' | 'profile';
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'today', label: 'Heute', icon: 'home' },
  { id: 'stats', label: 'Statistik', icon: 'chart' },
  { id: 'recipes', label: 'Rezepte', icon: 'book' },
  { id: 'profile', label: 'Profil', icon: 'user' },
];

function mealNow(): MealId {
  const h = new Date().getHours();
  return h < 10 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snack';
}

const tabFromHash = (): Tab => {
  const h = location.hash.replace('#', '');
  return (['today', 'stats', 'recipes', 'profile'] as Tab[]).includes(h as Tab) ? (h as Tab) : 'today';
};

export function App() {
  const { ready, settings, saveSettings, entries, loadError } = useStore();
  const [tab, setTabState] = useState<Tab>(tabFromHash);
  const [date, setDate] = useState(todayKey());
  const [add, setAdd] = useState<MealId | null>(null);

  const setTab = (t: Tab) => {
    setTabState(t);
    history.replaceState(null, '', t === 'today' ? location.pathname + location.search : `#${t}`);
    window.scrollTo({ top: 0 });
  };

  // Theme
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  // Jump to the new day when the app is reopened after midnight.
  useEffect(() => {
    let last = todayKey();
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      const t = todayKey();
      if (t !== last) {
        setDate((d) => (d === last ? t : d));
        last = t;
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  if (!ready) return <div className="screen center muted" style={{ paddingTop: 120 }}>Lädt …</div>;

  const showWelcome = !settings.onboarded && entries.length === 0;

  return (
    <div className="app">
      {loadError && <div className="callout" style={{ margin: 16 }}>{loadError}</div>}
      {tab === 'today' && <Today date={date} setDate={setDate} onAdd={setAdd} />}
      {tab === 'stats' && <Stats openDay={(d) => { setDate(d); setTab('today'); }} />}
      {tab === 'recipes' && <Recipes />}
      {tab === 'profile' && <Profile />}

      <nav className="tabbar" aria-label="Hauptnavigation">
        <div className="tabbar-inner">
          {TABS.slice(0, 2).map((t) => (
            <button key={t.id} className="tab" aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
              <Icon name={t.icon} /> {t.label}
            </button>
          ))}
          <button className="fab" onClick={() => { if (tab !== 'today') setTab('today'); setAdd(date === todayKey() ? mealNow() : 'lunch'); }} aria-label="Lebensmittel hinzufügen">
            <Icon name="plus" />
          </button>
          {TABS.slice(2).map((t) => (
            <button key={t.id} className="tab" aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
              <Icon name={t.icon} /> {t.label}
            </button>
          ))}
        </div>
      </nav>

      {add && <AddFood date={date} meal={add} onClose={() => setAdd(null)} />}

      {showWelcome && (
        <Sheet title="Willkommen bei Kalo" onClose={() => saveSettings({ onboarded: true })}>
          <div style={{ display: 'grid', gap: 12, fontSize: 15 }}>
            {[
              ['search', 'Über 8.000 Lebensmittel offline, dazu Millionen Supermarkt-Produkte über Open Food Facts.'],
              ['barcode', 'Barcode scannen und Menge eingeben, Kalo rechnet alles automatisch.'],
              ['sparkle', 'Mahlzeit einfach beschreiben: „200 g Hähnchen, 150 g Reis“.'],
              ['shield', 'Deine Daten bleiben auf deinem Gerät. Kein Konto, keine Werbung.'],
            ].map(([ic, t]) => (
              <div key={ic} className="row" style={{ alignItems: 'flex-start' }}>
                <span className="meal-ico" style={{ background: 'color-mix(in srgb, var(--kcal) 14%, transparent)', color: 'var(--kcal)' }}><Icon name={ic} /></span>
                <span style={{ paddingTop: 8 }}>{t}</span>
              </div>
            ))}
          </div>
          <p className="note">Für ein persönliches Kalorienziel brauchst du ein paar Angaben im Profil. Bis dahin gilt der EU-Referenzwert von 2.000 kcal.</p>
          <div className="grid2" style={{ marginTop: 8 }}>
            <button className="btn" onClick={() => saveSettings({ onboarded: true })}>Später</button>
            <button className="btn primary" onClick={() => { saveSettings({ onboarded: true }); setTab('profile'); }}>Profil einrichten</button>
          </div>
        </Sheet>
      )}

      <ToastView />
    </div>
  );
}
