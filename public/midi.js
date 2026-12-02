export const noteName = note => ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'][note % 12] + (Math.floor(note / 12) - 1);

// Every source/channel gets independent sustain and bend state.
export function decodeMidi(data) {
  if (!data || data.length < 1 || data[0] < 0x80 || data[0] >= 0xf0) return null;
  const type = data[0] & 0xf0;
  const channel = data[0] & 0x0f;
  if (data.length < ([0xc0, 0xd0].includes(type) ? 2 : 3)) return null;
  const a = data[1], b = data[2];
  if (a > 127 || (b !== undefined && b > 127)) return null;
  if (type === 0x90 && b > 0) return { type: 'on', channel, note: a, velocity: b };
  if (type === 0x80 || type === 0x90) return { type: 'off', channel, note: a };
  if (type === 0xb0) return { type: 'cc', channel, control: a, value: b };
  if (type === 0xe0) return { type: 'bend', channel, value: ((b << 7) + a - 8192) / 8192 };
  return { type: 'other', channel };
}

export class MidiRouter {
  constructor(synth, onActivity = () => {}, onControl = () => false) { this.synth = synth; this.onActivity = onActivity; this.onControl = onControl; }
  handle(data, source = 'midi') {
    const event = decodeMidi(data);
    if (!event) return;
    const group = `${source}:${event.channel}`;
    const key = `${group}:${event.note}`;
    if (event.type === 'on') this.synth.noteOn(key, event.note, event.velocity, group);
    if (event.type === 'off') this.synth.noteOff(key);
    if (event.type === 'bend') this.synth.bend(group, event.value);
    if (event.type === 'cc' && !this.onControl(event, source)) {
      if (event.control === 64) this.synth.sustain(group, event.value >= 64);
      if (event.control === 1) this.synth.modulate(group, event.value / 127);
      if (event.control === 7 || event.control === 11) this.synth.channelGain(group, event.control, event.value / 127);
      if (event.control === 74) this.synth.setTone(event.value / 127);
      if (event.control === 120) this.synth.panic(group);
      if (event.control === 123) this.synth.allNotesOff(group);
      if (event.control === 121) this.synth.resetControllers(group);
    }
    this.onActivity(event, data);
  }
}
