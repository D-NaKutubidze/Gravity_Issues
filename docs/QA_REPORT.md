# QA report

Environment: Node 22 and headless Chromium with **software** WebGL (no GPU), Linux.

## Tested

| Area | How | Result |
| --- | --- | --- |
| Movement, jump, coyote time, buffer, stopping distance | `npm test` | Pass |
| Light combo, heavy timing, hit-once rule, stun-lock protection | `npm test` | Pass |
| Balance scaling and regeneration, block, perfect block, stamina | `npm test` | Pass |
| Grab joint, struggle, auto-release, directional throw, dash, air rescue | `npm test` | Pass |
| All gravity events, pulse falloff, warning and schedule rules (25 seeds) | `npm test` | Pass |
| Falling, credit, respawn, protection, win conditions, tie-breaks, sudden death | `npm test` | Pass |
| Determinism, network formats | `npm test` | Pass |
| Menus, settings, persistence, character select, pause, focus loss, resize, results, rematch | `e2e flow` | 29 of 29 |
| Real keyboard and mouse events for every action, F3 panel | `e2e input` | 23 of 23 |
| 8 full matches in one page: all end, GPU objects constant, JS heap 43.3 to 43.8 MB | `e2e soak` | Pass |
| All 32 sounds rendered: audible, no clipping, heavy louder than light | `e2e audio` | Pass |
| CPU cost: median 0.5 ms, 99th percentile 2.2 ms per frame; 196 draw calls | `e2e perf` | Pass |
| Production build served from a sub-folder: no errors, no requests during play | Scripted run | Pass |
| Bot-only matches: 24 per difficulty, every one finished, no unstable physics samples | `sim:matches` | Pass |

Average bot-only match length: 78 s on Easy, 59 s on Normal, 50 s on Hard, with roughly 10 knockouts (it varies a few seconds between runs).
A simple scripted player won 6 of the 8 Normal soak matches, so Normal should suit newcomers.

Found and fixed along the way: a WASM borrow error from changing bodies inside a physics query, matches that ended
after 34 s on average, a CSS clash that hid HUD portraits, a facing arrow that pointed backwards.

## Needs verification by a person

- **Frame rate on real hardware.** There was no GPU here, so 60 FPS is a target, not a measurement. The F3 panel shows it.
- **Feel and fun.** Values were tuned from measurements and screenshots; nobody has hand-played it yet.
- **How it sounds.** Levels were checked numerically, not by ear.
- Firefox, Safari and Edge, high-refresh monitors, long sessions.

## Known limitations

- Desktop with a keyboard only. Touch devices get a notice.
- The JavaScript bundle is 5.1 MB (1.9 MB gzipped), nearly all of it the Rapier WebAssembly module.
- Limbs are procedural springs on a single physical body per character, not separate ragdoll bodies.
- Bots steer around obstacles locally; there is no path-finding, which this open arena does not need.
- Determinism was checked on one machine and engine, not across browsers.
- The logo and icon were cut from the supplied brand image (1353 px wide). Ship a vector version if you have one.

## Recommended next steps

1. Hand-play with 3 to 5 people and adjust `src/config.js` through the F3 sliders.
2. Measure on a low-end laptop. If needed, lower character mesh density first (383k triangles including shadows and ink).
3. Commission or compose a soundtrack and connect it to `AudioSystem.playMusic()`.
4. Add gamepad support, then local versus: `MatchHost` already accepts any mix of slots.
5. Online: run `MatchHost` in Node or a Cloudflare Durable Object, feed it `decodeCommand()`, broadcast `encodeSnapshot()`,
   then add interpolation and prediction on the client.
6. CrazyGames SDK integration and a smaller physics build before portal submission.
