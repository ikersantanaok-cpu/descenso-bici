/** Teclado → acciones. Se usa event.code (posición física), así WASD funciona en cualquier distribución. */
export type Action =
  | 'left'
  | 'right'
  | 'forward'
  | 'brake'
  | 'jump'
  | 'crouch'
  | 'trickLeft'
  | 'trickRight'
  | 'trickUp'
  | 'trickDown'
  | 'reset'
  | 'pause';

const KEYMAP: Record<string, Action> = {
  KeyA: 'left',
  KeyD: 'right',
  KeyW: 'forward',
  KeyS: 'brake',
  Space: 'jump',
  ShiftLeft: 'crouch',
  ShiftRight: 'crouch',
  ArrowLeft: 'trickLeft',
  ArrowRight: 'trickRight',
  ArrowUp: 'trickUp',
  ArrowDown: 'trickDown',
  KeyR: 'reset',
  Escape: 'pause',
};

export class Input {
  private readonly down = new Set<Action>();
  private readonly pressed = new Set<Action>();

  constructor(target: Window = window) {
    target.addEventListener('keydown', (e) => {
      const action = KEYMAP[e.code];
      if (!action) return;
      e.preventDefault(); // que Espacio y las flechas no hagan scroll
      if (!e.repeat && !this.down.has(action)) this.pressed.add(action);
      this.down.add(action);
    });
    target.addEventListener('keyup', (e) => {
      const action = KEYMAP[e.code];
      if (action) this.down.delete(action);
    });
    // Si la ventana pierde el foco, se sueltan todas las teclas.
    target.addEventListener('blur', () => {
      this.down.clear();
      this.pressed.clear();
    });
  }

  isDown(action: Action): boolean {
    return this.down.has(action);
  }

  /** true una sola vez por pulsación. */
  consumePressed(action: Action): boolean {
    return this.pressed.delete(action);
  }

  /** -1 izquierda, +1 derecha. */
  get steer(): number {
    return (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0);
  }
}
