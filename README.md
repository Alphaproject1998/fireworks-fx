# fireworks-fx

![fireworks-fx](Banner.png)

Configurable fireworks for the web: rockets that fly a chosen path, shells that burst into patterns, streak and ember trails, an auto show and click to launch. One file, no dependencies, canvas rendered.

```html
<script src="fireworks.js"></script>
<script>Fireworks.start();</script>
```

Put both at the end of `<body>`, since that is where the canvas goes. That is the whole setup. Everything below is optional.

**[Live demo](https://alphaproject1998.github.io/fireworks-fx/demo.html)** - every option and every shell field has a control, and it prints the `Fireworks.start()` call (plus a `registerShell()` for an edited shell) for whatever you set, so it doubles as a config builder. It is `demo.html` from the repo, so cloning and opening it locally gets you the same page.

Made for the New Year theme on [dbd-randomizer.com](https://dbd-randomizer.com), but built as its own library from the start, with nothing in it tied to that site, so it works on any page. It shares its approach with [snow-fx](https://github.com/Alphaproject1998/snow-fx) and [critter-fx](https://github.com/Alphaproject1998/critter-fx).

> **Early build.** The API is not stable yet, so expect some of it to change before 1.0.

## How it works

Every spark and rocket is a slot in a fixed pool of typed arrays, and each colour is drawn once into a sprite atlas, so a burst of two hundred sparks costs two hundred blits and nothing else. Trails come from fading the canvas instead of clearing it, and a streak is the same sprite stretched along its heading. The loop sleeps once the last spark dies, stops outright while the tab is hidden, and a governor spawns smaller bursts on weak hardware instead of stuttering.

## Install

Download `fireworks.js` and drop it in, or pull it from npm:

```
npm install fireworks-fx
```

```html
<script src="https://unpkg.com/fireworks-fx"></script>
```

jsDelivr minifies it for you, which is less than half the size:

```html
<script src="https://cdn.jsdelivr.net/npm/fireworks-fx/fireworks.min.js"></script>
```

A script tag attaches `window.Fireworks`, and the same object comes back from `require('fireworks-fx')`. No build step either way.

## Usage

```js
Fireworks.start();                                        // auto show, rockets from the bottom edge
Fireworks.launch({from: 'bottom-left', to: 'sky', shell: 'willow'});
Fireworks.burst({x: 0.5, y: 0.3}, 'ring');                // a shell with no rocket, at half width and a third down
Fireworks.launch({count: [4, 7], stagger: [80, 200]});    // a salvo
```

`start()` is optional for one-offs. A `launch()` or `burst()` on a page that never called it creates the canvas, runs, and lets the loop sleep once the last spark dies. The auto show and click to launch are what `start()` adds.

Everything is live. Change options while it is running and the next rocket picks them up, no restart:

```js
Fireworks.set({show: {rate: [2, 4]}, flight: {curve: [0.1, 0.3]}});
```

Only turn it on when it is wanted:

```js
const now = new Date();
if (now.getMonth() === 0 && now.getDate() === 1) Fireworks.start();
Fireworks.on('burst', ({x, y}) => console.log('bang at', x, y));
```

## Browser support

Every browser since early 2020: Chrome and Edge 80, Firefox 74, Safari 13.1.

## Options

Set at `start(opts)` or any time with `set(opts)`. Anything that takes a range accepts a single number or a `[min, max]` pair. A value of the wrong type or outside the allowed set is dropped with a console warning, and the option keeps what it had. A key it does not know, which is nearly always a typo, is named in a warning and left out.

| Option | Default | What it does |
|---|---|---|
| `layer` | `'front'` | `'front'` or `'behind'`, which z-index the canvas takes |
| `zIndex` | `9000` | z-index in front of content |
| `behindZIndex` | `-1` | z-index behind content |
| `className` | `''` | Extra class on the canvas |
| `maxParticles` | `3000` | Pool size. Spawns past it are dropped, not queued |
| `trailFade` | `0.12` | How much of the canvas fades each sixtieth of a second instead of clearing, which is what smears the trails. Scaled to the frame time, so the trails are the same length at any refresh rate |
| `trailSweep` | `3` | Seconds between the sweep that takes the fade's leftover afterimage off. `0` keeps it |
| `trailSweepTime` | `1.2` | How long a sweep takes to fade that residue away |
| `shell` | `'peony'` | The shell used when a call doesn't name one |
| `edgeInset` | `40` | Keeps edge launches this far from the corners |
| `edgeOutset` | `70` | How far outside the stage a launch starts, so rockets fly in rather than appear on the edge |
| `skyZone` | `{x: [0.12, 0.88], y: [0.1, 0.55]}` | The part of the stage `'sky'` resolves inside |
| `maxFps` | `0` | Frame rate cap, for saving battery without losing any sparks. `0` is as fast as the screen goes |
| `targetFps` | `50` | What the governor aims to hold, or 90% of what the display manages if that is lower, so a 30fps cap from battery saving is not read as load. The same goes for a `maxFps` cap |
| `autoDegrade` | `true` | Spawn fewer sparks when frames get expensive |
| `fadeIn` | `0` | Canvas fade in, in ms, when the stage is built. The canvas starts empty, so a fade would only dim the first rockets, which is why it is off |
| `fadeOut` | `600` | Canvas fade out, in ms, on `stop()`. Whatever is already in the air keeps flying while it fades |
| `pauseWhenHidden` | `true` | Stops the loop on a hidden tab |
| `pauseOnBlur` | `false` | Stops the loop when the window loses focus |
| `respectReducedMotion` | `'reduce'` | `'reduce'` drops the auto show and thins explicit calls, `'block'` stops everything, `'ignore'` runs regardless. Turned on mid-visit, `'reduce'` stops the show and lets what is in the air finish, `'block'` stops everything, and turning it off again restarts neither. `true` and `false` read as `'block'` and `'ignore'`, the same as in snow-fx and critter-fx |
| `maxDpr` | `2` | Caps the device pixel ratio the canvas renders at |
| `debug` | `false` | fps, particle, scale and sprite readout on the canvas |

### `flight`

How a rocket gets from its origin to its target.

| Option | Default | What it does |
|---|---|---|
| `mode` | `'guided'` | `'guided'` follows a curve to the target, `'ballistic'` is solved so free physics land on it |
| `speed` | `[520, 760]` | px/s, and the flight time comes from it and the distance |
| `curve` | `[0, 0.18]` | Guided only. `0` is a straight line, `0.5` a strong arc |
| `curveSide` | `'outward'` | `'outward'`, `'inward'`, `'left'`, `'right'` or `'random'` |
| `arc` | `1` | Ballistic only. `0` is a straight powered line, `1` a full lob |
| `gravity` | `420` | Ballistic only, the gravity the solve works against |

### `rocket`

| Option | Default | What it does |
|---|---|---|
| `colour` | `null` | Any colour form a shell takes, or `null` to take the shell's |
| `size` | `3.4` | Head size in px |
| `trace` | `2.8` | How far the head streaks behind itself |
| `exhaust` | `30` | Sparks per second dropped on the way up. `0` for a clean head |

### `show`

The auto show, started by `start()` when `enabled`, or on its own with `show()`.

| Option | Default | What it does |
|---|---|---|
| `enabled` | `true` | Whether `start()` runs it |
| `rate` | `[0.4, 1]` | Rockets per second |
| `salvo` | `{chance: 0.1, count: [3, 6], stagger: [60, 180]}` | Now and then, several rockets in a row |
| `from` | `'bottom'` | Where rockets launch from |
| `to` | `'sky'` | Where they burst |
| `shells` | `{peony: 3, chrysanthemum: 2, willow: 1, ring: 1, palm: 1, crackle: 1}` | Weight table |

### `pointer`

| Option | Default | What it does |
|---|---|---|
| `click` | `'launch'` | `'launch'`, `'burst'`, a shell name, or `false` |
| `aim` | `false` | Auto show rockets target the pointer |
| `ignore` | `'a, button, input, select, textarea, [data-fireworks-ignore]'` | Clicks inside anything matching are left to the page |

Listeners go on the window and the canvas stays `pointer-events: none`, so the page keeps its clicks. They are only there while `start()` has it running, so a one-off `burst()` never turns the page's clicks into launches. It listens for `click`, so only the primary button fires and a touch that turns into a scroll does not.

### Trails and the afterimage

`trailFade` smears the canvas rather than clearing it, which is where the trails come from. A fade like that can never quite finish: once a pixel's alpha rounds to the same byte every frame it stops decaying, and the last of a burst hangs there for good. `trailSweep` is the sweep that takes it off. It ramps the fade up to a clear over `trailSweepTime`, and fades through a noise pattern so pixels cross the rounding threshold at their own time rather than the whole field stepping down together. `clearTrails()` does it on demand, and `trailSweep: 0` keeps the afterimage if you want it.

### Positions

`from`, `to` and `at` all resolve the same way:

| Value | Resolves to |
|---|---|
| `'bottom'` `'top'` `'left'` `'right'` | A random point along that edge, inset by `edgeInset` |
| `'bottom-left'` and the other corners | That corner |
| `'edges'` | A weighted random edge, mostly the bottom |
| `'random'` | Anywhere on the stage |
| `'sky'` | A random point inside `skyZone` |
| `'pointer'` | The last pointer position |
| `{x, y}` | Stage pixels, or fractions when between 0 and 1 |

An unknown keyword is dropped with a warning, and the call falls back to its default.

### Shells

A shell is data, so a new one is a `registerShell()` call away:

```js
Fireworks.registerShell('gold-willow', {
	trail: 'embers',
	emberRate: 20,
	colour: 'gold',
	life: [2.4, 3.4],
	drag: 2.8,
	gravity: 160,
});
```

| Field | Default | What it does |
|---|---|---|
| `pattern` | `'sphere'` | `'sphere'` samples a shell in 3D and flattens it, `'ring'` draws a tilted circle |
| `count` | `[110, 160]` | Sparks |
| `speed` | `[280, 560]` | px/s |
| `life` | `[1.2, 2.2]` | Seconds |
| `size` | `[2.6, 4]` | px |
| `alpha` | `[0.85, 1]` | Opacity |
| `drag` | `1.9` | Air resistance, higher slows sparks sooner |
| `gravity` | `120` | px/s² |
| `colour` | `'rainbow'` | A CSS colour, a list of them, a palette name or a `[from, to]` hue range. A range that runs high to low, like `[300, 60]`, crosses red |
| `trail` | `'streak'` | `'streak'` stretches the spark along its heading, `'embers'` drops glittering children, `'dot'` neither |
| `trace` | `1.8` | Streak length multiplier |
| `flicker` | `0.22` | The share of sparks that twinkle, `0` for none |
| `emberRate` | `0` | Embers per second per spark, with `trail: 'embers'` |
| `emberLife` | `[0.25, 0.6]` | Seconds |
| `tilt` | `[0, 70]` | Ring only, degrees of 3D tilt, which is what makes the ellipse |
| `flash` | `1` | The bright pop at the moment of the burst, `0` for none |
| `pistil` | `null` | A second, smaller shell fired inside the first. Takes the same fields |

Built in: `peony`, `chrysanthemum`, `willow`, `palm`, `ring`, `crackle`.
Palettes: `gold`, `neon`, `pastel`, `ember`, `white`, `rainbow`.

Any call that takes a shell takes a name, or an object of overrides on top of one:

```js
Fireworks.burst('sky', 'crackle');
Fireworks.burst('sky', {shell: 'peony', colour: 'neon', count: 240});
```

## API

```js
Fireworks.start(options)              // options accumulate across runs
Fireworks.stop()                      // fades out over fadeOut, stop({fade: false}) cuts straight away
Fireworks.toggle(options)
Fireworks.pause() / Fireworks.resume()
Fireworks.launch({from, to, shell, count, stagger, flight, rocket})
Fireworks.burst(at, shell)
Fireworks.show(options)               // the auto show on its own, with or without start()
Fireworks.stopShow()                  // stays stopped until show(), or show.enabled is set again
Fireworks.clearTrails()
Fireworks.set({show: {rate: 2}})      // live, any subset, nested objects merge
Fireworks.get() / Fireworks.get('flight')
Fireworks.reset()                     // back to defaults
Fireworks.setDefaults(options)        // changes what start() and reset() build from
Fireworks.registerShell(name, def)
Fireworks.shell(name)                 // a shell read back, merged over the base, or null
Fireworks.state()
Fireworks.debugInfo()                 // everything a bug report needs, see below
Fireworks.on(event, fn) / Fireworks.off(event, fn)
Fireworks.destroy()
Fireworks.running                     // boolean
Fireworks.shells                      // array of names
Fireworks.palettes                    // array of names
```

Everything except `get()`, `shell()`, `state()` and `debugInfo()` returns `Fireworks`, so calls chain. `state()` reports `running, paused, show, particles, pool, queued, sprites, fps, degradeScale, reducedMotion`.

`debugInfo()` returns the version, the browser, the viewport and pixel ratio, reduced motion, the state, the options actually in effect, the registered shells and the last few warnings. If something looks wrong, run `console.log(JSON.stringify(Fireworks.debugInfo(), null, 2))` on the page where it happens and put the output in the issue.

### Events

| Event | Payload | Fires |
|---|---|---|
| `start` | `{}` | `start()` built the stage and the show is scheduled. |
| `stop` | `{}` | Once the canvas is gone: after the fade out, or straight away with `stop({fade: false})` or `fadeOut: 0`. |
| `pause` / `resume` | `{}` | Manual calls. |
| `launch` | `{x, y, targetX, targetY}` | A rocket left its origin. |
| `burst` | `{x, y, count}` | A shell went off, with how many sparks it actually had room for. |
| `idle` | `{}` | The last spark died and the loop went to sleep. |
| `degrade` | `{fps, scale, live}` | The governor has shrunk or restored the bursts. |
| `tick` | `{dt, fps}` | Every frame. |
| `blocked` | `{reason}` | A call refused, or a run was stopped because the setting was turned on partway through. Currently only `'reduced-motion'`, under `respectReducedMotion: 'block'`. |

Every handler is free to call `stop()`, `set()` or `reset()`, even mid-frame.

## Notes

- `layer: 'behind'` only works if nothing in the page paints a background over the negative z-index canvas. Put the page's background on `<html>` or on `<body>`, not on both, and leave any wrapper that fills the page without one.
- The sparks add light, so the defaults are tuned for a dark page. Over a white background the white cores and soft halos lose most of their contrast.
- Each distinct colour is one sprite in a 64 cell atlas, and `rainbow` alone takes 24. Once it is full, a new colour takes over the cell that has gone unused the longest. The limit is 64 colours in the air at the same moment, and past that a new one borrows the first sprite.

## Contributing

Issues and pull requests welcome. `npm test` has to pass: it drives real frames against a stubbed canvas, so it catches state bugs and says nothing at all about how the thing looks. Anything visual means opening `demo.html` in a real browser.

## License

MIT, see [LICENSE](LICENSE).
