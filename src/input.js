// Keyboard input tuned for zero perceived latency:
//  - keydown fires the move immediately (no browser autorepeat dependency)
//  - a small buffer queues taps made mid-animation
//  - held keys re-fire the instant the current roll finishes
const DIR_KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
};

export class Input {
  constructor() {
    this.held = [];      // dirs currently held, most recent last
    this.buffer = [];    // tapped moves waiting for animation end (max 2)
    this.handlers = {};
    addEventListener('keydown', (e) => {
      const dir = DIR_KEYS[e.code];
      if (dir) {
        e.preventDefault();
        if (!e.repeat) {
          if (!this.held.includes(dir)) this.held.push(dir);
          this.emit('dir', dir);
        }
        return;
      }
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); this.emit('action'); }
      else if (e.code === 'KeyR') this.emit('restart');
      else if (e.code === 'KeyM') this.emit('mute');
      else if (e.code === 'Escape') this.emit('menu');
    }, { passive: false });
    addEventListener('keyup', (e) => {
      const dir = DIR_KEYS[e.code];
      if (dir) {
        const i = this.held.indexOf(dir);
        if (i >= 0) this.held.splice(i, 1);
      }
    });
    addEventListener('blur', () => { this.held.length = 0; });
  }

  on(ev, fn) { (this.handlers[ev] ||= []).push(fn); }
  emit(ev, arg) { for (const fn of this.handlers[ev] || []) fn(arg); }

  // Explicit taps queued during an animation (fire immediately).
  nextTap() {
    return this.buffer.length ? this.buffer.shift() : null;
  }

  // Direction currently held, if any (fires with a repeat gap).
  heldDir() {
    return this.held.length ? this.held[this.held.length - 1] : null;
  }

  bufferMove(dir) {
    if (this.buffer.length < 2) this.buffer.push(dir);
  }

  clear() { this.buffer.length = 0; }
}
