/*
 * Stubs just enough DOM and canvas to drive real frames,
 * because the parts worth checking (pool, flight, show, lifecycle) only misbehave while the loop is running.
 * Run with: node test.js
 */
const assert = require('assert');

let drawCalls = 0;
let points = [];
let cells = [];
let kept = [];
let fills = 0;
let clears = 0;
let gradient = [];
let now = 0;
let rafQueue = [];
let rafId = 0;
const byId = {};

// Streaked particles draw under a transform, so the position has to come off the matrix rather than the dest rect
function makeContext() {
	let transformed = false;
	let tx = 0;
	let ty = 0;
	let fill = '#000000';
	return {
		globalAlpha: 1,
		globalCompositeOperation: 'source-over',
		get fillStyle() {
			return fill;
		},
		// Like the real parser, an unreadable colour leaves the old value in place, which is what the library's colour check relies on
		set fillStyle(value) {
			if (typeof value !== 'string' || /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\(.+\)|(oklch|lab|color)\(.+\)|white|gold|black|red)$/i.test(value)) fill = value;
		},
		font: '',
		save() {}, restore() {}, translate() {},
		setTransform(a, b, c, d, e, f) {
			transformed = !(a === 1 && b === 0 && c === 0 && d === 1 && e === 0 && f === 0);
			tx = e;
			ty = f;
		},
		clearRect() {
			clears++;
		},
		fillRect() {
			fills++;
		},
		fillText() {},
		beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() {},
		createRadialGradient: () => ({addColorStop: (at, colour) => gradient.push(colour)}),
		createPattern: () => ({pattern: true}),
		createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}),
		putImageData() {},
		drawImage(...args) {
			drawCalls++;
			if (args.length === 5) kept.push({width: args[3], height: args[4]});
			if (args.length !== 9) return;
			cells.push(args[1] / 64);
			if (transformed) points.push({x: tx / 2, y: ty / 2});
			else points.push({x: (args[5] + args[7] / 2) / 2, y: (args[6] + args[8] / 2) / 2});
		},
	};
}

function makeElement(tag) {
	const classes = new Set();
	const el = {
		tagName: tag,
		style: {},
		attributes: {},
		width: 0,
		height: 0,
		children: [],
		classList: {
			add: (...names) => names.forEach(n => classes.add(n)),
			remove: (...names) => names.forEach(n => classes.delete(n)),
			contains: n => classes.has(n),
		},
		set className(value) {
			classes.clear();
			value.split(/\s+/).filter(Boolean).forEach(n => classes.add(n));
		},
		get className() {
			return [...classes].join(' ');
		},
		set id(value) {
			el._id = value;
			byId[value] = el;
		},
		get id() {
			return el._id;
		},
		getContext: () => el._ctx ??= makeContext(),
		setAttribute(name, value) {
			el.attributes[name] = String(value);
		},
		getBoundingClientRect: () => ({left: 0, top: 0, width: 1200, height: 800}),
		closest(selector) {
			if (selector.split('[').length !== selector.split(']').length) throw new SyntaxError(`'${selector}' is not a valid selector`);
			return null;
		},
		appendChild(child) {
			el.children.push(child);
			child._parent = el;
			return child;
		},
		remove() {
			if (!el._parent) return;
			const list = el._parent.children;
			const index = list.indexOf(el);
			if (index > -1) list.splice(index, 1);
			if (el._id) delete byId[el._id];
			el._parent = null;
		},
	};
	return el;
}

const head = makeElement('head');
const body = makeElement('body');

let reducedMotion = false;
const listeners = {};

global.document = {
	head,
	body,
	hidden: false,
	hasFocus: () => true,
	createElement: makeElement,
	getElementById: id => byId[id] ?? null,
	querySelector: selector => byId[selector.replace('#', '')] ?? body.children.find(el => el.classList.contains(selector.replace('.', ''))) ?? null,
	addEventListener: (name, fn) => (listeners[name] ??= []).push(fn),
	removeEventListener: (name, fn) => {
		const list = listeners[name] ?? [];
		const index = list.indexOf(fn);
		if (index > -1) list.splice(index, 1);
	},
};

global.window = {
	innerWidth: 1200,
	innerHeight: 800,
	devicePixelRatio: 2,
	matchMedia: query => ({
		matches: query.includes('reduced-motion') ? reducedMotion : false,
		addEventListener: (name, fn) => global.document.addEventListener(`motion${name}`, fn),
		removeEventListener: (name, fn) => global.document.removeEventListener(`motion${name}`, fn),
	}),
	addEventListener: global.document.addEventListener,
	removeEventListener: global.document.removeEventListener,
};

global.navigator = {deviceMemory: 8, hardwareConcurrency: 12};
global.performance = {now: () => now};
global.requestAnimationFrame = fn => {
	rafQueue.push({id: ++rafId, fn});
	return rafId;
};
global.cancelAnimationFrame = id => {
	rafQueue = rafQueue.filter(entry => entry.id !== id);
};

function fire(name, event = {}) {
	for (const fn of (listeners[name] ?? []).slice()) fn(event);
}

function frames(count, dtMs = 16) {
	for (let i = 0; i < count; i++) {
		if (!rafQueue.length) return i;
		const batch = rafQueue;
		rafQueue = [];
		now += dtMs;
		for (const entry of batch) entry.fn(now);
	}
	return count;
}

function drain(limit = 600) {
	frames(limit);
	points = [];
}

const Fireworks = require('./fireworks.js');

const quiet = {show: {enabled: false}, pointer: {click: false}, trailFade: 0, trailSweep: 0, fadeOut: 0};
Fireworks.set(quiet);

// A one-shot on a page that never called start() has to build its own stage and then let the loop sleep again
let idled = 0;
Fireworks.on('idle', () => idled++);
Fireworks.burst({x: 600, y: 300}, {count: 40, life: 0.5, gravity: 0, flicker: 0, flash: 0, pistil: null});
assert.strictEqual(body.children.length, 1, 'burst should create the page canvas on its own');
assert.strictEqual(Fireworks.state().particles, 40, 'burst should spawn its full count');
assert.ok(rafQueue.length, 'burst should wake the loop');

drawCalls = 0;
frames(2);
assert.strictEqual(drawCalls, 80, `expected 80 draws over 2 frames, got ${drawCalls}`);

