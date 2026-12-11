# ONE WRONG MOVE v1.1: secret event "UC2 — EXAM CENTER"

This update adds an optional hidden event to the existing game. It does not
rewrite the game. It uses the same architecture: Three.js r170 from the CDN,
ES modules, no build step and no new dependencies.

Copies of every original file I changed are in `backup-v1.0/`, so you can
compare them or restore them.

---

## 1. How it plays

| Step | What happens |
| --- | --- |
| Discovery | At the start of every run, a roll (40 %) decides whether a sealed doorway exists in that run. It never re-rolls on respawn. The doorway stands near the end of each stage, off the critical path. It has a dot-matrix LED sign reading **UC2 — EXAM CENTER**, blue and violet light strips, chevrons on the floor and a soft positional "air" hum, so you can find it by ear. The door slides open as you approach (servo, hiss and latch sounds). |
| Entry | Step into the doorway. A short fade with an airlock sound takes you into the exam hall. |
| Warm-up | Take a ball at the dispenser (**E**). You get 2 practice throws at ALGEBRA, and they are not graded. |
| Exam | Six modules, one after another: **ALGEBRA, SYS2, ANALYSE, ALGO, POO, GL**. Only the active target stands upright. The others are folded back and dimmed, so you always know what to aim at. Each module gets **4 throws**. After the first pick-up, a new ball comes back to your hand automatically. |
| Throwing | Hold the left mouse button to charge (0.8 s to full power, with a ring around the crosshair), then release. The ball leaves your view toward the crosshair and drops with gravity. Reading the arc is the skill. |
| Grading | The rings score **5 / 4 / 3 / 2**, and a miss scores 0. Touching a ring line counts, as in darts. Grade = sum of 4 throws, **out of 20**. **PASS if above 10/20.** The HUD shows your live grade, how many points you still need, and when a pass is secured or no longer possible. |
| Results | **SEMESTER RESULTS** transcript: each module with its grade, a bar and a PASS/FAIL chip, then the total out of 120, the average, the passed and failed counts, and the verdict: **SEMESTER VALIDATED!** if all six are above 10, otherwise **SEMESTER NOT VALIDATED**. The grades are revealed one by one. You can choose *Return to the course* or *Retake exam*. |
| Exit | You can also leave at any time through the EXIT door (**E**, pressed twice if an attempt is in progress). |

### Targets (each has its own colour, glyph and motion)

| Module | Glyph | Distance from the line | Motion (deterministic) |
| --- | --- | --- | --- |
| ALGEBRA | x² + y² | ~8 m | static |
| SYS2 | >_ kernel | ~11 m | static |
| ANALYSE | ∫ f(x) dx | ~12 m | slides ±2.4 m (4.4 s) |
| ALGO | O(n log n) | ~15 m | rises/falls ±0.8 m (3.4 s) |
| POO | class {} | ~16.5 m | slides ±2.0 m (3.6 s) |
| GL | UML ◇ | ~19 m | figure-eight ±2.3 × ±0.55 m (5.6 s) |

The only random element is whether the door exists in a given run. Each
target moves as a pure function of that module's own clock, and each grade
comes only from where your balls land.

### Integration with the original game

- **The stage is frozen while you're inside.** The stage clock, run timer,
  traps, Stage 6 deploy window and Stage 4/6 data flood all stop. You come
  back out in front of the door with everything exactly as you left it, so
  medal times are never affected.
- Once you submit an exam, the door seals for the rest of that run. Its
  status LED turns magenta. A retake is available from the results screen.
- Pause works normally inside the room. *Restart from checkpoint*,
  *Restart stage* and *Quit to title* all leave the room cleanly.
- **R** inside the room puts you back at the room's start spot.
- **No music.** Every new sound is filtered noise in the existing procedural
  Web Audio engine. The game still uses no oscillators, so it cannot play
  notes or jingles.
