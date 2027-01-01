# QA report

Environment: Node 22 and headless Chromium with **software** WebGL (no GPU), Linux. The game server ran locally in
`workerd`, the runtime Cloudflare uses. The game is deployed.
Page, room creation and offline matches were checked there. The log of the real server has two online matches that were played to the
end on 30 December 2026: four seats, 50 s (automated clients of an outside tester), and two seats, 52 s, both without stalls. Friends in
different places have not been measured yet, see `_summary` in
`server/Room.js`.

## Tested

| Area | How | Result |
| --- | --- | --- |
| Movement, jump, coyote time, buffer, stopping distance | `npm test` | Pass |
| Light combo, heavy timing, hit-once rule, stun-lock protection | `npm test` | Pass |
| Balance scaling and regeneration, block, perfect block, stamina | `npm test` | Pass |
| Grab joint, struggle, auto-release, directional throw, dash, air rescue | `npm test` | Pass |
| Stumbling, tripping over cone, kerb and body, teetering, hanging, climbing, shimmying, stepping on fingers, flapping | `npm test` | Pass |
| All gravity events, pulse falloff, warning and schedule rules (25 seeds) | `npm test` | Pass |
| The edge: reaching in time and too late, one hand, prying, kicking, pulling up on every side, shaky helpers, dragging the helper down | `npm test` | Pass |
| Gravity flip: height, loose things, landing, bringing back the fallen | `npm test` | Pass |
| Crumbling roof: four strips with warnings, what stands on them, the new edges, bots leaving in time | `npm test` | Pass |
| Bumpers: hits, sprints, jumping over, a visible sign 1.4 s before giving out, giving out 0.2 s before the first warning; black hole: route, pull, running, digging in, eating props | `npm test` | Pass |
| Technical summary of an online match: numbers only, nonsense from clients dropped | `npm test` | Pass |
| Moments: each of the six, chains, grudges settled once, forgiveness | `npm test` | Pass |
| The same with real keys and the real screen: prompts, banners, falling slabs, recap, a whole roof for the rematch | `e2e drama` | 22 of 22 |
| Falling, credit, respawn, protection, win conditions, tie-breaks, sudden death | `npm test` | Pass |
| Determinism | `npm test` | Pass |
| Menus, settings, persistence, character select, pause, focus loss, resize, results, rematch, billboard | `e2e flow` | 35 of 35 |
| Hint logic: right moment, one at a time, silent once learned, not nagging | `npm test` | Pass |
| HUD: controls in the first match only, hints, hiding bars, looking up controls while paused; one message at a time; seven screens in 17 window sizes with all text at least 11 px, names of 12 letters, 12 lives; arrow and key at the edge | `e2e hud` | 27 of 27 |
| Hints at the edge: somebody who does what they say 217 ms later, and nothing else, is saved (288 falls, 172 of them with a hint); skills learned by success; progress from version 1.1 corrected once | `npm test` | Pass |
| Portal build: no other games or sites in the files, own site unchanged | `npm test` | Pass |
| Order of gravity events: every kind equally likely as second and third (6000 seeds); roof and gravity warnings at least 2.5 s apart (12 matches) | `npm test` | Pass |
| Four silhouettes, one physical body | `npm test` | Pass |
| Big moments: slow motion only on the final knockout and once, zooms that return, last two in frame, four dances | `npm test` | Pass |
| The same through the real frame loop: every character wins once | `e2e cinema` | 10 of 10 |
| Real keyboard and mouse events for every action, F3 panel | `e2e input` | 27 of 27, ten runs in a row, three at a time |
| Network formats, snapshot accuracy, malformed messages | `npm test` | Pass |
| Whole online matches over a simulated connection (30, 80 and 160 ms ping with jitter): same ending for everybody, no late input, no lost or invented knockouts | `npm test` | Pass |
| Lobby rules, seats, host change, flooding, lost player, reconnect, background tab, frozen server, abandoned room | `npm test` | Pass |
| Two browsers and the server: create, invite, pick, ready, start, play, menu, drop and return, leave | `e2e online` | 25 of 25 |
| Out early, READY while the others fight, next match without pressing anything else | `e2e onlineAgain` | 4 of 4 |
| Rematch rules with three people: not while fighting, changing your mind, one who hesitates, one who leaves, a newcomer | `npm test` | Pass |
| Every own punch once on screen, none missing, false ones counted; slow uneven clients (13 FPS) lose no input | `npm test` | Pass |
| Light mode: 1 to 10 FPS, single hiccups, background tabs, recovery without flickering | `npm test` | Pass |
| The real frame loop with an invented clock: 30 s are 30 s of match from 144 to 8 FPS, light mode at 3 FPS | `e2e perf` | 9 of 9 |
| Version: same number in package, lock file, build and changelog | `npm test` | Pass |
| Whole online match to the results, back to the room, second match | `e2e onlineEnd` | 6 of 6, in five runs |
| Four simultaneous clients on one server: 30 messages a second each, no late input after the start | Scripted run | Pass |
| Server killed in the middle of a match: clients are back in the lobby about 2 s later, with a notice | Scripted run | Pass |
| Lobby hibernates when idle (checked after 14 s) and wakes up with seats and settings intact | Scripted run | Pass |
| Production build served by the Worker, invite link through the clipboard | Scripted run | Pass |
| 8 full matches in one page: all end, nothing left behind on the GPU, JS heap 53 to 55 MB | `e2e soak` | Pass |
| All 55 sounds rendered: audible, no clipping, heavy louder than light, a warning makes room for itself | `e2e audio` | Pass |
| CPU cost: median 0.6 ms, 99th percentile 2.7 ms per frame; 212 draw calls, up to 257 while the roof falls apart | `e2e perf` | Pass |
| Production build served from a sub-folder: no errors, no requests during play | Scripted run | Pass |
| Bot-only matches: 24 per difficulty, every one finished, no unstable physics samples | `sim:matches` | Pass |

