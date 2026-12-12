/** Teclado → acciones. Se usa event.code (posición física), así WASD funciona en cualquier distribución. */
export type Action =
  | 'left'
  | 'right'
  | 'forward'
  | 'back'
  | 'jump'
  | 'crouch'
  | 'trickLeft'
  | 'trickRight'
  | 'flipFront'
  | 'flipBack'
  | 'tabletop'
  | 'noHander'
  | 'reset'
  | 'confirm'
  | 'pause';

const KEYMAP: Record<string, Action> = {
  KeyA: 'left',
  KeyD: 'right',
  KeyW: 'forward',
  KeyS: 'back',
  Space: 'jump',
  ShiftLeft: 'crouch',
  ShiftRight: 'crouch',
  ArrowLeft: 'trickLeft',
  ArrowRight: 'trickRight',
  // Flechas = rotaciones (whip, frontflip, backflip); Z / X = poses. C queda reservada (sin función).
  ArrowUp: 'flipFront',
  ArrowDown: 'flipBack',
  KeyZ: 'tabletop',
  KeyX: 'noHander',
  KeyR: 'reset',
  Enter: 'confirm',
  NumpadEnter: 'confirm',
  Escape: 'pause',
};

/** Lo mínimo que Input necesita de window y de document (así se prueba sin navegador). */
export interface KeySource {
  addEventListener(type: string, listener: (e: Event) => void): void;
}
export interface VisibilitySource extends KeySource {
  readonly hidden: boolean;
}

/** Si el foco está en un control del panel de depuración, las teclas son suyas, no del juego. */
function isEditable(target: EventTarget | null): boolean {
  const tag = (target as { tagName?: string } | null)?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON';
}

export class Input {
  private readonly down = new Set<Action>();
  private readonly pressed = new Set<Action>();
  private readonly focusLost: (() => void)[] = [];

  constructor(target: KeySource = window, doc: VisibilitySource = document) {
    target.addEventListener('keydown', (ev) => {
      const e = ev as KeyboardEvent;
      if (isEditable(e.target)) return;
      const action = KEYMAP[e.code];
      if (!action) return;
      e.preventDefault(); // que Espacio y las flechas no hagan scroll
      if (!e.repeat && !this.down.has(action)) this.pressed.add(action);
      this.down.add(action);
    });
    target.addEventListener('keyup', (ev) => {
      const action = KEYMAP[(ev as KeyboardEvent).code];
      if (action) this.down.delete(action);
    });
    // Si se pierde el foco, el navegador no siempre manda los keyup: se sueltan todas las teclas.
    const lost = () => {
      this.releaseAll();
      for (const cb of this.focusLost) cb();
    };
    target.addEventListener('blur', lost);
    doc.addEventListener('visibilitychange', () => {
      if (doc.hidden) lost();
    });
  }

  isDown(action: Action): boolean {
    return this.down.has(action);
  }

  /** true una sola vez por pulsación. */
  consumePressed(action: Action): boolean {
    return this.pressed.delete(action);
  }

  /** Olvida todas las teclas pulsadas (al perder el foco, al reiniciar, al reanudar). */
  releaseAll(): void {
    this.down.clear();
    this.pressed.clear();
  }

  /** Se llama al perder el foco (blur o pestaña oculta). */
  onFocusLost(cb: () => void): void {
    this.focusLost.push(cb);
  }

  /** -1 izquierda, +1 derecha. */
  get steer(): number {
    return (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0);
  }
}
