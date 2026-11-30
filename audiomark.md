# AudioJS documentation

AudioJS is a dependency-free Web Audio API wrapper for simple browser games. It
separates frequently triggered sound effects from longer music tracks and gives
each category its own gain control.

## Quickstart

Serve your game over HTTP and add AudioJS as an ES module. Calling
`resumeContext()` from a click, tap, or key event satisfies the autoplay rules
used by modern browsers.

```html
<button id="start">Start game</button>
<script type="module">
  import { AudioJS } from "./audio.js";

  const audio = new AudioJS();

  document.querySelector("#start").addEventListener("click", async () => {
    await audio.resumeContext();
    await audio.loadMusic("theme", "./audio/theme.mp3");
    await audio.loadSfx("coin", "./audio/coin.wav");
    await audio.playMusic("theme", { loop: true, fadeIn: 1.5 });
  });
</script>
```

All errors are reported with `alert()` and are also thrown to the caller. An
application can therefore wrap calls in `try`/`catch` when it wants to update
its own interface.

## Examples

### Load local files selected by a player

```js
const file = document.querySelector("#audio-file").files[0];
await audio.loadSfx("jump", file);
```

`File` and `Blob` objects are supported anywhere a source is accepted. URL
strings work for MP3 and WAV files hosted with the page. Music elements stream
and cache according to the browser's `audio` preload behavior; effects are
decoded into an `AudioBuffer` for low-latency playback.

### Play several effects at once

```js
const shot = await audio.playSfx("shot", { volume: 80 });
await audio.playSfx("impact");
await audio.playSfx("alarm", { loop: true });

shot.stop(0.2); // Fade this particular shot out over 0.2 seconds.
```

Each call to `playSfx()` creates an independent source, so repeated or
different effects can overlap.

### Control music

```js
await audio.playMusic("theme", { loop: true, fadeIn: 2 });
await audio.pauseMusic();
await audio.resumeMusic();
audio.stopMusic("theme", 1); // Optional one-second fade-out.
```

`playMusic()` starts one current track and stops other music immediately. To
blend instead, use `transitionMusic()`.

### Crossfade music tracks

```js
await audio.loadMusic("theme", "./theme.mp3");
await audio.loadMusic("boss", "./boss.mp3");
await audio.playMusic("theme", { loop: true });

// The old track fades out while the new one fades in over four seconds.
await audio.transitionMusic("boss", 4, { loop: true });
```

### Change volumes

Volume values are clamped to the inclusive range 0–100:

```js
audio.setMasterVolume(80);
audio.setMusicVolume(60);
audio.setSfxVolume(100);
console.log(audio.volumes);
```

### Unload and clean up

```js
audio.stopAllSfx(0.25);
audio.unload("old-theme");
audio.unloadAll();
await audio.cleanup(); // Closes the AudioContext; this instance cannot be reused.
```

Call `cleanup()` when leaving a game or releasing a game level. A new
`AudioJS` instance should be created if audio is needed again.

## Playback model

The audio graph contains independent music and sound-effect gain nodes. Both
feed a master gain node and then the AudioContext destination:

```text
Music source(s) --> music volume --> master volume --> speakers
SFX source(s)   --> sfx volume   --> master volume --> speakers
```

Music assets use streamed `HTMLAudioElement` sources, which supports seeking,
pause/resume, and long tracks without decoding the complete file into memory.
SFX assets are decoded when loaded so playback starts with very low latency.
All loaded music and SFX are allowed to coexist.

## Complete API

### `new AudioJS()`

Creates an inactive audio manager. It does not create an `AudioContext` until
`initialize()`, `resumeContext()`, or a loading/playback method needs one.

### `initialize()`

Creates the audio context and gain graph. It does not bypass browser autoplay
restrictions. Returns a promise resolving to the `AudioContext`.

### `resumeContext()`

Initializes audio and resumes a suspended context. Call this from a user
interaction before other playback if the browser requires it. It resolves to
the running `AudioContext`, or throws and displays an alert when audio remains
blocked.

### `load(name, source, type = "sfx")`

Preloads an asset.

