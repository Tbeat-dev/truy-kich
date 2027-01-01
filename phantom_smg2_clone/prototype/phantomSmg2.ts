/** Local standalone behavior scaffold for the extracted Phantom II asset pack. */
export const PHANTOM_SMG2 = {
  id: 'phantom_smg2',
  attackIntervalMs: 80,
  magazineSize: 45,
  reserveAmmo: 200,
  accuracyDivisor: 190,
  accuracyOffset: 0.4,
  maxInaccuracy: 0.75,
  defaultAccuracy: 0.2,
  spreadScaleY: 0.4,
  effects: {
    electricBall: 'PHANTOM_SMG_ELECTRIC_BALL',
    rightArc: 'phantom_smg2_w_meiying_dianhu_R',
    leftArc: 'phantom_smg2_w_meiying_dianhu_L',
    rightArcBurst: 100182,
    leftArcBurst: 100186,
    return: 100184,
    explodeSound: 100183,
    fire3Sound: 100185,
    fire4Sound: 100187,
  },
} as const;

export type PhantomSmg2Event =
  | { type: 'shot'; ammoInMagazine: number; special: boolean }
  | { type: 'dry-fire' }
  | { type: 'reload-start'; durationMs: number }
  | { type: 'reload-complete'; ammoInMagazine: number; reserveAmmo: number }
  | { type: 'mode-change'; special: boolean }
  | { type: 'secondary-fire'; special: boolean; effect: string }
  | { type: 'skill'; effect: string };

export type PhantomSmg2Options = {
  /** Weapon.csv uses 80 ms. Override for balance experiments. */
  attackIntervalMs?: number;
  /** Damage is not present in the local bundle; choose a value for the test map. */
  damagePerHit?: number;
  /** Durations are from hand.DAE.action.xml frame ranges and need a clip FPS. */
  animationFps?: number;
};

/**
 * Self-contained ammo/timing state for a future FPS test range. Call update(dt)
 * each frame, then fire() while the trigger is held. Events let a renderer play
 * the extracted animation, particles, audio, and hit logic independently.
 */
export class PhantomSmg2 {
  ammoInMagazine = PHANTOM_SMG2.magazineSize;
  reserveAmmo = PHANTOM_SMG2.reserveAmmo;
  special = false;
  reloading = false;
  damagePerHit: number;

  private shotCooldownMs = 0;
  private reloadRemainingMs = 0;
  private readonly attackIntervalMs: number;
  private readonly reloadDurationMs: number;
  private readonly listeners = new Set<(event: PhantomSmg2Event) => void>();

  constructor(options: PhantomSmg2Options = {}) {
    this.attackIntervalMs = options.attackIntervalMs ?? PHANTOM_SMG2.attackIntervalMs;
    this.damagePerHit = options.damagePerHit ?? 25;
    const fps = options.animationFps ?? 30;
    this.reloadDurationMs = ((193 - 143 + 1) / fps) * 1000;
  }

  onEvent(listener: (event: PhantomSmg2Event) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  update(deltaMs: number): void {
    const dt = Math.max(0, deltaMs);
    this.shotCooldownMs = Math.max(0, this.shotCooldownMs - dt);
    if (!this.reloading) return;
    this.reloadRemainingMs -= dt;
    if (this.reloadRemainingMs <= 0) {
      const transferred = Math.min(PHANTOM_SMG2.magazineSize - this.ammoInMagazine, this.reserveAmmo);
      this.ammoInMagazine += transferred;
      this.reserveAmmo -= transferred;
      this.reloading = false;
      this.emit({ type: 'reload-complete', ammoInMagazine: this.ammoInMagazine, reserveAmmo: this.reserveAmmo });
    }
  }

  fire(): boolean {
    if (this.reloading || this.shotCooldownMs > 0) return false;
    if (this.ammoInMagazine <= 0) {
      this.emit({ type: 'dry-fire' });
      return false;
    }
    this.ammoInMagazine -= 1;
    this.shotCooldownMs = this.attackIntervalMs;
    this.emit({ type: 'shot', ammoInMagazine: this.ammoInMagazine, special: this.special });
    return true;
  }

  reload(): boolean {
    if (this.reloading || this.ammoInMagazine >= PHANTOM_SMG2.magazineSize || this.reserveAmmo <= 0) return false;
    this.reloading = true;
    this.reloadRemainingMs = this.reloadDurationMs;
    this.emit({ type: 'reload-start', durationMs: this.reloadDurationMs });
    return true;
  }

  toggleMode(): void {
    this.special = !this.special;
    this.emit({ type: 'mode-change', special: this.special });
  }

  secondaryFire(): void {
    this.emit({ type: 'secondary-fire', special: this.special, effect: PHANTOM_SMG2.effects.electricBall });
  }

  activateSkill(): void {
    this.emit({ type: 'skill', effect: PHANTOM_SMG2.effects.electricBall });
  }

  private emit(event: PhantomSmg2Event): void {
    for (const listener of this.listeners) listener(event);
  }
}
