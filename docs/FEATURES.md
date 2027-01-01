# Implemented features

**Gameplay**
- [x] Dynamic Rapier capsules driven by bounded impulses and active balance; no position writes during play
- [x] Acceleration, friction, air control, leaning, jump anticipation, landing squash, coyote time, jump buffer
- [x] Stagger, physical tumbling, rolling, recovery, air recovery
- [x] Light punch with three-hit combo, heavy punch, grab (physics joint), struggle, throw, block, perfect block, guard break, dash, sprint
- [x] Spatial hit detection, one hit per target per swing, stagger immunity after a stun
- [x] Thrown characters bowl over others
- [x] Stumbling after solid hits, tripping over cones, crates, barrels, kerbs and people when sprinting or off balance
- [x] Teetering on the brink, flapping over the void, hanging from the edge by two hands or one, climbing back
- [x] Falling too fast for that: E stretches an arm out, once per fall, for about a third of a second
- [x] Whoever stands above decides: pry one hand loose, kick, or pull up. Pulling restores balance for both. Shaky helpers, and everybody under
  heavy gravity, go over; the one below can drag the helper down and climb up instead; a push from behind ends it for both
- [x] Balance meter that scales knockback and stagger, with regeneration
- [x] Bumpers: an inflatable ring around the roof bounces everybody back until just before the first gravity warning (5 to 7 s). It blinks, sags and hisses for 1.4 s before it gives out. A jump clears it
- [x] Six gravity events (low, heavy, side, pulse, flip, black hole) with warnings, floor telegraphs, smooth return. Low gravity always opens after 8 to 10 s
  with a 3 s warning; the others follow every 12 to 18 s with 2.5 s
- [x] Gravity flip: 1.4 s of warning, then everybody and everything loose floats up for about three seconds and has to come down on the roof
  again. It also lifts those who had just fallen
- [x] Knockout credit, 3 lives, 2 s respawn, 1.5 s protection, safe spawn choice
- [x] Black hole: opens near the middle and wanders off over one of the edges within 5.5 to 7 s, on a route the floor shows beforehand. It drags
  along whoever does not walk away, digging in helps, and it eats cones, crates and barrels for a while
- [x] 90 s matches, all tie-breaks, sudden death on a tilting roof
- [x] Crumbling roof: from 32 s before the end (or 40 s into the match once two are left) one side after another cracks for 2.4 s and falls, from
  18 x 14 m to 12 x 8.4 m. Everything that stood there goes along, broken edges can be held like the old ones
- [x] The match remembers: REVENGE!, DOUBLE KO!, BETRAYAL!, DENIED!, NOT TODAY! and KARMA! are detected from what happened between the same
  toys before, chained when they touch, and told again in the results
- [x] Three bot personalities, plus a fourth ("chaotic") for Bonk when you pick someone else; three difficulty levels
- [x] Bots notice habits: whoever only throws quick punches meets heavy ones from just outside their reach. Easy bots rarely notice

**Online**
- [x] Private rooms with a five-letter code and an invite link, up to four players, bots in free seats
- [x] Lobby: names, unique characters, host sets bot difficulty and starts, host role moves on when the host leaves
- [x] Authoritative server; clients send inputs only
- [x] Prediction, reconciliation and smoothing, so your own character reacts at once
- [x] Bot takes over for a lost player; reconnecting returns the seat, also in the middle of a match
- [x] Results, back to the room, rematch
- [x] READY for another one: possible as soon as you are out, with the time left on the clock and how many have said yes. When everybody has, the
  next match starts by itself after three seconds; the host can still start earlier
- [x] Every punch has a name (attacker, target, tick at which the swing began), so none is shown twice. Uncertain heavy ones wait for the server
- [x] Clients that draw slowly run further ahead, so that their input arrives in time
- [x] Name tags, ping display, notices for connection problems
- [x] After every online match the server logs one technical summary (version, length, events, knockouts, stalls, late inputs; ping, frame rate, light
  mode, false and late hits of each player; how many stayed, were ready early, played the previous match too). No names, room codes or addresses
- [x] Limits: input validation, message flood protection, origin check, ten new rooms a minute per address

**Physical comedy**
- [x] Partial active ragdoll: the torso is the rigid body of the simulation, every arm and leg is its own two-part physical chain with muscles
- [x] Muscle strength depends on the state, and drops in the limbs closest to a hit; loose limbs collide with roof, kerbs and belly and follow sideways gravity
- [x] Soft body: fists leave craters that ripple, the upper body whips, eyes bulge, also during hit-stop
- [x] Six ways to say goodbye on the way down, individual poses for second, third and fourth place, a title for everybody in the results