frames(200);
assert.strictEqual(Fireworks.state().particles, 0, 'every spark should die at the end of its life');
assert.strictEqual(rafQueue.length, 0, 'an empty pool should stop scheduling frames');
assert.strictEqual(idled, 1, 'idle should fire once when the pool empties');

// Slots have to come back to the free list, or the second burst spawns nothing
Fireworks.burst({x: 600, y: 300}, {count: 40, life: 0.5, flash: 0, pistil: null});
assert.strictEqual(Fireworks.state().particles, 40, 'freed slots should be reusable');
drain();

Fireworks.set({maxParticles: 64});
Fireworks.burst({x: 600, y: 300}, {count: 500, life: 2, gravity: 0});
assert.strictEqual(Fireworks.state().particles, 64, 'a burst over the cap should fill the pool, not overflow it');
drain();
Fireworks.set({maxParticles: 3000});

// Fractions are stage-relative, so a caller can aim without reading the viewport
points = [];
Fireworks.burst({x: 0.5, y: 0.25}, {count: 1, speed: 0, life: 2, gravity: 0, drag: 0, flicker: 0, flash: 0, pistil: null});
frames(1);
assert.strictEqual(points.length, 1, 'one spark should draw');
assert.ok(Math.abs(points[0].x - 600) < 4 && Math.abs(points[0].y - 200) < 4, `fraction should resolve to (600, 200), got ${JSON.stringify(points[0])}`);
drain();

Fireworks.burst({x: 600, y: 100}, {count: 1, speed: 0, life: 1, gravity: 200, drag: 0, flicker: 0, flash: 0, pistil: null});
frames(1);
const firstY = points[0].y;
points = [];
frames(20);
assert.ok(points[points.length - 1].y > firstY, 'gravity should carry a still spark downward');
drain();

// Off-stage sparks are recycled rather than integrated forever
Fireworks.burst({x: 600, y: 790}, {count: 20, speed: 200, life: 20, gravity: 800, drag: 0});
frames(120);
assert.strictEqual(Fireworks.state().particles, 0, 'sparks leaving the stage should be killed');

clears = 0;
fills = 0;
Fireworks.set({trailFade: 0.2});
Fireworks.burst({x: 600, y: 300}, {count: 10, life: 1});
frames(3);
assert.ok(fills >= 3, 'trailFade should fade the canvas each frame instead of clearing it');
assert.strictEqual(clears, 0, 'trailSweep 0 should leave the afterimage alone');

// The fade alone can never finish the job, so the sweep ramps it up to a clear rather than cutting to one
Fireworks.set({trailSweep: 0.05, trailSweepTime: 0.3});
clears = 0;
fills = 0;
frames(3);
assert.strictEqual(clears, 0, 'the sweep should fade the residue out, not wipe it in one frame');
assert.ok(fills >= 3, 'the sweep should still be fading each frame it runs');
frames(30);
assert.ok(clears > 0, 'the sweep should end on a clear once the fade has taken the residue down');
Fireworks.set({trailFade: 0, trailSweep: 0});
drain();

// trailFade is per sixtieth of a second, so two 120Hz frames fade as much as one 60Hz frame and the trails keep their length
const fadeOf = ctx => parseFloat(ctx.fillStyle.match(/([\d.]+)\)$/)[1]);
Fireworks.set({trailFade: 0.12, trailSweep: 0});
Fireworks.burst({x: 600, y: 300}, {count: 4, life: 1});
const fadeCtx = body.children[0].getContext('2d');
frames(1, 1000 / 60);
const fadeAt60 = fadeOf(fadeCtx);
frames(1, 1000 / 120);
const fadeAt120 = fadeOf(fadeCtx);
assert.ok(Math.abs(fadeAt60 - 0.12) < 0.001, `a 60Hz frame should fade by trailFade itself, got ${fadeAt60}`);
assert.ok(Math.abs((1 - fadeAt120) ** 2 - (1 - fadeAt60)) < 0.001, `two 120Hz frames should fade as much as one 60Hz frame, got ${fadeAt120}`);
assert.strictEqual(body.children[0].attributes['aria-hidden'], 'true', 'the canvas is decoration, so it should be hidden from assistive tech');
assert.strictEqual(body.children[0].attributes.role, 'presentation', 'the canvas should carry the presentation role');
Fireworks.set({trailFade: 0, trailSweep: 0});
drain();

Fireworks.set({maxParticles: 'lots'});
assert.strictEqual(Fireworks.get('maxParticles'), 3000, 'validation should drop a wrong type and keep the old value');

// A rocket starts outside the stage, or it pops into being on the edge it launched from
points = [];
Fireworks.launch({from: 'bottom', to: {x: 600, y: 200}, rocket: {exhaust: 0}});
frames(1);
assert.ok(points[0].y > 800, `a bottom launch should start below the stage, got ${points[0].y}`);
drain();

Fireworks.launch({from: 'bottom', to: {x: 600, y: 200}, rocket: {exhaust: 40}});
frames(6);
assert.ok(Fireworks.state().particles > 1, 'a rocket with exhaust should leave sparks behind it');
drain();

// Flight: a rocket has to arrive on its target, whichever way the arc is bent
let lastBurst = null;
Fireworks.on('burst', detail => (lastBurst = detail));

for (const curveSide of ['left', 'right', 'outward', 'random']) {
	points = [];
	lastBurst = null;
	// Exhaust off, so the only thing drawing each frame is the rocket itself
	Fireworks.launch({from: {x: 300, y: 799}, to: {x: 800, y: 200}, flight: {curve: 0.25, curveSide}, rocket: {exhaust: 0}, shell: 'peony'});
	const path = [];
	for (let i = 0; i < 200 && !lastBurst; i++) {
		points = [];
		frames(1);
		if (points.length === 1) path.push(points[0]);
	}
	assert.ok(lastBurst, `a ${curveSide} rocket should detonate`);
	assert.ok(Math.abs(lastBurst.x - 800) < 1 && Math.abs(lastBurst.y - 200) < 1, `a ${curveSide} rocket should burst on its target, got ${JSON.stringify(lastBurst)}`);

	const last = path[path.length - 1];
	assert.ok(Math.hypot(last.x - 800, last.y - 200) < 25, `a ${curveSide} rocket should fly all the way in, ended ${JSON.stringify(last)}`);

	// Curvature that changes sign is the zigzag the flight model exists to avoid
	let sign = 0;
	for (let i = 2; i < path.length; i++) {
		const ax = path[i - 1].x - path[i - 2].x;
		const ay = path[i - 1].y - path[i - 2].y;
		const bx = path[i].x - path[i - 1].x;
		const by = path[i].y - path[i - 1].y;
		const cross = ax * by - ay * bx;
		if (Math.abs(cross) < 0.5) continue;
		const next = cross > 0 ? 1 : -1;
		if (sign === 0) sign = next;
		assert.strictEqual(next, sign, `a ${curveSide} rocket curved both ways at sample ${i}`);
	}
	drain();
}

