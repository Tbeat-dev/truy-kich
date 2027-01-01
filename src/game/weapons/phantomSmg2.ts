/**
 * Phantom II (phantom_smg2_clone) — Module hành vi prototype.
 *
 * LƯU Ý: File gốc `src/game/weapons/phantomSmg2.ts` không có sẵn trong workspace
 * ban đầu, nên module này được dựng lại theo các thông số đã xác minh trong yêu cầu:
 *   - Đã xác minh: băng đạn 45 viên, đạn dự trữ 200 viên, nhịp bắn 80 ms (~750 RPM).
 *   - Chưa xác minh (tạm đặt / prototype, có thể chỉnh): sát thương, hệ số headshot,
 *     thời gian nạp đạn, độ giật/độ tản đạn, logic đổi chế độ bắn và skill.
 */

export const PHANTOM_SMG2_VERIFIED = {
  id: 'phantom_smg2_clone',
  displayName: 'Phantom II',
  magazineSize: 45,
  reserveAmmo: 200,
  fireIntervalMs: 80,
} as const;

export type PhantomFireMode = 'auto' | 'burst3';

export type PhantomWeaponEventType =
  | 'shot'
  | 'dry_fire'
  | 'reload_start'
  | 'reload_complete'
  | 'reload_cancel'
  | 'mode_change'
  | 'skill_activate'
  | 'skill_end'
  | 'reset';

export interface PhantomWeaponEvent {
  type: PhantomWeaponEventType;
  timestampMs: number;
  mode: PhantomFireMode;
  ammoInMag: number;
  reserveAmmo: number;
  skillActive: boolean;
  spreadRad?: number;
  recoilKick?: number;
  damage?: number;
  burstShotIndex?: number;
}

/**
 * Thông số PROTOTYPE (chưa xác minh từ game gốc — người dùng có thể chỉnh live).
 */
export interface PhantomPrototypeConfig {
  /** Sát thương cơ bản vào thân mục tiêu (TẠM ĐẶT). */
  baseDamage: number;
  /** Hệ số sát thương khi bắn trúng đầu (TẠM ĐẶT). */
  headshotMultiplier: number;
  /** Thời gian nạp đạn đầy (ms) (TẠM ĐẶT). */
  reloadDurationMs: number;
  /** Độ tản đạn cơ bản khi bắn hông (radian) (TẠM ĐẶT). */
  baseSpreadRad: number;
  /** Độ tản đạn khi ngắm ADS (radian) (TẠM ĐẶT). */
  adsSpreadRad: number;
  /** Mức tăng tản đạn mỗi phát bắn (radian) (TẠM ĐẶT). */
  spreadPerShotRad: number;
  /** Giới hạn tản đạn tối đa (radian) (TẠM ĐẶT). */
  maxSpreadRad: number;
  /** Độ giật dọc mỗi phát bắn (radian) (TẠM ĐẶT). */
  verticalRecoilRad: number;
  /** Độ giật ngang ngẫu nhiên mỗi phát bắn (radian) (TẠM ĐẶT). */
  horizontalRecoilRad: number;
  /** Thời lượng hiệu lực của skill Overdrive prototype (ms) (TẠM ĐẶT). */
  skillDurationMs: number;
  /** Thời gian hồi chiêu skill (ms) (TẠM ĐẶT). */
  skillCooldownMs: number;
  /** Hệ số rút ngắn nhịp bắn khi skill kích hoạt (TẠM ĐẶT). */
  skillFireRateMultiplier: number;
  /** Hệ số giảm giật khi skill kích hoạt (TẠM ĐẶT). */
  skillRecoilMultiplier: number;
  /** Hệ số sát thương khi skill kích hoạt (TẠM ĐẶT). */
  skillDamageMultiplier: number;
  /** Số phát bắn trong Skill E để kích nổ cầu điện khi chạm vật thể (TẠM ĐẶT). */
  skillOrbShotsRequired: number;
  /** Giới hạn số viên bắn miễn phí khi bật Skill E (không tốn đạn băng). */
  skillAmmoLimit: number;
  /** Cộng thêm sức chứa băng đạn từ thẻ Roguelite (tùy chọn). */
  bonusMagSize?: number;
  /** Hệ số nhịp bắn từ thẻ Roguelite (<1 bắn nhanh hơn, tùy chọn). */
  bonusFireRateMult?: number;
}

