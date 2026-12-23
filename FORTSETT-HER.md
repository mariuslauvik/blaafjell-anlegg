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
| `js/looks.js` | Kontaktskygger (N8AO), himmellys og fotoskannede bakketeksturer fra Poly Haven. Lastes fra nettet, og spillet faller tilbake til det gamle utseendet uten |
| `js/marks.js` | Spor etter hjul og belter som legges på bakken og blekner |
| `js/sound.js` | All lyd i WebAudio: motor, hydraulikk, belter, dekk, ryggealarm og dunk |
| `js/main.js` | Spill-løkka, kamera, styring, HUD, lagring. `feel` samler støt, kamerarystelser og lydstyring |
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
- Maskinene har fått avrundede former, slitt lakk, søle, varselstriper og navn (tredje runde), men er fortsatt bygget av enkle former i kode.
- Grafikken i `js/looks.js` hentes fra jsdelivr, unpkg og Poly Haven når spillet starter. Den er ikke prøvd i artifact-versjonen på claude.ai.
- På gravemaskin og bulldoser er A og D snudd ved rygging, så de styrer som en bil.
- Felte trær forsvinner etter fem sekunder, så de ikke sperrer veien. Stokker som lå igjen i en lagring, ryddes bort ved innlasting.
- `V` bytter fartsmodus per maskin (treg, middels, rask). Toppfarten senkes, trekkraften er den samme.
- Bulldoseren har fått mer grep på beltene (muF 1,9 mot 1,2 før).
- Kjørefølelsen (fjerde runde) er prøvd i nettleseren uten feil, men lyden er ikke vurdert med ørene. Lydnivåer og rystelser kan trenge justering.
- Berøringsstyring og gravemaskinens arm er ikke prøvd på nytt etter ombyggingen utover lasting fra malmlomma.
- Gamle lagringer fra første versjon blir forkastet (lagringsformatet er versjon 2).

## Femte runde: progresjon og ramme

- **Firmanivå:** 1 poeng per 100 kr tjent, seks nivåer med bonus. Oppgraderinger i verkstedet er låst bak nivåene (`rank` i `UPGRADES`).
- **Kontrakter (O):** tre tilbud om gangen med frist. Rask levering og flere på rad gir ekstra betalt. Logikken ligger i `js/progress.js`.
- **Diesel (T):** maskinene bruker diesel når de kjøres. Halv pris ved mottaket, ellers kommer tankbilen. Tom tank gir krypefart.
- **Nye oppgraderinger:** større dieseltank og raskere hydraulikk.
- **Pause (Esc):** lydstyrke, grafikknivå og kamerarystelser, lagret i localStorage.
- **Førerhus (X)** og **håndkontroll** (Gamepad API). Håndkontrollen er ikke prøvd med en ekte kontroll.
- **Sidegrep:** belter og dekk holder nå mot sideskliing også under full kraft.

## Sjette runde

- **Dumperen** er en leddumper: ledd midt på, drift på alle hjul, og trekkraft som øker med lasten (eksponent 0,45 i `Truck.control`).
- **Partikler** (`Dust` i `js/debris.js`): støv, røyk, ild og gnister med egen farge og levetid. `js/fx.js` bruker dem til graving og dynamitt.
- **Dynamitt (K):** 1 500 kr, fem sekunders lunte, krater på 4,6 m i radius og 1,9 m dypt. Knuser fjell, feller trær og kaster maskiner.
- **Dag og natt:** tolv minutter per døgn, måne og arbeidslys om natta. Klokka står under firmanivået.
- **HUD:** last i kilo (i skuffa, på planet, foran skjæret) og totalvekt.

- **Leddumperen** er tegnet om etter en Volvo A60H: skrå svart panser, hytte med oransje rekkverk og traulformet kasse med skjerm over hytta.
- **Hjullaster** (`Loader` i `js/machines.js`): kjøpes i verkstedet for 25 000 kr fra nivået entreprenør. Skuffa fyller seg når den kjøres lavt inn i løs masse, og tømmes over karmen på dumperen.
- Lagringen husker nå hvilken maskin hver post gjelder (`key`), så rekkefølgen på kjøp ikke spiller noen rolle.

