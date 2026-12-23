# Blåfjell anlegg – fortsett her

Et 3D anleggsspill i nettleseren (Three.js, ingen byggesteg). Du graver, laster, kjører og bygger vei opp til en azurittåre.

## Kjøre spillet på en ny PC

1. Pakk ut zip-fila i en mappe.
2. Start en lokal webserver i mappa (spillet bruker ES-moduler, så `index.html` kan ikke åpnes direkte som fil):

   ```bash
   python3 -m http.server 8137 --bind 127.0.0.1
   ```

3. Åpne http://localhost:8137 i nettleseren.

Spillet ligger også som artifact på claude.ai: https://claude.ai/artifact/2RxcvFgFrS3pnbf3mPhf9n (privat, krever innlogging med din konto).

For å fortsette med Claude Code: åpne mappa som prosjekt, og be Claude lese denne fila først. Hele samtalen fra første økt ligger i den eksporterte chat-zip-en.

## Filene

| Fil | Innhold |
|---|---|
| `js/world.js` | Kartet: høyder, malm, faste steder |
| `js/terrain.js` | Jordsimulering på rutenett (fast/løs masse, malm, grus, pakking, ras) |
| `js/physics.js` | Stivt legeme og hjul/belter med fjæring og friksjon, 120 steg i sekundet |
| `js/machines.js` | Gravemaskin, dumper, bulldoser, vals |
| `js/bed.js` | Lasteplanet: egen haug som raser, renner ut ved tipping og søler over karmene |
| `js/debris.js` | Klumper som faller med ekte volum, og støv |
| `js/nature.js` | Trær (står, faller, blir liggende), gress, stein, krystaller |
| `js/landscape.js`, `js/textures.js` | Bakke, vann, himmel og teksturer |
| `js/main.js` | Spill-løkka, kamera, styring, HUD, lagring |
| `js/progress.js` | Oppdrag, priser, oppgraderinger |
| `test/terrain.test.mjs` | Enhetstester: `node --test test/*.test.mjs` |
| `test/drive.js` | Autopilot for prøvekjøring i nettleserkonsollen: `await import('/test/drive.js')` |

`window.blaafjell` i konsollen gir tilgang til verden, maskinene og terrenget.

## Status 23. desember 2026

Andre runde var en ren oppgradering av det som fantes – ingen nye funksjoner.

Prøvekjørt i nettleseren og fungerer:
- Graving, lasting på planet, kjøring, tipping og salg ved mottaket. Massen faller som klumper og blir liggende der den treffer.
- Grusfylling ved lageret og tipping på bakken (volumet stemmer før og etter).
- Veibygging med autonivå: etter 9 doserpass kom dumperen opp brattkanten og oppdraget ble fullført.
- Uten vei kommer ikke dumperen opp brattkanten (stopper på ca. 64 % stigning).
- Bulldoseren feller trær, og stokkene blir liggende og kan skyves. Steiner kan skyves.
- Kjøp av vals, pakking av løs masse.
- Lagring og innlasting (også lasten på planet). 60 bilder i sekundet på Mac-en.

Kjente svakheter:
- Bulldoseren kan gå rundt hvis den kjøres rett utfor den råeste skrenten (ca. 52°). `R` retter opp maskinen.
- Dumperen kan felle små trær i høy fart.
- Maskinmodellene er fortsatt enkle, kantete former. Trær og bakke er løftet, maskinene ikke.
- Berøringsstyring og gravemaskinens arm er ikke prøvd på nytt etter ombyggingen utover lasting fra malmlomma.
- Gamle lagringer fra første versjon blir forkastet (lagringsformatet er versjon 2).

## Avtalt videre

Brukeren ville først ha fysikk og helhet på plass. Nye ting (flere maskiner, innhold osv.) legges til etterpå.
