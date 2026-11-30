/*! AudioJS - MIT License */

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v)));
const toGain = (v) => clamp(v, 0, 100) / 100;

/**
 * AudioJS - simple Web Audio API library for web games.
 * SFX are decoded into buffers (low latency); music is streamed via
 * HTMLAudioElement routed through the Web Audio graph.
 */
export class AudioJS {
    /**
     * @param {object} [options]
     * @param {number} [options.masterVolume=100]
     * @param {number} [options.musicVolume=100]
     * @param {number} [options.sfxVolume=100]
     * @param {function} [options.onError] custom error handler (default: alert)
     */
    constructor(options = {}) {
        this.options = options;
        this.ctx = null;
        this._volumes = {
            master: clamp(options.masterVolume ?? 100, 0, 100),
            music: clamp(options.musicVolume ?? 100, 0, 100),
            sfx: clamp(options.sfxVolume ?? 100, 0, 100),
        };
        this._sounds = new Map(); // name -> {type, buffer|url}
        this._instances = new Map(); // id -> instance
        this._nextId = 1;
        this._currentMusic = null;
        this._unlockHandler = null;
    }

    _error(msg) {
        if (typeof this.options.onError === 'function') this.options.onError(msg);
        else alert(`AudioJS error: ${msg}`);
    }