for (const from of ['bottom', 'top', 'left', 'right']) {
	lastBurst = null;
	Fireworks.launch({from, to: {x: 640, y: 300}, flight: {mode: 'ballistic'}, shell: 'ring'});
	for (let i = 0; i < 200 && !lastBurst; i++) frames(1);
	assert.ok(lastBurst, `a ballistic rocket from the ${from} should detonate`);
	assert.ok(Math.abs(lastBurst.x - 640) < 1 && Math.abs(lastBurst.y - 300) < 1, `a ballistic rocket from the ${from} should burst on its target`);
	drain();
}

// Salvos are queued on the loop clock, so they fire over time rather than all at once
Fireworks.launch({count: 4, stagger: 200, to: 'sky'});
assert.strictEqual(Fireworks.state().queued, 3, 'a staggered salvo should queue the rockets after the first');
frames(80);
assert.strictEqual(Fireworks.state().queued, 0, 'the queue should drain as the clock passes each launch');
drain();

// stagger is the gap between one rocket and the next, so a salvo goes off in order and never two at once
const launchTimes = [];
const stampLaunch = () => launchTimes.push(now);
Fireworks.on('launch', stampLaunch);
for (let salvo = 0; salvo < 40; salvo++) {
	launchTimes.length = 0;
	Fireworks.launch({count: 6, stagger: [60, 180], to: 'sky', rocket: {exhaust: 0}});
	frames(300, 4);
	const gaps = launchTimes.slice(1).map((time, n) => time - launchTimes[n]);
	assert.ok(gaps.every(gap => gap >= 56), `every gap in a salvo should be at least the shortest stagger, got ${gaps}`);
	drain();
}

// Two salvos can overlap, and the later one's early rocket must not wait behind the first one's late rocket
launchTimes.length = 0;
const salvoStart = now;
Fireworks.launch({count: 2, stagger: 500, to: 'sky'});
Fireworks.launch({count: 2, stagger: 100, to: 'sky'});
frames(40);
assert.strictEqual(launchTimes.length, 4, 'both salvos should have fired');
assert.ok(launchTimes[2] - salvoStart < 200, `the 100ms rocket should not wait for the 500ms one, it went at ${launchTimes[2] - salvoStart}ms`);
Fireworks.off('launch', stampLaunch);
drain();

// The browser hands the newer syntaxes back as written, and an alpha put in the wrong place turns the spark into a solid square
const halo = colour => {
	gradient = [];
	Fireworks.burst({x: 600, y: 300}, {count: 1, colour, flash: 0, pistil: null});
	return gradient.slice(-2);
};
assert.deepStrictEqual(halo('#102030'), ['rgba(16,32,48,0.55)', 'rgba(16,32,48,0)'], 'a hex colour should fade out to nothing');
assert.deepStrictEqual(halo('rgba(9, 8, 7, 0.5)'), ['rgba(9, 8, 7, 0.55)', 'rgba(9, 8, 7, 0)'], 'and one with an alpha');
assert.deepStrictEqual(halo('oklch(0.7 0.2 30)'), ['oklch(0.7 0.2 30 / 0.55)', 'oklch(0.7 0.2 30 / 0)'], 'and an oklch one');
assert.deepStrictEqual(halo('color(srgb 1 0.3 0.2 / 0.5)'), ['color(srgb 1 0.3 0.2 / 0.55)', 'color(srgb 1 0.3 0.2 / 0)'], 'and one with its alpha after a slash');
drain();

// A full atlas takes back cells nothing is using, so a page making up colours as it goes never runs out
const cellsOver = (spec, count = 60) => {
	Fireworks.burst({x: 600, y: 300}, {count: 1, speed: 0, life: 1, gravity: 0, flash: 0, pistil: null, colour: '#ff0000', ...spec});
	cells = [];
	frames(count);
	drain();
	return cells;
};
const [redCell] = cellsOver({}, 1);
const [blueCell] = cellsOver({colour: '#0000ff'}, 1);
assert.notStrictEqual(redCell, blueCell, 'two colours should have a sprite each');
const spark = {count: 1, speed: 0, life: 1, gravity: 0, drag: 0, flicker: 0, flash: 0, pistil: null};
const hex = n => `#${(0x100000 + n * 4099).toString(16)}`;
Fireworks.burst({x: 100, y: 100}, {...spark, life: 20, colour: '#0000ff'});
Fireworks.launch({from: {x: 300, y: 700}, to: {x: 300, y: 100}, flight: {speed: 60}, rocket: {exhaust: 0, colour: '#0000ff'}, shell: {...spark, colour: '#00ff00', life: 0.2}});
const handedOut = new Set();
for (let n = 0; n < 200; n++) {
	Fireworks.burst({x: 600, y: 300}, {...spark, life: 0.02, colour: hex(n)});
	cells = [];
	frames(1);
	assert.strictEqual(cells.length, 3, 'the two held sparks and the new one should draw');
	assert.strictEqual(cells[0], blueCell, 'a cell in use should stay with the spark using it');
	assert.notStrictEqual(cells[2], blueCell, 'and not be handed to another colour');
	handedOut.add(cells[2]);
	frames(1);
}
assert.ok(handedOut.size > 20, `new colours should get cells of their own, got ${handedOut.size}`);
assert.strictEqual(Fireworks.state().sprites, 64, 'the atlas should stay at its cap');
drain(2000);
assert.deepStrictEqual(cellsOver({colour: hex(500)}, 1), cellsOver({colour: hex(500)}, 1), 'a colour should keep its cell while there is room');
for (const name of Fireworks.shells) {
	Fireworks.burst({x: 600, y: 300}, name);
	frames(2);
}
drain(2000);