**Presentation**
- [x] Four procedural characters with jointed, flexible limbs, springs, eight mouths, eyelids, brows, gaze
- [x] Four shapes that can be told apart in black: BONK a pear, BRUISER shoulders and huge gloves, BUBBLE a bouncy ball, ZIP long and lean. Looks only, the physical body is the same for everybody
- [x] Four ways to carry the weight: how deep they sink, how fast they straighten up, how hard they step, how they pull back after a punch
- [x] Contour in the player's colour around whatever hides them: toys, barrels, the stair house, the edge of the roof (`src/render/Contour.js`)
- [x] Gloves meet the body in the very frame in which the punch counts
- [x] Comic shader: tinted shadows, halftone, softbox highlight, rim light, ink outlines
- [x] City built from eight kinds of buildings on a real street grid, with painted, planted and flooded roofs
- [x] Streets 72 m below with moving traffic, crossings, lamps, trees and shop fronts
- [x] Lit windows that switch on and off, neon signs, aircraft warning lights, reflections of the sunset in glass
- [x] Aerial perspective shared by sky, skyline and streets; thin clouds between the roof and the street
- [x] Moving scenery: elevated train, helicopter, crane, Ferris wheel, blimp, birds above and below, steam, blowing paper
- [x] Roof with relief, cracks, worn markings, contact shade, puddles that mirror the sky, passing cloud shadows
- [x] Every match opens with a look over the edge; near an edge the camera shows more of the drop
- [x] Knocked-out characters fall all the way to the street, and the camera leans out after your own
- [x] Water tower, string lights and pennants, fans
- [x] A billboard with turning slats and five customers: SquadPlayz, Gravity Insurance, Lampra.io, Kavkaz Rally and Wobble Juice (`src/render/Billboard.js`); darker behind the menu
- [x] Portal edition (`npm run build:portal`): invented advertisers only, no other games or sites, "WITH FRIENDS" only if a server is given
- [x] Light mode: a computer that cannot keep up gets fewer pixels first, then fewer effects, and full detail again when it recovers. Time in a background
  tab does not count. The chosen setting stays; matches run at full speed down to 7.5 pictures a second
- [x] Version and commit in the menu, in F3, in the console next to every error, in the server's health check and log
- [x] Visual order: toys first, roof second, city last. All strengths in one place, `src/render/look.js`
- [x] Physics props: cones, crates, barrels
- [x] Shared arena camera with fixed heading, framing, restrained shake (can be disabled)
- [x] Big moments: a short lens snap on heavy punches, a zoom that follows strong throws (full strength for the player's own, weaker for everybody
  else's), a closer camera for the last two, half a second of slow motion on the final knockout, a victory dance of its own for every character
- [x] Falling slabs, bent steel and the neighbours' rooms behind the missing walls
- [x] One queue for all big words on the screen: small talk never covers something important
- [x] Visual hit-stop (36 ms light, 60 to 85 ms heavy) that never pauses the physics
- [x] Quiet HUD: list of controls in the first match only, then one contextual hint at a time that stops once learned; full stamina and dash bars hide
- [x] Hints at the edge come in two steps: an arrow next to the falling toy, the key that leads back and "STEER BACK!" (or "+ SHIFT dash back!"), and "E grab the edge!" only once the arm alone is enough. The game looks ahead with the keys as they are held right now; a skill counts as learned when it worked
- [x] One message at a time: roof and gravity never warn together, warnings go before stories, small talk and hints wait
- [x] Everything a player has to read is at least 11 px high, from 640 x 360 up. Score line sized by the window, names of twelve letters fit; below 1180 px the lives stand next to the balance, tall narrow windows get two rows
- [x] Menu, how to play, settings, character select, intro, countdown, HUD, pause, spectate, results, rematch
- [x] 54 synthesised sounds; master and effects volume; music bus with `playMusic()`

**Technical**
- [x] Fixed 1/60 s timestep with interpolation; deterministic for a given seed and inputs
- [x] Low, Medium and High graphics; adaptive resolution; pooled effects; instanced city, props and particles
- [x] F3 panel with live statistics, balancing sliders, event triggers, collider view

**Not in this version**
- [ ] Public matchmaking, accounts, chat, rankings
- [ ] Music, gamepad and touch controls, localisation

## Career mode

- [x] Seven buildings of 18, 42, 66, 90, 120, 160 and 220 m, each with its own roof, collision layout, rule, opponents and strength of bots
- [x] The city around them stands as high as it should; buildings already climbed are next door and further down
- [x] A boss on the fourth and the seventh: more lives, a quicker dash, and every fall tilts the floor or breaks a side off the roof
- [x] Three stars each: the win, a clean win, and something only this roof asks for. The third counts even if the match is lost
- [x] All three stars of a building earn a pair of gloves in its colours: other paint, the same punch. Offline only
- [x] Progress and the chosen gloves are kept in the browser
- [x] The last fall goes all the way to the street, with the height counting down
- [ ] More buildings. `src/career/buildings.js` takes them as data; a new look also needs an entry in `roofStyles.js`, `roofDecor.js` and `CareerBlock.js`