- `name`: non-empty key used by later playback and unload calls. Loading the
  same name replaces the existing asset.
- `source`: URL string, `File`, or `Blob` containing MP3 or WAV audio.
- `type`: `"music"` or `"sfx"`.

Returns a promise for `{ name, type, duration }`, where duration is in seconds.

### `loadMusic(name, source)`

Convenience form of `load(name, source, "music")`.

### `loadSfx(name, source)`

Convenience form of `load(name, source, "sfx")`.

### `unload(name)`

Stops playback using the named asset, releases it, revokes a `File`/`Blob`
object URL when applicable, and removes it from the cache. Returns `true` if an
asset was removed, otherwise `false`.

### `unloadAll()`

Unloads every music and SFX asset.

### `playMusic(name, options = {})`

Starts a preloaded music asset and stops other music immediately. Supported
options:

- `loop` (default `false`): repeat when the end is reached.
- `fadeIn` (default `0`): gain ramp duration in seconds.
- `offset` (default `0`): starting position in seconds.

Returns a promise for an internal playback record. The method resumes the
audio context first.

### `transitionMusic(name, duration = 2, options = {})`

Crossfades from the current track to another preloaded music track. The
duration is in seconds and accepts any non-negative number. `options` are the
same as for `playMusic()`, except that the incoming `fadeIn` is controlled by
the transition duration. The previous track is paused and disconnected after
the fade. Returns a promise for the incoming playback record.

### `pauseMusic(name = current track)`

Pauses one music track. With no name, it pauses the current track. Returns a
promise resolving to `true` when a playback was found.

### `resumeMusic(name = current track)`

Resumes a paused track and resumes the audio context if needed. Returns a
promise resolving to `true` when a playback was found.

### `stopMusic(name = null, fadeOut = 0)`

Stops one named track, or all music when `name` is omitted. `fadeOut` is an
optional non-negative duration in seconds. Returns `true` when at least one
playback was stopped.

### `pause()`, `resume()`, `stop(fadeOut = 0)`

Convenience aliases for the corresponding current/all music controls.

### `playSfx(name, options = {})`

Plays a preloaded effect. Every invocation creates a separate source, allowing
concurrent playback. Supported options:

- `loop` (default `false`): repeat the effect.
- `fadeIn` (default `0`): gain ramp duration in seconds.
- `offset` (default `0`): starting position in seconds.
- `volume` (default `100`): this instance's volume, from 0–100.

Returns a promise for `{ id, stop(fadeOut) }`. `id` can be passed to
`stopSfx()`, while the `stop` helper fades or stops just that playback.

### `stopSfx(id, fadeOut = 0)`

Stops a playback returned by `playSfx()`. `fadeOut` is optional and is measured
in seconds. Returns `true` when the playback exists.

### `stopAllSfx(fadeOut = 0)`

Stops every currently playing effect, with an optional fade.

### `setMasterVolume(value)`

Sets the final output gain to a value from 0–100. Values outside the range are
clamped. Returns the effective value.

### `setMusicVolume(value)`

Sets music gain to 0–100. This is applied after per-track transition gains and
before master volume. Returns the effective value.

### `setSfxVolume(value)`

Sets the effects bus gain to 0–100. The per-playback SFX volume is applied
before this bus. Returns the effective value.

### `volumes`

Read-only snapshot of the current mixer as
`{ master, music, sfx }`, with each value in the 0–100 range.

### `contextState`

Returns the current AudioContext state (`"not-initialized"`, `"running"`,
`"suspended"`, `"closed"`, or another browser-provided state).

### `cleanup()`

Stops all sounds, unloads all assets, revokes local object URLs, closes the
AudioContext, and makes the instance non-reusable. Returns a promise.

### `destroy()`

Alias for `cleanup()`.

## Test playground

`index.html` provides a complete UI for the library, and `test.js` keeps all
test-only behavior out of `audio.js`. The page can initialize AudioJS, select
two music files and three SFX files, load/unload them, control playback and
looping, run overlapping effects, crossfade tracks over 1–10 seconds, adjust
all three volume levels, clean up resources, and inspect a detailed action log.