for (const name of Fireworks.shells) {
	lastBurst = null;
	Fireworks.burst({x: 600, y: 300}, name);
	assert.ok(lastBurst && lastBurst.count > 0, `shell "${name}" should spawn sparks`);
	frames(20);
	drain();
}

assert.strictEqual(Fireworks.shell('nope'), null, 'an unknown shell should read back as null');
assert.strictEqual(Fireworks.shell('willow').colour, 'gold', 'a built-in shell should read back merged over the base');
assert.ok(Array.isArray(Fireworks.shell('peony').count), 'a shell read back should carry the base fields too');

Fireworks.registerShell('tiny', {count: 5, life: 0.2, colour: '#ff0000'});
lastBurst = null;
Fireworks.burst({x: 600, y: 300}, 'tiny');
assert.strictEqual(lastBurst.count, 5, 'a registered shell should be usable by name');
drain();

Fireworks.burst({x: 600, y: 300}, 'nonsense');
assert.ok(lastBurst.count > 0, 'an unknown shell should warn and fall back rather than throw');
drain();

// The show has to keep the loop alive between rockets, or it sleeps in the gap and never fires again
let launches = 0;
Fireworks.on('launch', () => launches++);
Fireworks.start({show: {enabled: true, rate: 4, salvo: {chance: 0}, shells: {peony: 1}}});
assert.strictEqual(Fireworks.running, true, 'start should mark the library running');
frames(120);
assert.ok(launches >= 3, `the show should launch on its own, got ${launches}`);
assert.ok(rafQueue.length, 'the show should keep the loop running');

Fireworks.stopShow();
assert.strictEqual(Fireworks.state().show, false, 'stopShow should clear the show');
drain(900);
assert.strictEqual(rafQueue.length, 0, 'the loop should sleep once the show stops and the pool empties');

// Pointer clicks launch from the window listener, and anything matching ignore is left alone
launches = 0;
Fireworks.set({pointer: {click: 'launch'}});
fire('click', {clientX: 400, clientY: 500, target: {closest: () => null}});
assert.strictEqual(launches, 1, 'a pointer click should launch');
fire('click', {clientX: 400, clientY: 500, target: {closest: () => ({})}});
assert.strictEqual(launches, 1, 'a click on an ignored element should do nothing');

// A click goes through the pointer, since a point of 1 or less would be read as a fraction of the stage
Fireworks.set({pointer: {click: 'burst'}});
lastBurst = null;
fire('click', {clientX: 1, clientY: 0.5, target: {closest: () => null}});
assert.ok(lastBurst && lastBurst.x === 1 && lastBurst.y === 0.5, `a click on the first pixel should burst there, got ${lastBurst && `${lastBurst.x}, ${lastBurst.y}`}`);
Fireworks.set({pointer: {click: false}});
fire('click', {clientX: 400, clientY: 500, target: {closest: () => null}});
assert.strictEqual(launches, 1, 'pointer click false should unbind');
drain();

// A display capped at 30fps, as Low Power Mode and battery saving do, is not load and must not shrink the bursts
Fireworks.set({autoDegrade: true, targetFps: 50});
Fireworks.burst({x: 600, y: 300}, {count: 200, life: 4});
frames(60, 33);
assert.strictEqual(Fireworks.state().scale, 1, `a steady 30fps should be read as the display's cap, scale was ${Fireworks.state().scale}`);
Fireworks.stop();

let degrades = 0;
Fireworks.on('degrade', () => degrades++);
Fireworks.set({autoDegrade: true, targetFps: 50});
Fireworks.burst({x: 600, y: 300}, {count: 200, life: 20});
frames(11, 100);
const firstCut = Fireworks.state().scale;
assert.ok(firstCut < 1, `the governor should shed at 10fps, scale was ${firstCut}`);
frames(17, 100);
assert.strictEqual(Fireworks.state().scale, firstCut, 'and give a cut time to show before the next');
frames(20, 100);
assert.ok(Fireworks.state().scale < firstCut, 'then cut again if it was not enough');
assert.ok(degrades > 0, 'shedding should fire degrade');
const shed = Fireworks.state().scale;
assert.strictEqual(Fireworks.state().degradeScale, shed, 'the name snow-fx and critter-fx use should read the same');
frames(600, 8);
assert.ok(Fireworks.state().scale > shed, 'the governor should recover once frames are cheap');
Fireworks.stop();

// Left running in a hidden tab, the browser's own throttling is not load either
Fireworks.set({pauseWhenHidden: false});
Fireworks.burst({x: 600, y: 300}, {count: 5, life: 20});
global.document.hidden = true;
frames(8, 1000);
assert.strictEqual(Fireworks.state().scale, 1, 'a hidden tab should not shrink the bursts');
global.document.hidden = false;
Fireworks.stop();
Fireworks.set({pauseWhenHidden: true});

global.document.hidden = true;
fire('visibilitychange');
assert.strictEqual(rafQueue.length, 0, 'a hidden document should cancel the frame request');
Fireworks.burst({x: 600, y: 300}, {count: 10, life: 2});
assert.strictEqual(rafQueue.length, 0, 'a burst on a hidden tab should not start the loop');
global.document.hidden = false;
fire('visibilitychange');
assert.ok(rafQueue.length, 'returning to the tab should restart the loop');

Fireworks.pause();
assert.strictEqual(rafQueue.length, 0, 'pause should cancel the frame request');
frames(2);
assert.ok(Fireworks.state().particles > 0, 'a paused run should keep its particles');
Fireworks.resume();
assert.ok(rafQueue.length, 'resume should restart the loop');
drain();

Fireworks.stop();
assert.strictEqual(Fireworks.running, false, 'stop should clear running');
assert.strictEqual(body.children.length, 0, 'stop should remove the canvas');
assert.strictEqual(rafQueue.length, 0, 'stop should cancel the frame request');
assert.strictEqual(Fireworks.state().particles, 0, 'stop should empty the pool');