export const DEFAULT_PHANTOM_PROTOTYPE_CONFIG: PhantomPrototypeConfig = {
  baseDamage: 24,
  headshotMultiplier: 1.75,
  reloadDurationMs: 1850,
  baseSpreadRad: 0.012,
  adsSpreadRad: 0.0035,
  spreadPerShotRad: 0.0045,
  maxSpreadRad: 0.055,
  verticalRecoilRad: 0.014,
  horizontalRecoilRad: 0.0065,
  skillDurationMs: 6000,
  skillCooldownMs: 14000,
  skillFireRateMultiplier: 0.8,
  skillRecoilMultiplier: 0.55,
  skillDamageMultiplier: 1.2,
  skillOrbShotsRequired: 12,
  skillAmmoLimit: 1000,
};

export interface PhantomWeaponState {
  ammoInMag: number;
  reserveAmmo: number;
  fireMode: PhantomFireMode;
  isReloading: boolean;
  reloadRemainingMs: number;
  fireCooldownMs: number;
  burstRemainingShots: number;
  burstDelayMs: number;
  recoilHeat: number; // 0..1+ tích lũy khi bắn liên thanh
  skillActive: boolean;
  skillRemainingMs: number;
  skillCooldownRemainingMs: number;
  skillShotsFired: number;
  dryFireCooldownMs: number;
  shotsFiredTotal: number;
  reloadsCompleted: number;
}

export function createPhantomWeaponState(): PhantomWeaponState {
  return {
    ammoInMag: PHANTOM_SMG2_VERIFIED.magazineSize,
    reserveAmmo: PHANTOM_SMG2_VERIFIED.reserveAmmo,
    fireMode: 'auto',
    isReloading: false,
    reloadRemainingMs: 0,
    fireCooldownMs: 0,
    burstRemainingShots: 0,
    burstDelayMs: 0,
    recoilHeat: 0,
    skillActive: false,
    skillRemainingMs: 0,
    skillCooldownRemainingMs: 0,
    skillShotsFired: 0,
    dryFireCooldownMs: 0,
    shotsFiredTotal: 0,
    reloadsCompleted: 0,
  };
}

export function getEffectiveFireIntervalMs(
  state: PhantomWeaponState,
  config: PhantomPrototypeConfig,
): number {
  const cardScale = config.bonusFireRateMult ?? 1;
  const base = PHANTOM_SMG2_VERIFIED.fireIntervalMs * cardScale;
  if (!state.skillActive) return Math.max(32, Math.round(base));
  return Math.max(28, Math.round(base * config.skillFireRateMultiplier));
}

export function computeWeaponSpreadRad(
  state: PhantomWeaponState,
  config: PhantomPrototypeConfig,
  isAiming: boolean,
): number {
  const base = isAiming ? config.adsSpreadRad : config.baseSpreadRad;
  const skillScale = state.skillActive ? config.skillRecoilMultiplier : 1;
  const raw = base + state.recoilHeat * (config.maxSpreadRad - base);
  return Math.min(config.maxSpreadRad, raw * skillScale);
}

export function computeShotDamage(
  state: PhantomWeaponState,
  config: PhantomPrototypeConfig,
  isHeadshot: boolean,
): number {
  const base = config.baseDamage * (state.skillActive ? config.skillDamageMultiplier : 1);
  return Math.round(isHeadshot ? base * config.headshotMultiplier : base);
}

export function getEffectiveMagazineSize(config?: PhantomPrototypeConfig): number {
  return PHANTOM_SMG2_VERIFIED.magazineSize + Math.max(0, Math.round(config?.bonusMagSize ?? 0));
}

export function canStartReload(
  state: PhantomWeaponState,
  config?: PhantomPrototypeConfig,
): boolean {
  if (state.skillActive) return false;
  if (state.isReloading) return false;
  if (state.ammoInMag >= getEffectiveMagazineSize(config)) return false;
  if (state.reserveAmmo <= 0) return false;
  return true;
}

export function startReload(
  state: PhantomWeaponState,
  config: PhantomPrototypeConfig,
  timestampMs = 0,
): PhantomWeaponEvent | null {
  if (!canStartReload(state, config)) return null;
  state.isReloading = true;
  state.reloadRemainingMs = Math.max(200, config.reloadDurationMs);
  state.burstRemainingShots = 0;
  state.burstDelayMs = 0;
  return {
    type: 'reload_start',
    timestampMs,
    mode: state.fireMode,
    ammoInMag: state.ammoInMag,
    reserveAmmo: state.reserveAmmo,
    skillActive: state.skillActive,
  };
}

export function cancelReload(
  state: PhantomWeaponState,
  timestampMs = 0,
): PhantomWeaponEvent | null {
  if (!state.isReloading) return null;
  state.isReloading = false;
  state.reloadRemainingMs = 0;
  return {
    type: 'reload_cancel',
    timestampMs,
    mode: state.fireMode,
    ammoInMag: state.ammoInMag,
    reserveAmmo: state.reserveAmmo,
    skillActive: state.skillActive,
  };
}

