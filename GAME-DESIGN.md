# Blåfjell anlegg: full game design

Written 23 December 2026, against commit `c29fe55` on the branch `jordfysikk`.

This document answers one question: how does Blåfjell become a game you can play for 14 days and always have something to work toward? It covers what is wrong today (with numbers), what the best games in the genre do, a rebuilt economy, all the content that is missing, and the order to build it in.

The numbers for the current game are read from the code. The numbers for the new economy are calculated proposals. None of them have been played, and section 9 says how to check them before they go in.

---

## 1. What is wrong today

### 1.1 The money comes in ten times faster than it can be spent

Everything that can be bought in the workshop costs **371,000 kr** in total. That is all 20 upgrade steps across 11 upgrades.

Against that, the game hands out this much without the player selling anything:

| Source | Total payout |
|---|---|
| Story missions (18) | 1,116,000 kr |
| Milestones (6 goals, 22 steps) | 1,347,000 kr |
| Buildings (5) plus the house plot | 215,000 kr |
| Company level bonuses | 116,000 kr |
| **Free money in total** | **about 2,800,000 kr** |

On top of that comes the actual work:

- **Ore pays 1,400 kr per m³.** A starting dumper load is 10 m³, so one trip is 14,000 kr. With the largest bed (22 m³) it is 30,800 kr a trip.
- **A large contract pays 100,000 kr or more** on top of the ore sale.
- **Daily costs top out at 12,000 kr** per 12-minute day, which is 60,000 kr an hour at the very highest company level. A single dumper trip covers 30 minutes of that.

So there is roughly 3 million kr in gifts plus an income of 150,000 to 400,000 kr an hour, against 371,000 kr of things to buy. Every upgrade is affordable within the first one to two hours. That matches what you describe.

### 1.2 Nothing costs anything to own

- Machines never wear, break or need service.
- Fuel is 9 kr a litre and a tank lasts 10 to 14 minutes. A full tank is about 1,000 kr.
- The roller and wheel loader are "upgrades" at 15,000 and 25,000 kr. There is no price on a machine that makes it feel like an investment.
- There is no loan, no lease, no rent, no land to buy.

### 1.3 The world runs out

- There are two ore deposits on one map of 240 by 240 metres. The story's last ore mission asks for 300 m³.
- There are five building sites at fixed spots, taken in a fixed order.
- Contracts come in three kinds: ore delivered, mass hauled, trees felled.
- Once the story's 18 missions are done there is no new goal, only larger numbers.

### 1.4 Progression is one short ladder

There are six company levels. The highest needs 9,000 points, and points come at 1 per 100 kr earned, so 900,000 kr of turnover reaches the top. With the income above, that is a few hours.

### 1.5 Summary

The game has good verbs: dig, load, haul, tip, grade, compact, blast, build. What it lacks is a reason to do them a hundredth time. That reason is always one of four things: something expensive to save for, something that costs money to keep running, something new to unlock, or somewhere new to go. Blåfjell has almost none of the four.

---

## 2. What the best games in the genre do

I looked at six games. The detail available on each varied, and where a claim comes from a player forum or a fan guide I say so.

### 2.1 Construction Simulator (2022)

- **More than 90 contracts across two maps, each map with its own campaign,** and over 70 licensed machines.
- **Company size is a ladder (S, M, L)** with explicit goals for each step, such as owning a certain number of vehicles. Larger companies get a higher cap on how many machines they can have out.
- **Rent or buy.** Guides advise buying what you use constantly and renting what you need once. Rentals bill by the clock, so you return them when the job is done.
- **Skill points on every level-up,** spent on perks such as more pay per job.
- **Contracts come in three difficulty levels.** Harder pays more and takes longer.
- **Payouts climb steeply.** One player reports early jobs at 100,000 to 250,000 and later ones at 400,000 to a million. This is a single forum post.
- **The known weakness** is exactly yours: a Steam thread is titled "Where is the progression and sense of building a company?"

### 2.2 SnowRunner