// A restart measures its own frames rather than inheriting whatever the last run was cut down to
Fireworks.burst({x: 600, y: 300}, {count: 200, life: 4});
frames(30, 100);
assert.ok(Fireworks.state().scale < 1, 'the governor should have shed before the stop');
Fireworks.stop();
assert.strictEqual(Fireworks.state().scale, 1, 'stop should hand the next run a full scale');

// [refresh rate, cap, frames expected in ten seconds]
for (const [hz, maxFps, expected] of [[60, 0, 600], [60, 30, 300], [60, 40, 400], [60, 20, 200], [60, 10, 100], [144, 60, 600], [165, 125, 1250], [30, 60, 300]]) {
	Fireworks.set({maxFps});
	Fireworks.burst({x: 600, y: 300}, {...spark, life: 20});
	let ticks = 0;
	let travelled = 0;
	const count = ({dt}) => {
		ticks++;
		travelled += dt;
	};
	Fireworks.on('tick', count);
	frames(hz * 10, 1000 / hz);
	Fireworks.off('tick', count);
	assert.ok(Math.abs(ticks - expected) <= 3, `maxFps ${maxFps} at ${hz}Hz should draw about ${expected} frames, drew ${ticks}`);
	assert.ok(Math.abs(travelled - 10) < 0.2, `maxFps ${maxFps} at ${hz}Hz should not slow the sparks down, ten seconds moved them ${travelled.toFixed(2)}`);
	assert.ok(Math.abs(Fireworks.state().fps - expected / 10) < 2.5, `maxFps ${maxFps} at ${hz}Hz should read about ${expected / 10}fps, read ${Fireworks.state().fps.toFixed(1)}`);
	assert.strictEqual(Fireworks.state().scale, 1, `maxFps ${maxFps} at ${hz}Hz is a choice, not load`);
	Fireworks.stop();
}
Fireworks.set({maxFps: 40});
Fireworks.burst({x: 600, y: 300}, {...spark, life: 20});
frames(60, 100);
assert.ok(Fireworks.state().scale < 1, 'real load should still shrink the bursts under a cap');
Fireworks.stop();
Fireworks.set({maxFps: 0});

reducedMotion = true;
Fireworks.set({respectReducedMotion: 'reduce'});
Fireworks.start({show: {enabled: true}});
assert.strictEqual(Fireworks.state().show, false, 'reduce should keep the auto show off');
Fireworks.burst({x: 600, y: 300}, {count: 100, life: 1});
const thinned = Fireworks.state().particles;
assert.ok(thinned > 0 && thinned < 100, `reduce should thin an explicit burst, got ${thinned}`);
drain();
Fireworks.stop();

Fireworks.set({respectReducedMotion: 'block'});
Fireworks.burst({x: 600, y: 300}, {count: 100, life: 1});
assert.strictEqual(Fireworks.state().particles, 0, 'block should stop a burst outright');

let blockedReason = null;
Fireworks.on('blocked', detail => (blockedReason = detail.reason));
Fireworks.start();
assert.strictEqual(Fireworks.running, false, 'block should stop start under reduced motion');
assert.strictEqual(blockedReason, 'reduced-motion', 'blocked should carry the reason');
reducedMotion = false;

// Turned on partway through, the setting stops the show there and then rather than at the next start()
const turnMotion = value => {
	reducedMotion = value;
	fire('motionchange');
};
let blocks = 0;
const countBlock = () => blocks++;
Fireworks.on('blocked', countBlock);
Fireworks.start({respectReducedMotion: 'reduce', show: {enabled: true, rate: 30, salvo: {chance: 1, count: 6, stagger: 300}}});
frames(20);
Fireworks.launch({count: 2, stagger: 5000});
assert.ok(Fireworks.state().queued > 1, 'the show should have salvos waiting');
const inAir = Fireworks.state().particles;
turnMotion(true);
assert.strictEqual(Fireworks.state().show, false, 'reduce should stop a running show');
assert.strictEqual(Fireworks.state().queued, 1, 'and drop the rest of its salvos, but not a call the page made');
assert.ok(Fireworks.running && inAir > 0 && Fireworks.state().particles === inAir, 'and leave what is in the air to finish');
assert.strictEqual(blocks, 0, 'reduce should not report a block, since calls still go through');
turnMotion(false);
assert.strictEqual(Fireworks.state().show, false, 'turning it off again should not bring the show back');

Fireworks.show();
Fireworks.set({respectReducedMotion: 'block'});
assert.strictEqual(Fireworks.running, true, 'block should leave it running while the setting is off');
turnMotion(true);
assert.strictEqual(Fireworks.running, false, 'block should stop everything');
assert.strictEqual(blocks, 1, 'and say why');
assert.strictEqual((listeners.motionchange ?? []).length, 0, 'stop should take the listener off');
turnMotion(false);

Fireworks.start({respectReducedMotion: 'ignore'});
turnMotion(true);
assert.ok(Fireworks.running && Fireworks.state().show, 'ignore should carry on');
Fireworks.set({respectReducedMotion: 'block'});
assert.strictEqual(Fireworks.running, false, 'switching to block with the setting already on should stop it too');
turnMotion(false);
Fireworks.off('blocked', countBlock);
Fireworks.setDefaults({respectReducedMotion: 'block'});
Fireworks.start({respectReducedMotion: 'ignore'});
turnMotion(true);
Fireworks.reset();
assert.strictEqual(Fireworks.running, false, 'a reset() that brings block back should stop it as well');
turnMotion(false);
Fireworks.setDefaults({respectReducedMotion: 'reduce'});
Fireworks.reset();
const matchMedia = window.matchMedia;
window.matchMedia = query => ({matches: matchMedia(query).matches});
assert.doesNotThrow(() => Fireworks.start().stop({fade: false}), 'a browser that cannot listen to the setting should still start');
window.matchMedia = matchMedia;

Fireworks.reset();
assert.strictEqual(Fireworks.get('respectReducedMotion'), 'reduce', 'reset should restore defaults');
Fireworks.set(quiet);
drain();

