# AudioJS Documentation

## Quickstart

```html
<script type="module">
import { AudioJS } from './audio.js';

const audio = new AudioJS();
document.getElementById('start').onclick = async () => {
  audio.init();                                   // call from a user gesture
  await audio.load('theme', 'theme.mp3', 'music');
  await audio.load('jump', 'jump.wav', 'sfx');
  audio.playMusic('theme', { loop: true, fadeIn: 2 });
};
document.getElementById('jump').onclick = () => audio.playSfx('jump');
</script>
```

Notes:
- Serve files over http(s); `fetch` of URLs does not work from `file://`. Files from `<input type="file">` always work.
- Browsers block audio until the user interacts. AudioJS installs listeners (pointer/key/touch) that resume the context automatically, and `play*` calls also try to resume it.
- Volumes are numbers 0 (silent) to 100 (full).
- Errors (not initialised, sound not loaded, bad file, ...) are shown with `alert()`. Pass `onError` to the constructor to override.

## Examples

```js
// Preload several sounds
await Promise.all([
  audio.load('music1', 'level1.mp3', 'music'),
  audio.load('music2', 'boss.mp3', 'music'),
  audio.load('shot', 'shot.wav', 'sfx'),
]);

// Load from a file input
input.onchange = () => audio.load('music1', input.files[0], 'music');

// Overlapping effects with options
audio.playSfx('shot', { volume: 60 });
audio.playSfx('shot', { volume: 100, rate: 1.2 });

// Looping effect, stopped with a 1s fade
const id = audio.playSfx('engine', { loop: true, fadeIn: 0.5 });
audio.stop(id, 1);

// Music cross-fade over 4 seconds
audio.playMusic('music1', { loop: true });
audio.transitionMusic('music2', 4);

// Pause / resume everything (e.g. game pause menu)
audio.pauseAll();
audio.resumeAll();

// Volume settings
audio.setMasterVolume(80);
audio.setMusicVolume(50);
audio.setSfxVolume(100);

// Clean-up
await audio.destroy();
```

## API Reference

### `new AudioJS(options?)`
| Option | Default | Description |
|--------|---------|-------------|
| `masterVolume` | 100 | Initial master volume |
| `musicVolume` | 100 | Initial music volume |
| `sfxVolume` | 100 | Initial SFX volume |
| `onError(message)` | `alert` | Custom error handler |

### Setup
- **`init()` -> boolean** Creates the `AudioContext` and the volume buses. Must be called before anything else. Safe to call twice.
- **`resumeContext()` -> Promise<boolean>** Resumes a suspended context. Called automatically; use manually if needed.

### Loading
- **`load(name, source, type = 'sfx')` -> Promise<boolean>** Loads MP3/WAV from a URL string, `File`, `Blob` or `ArrayBuffer`. `type` is `'sfx'` (decoded in memory) or `'music'` (streamed). Reloading an existing name replaces it. Returns `false` (and alerts) on failure.
- **`isLoaded(name)` -> boolean**
- **`getLoaded()` -> string[]** Names of loaded sounds.
- **`unload(name)` -> boolean** Stops all playing instances of the sound and frees memory.
- **`unloadAll()`**

### Playback
Playback methods return an **instance id** (number) or `null` on error. Ids can be passed to the control methods below.

- **`playSfx(name, { volume = 100, loop = false, fadeIn = 0, rate = 1 })`** Plays an effect. Any number can overlap.
- **`playMusic(name, { volume = 100, loop = false, fadeIn = 0 })`** Plays a music track. Multiple tracks may play together.
- **`transitionMusic(name, seconds = 3, { loop = true, volume = 100 })`** Fades all currently playing music out while fading the new track in. The test page allows 1-10 s.

### Control
`target` is an instance id, a sound name (all instances of it), or omitted (everything).

- **`stop(target, fadeOut = 0)`** Stops, optionally fading out (seconds).
- **`stopAll(fadeOut = 0)`**, **`stopMusic(fadeOut = 0)`**, **`stopSfx()`**
- **`pause(target)`** / **`resume(target)`**; **`pauseAll()`** / **`resumeAll()`**
- **`fadeTo(target, volume, seconds = 1)`** Fades instance volume (0-100).
- **`isPlaying(target)` -> boolean**

### Volume
- **`setMasterVolume(v)`**, **`setMusicVolume(v)`**, **`setSfxVolume(v)`** - 0 to 100, applied smoothly.
- **`getMasterVolume()`**, **`getMusicVolume()`**, **`getSfxVolume()`**

### Clean-up
- **`destroy()` -> Promise** Stops everything, unloads all sounds, removes event listeners and closes the context. Create a new `AudioJS` to use it again.

## Test page
Serve the folder (`python3 -m http.server`) and open `index.html`. Click *Initialise*, load files for music1/music2 and sfx1-3, then try playback, looping, simultaneous play, transitions (1-10 s), volumes and clean-up. All actions appear in the log.
