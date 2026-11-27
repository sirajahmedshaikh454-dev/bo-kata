# Bo Kata!

**A kite-fighting game for the browser, set on a Basant evening over the rooftops.** *Bo kata!* is the shout when you cut your rival's kite. No downloads, no dependencies: double-click `index.html`.

## How to play

A single-line fighter kite is steered by **tension**:

| You do | The kite does |
|---|---|
| **Hold** (mouse button, `Up`, `W`, `Space`, or the **Pull** button) | Stops spinning and flies where its nose points |
| **Let go** | Spins. Pull again when the nose points where you want |
| **Left / Right** (which half of the screen the mouse is on, arrow keys, `A`/`D`, or the Spin buttons) | Chooses the spin direction |
| **Dheel** (right-click, `Down`, `S`, or the Dheel button) | Releases line: spins faster and drifts; the line runs out |

When the two lines cross it is a **pecha**: each line saws the other, and the line **sliding steadily faster** saws harder (jittering between pull and dheel averages out). Keep your line moving. Hitting the ground loses the round, and so does winding your line all the way in. A match is best of five against one of three rivals: **Chhota Ustad** (easy), **Pappu Pehlwan** (medium) or **Ustad Bashir** (hard).

## Why this game

It is built from a real tradition (Basant kite flying and *pecha*), and from the real control principle of fighter kites: a slack line lets the kite spin, tension makes it track straight. Cutting by the faster line is a **deliberately simplified model**; real line cutting also depends on the glass coating (*manjha*), angle and skill.

> **A safety note.** Glass- or metal-coated kite string injures and kills people. This is a game; please do not take its string ideas outside. Check your local law before flying: in Punjab, kite flying is restricted outside permitted festival periods.

## How I know it works (measured)

The physics and rivals are pure code with no graphics, so they can be run headless thousands of times (`npm run balance`). Over 200 matches per pairing:

| Pairing | Winner's record | Round length |
|---|---|---|
| Hard vs Easy | hard wins about 94% | about 20 s |
| Hard vs Medium | hard wins about 88% | about 20 s |
| Medium vs Easy | medium wins about 73% | about 20 s |
| Medium vs Medium | even (99 to 101) | about 21 s |

**Blind strategies are punished** (`node tools/exploits.js`): holding one button, doing nothing, or tapping on a timer win at most about 18% against the hard rival (mostly 0%) and at most 40% against medium. Easy is deliberately forgiving.

Every round ends decisively (no draws). The balance harness found a real design flaw **before any graphics existed**: the first version produced *zero cuts* because pulling reeled the line in faster than idling paid it out, so both kites collapsed to short stubs that could never cross. Two further deadlocks in the rival's line handling were found the same way.

`npm test` runs 13 tests: determinism, spinning when slack and holding heading when pulled, flying where the nose points, the line never stretching, damage only while crossed, ground crashes, every match ending with finite state, the difficulty ladder, blind strategies losing, the wound-in rule, and jitter not out-sawing steady release.

In a real browser I checked: a real click starts the game; a full best-of-five played through to the match card and saved stats; keyboard and touch buttons set and release correctly; no sideways scroll at phone width.

## Honest limits

- **Not a flight simulator.** Aerodynamics are simplified to make steering readable.
- **Sound is synthesised** and I have not heard it through speakers.
- **I have not played it with my own hands.** The rivals and the harness prove it is winnable and balanced against itself, not that it *feels* good to you. Please tell me if it is too hard or too easy.
- **Small phones in portrait** show a small sky; turn sideways.

## Layout

```
index.html        page and touch controls
src/sim.js        physics, string duels, the three rivals (pure)
src/game.js       drawing, input, sound, match flow
tests/            node:test, standard library only
tools/balance.js  headless AI-versus-AI statistics
tools/serve.js    tiny static server (npm run serve)
```

## Skills & methodology

**Method.** Verify the real mechanics first (web search for fighter-kite control and Basant's *pecha*), build the simulation as pure code, and use **AI-versus-AI matches as the design instrument** before drawing anything. Then the art and input, then real-browser checks, then an independent review. Each milestone was committed and pushed after the tests passed.

**Skills and tools.** Claude Code with web search; headless simulation; the built-in browser for real interaction, screenshots and phone layout (with a small `advance()` test hook, because browsers pause animation frames in hidden tabs); an independent read-only review subagent that tried to find winning exploits and input and flow bugs. It found that **alternating Pull and Dheel on a timer beat the hard rival 67% of the time** and that **holding Pull could never lose**; both were fixed with new physics (line speed is smoothed) and a new rule (winding all the way in brings the kite down), then frozen as tests. It also found and I fixed: Help or a level change could erase a loss, the mouse side overriding the keyboard, browser shortcuts being captured, key releases cancelling each other, accessibility gaps and wind noise playing in a hidden tab; the `ponytail` style (no dependencies, no build, smallest working design).

**Choices worth defending.** Fixed time step and seeded randomness make every match reproducible. The rivals are the same code the tests use, so the difficulty ladder is checked, not claimed.

## License

MIT.
