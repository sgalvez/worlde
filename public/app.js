import { Synth } from './synth.js';
import { MidiRouter, noteName } from './midi.js';
import { PARAMETERS, MidiBindings } from './controls.js';

const $ = id => document.getElementById(id);
const synth = new Synth();
let savedBindings;
try { savedBindings = JSON.parse(localStorage.getItem('worlde-midi-bindings') || '{}'); } catch {}
const midiBindings = new MidiBindings(savedBindings);
const deviceIdentity = () => selectedInput ? JSON.stringify([selectedInput.manufacturer || '', selectedInput.name || selectedInput.id]) : '';
let controlsDirty = true;
let access, selectedInput, connecting = false, messageCount = 0, octave = 4;
let audioGeneration = 0, demoTimers = [], demoPlaying = false;
const held = new Map(), pointers = new Map(), log = [];
const midiDelivery = [], midiProcessing = [];
let paintPending = false, logDirty = false;
const shortcuts = ['KeyA','KeyW','KeyS','KeyE','KeyD','KeyF','KeyT','KeyG','KeyY','KeyH','KeyU','KeyJ','KeyK'];
const notice = (message, error = false) => { $('notice').textContent = message; $('notice').classList.toggle('error', error); };

function repaint() {
  if (paintPending) return;
  paintPending = true;
  requestAnimationFrame(() => { paintPending = false; paintKeys(); });
}
function paintKeys() {
  const notes = new Set([...synth.voices.values()].map(v => v.note));
  document.querySelectorAll('.key').forEach(key => {
    const active = notes.has(Number(key.dataset.note));
    key.classList.toggle('active', active); key.setAttribute('aria-pressed', String(active));
  });
  $('voices').textContent = synth.voices.size;
  $('sustain').textContent = [...synth.groups.values()].some(g => g.sustain) ? 'Sustain activo' : 'Sustain libre';
}
synth.onChange = repaint;
synth.onState = state => {
  const running = state === 'running';
  $('audio-dot').classList.toggle('on', running);
  $('audio-status').textContent = running ? 'Audio activo' : 'Audio en pausa';
  $('enable').textContent = running ? 'Audio activado' : 'Activar audio';
  refreshLatency();
};
function percentile95(samples) {
  if (!samples.length) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * .95) - 1];
}
function refreshLatency() {
  const ms = value => Number.isFinite(value) ? `${value.toFixed(1)} ms` : 'No informado';
  $('base-latency').value = ms(synth.context ? synth.context.baseLatency * 1000 : NaN);
  $('output-latency').value = ms(synth.context ? synth.context.outputLatency * 1000 : NaN);
  $('midi-latency').value = midiDelivery.length ? ms(percentile95(midiDelivery)) : 'Sin notas';
}
$('fast-mode').addEventListener('change', () => {
  stopAll(); synth.setFastMode($('fast-mode').checked); syncControls();
  notice(synth.fastMode ? 'Respuesta rápida activa. Compara usando parlantes integrados o cable; Bluetooth conserva su propia demora.' : 'Respuesta original restaurada.');
});
async function enableAudio() {
  try {
    await synth.enable();
    if (synth.context.state !== 'running') throw new Error('El navegador mantuvo el audio en pausa. Pulsa Activar audio otra vez.');
    notice('Audio listo. Toca tu Worlde, las teclas en pantalla o A–K en tu computador.');
    return true;
  } catch (error) { notice(`No se pudo activar el audio: ${error.message}`, true); return false; }
}
$('enable').addEventListener('click', enableAudio);

