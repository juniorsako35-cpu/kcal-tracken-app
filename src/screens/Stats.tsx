import { useMemo, useState } from 'react';
import { Segmented } from '../components/ui';
import { BarChart } from '../components/BarChart';
import { Icon } from '../components/Icon';
import { useStore } from '../store';
import { dayLabel, longDate, rangeKeys, shortDate, todayKey, weekdayShort } from '../lib/date';
import { fmt0, fmtG, macroGoals } from '../lib/nutrition';
import { MEALS } from '../lib/types';

type Range = '7' | '30' | '90';
type Metric = 'kcal' | 'p' | 'c' | 'f' | 'water';

const METRICS: { v: Metric; label: string; unit: string; color: string }[] = [
  { v: 'kcal', label: 'Kalorien', unit: 'kcal', color: 'var(--kcal)' },
  { v: 'p', label: 'Protein', unit: 'g', color: 'var(--p)' },
  { v: 'c', label: 'Kohlenhydrate', unit: 'g', color: 'var(--c)' },
  { v: 'f', label: 'Fett', unit: 'g', color: 'var(--f)' },
  { v: 'water', label: 'Wasser', unit: 'ml', color: 'var(--water)' },
];

export function Stats({ openDay }: { openDay: (d: string) => void }) {
  const { entries, water, settings } = useStore();
  const [range, setRange] = useState<Range>('7');
  const [metric, setMetric] = useState<Metric>('kcal');
  const today = todayKey();
  const days = rangeKeys(today, Number(range));
  const goals = macroGoals(settings);

  const perDay = useMemo(() => {
    const m = new Map<string, { kcal: number; p: number; c: number; f: number; water: number; n: number; meals: Record<string, number> }>();
    for (const d of days) m.set(d, { kcal: 0, p: 0, c: 0, f: 0, water: 0, n: 0, meals: {} });
    for (const e of entries) {
      const x = m.get(e.date);
      if (!x) continue;
      x.kcal += e.n.kcal; x.p += e.n.p; x.c += e.n.c; x.f += e.n.f; x.n++;
      x.meals[e.meal] = (x.meals[e.meal] ?? 0) + e.n.kcal;
    }
    for (const w of water) {
      const x = m.get(w.date);
      if (x) x.water += w.ml;
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, water, range, today]);

  const logged = days.filter((d) => perDay.get(d)!.n > 0);
  const avg = (k: 'kcal' | 'p' | 'c' | 'f') => (logged.length ? logged.reduce((a, d) => a + perDay.get(d)![k], 0) / logged.length : 0);
  const waterDays = days.filter((d) => perDay.get(d)!.water > 0);
  const avgWater = waterDays.length ? waterDays.reduce((a, d) => a + perDay.get(d)!.water, 0) / waterDays.length : 0;
  const inGoal = logged.filter((d) => Math.abs(perDay.get(d)!.kcal - settings.kcalGoal) <= settings.kcalGoal * 0.1).length;
  const met = METRICS.find((x) => x.v === metric)!;
  const goalFor: Record<Metric, number> = { kcal: settings.kcalGoal, p: goals.p, c: goals.c, f: goals.f, water: settings.waterGoal };
  const avgFor: Record<Metric, number> = { kcal: avg('kcal'), p: avg('p'), c: avg('c'), f: avg('f'), water: avgWater };

  const bars = days.map((d) => ({
    key: d,
    label: range === '7' ? weekdayShort(d) : range === '30' ? shortDate(d) : shortDate(d),
    value: perDay.get(d)![metric],
    title: `${weekdayShort(d)}, ${shortDate(d)}`,
  }));

  const pc = avg('p') * 4, cc = avg('c') * 4, fc = avg('f') * 9;
  const macroK = pc + cc + fc || 1;
  const mealAvg = MEALS.map((m) => ({ ...m, v: logged.length ? logged.reduce((a, d) => a + (perDay.get(d)!.meals[m.id] ?? 0), 0) / logged.length : 0 }));
  const mealMax = Math.max(1, ...mealAvg.map((m) => m.v));

  // history: every logged day, newest first
  const history = useMemo(() => {
    const m = new Map<string, { kcal: number; n: number }>();
    for (const e of entries) {
      const x = m.get(e.date) ?? { kcal: 0, n: 0 };
      x.kcal += e.n.kcal;
      x.n++;
      m.set(e.date, x);
    }
    return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [entries]);
  const [histN, setHistN] = useState(14);

  return (
    <div className="screen">
      <div className="title-row"><h1 className="large-title">Statistik</h1></div>
      <Segmented label="Zeitraum" value={range} onChange={setRange} options={[{ v: '7', label: 'Woche' }, { v: '30', label: 'Monat' }, { v: '90', label: '3 Monate' }]} />

      <div className="kpis" style={{ marginTop: 14 }}>
        <div className="kpi"><div className="k">Ø Kalorien / Tag</div><div className="v">{fmt0(avg('kcal'))} <small>kcal</small></div></div>
        <div className="kpi"><div className="k">Tage im Ziel (±10 %)</div><div className="v">{inGoal} <small>von {logged.length}</small></div></div>
        <div className="kpi"><div className="k">Ø Protein / Tag</div><div className="v">{fmtG(avg('p'))} <small>g</small></div></div>
        <div className="kpi"><div className="k">Ø Wasser / Tag</div><div className="v">{fmtG(avgWater / 1000)} <small>l</small></div></div>
      </div>
      <p className="note" style={{ margin: '8px 4px 0' }}>Durchschnitte über {logged.length} Tage mit Einträgen (Tage ohne Einträge zählen nicht mit).</p>

      <section className="card" style={{ marginTop: 14 }} aria-label="Verlauf pro Tag">
        <div className="chips" role="group" aria-label="Wert">
          {METRICS.map((x) => (
            <button key={x.v} className="chip" aria-pressed={metric === x.v} onClick={() => setMetric(x.v)}>{x.label}</button>
          ))}
        </div>
        <div className="row" style={{ margin: '6px 2px 4px' }}>
          <div className="grow"><span className="muted small">Ø</span> <b className="num" style={{ font: '700 22px var(--display)' }}>{metric === 'kcal' || metric === 'water' ? fmt0(avgFor[metric]) : fmtG(avgFor[metric])}</b> <span className="muted small">{met.unit} · Ziel {fmt0(goalFor[metric])} {met.unit}</span></div>
        </div>
        <BarChart bars={bars} goal={goalFor[metric]} color={met.color} unit={met.unit} format={(v) => (metric === 'kcal' || metric === 'water' ? fmt0(v) : fmtG(v))} />
      </section>

      <h2 className="section-title">Makro-Verteilung <small>Ø der Kalorien</small></h2>
      <section className="card">
        <div className="mealbar" style={{ height: 14, marginTop: 0 }} aria-hidden="true">
          <i style={{ width: `${(pc / macroK) * 100}%`, background: 'var(--p)' }} />
          <i style={{ width: `${(cc / macroK) * 100}%`, background: 'var(--c)' }} />
          <i style={{ width: `${(fc / macroK) * 100}%`, background: 'var(--f)' }} />
        </div>
        {[['Protein', pc, 'var(--p)', settings.macroPct.p, avg('p')], ['Kohlenhydrate', cc, 'var(--c)', settings.macroPct.c, avg('c')], ['Fett', fc, 'var(--f)', settings.macroPct.f, avg('f')]].map(([n, k, col, target, g]) => (
          <div className="hbar" key={n as string}>
            <span className="row" style={{ gap: 6 }}><i className="dot" style={{ background: col as string }} />{n as string}</span>
            <span className="muted small num">{fmtG(g as number)} g · Ziel {target as number} %</span>
            <span className="val">{logged.length ? fmt0(((k as number) / macroK) * 100) : 0} %</span>
          </div>
        ))}
      </section>

      <h2 className="section-title">Mahlzeiten <small>Ø kcal pro Tag</small></h2>
      <section className="card">
        {mealAvg.map((m) => (
          <div className="hbar" key={m.id}>
            <span>{m.name}</span>
            <div className="progress"><i style={{ width: `${(m.v / mealMax) * 100}%`, background: 'var(--kcal)' }} /></div>
            <span className="val">{fmt0(m.v)}</span>
          </div>
        ))}
      </section>

      <h2 className="section-title">Verlauf <small>{history.length} Tage</small></h2>
      <div className="list">
        {history.length === 0 && <div className="empty"><Icon name="list" /><div>Noch keine Einträge.</div></div>}
        {history.slice(0, histN).map(([d, x]) => (
          <button key={d} className="list-item" onClick={() => openDay(d)}>
            <div className="grow">
              <div className="t">{dayLabel(d)}</div>
              <div className="s">{longDate(d)} · {x.n} {x.n === 1 ? 'Eintrag' : 'Einträge'}</div>
            </div>
            <div className="v">
              <b>{fmt0(x.kcal)} kcal</b>
              <span className="small" style={{ color: x.kcal > settings.kcalGoal * 1.1 ? 'var(--bad)' : 'var(--muted)' }}>{fmt0((x.kcal / settings.kcalGoal) * 100)} % vom Ziel</span>
            </div>
            <Icon name="right" size={18} />
          </button>
        ))}
      </div>
      {history.length > histN && (
        <button className="btn block" style={{ marginTop: 10 }} onClick={() => setHistN((n) => n + 30)}>Mehr anzeigen</button>
      )}
    </div>
  );
}
