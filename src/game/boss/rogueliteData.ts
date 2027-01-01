/**
 * Pure Roguelite progression data & simulation helpers:
 * - 30 handcrafted escalating stages (Normal waves, Elite squads, Bosses at 5/10/15/20/25/30)
 * - 22 diverse upgrade cards across 4 rarities (Common, Rare, Epic, Legendary)
 * - Player modifier accumulator & weighted card draft generator
 * - Enemy entity logic (drone, trooper, elite brute, elite sniper)
 */

export type CardRarity = 'common' | 'rare' | 'epic' | 'legendary';
export type CardCategory = 'offense' | 'tempo' | 'elemental' | 'survival' | 'utility';

export type EnemyKind = 'drone' | 'trooper' | 'brute' | 'sniper';

export interface RogueliteModifiers {
  damageMult: number;
  critChanceAdd: number;
  critDamageAdd: number;
  weakpointMultAdd: number;
  fireRateMult: number; // < 1 means faster interval
  reloadDurationMult: number; // < 1 means faster reload
  magSizeAdd: number;
  reserveAmmoAdd: number;
  skillDurationAddSec: number;
  skillCooldownMult: number;
  skillAmmoLimitAdd: number;
  orbDamageMult: number;
  orbRadiusAdd: number;
  orbShotsRequiredDelta: number; // negative = faster detonation
  empCooldownMult: number;
  empStaggerAddSec: number;
  energyGainMult: number;
  rageGainMult: number;
  lifestealRatio: number; // fraction of damage healed to HP+Shield
  damageTakenMult: number; // < 1 means less damage taken
  moveSpeedMult: number;
  jumpMult: number;
  breakdown3BonusMult: number;
}

export function createDefaultModifiers(): RogueliteModifiers {
  return {
    damageMult: 1,
    critChanceAdd: 0,
    critDamageAdd: 0,
    weakpointMultAdd: 0,
    fireRateMult: 1,
    reloadDurationMult: 1,
    magSizeAdd: 0,
    reserveAmmoAdd: 0,
    skillDurationAddSec: 0,
    skillCooldownMult: 1,
    skillAmmoLimitAdd: 0,
    orbDamageMult: 1,
    orbRadiusAdd: 0,
    orbShotsRequiredDelta: 0,
    empCooldownMult: 1,
    empStaggerAddSec: 0,
    energyGainMult: 1,
    rageGainMult: 1,
    lifestealRatio: 0,
    damageTakenMult: 1,
    moveSpeedMult: 1,
    jumpMult: 1,
    breakdown3BonusMult: 1,
  };
}

export interface UpgradeCardDef {
  id: string;
  name: string;
  rarity: CardRarity;
  category: CardCategory;
  summary: string;
  statLines: string[];
  accentHex: string;
  instantBonus?: {
    maxHpAdd?: number;
    healHp?: number;
    maxShieldAdd?: number;
    fillShield?: boolean;
    refillAmmo?: boolean;
    critChargesAdd?: number;
    medkitChargesAdd?: number;
    shieldChargesAdd?: number;
    rerollsAdd?: number;
  };
  apply: (m: RogueliteModifiers) => void;
}

export const RARITY_LABEL_VI: Record<CardRarity, string> = {
  common: 'Thường',
  rare: 'Hiếm',
  epic: 'Sử thi',
  legendary: 'Huyền thoại',
};

export const RARITY_COLOR: Record<CardRarity, string> = {
  common: '#94a3b8',
  rare: '#38bdf8',
  epic: '#c084fc',
  legendary: '#fbbf24',
};

