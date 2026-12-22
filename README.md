# Glitch Escape

A neon survival game about broken systems, redesigned around **accessibility, feedback and player-centered design**.

You play **Byte**, a little data ghost trapped in a collapsing system. Survive three phases (**Boot**, the **Storm** and a **Kernel Panic** boss), then fly into the exit portal. Every loss raises the system's *Corruption* and makes the next run harder. One escape resets it.

> Originally a Python `turtle`/`tkinter` class project ([`original/glitch_escape.py`](original/glitch_escape.py)). I rebuilt it as a browser game with HTML5 Canvas and plain JavaScript (no frameworks, no build step, no image or sound files), using human–computer interaction principles to guide each change.

---

## Play it

**Play in your browser: <https://akshitaaddepalli-3004.github.io/glitch-escape/>**

Or open `index.html` locally. To serve it:

```bash
python3 -m http.server 5173
```

then visit <http://localhost:5173>.

### Install it as an app
Glitch Escape is a Progressive Web App, so it can be installed for free with no app store. It gets its own icon, opens full screen and works offline.

- **iPhone and iPad:** open the link in Safari, tap **Share**, then **Add to Home Screen**.
- **Android:** open the link in Chrome and tap **Install game** on the menu (or **Install app** in Chrome's menu).
- **Windows, Mac, Chromebook:** open the link in Chrome or Edge and click **Install game** on the menu, or the install icon in the address bar. In Safari on a Mac, choose **File > Add to Dock**.

| Action | Default key | Notes |
|---|---|---|
| Move | `WASD` / arrow keys | On phones and tablets, the joystick on the left side |
| Shield | `Space` | Destroys what it touches. Shield right as you're hit for a **Perfect Parry**. |
| Dash | `Shift` | Short burst; Byte can't be hurt mid-dash |
| Data bomb | `E` | Charged by 10 shards dropped by destroyed glitches |
| Pause · Restart · Mute | `P` · `R` · `M` | The game also auto-pauses when you switch away |

Shield, Dash and Data bomb can be **remapped** in Settings.

---

## How a run works

| Time | Phase | What happens |
|---|---|---|
| 0–30 s | **Boot** | Warm-up with the difficulty's basic enemies |
| 30–60 s | **Storm** | One hazard event every 10 s, in random order: **Firewall** (a sweeping laser wall with a safe gap), **Blackout** (vision shrinks to a circle) and **Packet Rain** |
| 60–90 s | **Kernel Panic** | The **Kernel** boss: fires rings of packets after a visible charge-up, and splits off Splitters when you shield it |
| 90 s + | **Escape** | An exit portal opens far away. An arrow points to it, and the escape bonus shrinks the longer you take. |

**Enemies** (each has its own shape *and* color): Static, Seeker, Orbiter, Dasher, Splitter, Nest, Mimic and the Kernel. Each difficulty has its own cast: Easy uses only the three most readable enemies and has wider Firewall gaps, while Hard brings in Nests and Mimics.

**Replay value:**
- **Modifiers** (Overclocked, Swarm, Offline, Glass Core, Dim Signal): opt-in challenges, each with a score bonus.
- **Daily challenge:** a seeded run with the same layout and modifiers for every player that day. It is scored separately and never affects corruption.
- **12 achievements**, which unlock **6 colors for Byte** in the Hangar.

---

## What changed, and why

### 1. A character, not an arrow
The original player was a turtle-graphics arrow. Byte is a data ghost with a face, and that face does UX work:
- **The halo is the shield-ready light** (gold = ready, grey = recharging, bright = active), so the most important cooldown sits right where the player is looking.
- **Expressions report state:** determined while shielded, hurt after a hit, worried at 1 integrity, happy after a parry or power-up.
- The eyes look where you're moving, the body leans into turns, the halo tilts on a spring, and data wisps stream out behind, so movement *feels* responsive.
- The hitbox is slightly smaller than the body, so close calls feel fair.

*Principles: feedback at the locus of attention, emotional design, perceived responsiveness.*

### 2. Onboarding: learn by doing, not by reading
A **5-step interactive tutorial** (move, shield, dash, power-up, dodge a Dasher) runs the first time you press Play. Each step waits until you actually do it. Training does no damage. Players who already know the game can **skip training** from the menu or from inside the tutorial, and can replay it any time from "How to play".

*Principles: recognition over recall, learnability, user control and freedom.*

### 3. Every threat is telegraphed
- **Dashers** flash an orange warning line and crosshair for at least 0.75 s before they charge.
- **Storm events** get a 2.2 s warning, with a banner, a sound and a preview on the field. Firewall shows a ghost wall plus a green safe lane; Packet Rain marks the top edge.
- **The Kernel** shows a shrinking orange ring before each volley.
- **Spawns** flicker in for about 0.9 s and never appear right next to the player.
- During a hazard event, fewer enemies spawn, so the difficulty doesn't stack unfairly.
- During a Blackout, glitch outlines stay faintly visible.

*Principles: error prevention, predictability, fairness.*

### 4. Redundant coding
Every enemy, event and power-up has a **unique shape** as well as a color, and the HUD meters pair a color with a text label (READY / 2.4s / ACTIVE). Color is never the only cue (WCAG 1.4.1).

### 5. Visibility of system status
- The HUD shows integrity pips, a phase timeline with markers at 30 s and 60 s, a boss HP bar, event banners with countdown bars, and Shield, Dash and Bomb meters that show their current key.
- Pressing an ability that isn't ready gives clear **"denied" feedback** (sound, red flash, shaking meter) instead of silently doing nothing.

*Principles: visibility of system status (Nielsen #1).*

### 6. Accessibility and assist settings
| Setting | Purpose |
|---|---|
| Reduce motion | Turns off shake, flashes, slow-motion and distortion. **Defaults to the OS `prefers-reduced-motion` setting.** |
| Color-blind safe palette | Okabe–Ito palette |
| High contrast | White outlines on pure black, with no glow |
| Game speed (50–100%) | More reaction time. Scores record the speed. |
| **Remappable keys** | Rebind Shield, Dash and Bomb. Reserved keys are rejected with an explanation, and a clashing key swaps instead of leaving an action unbound. |
| **Auto-dash** | Byte dodges on its own when a hit is imminent, for players who find pressing several keys at once hard |
| **Blackout events** | Turn off the vision-limiting event (it becomes a Firewall) |
| Adaptive difficulty | Eases off after repeated hits and ramps up when you're cruising. It's always disclosed. |

Also included: screen-reader announcements (`aria-live`) for hits, warnings, phases and achievements; full keyboard navigation; WAI-ARIA tabs and radio groups in the menu; a focus-trapped settings dialog; and auto-pause on blur.

### 7. Skill expression without punishing new players
- **Perfect Parry:** a well-timed shield almost instantly recharges it. Skilled players get a reward, and new players lose nothing.
- **Dash with i-frames** for active dodging.
- **Close-call combos** reward brushing past glitches.
- **Shards → Data bomb**, a comeback tool earned by playing aggressively.
- **Modifiers** are opt-in, so experts can raise the stakes while the default stays approachable.

### 8. Run report: feedback that helps players improve
Real telemetry, not estimates:
- **Stat cards:** phase reached, Kernel result, hits, parries, dashes, shards and bombs, power-up collection rate, modifiers, and the corruption change.
- **Timeline chart** with phase bands, storm-event windows, hit markers and power-up dots.
- **Coaching tips** based on what actually hurt you (for example, "The Firewall caught you. Line up with the green gap during the warning.").
- **Achievements earned this run.**
- An optional plain-text download of the report.

### 9. Built for phones and tablets
- **Joystick left, buttons right:** the standard layout from console controllers and most mobile games, so each thumb has one job and neither covers Byte. A Swap sides setting flips them.
- **A forgiving joystick:** it stays in its corner so players build muscle memory, but it reacts to a wide area around it, so a thumb that lands a little outside the ring still steers. Players who want the stick to appear wherever their thumb lands can pick a floating joystick, and the original follow-finger mode is still there.
- **Buttons that show their own cooldowns:** Shield, Dash and Bomb fill up like a ring while they recharge, so you never have to look away to the bottom bar. On touch screens the keyboard hints and duplicate meters are hidden.
- **Thumb-sized targets:** the buttons stay well above the 44-point minimum on small phones, with Bigger buttons and Interface size settings.
- **Zoomed in on phones:** a phone screen is small, so its playing field is zoomed in about 30%. Byte, the glitches and the hazards are bigger, while the HUD and buttons stay compact. Speeds and the number of glitches scale with the field, so the game plays the same.
- **Uses the whole screen:** on touch screens the playing field takes the screen's shape instead of leaving black bars. It grows sideways on phones (wider than 16:9) and downward on iPads (taller than 16:9), so Byte and the glitches keep their size and there is just more room. The HUD and buttons stay clear of the notch.
- **Fits any screen:** the 16:9 stage follows the real visible height of the phone (`100dvh`), stays clear of notches and the home bar, and scales the HUD, menus and buttons up on phones and tablets so everything stays readable. Menus scroll instead of getting cut off.
- **Menus in any orientation, runs in landscape:** the menu, settings and run report fill the screen even when the device is upright, so nobody is turned away on the first screen. Starting a run upright shows a "turn your device" screen, and the run begins the moment the device is turned. Turning upright mid-run pauses it.
- **No accidental browser gestures:** during a run, pinch zoom, double-tap zoom, pull-to-refresh, long-press menus and tap highlights are switched off, while menus can still scroll.
- **Full screen** on Android and iPad, and optional vibration when you get hit, parry or use a bomb.
- **Installable:** a web app manifest, home screen icons and a service worker let the game install like an app and run offline. The menu's **Install game** button uses the browser's install prompt where there is one, and shows short steps on iPhone, iPad and Safari on Mac, where there isn't.
- **Switches automatically:** touch wording appears as soon as you touch the screen and switches back to key names if you press a game key, so an iPad with a keyboard works too.

---

## Project structure

```
index.html          Screens, HUD, settings dialog (semantic HTML + ARIA)
css/style.css       Visual design system; scales with the 16:9 stage
js/config.js        Tuning, phases, glitches, events, modifiers, achievements, skins, palettes, save data
js/character.js     Byte: procedural character renderer (expressions, halo, data wisps)
js/meta.js          Achievements, skin unlocks, modifiers, seeded daily challenge
js/audio.js         Web Audio synth (no sound files)
js/game.js          Simulation, phases/events/boss, input, canvas rendering, tutorial
js/ui.js            Menu tabs, hangar, HUD, key remapping, run report, timeline chart, install button
manifest.webmanifest  App name, icons, full screen and landscape settings for installing
sw.js               Service worker: saves the game for offline play
scripts/            bump_version.py: run before pushing so players get your changes
icons/              App icons (home screen, install, favicon)
original/           The original Python turtle version, for comparison
```

## Ideas for future work
- A small usability study (think-aloud plus a SUS questionnaire) comparing the original and redesigned versions.
- Gamepad support and a one-switch input mode.
- An online leaderboard for the daily challenge.

## Updating the installed app
Installed copies keep the game's files saved for offline play. After you change any file, run this before you push:

```bash
python3 scripts/bump_version.py
```

It raises the version number in `index.html` and `sw.js`, so players get the new version the next time they open the game online.
