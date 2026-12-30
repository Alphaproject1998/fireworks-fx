/*!
 * fireworks-fx v0.1.0
 * https://github.com/Alphaproject1998/fireworks-fx
 * (c) 2026 Jack Briggs (Alphaproject) - MIT License
 */
const Fireworks = (() => {
	'use strict';

	const _defaults = {
		layer: 'front',
		zIndex: 9000,
		behindZIndex: -1,
		className: '',

		maxParticles: 3000,
		trailFade: 0.12,
		trailSweep: 3,
		trailSweepTime: 1.2,
		shell: 'peony',

		rocket: {
			colour: null,
			size: 3.4,
			trace: 2.8,
			exhaust: 30,
		},

		flight: {
			mode: 'guided',
			speed: [520, 760],
			curve: [0, 0.18],
			curveSide: 'outward',
			arc: 1,
			gravity: 420,
		},

		show: {
			enabled: true,
			rate: [0.4, 1],
			salvo: {chance: 0.1, count: [3, 6], stagger: [60, 180]},
			from: 'bottom',
			to: 'sky',
			shells: {peony: 3, chrysanthemum: 2, willow: 1, ring: 1, palm: 1, crackle: 1},
		},

		pointer: {
			click: 'launch',
			aim: false,
			ignore: 'a, button, input, select, textarea, [data-fireworks-ignore]',
		},

		edgeInset: 40,
		edgeOutset: 70,
		skyZone: {x: [0.12, 0.88], y: [0.1, 0.55]},

		maxFps: 0,
		targetFps: 50,
		autoDegrade: true,
		fadeIn: 0,
		fadeOut: 600,
		pauseWhenHidden: true,
		pauseOnBlur: false,
		respectReducedMotion: 'reduce',
		maxDpr: 2,
		debug: false,
	};

	const _shellBase = {
		pattern: 'sphere',
		count: [110, 160],
		speed: [280, 560],
		life: [1.2, 2.2],
		size: [2.6, 4],
		alpha: [0.85, 1],
		drag: 1.9,
		gravity: 120,
		colour: 'rainbow',
		trail: 'streak',
		trace: 1.8,
		flicker: 0.22,
		emberRate: 0,
		emberLife: [0.25, 0.6],
		tilt: [0, 70],
		flash: 1,
		pistil: null,
	};

	const _shellDefs = {
		peony: {pistil: {count: [26, 38], speed: [90, 170], life: [0.9, 1.5], colour: 'white', trail: 'dot', flicker: 0.5, flash: 0}},
		chrysanthemum: {trail: 'embers', emberRate: 30, life: [1.6, 2.4], speed: [230, 430], drag: 2.2, count: [80, 120]},
		willow: {trail: 'embers', emberRate: 18, life: [2.4, 3.4], speed: [190, 320], drag: 3.6, gravity: 210, colour: 'gold', count: [60, 84]},
		palm: {trail: 'embers', emberRate: 38, count: [20, 28], size: [3.2, 4.6], speed: [320, 470], life: [1.6, 2.3], drag: 1.9, colour: 'ember'},
		ring: {pattern: 'ring', count: [70, 96], speed: [300, 340], size: [2.2, 3.2], life: [1.4, 2], drag: 1.9, pistil: {count: [22, 30], speed: [70, 130], colour: 'gold', trail: 'dot', flash: 0}},
		crackle: {count: [150, 220], speed: [180, 400], life: [0.5, 1], size: [1.5, 2.6], flicker: 0.95, colour: 'ember', drag: 3.2},
	};

	const _palettes = {
		gold: ['#fff3c4', '#ffd166', '#ffae42', '#ff8c1a'],
		neon: ['#ff2d95', '#00e5ff', '#9d4edd', '#39ff14'],
		pastel: ['#ffd6e0', '#c9f2ff', '#d9ffd6', '#fff7c2'],
		ember: ['#fff0d0', '#ffb347', '#ff6b35', '#c1440e'],
		white: ['#ffffff'],
		rainbow: null,
	};

	const _optionRules = {
		layer: _oneOf('front', 'behind'),
		respectReducedMotion: _oneOf('reduce', 'block', 'ignore', true, false),
		maxDpr: value => Number.isFinite(value) && value > 0,
		rocket: {colour: value => value === null || _colourOk(value)},
		flight: {
			mode: _oneOf('guided', 'ballistic'),
			speed: value => _rangeOk(value) && [].concat(value).every(end => end > 0),
			curveSide: _oneOf('outward', 'inward', 'left', 'right', 'random'),
		},
		show: {from: _positionOk, to: _positionOk, shells: _weightsOk},
		pointer: {
			click: value => value === false || typeof value === 'string',
			ignore: _selectorOk,
		},
	};

	const _shellRules = {
		pattern: _oneOf('sphere', 'ring'),
		trail: _oneOf('streak', 'embers', 'dot'),
		colour: _colourOk,
		pistil: value => value === null || _isPlain(value),
	};

	const VERSION = '0.1.0';
	const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
	const CELL = 64;
	// The spark sprite is mostly falloff, so a cell drawn at four times the particle size reads as that size
	const SPRITE_SCALE = 4;
	const HUE_STEPS = 24;
	const MAX_SPRITES = 64;
	const MAX_SHELLS = 4096;
	const MAX_WARNINGS = 20;
	const MIN_LIFE = 0.01;
	const DITHER = 64;
	const EDGES = ['bottom', 'bottom', 'bottom', 'left', 'right'];
	const POSITIONS = ['top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right', 'edges', 'random', 'sky', 'pointer'];

	const KIND_SPARK = 0;
	const KIND_ROCKET = 1;

	const FLAG_STREAK = 1;
	const FLAG_FLICKER = 2;
	const FLAG_EMBERS = 4;
	const FLAG_GUIDED = 8;

	// The shape options are checked against, kept as shipped because setDefaults() can turn a range into a single number
	const _schema = _merge({}, _defaults);
	// What the page asked for is kept apart from what it sits on, so setDefaults() reaches the next start() without overruling an earlier set()
	let _base = _merge({}, _defaults);
	let _chosen = {};
	let _opts = _merge({}, _base);
	let _canvas = null;
	let _ctx = null;
	let _identity = true;
	let _dpr = 1;
	let _width = 0;
	let _height = 0;

	let _atlas = null;
	let _atlasCtx = null;
	let _dither = null;
	let _spriteColours = [];
	let _spriteUsed = [];
	let _spriteTick = 0;
	const _spriteIndex = new Map();

	const _shellCache = new Map();
	let _shellList = [];

	// Particle pool, flat arrays so the hot loop never allocates
	let _pool = 0;
	let _count = 0;
	let _top = 0;
	let _px, _py, _pvx, _pvy, _pLife, _pMaxLife, _pSize, _pAlpha, _pDrag, _pGrav, _pSprite;
	let _pKind, _pFlags, _pPayload, _pTrace, _pTimer, _pEmit;
	let _pOx, _pOy, _pCx, _pCy, _pTx, _pTy;
	let _free = null;
	let _freeCount = 0;

	let _running = false;
	let _paused = false;
	let _generation = 0;
	let _fadeTimer = 0;
	let _rafId = 0;
	let _lastTime = 0;
	let _due = 0;
	let _resizePending = 0;
	let _clock = 0;
	let _sweepAt = 0;

	let _showOn = false;
	let _showTimer = 0;
	const _queue = [];

	const _pointer = {x: 0, y: 0, active: false};
	let _pointerBound = false;

	const _perf = {fps: 0, scale: 1, window: 0, frames: 0, minDt: Infinity, cooldown: 0};
	const _from = {x: 0, y: 0};
	const _to = {x: 0, y: 0};
	const _handlers = {};
	const _cleanups = [];
	const _warnings = [];
	const _warnedOnce = new Set();
	let _probe = null;

	function _injectStyles() {
		if (document.getElementById('FireworksStyles')) return;
		const style = document.createElement('style');
		style.id = 'FireworksStyles';
		style.textContent = [
			'.fireworksfx-canvas{position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;opacity:0;transition:opacity 600ms ease;}',
			'.fireworksfx-canvas.fireworksfx-visible{opacity:1;}',
		].join('\n');
		document.head.appendChild(style);
	}

	function _merge(target, source) {
		for (const key in source) {
			const value = source[key];
			if (value && typeof value === 'object' && !Array.isArray(value) && !value.nodeType) {
				target[key] = _merge(target[key] && typeof target[key] === 'object' && !Array.isArray(target[key]) ? target[key] : {}, value);
			} else {
				target[key] = Array.isArray(value) ? value.slice() : value;
			}
		}
		return target;
	}

	function _range(value, fallback) {
		const v = value ?? fallback;
		if (Array.isArray(v)) return v;
		return [v, v];
	}

	function _rand(min, max) {
		return min + Math.random() * (max - min);
	}

	function _randOf(range) {
		return _rand(range[0], range[1]);
	}

	function _pick(list) {
		return list[(Math.random() * list.length) | 0];
	}

	function _clamp(value, min, max) {
		return value < min ? min : value > max ? max : value;
	}

	// fillStyle hands back #rrggbb or rgba() for the older CSS colour syntaxes, so they parse themselves
	function _withAlpha(ctx, colour, alpha) {
		const previous = ctx.fillStyle;
		ctx.fillStyle = colour;
		const value = ctx.fillStyle;
		ctx.fillStyle = previous;
		if (typeof value !== 'string') return `rgba(255,255,255,${alpha})`;
		if (value.startsWith('rgba')) return value.replace(/[\d.]+\s*\)$/, `${alpha})`);
		// oklch(), color() and the rest come back as they are, with the alpha after a slash if they have one at all
		if (value[0] !== '#') return value.replace(/\s*(\/[^)]*)?\)$/, ` / ${alpha})`);
		return `rgba(${parseInt(value.slice(1, 3), 16)},${parseInt(value.slice(3, 5), 16)},${parseInt(value.slice(5, 7), 16)},${alpha})`;
	}

	function _warn(message) {
		console.warn(`[Fireworks] ${message}`);
		_warnings.push(message);
		if (_warnings.length > MAX_WARNINGS) _warnings.shift();
	}

	function _warnOnce(message) {
		if (_warnedOnce.has(message)) return;
		_warnedOnce.add(message);
		_warn(message);
	}

	function _emit(name, detail) {
		const list = _handlers[name];
		if (!list) return;
		for (const fn of list.slice()) {
			try {
				fn(detail);
			} catch (err) {
				_warn(`handler for "${name}" threw: ${err.message}`);
			}
		}
	}

	function _reducedMotion() {
		return window.matchMedia?.(REDUCED_MOTION).matches ?? false;
	}

	function _hueRange(from, to) {
		// [300, 60] crosses red, since running it backwards would only give the same hues as [60, 300]
		if (to < from) to += 360;
		const span = to - from;
		const steps = _clamp(Math.round(span / 15) || 1, 1, HUE_STEPS);
		const list = [];
		for (let i = 0; i < steps; i++) {
			list.push(`hsl(${Math.round(from + (span * i) / steps)},100%,62%)`);
		}
		return list;
	}

	function _colours(spec) {
		if (!spec) return _palettes.white;
		if (typeof spec === 'string') {
			if (spec === 'rainbow') return _hueRange(0, 360);
			return _palettes[spec] ?? [spec];
		}
		if (Array.isArray(spec)) {
			if (spec.length === 2 && typeof spec[0] === 'number') return _hueRange(spec[0], spec[1]);
			return spec.length ? spec : _palettes.white;
		}
		if (Array.isArray(spec.hue)) return _hueRange(spec.hue[0], spec.hue[1]);
		return _palettes.white;
	}

	function _spriteFor(colour) {
		let index = _spriteIndex.get(colour);
		if (index === undefined) {
			index = _spriteColours.length < MAX_SPRITES ? _spriteColours.length : _freeSprite();
			if (index < 0) return 0;
			_spriteColours[index] = colour;
			_growAtlas(index + 1);
			_drawSpark(index, colour);
			_spriteIndex.set(colour, index);
		}
		_spriteUsed[index] = ++_spriteTick;
		return index;
	}

	// A live particle and a shell in flight both hold cells by index, so a full atlas can only take back one that none of them use.
	// The longest unused goes first, which also keeps it off the colours of a shell that is halfway through compiling
	function _freeSprite() {
		_compactShells();
		const held = new Uint8Array(MAX_SPRITES);
		const hold = shell => {
			for (const sprite of shell.sprites) held[sprite] = 1;
			if (shell.pistil) hold(shell.pistil);
		};
		_shellList.forEach(hold);
		for (let i = 0; i < _top; i++) {
			if (_pLife[i] > 0) held[_pSprite[i]] = 1;
		}

		let oldest = -1;
		for (let n = 0; n < MAX_SPRITES; n++) {
			if (!held[n] && (oldest < 0 || _spriteUsed[n] < _spriteUsed[oldest])) oldest = n;
		}
		if (oldest < 0) return -1;

		_spriteIndex.delete(_spriteColours[oldest]);
		for (const [name, shell] of _shellCache) {
			if (_usesSprite(shell, oldest)) _shellCache.delete(name);
		}
		return oldest;
	}

	function _usesSprite(shell, sprite) {
		return shell.sprites.includes(sprite) || (!!shell.pistil && _usesSprite(shell.pistil, sprite));
	}

	function _growAtlas(cells) {
		const width = Math.ceil(cells / 8) * 8 * CELL;
		if (_atlas && _atlas.width >= width) return;

		const next = document.createElement('canvas');
		next.width = width;
		next.height = CELL;
		const ctx = next.getContext('2d');
		if (_atlas) ctx.drawImage(_atlas, 0, 0);
		_atlas = next;
		_atlasCtx = ctx;
	}

	function _drawSpark(index, colour) {
		const ox = index * CELL;
		const cx = ox + CELL / 2;
		const cy = CELL / 2;
		// A small white core inside a soft halo, rather than one fat blur:
		// under additive blending the core is what reads as heat and the halo as glow
		const gradient = _atlasCtx.createRadialGradient(cx, cy, 0, cx, cy, CELL / 2);
		gradient.addColorStop(0, '#ffffff');
		gradient.addColorStop(0.1, '#ffffff');
		gradient.addColorStop(0.26, colour);
		gradient.addColorStop(0.55, _withAlpha(_atlasCtx, colour, 0.55));
		gradient.addColorStop(1, _withAlpha(_atlasCtx, colour, 0));
		_atlasCtx.clearRect(ox, 0, CELL, CELL);
		_atlasCtx.fillStyle = gradient;
		_atlasCtx.fillRect(ox, 0, CELL, CELL);
	}

	function _compile(def) {
		const spec = _merge(_merge({}, _shellBase), def);
		const sprites = [];
		for (const colour of _colours(spec.colour)) sprites.push(_spriteFor(colour));

		return {
			pattern: spec.pattern,
			count: _range(spec.count),
			speed: _range(spec.speed),
			life: _range(spec.life),
			size: _range(spec.size),
			alpha: _range(spec.alpha),
			tilt: _range(spec.tilt),
			emberLife: _range(spec.emberLife),
			emberInterval: spec.emberRate > 0 ? 1 / spec.emberRate : 0,
			drag: spec.drag,
			gravity: spec.gravity,
			trail: spec.trail,
			trace: spec.trace,
			flicker: spec.flicker,
			flash: spec.flash,
			pistil: spec.pistil ? _compile(spec.pistil) : null,
			sprites,
			index: -1,
		};
	}

	// A named shell compiles once; anything with per-call overrides is rare enough to compile on the spot
	function _shellFor(spec) {
		let name = _opts.shell;
		let overrides = null;
		if (typeof spec === 'string') name = spec;
		else if (spec) {
			name = spec.shell ?? name;
			overrides = spec;
		}

		if (!_shellDefs[name]) {
			_warnOnce(`unknown shell "${name}"`);
			name = 'peony';
		}
		if (overrides) return _compile(_merge(_merge({}, _shellDefs[name]), overrides));

		let compiled = _shellCache.get(name);
		if (!compiled) {
			compiled = _compile(_shellDefs[name]);
			_shellCache.set(name, compiled);
		}
		return compiled;
	}

	// A rocket carries its shell as an index, so every shell in flight needs a slot in the list
	function _shellSlot(shell) {
		if (shell.index >= 0 && _shellList[shell.index] === shell) return shell.index;
		if (_shellList.length >= MAX_SHELLS) _compactShells();
		shell.index = _shellList.push(shell) - 1;
		return shell.index;
	}

	// Emptying a full list would strand everything still flying on an index that no longer points anywhere
	function _compactShells() {
		for (const shell of _shellList) shell.index = -1;
		const kept = [];
		for (let i = 0; i < _top; i++) {
			if (_pLife[i] <= 0 || !(_pKind[i] === KIND_ROCKET || _pFlags[i] & FLAG_EMBERS)) continue;
			const shell = _shellList[_pPayload[i]];
			if (shell.index < 0) shell.index = kept.push(shell) - 1;
			_pPayload[i] = shell.index;
		}
		_shellList = kept;
	}

	// A flat fade can only take whole units of alpha off a pixel, so the last of a trail steps down in visible stages.
	// Fading through noise puts every pixel on its own threshold, which reads as a dissolve instead
	function _ditherPattern() {
		if (_dither) return _dither;

		const canvas = document.createElement('canvas');
		canvas.width = DITHER;
		canvas.height = DITHER;
		const ctx = canvas.getContext('2d');
		const image = ctx.createImageData(DITHER, DITHER);
		for (let i = 0; i < image.data.length; i += 4) {
			image.data[i] = 255;
			image.data[i + 1] = 255;
			image.data[i + 2] = 255;
			image.data[i + 3] = 30 + Math.random() * 225;
		}
		ctx.putImageData(image, 0, 0);

		_dither = _ctx.createPattern(canvas, 'repeat');
		return _dither;
	}

	function _buildCanvas() {
		const canvas = document.createElement('canvas');
		canvas.setAttribute('aria-hidden', 'true');
		canvas.setAttribute('role', 'presentation');
		_canvas = canvas;
		_ctx = canvas.getContext('2d');
		_dress();
		document.body.appendChild(canvas);
		_applyResize();
		// A canvas rebuilt by set() while stop() is fading out stays hidden with the rest of it
		if (!_fadeTimer) _reveal();
	}

	function _dress() {
		const visible = _canvas.classList.contains('fireworksfx-visible') ? ' fireworksfx-visible' : '';
		_canvas.className = `fireworksfx-canvas${visible} ${_opts.className}`.trim();
		_canvas.style.zIndex = _opts.layer === 'behind' ? _opts.behindZIndex : _opts.zIndex;
	}

	function _fitCanvas() {
		_dress();
		if (_dpr !== Math.min(window.devicePixelRatio || 1, _opts.maxDpr)) _applyResize();
	}

	function _reveal() {
		_canvas.style.transitionDuration = `${Math.max(0, _opts.fadeIn)}ms`;
		// Reading the style settles a new canvas at opacity 0 first, or there is nothing for the class to transition from
		if (_opts.fadeIn > 0) getComputedStyle(_canvas).opacity;
		_canvas.classList.add('fireworksfx-visible');
	}

	function _destroyCanvas() {
		_canvas?.remove();
		_canvas = null;
		_ctx = null;
		_dither = null;
	}

	function _resize() {
		if (_resizePending) return;
		_resizePending = requestAnimationFrame(() => {
			_resizePending = 0;
			_applyResize();
		});
	}

	function _applyResize() {
		const previousDpr = _dpr;
		_dpr = Math.min(window.devicePixelRatio || 1, _opts.maxDpr);
		_width = Math.max(1, window.innerWidth);
		_height = Math.max(1, window.innerHeight);
		if (!_canvas) return;

		const pixelWidth = Math.round(_width * _dpr);
		const pixelHeight = Math.round(_height * _dpr);
		if (_canvas.width !== pixelWidth || _canvas.height !== pixelHeight) {
			// Assigning width wipes the pixels, and a phone resizes every time its address bar comes or goes
			const kept = _busy() ? _copyCanvas(_canvas) : null;
			_canvas.width = pixelWidth;
			_canvas.height = pixelHeight;
			_identity = true;
			if (kept) _ctx.drawImage(kept, 0, 0, (kept.width * _dpr) / previousDpr, (kept.height * _dpr) / previousDpr);
		}
		_ctx.globalCompositeOperation = 'lighter';
		_canvas.style.width = `${_width}px`;
		_canvas.style.height = `${_height}px`;
	}

	function _copyCanvas(canvas) {
		const copy = document.createElement('canvas');
		copy.width = canvas.width;
		copy.height = canvas.height;
		copy.getContext('2d').drawImage(canvas, 0, 0);
		return copy;
	}

	function _allocate() {
		const size = Math.max(16, Math.round(_opts.maxParticles));
		if (size === _pool) return;

		_px = new Float32Array(size);
		_py = new Float32Array(size);
		_pvx = new Float32Array(size);
		_pvy = new Float32Array(size);
		_pLife = new Float32Array(size);
		_pMaxLife = new Float32Array(size);
		_pSize = new Float32Array(size);
		_pAlpha = new Float32Array(size);
		_pDrag = new Float32Array(size);
		_pGrav = new Float32Array(size);
		_pTrace = new Float32Array(size);
		_pTimer = new Float32Array(size);
		_pEmit = new Float32Array(size);
		_pOx = new Float32Array(size);
		_pOy = new Float32Array(size);
		_pCx = new Float32Array(size);
		_pCy = new Float32Array(size);
		_pTx = new Float32Array(size);
		_pTy = new Float32Array(size);
		_pSprite = new Uint8Array(size);
		_pKind = new Uint8Array(size);
		_pFlags = new Uint8Array(size);
		_pPayload = new Uint16Array(size);
		_free = new Int32Array(size);

		_pool = size;
		_resetPool();
		// A set() or reset() from an event handler lands here mid-step, and the step must not go on to kill a slot in the new pool
		_generation++;
	}

	function _resetPool() {
		_freeCount = _pool;
		for (let i = 0; i < _pool; i++) _free[i] = _pool - 1 - i;
		_count = 0;
		_top = 0;
	}

	function _take() {
		if (!_freeCount) return -1;
		const i = _free[--_freeCount];
		_count++;
		if (i >= _top) _top = i + 1;
		return i;
	}

	function _kill(i) {
		_pLife[i] = 0;
		_free[_freeCount++] = i;
		_count--;
	}

	function _spawnSpark(x, y, vx, vy, life, size, alpha, shell, sprite, flags) {
		const i = _take();
		if (i < 0) return -1;
		// A slot with no life left reads as free, so a spark born without any would never be handed back
		life = Math.max(MIN_LIFE, life);

		_px[i] = x;
		_py[i] = y;
		_pvx[i] = vx;
		_pvy[i] = vy;
		_pLife[i] = life;
		_pMaxLife[i] = life;
		_pSize[i] = size;
		_pAlpha[i] = alpha;
		_pDrag[i] = shell.drag;
		_pGrav[i] = shell.gravity;
		_pTrace[i] = shell.trace;
		_pTimer[i] = shell.emberInterval;
		_pEmit[i] = shell.emberInterval;
		_pSprite[i] = sprite;
		_pKind[i] = KIND_SPARK;
		_pFlags[i] = flags;
		_pPayload[i] = flags & FLAG_EMBERS ? _shellSlot(shell) : 0;
		return i;
	}

	function _spawnEmber(i, shell) {
		const index = _take();
		if (index < 0) return;

		_px[index] = _px[i];
		_py[index] = _py[i];
		_pvx[index] = _pvx[i] * 0.2;
		_pvy[index] = _pvy[i] * 0.2;
		const life = Math.max(MIN_LIFE, _randOf(shell.emberLife));
		_pLife[index] = life;
		_pMaxLife[index] = life;
		_pSize[index] = _pSize[i] * 0.6;
		_pAlpha[index] = _pAlpha[i] * 0.8;
		_pDrag[index] = shell.drag * 2;
		_pGrav[index] = shell.gravity * 0.5;
		_pTrace[index] = 0;
		_pTimer[index] = 0;
		_pEmit[index] = 0;
		_pSprite[index] = _pSprite[i];
		_pKind[index] = KIND_SPARK;
		_pFlags[index] = FLAG_FLICKER;
		_pPayload[index] = 0;
	}

	function _sparkFlags(shell) {
		let flags = shell.trail === 'dot' ? 0 : FLAG_STREAK;
		if (shell.trail === 'embers' && shell.emberInterval > 0) flags |= FLAG_EMBERS;
		return flags;
	}

	function _spawnPattern(x, y, shell, scale) {
		const base = _sparkFlags(shell);
		const ring = shell.pattern === 'ring';
		const tilt = ring ? Math.cos((_randOf(shell.tilt) * Math.PI) / 180) : 1;
		const spin = ring ? Math.random() * Math.PI : 0;
		const cos = Math.cos(spin);
		const sin = Math.sin(spin);
		const count = Math.max(1, Math.round(_randOf(shell.count) * scale));

		let spawned = 0;
		for (let n = 0; n < count; n++) {
			const speed = _randOf(shell.speed);
			let dx;
			let dy;
			let depth = 1;

			if (ring) {
				const angle = (n / count) * Math.PI * 2 + Math.random() * 0.05;
				const rx = Math.cos(angle);
				const ry = Math.sin(angle) * tilt;
				dx = rx * cos - ry * sin;
				dy = rx * sin + ry * cos;
			} else {
				// Velocities sampled on a sphere and flattened, which is what gives a real shell its dense middle
				const z = Math.random() * 2 - 1;
				const theta = Math.random() * Math.PI * 2;
				const r = Math.sqrt(1 - z * z);
				dx = Math.cos(theta) * r;
				dy = Math.sin(theta) * r;
				depth = 0.7 + 0.3 * (z * 0.5 + 0.5);
			}

			const index = _spawnSpark(
				x, y,
				dx * speed, dy * speed,
				_randOf(shell.life),
				_randOf(shell.size) * depth,
				_randOf(shell.alpha) * depth,
				shell,
				_pick(shell.sprites),
				base | (Math.random() < shell.flicker ? FLAG_FLICKER : 0),
			);
			if (index < 0) break;
			spawned++;
		}

		return spawned;
	}

	// One fat, brief spark at the burst point, which is the pop that sells the shell going off
	function _spawnFlash(x, y, shell) {
		const i = _take();
		if (i < 0) return;

		const life = 0.22;
		_px[i] = x;
		_py[i] = y;
		_pvx[i] = 0;
		_pvy[i] = 0;
		_pLife[i] = life;
		_pMaxLife[i] = life;
		_pSize[i] = _randOf(shell.size) * 9 * shell.flash;
		_pAlpha[i] = 0.7;
		_pDrag[i] = 0;
		_pGrav[i] = 0;
		_pTrace[i] = 0;
		_pTimer[i] = 0;
		_pEmit[i] = 0;
		_pSprite[i] = _pick(shell.sprites);
		_pKind[i] = KIND_SPARK;
		_pFlags[i] = 0;
		_pPayload[i] = 0;
	}

	function _detonate(x, y, shell) {
		const reduced = _opts.respectReducedMotion === 'reduce' && _reducedMotion();
		const scale = reduced ? _perf.scale * 0.35 : _perf.scale;

		if (shell.flash > 0 && !reduced) _spawnFlash(x, y, shell);
		let spawned = _spawnPattern(x, y, shell, scale);
		if (shell.pistil) spawned += _spawnPattern(x, y, shell.pistil, scale);

		_loopStart();
		_emit('burst', {x, y, count: spawned});
		return spawned;
	}

	function _resolvePoint(spec, out, outset = 0) {
		const inset = _opts.edgeInset;
		if (spec && typeof spec === 'object') {
			const x = spec.x ?? 0.5;
			const y = spec.y ?? 0.4;
			// A value between 0 and 1 is a fraction of the stage, so a caller can aim without reading the viewport
			out.x = x > 0 && x <= 1 ? x * _width : x;
			out.y = y > 0 && y <= 1 ? y * _height : y;
			return out;
		}

		switch (spec) {
			case 'top':
				out.x = _rand(inset, _width - inset);
				out.y = -outset;
				return out;
			case 'left':
				out.x = -outset;
				out.y = _rand(inset, _height - inset);
				return out;
			case 'right':
				out.x = _width + outset;
				out.y = _rand(inset, _height - inset);
				return out;
			case 'top-left':
				out.x = inset - outset;
				out.y = -outset;
				return out;
			case 'top-right':
				out.x = _width - inset + outset;
				out.y = -outset;
				return out;
			case 'bottom-left':
				out.x = inset - outset;
				out.y = _height - inset + outset;
				return out;
			case 'bottom-right':
				out.x = _width - inset + outset;
				out.y = _height - inset + outset;
				return out;
			case 'edges':
				return _resolvePoint(_pick(EDGES), out, outset);
			case 'random':
				out.x = _rand(0, _width);
				out.y = _rand(0, _height);
				return out;
			case 'sky': {
				out.x = _randOf(_range(_opts.skyZone.x)) * _width;
				out.y = _randOf(_range(_opts.skyZone.y)) * _height;
				return out;
			}
			case 'pointer':
				out.x = _pointer.active ? _pointer.x : _width / 2;
				out.y = _pointer.active ? _pointer.y : _height / 2;
				return out;
			default:
				out.x = _rand(inset, _width - inset);
				out.y = _height + outset;
				return out;
		}
	}

	function _curveSign(side, midX, midY, nx, ny) {
		if (side === 'left') return -1;
		if (side === 'right') return 1;
		if (side === 'random') return Math.random() < 0.5 ? -1 : 1;
		// A side launch reads wrong bending back over the page, so outward picks the sign that leans away from the centre
		const outward = (midX - _width / 2) * nx + (midY - _height / 2) * ny >= 0 ? 1 : -1;
		return side === 'inward' ? -outward : outward;
	}

	function _launchOne(options) {
		const flight = options.flight ? _merge(_merge({}, _opts.flight), options.flight) : _opts.flight;
		const rocket = options.rocket ? _merge(_merge({}, _opts.rocket), options.rocket) : _opts.rocket;
		const shell = _shellFor(options.shell ?? null);

		_resolvePoint(options.from ?? 'bottom', _from, _opts.edgeOutset);
		_resolvePoint(options.to ?? 'sky', _to);

		const dx = _to.x - _from.x;
		const dy = _to.y - _from.y;
		const distance = Math.max(1, Math.hypot(dx, dy));
		const duration = Math.max(0.35, distance / _randOf(_range(flight.speed)));

		const i = _take();
		if (i < 0) return -1;

		_px[i] = _from.x;
		_py[i] = _from.y;
		_pLife[i] = duration;
		_pMaxLife[i] = duration;
		_pSize[i] = rocket.size;
		_pAlpha[i] = 1;
		_pTrace[i] = rocket.trace;
		_pDrag[i] = 0;
		const exhaust = rocket.exhaust > 0 ? 1 / rocket.exhaust : 0;
		_pTimer[i] = exhaust;
		_pEmit[i] = exhaust;
		const rocketFlags = FLAG_STREAK | (exhaust > 0 ? FLAG_EMBERS : 0);
		_pKind[i] = KIND_ROCKET;
		_pPayload[i] = _shellSlot(shell);
		_pSprite[i] = rocket.colour ? _spriteFor(_pick(_colours(rocket.colour))) : _pick(shell.sprites);
		_pTx[i] = _to.x;
		_pTy[i] = _to.y;

		if (flight.mode === 'ballistic') {
			// The velocity that reaches the target at exactly T under gravity alone, so a lob still lands where it was aimed
			const gravity = flight.gravity * flight.arc;
			_pFlags[i] = rocketFlags;
			_pGrav[i] = gravity;
			_pvx[i] = dx / duration;
			_pvy[i] = (dy - 0.5 * gravity * duration * duration) / duration;
		} else {
			const nx = -dy / distance;
			const ny = dx / distance;
			const midX = _from.x + dx / 2;
			const midY = _from.y + dy / 2;
			const curve = _randOf(_range(flight.curve)) * _curveSign(flight.curveSide, midX, midY, nx, ny);
			_pFlags[i] = rocketFlags | FLAG_GUIDED;
			_pGrav[i] = 0;
			_pvx[i] = 0;
			_pvy[i] = 0;
			_pOx[i] = _from.x;
			_pOy[i] = _from.y;
			_pCx[i] = midX + nx * curve * distance;
			_pCy[i] = midY + ny * curve * distance;
		}

		_loopStart();
		_emit('launch', {x: _from.x, y: _from.y, targetX: _to.x, targetY: _to.y});
		return i;
	}

	function _stepRocket(i, dt) {
		if (_pFlags[i] & FLAG_GUIDED) {
			const u = 1 - _pLife[i] / _pMaxLife[i];
			// Eased so the rocket decelerates into the apex the way a real shell does
			const e = 1 - (1 - u) * (1 - u);
			const m = 1 - e;
			const x = m * m * _pOx[i] + 2 * m * e * _pCx[i] + e * e * _pTx[i];
			const y = m * m * _pOy[i] + 2 * m * e * _pCy[i] + e * e * _pTy[i];
			_pvx[i] = (x - _px[i]) / dt;
			_pvy[i] = (y - _py[i]) / dt;
			_px[i] = x;
			_py[i] = y;
			return;
		}

		_pvy[i] += _pGrav[i] * dt;
		_px[i] += _pvx[i] * dt;
		_py[i] += _pvy[i] * dt;
	}

	// Every event handler can call stop(), or a set() that resizes the pool, either of which swaps the pool out under the step.
	// So each spot that emits checks the generation before carrying on
	function _step(dt) {
		const generation = _generation;
		_clock += dt;
		_runQueue();
		if (generation !== _generation) return;
		_updateShow(dt);
		if (generation !== _generation) return;

		for (let i = 0; i < _top; i++) {
			const life = _pLife[i];
			if (life <= 0) continue;
			const kind = _pKind[i];

			if (life <= dt) {
				// Detonated on the target rather than wherever the last frame left it, or a long frame bursts the shell short
				if (kind === KIND_ROCKET) {
					_detonate(_pTx[i], _pTy[i], _shellList[_pPayload[i]]);
					if (generation !== _generation) return;
				}
				_kill(i);
				continue;
			}
			_pLife[i] = life - dt;

			if (kind === KIND_ROCKET) {
				_stepRocket(i, dt);
			} else {
				// Implicit drag: dividing rather than subtracting can't overshoot into a negative velocity on a long frame
				const damp = 1 / (1 + _pDrag[i] * dt);
				const vx = _pvx[i] * damp;
				const vy = _pvy[i] * damp + _pGrav[i] * dt;
				_pvx[i] = vx;
				_pvy[i] = vy;
				_px[i] += vx * dt;
				_py[i] += vy * dt;

				const margin = 64;
				if (_py[i] > _height + margin || _px[i] < -margin || _px[i] > _width + margin) {
					_kill(i);
					continue;
				}
			}

			if (_pFlags[i] & FLAG_EMBERS) {
				const interval = _pEmit[i];
				const shell = _shellList[_pPayload[i]];
				let timer = _pTimer[i] - dt;
				while (timer <= 0 && interval > 0) {
					if (Math.random() <= _perf.scale) _spawnEmber(i, shell);
					timer += interval;
				}
				_pTimer[i] = timer;
			}
		}
	}

	function _setIdentity() {
		if (_identity) return;
		_ctx.setTransform(1, 0, 0, 1, 0, 0);
		_identity = true;
	}

	function _draw(dt) {
		const w = _canvas.width;
		const h = _canvas.height;
		_setIdentity();

		// trailFade is the share faded each sixtieth of a second, so a 144Hz screen fades less per frame and the trails keep their length
		let fade = _opts.trailFade > 0 && _opts.trailFade < 1 ? 1 - Math.pow(1 - _opts.trailFade, dt * 60) : _opts.trailFade;

		// A destination-out fade stops removing anything once a pixel's alpha rounds to the same byte every frame,
		// so the last of a trail hangs on the canvas for good.
		// The sweep ramps the fade up to a full clear instead of cutting to one, or the afterimage vanishes in a blink
		let sweeping = false;
		if (fade > 0 && _opts.trailSweep > 0) {
			if (_sweepAt <= 0) _sweepAt = _clock + _opts.trailSweep;
			if (_clock >= _sweepAt) {
				sweeping = true;
				const progress = _clamp((_clock - _sweepAt) / Math.max(0.05, _opts.trailSweepTime), 0, 1);
				fade += (1 - fade) * progress * progress;
				if (progress >= 1) _sweepAt = _clock + _opts.trailSweep;
			}
		}

		if (fade > 0 && fade < 1) {
			_ctx.globalCompositeOperation = 'destination-out';
			if (sweeping) {
				_ctx.globalAlpha = fade;
				_ctx.fillStyle = _ditherPattern();
			} else {
				_ctx.fillStyle = `rgba(0,0,0,${fade})`;
			}
			_ctx.fillRect(0, 0, w, h);
			_ctx.globalAlpha = 1;
			_ctx.globalCompositeOperation = 'lighter';
		} else {
			_ctx.clearRect(0, 0, w, h);
		}

		for (let i = 0; i < _top; i++) {
			const life = _pLife[i];
			if (life <= 0) continue;

			const flags = _pFlags[i];
			const ratio = life / _pMaxLife[i];
			const size = _pSize[i] * _dpr * SPRITE_SCALE * (0.8 + 0.2 * ratio);
			let alpha = _pAlpha[i] * (ratio > 0.45 ? 1 : ratio / 0.45);
			if (flags & FLAG_FLICKER) alpha *= 1 - (ratio > 0.5 ? 0.25 : 0.5) * Math.random();
			_ctx.globalAlpha = alpha;

			const vx = _pvx[i];
			const vy = _pvy[i];
			const speed = flags & FLAG_STREAK ? Math.hypot(vx, vy) : 0;

			// Nothing to draw, and the stretch below would divide by it
			if (size <= 0) continue;

			// Stretching the round cell along the heading is the motion blur a drawn line segment would give, for the same one blit
			if (speed > 20) {
				const stretch = 1 + (speed * _pTrace[i] * 0.05 * _dpr) / size;
				const nx = vx / speed;
				const ny = vy / speed;
				const lengthScale = (size * stretch) / CELL;
				const widthScale = size / CELL;
				const offset = (size * (stretch - 1)) / 2;
				_ctx.setTransform(
					nx * lengthScale, ny * lengthScale,
					-ny * widthScale, nx * widthScale,
					_px[i] * _dpr - nx * offset, _py[i] * _dpr - ny * offset,
				);
				_ctx.drawImage(_atlas, _pSprite[i] * CELL, 0, CELL, CELL, -CELL / 2, -CELL / 2, CELL, CELL);
				_identity = false;
				continue;
			}

			_setIdentity();
			_ctx.drawImage(_atlas, _pSprite[i] * CELL, 0, CELL, CELL, _px[i] * _dpr - size / 2, _py[i] * _dpr - size / 2, size, size);
		}

		_setIdentity();
		_ctx.globalAlpha = 1;
		if (_opts.debug) _drawDebug();
	}

	// The canvas fades rather than clears, so the box is wiped every frame or each reading ghosts under the next
	function _drawDebug() {
		const text = `fps ${_perf.fps.toFixed(0)}  particles ${_count}/${_pool}  scale ${(_perf.scale * 100) | 0}%  sprites ${_spriteColours.length}`;
		_ctx.globalCompositeOperation = 'source-over';
		_ctx.font = `${12 * _dpr}px monospace`;
		_ctx.textBaseline = 'top';
		const width = _ctx.measureText(text).width + 12 * _dpr;
		_ctx.clearRect(8 * _dpr, 8 * _dpr, width + 60 * _dpr, 24 * _dpr);
		_ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
		_ctx.fillRect(8 * _dpr, 8 * _dpr, width, 24 * _dpr);
		_ctx.fillStyle = '#7ef9ff';
		_ctx.fillText(text, 14 * _dpr, 14 * _dpr);
		_ctx.globalCompositeOperation = 'lighter';
	}

	function _clear() {
		if (!_ctx) return;
		_setIdentity();
		_ctx.clearRect(0, 0, _canvas.width, _canvas.height);
	}

	function _governor(raw) {
		const previous = _perf.scale;
		_perf.window += raw;
		_perf.frames++;
		if (raw < _perf.minDt) _perf.minDt = raw;
		if (_perf.window < 1) return;

		const fps = _perf.frames / _perf.window;
		_perf.fps = fps;
		// The fastest frame in the window stands in for what the display can deliver.
		// Without it a 30fps cap, which Low Power Mode and battery saving both impose, reads as load and every burst shrinks to a quarter
		const capable = 1 / _perf.minDt;
		_perf.window = 0;
		_perf.frames = 0;
		_perf.minDt = Infinity;

		if (!_opts.autoDegrade) {
			_perf.scale = 1;
			_perf.cooldown = 0;
		} else if (_perf.cooldown > 0) {
			// A cut only reaches what is launched after it, so the next one waits until it has had time to show
			_perf.cooldown--;
		} else {
			// A cap can land on uneven frames, so the fastest one overstates what the loop is allowed to do
			const cap = _opts.maxFps > 0 ? _opts.maxFps : Infinity;
			const target = Math.min(_opts.targetFps, capable * 0.9, cap * 0.9);
			// Shed by spawning less, never by killing what is already up: a burst losing half its sparks mid-flight looks broken.
			// 24 is the floor no display excuses, so below it the cause is load wherever it came from
			if (fps < target * 0.85 || fps < Math.min(24, cap * 0.8)) {
				_perf.scale = Math.max(0.2, _perf.scale - 0.15);
				_perf.cooldown = 2;
			} else if (fps > target * 1.05 && _perf.scale < 1) {
				_perf.scale = Math.min(1, _perf.scale + 0.05);
			}
		}

		if (_perf.scale !== previous) _emit('degrade', {fps, scale: _perf.scale, live: _count});
	}

	function _pickWeighted(table, fallback) {
		let total = 0;
		for (const name in table) total += table[name];
		if (total <= 0) return fallback;

		let roll = Math.random() * total;
		for (const name in table) {
			if (table[name] <= 0) continue;
			roll -= table[name];
			if (roll <= 0) return name;
		}
		return fallback;
	}

	function _updateShow(dt) {
		if (!_showOn) return;
		_showTimer -= dt;
		if (_showTimer > 0) return;

		const show = _opts.show;
		_showTimer = 1 / _clamp(_randOf(_range(show.rate)) * _perf.scale, 0.05, 30);

		const salvo = show.salvo;
		const firing = salvo && Math.random() < salvo.chance;
		_fire({
			from: show.from,
			to: _opts.pointer.aim && _pointer.active ? 'pointer' : show.to,
			show: true,
			shell: _pickWeighted(show.shells, _opts.shell),
			count: firing ? Math.round(_randOf(_range(salvo.count))) : 1,
			stagger: firing ? salvo.stagger : 0,
		});
	}

	// Timers run on the loop clock rather than setTimeout, so a hidden tab pauses a salvo instead of dumping it on return
	function _runQueue() {
		while (_queue.length && _queue[0].time <= _clock) {
			_launchOne(_queue.shift().options);
		}
	}

	function _frame(now) {
		_rafId = requestAnimationFrame(_frame);
		const budget = _opts.maxFps > 0 ? 1000 / _opts.maxFps : 0;
		if (budget) {
			// The 1ms is for frames that land a hair early, which would otherwise be thrown away and halve the rate
			if (now < _due - 1) return;
			// Counted from when the frame was due rather than when it came, so 60 on a 144Hz screen averages 60 and not 48
			_due = now - _due > budget ? now + budget : _due + budget;
		}
		const raw = (now - _lastTime) / 1000;
		// Clamped so a stalled tab or a long task does not teleport a burst across the page
		const dt = Math.min(raw, Math.max(0.05, budget * 0.0015));
		_lastTime = now;
		if (dt <= 0) return;

		const generation = _generation;
		_step(dt);
		if (generation !== _generation) return;
		_draw(dt);
		// Browsers throttle a hidden tab to about a frame a second, which would read as load
		if (!document.hidden) _governor(raw);
		if (_handlers.tick) _emit('tick', {dt, fps: _perf.fps});
		if (generation !== _generation) return;

		// Nothing left to integrate and nothing due, so the loop sleeps until the next spawn wakes it
		if (!_count && !_showOn && !_queue.length) {
			_loopStop();
			_clear();
			_shellList.length = 0;
			_resetPool();
			_emit('idle', {});
		}
	}

	function _loopStart() {
		if (_rafId || _paused || !_canvas) return;
		if (_away()) return;
		_lastTime = performance.now();
		_due = 0;
		// The loop sleeps between shows, and a window spanning the gap would average in frames from minutes ago
		_perf.window = 0;
		_perf.frames = 0;
		_perf.minDt = Infinity;
		_rafId = requestAnimationFrame(_frame);
	}

	function _loopStop() {
		if (!_rafId) return;
		cancelAnimationFrame(_rafId);
		_rafId = 0;
	}

	function _away() {
		return (_opts.pauseWhenHidden && document.hidden) || (_opts.pauseOnBlur && !document.hasFocus());
	}

	function _busy() {
		return _count > 0 || _showOn || _queue.length > 0;
	}

	function _onVisibility() {
		if (!_opts.pauseWhenHidden) return;
		if (document.hidden) _loopStop();
		else if (_busy()) _loopStart();
	}

	function _onBlur() {
		if (_opts.pauseOnBlur) _loopStop();
	}

	function _onFocus() {
		if (_opts.pauseOnBlur && _busy()) _loopStart();
	}

	// Turning the setting on partway through a show is someone asking for it to stop, so it is not left until the next start().
	// What is already up finishes under 'reduce', which lets explicit calls through as well
	function _onMotionChange() {
		if (!_canvas || !_reducedMotion()) return;
		if (_opts.respectReducedMotion === 'reduce') {
			_showOn = false;
			for (let i = _queue.length - 1; i >= 0; i--) {
				if (_queue[i].options?.show) _queue.splice(i, 1);
			}
		} else if (_opts.respectReducedMotion === 'block' && !_fadeTimer) {
			stop();
			_emit('blocked', {reason: 'reduced-motion'});
		}
	}

	function _onPointerMove(event) {
		_pointer.x = event.clientX;
		_pointer.y = event.clientY;
		_pointer.active = true;
	}

	// click rather than pointerdown, so only the primary button fires and a touch that turns into a scroll does not
	function _onClick(event) {
		const click = _opts.pointer.click;
		if (!click) return;
		if (_opts.pointer.ignore && event.target?.closest?.(_opts.pointer.ignore)) return;

		// Aimed through the pointer rather than as {x, y}, which reads anything up to 1 as a fraction and sends a click on the first pixel to the far edge
		_onPointerMove(event);
		if (click === 'burst') burst('pointer');
		else launch({to: 'pointer', shell: click !== 'launch' ? click : null});
	}

	function _bindGlobals() {
		if (_cleanups.length) return;
		const add = (target, name, fn) => {
			target.addEventListener(name, fn);
			_cleanups.push(() => target.removeEventListener(name, fn));
		};
		add(window, 'resize', _resize);
		add(document, 'visibilitychange', _onVisibility);
		add(window, 'blur', _onBlur);
		add(window, 'focus', _onFocus);
		// Safari 13 has the query but no way to listen to it like this, and there the setting is still read at every start
		const motion = window.matchMedia?.(REDUCED_MOTION);
		if (motion?.addEventListener) add(motion, 'change', _onMotionChange);
		_bindPointer();
	}

	// Pointer listeners go on the window rather than the canvas, so the canvas stays pointer-events: none and the page keeps its clicks.
	// They only go on while running, or one bare burst() would leave the whole page launching rockets on every click
	function _bindPointer() {
		if (!_cleanups.length) return;
		const wanted = _running && (!!_opts.pointer.click || _opts.pointer.aim);
		if (wanted === _pointerBound) return;

		if (!wanted) {
			window.removeEventListener('pointermove', _onPointerMove);
			window.removeEventListener('click', _onClick);
			_pointerBound = false;
			_pointer.active = false;
			return;
		}

		window.addEventListener('pointermove', _onPointerMove);
		window.addEventListener('click', _onClick);
		_cleanups.push(() => {
			window.removeEventListener('pointermove', _onPointerMove);
			window.removeEventListener('click', _onClick);
			_pointerBound = false;
		});
		_pointerBound = true;
	}

	function _isPlain(value) {
		return !!value && typeof value === 'object' && !Array.isArray(value);
	}

	function _oneOf(...values) {
		return value => values.includes(value);
	}

	function _rangeOk(value) {
		return Number.isFinite(value) || (Array.isArray(value) && value.length === 2 && value.every(Number.isFinite));
	}

	function _positionOk(value) {
		if (typeof value === 'string') return POSITIONS.includes(value);
		return _isPlain(value) && [value.x, value.y].every(axis => axis === undefined || Number.isFinite(axis));
	}

	function _weightsOk(value) {
		return _isPlain(value) && Object.values(value).every(weight => Number.isFinite(weight) && weight >= 0);
	}

	// closest() throws on a selector it cannot parse, and the click handler runs it on every click
	function _selectorOk(value) {
		if (typeof value !== 'string') return false;
		if (!value) return true;
		try {
			document.createElement('div').closest?.(value);
			return true;
		} catch {
			return false;
		}
	}

	// fillStyle keeps its old value when handed one it cannot parse, so a colour that reads back the same from two different starting points is one it took.
	// Caught here because addColorStop throws on it later, from inside the frame
	function _parses(colour) {
		if (typeof colour !== 'string') return false;
		if (!_probe) _probe = document.createElement('canvas').getContext('2d');
		_probe.fillStyle = '#000000';
		_probe.fillStyle = colour;
		const first = _probe.fillStyle;
		_probe.fillStyle = '#ffffff';
		_probe.fillStyle = colour;
		return _probe.fillStyle === first;
	}

	function _colourOk(spec) {
		if (typeof spec === 'string') return Object.keys(_palettes).includes(spec) || _parses(spec);
		if (Array.isArray(spec)) {
			if (typeof spec[0] === 'number') return spec.length === 2 && _rangeOk(spec);
			return spec.length > 0 && spec.every(_parses);
		}
		return _isPlain(spec) && Array.isArray(spec.hue) && _rangeOk(spec.hue);
	}

	function _reject(path, value) {
		_warn(`ignored "${path}": ${JSON.stringify(value) ?? value} is not a valid value`);
	}

	// Shape-checked against the defaults, with a rule wherever the default alone does not say what is allowed.
	// A key the defaults do not have is nearly always a typo, so it is named rather than merged in silently
	function _validateGroup(source, schema, rules, prefix) {
		const clean = {};
		for (const key in source) {
			const path = prefix + key;
			const value = source[key];
			if (!Object.prototype.hasOwnProperty.call(schema, key)) {
				_warn(`unknown option "${path}", ignored`);
				continue;
			}
			const fallback = schema?.[key];
			const rule = rules?.[key];
			let ok = true;

			if (typeof rule === 'function') {
				ok = rule(value);
			} else if (Array.isArray(fallback)) {
				ok = _rangeOk(value);
			} else if (_isPlain(fallback)) {
				if (_isPlain(value)) {
					clean[key] = _validateGroup(value, fallback, rule, `${path}.`);
					continue;
				}
				ok = false;
			} else if (typeof fallback === 'number') {
				ok = Number.isFinite(value);
			} else if (typeof fallback === 'string') {
				ok = typeof value === 'string';
			} else if (typeof fallback === 'boolean') {
				ok = typeof value === 'boolean';
			}

			if (ok) clean[key] = value;
			else _reject(path, value);
		}
		return clean;
	}

	function _validate(source) {
		if (!_isPlain(source)) {
			_warn(`ignored options: ${JSON.stringify(source) ?? source} is not an object`);
			return {};
		}
		const clean = _validateGroup(source, _schema, _optionRules, '');
		// true and false are what snow-fx and critter-fx take, so one config carries across the family
		if (typeof clean.respectReducedMotion === 'boolean') clean.respectReducedMotion = clean.respectReducedMotion ? 'block' : 'ignore';
		return clean;
	}

	function _validateShell(def, prefix = 'shell.') {
		const clean = _validateGroup(def, _shellBase, _shellRules, prefix);
		if (clean.pistil) clean.pistil = _validateShell(clean.pistil, `${prefix}pistil.`);
		return clean;
	}

	function _cleanShellSpec(spec) {
		if (spec === null || spec === undefined || typeof spec === 'string') return spec ?? null;
		if (!_isPlain(spec)) {
			_warn(`ignored shell: ${JSON.stringify(spec) ?? spec} is not a name or an object`);
			return null;
		}
		// Only a call can name the shell its overrides go on top of, so shell is not one of the fields
		const {shell, ...fields} = spec;
		const clean = _validateShell(fields);
		if (typeof shell === 'string') clean.shell = shell;
		else if (shell !== undefined) _reject('shell.shell', shell);
		return clean;
	}

	function _cleanPosition(value, name) {
		if (value === undefined || value === null || _positionOk(value)) return value ?? null;
		_reject(name, value);
		return null;
	}

	function _cleanLaunch(options) {
		if (!_isPlain(options)) {
			_warn(`ignored launch options: ${JSON.stringify(options) ?? options} is not an object`);
			return {};
		}

		const clean = {};
		for (const key in options) {
			const value = options[key];
			if (value === undefined) continue;
			if (key === 'flight' || key === 'rocket') {
				const group = _validateGroup({[key]: value}, _schema, _optionRules, '')[key];
				if (group) clean[key] = group;
			} else if (key === 'from' || key === 'to') {
				clean[key] = _cleanPosition(value, key);
			} else if (key === 'count' || key === 'stagger') {
				if (_rangeOk(value)) clean[key] = value;
				else _reject(key, value);
			} else if (key === 'shell') {
				clean.shell = _cleanShellSpec(value);
			} else {
				_warn(`unknown option "${key}", ignored`);
			}
		}
		return clean;
	}

	function _showWanted() {
		return _opts.show.enabled && !(_opts.respectReducedMotion === 'reduce' && _reducedMotion());
	}

	function _choose(next) {
		_merge(_chosen, next);
		_opts = _merge(_merge({}, _base), _chosen);
	}

	function _applyOpts(next, force) {
		next = _validate(next);
		_choose(next);
		if (_canvas && (force || ['layer', 'zIndex', 'behindZIndex', 'className', 'maxDpr'].some(key => key in next))) _fitCanvas();
		if ('maxParticles' in next || force) _allocate();
		if ('pointer' in next || force) _bindPointer();
		// Only enabled decides a running show, so tuning its rate leaves a show started or stopped by hand as it was
		if (_running && (force || 'enabled' in (next.show ?? {}))) _showOn = _showWanted();
		if (force || 'respectReducedMotion' in next) _onMotionChange();
		// Either pause option can have been what was holding it, or be what should be holding it now
		if (_away()) _loopStop();
		else if (_busy()) _loopStart();
	}

	function _ensureStage() {
		if (_fadeTimer) {
			// Anything asking for the stage mid fade wants it back, not torn down from under it a moment later
			clearTimeout(_fadeTimer);
			_fadeTimer = 0;
			_reveal();
		}
		if (_canvas) return true;
		_injectStyles();
		_buildCanvas();
		_allocate();
		_bindGlobals();
		return !!_canvas;
	}

	function _blocked() {
		if (_opts.respectReducedMotion !== 'block' || !_reducedMotion()) return false;
		_emit('blocked', {reason: 'reduced-motion'});
		return true;
	}

	function start(options = {}) {
		if (_running) {
			set(options);
			return api;
		}

		_base = _merge({}, _defaults);
		_choose(_validate(options));
		if (_blocked()) return api;

		// A bare burst() or a stop() still fading leaves a canvas up, built with other options than these
		_ensureStage();
		_fitCanvas();
		_allocate();
		_running = true;
		_paused = false;
		_bindPointer();
		_showOn = _showWanted();
		if (_showOn) {
			_showTimer = 0;
			_loopStart();
		}
		_emit('start', {});
		return api;
	}

	function _teardown() {
		clearTimeout(_fadeTimer);
		_fadeTimer = 0;
		_generation++;
		_loopStop();
		_paused = false;
		_queue.length = 0;
		_shellList.length = 0;
		if (_pool) _resetPool();
		// The next run measures its own frames, rather than starting at whatever this one was cut down to
		_perf.scale = 1;
		_perf.cooldown = 0;
		_destroyCanvas();
		while (_cleanups.length) _cleanups.pop()();
		_pointerBound = false;
		_pointer.active = false;
		_emit('stop', {});
	}

	// Nothing new goes up once stop() is called, but what is already in the air keeps flying while the canvas fades,
	// so the show dims out rather than freezing and then vanishing
	function stop(options) {
		_generation++;
		_running = false;
		_showOn = false;
		_queue.length = 0;
		_bindPointer();
		const fade = options?.fade !== false && _opts.fadeOut > 0 && !!_canvas;
		if (_fadeTimer && fade) return api;
		if (!fade) {
			_teardown();
			return api;
		}

		_canvas.style.transitionDuration = `${_opts.fadeOut}ms`;
		_canvas.classList.remove('fireworksfx-visible');
		_fadeTimer = setTimeout(_teardown, _opts.fadeOut);
		return api;
	}

	function toggle(options) {
		return _running ? stop() : start(options);
	}

	function pause() {
		if (_paused) return api;
		_paused = true;
		_loopStop();
		_emit('pause', {});
		return api;
	}

	function resume() {
		if (!_paused) return api;
		_paused = false;
		if (_busy()) _loopStart();
		_emit('resume', {});
		return api;
	}

	// Each gap is drawn on its own and added to the last, so stagger is the time between two rockets and the salvo keeps its order
	function _fire(options) {
		const generation = _generation;
		const count = Math.max(1, Math.round(_randOf(_range(options.count, 1))));
		const stagger = _range(options.stagger, 0);
		let delay = 0;
		for (let n = 0; n < count; n++) {
			if (generation !== _generation) return;
			if (n > 0) delay += _rand(stagger[0], stagger[1]) / 1000;
			if (delay > 0) _enqueue(_clock + delay, options);
			else _launchOne(options);
		}
		_loopStart();
	}

	// Salvos can overlap, so a launch goes in by time rather than on the end, which keeps the head the next one due
	function _enqueue(time, options) {
		let index = _queue.length;
		while (index > 0 && _queue[index - 1].time > time) index--;
		_queue.splice(index, 0, {time, options});
	}

	function launch(options = {}) {
		if (_blocked() || !_ensureStage()) return api;
		_fire(_cleanLaunch(options));
		return api;
	}

	function burst(at, spec) {
		if (_blocked() || !_ensureStage()) return api;
		_resolvePoint(_cleanPosition(at, 'at') ?? 'sky', _to);
		_detonate(_to.x, _to.y, _shellFor(_cleanShellSpec(spec)));
		return api;
	}

	function show(options) {
		if (options) set({show: options});
		if (_blocked()) return api;

		_ensureStage();
		_showOn = !(_opts.respectReducedMotion === 'reduce' && _reducedMotion());
		_showTimer = 0;
		_loopStart();
		return api;
	}

	function clearTrails() {
		_clear();
		_sweepAt = _opts.trailSweep > 0 ? _clock + _opts.trailSweep : 0;
		return api;
	}

	function stopShow() {
		_showOn = false;
		return api;
	}

	function set(next = {}) {
		_applyOpts(next);
		return api;
	}

	function get(key) {
		const copy = _merge({}, _opts);
		return key ? copy[key] : copy;
	}

	function reset() {
		_base = _merge({}, _defaults);
		_chosen = {};
		_opts = _merge({}, _base);
		if (_canvas) _applyOpts({}, true);
		return api;
	}

	function setDefaults(options) {
		_merge(_defaults, _validate(options));
		return api;
	}

	function shell(name) {
		const def = _shellDefs[name];
		return def ? _merge(_merge({}, _shellBase), def) : null;
	}

	function registerShell(name, def) {
		if (typeof name !== 'string' || !name || !_isPlain(def)) {
			_warn('registerShell() needs a name and a definition object');
			return api;
		}
		_shellDefs[name] = _validateShell(def);
		_shellCache.delete(name);
		return api;
	}

	function on(name, fn) {
		if (!_handlers[name]) _handlers[name] = [];
		_handlers[name].push(fn);
		return api;
	}

	function off(name, fn) {
		const list = _handlers[name];
		if (!list) return api;
		const index = list.indexOf(fn);
		if (index > -1) list.splice(index, 1);
		return api;
	}

	function state() {
		return {
			running: _running,
			paused: _paused || _away(),
			show: _showOn,
			particles: _count,
			pool: _pool,
			queued: _queue.length,
			sprites: _spriteColours.length,
			fps: _perf.fps,
			degradeScale: _perf.scale,
			// What 0.1.0 called it
			scale: _perf.scale,
			reducedMotion: _reducedMotion(),
		};
	}

	function debugInfo() {
		return {
			version: VERSION,
			userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
			viewport: {width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1},
			reducedMotion: _reducedMotion(),
			state: state(),
			options: get(),
			shells: Object.keys(_shellDefs),
			warnings: _warnings.slice(),
		};
	}

	function destroy() {
		stop({fade: false});
		// A second copy, bundled in with something else, shares the one style block
		if (!document.querySelector('.fireworksfx-canvas')) document.getElementById('FireworksStyles')?.remove();
		for (const key in _handlers) delete _handlers[key];
		_warnedOnce.clear();

		_atlas = null;
		_atlasCtx = null;
		_spriteColours = [];
		_spriteUsed = [];
		_spriteIndex.clear();
		_shellCache.clear();
		_shellList = [];
		_pool = 0;
		_count = 0;
		_top = 0;
		_px = _py = _pvx = _pvy = _pLife = _pMaxLife = _pSize = _pAlpha = _pDrag = _pGrav = _pSprite = _free = null;
		_pKind = _pFlags = _pPayload = _pTrace = _pTimer = _pEmit = null;
		_pOx = _pOy = _pCx = _pCy = _pTx = _pTy = null;
		return api;
	}

	const api = {
		start, stop, toggle, pause, resume, destroy,
		set, get, reset, state, setDefaults, debugInfo,
		launch, burst, show, stopShow, clearTrails, shell, registerShell,
		on, off,
		get shells() {
			return Object.keys(_shellDefs);
		},
		get palettes() {
			return Object.keys(_palettes);
		},
		get running() {
			return _running;
		},
	};

	return api;
})();

if (typeof window !== 'undefined') window.Fireworks = Fireworks;
if (typeof module !== 'undefined' && module.exports) module.exports = Fireworks;