export function completeReload(
  state: PhantomWeaponState,
  timestampMs = 0,
  config?: PhantomPrototypeConfig,
): PhantomWeaponEvent | null {
  if (!state.isReloading) return null;
  const needed = getEffectiveMagazineSize(config) - state.ammoInMag;
  const loaded = Math.min(needed, state.reserveAmmo);
  state.ammoInMag += loaded;
  state.reserveAmmo -= loaded;
  state.isReloading = false;
  state.reloadRemainingMs = 0;
  state.reloadsCompleted += 1;
  return {
    type: 'reload_complete',
    timestampMs,
    mode: state.fireMode,
    ammoInMag: state.ammoInMag,
    reserveAmmo: state.reserveAmmo,
    skillActive: state.skillActive,
  };
}

export function toggleFireMode(
  state: PhantomWeaponState,
  timestampMs = 0,
): PhantomWeaponEvent {
  state.fireMode = state.fireMode === 'auto' ? 'burst3' : 'auto';
  state.burstRemainingShots = 0;
  state.burstDelayMs = 0;
  return {
    type: 'mode_change',
    timestampMs,
    mode: state.fireMode,
    ammoInMag: state.ammoInMag,
    reserveAmmo: state.reserveAmmo,
    skillActive: state.skillActive,
  };
}

export function activateSkill(
  state: PhantomWeaponState,
  config: PhantomPrototypeConfig,
  timestampMs = 0,
): PhantomWeaponEvent | null {
  if (state.skillActive || state.skillCooldownRemainingMs > 0) return null;
  state.skillActive = true;
  state.skillShotsFired = 0;
  state.isReloading = false;
  state.reloadRemainingMs = 0;
  state.burstRemainingShots = 0;
  state.burstDelayMs = 0;
  state.skillRemainingMs = Math.max(500, config.skillDurationMs);
  state.skillCooldownRemainingMs = Math.max(
    state.skillRemainingMs,
    config.skillCooldownMs,
  );
  // Khi kích hoạt skill prototype, tự hồi nhanh độ nóng giật để cảm nhận rõ.
  state.recoilHeat *= 0.35;
  return {
    type: 'skill_activate',
    timestampMs,
    mode: state.fireMode,
    ammoInMag: state.ammoInMag,
    reserveAmmo: state.reserveAmmo,
    skillActive: true,
  };
}

export function resetPhantomWeapon(
  state: PhantomWeaponState,
  timestampMs = 0,
): PhantomWeaponEvent {
  const fresh = createPhantomWeaponState();
  Object.assign(state, fresh);
  return {
    type: 'reset',
    timestampMs,
    mode: state.fireMode,
    ammoInMag: state.ammoInMag,
    reserveAmmo: state.reserveAmmo,
    skillActive: false,
  };
}

export function refillPhantomAmmo(state: PhantomWeaponState): void {
  state.ammoInMag = PHANTOM_SMG2_VERIFIED.magazineSize;
  state.reserveAmmo = PHANTOM_SMG2_VERIFIED.reserveAmmo;
  state.isReloading = false;
  state.reloadRemainingMs = 0;
  state.burstRemainingShots = 0;
}

export function fireSingleRound(
  state: PhantomWeaponState,
  config: PhantomPrototypeConfig,
  isAiming: boolean,
  timestampMs = 0,
  burstShotIndex?: number,
): PhantomWeaponEvent | null {
  if (state.isReloading) return null;
  if (state.fireCooldownMs > 0) return null;

  if (state.skillActive) {
    const limit = Math.max(1, Math.round(config.skillAmmoLimit));
    if (state.skillShotsFired >= limit) {
      if (state.dryFireCooldownMs <= 0) {
        state.dryFireCooldownMs = 260;
        return {
          type: 'dry_fire',
          timestampMs,
          mode: state.fireMode,
          ammoInMag: state.ammoInMag,
          reserveAmmo: state.reserveAmmo,
          skillActive: true,
        };
      }
      return null;
    }
  } else if (state.ammoInMag <= 0) {
    if (state.dryFireCooldownMs <= 0) {
      state.dryFireCooldownMs = 260;
      return {
        type: 'dry_fire',
        timestampMs,
        mode: state.fireMode,
        ammoInMag: state.ammoInMag,
        reserveAmmo: state.reserveAmmo,
        skillActive: false,
      };
    }
    return null;
  }

  const spreadRad = computeWeaponSpreadRad(state, config, isAiming);
  const recoilScale = state.skillActive ? config.skillRecoilMultiplier : 1;
  const intervalMs = getEffectiveFireIntervalMs(state, config);

  if (state.skillActive) {
    state.skillShotsFired += 1;
  } else {
    state.ammoInMag -= 1;
  }
  state.fireCooldownMs = intervalMs;
  state.shotsFiredTotal += 1;
  state.recoilHeat = Math.min(
    1,
    state.recoilHeat + (config.spreadPerShotRad / Math.max(0.005, config.maxSpreadRad)) * recoilScale,
  );

  return {
    type: 'shot',
    timestampMs,
    mode: state.fireMode,
    ammoInMag: state.ammoInMag,
    reserveAmmo: state.reserveAmmo,
    skillActive: state.skillActive,
    spreadRad,
    recoilKick: config.verticalRecoilRad * recoilScale,
    damage: computeShotDamage(state, config, false),
    burstShotIndex,
  };
}

