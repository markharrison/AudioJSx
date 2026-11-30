import { AudioJS } from "./audio.js";

const audio = new AudioJS();
const loaded = new Map();
const logElement = document.querySelector("#log");
const statusElement = document.querySelector("#status");

function log(message, error = false) {
  const row = document.createElement("div");
  row.className = `log-entry${error ? " error" : ""}`;
  const timestamp = new Date().toLocaleTimeString();
  const time = document.createElement("span");
  time.className = "time";
  time.textContent = `[${timestamp}] `;
  row.append(time, document.createTextNode(message));
  logElement.prepend(row);
}

function markStatus() {
  statusElement.textContent = `Audio context: ${audio.contextState}`;
  statusElement.classList.toggle("ready", audio.contextState === "running");
}

async function action(description, callback) {
  try {
    const result = await callback();
    log(description);
    markStatus();
    return result;
  } catch (error) {
    log(`${description} failed: ${error.message}`, true);
    markStatus();
  }
}

function createAssetCard({ name, type, label }) {
  const card = document.createElement("article");
  card.className = "asset";
  card.innerHTML = `
    <h3>${label}</h3>
    <input type="file" accept=".mp3,.wav,audio/mpeg,audio/wav,audio/x-wav" aria-label="Choose ${label}">
    <small>Not loaded</small>
    <div class="button-row">
      <button data-action="load">Load</button>
      <button data-action="play" disabled>Play</button>
      ${type === "music" ? '<label><input type="checkbox" data-loop> Loop</label>' : ""}
      <button data-action="unload" disabled>Unload</button>
    </div>`;

  const input = card.querySelector('input[type="file"]');
  const detail = card.querySelector("small");
  const loadButton = card.querySelector('[data-action="load"]');
  const playButton = card.querySelector('[data-action="play"]');
  const unloadButton = card.querySelector('[data-action="unload"]');

  loadButton.addEventListener("click", () => {
    if (!input.files[0]) {
      window.alert(`Choose a file for ${label}.`);
      return;
    }
    action(`Loaded ${input.files[0].name} as ${label}`, async () => {
      const result = await audio.load(name, input.files[0], type);
      loaded.set(name, result);
      detail.textContent = `${input.files[0].name} · ${result.duration.toFixed(1)} seconds`;
      playButton.disabled = false;
      unloadButton.disabled = false;
    });
  });

  playButton.addEventListener("click", () => {
    const options = { loop: Boolean(card.querySelector("[data-loop]")?.checked) };
    action(`Played ${label}${options.loop ? " on loop" : ""}`, () =>
      type === "music" ? audio.playMusic(name, { ...options, fadeIn: 0.25 }) : audio.playSfx(name, options)
    );
  });

  unloadButton.addEventListener("click", () => action(`Unloaded ${label}`, () => {
    audio.unload(name);
    loaded.delete(name);
    detail.textContent = "Not loaded";
    playButton.disabled = true;
    unloadButton.disabled = true;
  }));
  return card;
}

for (let number = 1; number <= 2; number += 1) {
  document.querySelector("#music-assets").append(createAssetCard({
    name: `music${number}`,
    type: "music",
    label: `Music ${number}`
  }));
}
for (let number = 1; number <= 3; number += 1) {
  document.querySelector("#sfx-assets").append(createAssetCard({
    name: `sfx${number}`,
    type: "sfx",
    label: `SFX ${number}`
  }));
}

document.querySelector("#initialize").addEventListener("click", () =>
  action("Initialized AudioJS and resumed the audio context", () => audio.resumeContext())
);
document.querySelector("#pause").addEventListener("click", () =>
  action("Paused music", () => audio.pauseMusic())
);
document.querySelector("#resume").addEventListener("click", () =>
  action("Resumed music", () => audio.resumeMusic())
);
document.querySelector("#stop").addEventListener("click", () =>
  action("Stopped music with a 0.5 second fade", () => audio.stopMusic(null, 0.5))
);
document.querySelector("#cleanup").addEventListener("click", () => action("Cleaned up all AudioJS resources", async () => {
  await audio.cleanup();
  loaded.clear();
  for (const card of document.querySelectorAll(".asset")) {
    card.querySelector("small").textContent = "Not loaded";
    card.querySelector('[data-action="play"]').disabled = true;
    card.querySelector('[data-action="unload"]').disabled = true;
  }
}));
document.querySelector("#simultaneous").addEventListener("click", () => action("Played all loaded SFX simultaneously", async () => {
  const names = ["sfx1", "sfx2", "sfx3"].filter((name) => loaded.has(name));
  if (!names.length) throw new Error("Load at least one sound effect first.");
  await Promise.all(names.map((name) => audio.playSfx(name)));
}));
document.querySelector("#stop-sfx").addEventListener("click", () =>
  action("Stopped all SFX with a 1 second fade", () => audio.stopAllSfx(1))
);

for (const number of [1, 2]) {
  document.querySelector(`#transition-${number}`).addEventListener("click", () => action(`Transitioned to Music ${number}`, () =>
    audio.transitionMusic(`music${number}`, Number(document.querySelector("#transition-time").value), {
      loop: Boolean(document.querySelectorAll("[data-loop]")[number - 1]?.checked)
    })
  ));
}

const bindVolume = (id, setter) => {
  const input = document.querySelector(`#${id}-volume`);
  input.addEventListener("input", () => {
    const value = Number(input.value);
    document.querySelector(`#${id}-volume-value`).value = String(value);
    setter(value);
  });
};
bindVolume("master", (value) => audio.setMasterVolume(value));
bindVolume("music", (value) => audio.setMusicVolume(value));
bindVolume("sfx", (value) => audio.setSfxVolume(value));

document.querySelector("#transition-time").addEventListener("input", (event) => {
  document.querySelector("#transition-time-value").value = `${event.target.value} s`;
});

document.addEventListener("click", markStatus, { once: true });
log("AudioJS playground ready. Initialize audio, then select local MP3 or WAV files.");
