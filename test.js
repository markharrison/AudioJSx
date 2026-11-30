import { AudioJS } from './audio.js';

const $ = (id) => document.getElementById(id);
const logEl = $('log');
const log = (msg) => {
    logEl.textContent += `[${new Date().toLocaleTimeString()}] ${msg}\n`;
    logEl.scrollTop = logEl.scrollHeight;
};

let audio = null;
const musicNames = ['music1', 'music2'];
const need = () => {
    if (!audio) { alert('Initialise AudioJS first.'); return false; }
    return true;
};
const updateState = () => {
    $('ctxState').textContent = audio && audio.ctx ? `AudioContext: ${audio.ctx.state}` : 'Not initialised';
};

$('init').onclick = () => {
    if (audio) return log('Already initialised');
    audio = new AudioJS({
        masterVolume: +$('vMaster').value, musicVolume: +$('vMusic').value, sfxVolume: +$('vSfx').value,
    });
    if (!audio.init()) { audio = null; return; }
    audio.ctx.onstatechange = () => { updateState(); log(`AudioContext state: ${audio.ctx.state}`); };
    updateState();
    log('AudioJS initialised');
};

$('cleanup').onclick = async () => {
    if (!audio) return;
    await audio.destroy();
    audio = null;
    updateState();
    log('Clean-up complete: all sounds stopped, unloaded, context closed');
};

for (const name of ['music1', 'music2', 'sfx1', 'sfx2', 'sfx3']) {
    $(`f-${name}`).onchange = async (e) => {
        const file = e.target.files[0];
        if (!file || !need()) { e.target.value = ''; return; }
        const type = musicNames.includes(name) ? 'music' : 'sfx';
        log(`Loading ${name} (${type}) from ${file.name}...`);
        const ok = await audio.load(name, file, type);
        log(ok ? `Loaded ${name}` : `Failed to load ${name}`);
        if (!ok) e.target.value = '';
    };
}

document.querySelectorAll('[data-unload]').forEach((b) => b.onclick = () => {
    if (!need()) return;
    const n = b.dataset.unload;
    log(audio.unload(n) ? `Unloaded ${n}` : `${n} was not loaded`);
    $(`f-${n}`).value = '';
});

document.querySelectorAll('[data-music]').forEach((b) => b.onclick = () => {
    if (!need()) return;
    const loop = $('loopMusic').checked, fadeIn = +$('fadeTime').value;
    const id = audio.playMusic(b.dataset.music, { loop, fadeIn });
    if (id) log(`Play ${b.dataset.music} (id ${id}, loop=${loop}, fade-in ${fadeIn}s)`);
});
$('pauseMusic').onclick = () => { if (need()) { audio._resolve().filter((i) => i.type === 'music').forEach((i) => audio.pause(i.id)); log('Pause music'); } };
$('resumeMusic').onclick = () => { if (need()) { audio._resolve().filter((i) => i.type === 'music').forEach((i) => audio.resume(i.id)); log('Resume music'); } };
$('stopMusic').onclick = () => { if (need()) { audio.stopMusic(); log('Stop music'); } };
$('fadeOutMusic').onclick = () => { if (need()) { audio.stopMusic(+$('fadeTime').value); log(`Fade-out music over ${$('fadeTime').value}s`); } };

document.querySelectorAll('[data-trans]').forEach((b) => b.onclick = () => {
    if (!need()) return;
    const t = +$('transTime').value;
    const id = audio.transitionMusic(b.dataset.trans, t, { loop: $('loopMusic').checked });
    if (id) log(`Transition to ${b.dataset.trans} over ${t}s (id ${id})`);
});

document.querySelectorAll('[data-sfx]').forEach((b) => b.onclick = () => {
    if (!need()) return;
    const loop = $('loopSfx').checked;
    const id = audio.playSfx(b.dataset.sfx, { loop });
    if (id) log(`Play ${b.dataset.sfx} (id ${id}, loop=${loop})`);
});
$('allSfx').onclick = () => {
    if (!need()) return;
    ['sfx1', 'sfx2', 'sfx3'].forEach((n) => audio.playSfx(n, { loop: $('loopSfx').checked }));
    if (audio.isLoaded('music1')) audio.playMusic('music1', { loop: $('loopMusic').checked });
    log('Simultaneous play: sfx1, sfx2, sfx3 and music1 (if loaded)');
};
$('pauseAll').onclick = () => { if (need()) { audio.pauseAll(); log('Pause all'); } };
$('resumeAll').onclick = () => { if (need()) { audio.resumeAll(); log('Resume all'); } };
$('stopAll').onclick = () => { if (need()) { audio.stopAll(); log('Stop all'); } };

const vol = (id, setter, label) => {
    $(id).oninput = (e) => {
        $(`${id}V`).textContent = e.target.value;
        if (audio) audio[setter](+e.target.value);
    };
    $(id).onchange = (e) => log(`${label} volume = ${e.target.value}`);
};
vol('vMaster', 'setMasterVolume', 'Master');
vol('vMusic', 'setMusicVolume', 'Music');
vol('vSfx', 'setSfxVolume', 'Effects');
$('fadeTime').oninput = (e) => { $('fadeTimeV').textContent = e.target.value; };
$('transTime').oninput = (e) => { $('transTimeV').textContent = e.target.value; };
$('clearLog').onclick = () => { logEl.textContent = ''; };
log('Ready. Click "Initialise AudioJS" to begin.');