function activity(note, velocity, origin) {
  $('last-note').textContent = noteName(note);
  $('velocity').textContent = `Intensidad ${velocity} / 127 · ${origin}`;
}
const router = new MidiRouter(synth, (event, data) => {
  messageCount++;
  if (event.type === 'on') {
    activity(event.note, event.velocity, 'USB');
    if (synth.context?.state !== 'running') notice('¡Llegan notas del teclado! Pulsa Activar audio para escucharlas.', true);
  }
  if (event.type === 'cc' && event.control === 74) controlsDirty = true;
  const label = event.type === 'on' ? `Toca ${noteName(event.note)}` : event.type === 'off' ? `Suelta ${noteName(event.note)}` : event.type === 'cc' ? `Control CC${event.control}` : event.type === 'bend' ? 'Pitch bend' : 'Otro mensaje';
  log.unshift({ event: label, channel: event.channel + 1, bytes: [...data].map(n => n.toString(16).padStart(2, '0').toUpperCase()).join(' ') });
  log.splice(24);
  logDirty = true;
}, event => {
  const device = deviceIdentity();
  const result = midiBindings.handle(event, device);
  if (!result) return false;
  synth.setParameter(result.parameter, result.value); controlsDirty = true;
  if (result.learned) {
    let saved = true;
    try { localStorage.setItem('worlde-midi-bindings', JSON.stringify(midiBindings.bindings)); } catch { saved = false; }
    $('learn-status').textContent = `${PARAMETERS[result.parameter].label}: CC${event.control}, canal ${event.channel + 1}. ${saved ? 'Asignación guardada.' : 'Activa solo en esta sesión; el navegador no permite guardarla.'}`;
  }
  return true;
});
function renderLog() {
  if (!logDirty) return;
  logDirty = false;
  $('message-count').textContent = `${messageCount} mensajes MIDI`;
  $('midi-log').replaceChildren(...log.map(row => {
    const li = document.createElement('li'); li.className = 'log-row';
    for (const value of [row.event, row.channel, row.bytes]) { const span = document.createElement('span'); span.textContent = value; li.append(span); }
    return li;
  }));
}
// Keep repeated DOM construction out of the MIDI event handler.
setInterval(() => { if (!document.hidden) { renderLog(); refreshLatency(); if (controlsDirty) { syncControls(); controlsDirty = false; } } }, 200);

function detachInput() {
  midiBindings.learn(null); controlsDirty = true;
  if (selectedInput) { selectedInput.onmidimessage = null; selectedInput.close().catch(() => {}); selectedInput = undefined; }
  stopAll();
}
let selectionGeneration = 0;
async function selectInput(id) {
  const generation = ++selectionGeneration;
  detachInput();
  const input = access?.inputs.get(id);
  if (!input || input.state !== 'connected') return;
  selectedInput = input; controlsDirty = true;
  try {
    await input.open();
    if (generation !== selectionGeneration) return;
    input.onmidimessage = event => {
      const start = performance.now();
      const isNote = (event.data[0] & 0xf0) === 0x90 && event.data[2] > 0;
      const delay = start - event.timeStamp;
      if (isNote && Number.isFinite(delay) && delay >= 0 && delay < 60000) {
        midiDelivery.push(delay); if (midiDelivery.length > 256) midiDelivery.shift();
      }
      router.handle(event.data, input.id);
      if (isNote) { midiProcessing.push(performance.now() - start); if (midiProcessing.length > 256) midiProcessing.shift(); }
    };
    $('midi-status').textContent = input.name || 'Controlador MIDI';
    $('midi-dot').classList.add('on');
    notice('Controlador conectado. Activa el audio y toca una tecla para comprobar la señal.');
  } catch (error) {
    if (generation !== selectionGeneration) return;
    selectedInput = undefined;
    $('midi-dot').classList.remove('on'); $('midi-status').textContent = 'Puerto ocupado o inaccesible';
    notice(`No se pudo abrir MIDI. Cierra otros programas musicales y vuelve a conectar. ${error.message}`, true);
  }
}
function refreshInputs() {
  const inputs = [...access.inputs.values()].filter(i => i.state === 'connected');
  const current = selectedInput?.id;
  $('midi-input').replaceChildren();
  for (const input of inputs) $('midi-input').add(new Option(input.name || 'Dispositivo MIDI', input.id));
  $('midi-input').disabled = !inputs.length;
  if (!inputs.length) {
    ++selectionGeneration; detachInput();
    $('midi-input').add(new Option('No hay entradas MIDI', ''));
    $('midi-status').textContent = 'Sin dispositivo'; $('midi-dot').classList.remove('on');
    notice('No aparece un controlador MIDI. Revisa el USB y abre esta página en Edge o Chrome de Windows.', true);
    return;
  }
  const preferred = inputs.find(i => i.id === current) || inputs.find(i => /worlde|mini/i.test(i.name)) || inputs[0];
  $('midi-input').value = preferred.id;
  if (preferred.id !== current) selectInput(preferred.id);
}
$('connect').addEventListener('click', async () => {
  if (connecting) return;
  if (!window.isSecureContext || !navigator.requestMIDIAccess) {
    notice('Web MIDI no está disponible aquí. Usa Edge o Chrome de Windows y abre el sitio por HTTPS (o localhost).', true); return;
  }
  connecting = true; $('connect').disabled = true;
  try {
    if (!access) {
      access = await navigator.requestMIDIAccess({ sysex: false });
      // Opening a port also fires statechange. Only refresh for device changes.
      access.onstatechange = event => {
        if (event.port.type !== 'input') return;
        const ids = [...access.inputs.values()].filter(i => i.state === 'connected').map(i => i.id);
        const displayed = [...$('midi-input').options].map(o => o.value).filter(Boolean);
        if (ids.join('|') !== displayed.join('|')) refreshInputs();
      };
    }
    if (selectedInput) { ++selectionGeneration; detachInput(); }
    refreshInputs();
  } catch (error) {
    const denied = ['NotAllowedError', 'SecurityError'].includes(error.name);
    notice(denied ? 'Permiso MIDI denegado. Permite MIDI en los permisos de este sitio (junto a la dirección) y vuelve a intentar. El teclado en pantalla sigue disponible.' : `No se pudo iniciar MIDI: ${error.message}`, true);
    $('midi-status').textContent = denied ? 'Permiso pendiente' : 'MIDI no disponible';
  } finally { connecting = false; $('connect').disabled = false; }
});
$('midi-input').addEventListener('change', () => selectInput($('midi-input').value));

