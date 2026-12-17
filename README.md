# Kalo – Kalorientracker (PWA)

Ein Ernährungstagebuch für iPhone und Android: Kalorien, Makros, Wasser, Rezepte und Statistiken. Die App läuft komplett offline auf deinem Gerät, ohne Konto, Werbung oder laufende Kosten.

## Funktionen

| Bereich | Was die App kann |
|---|---|
| **Dashboard** | Animierter Kalorien-Ring (übrig / über Ziel), Fortschrittsringe für Protein, Kohlenhydrate und Fett, Kalorien je Mahlzeit, Ballaststoffe, Tageswechsel per Pfeil oder Kalender |
| **Tagebuch** | Frühstück, Mittagessen, Abendessen und Snacks. Antippen zum Ändern der Menge, Verschieben in eine andere Mahlzeit oder Löschen (mit „Rückgängig“) |
| **Lebensmittel-Datenbank** | 8.422 Lebensmittel aus USDA SR28 (Laborwerte, offline), davon 349 Alltagslebensmittel und Backwaren mit deutschem Namen. Dazu Millionen Produkte aus aller Welt live über Open Food Facts; ohne deutschen Treffer startet die Online-Suche automatisch |
| **Hinzufügen** | Suche, Barcode-Scanner (Kamera, Foto oder EAN-Eingabe), Mengen in g/ml, Portionen und Stückzahlen, Favoriten, „Zuletzt“, eigene Lebensmittel, Schnelleintrag |
| **Assistent** | Freitext wie „200 g Hähnchenbrust, 150 g Reis und etwas Gemüse“ wird in einzelne Einträge zerlegt. Geschätzte Mengen sind markiert und mit Begründung versehen; du prüfst alles vor dem Speichern |
| **Wasser** | Schnellknöpfe +250/+500/+750 ml, eigene Mengen, Trinkziel, Fortschrittsglas |
| **Statistik** | Woche, Monat und 3 Monate. Kalorien, Protein, KH, Fett und Wasser pro Tag als interaktives Diagramm mit Ziellinie, Durchschnitte, Tage im Ziel, Makro- und Mahlzeiten-Verteilung, Verlauf aller Tage |
| **Rezepte** | Zutaten per Suche, Scanner oder Text, Portionen, optional Fertiggewicht, Werte pro Portion, mit einem Tipp in eine Mahlzeit eintragen |
| **Profil** | Bedarfsrechner (Mifflin-St Jeor) mit moderatem Defizit und Untergrenze, Makro-Verteilung, Trinkziel, Hell/Dunkel/Automatisch |
| **Daten** | Export als JSON-Sicherung und CSV-Tabelle, Import (zusammenführen oder ersetzen), alles löschen |

### Ehrliche Hinweise

- **Assistent ohne Cloud-KI.** Der Assistent ist ein Sprach-Parser, der auf dem Gerät läuft und mit der Lebensmitteldatenbank arbeitet. Er erfindet keine Nährwerte, und es fallen keine Kosten an. Ein großes Sprachmodell (z. B. für Fotos von Mahlzeiten) bräuchte einen kostenpflichtigen oder kontingentierten API-Schlüssel und einen Server, um den Schlüssel sicher zu halten. Darauf wurde bewusst verzichtet.
- **Kein Cloud-Sync.** Es gibt kein Konto. Die Daten liegen nur auf dem Gerät (IndexedDB). Zum Gerätewechsel exportierst du eine Sicherung und importierst sie auf dem neuen Gerät. Sync zwischen mehreren Geräten wäre z. B. mit Supabase (Gratis-Tarif) nachrüstbar, braucht dann aber Konto, Anmeldung und Datenschutzerklärung.
- **Deutsche Spezialitäten.** Die Grunddatenbank stammt aus den USA. Was dort fehlt (z. B. Laugenbrezel, Mohnbrötchen, Magerquark, Markenartikel), findet die App automatisch in der weltweiten Online-Suche von Open Food Facts oder per Barcode.
- **Schätzungen** sind immer markiert: geschätzte Portionsgrößen, unvollständige Produktdaten und aus kJ umgerechnete Werte.

### Gesundheit

Kalo ist ein Tagebuch, kein medizinisches Werkzeug. Der Rechner schlägt höchstens ein Defizit von etwa 400 kcal pro Tag vor und nie weniger als den Grundumsatz bzw. 1.200/1.500 kcal. Unter 18 Jahren berechnet Kalo bewusst kein Ziel und bietet kein „Abnehmen“ an. Manuelle Ziele unter 1.200 kcal lösen einen Warnhinweis aus; erlaubt sind 800–6.000 kcal.

---

## Online veröffentlichen (kostenlos, mit GitHub Pages)

Du brauchst ein kostenloses GitHub-Konto. Die Kamera für den Scanner funktioniert nur über **HTTPS**, und GitHub Pages liefert HTTPS automatisch.

