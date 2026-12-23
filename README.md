<img src="https://raw.githubusercontent.com/liotier/Ouarpeggiator/main/Screenshot_Ouarpeggiator.png" width="420" align="right" alt="Ouarpeggiator screenshot: Euclidean circle, chord pads and piano roll">

# Ouarpeggiator

**Euclidean rhythm arpeggiator for chord progressions**

*French phonetic spelling of "warp" + arpeggiator - referencing time manipulation and phase distortion through Euclidean rhythms.*

> ⚠️ **Experimental.** Ouarpeggiator is for the curious. It plays and it is fun, but it has rough edges. Read [Known Limitations](#known-limitations) before relying on it for anything that matters. Rely on it for fun though - that matters !

## Live Demo

- **Production**: [https://liotier.github.io/Ouarpeggiator/](https://liotier.github.io/Ouarpeggiator/)
- **Development Preview**: [https://liotier.github.io/Ouarpeggiator/preview/](https://liotier.github.io/Ouarpeggiator/preview/) - whichever development branch was pushed last; may be broken

<br clear="right">

## Quick Start: Batteries Included&nbsp;!&nbsp;🔋

**No MIDI hardware, no MIDI drivers, no setup&nbsp;!** Ouarpeggiator can drive a [Juno-106](https://github.com/liotier/Juno-106_maintenance-and-performance-improvements) emulator running in another browser window with nothing else installed - no WebMIDI permission, no virtual MIDI port, no OS-level MIDI plumbing of any kind. [It does optionally speak WebMIDI though&nbsp;!](#webmidi-targets)

### ⚡ 30-Second Setup

1. **Open Ouarpeggiator**: [https://liotier.github.io/Ouarpeggiator/](https://liotier.github.io/Ouarpeggiator/)
2. **Select "Juno-106 (new window)"** from the **Output** dropdown - this opens the [Juno-106](https://github.com/liotier/Juno-106_maintenance-and-performance-improvements) emulator in a new window and connects to it. If nothing opens, allow pop-ups for the site.
3. **Click Start**.
4. **If the status under the Output dropdown asks for it, click once anywhere in the Juno-106 window.** Browsers keep a page's audio locked until someone interacts with that page, and choosing the output was a click on Ouarpeggiator, not on the Juno-106. Depending on the browser, sound may start without this step.

> **No MIDI setup needed**: Ouarpeggiator and the Juno-106 emulator talk directly, browser window to browser window - they never touch the operating system's MIDI subsystem. That is what makes this path work on any machine, even one with no MIDI drivers or virtual ports installed.

Prefer to stay in one tab&nbsp;? Leave the Output on **Browser tone** and click **Start**: a basic built-in synth plays the arpeggio.

Want to route into other synths - Cardboard Synth, FM Synthesizer, DX7, or real hardware - over genuine WebMIDI instead&nbsp;? See [WebMIDI Targets](#webmidi-targets) for the recommended synths and the virtual MIDI loopback those connections require.

## What is Ouarpeggiator&nbsp;?

Unlike typical arpeggiators that arpeggiate individual chords, Ouarpeggiator arpeggiates **entire chord progressions**. It generates melodic lines that traverse harmonic structures over time, creating evolving patterns through chord changes.

The core innovation is combining:
- **Euclidean rhythms** (Bjorklund's algorithm) for mathematically optimal beat distributions
- **Positional mapping** through chord tones with octave spread
- **Harmonic and rhythmic variation** for controlled randomness
- **Voice leading intelligence** for smooth transitions between chords

## Features

### Pattern Generation
- Euclidean rhythm generation with configurable hits/steps (1-32)
- Pattern rotation for different rhythmic feels
- **Free-run (polymeter)**: let the pattern advance on a fixed 16th-note grid instead of stretching to fill one bar, so a 7- or 13-step pattern phases against the beat instead of resetting every bar
- Octave spread (1-4 octaves) for melodic range
- **Note order**: up, down, up-down, down-up, as-played, converge, diverge or random - which chord tone lands on each successive step
- Real-time visual pattern display: Euclidean circle and rolling piano roll

### Playback Modes
- **Arpeggio mode**: one chord tone per hit, walking through the chord in the chosen note order
- **Chord Stab mode**: every hit plays the whole chord, optionally strummed (spread over up to 100 ms in all, up, down or alternating from one hit to the next). Chord changes then follow a second Euclidean rhythm - the gold outer ring of the circle - whose pulses, rotation and optionally independent step count ("flams") are set beside the circle. Which chord comes next is chosen by a sequence method: random, circle of fifths, functional harmony, root melody or voice leading, over a pattern of 2-16 chords. A locked pattern repeats; an unlocked one is replaced by a new one each time it ends

### Timing
- Internal clock, 40-240 BPM, changeable live
- Sends MIDI Clock (24 PPQN) and Start/Stop to the selected MIDI output, so a drum machine or DAW can follow
- Transport controls (Start/Stop), plus a panic button that silences every output
- Configurable bars per chord (1, 2, 4, 8)
- **Swing**: delays the offbeats, from straight through to a 2:1 triplet shuffle
- Humanization: random timing offset of up to 50 ms
- Live transpose, ±3 octaves, applied as you play

### Variation
- **Chord order**: play the progression's chords in the order written (repeats and all), or let the harmonic engine pick each next chord from the palette
- **Harmonic adherence**: how strictly that algorithmic choice follows harmonic rules, from the smoothest available move to a free wander
- **Harmonic variation**: Probabilistic note substitution from progression pool
- **Rhythmic variation**: Probabilistic rest insertion
- **Voice leading**: steers the algorithmic chord choice toward the smallest note movement, the largest, or neither

### Output
- **Velocity modes**: Fixed, random range, or curve (linear, exponential, logarithmic, sinusoidal, triangle)
- **Gate modes**: Fixed, random range, or curve
- Three destinations: the built-in **Browser tone** synth, the **Juno-106** emulator window, or any **WebMIDI** output (MIDI channel 1)

### Chord Progression
- The [Chord Progression Generator](https://liotier.github.io/AkaiMPC/AkaiMPCChordProgressionGenerator/)'s catalogue (see [Inherited code](#inherited-code)): 152 templates listed under 22 genres, some under several, in any of the 12 keys - or every chord of a chosen scale (**Scale Mode**), from 34 modes and scales (common Western tonal, compact/popular, symmetrical/jazz, Indian ragas and exotic scales)
- Up to six voicing variants per palette (Smooth, Classic, Jazz, Modal, Experimental, Pedal); styles that would give the same voicings are merged into one variant, such as "Smooth + Classic"
- 4x4 MPC-style pad display with color-coded chord families. A progression palette holds the progression's chords first and chords extrapolated from it after; the line under the grid says which pads are which. Each pad shows the spelled chord name with its bass note, the roman numeral, the notes and what the chord does, as the generator describes them
- Real-time chord position tracking
- Click-to-jump chord selection, live while playing; or Tab to the pads, then the arrows and Enter
- **Chord Matcher** (optional panel at the top): enter chords you already have, for instance from a sample, in any of 14 qualities, to list every key and mode, among the 34, in which all of them can be played; click one to load it. The entered chords then go to the grid, where the generator places and flags them: in Progression Palette Mode right after the progression, in the order entered, whatever their root (up to eight always fit; one the progression already plays is flagged on its own pad, and entering chords never changes how the chosen style plays the progression); in Scale Mode every one the scale holds, in place of a colour chord or a seventh. Chords are recognised by their notes: an F6 is the Dm7 already on a C major grid. They are not saved with the other settings, as in the generator
- Settings persist in `localStorage` and in a shareable `?c=` link; installable as a PWA and usable offline

## Known Limitations

Sharp edges worth knowing before you start:

**MIDI**
- **Clock master only.** Ouarpeggiator sends MIDI clock but cannot follow one: there is no slave mode, so it cannot be synced to a DAW or drum machine that is itself the master.
- **One output, channel 1.** Notes go to a single MIDI output on channel 1; there is no channel selector, and MIDI input is not used at all.
- **Permission prompt on load.** The page asks for MIDI access as soon as it opens, in order to list MIDI outputs. Chrome (since version 124) [shows a permission prompt for any MIDI access](https://developer.chrome.com/blog/web-midi-permission-prompt); declining it is harmless if you only use Browser tone or the Juno-106.

**Browsers**
- Developed and tested in Chromium-based browsers.
- Firefox (108 and later) gates WebMIDI behind a [site permission add-on](https://groups.google.com/a/mozilla.org/g/dev-platform/c/15O04X2jE28) that it offers to install when a page asks for MIDI access.
- Safari has [no WebMIDI at all](https://caniuse.com/midi); Browser tone and the Juno-106 should work there, but this is untested.

**Juno-106 output**
- It is a separate project ([source](https://github.com/liotier/Juno-106_maintenance-and-performance-improvements)), served from `liotier.github.io`, which accepts notes only from that site and from `localhost`: a copy of Ouarpeggiator hosted anywhere else cannot drive it. It needs a network connection even when Ouarpeggiator itself runs offline.
- Velocity is not transmitted: the emulator ignores it, as the original instrument [had no velocity sensitivity](https://en.wikipedia.org/wiki/Roland_Juno-106). The velocity controls affect Browser tone and MIDI only.
- 6 voices, like the original: a Chord Stab with more than six notes (wide octave spread on a 4-note chord, say) steals voices.
- Pop-ups must be allowed for the site.
- On a screen less than 1024 pixels wide or 768 high, the emulator hides its controls and explains why, but still plays, with its preset sound. That covers phones, tablets in portrait, and laptops at high display scaling: a 1920×1080 screen at 150 % counts as 1280×720. Ouarpeggiator's status line says so too. On a phone, prefer Browser tone: browsers may pause the Juno-106 tab while it is not in front.

**Timing**
- The clock runs in a Web Worker, but notes are sent the moment each tick is processed rather than time-stamped ahead of time, so expect a few milliseconds of jitter, more under heavy CPU load. Good for sketching ideas, not sample-accurate.
- While the Ouarpeggiator tab is in the background, Browser tone and MIDI play humanization and strum offsets as zero (browsers throttle the timers that would delay them). The Juno-106 path runs its sequencer in a worker and is not affected.

**Settings**
- Every change is saved in the browser and mirrored into the address bar as `?c=<settings>`: copying the URL shares the whole setup. A shared link wins over what is saved locally. Values that a link gets wrong are ignored, or brought back into the range of the control they set.
- There is no reset button: open [`?c={}`](https://liotier.github.io/Ouarpeggiator/?c=%7B%7D) to return to the defaults.
- The settings format may change in later versions; old links may then restore only part of their settings.

**Layout**
- Designed for a desktop or laptop screen. On a phone the page fits the width, but the pads are small and drop their role descriptions.

## Technology

- **Pure vanilla JavaScript** (ES6 modules) - no frameworks, no dependencies, no build step
- **WebMIDI API** for hardware integration, and for browser-to-browser routing through a virtual MIDI port
- **`window.postMessage`** for the Juno-106 window (see [Juno-106 Protocol](#juno-106-protocol))
- **Web Workers** for the clock and, on the Juno-106 path, the whole sequencer
- **Built-in MIDI diagnostics** with real-time device monitoring and troubleshooting
- **CSS Grid** for responsive layout

## File Structure

```
Ouarpeggiator/
├── index.html                    # Main HTML structure
├── manifest.json                 # PWA manifest
├── service-worker.js             # Offline cache (network-first)
├── css/
│   └── styles.css                # All styling
├── js/
│   ├── main.js                   # Entry point: init sequence, debug hooks
│   ├── appState.js               # Shared mutable state singleton
│   ├── sequencerCore.js          # Pure note-generation logic (no DOM/audio)
│   ├── transport.js              # Clock, playback, output routing, Juno-106
│   ├── ui.js                     # Control bindings
│   ├── persistence.js            # localStorage + shareable ?c= URL
│   ├── settingsSchema.js         # Checks saved and shared settings
│   ├── euclidean.js              # Bjorklund algorithm
│   ├── chordProgression.js       # Template and mode dropdowns, 4x4 pad grid
│   ├── palette.js                # Generator pads -> Ouarpeggiator chords
│   ├── locale.js                 # Reads locales/en.json (English only)
│   ├── chordProgressionSequencer.js  # Stab-mode chord sequencing methods
│   ├── chordMatcher.js           # Chord Matcher panel (test from generation.js)
│   ├── clockWorker.js            # Off-thread tick source
│   ├── noteSchedulerWorker.js    # Off-thread sequencer (Juno-106 path)
│   ├── pianoRoll.js              # Rolling piano-roll canvas
│   ├── euclideanCircle.js        # Circular rhythm visualization (SVG)
│   ├── midi.js                   # WebMIDI output, clock master
│   ├── midiSetup.js              # Device enumeration + selector wiring
│   ├── midiDiagnostics.js        # MIDI troubleshooting UI
│   └── modules/
│       ├── musicTheory.js        # Inherited verbatim from the generator: never
│       ├── generation.js         #   edit here (see Inherited code)
│       ├── harmony.js            # Harmonic chord choice, voice-leading summary
│       └── audio.js              # Browser tone synthesis
├── locales/
│   └── en.json                   # Inherited verbatim: names and descriptions
├── tests/                        # node --test, no dependencies (`npm test`)
│   ├── sequencer-core.test.mjs
│   ├── chord-sequencer.test.mjs
│   ├── settings-schema.test.mjs
│   ├── euclidean.test.mjs
│   ├── palette.test.mjs
│   ├── harmony.test.mjs
│   └── music-theory.test.mjs
├── .github/workflows/
│   ├── test.yml
│   ├── build.yml
│   ├── deploy-main-production.yml
│   └── deploy-claude-preview.yml
├── .deepscan.json                # DeepScan configuration
├── .deepsource.toml              # DeepSource configuration
├── sonar-project.properties      # SonarQube configuration
├── MPC_PLUGIN_FEASIBILITY.md     # Could this run as an Akai MPC plugin ?
└── LICENSE
```

## Development

### Running locally

There is nothing to build or install. ES modules and workers will not load from `file://`, so serve the repository root over HTTP:

```bash
python3 -m http.server 8000   # or any static file server
```

then open [http://localhost:8000/](http://localhost:8000/). `localhost` counts as a secure context, so WebMIDI works there.

### Running the tests

```bash
npm test          # or: node --test 'tests/*.test.mjs'
npm run coverage  # the same, plus a coverage table and lcov.info for SonarCloud
```

The suite covers the sequencer core (step timing in both bar-locked and
free-running modes, note order, swing, gate, chord motion, transpose), the
Euclidean generator (hit counts, even distribution, rotation), the harmonic
chord choice, the Chord Stab sequence methods and the checks on saved and
shared settings; it sweeps every template and mode of the generator's
catalogue through `palette.js`, and pins the close and spread voicings of
`musicTheory.js`. It has no
dependencies and no browser: `sequencerCore.js` is deliberately free of DOM,
audio and MIDI concerns, so the logic that decides what you hear is testable
directly. The user interface has no automated tests, so SonarCloud measures
coverage only on the modules that need no browser (see
`sonar-project.properties`).

### Inherited code

What Ouarpeggiator plays is decided by the [Chord Progression Generator](https://github.com/liotier/AkaiMPC/tree/main/AkaiMPCChordProgressionGenerator): its templates, modes, chord construction, voicing styles, the Chord Matcher's test of which keys and modes hold a set of chords, and every name and description. Three of its files are copied here unchanged:

| Here | In [liotier/AkaiMPC](https://github.com/liotier/AkaiMPC), under `AkaiMPCChordProgressionGenerator/` |
|---|---|
| `js/modules/musicTheory.js` | `modules/musicTheory.js` |
| `js/modules/generation.js` | `modules/generation.js` |
| `locales/en.json` | `locales/en.json` |

They were last copied from AkaiMPC commit `a7f0111`. Never edit them here: a change goes into the generator, then gets copied over. To sync from a checkout of AkaiMPC beside this one:

```bash
CPG=../AkaiMPC/AkaiMPCChordProgressionGenerator
cp "$CPG/modules/musicTheory.js" "$CPG/modules/generation.js" js/modules/
cp "$CPG/locales/en.json" locales/
npm test
```

Then raise `CACHE_VERSION` in `service-worker.js`, so installed copies fetch the new files. `generation.js` imports nothing but `musicTheory.js` today: if it ever imports another module, copy that one too and add it to the service worker's list. `npm test` runs every template and mode through the adapter, so a sync that changes the shape of what the generator returns fails there, not in the browser.

The code around the copied files is Ouarpeggiator's own:

- `js/palette.js` turns the generator's 16-pad grids into the chords the sequencer and the grid read, keeping the template as written (repeats included) for the **In order** chord order, builds the dropdowns, and groups the Chord Matcher's results by key
- `js/locale.js` is the generator's text lookup, without language switching
- `js/modules/harmony.js` scores chord moves for the **Harmonic** chord order and summarises voice leading; the generator has no equivalent

SonarCloud leaves the copied files out of this repository's analysis (`sonar-project.properties`): they are analysed in the generator's repository, where they can be fixed.

### Deployment

GitHub Actions publishes `main` to GitHub Pages as production, and every push to a `claude/**` branch to `/preview/`. Three consequences:

- All `claude/**` branches share that one preview: the last push wins, and the footer shows its commit.
- The preview shares production's origin, so it also shares its saved settings, and the Juno-106 accepts its notes.
- Each preview deployment replaces `/preview/` entirely. Production keeps existing files instead (`keep_files: true`, which protects `/preview/`), so a file deleted from `main` stays on the site until it is removed from the `gh-pages` branch by hand.

## Usage

### Basic Operation

1. **Open Ouarpeggiator** - see [Known Limitations](#known-limitations) for browser support
2. **Choose your sound source** in the **Output** dropdown, which lists Browser tone, every detected MIDI output, and the Juno-106:
   - **Browser tone** (built-in, works immediately)
   - **Juno-106** (opens the emulator in a new window - see [Quick Start](#quick-start-batteries-included))
   - **Web MIDI Synth** (open one from [WebMIDI Targets](#webmidi-targets) in another tab)
   - **Hardware synth** (connect via USB/MIDI interface)
3. **Pick a progression** (or a scale) and a key; the 16 pads show the resulting chord palette
4. **Adjust pattern parameters**:
   - Steps (1-32): Total rhythm divisions
   - Hits: Number of notes in the pattern
   - Rotation: Shift pattern start position
5. **Click Start** to begin playback

> 💡 **First time&nbsp;?** Just click **Start** with default settings - you will hear sound immediately via Browser tone&nbsp;!

### Syncing Other Gear

With a MIDI output selected, Ouarpeggiator is the clock master: it sends MIDI Clock and Start/Stop to that output. Set the receiving drum machine, sequencer or DAW to follow external MIDI clock. The reverse - Ouarpeggiator following an external clock - is not implemented.

### Troubleshooting MIDI Issues

**No MIDI devices appearing&nbsp;?** Ouarpeggiator includes built-in diagnostics:

1. **Open "MIDI Diagnostics"** section (collapsible panel above footer)
2. **Check status indicators**:
   - ✓ WebMIDI API Available&nbsp;?
   - ✓ Initialized successfully&nbsp;?
   - ✓ Permission granted&nbsp;?
   - ✓ Secure context (HTTPS/localhost)&nbsp;?
3. **Review device lists** - shows all detected inputs/outputs
4. **Try actions**:
   - Click **"Refresh Devices"** to rescan
   - Click **"Request MIDI Permission"** to re-authorize
   - Click **"Send Test Note"** to verify output works
5. **Check Event Log** - real-time MIDI activity with timestamps

**Want to see exactly what MIDI messages are being sent&nbsp;?** Use **[MIDI Monitor](https://www.midimonitor.com/)** - open it in another tab to visualize all MIDI traffic in real time. Invaluable for debugging&nbsp;!

**Common fixes**:
- **No devices detected**: Connect hardware, enable virtual MIDI ports, or use Browser tone or the Juno-106
- **Permission denied**: Check browser site settings, clear and re-grant
- **Not secure context**: Use HTTPS or localhost (not HTTP)
- **Browser not supported**: Use a Chromium-based browser, or accept Firefox's site permission add-on
- **Selected MIDI device unplugged**: the output falls back to Browser tone; reselect the device once it is back

## Juno-106 Protocol

Ouarpeggiator drives the Juno-106 window with `window.postMessage`, which needs no permission and no MIDI subsystem. The emulator accepts messages only from `https://liotier.github.io` and from `localhost` / `127.0.0.1`.

- **Notes**, Ouarpeggiator to Juno-106: `{type: 'noteOn', value: 60}` and `{type: 'noteOff', value: 60}`, where `value` is a MIDI note number.
- **Handshake**, Juno-106 to Ouarpeggiator: `'juno106:ready'` once loaded, then `'juno106:audio:running'` or `'juno106:audio:suspended'` whenever its audio state changes, and `'juno106:ui:unsupported'` if the screen is too small for its controls. The status line under the Output dropdown shows the result.
- **Reconnection**: after an Ouarpeggiator reload, selecting the Juno-106 again (or clicking Start) finds the window still open, without reloading it and losing the patch, and sends `'juno106:ping'`, which the emulator answers with the handshake.
- **Leaving**: closing or reloading Ouarpeggiator while it plays sends note-offs for every sounding note first.

Older Juno-106 builds only ever send `'juno106:ready'`; Ouarpeggiator then simply keeps showing the hint to click the Juno-106 window. The emulator's side is documented in [its README](https://github.com/liotier/Juno-106_maintenance-and-performance-improvements#ouarpeggiator-integration).

## Euclidean Rhythm Examples

| Hits | Steps | Pattern | Name |
|------|-------|---------|------|
| 3 | 8 | `x..x..x.` | Cuban Tresillo |
| 5 | 8 | `x.xx.xx.` | Cuban Cinquillo |
| 7 | 8 | `x.xxxxxx` | Siciliano |
| 5 | 12 | `x..x.x..x.x.` | Venda clapping |
| 7 | 12 | `x.xx.x.xx.x.` | West African bell |
| 5 | 16 | `x..x..x..x..x...` | Bossa Nova |
| 7 | 16 | `x..x.x.x..x.x.x.` | Samba |

Onsets are spaced as evenly as the step count allows - that even spacing is
what makes these the traditional rhythms - and a pattern always begins on an
onset, matching the tables in Toussaint (2005). Use **Rotation** to move the
downbeat from there.

## Related Projects

This project is an evolution of the [Akai MPC Chord Progression Generator](https://liotier.github.io/AkaiMPC/AkaiMPCChordProgressionGenerator/), whose harmony it inherits file for file (see [Inherited code](#inherited-code)).

[MPC_PLUGIN_FEASIBILITY.md](MPC_PLUGIN_FEASIBILITY.md) assesses whether Ouarpeggiator, the Juno-106 emulation and the chord generator could run as plugins on standalone Akai MPC hardware (assessed in November 2026, no code written).

## WebMIDI Targets

Transform your browser into a complete music workstation&nbsp;! No hardware required - but unlike the [Juno-106 quick start](#quick-start-batteries-included), these synths connect over genuine WebMIDI, which means they need an actual MIDI environment.

> 💡 Looking for the Juno-106&nbsp;? It is not a WebMIDI target - see [Quick Start](#quick-start-batteries-included) for its zero-setup, direct browser-to-browser connection.

### 🔌 The MIDI Loopback Requirement

Two browser tabs cannot see each other over WebMIDI directly - WebMIDI only exposes ports the operating system already knows about. To route Ouarpeggiator's output into a synth running in another tab, you need a **virtual MIDI loopback port** that both tabs can see:

- **Windows**: [loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html)
- **macOS**: IAC Driver (built into Audio MIDI Setup, no install needed)
- **Linux**: `virmidi` (via ALSA) or a JACK-based virtual port

Once the loopback port exists, select it as Ouarpeggiator's MIDI output, then select the same port as the synth tab's MIDI input.

### 🎵 Recommended Synthesizers

#### Full-Featured Synthesis

**[Cardboard Synth](https://www.gsn-lib.org/apps/cardboardsynth/index.html)**
- Complete subtractive synthesizer with extensive controls
- Multiple oscillators, filters, envelopes, and LFOs
- Great for sound design and experimentation
- More flexibility than basic synths
- Modern, responsive interface

**[FM Synthesizer](https://notes.ameo.design/fm.html)**
- 6-operator FM synthesis (like Yamaha DX7)
- Deep sound design capabilities for complex timbres
- Perfect for bell-like, metallic, and evolving tones
- Advanced users who want maximum flexibility

**[DX7 Synth JS](https://mmontag.github.io/dx7-synth-js/)**
- Authentic Yamaha DX7 emulation
- Classic 1980s FM sounds
- Preset library included

**[Web-Synths Collection](https://synth.playtronica.com/)**
- Curated collection by Playtronica & Chromatone
- Various synth engines and interfaces
- MIDI controller support

### 🔍 Monitoring & Debugging

**[MIDI Monitor](https://www.midimonitor.com/)** ⭐ **Highly Recommended**
- Real-time visualization of all MIDI messages flowing through your browser
- Easy to use, incredibly informative for debugging Ouarpeggiator
- Shows notes, velocity, timing, CC, clock, sysex - everything
- Perfect for understanding exactly what's being generated and sent
- Open in a tab alongside Ouarpeggiator to see your arpeggio patterns in action

**[WebMIDI Test](https://arachsys.github.io/webmidi/)**
- Comprehensive MIDI I/O testing
- Device enumeration and inspection

## License

This is free and unencumbered software released into the public domain. See [LICENSE](LICENSE) for details.

## Author

Jean-Marc Liotier - [GitHub](https://github.com/liotier)