/**
 * Cập nhật bộ đếm thời gian của súng mỗi frame và trả về danh sách sự kiện phát sinh.
 */
export function updatePhantomWeapon(
  state: PhantomWeaponState,
  config: PhantomPrototypeConfig,
  dtMs: number,
  triggerHeld: boolean,
  triggerJustPressed: boolean,
  isAiming: boolean,
  timestampMs = 0,
): PhantomWeaponEvent[] {
  const events: PhantomWeaponEvent[] = [];
  const step = Math.max(0, dtMs);

  // Giảm các timer
  state.fireCooldownMs = Math.max(0, state.fireCooldownMs - step);
  state.dryFireCooldownMs = Math.max(0, state.dryFireCooldownMs - step);
  state.skillCooldownRemainingMs = Math.max(0, state.skillCooldownRemainingMs - step);

  // Hồi độ tản/giật theo thời gian
  const recoverRate = isAiming ? 3.2 : 2.5;
  state.recoilHeat = Math.max(0, state.recoilHeat - (step / 1000) * recoverRate);

  // Hết thời gian skill
  if (state.skillActive) {
    state.skillRemainingMs = Math.max(0, state.skillRemainingMs - step);
    if (state.skillRemainingMs <= 0) {
      state.skillActive = false;
      state.skillShotsFired = 0;
      events.push({
        type: 'skill_end',
        timestampMs,
        mode: state.fireMode,
        ammoInMag: state.ammoInMag,
        reserveAmmo: state.reserveAmmo,
        skillActive: false,
      });
    }
  }

  // Đang nạp đạn
  if (state.isReloading) {
    state.reloadRemainingMs = Math.max(0, state.reloadRemainingMs - step);
    if (state.reloadRemainingMs <= 0) {
      const ev = completeReload(state, timestampMs, config);
      if (ev) events.push(ev);
    }
    return events;
  }

  // Logic bắn theo chế độ
  if (state.fireMode === 'auto') {
    if (triggerHeld && state.fireCooldownMs <= 0) {
      const ev = fireSingleRound(state, config, isAiming, timestampMs);
      if (ev) events.push(ev);
    }
  } else {
    // Chế độ loạt 3 viên (burst3 prototype)
    if (triggerJustPressed && state.burstRemainingShots === 0 && state.fireCooldownMs <= 0) {
      const availableRounds = state.skillActive
        ? Math.max(0, Math.round(config.skillAmmoLimit) - state.skillShotsFired)
        : state.ammoInMag;
      if (availableRounds > 0) {
        state.burstRemainingShots = Math.min(3, availableRounds);
        state.burstDelayMs = 0;
      } else {
        const dry = fireSingleRound(state, config, isAiming, timestampMs);
        if (dry) events.push(dry);
      }
    }

    if (state.burstRemainingShots > 0) {
      state.burstDelayMs = Math.max(0, state.burstDelayMs - step);
      if (state.burstDelayMs <= 0 && state.fireCooldownMs <= 0) {
        const burstIdx = 3 - state.burstRemainingShots;
        const ev = fireSingleRound(state, config, isAiming, timestampMs, burstIdx);
        if (ev) events.push(ev);
        state.burstRemainingShots -= 1;
        state.burstDelayMs = state.burstRemainingShots > 0 ? 0 : 180;
        const remainingRounds = state.skillActive
          ? Math.max(0, Math.round(config.skillAmmoLimit) - state.skillShotsFired)
          : state.ammoInMag;
        if (remainingRounds <= 0) {
          state.burstRemainingShots = 0;
        }
      }
    }
  }

  return events;
}
