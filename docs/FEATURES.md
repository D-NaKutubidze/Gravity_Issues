# Implemented features

**Gameplay**
- [x] Dynamic Rapier capsules driven by bounded impulses and active balance; no position writes during play
- [x] Acceleration, friction, air control, leaning, jump anticipation, landing squash, coyote time, jump buffer
- [x] Stagger, physical tumbling, rolling, recovery, air recovery
- [x] Light punch with three-hit combo, heavy punch, grab (physics joint), struggle, throw, block, perfect block, guard break, dash, sprint
- [x] Spatial hit detection, one hit per target per swing, stagger immunity after a stun
- [x] Thrown characters bowl over others
- [x] Balance meter that scales knockback and stagger, with regeneration
- [x] Four gravity events (low, heavy, side, pulse) with 3 s warnings, floor telegraphs, smooth return
- [x] Knockout credit, 3 lives, 2 s respawn, 1.5 s protection, safe spawn choice
- [x] 90 s matches, all tie-breaks, sudden death on a tilting roof
- [x] Three bot personalities, plus a fourth ("chaotic") for Bonk when you pick someone else; three difficulty levels

**Online**
- [x] Private rooms with a five-letter code and an invite link, up to four players, bots in free seats
- [x] Lobby: names, unique characters, host sets bot difficulty and starts, host role moves on when the host leaves
- [x] Authoritative server; clients send inputs only
- [x] Prediction, reconciliation and smoothing, so your own character reacts at once
- [x] Bot takes over for a lost player; reconnecting returns the seat, also in the middle of a match
- [x] Results, back to the room, rematch
- [x] Name tags, ping display, notices for connection problems
- [x] Limits: input validation, message flood protection, origin check, ten new rooms a minute per address

**Presentation**
- [x] Four procedural characters with jointed, flexible limbs, springs, eight mouths, eyelids, brows, gaze
- [x] Comic shader: tinted shadows, halftone, softbox highlight, rim light, ink outlines
- [x] Sunset rooftop, neighbouring roofs, water tower, SquadPlayz billboard, layered city, birds, blimp, fans
- [x] Physics props: cones, crates, barrels
- [x] Shared arena camera with fixed heading, framing, restrained shake (can be disabled)
- [x] Visual hit-stop (36 ms light, 60 to 85 ms heavy) that never pauses the physics
- [x] Menu, how to play, settings, character select, intro, countdown, HUD, pause, spectate, results, rematch
- [x] 32 synthesised sounds; master and effects volume; music bus with `playMusic()`

**Technical**
- [x] Fixed 1/60 s timestep with interpolation; deterministic for a given seed and inputs
- [x] Low, Medium and High graphics; adaptive resolution; pooled effects; instanced city, props and particles
- [x] F3 panel with live statistics, balancing sliders, event triggers, collider view

**Not in this version**
- [ ] Public matchmaking, accounts, chat, rankings
- [ ] Music, gamepad and touch controls, localisation