- **30 driver ranks.** Trucks, tyres and add-ons unlock at specific ranks, with the last trucks at ranks 24 and 26.
- **Upgrades are found in the world,** not only bought. Watchtowers reveal the map and show where they are.
- **Two layers of work:** tasks belong to one map, contracts span a whole region and move cargo between maps.
- **Regions.** The base game has three, each with several maps. Rank and trucks carry over.
- **The money never covers everything.** One guide notes that contract and task income will not buy every truck and upgrade. That shortage is the long tail.
- **Completion is a goal in itself:** 100 % of a region means every upgrade, vehicle, task and contract.

### 2.3 Farming Simulator 25

- **Loans as a credit line,** with interest charged daily and a ceiling set by difficulty.
- **Leasing:** a starting fee and a running fee, used for the most expensive machines.
- **Production chains** are rated as high effort and very high profit, and are the mid-game and end-game.
- **Prices move** with season, demand and supply. Storage lets you hold goods and sell later.
- **Placeable buildings** through a build mode, on land you own.

### 2.4 Out of Ore

- **70 player levels,** each with a title. Vehicle tiers are gated by experience.
- **A processing plant the player builds:** trommel, sorters, jaw and cone crushers, silos, conveyors and an automatic selling point.
- **End-game buildings** as quest goals.
- **A complaint worth learning from:** players found the excavator buckets tiny compared to the rock trucks, so loading felt endless. The fleet has to scale together.

### 2.5 Gold Mining Simulator (formerly Gold Rush: The Game)

- **Claims are leased.** There are four, and which one you lease is the main strategic choice.
- **Wash plants in five tiers.** Each tier recovers more of what you dig. Prices jump from roughly 37,000 to roughly 278,000 between tiers 2 and 3 according to one wiki, and the sources disagree on exact figures.
- **You sell old parts** when you upgrade.
- **One season is about a month of real time,** per the official announcement.

### 2.6 Economy design in general

The practitioner writing on game economies agrees on a few rules:

- **Faucets and sinks.** Money in must roughly equal money out, or prices stop meaning anything. Every faucet should be paired with a sink.
- **Exponential cost curves keep the wait between purchases constant** while the numbers grow. That wait is the pacing of the game.
- **The warning sign is hoarding:** balances that keep rising with nothing to spend on. That is the state Blåfjell is in.
- **Sinks should scale with wealth,** for example as percentages, and repeatable sources should be capped.

### 2.7 The pattern

Put together, a long-lived game in this genre has all of these:

1. A long level ladder (30 to 70 steps) that gates equipment.
2. Machines as real purchases, with renting or leasing for the ones you cannot afford.
3. Running costs and credit.
4. A processing chain that multiplies the value of raw material, built by the player in tiers.
5. Land or claims to acquire.
6. Several maps or regions.
7. Many kinds of jobs, in sizes, from several clients.
8. Things to find in the world.
9. A completion percentage.

Blåfjell has a short version of 1, a thin version of 4 and 7, and none of the rest.

---

## 3. Targets

- **Length:** 30 to 40 hours to finish the main campaign, which is two to three hours a day for 14 days. After that, an open-ended end-game.
- **Short-term goal:** something affordable every 15 to 30 minutes (an upgrade, a tool, a contract finished).
- **Mid-term goal:** something big every 2 to 3 hours (a new machine, a building, a new area).
- **Long-term goal:** one always visible, several hours away (the next company class, the next region, the next plant).
- **Three goals on screen at all times,** one of each length. If the player ever has fewer, that is a bug.
- **Money should always be slightly short.** The player should regularly have to choose between two things they want.

---

## 4. The new economy

### 4.1 Principles

1. **Cut the gifts.** Missions and milestones should pay 5 to 10 % of what the player earns by working in the same period, and mostly pay in unlocks and reputation.
2. **Raw material is cheap, processing is where the money is.** Ore straight from the ground pays little. Crushed, washed and smelted it pays many times more, and each step is a plant the player must build.
3. **Machines are the main sink.** A new machine costs 3 to 6 hours of current income.
4. **Owning costs money.** Fuel, wear, wages, rent and interest should eat 25 to 35 % of gross income.
5. **Costs grow exponentially,** by about 1.5 times per step, so the wait stays constant as income grows.

### 4.2 Income curve

The proposed target for net income per hour of active play:

| Hours played | Stage | Net income per hour |
|---|---|---|
| 0–3 | One-man firm, starting machines | 30,000 kr |
| 3–8 | First plant, first bought machine | 70,000 kr |
| 8–15 | Crusher, bigger dumper, second site | 160,000 kr |
| 15–25 | Smelter, region 2 | 400,000 kr |
| 25–40 | Large fleet, employees, region 3 | 1,000,000 kr |

Summed over 40 hours this is roughly 20 million kr. Everything in section 6 adds up to about 45 million kr (machines 27 million, plants in all tiers about 12 million, company buildings 6 million), so a normal playthrough buys less than half and has to choose.

### 4.3 What things should cost

**Prices for raw and processed material (per m³):**

| Material | Today | Proposed | Requires |
|---|---|---|---|
| Soil and mass | 25 kr | 20 kr | Nothing |
| Gravel | 60 kr | 90 kr | Crusher (made from rock) |
| Raw ore | 1,400 kr | 320 kr | Nothing |
| Crushed ore | – | 520 kr | Crusher |
| Concentrate | – | 900 kr | Wash plant |
| Copper bars | – | 1,900 kr | Smelter |
| Timber | 90 kr per tree | 150 kr per tree | Nothing |
| Sawn timber | – | 600 kr per tree | Sawmill |

At 320 kr per m³, a 10 m³ starting load is 3,200 kr. At about 8 trips an hour that is roughly 25,000 kr, which fits the first row of the income table.

**Upgrade steps** follow `cost = 15,000 × 1.5^n`, where n counts steps on the same item: 15,000, 22,500, 34,000, 51,000, 76,000, 114,000. Each item gets five steps instead of two.

**Running costs:**

| Cost | Proposal |
|---|---|
| Diesel | 18 kr a litre at the depot, 30 kr from the tanker. Consumption as today, so a hard hour costs 8,000 to 12,000 kr per machine |
| Wear | Each machine loses condition with hours and load. Service costs 2 % of the machine's price per 10 % of condition. Below 40 % it loses power, at 0 % it stops |
| Wages | Each employee costs 1,500 to 6,000 kr a day |
| Land rent | 2,000 to 25,000 kr a day per leased area, or buy it outright for 60 days of rent |
| Interest | 0.5 % a day on the loan balance |
| Insurance | Optional, 0.2 % of fleet value a day. Without it, a rolled or drowned machine costs 15 % of its price to recover |

**What to remove or shrink:**

| Today | Change |
|---|---|
| Missions pay 1,116,000 kr in total | About 150,000 kr in total, plus unlocks |
| Milestones pay 1,347,000 kr | About 200,000 kr, plus cosmetic rewards and titles |
| Company level bonuses 116,000 kr | Removed. A new level gives access, not cash |
| Buildings pay the player 20,000 to 60,000 kr to build | Reversed. The player pays for the building, and it then earns money |
| Roller and loader as cheap upgrades | Sold as machines at the dealer, 380,000 and 650,000 kr |

### 4.4 Credit

- **Bank loan** up to 40 % of the fleet's value, at 0.5 % interest a day. It lets the player buy a machine early and feel the repayment.
- **Leasing:** 8 % of the price up front, then 1.2 % a day. Cheaper than buying for a machine needed for one job.
- **Rent by the hour** for special machines such as the crane and drill rig: 3 % of the price per hour.
- **Bankruptcy is not game over.** Below minus 200,000 kr the bank repossesses the newest machine for 60 % of its value.

---

## 5. Progression: four ladders instead of one

### 5.1 Company level (30 steps)

Replace the six levels with 30, in five classes of six: Enmannsfirma, Gravefirma, Entreprenør, Anleggsfirma, Storentreprenør. Points come from turnover and from finished jobs, with a curve of about 1.25 times per level. Each level unlocks something specific, shown in advance. For example:

| Level | Unlocks |
|---|---|
| 2 | Contracts from the municipality |
| 4 | Roller at the dealer, the first plot of land |
| 6 | Wheel loader, bank loan |
| 8 | Crusher, first employee |
| 10 | 30-tonne dumper, region 2 (Fjorddalen) |
| 14 | 36-tonne excavator, wash plant |
| 18 | Drill rig, smelter |
| 22 | Rigid mining truck, region 3 (Høyfjellet) |
| 26 | 70-tonne mining shovel |
| 30 | The title Fjellets herre and the end-game contracts |

