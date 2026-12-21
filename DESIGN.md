# QB Sim — Design Doc

A first-person quarterback game for phones (portrait). You see the field from the QB's eyes, read the defense and throw. Around that sits a Retro Bowl-style career: upgrade your QB, play seasons, and follow a living league with stats, news and an MVP race.

All teams, players, colleges and personalities in the shipped game are original. A team editor lets players rename things on their own device.

---

## 1. On the field

**View:** first-person at QB eye level. Drag a finger anywhere to turn your head (yaw). Vision widens the field of view.

**Before the snap**
- Top bar: down and distance, ball position, 20-second play clock.
- Bottom-left: a card with the play's name and a route diagram.
- Bottom-right: **Audible** and **Snap** buttons.
- The play clock reaching 0 is a 5-yard delay-of-game penalty. There are no other penalties.

**After the snap**
- Each receiver (X, Y, H, Z, RB) has a plain grey button over his head. Buttons don't show who's open. You have to read it yourself.
- **Tap** a button for a bullet: fast and flat.
- **Hold** a button, then release, for a lob: high arc and slower, with room for the receiver to adjust.
- **Handoff:** on run plays, tap RB.
- **Scramble:** a RUN button tucks the ball. Swipe left or right to juke. You can still throw until you cross the line of scrimmage.
- There's no sack warning or pocket clock. Hold the ball too long and you get sacked.

**Defense:** simulated between your drives. The opponent's drive result shows as a quick card.

**Coach on 4th down:** decides for you, based on 2021–2025 NFL tendencies:

| Yards to go | Own side of 50 | Opp 45–33 | FG range | Opp 5 and in |
|---|---|---|---|---|
| 1 | 45% | 85% | 70% | 90% |
| 2–3 | 12% | 45% | 30% | 55% |
| 4–6 | 3% | 20% | 8% | 25% |
| 7+ | ~0% | 8% | 2% | 10% |

Down 2+ scores in the 4th quarter, he almost always goes for it. Each coach has an aggressiveness rating.

## 2. Game flow
- Quarter length is a setting from 2 to 5 minutes. The clock runs off per play:
  - Incomplete, out of bounds or a score: ~5 seconds.
  - A completion or run that stays in bounds: ~25 seconds.
  - A simulated opponent drive: 45 seconds to 2:30.
- Timeouts and spikes at the end of halves.

## 3. Your QB
**Archetypes** (each starts with +2 points):

| Archetype | Bonus |
|---|---|
| Scrambler | Mobility +1, Release +1 |
| Gunslinger | Arm +2 |
| Field General | Knowledge +1, Vision +1 |

**Stats**
- **Arm:** maximum throw distance and ball speed.
- **Accuracy:** how far throws drift from the target.
- **Release:** time from tap to the ball leaving your hand.
- **Vision:** wider field of view.
- **Mobility:** scramble speed and jukes.
- **Knowledge:** playbook and audibles:
  - Low: 1 audible, and you must take it once you open it.
  - Mid: 2 audibles, and you can cancel back to the original play.
  - Max: 3 audibles, plus a sack alert on the side the pressure comes from.
- **Stamina:** you tire during a game, which slows your release. The QB never gets injured.

**XP** comes only from games: completions, yards, TDs, wins and story challenges.

## 4. Career
- **College:** pick from 10. Your college sets your draft stock:
  - Blue blood: Alabama, Georgia, Michigan, Texas, Ohio State
  - Powerhouse: Oregon, LSU
  - Solid: UCLA, Virginia Tech
  - Mid-major: San Jose State
- **Draft:** bad teams pick first. Choose a mode:
  - Choose any team
  - Pick from the top 3 teams interested in you
  - Fully random

  You can't refuse the pick.
- **Bad team:** you start week 1. **Good team:** you start as the backup until a story moment gives you a chance.
- **Contracts:** 2 or 3 years, your choice. Money only matters for trade requests.
- **Trade requests:** in the offseason.
- **Save slots:** a few. Normally you play one long career.

**Story moments** (3 per season, each with a bonus-XP challenge):
- Backup path: starter injury (enter in the 4th down 7-33), benching, garbage time, holdout.
- The QB drafted ahead of you comes to town.
- A loud TV analyst (fictional) calls you out.
- Rivalry games.
- Playoff implications.

## 5. League
- 32 teams in real NFL cities, with real colors, divisions and playoff format, and original nicknames (editable).
- Each team has OFF / DEF / OVR ratings.
- Season length is a setting: 10 or 17 games, plus playoffs.
- Each player has a hidden rating and an age curve (rise until ~27, peak, decline after ~31). Good players stay good, and weekly stats come from ratings plus randomness.
- **Weekly news:** headlines like "B. Carter threw for 312 yds and 3 TDs."
- **MVP race:** weekly odds, 2K style. A WR or RB on a historic pace can win.
- **Injuries:** like Retro Bowl, across the whole league, affecting sim stats and records.
- Stat leaders, standings, record book and champion history.

## 6. Settings
- Quarter length (2–5 min), season length (10/17), draft mode.
- **Difficulty:** Rookie / Pro / All-Pro / Legend. Higher levels mean defenders stay on receivers longer and the D-line is faster and stronger, so you get less time to throw.
- **Weather:** based on the home stadium. Domes have none. Snow in cold cities from November means lower visibility and shorter lobs. Rain means more drops. Wind pushes lobs sideways.

## 7. Playbook (starting 14)
- **Pass:** Slant Flood, Mesh, Four Verts, Smash, Curl-Flat, Y-Cross, Drive, Stick, PA Boot, RB Screen
- **Run:** Inside Zone, Outside Zone, Power, Draw

The coach calls the base play for the situation. You audible from your 1–3 slots.

## 8. Tech
- three.js (r187, vendored in `vendor/`), plain ES modules, no build step.
- No physics engine: AI steering plus ballistic math. JoltPhysics.js later, only if we want ragdolls.
- Players are placeholder low-poly bodies for now. Plan: Quaternius CC0 humans plus Mixamo football clips.
- **Phone testing:** served over Wi-Fi from the Mac. Later: PWA (add to home screen), then Capacitor for the App Store and Play Store.

## Build order
1. **One playable snap** (done): camera drag, receiver buttons, bullet and lob, routes, man and zone coverage, sacks, play card, audible, play clock, continuous drive.
- **Done 2026-12-18:** landscape menus (`src/ui/`) and the league engine (`src/league/`): home, saves (3 slots), new career, draft, contracts, season hub, schedule, standings and playoffs, leaders, MVP odds, news, My QB upgrades, history, team editor, offseason (awards, trade request, free agency). A full game is your drives plus simulated opponent drives (temporary until step 3).
- **Done 2026-12-18 (round 2):** defensive play calls (man, zones, blitzes with tells, sim pressure), real game clock with quarters/halftime/OT, interception returns you chase as the QB, opponent score splash, runner fatigue on long plays, Madden-style team ratings.
2. Scramble, handoff polish, more plays, Knowledge-gated audibles.
3. Full game: clock, quarters, simulated opponent drives, 4th-down coach.
4. League: 32 teams, schedule, sim engine, standings, stats.
5. Career: archetypes, college, draft, XP and upgrades, contracts, trades, saves.
6. Story moments, news feed, MVP race, injuries, weather.
7. Real player models and animations, sound, polish, PWA.