function syncControls() {
  $('volume').value = Math.round(synth.volume * 100); $('volume-value').value = `${$('volume').value}%`;
  syncKnobs();
  $('tone').value = Math.round(synth.settings.tone * 100); $('tone-value').value = `${$('tone').value}%`;
  for (const id of ['attack', 'release']) {
    $(id).value = Math.round((id === 'attack' && synth.fastMode ? Math.min(synth.settings.attack, .002) : synth.settings[id]) * 1000);
    $(`${id}-value`).value = `${$(id).value} ms`;
  }
  $('attack').disabled = synth.fastMode;
}
for (const id of ['volume', 'tone', 'attack', 'release']) $(id).addEventListener('input', () => {
  const value = Number($(id).value);
  if (id === 'volume') { synth.setVolume(value / 100); $('volume-value').value = `${value}%`; }
  else if (id === 'tone') synth.setTone(value / 100);
  else synth.settings[id] = value / 1000;
  syncControls();
});
document.querySelectorAll('[data-preset]').forEach(button => button.addEventListener('click', () => {
  stopAll(); synth.setPreset(button.dataset.preset); syncControls();
  document.querySelectorAll('[data-preset]').forEach(b => { b.classList.toggle('selected', b === button); b.setAttribute('aria-pressed', String(b === button)); });
}));

function stopAll() {
  audioGeneration++; held.clear(); pointers.clear();
  demoTimers.forEach(clearTimeout); demoTimers = []; demoPlaying = false; $('demo').textContent = '▷ Probar sonido';
  synth.panic();
}
$('panic').addEventListener('click', () => { stopAll(); notice('Todo en silencio. Puedes volver a tocar.'); });
function setOctave(value) {
  stopAll(); octave = Math.min(7, Math.max(0, value)); $('octave-value').value = octave;
  $('octave-down').disabled = octave === 0; $('octave-up').disabled = octave === 7;
  drawKeyboard();
}
$('octave-down').addEventListener('click', () => setOctave(octave - 1));
$('octave-up').addEventListener('click', () => setOctave(octave + 1));