1. **Repository anlegen** (bereits erledigt: `juniorsako35-cpu/kcal-tracken-app`): Auf github.com rechts oben **+ › New repository**, **Public**, dann **Create repository**.
   (GitHub Pages ist im Gratis-Tarif nur für öffentliche Repositories verfügbar. Der Code ist dann öffentlich, deine Tagebuchdaten aber nie: Sie liegen nur auf deinem Handy.)
2. **Code hochladen** (bereits erledigt):
   ```bash
   git remote add origin https://github.com/juniorsako35-cpu/kcal-tracken-app.git
   git push -u origin main
   ```
3. **Pages einschalten:** Im Repository **Settings › Pages**, bei **Source** „**GitHub Actions**“ wählen.
4. Unter **Actions** läuft jetzt „Deploy to GitHub Pages“ (Tests, Build, Veröffentlichung, ca. 1–2 Minuten).
5. Fertig. Die App liegt unter **`https://juniorsako35-cpu.github.io/kcal-tracken-app/`**

Jede weitere Änderung, die du nach `main` pushst, wird automatisch neu veröffentlicht. Installierte Apps aktualisieren sich beim nächsten Öffnen von selbst.

**Alternative ohne Git:** `npm run build` ausführen und den Ordner `dist` bei [Netlify Drop](https://app.netlify.com/drop) per Drag & Drop hochladen (kostenlos, HTTPS inklusive). In dem Fall vorher **ohne** `BASE_PATH` bauen.

## Auf dem iPhone installieren

1. Die Adresse (z. B. `https://juniorsako35-cpu.github.io/kcal-tracken-app/`) in **Safari** öffnen. Andere Browser können auf dem iPhone zwar ebenfalls installieren, Safari ist aber am zuverlässigsten.
2. Unten auf das **Teilen-Symbol** tippen (Quadrat mit Pfeil nach oben).
3. Nach unten scrollen und **„Zum Home-Bildschirm“** wählen.
4. Name „Kalo“ bestätigen und auf **Hinzufügen** tippen.
5. Kalo über das neue Icon auf dem Home-Bildschirm starten. Die App läuft im Vollbild ohne Safari-Leiste.
6. Beim ersten Scannen fragt das iPhone nach der Kamera. Tippe auf **Erlauben**.
   Falls du versehentlich abgelehnt hast: **Einstellungen › Apps › Safari › Kamera › Fragen/Erlauben**.

**Offline:** Nach dem ersten Start sind App und Grunddatenbank auf dem Gerät gespeichert. Suche, Tagebuch, Rezepte und Statistik funktionieren ohne Internet. Nur die Produktsuche und neue Barcodes brauchen eine Verbindung.

**Datensicherheit auf dem iPhone:** Safari löscht Daten *normaler Webseiten* nach längerer Nichtnutzung. Für Apps auf dem Home-Bildschirm gilt das nicht. Nutze Kalo deshalb immer über das Icon und exportiere ab und zu eine Sicherung (**Profil › Sicherung exportieren › „In Dateien sichern“**).

## Auf Android installieren

Die Adresse in **Chrome** öffnen und im Menü **⋮ › „App installieren“** bzw. **„Zum Startbildschirm hinzufügen“** wählen. Auf Android nutzt der Scanner die eingebaute Barcode-Erkennung von Chrome.

---

## Entwicklung

```bash
npm install
npm run dev        # Entwicklungsserver
npm test           # Unit-Tests (Berechnungen, Suche, Assistent, Open-Food-Facts-Zuordnung, Datum)
npm run build      # Produktions-Build nach dist/
npx vite preview --port 4173 &  npm run e2e   # End-to-End-Test im emulierten iPhone (Playwright)
npm run foods      # Lebensmitteldatenbank neu erzeugen (siehe scripts/sr28/README.md)
```

**Technik:** React 18, TypeScript, Vite, vite-plugin-pwa (Workbox Service Worker), IndexedDB, ZXing (Barcode-Fallback für iOS), eigene SVG-Diagramme. Alle Abhängigkeiten sind kostenlos (MIT/Apache-2.0). Es gibt keine API-Schlüssel und keinen Server.

**Projektstruktur**

```
src/
  lib/        types, nutrition (Rechnungen), foods (Suche), off (Open Food Facts),
              parser (Assistent), db (IndexedDB), date
  screens/    Today, AddFood, FoodSearch, FoodDetail, Scanner, Assistant,
              ManualFood, Stats, Recipes, Profile
  components/ Icon, ui (Ring, Sheet, Segmented, Toast, Confirm), BarChart
  store.tsx   App-Zustand + Speicherung
public/foods.json   Lebensmitteldatenbank (aus scripts/build-foods.mjs)
scripts/            build-foods, german-names, make-icons, e2e
```

## Datenquellen & Lizenzen

- **USDA National Nutrient Database for Standard Reference, Legacy Release 28.** U.S. Department of Agriculture, Agricultural Research Service, 2016. Gemeinfrei. Deutsche Namen wurden übersetzt, alle Werte sind unverändert.
- **Open Food Facts:** Daten unter der [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/). Die App zeigt die Quelle bei jedem Produkt an.
- **ZXing** (Barcode): Apache-2.0. **React**: MIT.
