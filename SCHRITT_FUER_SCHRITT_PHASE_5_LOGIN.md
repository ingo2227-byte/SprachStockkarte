# VoiceHive – Phase 5 sicherer Login

## Ziel
Jeder Imker meldet sich mit eigener E-Mail und eigenem Passwort an. Danach sieht jeder nur seine eigenen Völker.

## 1. ZIP entpacken
Am besten in einen neuen Ordner, zum Beispiel `C:\voicehive_login`.

## 2. Die bisher funktionierende `.env` übernehmen
Kopiere deine funktionierende `.env` in den neuen Ordner.

## 3. Zwei neue Werte ergänzen
In Supabase auf **Connect** gehen und kopieren:
- **Project URL**
- **Publishable key** (oder notfalls den alten `anon` key)

Dann in `.env` ergänzen:

```env
NEXT_PUBLIC_SUPABASE_URL="https://DEIN-PROJEKT.supabase.co"
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="sb_publishable_xxx"
```

## 4. Redirect URL in Supabase eintragen
In Supabase:
- **Authentication**
- **URL Configuration**
- bei **Redirect URLs** hinzufügen:

```txt
http://localhost:3000/auth/callback
```

Wenn du die App später im Heimnetz auf einem anderen Gerät öffnest, kannst du zusätzlich auch noch so eine URL eintragen:

```txt
http://192.168.x.x:3000/auth/callback
```

## 5. Installation
Im Projektordner:

```bash
npm install
npm run dev
```

## 6. Ersten Imker anlegen
Auf der Startseite:
- **Registrieren**
- Name, E-Mail und Passwort eingeben
- absenden

## 7. Wenn Supabase eine Bestätigungs-E-Mail verlangt
Dann die Mail öffnen und auf den Link klicken.
Der Link soll zurück zu `http://localhost:3000/auth/callback` führen.
Danach bist du wieder in der App.

## 8. Magic Link
Auf Wunsch kannst du dich auch ohne Passwort anmelden:
- auf **Magic Link** gehen
- E-Mail eingeben
- Link aus der Mail öffnen

## 9. Was sich geändert hat
- kein manuelles Imker-Auswählen mehr, wenn Supabase Login aktiv ist
- jede Anmeldung wird automatisch mit dem lokalen VoiceHive-Benutzer verknüpft
- bestehende Völker bleiben erhalten, solange sie schon dem passenden Benutzer gehören

## 10. Abmelden
Oben in der App auf **Abmelden** klicken.