export const UPGRADE_CARDS: UpgradeCardDef[] = [
  // OFFENSE
  {
    id: 'atk_barrel',
    name: 'Nòng Xung Kích',
    rarity: 'common',
    category: 'offense',
    summary: 'Tăng uy lực mỗi viên đạn Phantom II.',
    statLines: ['+18% Sát thương cơ bản'],
    accentHex: '#f97316',
    apply: (m) => {
      m.damageMult *= 1.18;
    },
  },
  {
    id: 'atk_optic',
    name: 'Ống Ngắm Lượng Tử',
    rarity: 'common',
    category: 'offense',
    summary: 'Hiệu chỉnh cảm biến khóa điểm chí mạng.',
    statLines: ['+12% Tỷ lệ Chí mạng'],
    accentHex: '#fbbf24',
    apply: (m) => {
      m.critChanceAdd += 0.12;
    },
  },
  {
    id: 'atk_pierce',
    name: 'Đạn Xuyên Giáp',
    rarity: 'rare',
    category: 'offense',
    summary: 'Tối ưu sát thương vào Đầu và Lõi năng lượng.',
    statLines: ['+32% Hệ số Điểm yếu', '+8% Sát thương'],
    accentHex: '#38bdf8',
    apply: (m) => {
      m.weakpointMultAdd += 0.32;
      m.damageMult *= 1.08;
    },
  },
  {
    id: 'atk_crit_core',
    name: 'Thế Kỷ Bạo Kích',
    rarity: 'rare',
    category: 'offense',
    summary: 'Khuếch đại vụ nổ sát thương mỗi đòn chí mạng.',
    statLines: ['+45% Sát thương Chí mạng', '+6% Tỷ lệ Chí mạng'],
    accentHex: '#f59e0b',
    apply: (m) => {
      m.critDamageAdd += 0.45;
      m.critChanceAdd += 0.06;
    },
  },
  {
    id: 'atk_overdrive',
    name: 'Lõi Hủy Diệt',
    rarity: 'epic',
    category: 'offense',
    summary: 'Nạp năng lượng quá tải vào buồng đốt đạn.',
    statLines: ['+38% Sát thương', '+10% Chí mạng', '+20% ST Chí mạng'],
    accentHex: '#c084fc',
    apply: (m) => {
      m.damageMult *= 1.38;
      m.critChanceAdd += 0.1;
      m.critDamageAdd += 0.2;
    },
  },
  {
    id: 'atk_reaper',
    name: 'Bắn Tỉa Tử Thần',
    rarity: 'legendary',
    category: 'offense',
    summary: 'Hóa giải mọi lớp giáp tinh anh và Boss.',
    statLines: ['+65% Điểm yếu', '+20% Chí mạng', '+55% ST Chí mạng'],
    accentHex: '#fbbf24',
    apply: (m) => {
      m.weakpointMultAdd += 0.65;
      m.critChanceAdd += 0.2;
      m.critDamageAdd += 0.55;
      m.damageMult *= 1.15;
    },
  },

  // TEMPO
  {
    id: 'tmp_rpm',
    name: 'Bộ Tăng Tốc Nòng',
    rarity: 'common',
    category: 'tempo',
    summary: 'Giảm khoảng nghỉ giữa hai phát bắn.',
    statLines: ['+14% Tốc độ bắn'],
    accentHex: '#94a3b8',
    apply: (m) => {
      m.fireRateMult *= 0.87;
    },
  },
  {
    id: 'tmp_mag',
    name: 'Băng Đạn Mở Rộng',
    rarity: 'common',
    category: 'tempo',
    summary: 'Tăng sức chứa băng đạn và tiếp tế dự trữ.',
    statLines: ['+15 Đạn/băng', '+120 Đạn dự trữ'],
    accentHex: '#94a3b8',
    instantBonus: {refillAmmo: true},
    apply: (m) => {
      m.magSizeAdd += 15;
      m.reserveAmmoAdd += 120;
    },
  },
  {
    id: 'tmp_reload',
    name: 'Thay Đạn Siêu Tốc',
    rarity: 'rare',
    category: 'tempo',
    summary: 'Cơ chế đẩy băng tự động khi giao tranh căng.',
    statLines: ['-30% Thời gian nạp đạn', '+10% Tốc độ bắn'],
    accentHex: '#38bdf8',
    apply: (m) => {
      m.reloadDurationMult *= 0.7;
      m.fireRateMult *= 0.91;
    },
  },
  {
    id: 'tmp_dual_storm',
    name: 'Bão Đạn Song Súng',
    rarity: 'epic',
    category: 'tempo',
    summary: 'Nâng cấp toàn diện hình thái Cầm Hai Tay [E].',
    statLines: ['+3.5s Thời lượng [E]', '-20% Hồi chiêu [E]', '+300 Giới hạn đạn [E]'],
    accentHex: '#c084fc',
    apply: (m) => {
      m.skillDurationAddSec += 3.5;
      m.skillCooldownMult *= 0.8;
      m.skillAmmoLimitAdd += 300;
    },
  },
  {
    id: 'tmp_infinity',
    name: 'Vô Cực Đạn Đạo',
    rarity: 'legendary',
    category: 'tempo',
    summary: 'Biến Phantom II thành cơn bão hỏa lực liên thanh.',
    statLines: ['+26% Tốc độ bắn', '+30 Đạn/băng', '+250 Dự trữ', 'Hồi đầy đạn'],
    accentHex: '#fbbf24',
    instantBonus: {refillAmmo: true},
    apply: (m) => {
      m.fireRateMult *= 0.79;
      m.magSizeAdd += 30;
      m.reserveAmmoAdd += 250;
      m.reloadDurationMult *= 0.8;
    },
  },

  // ELEMENTAL / ELECTRIC
  {
    id: 'ele_capacitor',
    name: 'Tụ Điện Siêu Dẫn',
    rarity: 'rare',
    category: 'elemental',
    summary: 'Nạp cầu điện Skill [E] nhanh hơn mỗi loạt đạn.',
    statLines: ['-2 phát kích nổ Cầu điện', '+35% Sát thương nổ'],
    accentHex: '#38bdf8',
    apply: (m) => {
      m.orbShotsRequiredDelta -= 2;
      m.orbDamageMult *= 1.35;
    },
  },
  {
    id: 'ele_emp',
    name: 'Xung EMP Cực Mạnh',
    rarity: 'rare',
    category: 'elemental',
    summary: 'Liên tục khống chế Boss và quái tinh anh.',
    statLines: ['-25% Hồi chiêu EMP [C]', '+22% Tốc độ hồi Năng lượng'],
    accentHex: '#38bdf8',
    apply: (m) => {
      m.empCooldownMult *= 0.75;
      m.energyGainMult *= 1.22;
    },
  },
  {
    id: 'ele_tempest',
    name: 'Bão Sét Liên Hoàn',
    rarity: 'epic',
    category: 'elemental',
    summary: 'Phóng đại sóng điện quét sạch cả bầy quái.',
    statLines: ['+60% Sát thương Cầu điện', '+3.2m Bán kính nổ'],
    accentHex: '#c084fc',
    apply: (m) => {
      m.orbDamageMult *= 1.6;
      m.orbRadiusAdd += 3.2;
    },
  },
  {
    id: 'ele_thunder_god',
    name: 'Thần Sấm Phantom',
    rarity: 'legendary',
    category: 'elemental',
    summary: 'Mỗi đợt nổ cầu điện hủy diệt diện rộng.',
    statLines: ['+100% ST Cầu điện', '-3 phát kích nổ', '+1.5s Choáng EMP'],
    accentHex: '#fbbf24',
    apply: (m) => {
      m.orbDamageMult *= 2.0;
      m.orbShotsRequiredDelta -= 3;
      m.orbRadiusAdd += 4.0;
      m.empStaggerAddSec += 1.5;
    },
  },

  // SURVIVAL
  {
    id: 'srv_shield',
    name: 'Giáp Titan',
    rarity: 'common',
    category: 'survival',
    summary: 'Tăng dày lớp khiên năng lượng ngoài cùng.',
    statLines: ['+50,000 Giáp tối đa', 'Hồi đầy Giáp ngay'],
    accentHex: '#60a5fa',
    instantBonus: {maxShieldAdd: 50000, fillShield: true},
    apply: () => {},
  },
  {
    id: 'srv_hp',
    name: 'Tiêm Sinh Lực',
    rarity: 'common',
    category: 'survival',
    summary: 'Gia cố sinh lực tối đa để trụ qua màn Boss.',
    statLines: ['+65,000 HP tối đa', 'Hồi ngay +65,000 HP'],
    accentHex: '#4ade80',
    instantBonus: {maxHpAdd: 65000, healHp: 65000},
    apply: () => {},
  },
  {
    id: 'srv_vamp',
    name: 'Hút Máu Chiến Đấu',
    rarity: 'rare',
    category: 'survival',
    summary: 'Chuyển hóa sát thương gây ra thành sinh lực.',
    statLines: ['Hút 2.2% ST thành HP/Giáp'],
    accentHex: '#34d399',
    apply: (m) => {
      m.lifestealRatio += 0.022;
    },
  },
  {
    id: 'srv_reactive',
    name: 'Áo Giáp Phản Ứng',
    rarity: 'epic',
    category: 'survival',
    summary: 'Hấp thụ xung kích từ đạn tinh anh và địa chấn Boss.',
    statLines: ['-22% Sát thương nhận vào', '+85,000 Giáp tối đa'],
    accentHex: '#c084fc',
    instantBonus: {maxShieldAdd: 85000, fillShield: true},
    apply: (m) => {
      m.damageTakenMult *= 0.78;
    },
  },

  // UTILITY
  {
    id: 'utl_jets',
    name: 'Động Cơ Phản Lực',
    rarity: 'common',
    category: 'utility',
    summary: 'Tăng cơ động để né đạn trong phòng đấu rộng.',
    statLines: ['+18% Tốc độ chạy', '+14% Lực nhảy'],
    accentHex: '#94a3b8',
    apply: (m) => {
      m.moveSpeedMult *= 1.18;
      m.jumpMult *= 1.14;
    },
  },
  {
    id: 'utl_supply',
    name: 'Tiếp Tế Chiến Trường',
    rarity: 'rare',
    category: 'utility',
    summary: 'Bổ sung vật phẩm chiến thuật và lượt đổi thẻ.',
    statLines: ['+2 Đạn Bạo Kích [1]', '+2 Cứu Thương [2]', '+1 Giáp [3]', '+1 Đổi thẻ'],
    accentHex: '#38bdf8',
    instantBonus: {
      critChargesAdd: 2,
      medkitChargesAdd: 2,
      shieldChargesAdd: 1,
      rerollsAdd: 1,
    },
    apply: () => {},
  },
  {
    id: 'utl_rage',
    name: 'Cơn Thịnh Nộ Bất Tận',
    rarity: 'epic',
    category: 'utility',
    summary: 'Chạm Đột phá Lv.3 siêu nhanh để bùng nổ ST.',
    statLines: ['+60% Tích Nộ', '+25% ST khi Đột phá Lv.3'],
    accentHex: '#c084fc',
    apply: (m) => {
      m.rageGainMult *= 1.6;
      m.breakdown3BonusMult *= 1.25;
    },
  },
];