Average bot-only match length: 84 s on Easy, 78 s on Normal, 70 s on Hard, with roughly 10 knockouts (it varies a few seconds between runs).
Gravity pacing, 48 bot matches per difficulty (Easy / Normal / Hard), before and after moving the first event from 15 s to 8 to 10 s:
lives lost before it 1.8 / 2.9 / 2.8, now 1.0 / 1.6 / 1.5; matches in which somebody had already lost two lives 8 / 27 / 33 %, now none; events
per match 4.2 / 3.1 / 2.9, now 5.4 / 4.3 / 4.4. The first knockout still tends to come first (median 4.6 s on Normal).

Bumpers, 30 to 40 bot matches each. Without them the first knockout came after 6 to 7 s (median, Normal and Hard), before the first event at 9 s,
and only 27 % of the matches reached that event without one. With them it comes after 15 / 17 / 10 s (Easy / Normal / Hard) and 73 / 83 / 63 % of the
matches reach the event complete; lives lost before it fell from 1.2 to 0.3 / 0.2 / 0.5. Keeping them up until gravity really changes was tried
and dropped: the first knockout then took 20 s. The black hole shows up in two of three matches; about one life is lost while it is there.

Messages, 40 bot matches per difficulty: a roof and a gravity warning used to come within 2.5 s of each other in 28 (Normal) and 29 (Hard) of them, now in none.
The bumper first left 0.8 s before the first warning, without a sign. That was too early: over seeds 1000 to 1039 somebody was knocked out within ten
seconds in 23 of 40 matches on Normal. Now it leaks visibly for 1.4 s, still bouncing, and gives out 0.2 s before the warning: 17 / 17 / 20 of 40 (Easy /
Normal / Hard, before 19 / 23 / 25), median first knockout on Normal 14.7 s instead of 9.1 s. The announcement takes 38 % of the screen width instead of 63 %. Three or
more texts at once: 5 % of a match instead of 11 %; four at once no longer happened in 8 matches.

Hints at the edge. Version 1.2 assumed that the player would steer home by themselves: at 3 m "E" alone never worked, at 2.4 m only together with a
direction. It also changed from E to SHIFT after a single frame at 1.6 m. Now at 1.6 m E alone saves, at 2.4 m "STEER BACK" comes first and then E, at 3 m
a dash with its direction. In 10 bot matches on Normal, seen by all four, 68 of 76 "grab the edge" hints (89 %) could be obeyed in time without changing
direction; the others got hit or met a change of gravity.

