import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { Confirm, Segmented, Sheet } from '../components/ui';
import { useStore, type ExportFile } from '../store';
import { ACTIVITY, MIN_KCAL, bmr, fmt0, macroGoals, parseNum, suggestGoal } from '../lib/nutrition';
import type { Food, GoalKind, Profile as P, Sex } from '../lib/types';
import { ManualFood } from './ManualFood';
import { todayKey } from '../lib/date';

const PRESETS = [
  { name: 'Ausgewogen', p: 20, c: 50, f: 30 },
  { name: 'Proteinreich', p: 30, c: 40, f: 30 },
  { name: 'Weniger Kohlenhydrate', p: 30, c: 30, f: 40 },
];

async function shareOrDownload(name: string, mime: string, text: string) {
  const blob = new Blob([text], { type: mime });
  const file = new File([blob], name, { type: mime });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (nav.canShare?.({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
    try {
      await nav.share({ files: [file], title: name });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function Profile() {
  const st = useStore();
  const { settings, saveSettings, showToast } = st;
  const p = settings.profile;
  const [form, setForm] = useState({
    age: p.age?.toString() ?? '', height: p.height?.toString() ?? '', weight: p.weight?.toString().replace('.', ',') ?? '',
  });
  const [kcal, setKcal] = useState(String(settings.kcalGoal));
  const [pct, setPct] = useState(settings.macroPct);
  const [waterGoal, setWaterGoal] = useState(String(settings.waterGoal));
  const [manage, setManage] = useState(false);
  const [wipe, setWipe] = useState(false);
  const [importFile, setImportFile] = useState<ExportFile | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);

  useEffect(() => setKcal(String(settings.kcalGoal)), [settings.kcalGoal]);
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);

  const setProfile = (patch: Partial<P>) => saveSettings({ profile: { ...p, ...patch } });
  const numOrNull = (s: string, min: number, max: number) => {
    const n = parseNum(s);
    return Number.isFinite(n) && n >= min && n <= max ? n : null;
  };
  const commitBody = () =>
    setProfile({ age: numOrNull(form.age, 10, 110), height: numOrNull(form.height, 100, 250), weight: numOrNull(form.weight, 30, 300) });

  const minor = p.age != null && p.age < 18;
  const sug = suggestGoal(p);
  const b = bmr(p);
  const kcalN = parseNum(kcal);
  const pctSum = pct.p + pct.c + pct.f;
  const mg = macroGoals({ kcalGoal: Number.isFinite(kcalN) ? kcalN : settings.kcalGoal, macroPct: pct });
  const lowWarn = Number.isFinite(kcalN) && kcalN > 0 && kcalN < (p.sex ? MIN_KCAL[p.sex] : 1200);

  const exportJson = () => {
    const data = st.exportData();
    shareOrDownload(`kalo-sicherung-${todayKey()}.json`, 'application/json', JSON.stringify(data, null, 1));
  };
  const exportCsv = () => {
    const head = ['Datum', 'Mahlzeit', 'Lebensmittel', 'Menge', 'Gramm', 'kcal', 'Protein g', 'Kohlenhydrate g', 'Fett g', 'Ballaststoffe g', 'Quelle', 'Schätzung'];
    const mealName: Record<string, string> = { breakfast: 'Frühstück', lunch: 'Mittagessen', dinner: 'Abendessen', snack: 'Snacks' };
    const rows = [...st.entries]
      .sort((a, b2) => (a.date === b2.date ? a.createdAt - b2.createdAt : a.date < b2.date ? -1 : 1))
      .map((e) =>
        [e.date, mealName[e.meal], e.food.name, e.amountLabel, e.grams.toFixed(1), e.n.kcal.toFixed(0), e.n.p.toFixed(1), e.n.c.toFixed(1), e.n.f.toFixed(1), e.n.fib == null ? '' : e.n.fib.toFixed(1), e.food.source, e.estimated ? 'ja' : 'nein']
          .map((v) => csvCell(String(v).replace(/^(\d+)\.(\d)$/, '$1,$2')))
          .join(';'),
      );
    const waterRows = [...st.water].sort((a, b2) => a.createdAt - b2.createdAt).map((w) => [w.date, 'Wasser', 'Wasser', `${w.ml} ml`, w.ml, 0, 0, 0, 0, '', '', 'nein'].join(';'));
    shareOrDownload(`kalo-tagebuch-${todayKey()}.csv`, 'text/csv', '\ufeff' + [head.join(';'), ...rows, ...waterRows].join('\n'));
  };
  const pickImport = (file: File) => {
    file
      .text()
      .then((t) => {
        const j = JSON.parse(t) as ExportFile;
        if (j?.app !== 'kalo') throw new Error();
        setImportFile(j);
      })
      .catch(() => showToast('Die Datei ist keine gültige Kalo-Sicherung.'));
  };

  return (
    <div className="screen">
      <div className="title-row"><h1 className="large-title">Profil</h1></div>

      <h2 className="section-title" style={{ marginTop: 6 }}>Bedarf berechnen</h2>
      <section className="card">
        <div className="field">
          <span className="muted small" style={{ display: 'block', margin: '0 4px 6px' }}>Geschlecht (für die Formel)</span>
          <Segmented<Sex | 'none'>
            label="Geschlecht"
            value={p.sex ?? 'none'}
            onChange={(v) => setProfile({ sex: v === 'none' ? null : v })}
            options={[{ v: 'female', label: 'Weiblich' }, { v: 'male', label: 'Männlich' }, { v: 'none', label: 'Keine Angabe' }]}
          />
        </div>
        <div className="grid3">
          <label className="field"><span>Alter</span><div className="input-wrap"><input id="p-age" className="input num" inputMode="numeric" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} onBlur={commitBody} /><span className="suffix">J.</span></div></label>
          <label className="field"><span>Größe</span><div className="input-wrap"><input id="p-height" className="input num" inputMode="numeric" value={form.height} onChange={(e) => setForm({ ...form, height: e.target.value })} onBlur={commitBody} /><span className="suffix">cm</span></div></label>
          <label className="field"><span>Gewicht</span><div className="input-wrap"><input id="p-weight" className="input num" inputMode="decimal" value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} onBlur={commitBody} /><span className="suffix">kg</span></div></label>
        </div>
        <label className="field">
          <span>Aktivität</span>
          <select id="p-activity" className="select" value={p.activity} onChange={(e) => setProfile({ activity: Number(e.target.value) })}>
            {ACTIVITY.map((a) => <option key={a.v} value={a.v}>{a.label} – {a.hint}</option>)}
          </select>
        </label>
        <div className="field">
          <span className="muted small" style={{ display: 'block', margin: '0 4px 6px' }}>Ziel</span>
          <Segmented<GoalKind>
            label="Ziel"
            value={minor ? 'maintain' : p.goal}
            onChange={(v) => !minor && setProfile({ goal: v })}
            options={[{ v: 'lose', label: 'Abnehmen' }, { v: 'maintain', label: 'Halten' }, { v: 'gain', label: 'Zunehmen' }]}
          />
        </div>

        {minor ? (
          <div className="callout info">
            Für Personen unter 18 Jahren berechnet Kalo bewusst kein Kalorienziel und schlägt keine Abnehmziele vor. Kinder und Jugendliche brauchen Energie zum Wachsen. Wenn du dein Gewicht verändern möchtest, sprich bitte mit deiner Ärztin oder deinem Arzt.
          </div>
        ) : sug ? (
          <div className="callout info">
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <div className="grow">
                <div className="small muted">Vorschlag</div>
                <div className="num" style={{ font: '700 28px var(--display)' }}>{fmt0(sug.target)} kcal</div>
              </div>
              <button className="btn primary sm" onClick={() => { saveSettings({ kcalGoal: sug.target }); showToast('Tagesziel übernommen'); }}>Übernehmen</button>
            </div>
            <div className="small" style={{ marginTop: 6 }}>
              Grundumsatz ≈ {fmt0(sug.bmr)} kcal · Gesamtumsatz ≈ {fmt0(sug.tdee)} kcal. {sug.note}
            </div>
            <div className="note" style={{ marginTop: 6 }}>Schätzung nach der Mifflin-St-Jeor-Formel. Der echte Bedarf kann um 10–20 % abweichen.</div>
          </div>
        ) : (
          <p className="note">Gib Geschlecht, Alter, Größe und Gewicht an, dann bekommst du einen Vorschlag. Ohne diese Angaben gilt der EU-Referenzwert von 2.000 kcal.</p>
        )}
        {b == null && p.sex == null && !minor && p.age && <p className="note">Die Formel unterscheidet nach Geschlecht. Ohne Angabe gibt es keinen Vorschlag.</p>}
      </section>

      <h2 className="section-title">Tagesziele</h2>
      <section className="card">
        <label className="field">
          <span>Kalorienziel</span>
          <div className="input-wrap">
            <input
              id="goal-kcal" className="input num" inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)}
              onBlur={() => {
                const n = Math.round(parseNum(kcal));
                if (Number.isFinite(n) && n >= 800 && n <= 6000) saveSettings({ kcalGoal: n });
                else setKcal(String(settings.kcalGoal));
              }}
            />
            <span className="suffix">kcal</span>
          </div>
        </label>
        {lowWarn && (
          <p className="note warn">Ein Ziel unter {p.sex ? MIN_KCAL[p.sex] : 1200} kcal ist sehr niedrig. Es sollte nur mit ärztlicher Begleitung verfolgt werden.</p>
        )}
        <p className="note" style={{ marginTop: -4 }}>Erlaubt sind 800–6.000 kcal.</p>

        <div className="chips" style={{ marginTop: 8 }}>
          {PRESETS.map((x) => (
            <button key={x.name} className="chip" aria-pressed={pct.p === x.p && pct.c === x.c && pct.f === x.f} onClick={() => { setPct(x); saveSettings({ macroPct: { p: x.p, c: x.c, f: x.f } }); }}>{x.name}</button>
          ))}
        </div>
        <div className="grid3" style={{ marginTop: 6 }}>
          {(['p', 'c', 'f'] as const).map((k) => (
            <label className="field" key={k}>
              <span>{k === 'p' ? 'Protein' : k === 'c' ? 'Kohlenh.' : 'Fett'} · {fmt0(mg[k])} g</span>
              <div className="input-wrap">
                <input
                  id={`pct-${k}`} className="input num" inputMode="numeric" value={pct[k]}
                  onChange={(e) => {
                    const n = Math.max(0, Math.min(100, Math.round(Number(e.target.value.replace(/\D/g, '')) || 0)));
                    const next = { ...pct, [k]: n };
                    setPct(next);
                    if (next.p + next.c + next.f === 100) saveSettings({ macroPct: next });
                  }}
                />
                <span className="suffix">%</span>
              </div>
            </label>
          ))}
        </div>
        <p className={`note${pctSum !== 100 ? ' warn' : ''}`} style={{ marginTop: -4 }}>
          {pctSum === 100 ? 'Summe 100 % – gespeichert.' : `Summe ${pctSum} % – die Anteile müssen zusammen 100 % ergeben.`}
        </p>

        <label className="field" style={{ marginTop: 10 }}>
          <span>Trinkziel</span>
          <div className="input-wrap">
            <input
              id="goal-water" className="input num" inputMode="numeric" value={waterGoal} onChange={(e) => setWaterGoal(e.target.value)}
              onBlur={() => {
                const n = Math.round(parseNum(waterGoal));
                if (Number.isFinite(n) && n >= 500 && n <= 6000) saveSettings({ waterGoal: n });
                else setWaterGoal(String(settings.waterGoal));
              }}
            />
            <span className="suffix">ml</span>
          </div>
        </label>
        <div className="chips">
          {[1500, 2000, 2500, 3000].map((v) => (
            <button key={v} className="chip" aria-pressed={settings.waterGoal === v} onClick={() => { setWaterGoal(String(v)); saveSettings({ waterGoal: v }); }}>{(v / 1000).toString().replace('.', ',')} l</button>
          ))}
        </div>
      </section>

      <h2 className="section-title">Darstellung</h2>
      <section className="card">
        <Segmented label="Design" value={settings.theme} onChange={(v) => saveSettings({ theme: v })} options={[{ v: 'system', label: 'Automatisch' }, { v: 'light', label: 'Hell' }, { v: 'dark', label: 'Dunkel' }]} />
      </section>

      <h2 className="section-title">Meine Lebensmittel</h2>
      <div className="list">
        <button className="list-item" onClick={() => setManage(true)}>
          <Icon name="pencil" size={20} />
          <span className="grow">Eigene Lebensmittel verwalten</span>
          <span className="muted">{st.custom.length}</span>
          <Icon name="right" size={18} />
        </button>
      </div>

      <h2 className="section-title">Daten</h2>
      <div className="list">
        <button className="list-item" onClick={exportJson}><Icon name="download" size={20} /><span className="grow">Sicherung exportieren (JSON)</span></button>
        <button className="list-item" onClick={exportCsv}><Icon name="list" size={20} /><span className="grow">Tagebuch als Tabelle (CSV)</span></button>
        <label className="list-item" style={{ cursor: 'pointer' }}>
          <Icon name="upload" size={20} /><span className="grow">Sicherung importieren</span>
          <input type="file" accept="application/json,.json" className="sr" onChange={(e) => { if (e.target.files?.[0]) pickImport(e.target.files[0]); e.target.value = ''; }} />
        </label>
        <button className="list-item" style={{ color: 'var(--bad)' }} onClick={() => setWipe(true)}><Icon name="trash" size={20} /><span className="grow">Alle Daten löschen</span></button>
      </div>
      <p className="note" style={{ margin: '8px 4px' }}>
        Alle Daten liegen nur auf diesem Gerät, es gibt kein Konto und keinen Server.
        {persisted === true ? ' Der Browser hat dauerhaften Speicher zugesagt.' : ' Tipp: Installiere die App auf dem Home-Bildschirm und exportiere regelmäßig eine Sicherung.'}
      </p>

      <h2 className="section-title">Über &amp; Datenschutz</h2>
      <section className="card small" style={{ lineHeight: 1.5 }}>
        <p style={{ marginTop: 0 }}><b>Kalo ist ein Ernährungstagebuch, kein medizinisches Werkzeug.</b> Berechnete Ziele sind Schätzungen und keine ärztliche Empfehlung. Bei Erkrankungen, Schwangerschaft, Essstörungen oder unter 18 Jahren sprich bitte mit medizinischem Fachpersonal.</p>
        <p><b>Datenschutz:</b> Keine Anmeldung, kein Tracking, keine Werbung. Tagebuch, Rezepte und Profil bleiben im Speicher deines Geräts. Nur Suchbegriffe und Barcodes für die Online-Produktsuche werden an Open Food Facts gesendet.</p>
        <p><b>Datenquellen:</b> Grunddatenbank: USDA National Nutrient Database for Standard Reference, Legacy Release 28 (U.S. Department of Agriculture, gemeinfrei), deutsche Namen übersetzt. Produkte: <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer" style={{ color: 'var(--kcal)' }}>Open Food Facts</a>, Daten unter Open Database License (ODbL). Barcode-Erkennung: ZXing (Apache-2.0).</p>
        <p style={{ marginBottom: 0 }}><b>Schätzungen</b> erkennst du am Hinweis „Schätzung“. Er erscheint bei geschätzten Portionsgrößen, bei unvollständigen Produktdaten und bei aus kJ umgerechneten Werten.</p>
      </section>

      {manage && <ManageCustom onClose={() => setManage(false)} />}
      {wipe && (
        <Confirm
          title="Alle Daten löschen?"
          text="Tagebuch, Wasser, Rezepte, eigene Lebensmittel, Favoriten und Einstellungen werden endgültig von diesem Gerät gelöscht. Exportiere vorher eine Sicherung, wenn du sie behalten möchtest."
          confirmLabel="Endgültig löschen"
          danger
          requireWord="LÖSCHEN"
          onConfirm={async () => {
            await st.wipe();
            showToast('Alle Daten gelöscht');
          }}
          onClose={() => setWipe(false)}
        />
      )}
      {importFile && (
        <Sheet title="Sicherung importieren" onClose={() => setImportFile(null)}>
          <p className="note" style={{ fontSize: 15 }}>
            Sicherung vom {new Date(importFile.exportedAt).toLocaleString('de-DE')}: {importFile.entries?.length ?? 0} Einträge, {importFile.recipes?.length ?? 0} Rezepte, {importFile.custom?.length ?? 0} eigene Lebensmittel.
          </p>
          <div className="grid2">
            <button className="btn" onClick={async () => { try { const n = await st.importData(importFile, false); showToast(`${n} Einträge zusammengeführt`); } catch (e) { showToast((e as Error).message); } setImportFile(null); }}>Zusammenführen</button>
            <button className="btn danger" onClick={async () => { try { const n = await st.importData(importFile, true); showToast(`Ersetzt – ${n} Einträge geladen`); } catch (e) { showToast((e as Error).message); } setImportFile(null); }}>Alles ersetzen</button>
          </div>
          <p className="note">„Zusammenführen“ behält deine aktuellen Daten und ergänzt die Sicherung. „Alles ersetzen“ löscht vorher alles auf diesem Gerät.</p>
        </Sheet>
      )}
    </div>
  );
}