// A handler can call stop() in the middle of a step, after which the step must neither draw nor spawn into the emptied pool
let stopBursts = 0;
const stopOnBurst = () => {
	stopBursts++;
	Fireworks.stop();
};
Fireworks.on('burst', stopOnBurst);
Fireworks.launch({count: 3, to: {x: 600, y: 300}});
assert.doesNotThrow(() => frames(300), 'stop() from a burst handler should not break the next frame');
assert.strictEqual(stopBursts, 1, 'nothing should burst after the stop');
assert.strictEqual(Fireworks.state().particles, 0, 'a stop from a handler should leave the pool empty');
assert.strictEqual(rafQueue.length, 0, 'a stop from a handler should leave no frame scheduled');
Fireworks.off('burst', stopOnBurst);

// A set() that resizes the pool swaps it out mid-step just as stop() does, and the step must leave the new one alone
let idles = 0;
const countIdle = () => idles++;
const resizeOnBurst = () => Fireworks.set({maxParticles: Fireworks.state().pool === 3000 ? 2500 : 3000});
Fireworks.on('idle', countIdle);
Fireworks.on('burst', resizeOnBurst);
Fireworks.launch({count: 2, to: {x: 600, y: 300}});
assert.doesNotThrow(() => frames(600), 'resizing the pool from a burst handler should not break the next frame');
Fireworks.off('burst', resizeOnBurst);
Fireworks.off('idle', countIdle);
assert.ok(Fireworks.state().particles >= 0, `the particle count should survive a resize mid-step, got ${Fireworks.state().particles}`);
assert.ok(idles > 0 && rafQueue.length === 0, 'the loop should still go to sleep after a handler resized the pool');
Fireworks.set({maxParticles: 3000});

// Rockets and embers hold their shell by index, so a full shell list has to keep the ones still in flight
let smallBursts = 0;
const countSmall = ({count}) => {
	if (count === 2) smallBursts++;
};
Fireworks.on('burst', countSmall);
Fireworks.start({
	show: {enabled: false},
	rocket: {exhaust: 20},
});
const shellRuns = 4200;
assert.doesNotThrow(() => {
	for (let n = 0; n < shellRuns; n++) {
		Fireworks.launch({to: {x: 600, y: 300}, shell: {shell: 'peony', count: 2, life: 0.2, pistil: null, flash: 0, trail: 'embers', emberRate: 10}});
		frames(1);
	}
}, 'a full shell list should not strand anything in flight');
Fireworks.stopShow();
drain();
assert.strictEqual(smallBursts, shellRuns, 'every rocket should still burst with its own shell after the list compacts');
Fireworks.off('burst', countSmall);

// Tuning the show must not undo a stopShow() or a show() made by hand
Fireworks.set({show: {rate: 3}});
assert.strictEqual(Fireworks.state().show, false, 'set() should leave a stopped show stopped');
Fireworks.set({show: {enabled: false}});
Fireworks.show();
Fireworks.set({show: {rate: 2}});
assert.strictEqual(Fireworks.state().show, true, 'set() should leave a show started by hand running');
Fireworks.stop();
Fireworks.set(quiet);

// One bare burst on a page that never called start() must not turn the page's clicks into launches
Fireworks.set({pointer: {click: 'launch'}});
Fireworks.burst({x: 600, y: 300}, {count: 4, life: 0.2});
assert.strictEqual((listeners.click ?? []).length, 0, 'a bare burst should not bind the click listener');
drain();
Fireworks.stop();
Fireworks.set(quiet);

reducedMotion = true;
Fireworks.set({respectReducedMotion: 'block'});
Fireworks.burst({x: 600, y: 300});
assert.strictEqual(body.children.length, 0, 'a blocked burst should not build the stage');
reducedMotion = false;
Fireworks.reset();
Fireworks.set(quiet);

// Bad values stop at the boundary, so nothing reaches a frame that could throw from inside it
Fireworks.registerShell('typo', {colour: 'rainbows', count: 'lots', pattern: 'cube', pistil: {colour: ['#fff', 'nope'], size: 2}});
const typo = Fireworks.shell('typo');
assert.strictEqual(typo.colour, 'rainbow', 'an unparsable shell colour should fall back to the base');
assert.deepStrictEqual(typo.count, [110, 160], 'a non-numeric count should fall back to the base');
assert.strictEqual(typo.pattern, 'sphere', 'an unknown pattern should fall back to the base');
assert.strictEqual(typo.pistil.colour, undefined, 'a colour list with a bad entry should be dropped from the pistil');
assert.strictEqual(typo.pistil.size, 2, 'the good pistil fields should survive');
Fireworks.registerShell('lists', {colour: ['#ff2d95', 'gold', 'hsl(190, 100%, 60%)']});
assert.strictEqual(Fireworks.shell('lists').colour.length, 3, 'a list of good colours should pass');

Fireworks.set({
	show: {rate: 'fast', from: 42, shells: {peony: -1}},
	flight: {mode: 'teleport'},
	rocket: {colour: 'nope'},
	pointer: {ignore: 'a, [data-x'},
	respectReducedMotion: 'off',
});
assert.deepStrictEqual(Fireworks.get('show').rate, [0.4, 1], 'a nested bad range should be ignored');
assert.strictEqual(Fireworks.get('show').from, 'bottom', 'a bad position should be ignored');
assert.strictEqual(Fireworks.get('show').shells.peony, 3, 'a negative weight should be ignored');
assert.strictEqual(Fireworks.get('flight').mode, 'guided', 'an unknown flight mode should be ignored');
assert.strictEqual(Fireworks.get('rocket').colour, null, 'an unparsable rocket colour should be ignored');
assert.ok(Fireworks.get('pointer').ignore.includes('data-fireworks-ignore'), 'a selector that cannot parse should be ignored');
assert.strictEqual(Fireworks.get('respectReducedMotion'), 'reduce', 'an unknown reduced motion mode should be ignored');
// A key the library does not know is a typo far more often than not, so it is named and left out
Fireworks.set({show: {rates: 3}, trialFade: 0.2});
assert.strictEqual(Fireworks.get('show').rates, undefined, 'an unknown nested key should be left out');
assert.strictEqual(Fireworks.get('trialFade'), undefined, 'an unknown key should be left out');
assert.ok(Fireworks.debugInfo().warnings.some(warning => warning.includes('"show.rates"')), 'an unknown key should be named in a warning');
Fireworks.registerShell('misspelt', {cuont: 300, colour: 'gold'});
assert.strictEqual(Fireworks.shell('misspelt').cuont, undefined, 'an unknown shell field should be left out');
assert.strictEqual(Fireworks.shell('misspelt').colour, 'gold', 'the rest of the shell should survive');

