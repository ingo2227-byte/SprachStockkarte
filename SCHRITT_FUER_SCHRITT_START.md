# VoiceHive – einfache Startanleitung

Diese ZIP ist absichtlich vereinfacht:

- nur **eine** relevante Umgebungsdatei: `.env`
- **kein** `.env.local`
- **kein** `prisma db push`
- stattdessen eine fertige SQL-Datei für Supabase

## 1) ZIP entpacken

Entpacke die ZIP nach:

`C:\voicehive`

## 2) `.env` anlegen

Im Ordner `C:\voicehive`:

1. die Datei `.env.example` öffnen
2. alles kopieren
3. neue Datei `.env` anlegen
4. den Inhalt einfügen
5. bei `DATABASE_URL` **deine alte, funktionierende URL** eintragen

Wichtig:
- dieselbe URL wie im alten Projekt verwenden
- nicht zusätzlich mit `.env.local` arbeiten

## 3) Supabase vorbereiten

In Supabase:

1. Projekt öffnen
2. links auf **SQL Editor**
3. **New query**
4. den Inhalt aus `supabase/setup_voicehive.sql` komplett hineinkopieren
5. **Run** klicken

Damit werden die neuen Tabellen für VoiceHive angelegt. Vorhandene Daten aus der alten Tabelle "Volk" werden dabei übernommen, die alte Tabelle wird nicht gelöscht.

## 4) Projekt installieren

PowerShell öffnen und eingeben:

```powershell
cd C:\voicehive
npm install
```

## 5) App starten

Danach:

```powershell
npm run dev
```

## 6) Im Browser öffnen

```text
http://localhost:3000
```

## 7) Datenbank testen

Falls du prüfen willst, ob die Verbindung steht:

```text
http://localhost:3000/api/health/db
```

Wenn alles klappt, siehst du eine Meldung mit `ok: true`.

---

# Ganz wichtig

Bitte **nicht** diese Befehle verwenden:

```powershell
npx prisma migrate dev
npx prisma db push
```

Diese vereinfachte ZIP ist extra so gebaut, dass du sie **ohne diese beiden Befehle** starten kannst.

---

# Wenn etwas nicht startet

Dann schicke mir einfach die komplette Fehlermeldung.


## Hinweis

Im letzten Paket fehlte die Datei im Ordner `supabase`. Das ist jetzt korrigiert.