export interface StageWaveConfig {
  stage: number; // 1..30
  sectorName: string;
  title: string;
  isBossStage: boolean;
  bossLevel?: number;
  normalCount: number;
  droneRatio: number; // 0..1 share of normals that are drones vs troopers
  eliteCount: number;
  bruteRatio: number; // 0..1 share of elites that are brutes vs snipers
  enemyHpScale: number;
  enemyDamageScale: number;
}

export const TOTAL_STAGES = 30;

const SECTOR_NAMES = [
  'Khu Đột Phá Alpha',
  'Lò Phản Ứng Ngầm',
  'Vành Đai Điện Từ',
  'Tháp Pháo Hắc Ám',
  'Hầm Lõi Lượng Tử',
  'Đấu Trường Tối Thượng',
];

export function getStageConfig(stageNum: number): StageWaveConfig {
  const stage = Math.max(1, Math.min(TOTAL_STAGES, Math.round(stageNum)));
  const sectorIdx = Math.floor((stage - 1) / 5);
  const sectorName = SECTOR_NAMES[sectorIdx] ?? SECTOR_NAMES[SECTOR_NAMES.length - 1];
  const isBossStage = stage % 5 === 0;
  const enemyHpScale = Number((0.75 + stage * 0.22 + Math.pow(stage, 1.35) * 0.08).toFixed(2));
  const enemyDamageScale = Number((0.75 + stage * 0.1).toFixed(2));

  if (isBossStage) {
    const bossLevel = stage / 5;
    const escortNormals = bossLevel >= 3 ? Math.min(6, bossLevel + 1) : 0;
    const escortElites = bossLevel >= 4 ? Math.min(2, bossLevel - 3) : 0;
    return {
      stage,
      sectorName,
      title: `Màn ${stage} · BOSS`,
      isBossStage: true,
      bossLevel,
      normalCount: escortNormals,
      droneRatio: 0.65,
      eliteCount: escortElites,
      bruteRatio: 0.5,
      enemyHpScale,
      enemyDamageScale,
    };
  }

  const normalCount = Math.min(18, 4 + Math.floor(stage * 0.55));
  const eliteCount =
    stage === 1
      ? 0
      : stage <= 4
        ? 1
        : Math.min(6, 1 + Math.floor((stage - 2) / 5));

  const droneRatio = stage % 2 === 0 ? 0.55 : 0.4;
  const bruteRatio = stage % 3 === 0 ? 0.65 : 0.45;

  return {
    stage,
    sectorName,
    title:
      eliteCount > 0
        ? `Màn ${stage} · Quái & Tinh Anh`
        : `Màn ${stage} · Quái Thường`,
    isBossStage: false,
    normalCount,
    droneRatio,
    eliteCount,
    bruteRatio,
    enemyHpScale,
    enemyDamageScale,
  };
}