// snow-fx and critter-fx take a boolean here, so the same config has to work
Fireworks.set({respectReducedMotion: false});
assert.strictEqual(Fireworks.get('respectReducedMotion'), 'ignore', 'false should read as ignore');
Fireworks.set({respectReducedMotion: true});
assert.strictEqual(Fireworks.get('respectReducedMotion'), 'block', 'true should read as block');
Fireworks.set({respectReducedMotion: 'reduce'});

Fireworks.set({show: {from: 'botom'}});
assert.strictEqual(Fireworks.get('show').from, 'bottom', 'an unknown position keyword should be ignored');
lastBurst = null;
Fireworks.burst('nowhere', {count: 1, life: 0.1});
assert.ok(lastBurst && lastBurst.y < 800 * 0.6, `a burst at an unknown position should fall back to the sky, got y ${lastBurst && lastBurst.y}`);
let launchedFrom = null;
const recordFrom = detail => (launchedFrom = detail);
Fireworks.on('launch', recordFrom);
Fireworks.launch({from: 'nowhere', form: 'left', to: 'sky'});
Fireworks.off('launch', recordFrom);
assert.ok(launchedFrom && launchedFrom.y >= 800, 'a launch from an unknown position should fall back to the bottom edge');
assert.ok(Fireworks.debugInfo().warnings.some(warning => warning.includes('"form"')), 'an unknown launch option should be named in a warning');
drain();

Fireworks.set({show: {from: {x: 0.2, y: 0.9}}, skyZone: {x: 0.5}});
assert.deepStrictEqual(Fireworks.get('show').from, {x: 0.2, y: 0.9}, 'a fixed point should pass as a position');
Fireworks.burst('sky', {count: 1, life: 0.1});
drain();
Fireworks.reset();
Fireworks.set(quiet);

// Zero is a number like any other to the checks, so each place it would stall the loop or divide has to cope with it
Fireworks.burst({x: 600, y: 300}, {count: 5, life: 0, flash: 0, pistil: null});
Fireworks.burst({x: 600, y: 300}, {count: 5, life: 0.5, trail: 'embers', emberRate: 30, emberLife: 0, flash: 0, pistil: null});
frames(300);
assert.strictEqual(Fireworks.state().particles, 0, 'sparks and embers with no life should still hand their slots back');
assert.strictEqual(rafQueue.length, 0, 'and let the loop sleep');
points = [];
Fireworks.burst({x: 600, y: 300}, {count: 3, size: 0, speed: 300, flash: 0, pistil: null});
frames(3);
assert.strictEqual(points.length, 0, 'a spark with no size should not be drawn, let alone somewhere else');
drain();
lastBurst = null;
Fireworks.launch({to: {x: 600, y: 300}, flight: {speed: 0}});
frames(200);
assert.ok(lastBurst, 'a flight speed of 0 should be ignored rather than hang in the air for good');
Fireworks.set({maxDpr: 0});
assert.strictEqual(Fireworks.get('maxDpr'), 2, 'a pixel ratio of 0 should be ignored');
drain();

Fireworks.get('flight').speed[0] = 'fast';
Fireworks.get('flight').mode = 'teleport';
assert.ok(Fireworks.get('flight').speed[0] === 520 && Fireworks.get('flight').mode === 'guided', 'changing what get() hands back should not change the options behind the checks');

// Out of focus with pauseOnBlur, nothing but the focus coming back or the option going off may start the loop
let focused = true;
global.document.hasFocus = () => focused;
Fireworks.set({pauseOnBlur: true});
Fireworks.burst({x: 600, y: 300}, {count: 5, life: 3});
focused = false;
fire('blur');
Fireworks.burst({x: 600, y: 300}, {count: 5, life: 3});
Fireworks.set({trailSweep: 2});
assert.strictEqual(rafQueue.length, 0, 'a call made out of focus should not wake the loop');
assert.strictEqual(Fireworks.state().paused, true, 'state should say it is paused');
focused = true;
fire('focus');
assert.strictEqual(rafQueue.length, 1, 'the focus coming back should');
focused = false;
fire('blur');
Fireworks.set({pauseOnBlur: false});
assert.strictEqual(rafQueue.length, 1, 'and so should turning the option off');
Fireworks.set({pauseOnBlur: true});
assert.strictEqual(rafQueue.length, 0, 'turning it on out of focus should pause there and then');
focused = true;
Fireworks.set({pauseOnBlur: false, trailSweep: 0});
drain();

for (let n = 0; n < 5; n++) Fireworks.burst('sky', 'misnamed');
assert.strictEqual(Fireworks.debugInfo().warnings.filter(warning => warning.includes('"misnamed"')).length, 1, 'an unknown shell in a show should not push every other warning out of debugInfo');
drain();

// A phone hiding its address bar makes the window taller, and resizing a canvas wipes it
Fireworks.start({...quiet, maxDpr: 2});
Fireworks.burst({x: 600, y: 300}, {count: 5, life: 5, flash: 0, pistil: null});
frames(2);
kept = [];
window.innerHeight = 860;
fire('resize');
frames(1);
assert.strictEqual(body.children[0].height, 1720, 'the canvas should cover what the address bar gave up');
assert.deepStrictEqual(kept, [{width: 2400, height: 1600}], 'and keep the trails that are already drawn, at the size they were');
kept = [];
fire('resize');
frames(1);
assert.strictEqual(kept.length, 0, 'a resize to the same size should not redraw anything');
Fireworks.set({maxDpr: 1});
assert.deepStrictEqual(kept, [{width: 1200, height: 860}], 'and a new pixel ratio should scale them with it');
Fireworks.set({maxDpr: 2});
window.innerHeight = 800;
fire('resize');
drain();

