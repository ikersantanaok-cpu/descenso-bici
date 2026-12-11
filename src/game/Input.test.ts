import { describe, expect, it } from 'vitest';
import { Input } from './Input';

/** Ventana y documento falsos: EventTarget de Node con lo justo para Input. */
function setup() {
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const input = new Input(win, doc);
  const key = (type: 'keydown' | 'keyup', code: string) => {
    const e = new Event(type, { cancelable: true });
    Object.defineProperty(e, 'code', { value: code });
    Object.defineProperty(e, 'repeat', { value: false });
    win.dispatchEvent(e);
  };
  let lost = 0;
  input.onFocusLost(() => lost++);
  return { win, doc, input, key, lostCount: () => lost };
}

describe('Input', () => {
  it('D mantenida gira a la derecha hasta soltarla', () => {
    const { input, key } = setup();
    key('keydown', 'KeyD');
    expect(input.steer).toBe(1);
    key('keyup', 'KeyD');
    expect(input.steer).toBe(0);
  });

  it('al perder el foco (blur) se sueltan las teclas aunque no llegue el keyup', () => {
    const { win, input, key, lostCount } = setup();
    key('keydown', 'KeyD');
    win.dispatchEvent(new Event('blur'));
    expect(input.steer).toBe(0);
    expect(lostCount()).toBe(1);
  });

  it('al ocultarse la pestaña (visibilitychange) se sueltan las teclas', () => {
    const { doc, input, key, lostCount } = setup();
    key('keydown', 'KeyA');
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(input.steer).toBe(0);
    expect(lostCount()).toBe(1);
  });

  it('volver a la pestaña no cuenta como perder el foco', () => {
    const { doc, lostCount } = setup();
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(lostCount()).toBe(0);
  });

  it('releaseAll (al pulsar R) olvida teclas mantenidas y pulsaciones pendientes', () => {
    const { input, key } = setup();
    key('keydown', 'KeyD');
    key('keydown', 'Space');
    input.releaseAll();
    expect(input.steer).toBe(0);
    expect(input.consumePressed('jump')).toBe(false);
  });

  it('Espacio cuenta una sola vez por pulsación', () => {
    const { input, key } = setup();
    key('keydown', 'Space');
    expect(input.consumePressed('jump')).toBe(true);
    expect(input.consumePressed('jump')).toBe(false);
  });
});

describe('mapa de trucos (flechas = rotaciones, Z / X = poses, C reservada)', () => {
  it('← / → whip, ↑ frontflip, ↓ backflip', () => {
    const { input, key } = setup();
    for (const [code, action] of [
      ['ArrowLeft', 'trickLeft'],
      ['ArrowRight', 'trickRight'],
      ['ArrowUp', 'flipFront'],
      ['ArrowDown', 'flipBack'],
    ] as const) {
      key('keydown', code);
      expect(input.isDown(action)).toBe(true);
      key('keyup', code);
      expect(input.isDown(action)).toBe(false);
    }
  });

  it('Z tabletop y X no-hander; no tocan la dirección', () => {
    const { input, key } = setup();
    key('keydown', 'KeyZ');
    key('keydown', 'KeyX');
    expect(input.isDown('tabletop')).toBe(true);
    expect(input.isDown('noHander')).toBe(true);
    expect(input.steer).toBe(0);
    key('keydown', 'KeyD');
    expect(input.steer).toBe(1);
  });

  it('C no hace nada (reservada)', () => {
    const { win, input } = setup();
    const e = new Event('keydown', { cancelable: true });
    Object.defineProperty(e, 'code', { value: 'KeyC' });
    Object.defineProperty(e, 'repeat', { value: false });
    win.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    expect(input.steer).toBe(0);
  });
});
