import { PARAMETERS } from './controls.js';
const EXTRAS = { resonance: .7, pan: 0, detune: 0, vibratoRate: 5.5, vibratoDepth: 0, pitch: 0 };
export const PRESETS = {
  electric: { name: 'Piano eléctrico', wave: 'sine', second: 'triangle', ratio: 2, mix: .22, attack: .008, decay: 1.5, sustain: .16, release: .45, tone: .72 },
  warm: { name: 'Pad cálido', detune: 7, wave: 'sawtooth', second: 'triangle', ratio: 1, mix: .45, attack: .35, decay: .6, sustain: .65, release: 1.4, tone: .35 },
  pluck: { name: 'Pluck cristal', wave: 'triangle', second: 'sine', ratio: 3, mix: .3, attack: .004, decay: .3, sustain: .04, release: .2, tone: .8 },
  bass: { name: 'Bajo analógico', wave: 'sawtooth', second: 'sine', ratio: .5, mix: .5, attack: .008, decay: .25, sustain: .55, release: .18, tone: .22 },
};

export class Synth {
  constructor() {
    this.voices = new Map(); this.tails = new Set(); this.groups = new Map();
    this.volume = .35; this.preset = 'electric'; this.settings = { ...EXTRAS, ...PRESETS.electric }; this.fastMode = false;
    this.onChange = () => {}; this.onState = () => {};
  }
  async enable() {
    if (!this.context) {
      this.context = new AudioContext({ latencyHint: 'interactive' });
      const c = this.context;
      this.master = c.createGain(); this.master.gain.value = this.volume;
      this.analyser = c.createAnalyser(); this.analyser.fftSize = 1024;
      this.analyser.connect(c.destination);
      this.configureOutput();
      c.onstatechange = () => { if (c.state !== 'running') this.panic(); this.onState(c.state); };
    }
    await this.context.resume(); this.onState(this.context.state);
  }
  configureOutput() {
    if (!this.context) return;
    this.master.disconnect(); this.outputStage?.disconnect();
    if (this.fastMode) {
      // Memoryless saturation limits peaks without the compressor's look-ahead.
      this.outputStage = this.context.createWaveShaper();
      this.outputStage.curve = Float32Array.from({ length: 2049 }, (_, i) => .9 * Math.tanh((i / 1024 - 1) / .9));
      this.outputStage.oversample = 'none';
    } else {
      this.outputStage = this.context.createDynamicsCompressor();
      this.outputStage.threshold.value = -14; this.outputStage.knee.value = 12;
      this.outputStage.ratio.value = 8; this.outputStage.attack.value = .003; this.outputStage.release.value = .15;
    }
    this.master.connect(this.outputStage).connect(this.analyser);
  }
  setFastMode(enabled) {
    this.panic(); this.fastMode = enabled; this.configureOutput();
  }
  group(id) {
    if (!this.groups.has(id)) this.groups.set(id, { sustain: false, bend: 0, modulation: 0, volume: 1, expression: 1 });
    return this.groups.get(id);
  }
  setPreset(id) { if (!PRESETS[id]) return; this.panic(); this.preset = id; this.settings = { ...EXTRAS, ...PRESETS[id] }; }
  setParameter(name, value) {
    const spec = PARAMETERS[name]; if (!spec) return;
    if (spec.choices) { if (!spec.choices.includes(value)) return; }
    else { if (!Number.isFinite(value)) return; value = Math.max(spec.min, Math.min(spec.max, value)); }
    if (name === 'volume') { this.setVolume(value); return; }
    if (name === 'tone') { this.setTone(value); return; }
    this.settings[name] = value;
    if (!this.context) return;
    const t = this.context.currentTime;
    for (const v of this.voices.values()) {
      const smooth = (param, next) => param.setTargetAtTime(next, t, .015);
      if (name === 'resonance') smooth(v.filter.Q, value);
      if (name === 'pan') smooth(v.pan.pan, value);
      if (name === 'mix') smooth(v.mix.gain, value);
      if (name === 'detune') { v.detune = value; smooth(v.overtone.detune, this.group(v.group).bend * 200 + value); }
      if (name === 'vibratoRate') smooth(v.lfo.frequency, value);
      if (name === 'vibratoDepth') smooth(v.depth.gain, Math.max(value, this.group(v.group).modulation) * 35);
      if (name === 'wave') v.osc.type = value;
      if (name === 'second') v.overtone.type = value;
      if (name === 'pitch' || name === 'ratio') {
        const frequency = 440 * 2 ** ((v.note - 69 + this.settings.pitch) / 12);
        smooth(v.osc.frequency, frequency); smooth(v.overtone.frequency, frequency * this.settings.ratio);
      }
    }
  }
  setVolume(value) { this.volume = value; this.master?.gain.setTargetAtTime(value, this.context.currentTime, .015); }
  setTone(value) {
    this.settings.tone = value;
    for (const voice of this.voices.values()) voice.filter.frequency.setTargetAtTime(this.cutoff(), this.context.currentTime, .02);
  }
  cutoff() { return 180 * (100 ** this.settings.tone); }
  noteOn(key, note, velocity = 100, group = 'local') {
    const c = this.context;
    if (!c || c.state !== 'running' || note < 0 || note > 127) return false;
    if (this.voices.has(key)) this.releaseVoice(this.voices.get(key), .015);
    // Include release tails in the voice budget, including very fast repeated notes.
    while (this.voices.size + this.tails.size >= 32) {
      const oldest = this.tails.values().next().value || this.voices.values().next().value;
      this.dispose(oldest);
    }
    const s = this.settings, g = this.group(group), t = c.currentTime;
    const frequency = 440 * 2 ** ((note - 69 + s.pitch) / 12);
    const osc = c.createOscillator(), overtone = c.createOscillator();
    osc.type = s.wave; osc.frequency.value = frequency;
    overtone.type = s.second; overtone.frequency.value = frequency * s.ratio;
    osc.detune.value = g.bend * 200; overtone.detune.value = g.bend * 200 + s.detune;
    const mix = c.createGain(); mix.gain.value = s.mix;
    const filter = c.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = this.cutoff(); filter.Q.value = s.resonance;
    const pan = c.createStereoPanner(); pan.pan.value = s.pan;
    const envelope = c.createGain(), level = c.createGain();
    level.gain.value = g.volume * g.expression;
    const peak = .18 * (velocity / 127) ** 1.3;
    envelope.gain.setValueAtTime(0, t);
    const attack = this.fastMode ? Math.min(s.attack, .002) : s.attack;
    envelope.gain.linearRampToValueAtTime(peak, t + attack);
    envelope.gain.exponentialRampToValueAtTime(Math.max(.0001, peak * s.sustain), t + attack + s.decay);
    osc.connect(filter); overtone.connect(mix).connect(filter);
    filter.connect(envelope).connect(level).connect(pan).connect(this.master);
    const lfo = c.createOscillator(), depth = c.createGain();
    lfo.frequency.value = s.vibratoRate; depth.gain.value = Math.max(g.modulation, s.vibratoDepth) * 35;
    lfo.connect(depth); depth.connect(osc.detune); depth.connect(overtone.detune);
    const voice = { key, note, group, osc, overtone, mix, filter, envelope, level, pan, lfo, depth, down: true, release: s.release, detune: s.detune };
    this.voices.set(key, voice);
    osc.onended = () => this.dispose(voice);
    osc.start(t); overtone.start(t); lfo.start(t);
    this.onChange(); return true;
  }
  noteOff(key) {
    const voice = this.voices.get(key); if (!voice) return;
    voice.down = false;
    if (!this.group(voice.group).sustain) this.releaseVoice(voice);
    this.onChange();
  }
  releaseVoice(voice, duration = voice.release) {
    if (voice.disposed || this.tails.has(voice)) return;
    const t = this.context.currentTime, gain = voice.envelope.gain;
    gain.cancelAndHoldAtTime(t); gain.linearRampToValueAtTime(0, t + duration);
    if (this.voices.get(voice.key) === voice) this.voices.delete(voice.key);
    this.tails.add(voice);
    for (const node of [voice.osc, voice.overtone, voice.lfo]) node.stop(t + duration + .02);
  }
  dispose(voice) {
    if (!voice || voice.disposed) return;
    voice.disposed = true; voice.osc.onended = null;
    for (const node of [voice.osc, voice.overtone, voice.lfo]) { try { node.stop(); } catch {} }
    for (const node of [voice.osc, voice.overtone, voice.lfo, voice.depth, voice.mix, voice.filter, voice.envelope, voice.level, voice.pan]) node.disconnect();
    if (this.voices.get(voice.key) === voice) this.voices.delete(voice.key);
    this.tails.delete(voice); this.onChange();
  }
  sustain(group, down) {
    this.group(group).sustain = down;
    if (!down) for (const voice of this.voices.values()) if (voice.group === group && !voice.down) this.releaseVoice(voice);
    this.onChange();
  }
  bend(group, value) {
    this.group(group).bend = value;
    for (const v of this.voices.values()) if (v.group === group) {
      v.osc.detune.setTargetAtTime(value * 200, this.context.currentTime, .01);
      v.overtone.detune.setTargetAtTime(value * 200 + v.detune, this.context.currentTime, .01);
    }
  }
  modulate(group, value) {
    this.group(group).modulation = value;
    for (const v of this.voices.values()) if (v.group === group) v.depth.gain.setTargetAtTime(Math.max(value, this.settings.vibratoDepth) * 35, this.context.currentTime, .02);
  }
  channelGain(group, control, value) {
    const g = this.group(group); g[control === 7 ? 'volume' : 'expression'] = value;
    for (const v of this.voices.values()) if (v.group === group) v.level.gain.setTargetAtTime(g.volume * g.expression, this.context.currentTime, .01);
  }
  resetControllers(group) {
    this.sustain(group, false); this.bend(group, 0); this.modulate(group, 0); this.channelGain(group, 11, 1);
  }
  allNotesOff(group) { for (const v of this.voices.values()) if (v.group === group) this.noteOff(v.key); }
  panic(group) {
    for (const v of [...this.voices.values(), ...this.tails]) if (!group || v.group === group) this.dispose(v);
    if (group) this.groups.delete(group); else this.groups.clear();
    this.onChange();
  }
}