### 5.2 Reputation per client (5 steps each)

Six clients: Blåfjell kommune, Statens vegvesen, Fjordsmelteverket, Nordhei Bygg, Kraftlaget, Havnevesenet. Each has its own reputation, earned by delivering on time and lost by missing deadlines. Higher reputation gives bigger jobs, better pay and one unique reward each, such as a machine only that client sells or access to a site.

### 5.3 Skills (about 30 points)

One point per company level, spent in three branches:

- **Operator:** faster hydraulics, less fuel, less wear, tighter turning.
- **Business:** better prices, cheaper loans, lower rent, extra contract offers.
- **Blasting and geology:** bigger charges, ore scanner, less waste rock, cheaper drilling.

The player cannot fill all three in one playthrough, which gives a reason to play differently next time.

### 5.4 Licences

One-time purchases that open a type of work: blasting certificate, crane licence, heavy transport, asphalt, demolition. Each costs 40,000 to 250,000 kr and opens a contract type.

---

## 6. Content

### 6.1 The dealer and the fleet

Machines are bought, sold (at 60 % of price times condition), leased and rented at a dealer. The player can own several of the same kind.

| Machine | Size | Price | Level |
|---|---|---|---|
| Excavator 14 t | 0.8 m³ bucket | Starting machine | 1 |
| Excavator 21 t | 1.8 m³ | 520,000 kr | 5 |
| Excavator 36 t | 3.2 m³ | 1,400,000 kr | 14 |
| Mining shovel 70 t | 6.5 m³ | 4,800,000 kr | 26 |
| Articulated dumper A25 | 10 m³ | Starting machine | 1 |
| Articulated dumper A40 | 18 m³ | 780,000 kr | 10 |
| Articulated dumper A60 | 28 m³ | 1,900,000 kr | 17 |
| Rigid mining truck 60 t | 40 m³ | 3,600,000 kr | 22 |
| Bulldozer D4 | 3 m blade | Starting machine | 1 |
| Bulldozer D6 | 4 m blade | 460,000 kr | 7 |
| Bulldozer D9 with ripper | 5.5 m blade | 2,200,000 kr | 20 |
| Wheel loader L60 | 2.5 m³ | 650,000 kr | 6 |
| Wheel loader L120 | 4.5 m³ | 1,300,000 kr | 13 |
| Wheel loader L220 | 7 m³ | 2,900,000 kr | 21 |
| Roller | – | 380,000 kr | 4 |
| Grader | 3.7 m blade | 720,000 kr | 9 |
| Drill rig | Drills blast holes | 950,000 kr | 18 |
| Mobile crusher | Rock to gravel on site | 1,100,000 kr | 12 |
| Asphalt paver | Lays road surface | 1,250,000 kr | 16 |
| Road tipper truck | 14 m³, 70 km/h on road | 540,000 kr | 8 |
| Fuel truck | Refuels the fleet in the field | 310,000 kr | 7 |
| Low-loader | Moves tracked machines fast | 600,000 kr | 11 |
| Crane truck | Lifts building parts | 880,000 kr | 15 |
| Pickup | Fast personal transport | 120,000 kr | 3 |

That is 24 machines, three of them given at the start, and the other 21 cost about 27 million kr in total.

Two rules from the research:

- **Scale loading with hauling.** Each dumper size has a matching excavator or loader that fills it in 4 to 6 passes.
- **The starting machines should feel small.** The current excavator and dumper are mid-sized. Shrinking the starting pair makes every later purchase a visible step up.

**Attachments** add a second layer: rock bucket, grading bucket, hydraulic hammer, grapple and ripper for the excavator, forks and a snow blade for the loader. They cost 30,000 to 180,000 kr each and are swapped at the workshop.

### 6.2 Land

Divide each map into 8 to 12 parcels. Parcels are leased by the day or bought. Each parcel has a known resource (ore grade, rock, gravel, timber, or flat building land) that is revealed by a survey costing 5,000 to 40,000 kr. This turns "where do I dig next" into a decision with a price.

### 6.3 Buildings and plants

Buildings are placed on parcels the player owns. Each has the three stages that already work in the game: level the ground, deliver materials, build. The difference is that the player pays for them and they then produce or save money.

