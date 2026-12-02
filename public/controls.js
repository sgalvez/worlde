export const PARAMETERS = {
  volume: { label: 'Volumen', min: 0, max: 1, initial: .35 },
  tone: { label: 'Brillo', min: 0, max: 1, initial: .72 },
  attack: { label: 'Ataque', min: .002, max: 1.5, initial: .008 },
  release: { label: 'Cola', min: .03, max: 2.5, initial: .45 },
  decay: { label: 'Decaimiento', min: .03, max: 3, initial: 1.5 },
  sustain: { label: 'Nivel sostenido', min: .01, max: 1, initial: .16 },
  resonance: { label: 'Resonancia', min: .1, max: 8, initial: .7 },
  pan: { label: 'Panorama', min: -1, max: 1, initial: 0 },
  mix: { label: 'Mezcla oscilador 2', min: 0, max: 1, initial: .22 },
  detune: { label: 'Desafinación', min: -30, max: 30, initial: 0 },
  vibratoRate: { label: 'Velocidad vibrato', min: .2, max: 12, initial: 5.5 },
  vibratoDepth: { label: 'Profundidad vibrato', min: 0, max: 1, initial: 0 },
  pitch: { label: 'Afinación (semitonos)', min: -12, max: 12, initial: 0 },
  wave: { label: 'Forma oscilador 1', choices: ['sine','triangle','sawtooth','square'], initial: 'sine' },
  second: { label: 'Forma oscilador 2', choices: ['sine','triangle','sawtooth','square'], initial: 'triangle' },
  ratio: { label: 'Frecuencia oscilador 2', choices: [.5,1,2,3,4], initial: 2 },
};
export function fromMidi(parameter, value) {
  const spec = PARAMETERS[parameter];
  const unit = Math.max(0, Math.min(127, value)) / 127;
  return spec.choices ? spec.choices[Math.min(spec.choices.length - 1, Math.floor(unit * spec.choices.length))] : spec.min + unit * (spec.max - spec.min);
}
export function bindingKey(device, channel, control) { return JSON.stringify([device, channel, control]); }
export class MidiBindings {
  constructor(saved = {}) {
    this.bindings = Object.create(null); this.learning = null;
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) for (const [key, value] of Object.entries(saved).slice(0,256)) {
      try {
        const [device, channel, control] = JSON.parse(key);
        if (typeof device === 'string' && Number.isInteger(channel) && channel >= 0 && channel < 16 && Number.isInteger(control) && control >= 0 && control < 120 && control !== 64 && Object.hasOwn(PARAMETERS, value)) this.bindings[key] = value;
      } catch {}
    }
  }
  learn(parameter) { this.learning = Object.hasOwn(PARAMETERS, parameter) ? parameter : null; }
  handle(event, device) {
    if (event.type !== 'cc' || event.control === 64 || event.control >= 120) return null;
    const key = bindingKey(device, event.channel, event.control);
    let learned = false;
    if (this.learning) {
      // One physical control per function/device; reassignment replaces conflicts.
      for (const [oldKey, target] of Object.entries(this.bindings)) if (target === this.learning && JSON.parse(oldKey)[0] === device) delete this.bindings[oldKey];
      this.bindings[key] = this.learning; this.learning = null; learned = true;
    }
    const parameter = this.bindings[key];
    return parameter ? { parameter, value: fromMidi(parameter, event.value), learned, key } : null;
  }
}
