# Controls

| Action | Keys | Notes |
| --- | --- | --- |
| Move | WASD or arrows | Relative to the camera |
| Jump | SPACE | 120 ms buffer, 100 ms coyote time |
| Light punch | Left mouse or J | Three in a row ends in a launcher |
| Heavy punch | Right mouse or K | 0.35 s windup, long recovery on a miss |
| Grab / throw | E, then E again | Direction comes from movement, else the mouse, else facing. Punch buttons also throw |
| Dash / sprint | SHIFT | Hold after the dash to sprint at 9 m/s (drains stamina, and sprinting feet trip over things). Works once per cooldown in the air |
| Block | Q (hold) | Within 0.3 s of the hit it is a perfect block and stuns the attacker. Grabs beat it |
| Hang on | Automatic, or E | Slow falls end at the edge by themselves. On a fast one, E stretches an arm out once: too early or too late is wasted. SPACE climbs up, movement keys shimmy along. The grip lasts 1.5 to 3.4 s, depending on balance, and less by one hand |
| Pry a hand loose | Light punch above somebody hanging | The second one ends it. After 1.3 s the hand is back. Counts as your knockout |
| Kick somebody off | Heavy punch above somebody hanging | Ends it at once. Missing carries you forward |
| Pull somebody up | E above somebody hanging | Takes about a second. The bar shows how long you can still hold them; E again lets go. With little balance, or under heavy gravity, you go over |
| Being pulled up | SPACE, or a punch | SPACE helps. Punches drag the helper over the edge. The match will remember |
| Flap | SPACE while over the void | Three tiny lifts per fall |
| Dig in | Q (hold) | Against sideways gravity and the black hole |
| Escape a grab | Mash any action | Harder at low balance |
| Pause | ESC | Also pauses when the window loses focus. Online it opens the menu, but the match goes on |
| Skip intro | SPACE or ENTER | Offline only |
| Restart | R | In `npm run dev`, with the F3 panel open, or once you are out. Offline only |
| Look up controls | ESC, then CONTROLS | The list on screen appears in the very first match only. Later, single hints show up when they help, until you have done it a few times. Settings: Hints in a match |
| Developer panel | F3 | Online it shows ping and prediction instead of the balancing sliders |

Mouse: attacks go towards the cursor's point on the roof, with light target assistance.
Using J or K switches aiming back to the movement direction until the mouse moves again.

R sits next to E, so in production it does nothing during a live match. The pause menu has a Restart button.
