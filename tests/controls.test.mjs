import test from 'node:test';
import assert from 'node:assert/strict';
import { PARAMETERS, MidiBindings, fromMidi, bindingKey } from '../public/controls.js';
import { MidiRouter } from '../public/midi.js';

test('las 16 funciones tienen rangos y valores CC válidos', () => {
  assert.equal(Object.keys(PARAMETERS).length, 16);
  for (const [name, spec] of Object.entries(PARAMETERS)) {
    assert.equal(fromMidi(name, 0), spec.choices?.[0] ?? spec.min);
    assert.ok(spec.choices ? spec.choices.includes(fromMidi(name,127)) : Math.abs(fromMidi(name,127)-spec.max)<1e-9);
  }
});
test('aprender, persistir y reasignar sin colisiones entre canales/dispositivos', () => {
  const map = new MidiBindings();
  const cc = (channel, control, value=127) => ({type:'cc',channel,control,value});
  map.learn('tone'); assert.equal(map.handle(cc(0,16),'Worlde').parameter, 'tone');
  assert.equal(map.learning, null);
  assert.equal(map.handle(cc(1,16),'Worlde'), null);
  assert.equal(map.handle(cc(0,16),'Other'), null);
  map.learn('volume'); map.handle(cc(0,16),'Worlde');
  assert.equal(map.handle(cc(0,16),'Worlde').parameter, 'volume');
  map.learn('volume'); map.handle(cc(0,17),'Worlde');
  assert.equal(map.handle(cc(0,16),'Worlde'), null);
  const restored = new MidiBindings(JSON.parse(JSON.stringify(map.bindings)));
  assert.equal(restored.handle(cc(0,17,0),'Worlde').value, 0);
});
test('sustain y mensajes de modo nunca se aprenden', () => {
  const map = new MidiBindings(); map.learn('tone');
  for (const control of [64,120,121,123,127]) assert.equal(map.handle({type:'cc',channel:0,control,value:127},'worlde'), null);
  assert.equal(map.learning,'tone');
  assert.equal(map.handle({type:'on',note:60,channel:0,velocity:127},'worlde'), null);
});
test('datos persistidos inválidos no crean asignaciones', () => {
  const map = new MidiBindings({invalid:'tone', [bindingKey('w',0,120)]:'volume', [bindingKey('w',0,17)]:'toString', [bindingKey('w',0,18)]:'tone'});
  assert.equal(Object.keys(map.bindings).length, 1);
});
test('una asignación personalizada reemplaza CC estándar sin ejecutarlo dos veces', () => {
  const calls=[]; const synth=new Proxy({}, {get:(_,method)=>(...args)=>calls.push([method,...args])});
  const router=new MidiRouter(synth,()=>{},event=>event.control===74);
  router.handle([0xb0,74,127]); router.handle([0xb0,64,127]);
  assert.deepEqual(calls,[['sustain','midi:0',true]]);
});
