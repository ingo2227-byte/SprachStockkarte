# VoiceHive – Schritt für Schritt, sichere Ausbaustufe 1

Diese Version baut auf deiner laufenden Mehrbenutzer-Version auf.

Neu in dieser Stufe:
- bessere Erkennung von Datum, Standort, Honig/Futter und Verhalten
- zusätzliche Pflichtfelder pro Imker
- ausdrückliche Freigabe nach Spracheingabe
- laut vorgelesene Rückfragen bei fehlenden Angaben
- Datum der letzten Durchsicht im Dashboard einstellbar

## So aktualisierst du sicher

1. Die ZIP in einen neuen Ordner entpacken.
2. Deine funktionierende Datei `.env` aus dem laufenden Projekt in den neuen Ordner kopieren.
3. Im neuen Ordner im Terminal ausführen:
   ```bash
   npm install
   ```
4. Dann starten:
   ```bash
   npm run dev
   ```
5. Browser öffnen und mit `Strg + F5` neu laden.

## So testest du die neue Spracheingabe

1. Einen Imker auswählen.
2. Auf `🎤 Sofort sprechen` klicken.
3. Zum Beispiel sprechen:
   - `Volk 3 Standort Obstwiese heute 5 Brutwaben 2 Futterwaben Königin gesehen ruhig`
4. Prüfen, was unter `Verstandene Daten` angezeigt wird.
5. Auf `Jetzt freigeben` klicken.
6. Erst danach speichern.

## So testest du Rückfragen

1. In den Einstellungen für einen Imker `Standort muss angegeben werden` und `Durchsichtsdatum muss angegeben werden` aktivieren.
2. Danach nur sprechen:
   - `Volk 5 Königin gesehen`
3. Jetzt müssen offene Rückfragen erscheinen.
4. Einige Rückfragen können mit `Schnell ergänzen` direkt gesetzt werden.

## Wichtig

Diese Stufe ändert keine Passwörter und keine Supabase-Zugangsdaten.
Die bestehende Datenbank kann weiterverwendet werden.


## Neu in Phase 2
- Natürlichere Sätze werden besser verstanden, z. B. „Volk 1 hat Brut in allen Stadien, ist aggressiv und auf 4 Brutwaben“.
- „aggresiv“ wird ebenfalls als „aggressiv“ erkannt.
- „auf 4 Brutwaben“ und ähnliche Formulierungen werden als Brutwaben-Anzahl erkannt.
- „Brut in allen Stadien“ wird automatisch als Notiz übernommen.
- Rückfragen zur Königin sind jetzt passender, wenn Brut in allen Stadien genannt wurde.