// setDefaults() is for the next start(), and gives way to anything the page has set for itself
Fireworks.stop();
Fireworks.set({trailSweep: 7});
Fireworks.setDefaults({trailFade: 0.5, trailSweep: 1, show: {rate: 2}});
assert.strictEqual(Fireworks.get('trailFade'), 0, 'a set() should win over a default');
Fireworks.reset();
Fireworks.set({...quiet, trailSweep: 7});
Fireworks.setDefaults({edgeInset: 90});
Fireworks.start();
assert.strictEqual(Fireworks.get('edgeInset'), 90, 'a new default should reach the next start()');
assert.strictEqual(Fireworks.get('trailSweep'), 7, 'and leave what was set before it alone');
Fireworks.set({show: {rate: [1, 3]}});
assert.deepStrictEqual(Fireworks.get('show').rate, [1, 3], 'a range should still be allowed over a default that is a number');
Fireworks.stop();
Fireworks.setDefaults({trailFade: 0.12, trailSweep: 3, edgeInset: 40, show: {rate: [0.4, 1]}});
Fireworks.reset();
Fireworks.set(quiet);

const info = Fireworks.debugInfo();
const source = require('fs').readFileSync(require('path').join(__dirname, 'fireworks.js'), 'utf8');
const banner = source.match(/fireworks-fx v(\S+)/)[1];
assert.ok(!/\?\?=|\|\|=|&&=/.test(source), 'logical assignment is newer than the browsers in the README and the node in package.json');
assert.strictEqual(info.version, banner, 'debugInfo should report the version in the banner');
assert.ok(info.warnings.length > 0, 'debugInfo should carry the recent warnings');
assert.ok(info.options && info.state, 'debugInfo should carry the options and the state');

// The fade runs on a real timer, so these checks wait for it rather than driving frames
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function fades() {
	let stops = 0;
	const countStop = () => stops++;
	Fireworks.on('stop', countStop);

	// What is already up keeps flying while the canvas fades, and the stage only goes once the fade is done
	Fireworks.start({...quiet, fadeOut: 40});
	Fireworks.burst({x: 600, y: 300}, {count: 20, life: 2});
	const canvas = body.children[0];
	assert.ok(canvas.classList.contains('fireworksfx-visible'), 'a fresh canvas should be visible');
	Fireworks.stop();
	assert.strictEqual(Fireworks.running, false, 'stop should clear running straight away');
	assert.strictEqual(body.children.length, 1, 'the canvas should stay for the fade');
	assert.ok(!canvas.classList.contains('fireworksfx-visible'), 'stop should start the fade');
	assert.strictEqual(stops, 0, 'stop should not fire until the fade is done');
	frames(3);
	assert.ok(Fireworks.state().particles > 0, 'the sparks should keep flying while the canvas fades');
	await wait(80);
	assert.strictEqual(body.children.length, 0, 'the canvas should go once the fade is done');
	assert.strictEqual(stops, 1, 'stop should fire once the canvas is gone');
	assert.strictEqual(rafQueue.length, 0, 'nothing should be left running after the fade');

	// A start, or any call that needs the stage, takes it back mid fade rather than losing it to the old timer
	Fireworks.start({...quiet, fadeOut: 40});
	Fireworks.burst({x: 600, y: 300}, {count: 20, life: 2});
	Fireworks.stop();
	Fireworks.start();
	await wait(80);
	assert.strictEqual(body.children.length, 1, 'a start during the fade should keep the stage');
	assert.ok(body.children[0].classList.contains('fireworksfx-visible'), 'a start during the fade should bring the canvas back');
	assert.strictEqual(Fireworks.running, true, 'a start during the fade should be running');

	Fireworks.stop({fade: false});
	assert.strictEqual(body.children.length, 0, 'stop({fade: false}) should cut straight away');
	assert.strictEqual(stops, 2, 'stop({fade: false}) should fire stop straight away');

	// A canvas from a bare burst() is already up when start() comes along with options for it
	Fireworks.burst('sky', {count: 5});
	Fireworks.start({...quiet, zIndex: 7, className: 'party', maxParticles: 400, maxDpr: 1});
	const [reused] = body.children;
	assert.strictEqual(reused.style.zIndex, 7, 'start() should move a canvas that is already up');
	assert.ok(reused.className.includes('party'), 'and give it its class');
	assert.strictEqual(reused.width, 1200, 'and its pixel ratio');
	assert.strictEqual(Fireworks.state().pool, 400, 'and its pool size');
	Fireworks.set({layer: 'behind', className: 'late'});
	assert.strictEqual(body.children[0], reused, 'set() should keep the canvas, since a new one would drop the trails');
	assert.strictEqual(reused.style.zIndex, -1, 'and still move it');
	assert.ok(reused.className.includes('late') && reused.className.includes('fireworksfx-visible'), 'and change its class without hiding it');
	Fireworks.stop({fade: false});
	Fireworks.set({layer: 'front', zIndex: 9000, className: '', maxParticles: 3000, maxDpr: 2});

	// The fade in reads the style first, so the canvas has an opacity 0 to transition from
	let settled = 0;
	global.getComputedStyle = () => {
		settled++;
		return {opacity: '0'};
	};
	Fireworks.start({...quiet, fadeIn: 50});
	assert.ok(settled > 0 && body.children[0].style.transitionDuration === '50ms', 'fadeIn should settle the canvas and set its transition');
	Fireworks.stop({fade: false});
	Fireworks.off('stop', countStop);

	Fireworks.start({...quiet, fadeOut: 40});
	Fireworks.burst({x: 600, y: 300}, {count: 20, life: 2});
	Fireworks.stop();
	Fireworks.destroy();
	assert.strictEqual(body.children.length, 0, 'destroy should leave nothing behind, even mid fade');
	assert.strictEqual(head.children.length, 0, 'destroy should remove the style block');
	assert.ok(Object.values(listeners).every(list => !list.length), 'destroy should remove every listener it added');
	await wait(80);
	assert.strictEqual(body.children.length, 0, 'a fade cut short by destroy should not come back');

	delete require.cache[require.resolve('./fireworks.js')];
	const other = require('./fireworks.js');
	other.start(quiet);
	Fireworks.start(quiet);
	Fireworks.destroy();
	assert.strictEqual(head.children.length, 1, 'destroy should leave the styles for another copy that is still running');
	other.destroy();
	assert.strictEqual(head.children.length, 0, 'and the last one should take them');
}

fades().then(() => console.log('all checks passed'), error => {
	console.error(error);
	process.exitCode = 1;
});
