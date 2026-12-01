# 53adam Beat Archive

React, TypeScript, Tailwind CSS und Vite. Das Archiv läuft lokal mit acht eigens erzeugten Demo-Beats. Die Demo-Cover und WAV-Dateien liegen in `public/media` und lassen sich mit `node scripts/generate-demos.mjs` neu erzeugen.

## Lokale Vorschau

Die Datei 53adam-Vorschau.html aus dem Haupt-Output lässt sich direkt im Browser öffnen und läuft offline.

Für die Entwicklung Node.js 22.12+ installieren und im Projektordner ausführen.

```sh
npm ci
npm run dev
npm run build
```

Der Adminbereich befindet sich unter `/admin`. Er setzt ein verbundenes Supabase-Projekt und den freigeschalteten Admin voraus. Sobald eine Supabase-Konfiguration vorliegt, liest das Archiv seine Inhalte aus Supabase.

## Neues Supabase-Projekt

1. Im neuen Supabase-Account ein Projekt anlegen. Das Projekt muss Storage-Dateien bis 50 MB zulassen, wenn das Limit der Oberfläche voll genutzt werden soll.
2. Beide Dateien unter `supabase/migrations/` in der angegebenen Reihenfolge installieren, etwa nach `supabase link --project-ref <project-ref>` via `supabase db push`.
3. Supabase Auth für E-Mail und Passwort aktivieren. Öffentliche Registrierungen im Dashboard deaktivieren und unter **Authentication → Users** das 53adam-Konto manuell anlegen. Bei Bedarf die E-Mail bestätigen. Die User-ID aus der Benutzerverwaltung kopieren.
4. Die User-ID im SQL Editor einmalig als alleinigen Admin eintragen.

```sql
insert into public.archive_admin (user_id)
values ('DEINE-AUTH-USER-ID'::uuid);
```

5. `.env.example` nach `.env.local` kopieren. Projekt-URL und Publishable Key eintragen. Im Frontend ausschließlich den Publishable Key verwenden. Den lokalen Server anschließend neu starten.

Uploads landen in privaten Storage-Buckets. Öffentliche Besucher können zeitlich begrenzte URLs ausschließlich für Dateien erstellen, deren exakter Storage-Pfad zu einem veröffentlichten Beat gehört. Bereits erzeugte URLs gelten bis zum Ablauf der Stunde oder bis die zugehörige Datei entfernt wird.

## GitHub und Vercel

Den Ordner als Vite-Projekt in ein GitHub-Repository übernehmen und dieses in Vercel importieren. Vercel verwendet den Build-Befehl `npm run build` und `dist` als Ausgabeordner. Die beiden `VITE_SUPABASE_*`-Variablen im Vercel-Projekt hinterlegen, danach deployen. `vercel.json` ermöglicht den direkten Aufruf von `/admin` und `/beats/:id`.

## Betriebsprüfung nach der Einrichtung

- Ohne Anmeldung einen veröffentlichten Beat in der Detailansicht öffnen, abspielen und die Originaldatei herunterladen.
- Mit einem freigeschalteten Admin zwei Dateien per Drag & Drop hinzufügen, ein Cover zuschneiden, einen Entwurf speichern und veröffentlichen. Audio und Cover ersetzen, die Reihenfolge ändern, Veröffentlichung zurückziehen und den Beat löschen.
- Mit einer unangemeldeten oder nicht freigeschalteten Sitzung prüfen, dass Entwürfe und deren Storage-Dateien privat bleiben. Mit dem Admin dessen Lese- und Schreibzugriff prüfen.
