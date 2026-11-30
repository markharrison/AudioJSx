const clampVolume = (value, label) => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number`);
  }
  return Math.max(0, Math.min(100, value));
};

const validFade = (seconds, label) => {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    throw new TypeError(`${label} must be a non-negative number`);
  }
  return seconds;
};

const reportedErrors = new WeakSet();

export class AudioJS {
  constructor() {
    this.context = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.assets = new Map();
    this.music = new Map();
    this.sfx = new Map();
    this.currentMusic = null;
    this._destroyed = false;
    this._nextSfxId = 1;
    this._volumes = { master: 100, music: 100, sfx: 100 };
  }

  async initialize() {
    if (this._destroyed) {
      throw this._showError(new Error("AudioJS has been cleaned up and cannot be reused"));
    }
    if (!this.context) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) {
        throw this._showError(new Error("The Web Audio API is not available in this browser"));
      }

      this.context = new AudioContextClass();
      this.masterGain = this.context.createGain();
      this.musicGain = this.context.createGain();
      this.sfxGain = this.context.createGain();
      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.context.destination);
      this._setGain(this.masterGain, this._volumes.master);
      this._setGain(this.musicGain, this._volumes.music);
      this._setGain(this.sfxGain, this._volumes.sfx);
    }
    return this.context;
  }

  async resumeContext() {
    await this.initialize();
    if (this.context.state === "suspended") {
      try {
        await this.context.resume();
      } catch (error) {
        throw this._showError(error, "The browser blocked audio. Interact with the page and try again.");
      }
    }
    if (this.context.state !== "running") {
      throw this._showError(
        new Error(`Audio context is ${this.context.state}`),
        "Audio could not be started. Interact with the page and try again."
      );
    }
    return this.context;
  }

  async load(name, source, type = "sfx") {
    try {
      if (!name || typeof name !== "string") {
        throw new TypeError("Asset name must be a non-empty string");
      }
      if (type !== "music" && type !== "sfx") {
        throw new TypeError('Asset type must be either "music" or "sfx"');
      }
      await this.initialize();
      this.unload(name);
      return type === "music"
        ? await this._loadMusic(name, source)
        : await this._loadSfx(name, source);
    } catch (error) {
      throw this._showError(error, `Could not load "${name}".`);
    }
  }

  loadMusic(name, source) {
    return this.load(name, source, "music");
  }

  loadSfx(name, source) {
    return this.load(name, source, "sfx");
  }

  unload(name) {
    const record = this.assets.get(name);
    if (!record) return false;

    if (record.type === "music") {
      for (const playback of this.music.values()) {
        if (playback.name === name) this._disposeMusicPlayback(playback);
      }
      record.source.pause();
      record.source.removeAttribute("src");
      record.source.load();
      if (record.objectUrl) URL.revokeObjectURL(record.objectUrl);
    } else {
      for (const playback of [...this.sfx.values()]) {
        if (playback.name === name) {
          try {
            playback.source.stop();
          } catch {
            // The source may already have ended.
          }
          this._removeSfx(playback);
        }
      }
    }
    this.assets.delete(name);
    return true;
  }

  unloadAll() {
    for (const name of [...this.assets.keys()]) this.unload(name);
  }

  async playMusic(name, options = {}) {
    const playback = await this._startMusic(name, options);
    if (!playback) return null;
    this._stopOtherMusic(name, 0);
    this.currentMusic = name;
    return playback;
  }

  async transitionMusic(name, duration = 2, options = {}) {
    try {
      const fade = validFade(duration, "Transition duration");
      const previousName = this.currentMusic;
      const playback = await this._startMusic(name, {
        ...options,
        fadeIn: fade
      });
      if (!playback) return null;

      if (previousName && previousName !== name) {
        const previous = this.music.get(previousName);
        if (previous) {
          this._rampGain(previous.gain, 0, fade);
          previous.stopTimer = setTimeout(() => this._disposeMusicPlayback(previous), fade * 1000);
        }
      }
      this.currentMusic = name;
      return playback;
    } catch (error) {
      throw this._showError(error, `Could not transition to "${name}".`);
    }
  }

  async pauseMusic(name = this.currentMusic) {
    if (!name) return false;
    const playback = this.music.get(name);
    if (playback) playback.element.pause();
    return Boolean(playback);
  }

  async resumeMusic(name = this.currentMusic) {
    if (!name) return false;
    const playback = this.music.get(name);
    if (!playback) return false;
    try {
      await this.resumeContext();
      await playback.element.play();
      return true;
    } catch (error) {
      throw this._showError(error, `Could not resume "${name}".`);
    }
  }

  stopMusic(name = null, fadeOut = 0) {
    try {
      const fade = validFade(fadeOut, "Fade-out duration");
      const playbacks = name ? [this.music.get(name)].filter(Boolean) : [...this.music.values()];
      for (const playback of playbacks) {
        if (fade > 0 && !playback.element.paused) {
          this._rampGain(playback.gain, 0, fade);
          playback.stopTimer = setTimeout(() => this._disposeMusicPlayback(playback), fade * 1000);
        } else {
          this._disposeMusicPlayback(playback);
        }
      }
      if (!name || name === this.currentMusic) this.currentMusic = null;
      return playbacks.length > 0;
    } catch (error) {
      throw this._showError(error);
    }
  }

  pause() {
    return this.pauseMusic();
  }

  resume() {
    return this.resumeMusic();
  }

  stop(fadeOut = 0) {
    return this.stopMusic(null, fadeOut);
  }

  async playSfx(name, options = {}) {
    try {
      await this.resumeContext();
      const record = this.assets.get(name);
      if (!record || record.type !== "sfx") {
        throw new Error(`SFX "${name}" is not loaded`);
      }
      const fadeIn = validFade(options.fadeIn ?? 0, "Fade-in duration");
      const volume = clampVolume(options.volume ?? 100, "SFX volume");
      const source = this.context.createBufferSource();
      const gain = this.context.createGain();
      const id = this._nextSfxId++;
      source.buffer = record.buffer;
      source.loop = Boolean(options.loop);
      gain.gain.value = fadeIn > 0 ? 0 : volume / 100;
      source.connect(gain);
      gain.connect(this.sfxGain);
      const playback = { id, name, source, gain };
      this.sfx.set(id, playback);
      source.onended = () => this._removeSfx(playback);
      source.start(0, Math.max(0, options.offset || 0));
      if (fadeIn > 0) this._rampGain(gain, volume / 100, fadeIn);
      return {
        id,
        stop: (fadeOut = 0) => this.stopSfx(id, fadeOut)
      };
    } catch (error) {
      throw this._showError(error, `Could not play SFX "${name}".`);
    }
  }

  stopSfx(id, fadeOut = 0) {
    const playback = this.sfx.get(id);
    if (!playback) return false;
    try {
      const fade = validFade(fadeOut, "Fade-out duration");
      if (fade > 0) {
        this._rampGain(playback.gain, 0, fade);
        playback.source.stop(this.context.currentTime + fade);
      } else {
        try {
          playback.source.stop();
        } catch {
          // It is safe to stop an already-ended source.
        }
      }
      return true;
    } catch (error) {
      throw this._showError(error);
    }
  }

  stopAllSfx(fadeOut = 0) {
    for (const id of this.sfx.keys()) this.stopSfx(id, fadeOut);
  }

  setMasterVolume(value) {
    try {
      this._volumes.master = clampVolume(value, "Master volume");
      this._setGain(this.masterGain, this._volumes.master);
      return this._volumes.master;
    } catch (error) {
      throw this._showError(error);
    }
  }

  setMusicVolume(value) {
    try {
      this._volumes.music = clampVolume(value, "Music volume");
      this._setGain(this.musicGain, this._volumes.music);
      return this._volumes.music;
    } catch (error) {
      throw this._showError(error);
    }
  }

  setSfxVolume(value) {
    try {
      this._volumes.sfx = clampVolume(value, "SFX volume");
      this._setGain(this.sfxGain, this._volumes.sfx);
      return this._volumes.sfx;
    } catch (error) {
      throw this._showError(error);
    }
  }

  get volumes() {
    return { ...this._volumes };
  }

  get contextState() {
    return this.context ? this.context.state : "not-initialized";
  }

  async cleanup() {
    try {
      this.stopMusic();
      this.stopAllSfx();
      this.unloadAll();
      if (this.context && this.context.state !== "closed") await this.context.close();
      this.context = null;
      this.masterGain = null;
      this.musicGain = null;
      this.sfxGain = null;
      this._destroyed = true;
    } catch (error) {
      throw this._showError(error, "Could not clean up AudioJS.");
    }
  }

  destroy() {
    return this.cleanup();
  }

  async _loadMusic(name, source) {
    let objectUrl = null;
    let url = source;
    if (source instanceof Blob) {
      objectUrl = URL.createObjectURL(source);
      url = objectUrl;
    } else if (!(typeof source === "string" && source)) {
      throw new TypeError("Music source must be a URL or Blob/File");
    }

    const element = new Audio();
    element.preload = "auto";
    element.src = url;
    element.load();
    try {
      await new Promise((resolve, reject) => {
        const ready = () => finish(resolve);
        const failed = () => finish(() => reject(new Error("The music file could not be decoded")));
        const finish = (callback) => {
          element.removeEventListener("canplay", ready);
          element.removeEventListener("error", failed);
          callback();
        };
        element.addEventListener("canplay", ready, { once: true });
        element.addEventListener("error", failed, { once: true });
      });
      const node = this.context.createMediaElementSource(element);
      this.assets.set(name, { name, type: "music", source: element, node, objectUrl });
      return { name, type: "music", duration: Number.isFinite(element.duration) ? element.duration : 0 };
    } catch (error) {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      element.removeAttribute("src");
      throw error;
    }
  }

  async _loadSfx(name, source) {
    let data;
    if (source instanceof Blob) {
      data = await source.arrayBuffer();
    } else if (typeof source === "string" && source) {
      const response = await fetch(source);
      if (!response.ok) throw new Error(`HTTP ${response.status} while loading audio`);
      data = await response.arrayBuffer();
    } else {
      throw new TypeError("SFX source must be a URL or Blob/File");
    }
    const buffer = await this.context.decodeAudioData(data);
    this.assets.set(name, { name, type: "sfx", buffer });
    return { name, type: "sfx", duration: buffer.duration };
  }

  async _startMusic(name, options) {
    try {
      await this.resumeContext();
      const record = this.assets.get(name);
      if (!record || record.type !== "music") {
        throw new Error(`Music "${name}" is not loaded`);
      }

      this._disposeMusicPlayback(this.music.get(name));
      const fadeIn = validFade(options.fadeIn ?? 0, "Fade-in duration");
      const gain = this.context.createGain();
      gain.gain.value = fadeIn > 0 ? 0 : 1;
      record.node.connect(gain);
      gain.connect(this.musicGain);
      record.source.loop = Boolean(options.loop);
      record.source.currentTime = Math.max(0, options.offset || 0);
      const playback = { name, element: record.source, node: record.node, gain, stopTimer: null };
      this.music.set(name, playback);
      await record.source.play();
      if (fadeIn > 0) this._rampGain(gain, 1, fadeIn);
      return playback;
    } catch (error) {
      throw this._showError(error, `Could not play music "${name}".`);
    }
  }

  _stopOtherMusic(keepName, fadeOut) {
    for (const playback of [...this.music.values()]) {
      if (playback.name !== keepName) {
        if (fadeOut > 0) {
          this._rampGain(playback.gain, 0, fadeOut);
          playback.stopTimer = setTimeout(() => this._disposeMusicPlayback(playback), fadeOut * 1000);
        } else {
          this._disposeMusicPlayback(playback);
        }
      }
    }
  }

  _disposeMusicPlayback(playback) {
    if (!playback) return;
    if (playback.stopTimer) clearTimeout(playback.stopTimer);
    playback.element.pause();
    playback.element.currentTime = 0;
    try {
      playback.node.disconnect(playback.gain);
      playback.gain.disconnect();
    } catch {
      // The node may already be disconnected during cleanup.
    }
    if (this.music.get(playback.name) === playback) this.music.delete(playback.name);
  }

  _removeSfx(playback) {
    this.sfx.delete(playback.id);
    try {
      playback.source.disconnect();
      playback.gain.disconnect();
    } catch {
      // The nodes may already be disconnected during cleanup.
    }
  }

  _rampGain(node, value, duration) {
    const now = this.context.currentTime;
    node.gain.cancelScheduledValues(now);
    node.gain.setValueAtTime(node.gain.value, now);
    node.gain.linearRampToValueAtTime(value, now + duration);
  }

  _setGain(node, volume) {
    if (node) node.gain.setValueAtTime(volume / 100, this.context.currentTime);
  }

  _showError(error, prefix = "") {
    const wrapped = error instanceof Error ? error : new Error(String(error));
    if (reportedErrors.has(wrapped)) return wrapped;
    const message = prefix && !wrapped.message.startsWith(prefix)
      ? `${prefix}\n${wrapped.message}`
      : wrapped.message;
    if (typeof window !== "undefined" && typeof window.alert === "function") {
      window.alert(message);
    }
    const reported = new Error(message, { cause: wrapped });
    reportedErrors.add(reported);
    return reported;
  }
}