function drawKeyboard() {
  const base = (octave + 1) * 12; let whites = 0;
  $('keyboard').replaceChildren();
  for (let i = 0; i < 25; i++) {
    const note = base + i, black = [1,3,6,8,10].includes(note % 12);
    const button = document.createElement('button'); button.type = 'button';
    button.className = `key ${black ? 'black' : 'white'}`; button.dataset.note = note;
    button.style.width = `${(black ? .62 : 1) * 100 / 15}%`;
    button.style.left = `${(black ? whites - .31 : whites) * 100 / 15}%`;
    button.setAttribute('aria-label', noteName(note)); button.setAttribute('aria-pressed', 'false');
    const label = document.createElement('span'); label.textContent = shortcuts[i]?.replace('Key', '') || '';
    const name = document.createElement('small'); name.textContent = black ? '' : noteName(note); button.append(label, name);
    button.addEventListener('pointerdown', async event => {
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      event.preventDefault(); button.setPointerCapture(event.pointerId);
      const key = `pointer:${event.pointerId}`, generation = audioGeneration;
      pointers.set(event.pointerId, key);
      const ready = synth.context?.state === 'running' || await enableAudio();
      if (ready && generation === audioGeneration && pointers.get(event.pointerId) === key) { synth.noteOn(key, note); activity(note, 100, 'Pantalla'); }
    });
    const release = event => { const key = pointers.get(event.pointerId); if (key) { synth.noteOff(key); pointers.delete(event.pointerId); } };
    button.addEventListener('pointerup', release); button.addEventListener('pointercancel', release); button.addEventListener('lostpointercapture', release);
    button.addEventListener('keydown', async event => {
      if (event.code !== 'Enter' || event.repeat) return;
      event.preventDefault(); const key = `accessible:${note}`, generation = audioGeneration; held.set('Enter', key);
      if ((synth.context?.state === 'running' || await enableAudio()) && generation === audioGeneration && held.get('Enter') === key) { synth.noteOn(key, note); activity(note, 100, 'Pantalla'); }
    });
    $('keyboard').append(button); if (!black) whites++;
  }
  repaint();
}
document.addEventListener('keydown', async event => {
  if (event.code === 'Escape') { stopAll(); return; }
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || /INPUT|SELECT|TEXTAREA/.test(event.target.tagName) || event.target.isContentEditable) return;
  if (event.code === 'KeyZ' || event.code === 'KeyX') { event.preventDefault(); setOctave(octave + (event.code === 'KeyZ' ? -1 : 1)); return; }
  if (event.code === 'Space') { if (/BUTTON|SUMMARY/.test(event.target.tagName)) return; event.preventDefault(); synth.sustain('local', true); return; }
  const offset = shortcuts.indexOf(event.code); if (offset < 0) return;
  event.preventDefault(); const note = (octave + 1) * 12 + offset, key = `computer:${event.code}`, generation = audioGeneration;
  held.set(event.code, key);
  if ((synth.context?.state === 'running' || await enableAudio()) && generation === audioGeneration && held.get(event.code) === key) { synth.noteOn(key, note); activity(note, 100, 'Computador'); }
});
document.addEventListener('keyup', event => {
  if (event.code === 'Space') synth.sustain('local', false);
  const key = held.get(event.code); if (key) { synth.noteOff(key); held.delete(event.code); }
});
window.addEventListener('blur', stopAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) stopAll(); });
window.addEventListener('pagehide', () => { stopAll(); if (selectedInput) selectedInput.close().catch(() => {}); });

$('demo').addEventListener('click', async () => {
  if (demoPlaying) { stopAll(); return; }
  stopAll(); const generation = audioGeneration;
  if (!await enableAudio() || generation !== audioGeneration) return;
  demoPlaying = true; $('demo').textContent = '■ Detener prueba';
  [60,64,67,72,67,64,60].forEach((note, i) => {
    demoTimers.push(setTimeout(() => { synth.noteOn(`demo:${i}`, note, 90); activity(note, 90, 'Prueba'); }, i * 260));
    demoTimers.push(setTimeout(() => synth.noteOff(`demo:${i}`), i * 260 + 210));
  });
  demoTimers.push(setTimeout(() => { demoPlaying = false; $('demo').textContent = '▷ Probar sonido'; }, 2100));
});

const isWindows = /Windows/.test(navigator.userAgent);
$('environment').textContent = `${isWindows ? 'Navegador en Windows' : 'Navegador fuera de Windows: el USB del host puede no estar disponible'} · ${navigator.requestMIDIAccess ? 'Web MIDI disponible' : 'Web MIDI no disponible'}`;
$('diagnostics').addEventListener('click', () => {
  const data = { date: new Date().toISOString(), browser: navigator.userAgent, secure: isSecureContext,
    midiSupported: !!navigator.requestMIDIAccess, midiGranted: !!access,
    inputs: access ? [...access.inputs.values()].map(({name, manufacturer, state, connection}) => ({name, manufacturer, state, connection})) : [],
    selectedInput: selectedInput?.name || null, midiMessages: messageCount,
    audioState: synth.context?.state || 'not-created', sampleRate: synth.context?.sampleRate,
    baseLatencySeconds: synth.context?.baseLatency, outputLatencySeconds: synth.context?.outputLatency,
    fastMode: synth.fastMode, requestedLatency: 'interactive',
    effectiveAttackMs: 1000 * (synth.fastMode ? Math.min(synth.settings.attack, .002) : synth.settings.attack),
    midiDeliveryP95Ms: percentile95(midiDelivery), midiHandlerP95Ms: percentile95(midiProcessing), midiTimingSamples: midiDelivery.length,
    latencyCaveat: 'Browser-reported values and event delivery timing, not physical key-to-speaker latency. Bluetooth may add unreported buffering.',
    midiBindings: midiBindings.bindings, preset: synth.preset, volume: synth.volume, recentMidi: log };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = 'worlde-diagnostico.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
});