    /** Create the AudioContext and gain graph. Call once (ideally from a user gesture). */
    init() {
        if (this.ctx) return true;
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            this.ctx = new Ctx();
            this.masterGain = this.ctx.createGain();
            this.musicGain = this.ctx.createGain();
            this.sfxGain = this.ctx.createGain();
            this.musicGain.connect(this.masterGain);
            this.sfxGain.connect(this.masterGain);
            this.masterGain.connect(this.ctx.destination);
            this.masterGain.gain.value = toGain(this._volumes.master);
            this.musicGain.gain.value = toGain(this._volumes.music);
            this.sfxGain.gain.value = toGain(this._volumes.sfx);
            this._installUnlock();
            return true;
        } catch (e) {
            this._error(`Unable to initialise Web Audio: ${e.message}`);
            return false;
        }
    }

    _installUnlock() {
        if (this.ctx.state === 'running') return;
        this._unlockHandler = () => this.resumeContext();
        for (const ev of ['pointerdown', 'keydown', 'touchend']) {
            window.addEventListener(ev, this._unlockHandler, { passive: true });
        }
    }

    _removeUnlock() {
        if (!this._unlockHandler) return;
        for (const ev of ['pointerdown', 'keydown', 'touchend']) {
            window.removeEventListener(ev, this._unlockHandler);
        }
        this._unlockHandler = null;
    }

    /** Resume a suspended AudioContext (autoplay policy). */
    async resumeContext() {
        if (!this.ctx) return false;
        try {
            if (this.ctx.state === 'suspended') await this.ctx.resume();
            if (this.ctx.state === 'running') this._removeUnlock();
            return this.ctx.state === 'running';
        } catch (e) {
            this._error(`Unable to resume audio context: ${e.message}`);
            return false;
        }
    }

    _ready(fn) {
        if (!this.ctx) {
            this._error(`${fn}: AudioJS not initialised. Call init() first.`);
            return false;
        }
        return true;
    }

    static _checkType(source) {
        const name = (source && source.name) || (typeof source === 'string' ? source : '');
        const mime = (source && source.type) || '';
        const ok = /\.(mp3|wav)(\?.*)?$/i.test(name) || /audio\/(mpeg|mp3|wav|x-wav|wave)/i.test(mime) ||
            (typeof source === 'string' && source.startsWith('blob:'));
        return ok || !(name || mime); // unknown -> let decoder decide
    }

    /**
     * Load a sound.
     * @param {string} name unique name
     * @param {string|File|Blob|ArrayBuffer} source URL, File/Blob or ArrayBuffer
     * @param {'sfx'|'music'} [type='sfx']
     * @returns {Promise<boolean>}
     */
    async load(name, source, type = 'sfx') {
        if (!this._ready('load')) return false;
        if (type !== 'sfx' && type !== 'music') {
            this._error(`load: invalid type "${type}" (use 'sfx' or 'music')`);
            return false;
        }
        if (!AudioJS._checkType(source)) {
            this._error(`load: "${name}" must be MP3 or WAV`);
            return false;
        }
        try {
            if (this._sounds.has(name)) this.unload(name);
            let data;
            if (typeof source === 'string') {
                const r = await fetch(source);
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                data = await r.arrayBuffer();
            } else if (source instanceof ArrayBuffer) {
                data = source.slice(0);
            } else if (source instanceof Blob) {
                data = await source.arrayBuffer();
            } else {
                throw new Error('unsupported source');
            }
            if (type === 'sfx') {
                const buffer = await this.ctx.decodeAudioData(data);
                this._sounds.set(name, { type, buffer });
            } else {
                // validate by decoding a copy, then keep a blob URL for streaming
                await this.ctx.decodeAudioData(data.slice(0));
                const blob = new Blob([data], { type: (source && source.type) || 'audio/mpeg' });
                this._sounds.set(name, { type, url: URL.createObjectURL(blob) });
            }
            return true;
        } catch (e) {
            this._error(`Failed to load "${name}": ${e.message}`);
            return false;
        }
    }

    isLoaded(name) { return this._sounds.has(name); }

    /** Names of loaded sounds. */
    getLoaded() { return [...this._sounds.keys()]; }

    /** Stop all instances of a sound and free its memory. */
    unload(name) {
        const s = this._sounds.get(name);
        if (!s) return false;
        for (const [id, inst] of [...this._instances]) {
            if (inst.name === name) this._destroyInstance(id);
        }
        if (s.url) URL.revokeObjectURL(s.url);
        this._sounds.delete(name);
        return true;
    }

    unloadAll() { for (const n of this.getLoaded()) this.unload(n); }

    _get(name, type, fn) {
        if (!this._ready(fn)) return null;
        const s = this._sounds.get(name);
        if (!s || s.type !== type) {
            this._error(`${fn}: ${type} "${name}" is not loaded`);
            return null;
        }
        return s;
    }

    /**
     * Play a sound effect (fire-and-forget; many can overlap).
     * @param {string} name
     * @param {{volume?:number, loop?:boolean, fadeIn?:number, rate?:number}} [opts] volume 0-100, fadeIn seconds
     * @returns {number|null} instance id
     */
    playSfx(name, opts = {}) {
        const s = this._get(name, 'sfx', 'playSfx');
        if (!s) return null;
        this.resumeContext();
        const src = this.ctx.createBufferSource();
        src.buffer = s.buffer;
        src.loop = !!opts.loop;
        if (opts.rate) src.playbackRate.value = opts.rate;
        const gain = this.ctx.createGain();
        src.connect(gain).connect(this.sfxGain);
        const id = this._nextId++;
        const inst = { id, name, type: 'sfx', src, gain, level: toGain(opts.volume ?? 100), paused: false, ended: false };
        src.onended = () => { if (!inst.paused) this._destroyInstance(id); };
        this._instances.set(id, inst);
        this._setLevel(inst, inst.level, opts.fadeIn);
        src.start();
        inst.startedAt = this.ctx.currentTime;
        return id;
    }

    /**
     * Play a music track (streamed). Several tracks may play at once.
     * @param {string} name
     * @param {{volume?:number, loop?:boolean, fadeIn?:number}} [opts]
     * @returns {number|null} instance id
     */
    playMusic(name, opts = {}) {
        const s = this._get(name, 'music', 'playMusic');
        if (!s) return null;
        this.resumeContext();
        const el = new Audio(s.url);
        el.loop = !!opts.loop;
        const node = this.ctx.createMediaElementSource(el);
        const gain = this.ctx.createGain();
        node.connect(gain).connect(this.musicGain);
        const id = this._nextId++;
        const inst = { id, name, type: 'music', el, node, gain, level: toGain(opts.volume ?? 100), paused: false };
        el.onended = () => this._destroyInstance(id);
        this._instances.set(id, inst);
        this._setLevel(inst, inst.level, opts.fadeIn);
        el.play().catch((e) => {
            this._destroyInstance(id);
            this._error(`playMusic "${name}" failed: ${e.message}`);
        });
        this._currentMusic = id;
        return id;
    }

    _setLevel(inst, target, seconds = 0) {
        const g = inst.gain.gain;
        const t = this.ctx.currentTime;
        g.cancelScheduledValues(t);
        if (seconds > 0) {
            g.setValueAtTime(0, t);
            g.linearRampToValueAtTime(target, t + seconds);
        } else {
            g.setValueAtTime(target, t);
        }
    }

    _destroyInstance(id) {
        const inst = this._instances.get(id);
        if (!inst) return;
        this._instances.delete(id);
        clearTimeout(inst.timer);
        try {
            if (inst.type === 'sfx') {
                inst.src.onended = null;
                inst.src.stop();
                inst.src.disconnect();
            } else {
                inst.el.onended = null;
                inst.el.pause();
                inst.el.removeAttribute('src');
                inst.el.load();
                inst.node.disconnect();
            }
            inst.gain.disconnect();
        } catch (_) { /* already stopped */ }
        if (this._currentMusic === id) this._currentMusic = null;
    }

    _resolve(target) {
        // target: instance id, sound name, or undefined (all)
        const all = [...this._instances.values()];
        if (target === undefined || target === null) return all;
        if (typeof target === 'number') return all.filter((i) => i.id === target);
        return all.filter((i) => i.name === target);
    }

    /**
     * Stop instance(s) by id or sound name; fadeOut in seconds.
     */
    stop(target, fadeOut = 0) {
        if (!this.ctx) return;
        for (const inst of this._resolve(target)) {
            if (fadeOut > 0) {
                const g = inst.gain.gain;
                const t = this.ctx.currentTime;
                g.cancelScheduledValues(t);
                g.setValueAtTime(g.value, t);
                g.linearRampToValueAtTime(0, t + fadeOut);
                clearTimeout(inst.timer);
                inst.timer = setTimeout(() => this._destroyInstance(inst.id), fadeOut * 1000 + 30);
            } else {
                this._destroyInstance(inst.id);
            }
        }
    }

    stopAll(fadeOut = 0) { this.stop(undefined, fadeOut); }
    stopMusic(fadeOut = 0) {
        for (const i of this._resolve()) if (i.type === 'music') this.stop(i.id, fadeOut);
    }
    stopSfx() {
        for (const i of this._resolve()) if (i.type === 'sfx') this.stop(i.id);
    }

    /** Pause instance(s). SFX pause suspends the whole sfx via per-instance offset tracking. */
    pause(target) {
        for (const inst of this._resolve(target)) {
            if (inst.paused) continue;
            inst.paused = true;
            if (inst.type === 'music') {
                inst.el.pause();
            } else {
                const dur = inst.src.buffer.duration;
                inst.offset = ((this.ctx.currentTime - (inst.startedAt ?? 0)) % dur);
                inst.src.onended = null;
                try { inst.src.stop(); } catch (_) {}
            }
        }
    }

    /** Resume paused instance(s). */
    resume(target) {
        if (!this.ctx) return;
        this.resumeContext();
        for (const inst of this._resolve(target)) {
            if (!inst.paused) continue;
            inst.paused = false;
            if (inst.type === 'music') {
                inst.el.play().catch((e) => this._error(`resume failed: ${e.message}`));
            } else {
                const old = inst.src;
                const src = this.ctx.createBufferSource();
                src.buffer = old.buffer;
                src.loop = old.loop;
                src.playbackRate.value = old.playbackRate.value;
                src.connect(inst.gain);
                src.onended = () => { if (!inst.paused) this._destroyInstance(inst.id); };
                inst.src = src;
                inst.startedAt = this.ctx.currentTime - (inst.offset || 0);
                src.start(0, inst.offset || 0);
            }
        }
    }

    pauseAll() { this.pause(); }
    resumeAll() { this.resume(); }

    isPlaying(target) {
        return this._resolve(target).some((i) => !i.paused);
    }

    /**
     * Crossfade from the current music to another track.
     * @param {string} name new track
     * @param {number} [seconds=3] 1-10 recommended
     * @param {{loop?:boolean, volume?:number}} [opts]
     * @returns {number|null} id of new music instance
     */
    transitionMusic(name, seconds = 3, opts = {}) {
        if (!this._get(name, 'music', 'transitionMusic')) return null;
        seconds = clamp(seconds, 0.1, 60);
        const outgoing = this._resolve().filter((i) => i.type === 'music' && !i.fading);
        for (const o of outgoing) { o.fading = true; this.stop(o.id, seconds); }
        return this.playMusic(name, { loop: true, ...opts, fadeIn: seconds });
    }

    /** Fade an instance to a level (0-100) over seconds. */
    fadeTo(target, volume, seconds = 1) {
        if (!this.ctx) return;
        for (const inst of this._resolve(target)) {
            const g = inst.gain.gain;
            const t = this.ctx.currentTime;
            g.cancelScheduledValues(t);
            g.setValueAtTime(g.value, t);
            g.linearRampToValueAtTime(toGain(volume), t + seconds);
            inst.level = toGain(volume);
        }
    }

    setMasterVolume(v) { this._setBus('master', this.masterGain, v); }
    setMusicVolume(v) { this._setBus('music', this.musicGain, v); }
    setSfxVolume(v) { this._setBus('sfx', this.sfxGain, v); }
    getMasterVolume() { return this._volumes.master; }
    getMusicVolume() { return this._volumes.music; }
    getSfxVolume() { return this._volumes.sfx; }

    _setBus(key, node, v) {
        this._volumes[key] = clamp(v, 0, 100);
        if (node) node.gain.setTargetAtTime(toGain(v), this.ctx.currentTime, 0.015);
    }

    /** Stop everything, unload all sounds and close the AudioContext. */
    async destroy() {
        this.stopAll();
        this.unloadAll();
        this._removeUnlock();
        if (this.ctx) {
            try { await this.ctx.close(); } catch (_) {}
            this.ctx = null;
        }
    }
}

export default AudioJS;