Slow computers. Chromium without a graphics card, 1600 x 900, quality "high": before, 2.6 FPS and the match at 21 % of its speed for as long as it was
measured (30 s), because frames longer than a quarter of a second were ignored. Now light mode after about a second, 12.3 FPS, match speed 99 %.
To measure another computer: play three matches, press F3, "copy measurements".

Own punches online at 160 ms ping with 0 to 30 ms jitter, 12 matches with two players (seeds 3 to 14): of 428 shown, 106 (25 %) were not real, about
half of them the same swing shown twice. Now 57 of 410 (14 %), none twice. The rest cannot be known in time: mostly somebody else hit first. The price:
12 % of the real ones appear about a quarter of a second late (before 5 %). Knockouts and endings were always right. A real match with clients
at 13 FPS lost much of their input (592 commands late); in the same conditions, simulated, 7.6 % of the ticks were without input, now 0.4 %.

Bots. "Walk to the middle, quick punch five times a second" used to win 43 of 80 matches on Normal, more than twice a fair share, and wins 20 of 80 now; on Hard 9 of
40, on Easy 28 of 40. Wins of the personalities on Hard over 120 matches with rotating places: before ZIP 46, BUBBLE 38, BONK 19, BRUISER 17; now 36, 31, 30,
23. On Normal 34, 33, 27, 26. The place itself makes no difference (32, 32, 33, 23 before, 35, 29, 24, 32 now), so nothing had to change there. The share of
matches with a knockout in the first ten seconds is the same (43 and 44 %).

Glove and punch, 24 cases (four toys, light and heavy, three distances): the picture froze 3 to 7 frames before the glove arrived, 12 to 62 cm away from the
body. Now it touches in the same frame in 21 cases, in the others it is at most 6 cm away.

Warnings against other sounds, level in their own frequency bands: gravity warning over a falling roof 9 dB better (-2 to +7 dB), over a knockout with a heavy
punch 28 instead of 19 dB. Measured on the synthesised signal; nobody has judged it by ear yet.

Final knockout, 90 bot matches: the point of no return was spotted in 68, never by mistake; the other 22 ended on the clock and
have no slow motion. On average it comes about a second before the knockout counts. With two left the fighters are about
17 % larger on screen, and both are completely visible in about 95 % of the frames.

Drama, 40 bot matches per difficulty (Easy / Normal / Hard), per match: 4.5 / 5.6 / 6.4 moments, of which revenge 1.9 / 1.9 / 2.4, double 1.1 / 1.2 / 1.3,
denied 0.4 / 1.2 / 1.3, not today 0.6 / 0.7 / 0.7, karma 0.4 / 0.4 / 0.6, betrayal 0.1 / 0.2 / 0.3. Two to three strips of the roof fall before the
match is decided. A flip happens about once a match and costs 0.3 to 0.5 lives. Knockouts per minute in the last 30 s: 7.2 / 9.9 / 11.8, over the
whole match 7.5 / 8.9 / 9.8. During a flip every toy is in the picture 94 to 97 % of the time. Bots start a rescue in every second match.

Per match, bots stumble 10 to 17 times, trip once or twice and hang from the edge 2 to 4 times; more than half of those climb back up.
A simple scripted player won 6 of the 8 Normal soak matches, so Normal should suit newcomers.

Online, the position a player sees for their own character was within these distances of the server's version 95 % of the
time: about 1 cm at 30 ms ping, 6 cm at 80 ms, 32 cm at 160 ms and 0.8 m at 280 ms. Up to 160 ms should feel fine; 280 ms is playable
but visibly corrects itself. Client cost is 0.5 to 1.1 ms per frame (median), server cost 0.15 to 0.2 ms per tick, traffic about 52 KB/s down.