Ikke gjort ennå: vær, større kart, lokale kopier av teksturer og biblioteker, og ekte maskinmodeller.

## Sjuende runde: fysikk, karriere og bygg

Planen videre er `GAME-DESIGN.md`. Den erstatter den tidligere `SPILLPLAN.md`, som er fjernet.

### Fase 1 i GAME-DESIGN.md er bygget

- **Økonomi:** oppdrag og milepæler betaler lite, nivåbonuser er borte, og bygg koster penger i stedet for å gi penger.
- **30 firmanivåer** i fem klasser (`XP`, `levelName`, `unlocksAt` i `js/progress.js`). Hvert nivå låser opp noe, og HUD-et viser hva som kommer.
- **Oppgraderinger i fem trinn**, og maskinene som dyre kjøp. De ligger i verkstedet til forhandleren kommer i fase 2.
- **Byggeprosjekter startes fra kontoret**, ett om gangen. Knuseverk, vaskeri og smelteverk foredler malmen i en kjede og kan bygges ut i tre trinn.
- **Slitasje og service** (`cond` på hver maskin), dyrere diesel, og større maskiner bruker mer.
- **Simulatoren** i `test/economy.test.mjs` spiller 40 timer og feiler hvis det går for lenge mellom kjøpene.

Avvik fra tallene i dokumentet, fordi simulatoren ikke gikk opp med dem: malmen koster 400 kr per m³ (dokumentet: 320), trinnene i verkstedet
vokser med 1,42 (1,5), og maskiner og bygg koster 40 % av dokumentets priser. Uten lån og leie fra fase 2 ville første maskin ligget over ti timer unna.
Inntektsmodellen i simulatoren er antagelser (`ANTAGELSER` i testen) og må kalibreres mot ekte spilling.

Eldre lagringer lastes fortsatt, men passer dårlig til den nye økonomien. Nytt spill anbefales.

### Fase 2, første økt: forhandleren og maskinparken

- **Maskinparken** ligger i `progress.fleet`: hver maskin har nummer (`uid`), modell og eieform (`own`, `lease`, `rent`). Verden bygges fra den med `syncFleet` i `js/main.js`.
- **Forhandleren (P):** kjøp, leasing og leie av modellene i `MODELS`, og salg for 60 % av prisen ganger tilstanden. Firmaet kan ha flere like maskiner.
- **Plasser:** fem maskiner, og seks til med maskinhall. Firmaet må alltid ha minst én gravemaskin, én dumper og én bulldoser.
- **Bank** (fane i kontoret): lån på opptil 40 % av verdien på maskinene firmaet eier. Under minus 80 000 kr tar banken den nyeste maskinen.
- `world.truck`, `world.excavator` og `world.dozer` er nå oppslag som gir maskinen spilleren sitter i, eller den nærmeste av slaget. `world.trucks` gir alle dumperne.
- Valsen, hjullasteren, veihøvelen, boreriggen og dumperstørrelsene er flyttet fra verkstedet til forhandleren.

Satsene i dokumentet er lest som per time spilling og delt på fem, fordi et døgn i spillet varer tolv minutter: lån 0,1 %, leasing 0,24 % og leie 0,6 % per døgn.
Leses de per døgn, blir leasing dyrere enn leie, og det kan ikke være meningen.

Gjenstår i fase 2: størrelser på gravemaskin, bulldoser og hjullaster, og mindre startmaskiner. Modellene deres har faste mål og må bygges om slik dumperen er.

- `js/grains.js`: løs masse som klumper i fysikkmotoren Rapier. Lasten på dumperen legger seg fast når den ligger rolig, og løsner ved støt, velt og tipping.
- `js/progress.js`: historie i kapitler, kontrakter i tre størrelser, milepæler, malmpris, daglige utgifter og byggeprosjekter.
- `js/builds.js`: tomtene og byggene. `js/person.js`: arbeideren til fots (Enter går ut og inn).
- Dynamitt legges med K og sprenges med L. Kontoret åpnes med O.
- Tunge hjul lager spor i fast grunn (`Terrain.wear`), og løs masse presses sammen og ut til sidene (`Terrain.press`).

## Avtalt videre

Brukeren ville først ha fysikk og helhet på plass. Nye ting (flere maskiner, innhold osv.) legges til etterpå.
