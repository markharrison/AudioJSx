# AudioJS

AudioJS is a small, dependency-free JavaScript audio library for web games. It
uses the Web Audio API and provides:

- preloaded MP3 and WAV music and sound effects;
- simultaneous, low-latency sound effects;
- music pause, resume, stop, looping, fades, and crossfades;
- independent master, music, and effects volume controls (0–100);
- AudioContext resume handling for browser autoplay restrictions; and
- explicit unloading and cleanup of audio resources.

The library is an ES module:

```js
import { AudioJS } from "./audio.js";

const audio = new AudioJS();
await audio.initialize();
await audio.loadMusic("theme", "./theme.mp3");
await audio.playMusic("theme", { loop: true, fadeIn: 1 });
```

Serve the files over HTTP and load the page in a modern browser. Browsers
usually require `playMusic()`, `playSfx()`, or `resumeContext()` to be called
from a user interaction before audio is allowed. AudioJS has no fallback for
browsers without the Web Audio API.

Open `index.html` to try the included playground, or see
[`audiomark.md`](./audiomark.md) for the quickstart, examples, and complete API
reference.

AudioJS is available under the [MIT License](./LICENSE).