export function buildStageEnemyQueue(cfg: StageWaveConfig): EnemyKind[] {
  const queue: EnemyKind[] = [];
  const droneCount = Math.round(cfg.normalCount * cfg.droneRatio);
  const trooperCount = Math.max(0, cfg.normalCount - droneCount);
  const bruteCount = Math.round(cfg.eliteCount * cfg.bruteRatio);
  const sniperCount = Math.max(0, cfg.eliteCount - bruteCount);

  for (let i = 0; i < trooperCount; i++) queue.push('trooper');
  for (let i = 0; i < droneCount; i++) queue.push('drone');
  for (let i = 0; i < bruteCount; i++) queue.push('brute');
  for (let i = 0; i < sniperCount; i++) queue.push('sniper');

  // Interleave normals and elites smoothly
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = queue[i];
    queue[i] = queue[j];
    queue[j] = tmp;
  }
  return queue;
}

export function rollCardDraft(
  stageCleared: number,
  pickedCounts: Map<string, number>,
  count = 3,
): UpgradeCardDef[] {
  // Higher stages unlock significantly better rarities
  const wLeg = stageCleared >= 15 ? 0.14 : stageCleared >= 10 ? 0.08 : stageCleared >= 5 ? 0.05 : 0.02;
  const wEpic = stageCleared >= 10 ? 0.24 : stageCleared >= 5 ? 0.18 : 0.09;
  const wRare = 0.34;

  const picked: UpgradeCardDef[] = [];
  const usedIds = new Set<string>();

  for (let attempt = 0; attempt < 24 && picked.length < count; attempt++) {
    const r = Math.random();
    let targetRarity: CardRarity = 'common';
    if (r < wLeg) targetRarity = 'legendary';
    else if (r < wLeg + wEpic) targetRarity = 'epic';
    else if (r < wLeg + wEpic + wRare) targetRarity = 'rare';

    const pool = UPGRADE_CARDS.filter((c) => {
      if (usedIds.has(c.id)) return false;
      const owned = pickedCounts.get(c.id) ?? 0;
      if (c.rarity === 'legendary' && owned >= 2) return false;
      return c.rarity === targetRarity;
    });

    const fallbackPool = UPGRADE_CARDS.filter((c) => !usedIds.has(c.id));
    const chosenPool = pool.length > 0 ? pool : fallbackPool;
    if (chosenPool.length === 0) break;

    const card = chosenPool[Math.floor(Math.random() * chosenPool.length)];
    usedIds.add(card.id);
    picked.push(card);
  }
  return picked;
}

