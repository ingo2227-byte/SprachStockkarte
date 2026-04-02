# VoiceHive – Schritt für Schritt Phase 2

Diese Version verbessert vor allem die Spracheingabe für natürlichere Sätze.

## Neu
- Sätze wie „Volk 1 hat Brut in allen Stadien, ist aggressiv und auf 4 Brutwaben“ werden besser erkannt.
- „aggresiv“ wird ebenfalls als „aggressiv“ verstanden.
- „auf 4 Brutwaben“ wird als Brutwaben-Anzahl erkannt.
- „Brut in allen Stadien“ wird automatisch als Notiz übernommen.
- Wenn „Brut in allen Stadien“ genannt wird, fragt die App passender nach der Königin.
- Bei aggressiven Völkern kann die App zusätzlich eine Notiz anregen.

## Installation
1. ZIP in einen neuen Ordner entpacken.
2. Die funktionierende `.env` aus deinem aktuellen Projekt in den neuen Ordner kopieren.
3. Im Projektordner ausführen:
   - `npm install`
   - `npm run dev`
4. Im Browser `Strg + F5` drücken.

## Testbeispiele
- `Volk 1 hat Brut in allen Stadien, ist aggressiv und auf 4 Brutwaben`
- `Volk 3 sitzt auf 5 Brutwaben, Königin gesehen, ruhig`
- `Volk 2 heute auf 2 Futterwaben und leicht nervös`

## Wichtig
Die Datenbank muss nicht geändert werden. Deine bestehende `.env` kann weiter genutzt werden.