- **Brand.** The design uses the official colours (#0310FF / #6D0ACB /
  #D317DB / #0A0A12 / #F2F2F7), Montserrat and JetBrains Mono, and the
  Start Coding Club logo on the LED sign and on the hall banners.

---

## 2. Files

### New files (`src/exam/`)

| File | Purpose |
| --- | --- |
| `examConfig.js` | All tuning in one place: appearance chance, throws, rings, pass mark, ball physics, and the six module definitions. |
| `examEntrance.js` | The hidden doorway: monolith, LED sign, sliding doors, chevrons, light, colliders, trigger and positional hum. Built once and moved into each stage. |
| `examRoom.js` | The exam hall: architecture merged per material, colliders, glass exam line, desks, dispenser, big live screen, two fixed lights and the targets. |
| `examTargets.js` | One module target: pole, hinge, disc with scoring rings, LED ring, placard, raise/fold animation, hit flash and wobble. |
| `throwSystem.js` | Held ball view model plus a fixed pool of thrown balls, simulated on the game's 120 Hz step (swept face test, sphere-vs-box bounces). |
| `examTextures.js` | Canvas textures: LED dot-matrix sign, portal corridor, target faces drawn to the exact scoring radii, placards, live screen and ball skin. |
| `examUI.js` | Exam HUD, prompts, charge ring, banners, pooled score pop-ups, fade and the SEMESTER RESULTS screen. |
| `examController.js` | Orchestration: run roll, transitions, freezing and restoring the stage, the session state machine, grading, save and debug toggle. |
| `CHANGES-UC2.md` | This document. |
| `backup-v1.0/` | Original copies of every modified file. |

### Modified files

| File | Change |
| --- | --- |
| `src/main.js` | Creates the controller after materials are built. Places the door on level load and rolls it in `resetRun()`. The fixed step skips the stage while inside (`tickExam`). Player FX are moved to a shared `playerFx()`. Adds the results / return / retake states. Respawn and quit leave the room cleanly. The flood gauge and deploy timer are hidden inside. |
| `src/input.js` | Adds `interact` (E) and `fire` (left mouse, as the pseudo key `Mouse0`, using the existing held/consume API). |
| `src/audio.js` | Adds noise-only effects: door, airlock, pick-up, throw, bounce, target hit, score ticks, miss, module result and final verdict, plus an `exam` positional loop. |
| `src/save.js` | Adds the separate key `owm.exam.v1` (attempts, best total, validated count, last grades). "Reset progress" also clears it. |
| `src/ui.js` | Adds two button actions (`exam-return`, `exam-retake`). |
| `src/debug.js` | **F1 → U** forces the door on or off for testing and demos. |
| `src/levels/level1-6.js` | One `exam: { pos, yaw, pad? }` line each. This is the door placement, plus a small annex floor on stages 3, 4 and 6. |
| `index.html` | Exam HUD, results screen and fade overlay. The footer now says v1.1. |
| `style.css` | Exam HUD, prompt, charge ring, banners, pop-ups and results screen, all in the existing design language. |
| `README.md` | Documents the secret event, the new controls and how to run the game on macOS/Linux. |

No original file was removed. The folder structure is unchanged.

---

## 3. Performance design

- **Zero cost until found.** The room is built only on first discovery,
  behind the black fade, and then reused for the session. The doorway is
  about 25 small meshes, built once.
- **No shader-recompile hitches while playing.** The door's point light is
  never added or removed. It is only dimmed to 0, so the scene's light count
  stays the same whether the door exists or not. The room's two lights are
  fixed, and shaders are precompiled during the fade.
- **The stage is hidden while you're inside**, so it costs nothing to draw or
  simulate.
- Static room architecture is **merged per material** (BufferGeometryUtils).
  Geometries are shared between targets.
- Thrown balls come from a **fixed pool**, and score pop-ups are pooled DOM
  nodes. Nothing is allocated per frame or per throw.
- HUD, placards and the big screen update **on events only**. The only
  per-frame DOM write is one CSS variable while charging.
- The **Low** graphics setting turns target shadows off. The existing
  pixel-ratio and shadow-map settings apply as before.

---

## 4. Test report

Everything below ran on the actual game in **headless Google Chrome**, using
SwiftShader as a software WebGL GPU. The tests were scripted with Playwright,
drove the real game loop, and used simulated keys and mouse for movement and
throws.

| Area | Result |
| --- | --- |
| Boot, title screen, all 6 stages + test chamber load | ✅ zero console errors |
| Movement, jump, checkpoints (all, in order), abyss death → respawn at the correct checkpoint, R respawn, stage completion → save, Stage 6 → win screen | ✅ all 7 stages |
| Door appearance rate (4000 rolls, configured 40 %) | ✅ 41.1 % |
| Door placement in every stage: visible, not blocked, not blocking the route | ✅ screenshots of each. *Bug found and fixed:* in stages 3, 5 and 6 a checkpoint pillar stood in front of the door, so those doors were moved. |
| Walking in with real W-key movement, in all 6 stages | ✅ enters in 1 s from 6 m |
| Leaving with E at the exit door, in all 6 stages | ✅ back in front of the door, stage visible, state = playing |
| Stage frozen while inside (2 full exams + retake) | ✅ run timer and stage clock unchanged |
| Pick-up, held ball, charge ring, throw, bounce, auto-reload | ✅ |
| **Grading accuracy:** an aim solver throws with deliberate offsets per module (including leading the moving targets) | ✅ offsets → `[20,16,12,20,8,20]` = 96/120, 5 passed, 1 failed, **NOT VALIDATED**. Dead-centre run → 120/120 **VALIDATED**. A third mix → `[20,20,16,20,20,16]` validated. Every ring value matched its expected score. |
| Results screen (both verdicts), Return, Retake (re-shows correctly), door seals after submitting | ✅ |
| Save: `owm.exam.v1` attempts, best and validated count; stage progress untouched | ✅ |
| Pause → Restart from checkpoint, and Pause → Quit to title, from inside the room | ✅ room exits, lighting/fog restored, door hidden on title |
| Memory: enter and leave 4 times | ✅ flat after the first visit: 66 geometries, 43 textures, 70 shader programs on every visit |
| Draw calls per frame (including post-processing passes) | Stage 1: **607** · exam room High: **119** (17.8 k triangles) · exam room Low: **95** (16.1 k triangles) |
| JS cost per 120 Hz physics tick (headless) | exam room ≈ **0.003 ms**, Stage 4 ≈ 0.022 ms |
| High ↔ Low graphics switch inside the room | ✅ shadow map 2048 ↔ 1024, target shadows on ↔ off |

### Known limitations (honest list)

- **I could not measure real frame rates.** The test machine has no GPU, so
  rendering was in software. The draw-call, triangle and tick numbers above
  are real, but please check the frame rate on your target machines, Low
  setting included. The AUTO quality mode still steps down by itself if
  needed.
- **Nobody has playtested the difficulty yet.** The grading logic is verified,
  but whether 4 throws per module and the speeds of the moving targets feel
  fair to real players is a tuning question. Every value is in
  `src/exam/examConfig.js` (throws, ring radii, pass mark, speeds, gravity,
  target motion).
- **I didn't hear the sounds.** The browser only starts audio after a real
  user gesture, so the headless tests ran with sound off. The new effects
  reuse the engine's existing noise building blocks.
- Tested in Chrome only, not Firefox or Safari. Pointer lock isn't available
  in headless mode, so the tests used the game's existing "mouse capture
  blocked" fallback. Normal pointer-lock play uses the same code paths.
- Simplifications: balls ignore target poles and the folded inactive
  targets, and a ball scores only on the front face of the active target.
- The first entry in a session builds the room behind the fade, which takes a
  short moment on slow PCs. Later entries are instant.

---

## 5. Running it

The run instructions are unchanged:

```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1      # Windows
```
```bash
python3 -m http.server 8080                              # any OS with Python 3
```

Then open <http://localhost:8080>. To show the event right away in a demo,
press **F1**, then **U** during a stage. The door appears at once and stays in
every run until you press **U** again.
