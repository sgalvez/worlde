import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeMidi, MidiRouter, noteName } from '../public/midi.js';

test('note-on con velocidad cero es note-off, también en canal 16', () => {
  assert.deepEqual(decodeMidi([0x9f, 60, 0]), {type:'off', channel:15, note:60});
  assert.deepEqual(decodeMidi([0x90, 60, 100]), {type:'on', channel:0, note:60, velocity:100});
  assert.deepEqual(decodeMidi([0x89, 36, 64]), {type:'off', channel:9, note:36});
});
test('pitch bend de 14 bits conserva centro y extremos', () => {
  assert.equal(decodeMidi([0xe0, 0, 64]).value, 0);
  assert.equal(decodeMidi([0xe0, 0, 0]).value, -1);
  assert.equal(decodeMidi([0xe0, 127, 127]).value, 8191 / 8192);
});
test('ignora mensajes incompletos, de sistema y datos fuera de rango', () => {
  for (const bytes of [[], [0x90], [0x90, 60], [0x90, 130, 10], [0x90, 60, 255], [0xf8], [0xfe], [60, 100]]) assert.equal(decodeMidi(bytes), null);
  assert.deepEqual(decodeMidi([0xc0, 1]), {type:'other', channel:0});
});
test('notas y pedal mantienen grupos distintos por puerto y canal', () => {
  const calls = [];
  const synth = new Proxy({}, {get: (_, method) => (...args) => calls.push([method,...args])});
  const router = new MidiRouter(synth);
  router.handle([0x90, 60, 100], 'a'); router.handle([0x91, 60, 80], 'a'); router.handle([0x90, 60, 90], 'b');
  router.handle([0xb1, 64, 127], 'a'); router.handle([0x91, 60, 0], 'a'); router.handle([0xb1, 64, 0], 'a');
  assert.deepEqual(calls, [
    ['noteOn','a:0:60',60,100,'a:0'], ['noteOn','a:1:60',60,80,'a:1'], ['noteOn','b:0:60',60,90,'b:0'],
    ['sustain','a:1',true], ['noteOff','a:1:60'], ['sustain','a:1',false],
  ]);
});
test('all-sound-off, all-notes-off y reset respetan el canal', () => {
  const calls = [];
  const synth = new Proxy({}, {get: (_, method) => (...args) => calls.push([method,...args])});
  const router = new MidiRouter(synth);
  router.handle([0xb2,120,0]); router.handle([0xb3,123,0]); router.handle([0xb4,121,0]);
  assert.deepEqual(calls, [['panic','midi:2'],['allNotesOff','midi:3'],['resetControllers','midi:4']]);
});
test('nombres de notas y convención Do central = MIDI 60', () => {
  assert.equal(noteName(60),'Do4'); assert.equal(noteName(69),'La4'); assert.equal(noteName(0),'Do-1'); assert.equal(noteName(127),'Sol9');
});
