/** Domain-specific continuous control. Shared thresholds/API: active/air-shared/wearable-input.js — do not replace wholesale. */
/**
 * Wearable input — continuous mouth (gamma) + breath (beta) = sound.
 * Cane: swing = hand wah; tap = tongue stop.
 */
export class WearableInput {
  /**
   * @param {{
   *   onGesture: (gesture: string, detail?: object) => void,
   *   onBadge?: (kind: string, text: string, active: boolean) => void
   * }} opts
   */
  constructor(opts) {
    this.onGesture = opts.onGesture;
    this.onBadge = opts.onBadge ?? (() => {});
    this.ringActive = false;
    this.caneActive = false;
    this.ringFrame = 0;
    this.caneFrame = 0;
    this.neutralBeta = null;
    this.ringPrevBeta = null;
    this.ringPrevGamma = null;
    this.caneLastAccel = { x: 0, y: 0, z: 0 };
    this.canePrevGamma = null;
    this.lastMuteAt = 0;
    this.lastTapAt = 0;
    this.breathing = false;
  }

  setupRing() {
    if (typeof DeviceOrientationEvent === 'undefined') return;
    this.onBadge('ring', '倾斜 · 点击启用', false);

    const enable = async () => {
      try {
        if (typeof DeviceOrientationEvent.requestPermission === 'function') {
          const perm = await DeviceOrientationEvent.requestPermission();
          if (perm !== 'granted') return;
        }
        this.ringActive = true;
        this.neutralBeta = null;
        this.onBadge('ring', '倾斜 · 已启用', true);
        window.addEventListener('deviceorientation', (e) => this.handleRing(e));
      } catch {
        this.onBadge('ring', '倾斜 · 不支持', false);
      }
    };

    document.getElementById('ring-badge')?.addEventListener('click', enable, { once: true });
    if (typeof DeviceOrientationEvent.requestPermission !== 'function') enable();
  }

  setupCane() {
    if (typeof DeviceMotionEvent === 'undefined') return;
    this.onBadge('cane', '手杖 · 点击启用', false);

    const enable = async () => {
      try {
        if (typeof DeviceMotionEvent.requestPermission === 'function') {
          const perm = await DeviceMotionEvent.requestPermission();
          if (perm !== 'granted') return;
        }
        this.caneActive = true;
        this.onBadge('cane', '手杖 · 已连接', true);
        window.addEventListener('devicemotion', (e) => this.handleCane(e));
      } catch {
        this.onBadge('cane', '手杖 · 不支持', false);
      }
    };

    document.getElementById('cane-badge')?.addEventListener('click', enable, { once: true });
    if (typeof DeviceMotionEvent.requestPermission !== 'function') enable();
  }

  handleRing(e) {
    if (!this.ringActive) return;
    this.ringFrame++;
    // Continuous breath needs higher rate than discrete gestures
    if (this.ringFrame % 2 !== 0) return;

    const beta = e.beta || 0;
    const gamma = e.gamma || 0;

    if (this.neutralBeta === null) {
      this.neutralBeta = beta;
      this.ringPrevBeta = beta;
      this.ringPrevGamma = gamma;
      return;
    }

    // Shake → mute (rate-limited)
    if (this.ringPrevBeta !== null) {
      const dBeta = beta - this.ringPrevBeta;
      const dGamma = gamma - this.ringPrevGamma;
      if (Math.abs(dBeta) > 22 || Math.abs(dGamma) > 22) {
        const now = Date.now();
        if (now - this.lastMuteAt > 600) {
          this.lastMuteAt = now;
          this.onGesture('toggle_mute');
        }
      }
    }
    this.ringPrevBeta = beta;
    this.ringPrevGamma = gamma;

    // Mouth position: gamma −45°..45° → hole 0..9 (lip along comb)
    const g = Math.max(-45, Math.min(45, gamma));
    const mouthPos = ((g + 45) / 90) * 9;

    // Breath: deviation from calibrated neutral
    // Forward (lower beta) = blow; back (higher beta) = draw
    const db = beta - this.neutralBeta;
    const dead = 8;
    let breathDir = null;
    let intensity = 0;

    if (db < -dead) {
      breathDir = 'blow';
      intensity = Math.min(1.25, (-db - dead) / 28);
    } else if (db > dead) {
      breathDir = 'draw';
      intensity = Math.min(1.25, (db - dead) / 28);
    }

    this.onGesture('mouth', { mouthPos });

    if (breathDir) {
      this.breathing = true;
      this.onGesture('breath', { dir: breathDir, intensity, mouthPos });
    } else if (this.breathing) {
      this.breathing = false;
      this.onGesture('breath_off');
    }
  }

  handleCane(e) {
    if (!this.caneActive) return;
    this.caneFrame++;
    if (this.caneFrame % 6 !== 0) return;

    const a = e.accelerationIncludingGravity || e.acceleration || { x: 0, y: 0, z: 0 };
    const dax = Math.abs((a.x || 0) - this.caneLastAccel.x);
    const day = Math.abs((a.y || 0) - this.caneLastAccel.y);
    const daz = Math.abs((a.z || 0) - this.caneLastAccel.z);
    this.caneLastAccel = { x: a.x || 0, y: a.y || 0, z: a.z || 0 };

    // Tap = tongue stop
    if (dax > 8 || day > 8 || daz > 8) {
      const now = Date.now();
      if (now - this.lastTapAt < 140) return;
      this.lastTapAt = now;
      this.onGesture('tongue_stop');
      return;
    }

    // Swing = hand cup wah
    const rot = e.rotationRate || { gamma: 0 };
    const gamma = rot.gamma || 0;
    if (this.canePrevGamma !== null) {
      const dg = Math.abs(gamma - this.canePrevGamma);
      if (dg > 2) {
        const wah = Math.min(1, dg / 14);
        this.onGesture('wah', { amount: wah });
      } else {
        this.onGesture('wah', { amount: 0 });
      }
    }
    this.canePrevGamma = gamma;
  }
}