function ManageCustom({ onClose }: { onClose: () => void }) {
  const { custom, deleteCustom } = useStore();
  const [edit, setEdit] = useState<Food | null>(null);
  const [create, setCreate] = useState(false);
  const list = [...custom].filter((f) => f.sub !== 'Schnelleintrag').sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return (
    <>
      <Sheet title="Eigene Lebensmittel" onClose={onClose} full headRight={<button className="icon-btn" onClick={() => setCreate(true)} aria-label="Neues Lebensmittel"><Icon name="plus" /></button>}>
        <div className="list">
          {list.length === 0 && <div className="empty">Noch keine eigenen Lebensmittel.</div>}
          {list.map((f) => (
            <div className="list-item" key={f.key}>
              <button className="grow" style={{ textAlign: 'left' }} onClick={() => setEdit(f)}>
                <div className="t">{f.name}</div>
                <div className="s">{f.sub} · {fmt0(f.per100.kcal)} kcal / 100 {f.unit}{f.barcode ? ` · EAN ${f.barcode}` : ''}</div>
              </button>
              <button className="icon-btn plain" onClick={() => deleteCustom(f)} aria-label={`${f.name} löschen`}><Icon name="trash" size={20} /></button>
            </div>
          ))}
        </div>
        <p className="note">Bereits eingetragene Mahlzeiten behalten ihre Werte, auch wenn du ein Lebensmittel änderst oder löschst.</p>
      </Sheet>
      {(edit || create) && (
        <Sheet title={edit ? 'Lebensmittel bearbeiten' : 'Neues Lebensmittel'} onClose={() => { setEdit(null); setCreate(false); }} full>
          <ManualFood initial={edit ?? undefined} quickAllowed={false} canAddNow={false} onSaved={() => { setEdit(null); setCreate(false); }} />
        </Sheet>
      )}
    </>
  );
}