Found and fixed along the way: a WASM borrow error from changing bodies inside a physics query, matches that ended
after 34 s on average, a CSS clash that hid HUD portraits, a facing arrow that pointed backwards.
Online: a clock that ran away while a tab was in the background, a client that never recovered after a long server pause,
a character name that slipped past validation, a closing handshake the server left unanswered, invite links that were ignored.

## Needs verification by a person

- **Frame rate on real hardware.** There was no GPU here, so 60 FPS is a target, not a measurement. The F3 panel shows it.
- **The new city on a real graphics card.** In software rendering a frame costs about 20 % more than before on High and the same on
  Low. Resolution adapts by itself if a machine cannot keep up.
- **The camera that follows a fall.** It can be too much for people prone to motion sickness; switching off Camera shake and zoom disables it, together with the zooms on punches and throws. The closer camera for the last two, the slow motion and the look down at the final knockout stay.
- **The rate of accidents.** Tripping, stumbling and grip times were tuned with bots, who never sprint. People do.
- **Feel and fun.** Values were tuned from measurements and screenshots; nobody has hand-played it yet.
- **How it sounds.** Levels were checked numerically, not by ear.
- **Online play over the real internet.** Ping, packet loss and Cloudflare's scheduling were simulated or absent here.
- **The free Cloudflare plan's CPU allowance.** The server needs about 1 % of a core per match, but only a deployment shows how
  the free plan treats it.
- Firefox, Safari and Edge, high-refresh monitors, long sessions.

## Career mode (1.7.0)

Checked by program, not yet by hand:

- The online roof did not change: 240 matches recorded with 1.4.0 replay event for event; four views of roof and city are identical
  pixel by pixel except for the flicker of the billboard and birds, which are random.
- Balance with a normal bot in the player's seat, 60 matches each: Car Park 78 % won, 47 s, first fall after 31 s; Grand Hotel 62 %, 67 s, 15 s;
  Movie Palace 47 %, 61 s, 10 s; Head Office with the boss 30 %, 68 s, 10 s. Over 80 matches each: Sky Site 49 %, 59 s, 16 s; Mad Lab 40 %, 80 s, 11 s; SquadPlayz HQ with the big boss 20 %, 85 s, 10 s. An easy bot wins 48 %, 10 %, 5 %, 8 %, 15 %, 13 % and 3 % (40 matches each, 60 in the office). What real beginners do is not known yet.
- Online, PLAY and the first three buildings did not change with 1.6.0 (64 matches of 1.5.0 replay event for event), nor with the office in 1.7.0 (72 matches of 1.6.0).
- Every star of every building can be won. Going up and down all seven buildings five times, with a boss fight each time, leaves nothing behind on the GPU.
- Career screens fit eleven window sizes from 390 x 760 to 1920 x 1080.

## Known limitations

- Career progress lives in one browser. It does not follow the player to another device.

- Rooms are private; there is no matchmaking, chat or account system.
- Lost connections return to their seat only from the same browser tab.
- A room runs in one place, near whoever opened it. Friends on another continent get a higher ping.
- Updating the server interrupts running matches; players return to the lobby.
- Desktop with a keyboard only. Touch devices get a notice.
- The JavaScript bundle is 5.1 MB (1.9 MB gzipped), nearly all of it the Rapier WebAssembly module.
- Limbs are physical chains in the picture only. They react to hits, gravity and the roof, but do not hit anybody and do not touch other
  characters. That keeps online matches exact and cheap.
- Bots steer around obstacles locally; there is no path-finding, which this open arena does not need.
- Determinism was checked on one machine and engine, not across browsers.
- The logo and icon were cut from the supplied brand image (1353 px wide). Ship a vector version if you have one.

## Recommended next steps

1. Hand-play with 3 to 5 people and adjust `src/config.js` through the F3 sliders.
2. Measure on a low-end laptop. If needed, lower character mesh density first (383k triangles including shadows and ink).
3. Commission or compose a soundtrack and connect it to `AudioSystem.playMusic()`.
4. Add gamepad support, then local versus: `MatchHost` already accepts any mix of slots.
5. Deploy, play online with friends in different places, and adjust smoothing in `src/net/Predictor.js` if needed.
6. CrazyGames SDK integration and a smaller physics build before portal submission.
