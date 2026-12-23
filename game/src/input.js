// Keyboard and mouse input: WASD or arrows to drive, Shift to drift,
// Space or E or a click on the item slot to use an item, and mouse clicks
// for menus. Holding the mouse on the track steers toward the pointer.

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pointer = { x: 0, y: 0, down: false, clicked: false };
    this.itemPressed = false;
    this.pausePressed = false;
    this.restartPressed = false;
    this.mutePressed = false;
    this.confirmPressed = false;

    window.addEventListener('keydown', (event) => {
      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
        event.preventDefault();
      }
      if (!event.repeat) {
        if (key === ' ' || key === 'e') this.itemPressed = true;
        if (key === 'p' || key === 'escape') this.pausePressed = true;
        if (key === 'r') this.restartPressed = true;
        if (key === 'm') this.mutePressed = true;
        if (key === 'enter') this.confirmPressed = true;
      }
      this.keys.add(key);
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.key.toLowerCase());
    });
    window.addEventListener('blur', () => this.keys.clear());

    const toCanvas = (event) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (event.clientX - rect.left) * (canvas.width / rect.width),
        y: (event.clientY - rect.top) * (canvas.height / rect.height),
      };
    };
    canvas.addEventListener('pointermove', (event) => {
      const spot = toCanvas(event);
      this.pointer.x = spot.x;
      this.pointer.y = spot.y;
    });
    canvas.addEventListener('pointerdown', (event) => {
      const spot = toCanvas(event);
      this.pointer.x = spot.x;
      this.pointer.y = spot.y;
      this.pointer.down = true;
      this.pointer.clicked = true;
    });
    window.addEventListener('pointerup', () => {
      this.pointer.down = false;
    });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  held(...names) {
    return names.some((name) => this.keys.has(name));
  }

  /**
   * The player's driving control for this frame. Pointer steering only
   * kicks in while the mouse is held away from the item slot corner.
   */
  drivingControl(playerScreenAngle) {
    let throttle = 0;
    let steer = 0;
    if (this.held('w', 'arrowup')) throttle += 1;
    if (this.held('s', 'arrowdown')) throttle -= 1;
    if (this.held('a', 'arrowleft')) steer -= 1;
    if (this.held('d', 'arrowright')) steer += 1;
    const drift = this.held('shift');
    if (this.pointer.down && steer === 0 && playerScreenAngle !== null) {
      const dx = this.pointer.x - 640;
      const dy = this.pointer.y - 360;
      if (Math.hypot(dx, dy) > 70) {
        const desired = Math.atan2(dy, dx);
        let turn = desired - playerScreenAngle;
        while (turn > Math.PI) turn -= Math.PI * 2;
        while (turn < -Math.PI) turn += Math.PI * 2;
        steer = Math.max(-1, Math.min(1, turn / 0.5));
        if (throttle === 0) throttle = 1;
      }
    }
    return { throttle, steer, drift };
  }

  /** Read and clear the one-frame button presses. */
  takePresses() {
    const presses = {
      item: this.itemPressed,
      pause: this.pausePressed,
      restart: this.restartPressed,
      mute: this.mutePressed,
      confirm: this.confirmPressed,
      clicked: this.pointer.clicked,
      clickX: this.pointer.x,
      clickY: this.pointer.y,
    };
    this.itemPressed = false;
    this.pausePressed = false;
    this.restartPressed = false;
    this.mutePressed = false;
    this.confirmPressed = false;
    this.pointer.clicked = false;
    return presses;
  }
}