**Production (each in three tiers, each tier doubles throughput):**

| Plant | Does | Tier 1 price |
|---|---|---|
| Knuseverk | Rock to gravel, raw ore to crushed ore | 450,000 kr |
| Vaskeri | Crushed ore to concentrate | 900,000 kr |
| Smelteverk | Concentrate to copper bars | 2,400,000 kr |
| Sagbruk | Trees to sawn timber | 350,000 kr |
| Betongstasjon | Gravel to concrete for building contracts | 700,000 kr |
| Asfaltverk | Gravel to asphalt for road contracts | 1,100,000 kr |

Plants take material in and give product out over time, with a stockpile on each side. The player hauls between them. That hauling is the mid-game, and it is what employees later take over.

**Company buildings:**

| Building | Gives | Price |
|---|---|---|
| Brakke | First office: 3 contracts at a time instead of 1 | 120,000 kr |
| Verksted | Service at half price, attachments | 380,000 kr |
| Dieseltank | Fuel at bulk price | 160,000 kr |
| Maskinhall | 6 more machine slots, slower wear | 520,000 kr |
| Kontorbygg | 3 employee slots, client reputation grows faster | 900,000 kr |
| Sprengstofflager | Bulk price on explosives, larger salvos | 280,000 kr |
| Hovedkontor | End-game: 5 % on all prices | 3,500,000 kr |

**Town buildings** are what clients order: houses, a school, a quay, a bridge, a power station, a ski lift. These are the large construction contracts in 6.5.

### 6.4 The processing chain

```
Fjell ──sprenging──▶ Stein ──knuseverk──▶ Grus ──▶ vei, betong, asfalt, salg
Malmåre ──graving──▶ Råmalm ──knuseverk──▶ Knust malm ──vaskeri──▶ Konsentrat ──smelteverk──▶ Kobberbarrer
Skog ──felling──▶ Tømmer ──sagbruk──▶ Trelast ──▶ byggekontrakter, salg
```

Two things make this work as a long game:

- **Recovery improves with tier.** A tier 1 wash plant recovers 55 % of the copper, tier 3 recovers 90 %. The same ore is worth more with better equipment, which is the hook in Gold Mining Simulator.
- **Ore has grade.** Deposits vary from 5 % to 40 %. Low grade is only worth mining once the chain is built, so early areas become valuable again later.

### 6.5 Jobs

**Eight contract types instead of three:**

| Type | The work |
|---|---|
| Delivery | Bring a quantity of a material to a place by a deadline |
| Earthworks | Cut and fill an area to a given shape and height |
| Road | Build a road between two points: subgrade, gravel, compaction, and later asphalt |
| Construction | A building in stages: clear, level, foundation, materials, raise |
| Blasting | Remove a rock face or open a cutting to a marked line |
| Clearing | Fell and remove trees, boulders or a landslide |
| Demolition | Tear down an old structure and haul the debris away |
| Emergency | A flood, slide or blocked road with a short deadline and high pay |

**Three sizes** as today, plus **multi-day projects** in several phases that pay per phase, such as a 600-metre road or a quay.

**A job board per client,** so reputation matters.

**Daily and weekly orders:** one small fixed order a day ("deliver 20 m³ of gravel to the municipality") and one large a week. They give a reason to log in and a rhythm to the 14 days.

### 6.6 The campaign

Eight chapters, each ending in something that changes the world:

1. **Første spadetak.** Learn the machines, first delivery, first contract.
2. **Vei til fjellet.** Build the road to the main vein.
3. **Eget anlegg.** Buy the first parcel, build the brakke and the crusher.
4. **Bygda vokser.** Houses and a school for the municipality. The town visibly grows.
5. **Fjorddalen.** A bridge opens region 2, with a quay and the first wash plant.
6. **Kobberet.** Build the smelter. The first bar is poured.
7. **Høyfjellet.** A tunnel or mountain road opens region 3, with the big open pit and the mining trucks.
8. **Fjellets herre.** A final contract in several phases, such as the dam for Kraftlaget.

### 6.7 The world