const canvas = $('scope'), ctx = canvas.getContext('2d'), waveform = new Float32Array(1024);
let lastFrame = 0;
function drawScope(time) {
  requestAnimationFrame(drawScope);
  if (document.hidden || time - lastFrame < 50) return;
  lastFrame = time; const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h); ctx.strokeStyle = '#2b3c32'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
  if (!synth.analyser || synth.context.state !== 'running') return;
  synth.analyser.getFloatTimeDomainData(waveform); ctx.strokeStyle = '#9bddbd'; ctx.lineWidth = 1.5; ctx.beginPath();
  waveform.forEach((value, i) => { const x = i / (waveform.length - 1) * w, y = h / 2 - value * h * 2; if (i === 0) ctx.moveTo(x,y); else ctx.lineTo(x,y); }); ctx.stroke();
}
buildKnobs(); drawKeyboard(); syncControls(); requestAnimationFrame(drawScope);

function buildKnobs() {
  for (const [id, spec] of Object.entries(PARAMETERS)) {
    const card = document.createElement('div'); card.className = 'knob-card';
    const label = document.createElement('label'); label.htmlFor = `knob-${id}`; label.textContent = spec.label;
    const output = document.createElement('output'); output.id = `knob-value-${id}`;
    const input = document.createElement(spec.choices ? 'select' : 'input'); input.id = `knob-${id}`;
    if (spec.choices) for (const choice of spec.choices) input.add(new Option(String(choice), String(choice)));
    else { input.type = 'range'; input.min = spec.min; input.max = spec.max; input.step = (spec.max - spec.min) / 127; }
    input.addEventListener('input', () => {
      synth.setParameter(id, ['wave','second'].includes(id) ? input.value : Number(input.value)); syncControls();
    });
    const learn = document.createElement('button'); learn.className = 'learn-button'; learn.dataset.parameter = id;
    learn.addEventListener('click', () => {
      if (!selectedInput) { $('learn-status').textContent = 'Primero conecta tu Worlde con Conectar MIDI.'; return; }
      const cancel = midiBindings.learning === id; midiBindings.learn(cancel ? null : id);
      $('learn-status').textContent = cancel ? 'Asignación cancelada.' : `Gira ahora la perilla que controlará ${spec.label}. No pulses pads ni pedal. Pulsa Cancelar para salir.`;
      controlsDirty = true;
    });
    const binding = document.createElement('small'); binding.id = `binding-${id}`;
    card.append(label, output, input, learn, binding); $('knob-controls').append(card);
  }
}
function syncKnobs() {
  const device = deviceIdentity();
  for (const [id, spec] of Object.entries(PARAMETERS)) {
    const input = $(`knob-${id}`); if (!input) continue;
    const value = id === 'volume' ? synth.volume : id === 'attack' && synth.fastMode ? .002 : synth.settings[id];
    input.value = value; input.disabled = id === 'attack' && synth.fastMode;
    $(`knob-value-${id}`).value = typeof value === 'number' ? value.toFixed(2) : value;
    document.querySelector(`[data-parameter="${id}"]`).textContent = midiBindings.learning === id ? 'Cancelar' : 'Aprender';
    const binding = Object.entries(midiBindings.bindings).find(([key,target]) => target === id && JSON.parse(key)[0] === device);
    const parts = binding ? JSON.parse(binding[0]) : null;
    $(`binding-${id}`).textContent = parts ? `CC${parts[2]} · canal ${parts[1]+1}` : 'Sin asignar';
  }
}
$('clear-mappings').addEventListener('click', () => {
  midiBindings.bindings = Object.create(null); midiBindings.learn(null);
  let saved = true; try { localStorage.removeItem('worlde-midi-bindings'); } catch { saved = false; }
  controlsDirty = true;
  $('learn-status').textContent = saved ? 'Asignaciones borradas. Los controles MIDI estándar siguen funcionando.' : 'Borradas en esta sesión; no se pudo actualizar el almacenamiento del navegador.';
});
