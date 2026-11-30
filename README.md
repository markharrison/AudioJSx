# AudioJS

A small, dependency-free audio library for simple web games, built on the Web Audio API (modern browsers, e.g. Microsoft Edge). MIT licensed.

- SFX: decoded into memory, low latency, fire-and-forget, fully overlapping
- Music: streamed tracks with pause / resume / stop / loop / fade
- MP3 and WAV, preloading and unloading
- Master / music / SFX volume (0-100)
- Fade-in / fade-out and smooth music cross-fade transitions
- Autoplay-policy handling (context auto-resumes on first user interaction)
- Errors are reported with `alert()`

## Files

| File | Purpose |
|------|---------|
| `audio.js` | The library (`export class AudioJS`) |
| `index.html`, `test.js` | Interactive test page (serve over http, e.g. `npx serve` or `python3 -m http.server`) |
| `audiomark.md` | Full documentation: quickstart, examples, API reference |

```js
import { AudioJS } from './audio.js';
const audio = new AudioJS();
audio.init();
await audio.load('boom', 'boom.wav', 'sfx');
audio.playSfx('boom');
```

See [audiomark.md](audiomark.md) for details.