export interface EnemyEntityState {
  id: number;
  kind: EnemyKind;
  isElite: boolean;
  label: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  maxHp: number;
  hp: number;
  speed: number;
  radius: number;
  height: number;
  fireCooldownSec: number;
  fireIntervalSec: number;
  projectileSpeed: number;
  damage: number;
  strafeDir: number;
  hitFlashSec: number;
  staggerSec: number;
  alive: boolean;
  bobPhase: number;
}

export function createEnemyEntity(
  id: number,
  kind: EnemyKind,
  spawnX: number,
  spawnZ: number,
  cfg: StageWaveConfig,
): EnemyEntityState {
  const isElite = kind === 'brute' || kind === 'sniper';
  if (kind === 'drone') {
    const hp = Math.round(9500 * cfg.enemyHpScale);
    return {
      id,
      kind,
      isElite: false,
      label: 'Drone Cảm Tử',
      x: spawnX,
      y: 2.35,
      z: spawnZ,
      yaw: 0,
      maxHp: hp,
      hp,
      speed: 5.8,
      radius: 0.9,
      height: 1.4,
      fireCooldownSec: 1.2 + Math.random() * 1.4,
      fireIntervalSec: 2.3,
      projectileSpeed: 18,
      damage: Math.round(6200 * cfg.enemyDamageScale),
      strafeDir: Math.random() > 0.5 ? 1 : -1,
      hitFlashSec: 0,
      staggerSec: 0,
      alive: true,
      bobPhase: Math.random() * Math.PI * 2,
    };
  }
  if (kind === 'trooper') {
    const hp = Math.round(15500 * cfg.enemyHpScale);
    return {
      id,
      kind,
      isElite: false,
      label: 'Lính Cơ Khí',
      x: spawnX,
      y: 0,
      z: spawnZ,
      yaw: 0,
      maxHp: hp,
      hp,
      speed: 3.6,
      radius: 0.95,
      height: 2.4,
      fireCooldownSec: 1.0 + Math.random() * 1.6,
      fireIntervalSec: 2.1,
      projectileSpeed: 19,
      damage: Math.round(7800 * cfg.enemyDamageScale),
      strafeDir: Math.random() > 0.5 ? 1 : -1,
      hitFlashSec: 0,
      staggerSec: 0,
      alive: true,
      bobPhase: Math.random() * Math.PI * 2,
    };
  }
  if (kind === 'brute') {
    const hp = Math.round(52000 * cfg.enemyHpScale);
    return {
      id,
      kind,
      isElite: true,
      label: 'Tinh Anh · Hộ Vệ',
      x: spawnX,
      y: 0,
      z: spawnZ,
      yaw: 0,
      maxHp: hp,
      hp,
      speed: 2.8,
      radius: 1.45,
      height: 3.3,
      fireCooldownSec: 1.3 + Math.random() * 1.1,
      fireIntervalSec: 1.9,
      projectileSpeed: 16.5,
      damage: Math.round(14500 * cfg.enemyDamageScale),
      strafeDir: Math.random() > 0.5 ? 1 : -1,
      hitFlashSec: 0,
      staggerSec: 0,
      alive: true,
      bobPhase: Math.random() * Math.PI * 2,
    };
  }
  // sniper
  const hp = Math.round(34000 * cfg.enemyHpScale);
  return {
    id,
    kind: 'sniper',
    isElite: true,
    label: 'Tinh Anh · Xạ Thủ',
    x: spawnX,
    y: 0,
    z: spawnZ,
    yaw: 0,
    maxHp: hp,
    hp,
    speed: 3.2,
    radius: 1.0,
    height: 3.0,
    fireCooldownSec: 1.5 + Math.random() * 1.2,
    fireIntervalSec: 2.5,
    projectileSpeed: 28,
    damage: Math.round(16800 * cfg.enemyDamageScale),
    strafeDir: Math.random() > 0.5 ? 1 : -1,
    hitFlashSec: 0,
    staggerSec: 0,
    alive: true,
    bobPhase: Math.random() * Math.PI * 2,
  };
}

