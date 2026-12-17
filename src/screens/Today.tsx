import { useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { Ring, Sheet, useAnimated } from '../components/ui';
import { useStore } from '../store';
import { addDays, dayLabel, todayKey } from '../lib/date';
import { entriesTotal, fmt0, fmtG, macroGoals, scale } from '../lib/nutrition';
import { MEALS, type Entry, type MealId } from '../lib/types';
import { FoodDetail } from './FoodDetail';

const MEAL_STYLE: Record<MealId, { icon: string; color: string }> = {
  breakfast: { icon: 'sunrise', color: '#ff9f0a' },
  lunch: { icon: 'sun', color: '#ff6a3d' },
  dinner: { icon: 'moon', color: '#7d6cf0' },
  snack: { icon: 'apple', color: '#e8457a' },
};

export function Today({ date, setDate, onAdd }: { date: string; setDate: (d: string) => void; onAdd: (meal: MealId) => void }) {
  const { entries, water, settings, addWater, deleteWater, updateEntry, deleteEntry } = useStore();
  const [edit, setEdit] = useState<Entry | null>(null);
  const [waterCustom, setWaterCustom] = useState(false);

  const day = useMemo(() => entries.filter((e) => e.date === date).sort((a, b) => a.createdAt - b.createdAt), [entries, date]);
  const total = entriesTotal(day);
  const goals = macroGoals(settings);
  const goal = settings.kcalGoal;
  const left = goal - total.kcal;
  const animKcal = useAnimated(Math.abs(Math.round(left)));
  const animEaten = useAnimated(Math.round(total.kcal));
  const byMeal = MEALS.map((m) => {
    const list = day.filter((e) => e.meal === m.id);
    return { ...m, list, kcal: list.reduce((a, e) => a + e.n.kcal, 0) };
  });
  const dayWater = water.filter((w) => w.date === date).sort((a, b) => a.createdAt - b.createdAt);
  const ml = dayWater.reduce((a, w) => a + w.ml, 0);
  const animMl = useAnimated(ml);
  const isToday = date === todayKey();

  return (
    <div className="screen">
      <div className="daybar">
        <button className="icon-btn" onClick={() => setDate(addDays(date, -1))} aria-label="Vorheriger Tag"><Icon name="left" /></button>
        <label className="day">
          <Icon name="calendar" size={18} /> {dayLabel(date)}
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Datum wählen" />
        </label>
        <button className="icon-btn" onClick={() => setDate(addDays(date, 1))} aria-label="Nächster Tag"><Icon name="right" /></button>
      </div>
      {!isToday && (
        <div className="center" style={{ marginTop: -6, marginBottom: 8 }}>
          <button className="link" onClick={() => setDate(todayKey())}>Zurück zu heute</button>
        </div>
      )}

      <section className="card" aria-label="Tagesübersicht">
        <div className="hero">
          <div className="stat-stack">
            <div className="stat">
              <div className="k"><i className="dot" style={{ background: 'var(--kcal)' }} /> Gegessen</div>
              <div className="v num">{fmt0(animEaten)} <small>kcal</small></div>
            </div>
            <div className="stat">
              <div className="k"><Icon name="flame" size={14} /> Tagesziel</div>
              <div className="v num">{fmt0(goal)} <small>kcal</small></div>
            </div>
            <div className="stat">
              <div className="k"><Icon name="drop" size={14} /> Wasser</div>
              <div className="v num">{fmtG(animMl / 1000)} <small>/ {fmtG(settings.waterGoal / 1000)} l</small></div>
            </div>
          </div>
          <div className="hero-ring">
            <Ring size={168} stroke={16} value={goal > 0 ? total.kcal / goal : 0} color="var(--kcal)" gradient={['#ffb340', '#ff5a36']} />
            <div className="inner">
              <div className="big num">{fmt0(animKcal)}</div>
              <div className="lbl">{left >= 0 ? 'kcal übrig' : 'kcal über Ziel'}</div>
            </div>
          </div>
        </div>
        <div className="macros">
          <MacroRing name="Protein" color="var(--p)" v={total.p} goal={goals.p} />
          <MacroRing name="Kohlenhydrate" color="var(--c)" v={total.c} goal={goals.c} />
          <MacroRing name="Fett" color="var(--f)" v={total.f} goal={goals.f} />
        </div>
        {total.kcal > 0 && (
          <>
            <div className="mealbar" aria-hidden="true">
              {byMeal.map((m) => <i key={m.id} style={{ width: `${(m.kcal / total.kcal) * 100}%`, background: MEAL_STYLE[m.id].color }} />)}
            </div>
            <div className="meal-legend">
              {byMeal.map((m) => (
                <div key={m.id}>
                  <i className="dot" style={{ background: MEAL_STYLE[m.id].color }} /> {m.name}
                  <b>{fmt0(m.kcal)} kcal</b>
                </div>
              ))}
            </div>
          </>
        )}
        {total.fib != null && total.fib > 0 && <p className="note" style={{ margin: '12px 0 0' }}>Ballaststoffe: {fmtG(total.fib)} g (soweit in den Daten enthalten)</p>}
      </section>

      <h2 className="section-title">Wasser <small>{fmt0(Math.min(100, (ml / settings.waterGoal) * 100))} %</small></h2>
      <section className="card" aria-label="Wasser">
        <div className="water">
          <div className="glass" aria-hidden="true"><i style={{ height: `${Math.min(100, (ml / settings.waterGoal) * 100)}%` }} /></div>
          <div>
            <div className="v num">{fmt0(animMl)} ml</div>
            <div className="muted small">Ziel {fmt0(settings.waterGoal)} ml · noch {fmt0(Math.max(0, settings.waterGoal - ml))} ml</div>
            <div className="progress" style={{ marginTop: 8 }}><i style={{ width: `${Math.min(100, (ml / settings.waterGoal) * 100)}%`, background: 'var(--water)' }} /></div>
          </div>
        </div>
        <div className="water-btns">
          {[250, 500, 750].map((v) => (
            <button key={v} onClick={() => addWater(date, v)} aria-label={`${v} ml hinzufügen`}>+{v}</button>
          ))}
          <button onClick={() => setWaterCustom(true)} aria-label="Wasser bearbeiten">…</button>
        </div>
      </section>

      {byMeal.map((m) => (
        <section key={m.id} className="card meal-card" style={{ marginTop: 12 }} aria-label={m.name}>
          <div className="meal-head">
            <div className="meal-ico" style={{ background: `color-mix(in srgb, ${MEAL_STYLE[m.id].color} 16%, transparent)`, color: MEAL_STYLE[m.id].color }}>
              <Icon name={MEAL_STYLE[m.id].icon} />
            </div>
            <div className="grow">
              <h3>{m.name}</h3>
              <div className="sum num">
                {m.list.length ? `${fmt0(m.kcal)} kcal · P ${fmtG(m.list.reduce((a, e) => a + e.n.p, 0))} · KH ${fmtG(m.list.reduce((a, e) => a + e.n.c, 0))} · F ${fmtG(m.list.reduce((a, e) => a + e.n.f, 0))}` : 'Noch nichts eingetragen'}
              </div>
            </div>
            <button className="meal-add" onClick={() => onAdd(m.id)} aria-label={`Zu ${m.name} hinzufügen`}><Icon name="plus" /></button>
          </div>
          {m.list.map((e) => (
            <button key={e.id} className="list-item" onClick={() => setEdit(e)}>
              <div className="grow">
                <div className="t">{e.food.name}</div>
                <div className="s">
                  {e.food.sub === 'Schnelleintrag' ? 'Schnelleintrag' : e.amountLabel}
                  {e.food.sub !== 'Schnelleintrag' && !/^[\d.,]+ (g|ml)$/.test(e.amountLabel) ? ` · ${fmtG(e.grams)} ${e.food.unit}` : ''}
                  {e.estimated ? ' · Schätzung' : ''}
                </div>
              </div>
              <div className="v"><b>{fmt0(e.n.kcal)}</b><span className="small muted">kcal</span></div>
            </button>
          ))}
        </section>
      ))}

      {edit && (
        <FoodDetail
          food={edit.food}
          meal={edit.meal}
          mode="edit"
          initialGrams={edit.grams}
          initialLabel={edit.amountLabel}
          onClose={() => setEdit(null)}
          onDelete={() => {
            deleteEntry(edit);
            setEdit(null);
          }}
          onDone={(r) => {
            updateEntry({ ...edit, grams: r.grams, amountLabel: r.amountLabel, meal: r.meal, n: scale(edit.food.per100, r.grams), estimated: r.grams === edit.grams ? edit.estimated : !!edit.food.estimated });
            setEdit(null);
          }}
        />
      )}

      {waterCustom && (
        <WaterSheet
          logs={dayWater}
          onAdd={(v) => addWater(date, v)}
          onDelete={deleteWater}
          onClose={() => setWaterCustom(false)}
        />
      )}
    </div>
  );
}

function MacroRing({ name, color, v, goal }: { name: string; color: string; v: number; goal: number }) {
  const anim = useAnimated(v);
  return (
    <div className="macro">
      <div className="ringwrap">
        <Ring size={62} stroke={7} value={goal > 0 ? v / goal : 0} color={color} />
        <span className="num">{fmt0(goal > 0 ? (v / goal) * 100 : 0)}%</span>
      </div>
      <div className="name">{name}</div>
      <div className="amt num">{fmt0(anim)} / {fmt0(goal)} g</div>
    </div>
  );
}

function WaterSheet({ logs, onAdd, onDelete, onClose }: { logs: import('../lib/types').WaterLog[]; onAdd: (ml: number) => void; onDelete: (w: import('../lib/types').WaterLog) => void; onClose: () => void }) {
  const [v, setV] = useState('');
  const n = Number(v.replace(',', '.'));
  const ok = Number.isFinite(n) && n > 0 && n <= 5000;
  return (
    <Sheet title="Wasser" onClose={onClose}>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (ok) { onAdd(Math.round(n)); setV(''); } }}>
        <div className="input-wrap grow">
          <input id="water-ml" className="input num" inputMode="numeric" placeholder="Menge" value={v} onChange={(e) => setV(e.target.value)} aria-label="Menge in ml" />
          <span className="suffix">ml</span>
        </div>
        <button className="btn blue" disabled={!ok} type="submit">Hinzufügen</button>
      </form>
      <div className="chips" style={{ marginTop: 10 }}>
        {[100, 200, 330, 1000].map((x) => <button key={x} className="chip" onClick={() => onAdd(x)}>+{x} ml</button>)}
      </div>
      <h3 className="section-title">Eingetragen</h3>
      <div className="list">
        {logs.length ? logs.map((w) => (
          <div key={w.id} className="list-item">
            <Icon name="drop" size={20} />
            <div className="grow num">{w.ml} ml <span className="muted small">· {new Date(w.createdAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span></div>
            <button className="icon-btn plain" onClick={() => onDelete(w)} aria-label={`${w.ml} ml löschen`}><Icon name="trash" size={20} /></button>
          </div>
        )) : <div className="empty">Noch kein Wasser eingetragen.</div>}
      </div>
    </Sheet>
  );
}