- **Three regions:** Blåfjell (today's map), Fjorddalen (wet ground, quay, gravel) and Høyfjellet (hard rock, snow, the rich ore). Each is its own map, loaded separately. Machines are moved between them on the low-loader or driven.
- **Things to find:** survey markers that reveal ore, abandoned machines that can be recovered and repaired, old mine shafts, viewpoints. Each region shows a completion percentage.
- **Weather and season:** rain makes soil soft and heavy, frost makes it hard to dig, snow must be cleared. These change which jobs pay.

### 6.8 Employees

From level 8 the player can hire operators. An operator takes one machine and repeats one task: haul from A to B, load whatever arrives, feed a plant. They cost wages and fuel and work at about 60 % of the player's speed. This is what lets income grow past what one person can drive, and it is the reason to own five dumpers.

### 6.9 Things that are not money

- Paint and decals for machines, earned from milestones.
- Titles and a company logo.
- A statistics page and a company timeline.
- A trophy shelf in the office for finished projects.

---

## 7. What the 14 days look like

| Day | Hours | The player is working toward | Arrives |
|---|---|---|---|
| 1 | 0–3 | The first upgrades and the first bought machine | Roller, pickup, contracts from the municipality |
| 2 | 3–6 | The first parcel and the brakke | Wheel loader, three contracts at once |
| 3–4 | 6–11 | The crusher | Gravel of your own, road contracts, bank loan |
| 5–6 | 11–16 | A bigger dumper and the first employee | A40, an operator hauling for you |
| 7–8 | 16–21 | The bridge to Fjorddalen | Region 2, wash plant, concentrate |
| 9–10 | 21–27 | The smelter | Copper bars, the 36-tonne excavator |
| 11–12 | 27–33 | The road to Høyfjellet | Region 3, drill rig, mining trucks |
| 13–14 | 33–40 | The dam and the headquarters | The final contract, level 30 |

After that the end-game is tier 3 of every plant, 100 % in each region, the reputation rewards and the weekly orders.

---

## 8. Build order

Each phase is playable on its own. The order puts the economy first, because nothing else matters while money is free.

### Phase 1: fix the economy (1 session)

- New prices, mission and milestone payouts cut, level bonuses removed.
- Five steps per upgrade on the exponential curve.
- Fuel price up, wear and service added.
- Company level extended to 30 with visible unlocks.
- A script that simulates the economy (section 9).

Files: `js/progress.js`, `js/main.js`, `js/machines.js` (condition), plus a new `test/economy.test.mjs`.

**Existing saves will not fit the new economy.** The simplest honest route is to start a new game when phase 1 lands.

### Phase 2: the dealer and owning machines (2 sessions)

- A dealer panel: buy, sell, lease, rent.
- Several machines of the same type, machine slots.
- Roller and loader moved from upgrades to the dealer.
- Bank loan.
- Machine sizes: the models must take a size parameter. Today all dimensions are written into each model, so this is real work per machine type.

### Phase 3: land and placeable buildings (2 sessions)

- Parcels with lease and purchase, surveys.
- Buildings placed by the player instead of at five fixed spots.
- Brakke, workshop, diesel tank, machine hall.

### Phase 4: the processing chain (2 sessions)

- Materials extended with rock, crushed ore, concentrate, bars and timber. Today the terrain only tracks soil, ore and gravel.
- Crusher, wash plant, smelter, sawmill with stockpiles and throughput.
- Ore grade and recovery.

### Phase 5: contracts and clients (2 sessions)

- The eight contract types, starting with road and earthworks, which the existing terrain tools already support.
- Reputation per client, job boards, daily and weekly orders.
- Multi-phase projects.

### Phase 6: skills, licences, employees (2 sessions)

- Skill tree and licences.
- Operators that drive a route. This needs path-following for vehicles, which does not exist yet.

### Phase 7: new machines (1 session per type)

Grader, mobile crusher, drill rig, road tipper, fuel truck, low-loader, paver, crane. Each is a new model with its own controls.

### Phase 8: regions (2 to 3 sessions each)

- Fjorddalen, then Høyfjellet.
- Loading and saving several maps, moving machines between them.
- Things to find, completion percentage.

### Phase 9: weather, events, finish

- Rain, frost, snow.
- Emergency contracts.
- Paint, titles, statistics.

That is roughly 20 to 25 working sessions. Phases 1 to 5 are the ones that solve "there is no reason to do anything", and they are about 9 sessions.

---

## 9. How to check the balance before building it

The numbers in section 4 are arithmetic. Before they go into the game they should be run through a small simulator:

- Model a player as a loop: earn at the current hourly rate, pay running costs, buy the cheapest thing that raises income.
- Run it for 40 simulated hours and print when each purchase happens.
- The test passes if no gap between purchases is longer than 45 minutes in the first 10 hours or longer than 3 hours later, and if the player has not bought everything by hour 40.

`js/progress.js` has no graphics in it, so this can run as an ordinary unit test. After that, the real check is you playing for an evening and saying where it drags.

---

## 10. Limits and risks

- **Everything is built in code, with no art team.** New machines look like the current ones: shapes made from boxes and profiles. Real 3D models would need to be bought, and the free ones I found earlier had no moving parts.
- **Three regions triple the world work.** Today's map is 240 metres square. Regions should be built one at a time, and the game should be fun in one region first.
- **Many particles and many machines cost frame rate.** The dirt physics already takes about 3 ms a step with one loaded dumper. A fleet of ten with employees driving them will need the load of parked and distant machines to be simulated more cheaply.
- **Employees are the hardest single feature.** Vehicles that drive themselves over terrain the player keeps changing will get stuck. A first version should follow roads the player has built and stop with a message when blocked.
- **The physics rebuild is not finished.** Dig resistance, heavier machine inertia and a finer ground grid are still open from the earlier plan. They compete with all of this for time.
- **The running game is still being changed in another session.** This document describes the code at commit `c29fe55`. Anything committed after that is not reflected here.

---

## Sources

- [Construction Simulator, Wikipedia](https://en.wikipedia.org/wiki/Construction_Simulator)
- [Construction Simulator upgrade levels, StrategyWiki](https://strategywiki.org/wiki/Construction_Simulator/Upgrade_levels)
- [The Best Pro Tips For Construction Simulator, GameRant](https://gamerant.com/construction-simulator-2022-pro-tips-tricks/)
- [Construction Simulator 22: Beginner's Guide, Item Level Gaming](https://itemlevel.net/construction-simulator-22-beginners-guide/)
- ["Where is the progression and sense of building a company?", Steam discussion](https://steamcommunity.com/app/1273400/discussions/0/3395175706751187278/)
- [SnowRunner Guide: Beginner Tips, Trucks and Map Order](https://www.snowrunner.wiki/guide/snowrunner-guide)
- [SnowRunner, Unlocks By Level](https://spintires.fandom.com/wiki/Unlocks_By_Level)
- [SnowRunner Trophy Guide, PSNProfiles](https://psnprofiles.com/guide/10093-snowrunner-trophy-guide)
- [Farming Simulator 25 Manual](https://farmingsimulator.wiki.gg/wiki/Farming_Simulator_25/Manual)
- [FS25 Economy & Finance overview](https://gameservercheck.com/en/wiki/economic-system-finances-in-fs25)
- [Out of Ore, Level Progression](https://wiki.outofore.com/index.php/Level_Progression)
- [Out of Ore, Vehicle Progression, Steam discussion](https://steamcommunity.com/app/2009350/discussions/0/578299159633771137/)
- [Out of Ore on Steam](https://store.steampowered.com/app/2009350/Out_of_Ore/)
- [Gold Mining Simulator Guide: Wash Plants, Parcels & Tips](https://goldminingsimulator.wiki/)
- [Get Dirty Rich in Gold Rush: The Game, Xbox Wire](https://news.xbox.com/en-us/2021/05/24/get-dirty-rich-in-gold-rush-the-game-on-may-28/)
- [Game Economy Design: Sinks, Faucets & Signs It's Broken](https://gamegrowthadvisor.com/blog/2026-07-14-game-economy-design-virtual-currency-balancing/)
- [Idle Game Economy Design: What Your Currency Sinks Actually Eat](https://dev.to/sam_novak_574b07811e18495/idle-game-economy-design-what-your-currency-sinks-actually-eat-1non)
- [Value chains, Lost Garden](https://lostgarden.com/2021/12/12/value-chains/)
- [Game Economy Design: Currencies, Sources and Sinks](https://aplusgamesstudio.com/blog/game-economy-design)