export function stepEnemyAi(
  enemy: EnemyEntityState,
  playerX: number,
  playerZ: number,
  arenaRadius: number,
  dt: number,
): boolean {
  if (!enemy.alive) return false;
  enemy.hitFlashSec = Math.max(0, enemy.hitFlashSec - dt);
  enemy.bobPhase += dt * (enemy.kind === 'drone' ? 4.4 : 5.2);

  if (enemy.staggerSec > 0) {
    enemy.staggerSec = Math.max(0, enemy.staggerSec - dt);
    return false;
  }

  const dx = playerX - enemy.x;
  const dz = playerZ - enemy.z;
  const dist = Math.hypot(dx, dz) || 1;
  enemy.yaw = Math.atan2(dx, dz);

  const preferredDist =
    enemy.kind === 'sniper'
      ? 24
      : enemy.kind === 'brute'
        ? 11
        : enemy.kind === 'drone'
          ? 14
          : 16;

  let moveX = 0;
  let moveZ = 0;
  if (dist > preferredDist + 2.5) {
    moveX += dx / dist;
    moveZ += dz / dist;
  } else if (dist < preferredDist - 3.0) {
    moveX -= (dx / dist) * 0.7;
    moveZ -= (dz / dist) * 0.7;
  }

  // Lateral flanking strafe
  moveX += (-dz / dist) * 0.6 * enemy.strafeDir;
  moveZ += (dx / dist) * 0.6 * enemy.strafeDir;
  const mag = Math.hypot(moveX, moveZ) || 1;
  enemy.x += (moveX / mag) * enemy.speed * dt;
  enemy.z += (moveZ / mag) * enemy.speed * dt;

  // Keep inside arena bounds
  const maxR = arenaRadius - 2.4;
  const rCenter = Math.hypot(enemy.x, enemy.z);
  if (rCenter > maxR && rCenter > 1e-4) {
    enemy.x *= maxR / rCenter;
    enemy.z *= maxR / rCenter;
    enemy.strafeDir *= -1;
  }

  enemy.fireCooldownSec -= dt;
  if (enemy.fireCooldownSec <= 0) {
    enemy.fireCooldownSec = enemy.fireIntervalSec + (Math.random() - 0.5) * 0.4;
    return true;
  }
  return false;
}
