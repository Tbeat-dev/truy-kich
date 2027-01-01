export interface ParticleLineLinkEntry {
  lineLinkType: string;
  effectName: string;
  isForecast: boolean;
  forecastType?: string;
}

export interface ParticleEventEntry {
  eventId: string;
  effectName: string;
}

export interface ParticleStatusEntry {
  playerStatus: string;
  effectName: string;
}

export interface ParticleMoveEntityEntry {
  moveEntityName: string;
  effectName: string;
}

export interface EffectPrefabEntry {
  name: string;
  url: string;
  isUnityPrefab: boolean;
}

export interface RelativeEffectEntry {
  slot: string;
  effectName: string;
  isUnityPrefab: boolean;
}

export interface SoundConfigEntry {
  eventId: string;
  url: string;
  volume: number;
  loop: boolean;
}

export interface ParticleLogicRule {
  name: string;
  supportsView: boolean;
  requiresRightFiring: boolean;
  usesEffectLevelBit: boolean;
}

export interface ParsedVfxConfigs {
  lineLinkEffects: ParticleLineLinkEntry[];
  lineLinkStartEffects: Array<{lineLinkType: string; effectName: string}>;
  moveEntityEffects: ParticleMoveEntityEntry[];
  eventEffects: ParticleEventEntry[];
  playerStatusEffects: ParticleStatusEntry[];
  effectPrefabs: EffectPrefabEntry[];
  relativeEffects: RelativeEffectEntry[];
  skinTextures: Array<{name: string; index: number}>;
  logicRules: ParticleLogicRule[];
  soundConfigs: SoundConfigEntry[];
}

export type VfxSpriteRole =
  | 'muzzleFlash'
  | 'tracerArc'
  | 'gunAuraNormal'
  | 'gunAuraBlue'
  | 'softGlow'
  | 'hitBurst'
  | 'shockwave'
  | 'electricOrb'
  | 'spark';

export interface VfxSpriteDefinition {
  role: VfxSpriteRole;
  fileName: string;
  cols: number;
  rows: number;
  blending: 'additive' | 'normal';
  label: string;
}

export const PHANTOM_VFX_CONFIG_FILES = {
  particleEffectConfig: 'weapon__phantom_smg2__0752__particleEffectConfig.txt',
  effectConfig: 'weapon__phantom_smg2__0766__effectConfig.txt',
  particleRelative: 'weapon__phantom_smg2__0074__particle_relative.txt',
  particleLogic: 'weapon__phantom_smg2__0489__particle_logic.txt',
  soundConfig: 'weapon__phantom_smg2__0771__soundconfig.txt',
} as const;

export const PHANTOM_VFX_SPRITE_DEFS: readonly VfxSpriteDefinition[] = [
  {
    role: 'muzzleFlash',
    fileName: 'weapon__phantom_smg2__0091__fire_7_4.png',
    cols: 2,
    rows: 2,
    blending: 'additive',
    label: 'Muzzle flash (fire_7_4.png)',
  },
  {
    role: 'tracerArc',
    fileName: 'weapon__phantom_smg2__0009__TX_SD_401_3.png',
    cols: 1,
    rows: 4,
    blending: 'additive',
    label: 'Tia điện / tracer (TX_SD_401_3.png)',
  },
  {
    role: 'gunAuraNormal',
    fileName: 'weapon__phantom_smg2__0081__TX_XL_SD_004_7.png',
    cols: 1,
    rows: 4,
    blending: 'normal',
    label: 'Sét hồng/đỏ súng trái (TX_XL_SD_004_7.png)',
  },
  {
    role: 'gunAuraBlue',
    fileName: 'weapon__phantom_smg2__0339__TX_XL_SD_001_8.png',
    cols: 1,
    rows: 4,
    blending: 'normal',
    label: 'Sét xanh/tím súng phải (TX_XL_SD_001_8.png)',
  },
  {
    role: 'softGlow',
    fileName: 'weapon__phantom_smg2__0030__H_glow_29_2.png',
    cols: 1,
    rows: 1,
    blending: 'additive',
    label: 'Quầng sáng hào quang (H_glow_29_2.png)',
  },
  {
    role: 'hitBurst',
    fileName: 'weapon__phantom_smg2__0040__leidian015_1.png',
    cols: 2,
    rows: 2,
    blending: 'normal',
    label: 'Tia sét trúng đích (leidian015_1.png)',
  },
  {
    role: 'shockwave',
    fileName: 'weapon__phantom_smg2__0065__H_kuosan_012_10.png',
    cols: 1,
    rows: 1,
    blending: 'additive',
    label: 'Sóng xung kích nổ/skill (H_kuosan_012_10.png)',
  },
  {
    role: 'electricOrb',
    fileName: 'weapon__phantom_smg2__0026__glow_57_11.png',
    cols: 1,
    rows: 1,
    blending: 'normal',
    label: 'Cầu điện phụ (glow_57_11.png)',
  },
  {
    role: 'spark',
    fileName: 'weapon__phantom_smg2__0152__lizi008_6.png',
    cols: 1,
    rows: 1,
    blending: 'additive',
    label: 'Tia lửa va chạm (lizi008_6.png)',
  },
];

function readXmlAttrs(tagBody: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([A-Za-z_][\w:-]*)\s*=\s*"([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(tagBody)) !== null) {
    attrs[m[1]] = m[2];
  }
  return attrs;
}

export function parseParticleEffectConfigXml(xml: string): Pick<
  ParsedVfxConfigs,
  | 'lineLinkEffects'
  | 'lineLinkStartEffects'
  | 'moveEntityEffects'
  | 'eventEffects'
  | 'playerStatusEffects'
> {
  const lineLinkEffects: ParticleLineLinkEntry[] = [];
  const lineLinkStartEffects: Array<{lineLinkType: string; effectName: string}> = [];
  const moveEntityEffects: ParticleMoveEntityEntry[] = [];
  const eventEffects: ParticleEventEntry[] = [];
  const playerStatusEffects: ParticleStatusEntry[] = [];

  const tagRe = /<(lineLinkEffect|lineLinkStartEffect|moveEntityEffect|eventEffect|playerStatusEffect)\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(xml)) !== null) {
    const tag = m[1];
    const attrs = readXmlAttrs(m[2]);
    if (tag === 'lineLinkEffect' && attrs.effectName) {
      lineLinkEffects.push({
        lineLinkType: attrs.lineLinkType ?? '',
        effectName: attrs.effectName,
        isForecast: attrs.isForecast === 'true',
        forecastType: attrs.forecastType,
      });
    } else if (tag === 'lineLinkStartEffect' && attrs.effectName) {
      lineLinkStartEffects.push({
        lineLinkType: attrs.lineLinkType ?? '',
        effectName: attrs.effectName,
      });
    } else if (tag === 'moveEntityEffect' && attrs.moveEntityName && attrs.effectName) {
      moveEntityEffects.push({
        moveEntityName: attrs.moveEntityName,
        effectName: attrs.effectName,
      });
    } else if (tag === 'eventEffect' && attrs.eventId && attrs.effectName) {
      eventEffects.push({
        eventId: attrs.eventId,
        effectName: attrs.effectName,
      });
    } else if (tag === 'playerStatusEffect' && attrs.playerStatus && attrs.effectName) {
      playerStatusEffects.push({
        playerStatus: attrs.playerStatus,
        effectName: attrs.effectName,
      });
    }
  }

  return {
    lineLinkEffects,
    lineLinkStartEffects,
    moveEntityEffects,
    eventEffects,
    playerStatusEffects,
  };
}

export function parseEffectConfigXml(xml: string): EffectPrefabEntry[] {
  const entries: EffectPrefabEntry[] = [];
  const re = /<EffectParticle\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const attrs = readXmlAttrs(m[1]);
    if (attrs.name && attrs.url) {
      entries.push({
        name: attrs.name,
        url: attrs.url,
        isUnityPrefab: /\.uf3d$/i.test(attrs.url),
      });
    }
  }
  return entries;
}

export function parseParticleRelativeXml(xml: string): {
  relativeEffects: RelativeEffectEntry[];
  skinTextures: Array<{name: string; index: number}>;
} {
  const relativeEffects: RelativeEffectEntry[] = [];
  const skinTextures: Array<{name: string; index: number}> = [];

  const slotRe = /<(weapon_[\w]+)>([\s\S]*?)<\/\1>/g;
  let sm: RegExpExecArray | null;
  while ((sm = slotRe.exec(xml)) !== null) {
    const slot = sm[1];
    const inner = sm[2];
    const effRe = /<particleeffect\b([^>]*?)\/?>/g;
    let em: RegExpExecArray | null;
    while ((em = effRe.exec(inner)) !== null) {
      const attrs = readXmlAttrs(em[1]);
      if (attrs.name) {
        relativeEffects.push({
          slot,
          effectName: attrs.name,
          isUnityPrefab: /\.uf3d$/i.test(attrs.name),
        });
      }
    }
  }

  const texRe = /<effectTexture\b([^>]*?)\/?>/g;
  let tm: RegExpExecArray | null;
  while ((tm = texRe.exec(xml)) !== null) {
    const attrs = readXmlAttrs(tm[1]);
    if (attrs.name) {
      skinTextures.push({
        name: attrs.name,
        index: Number(attrs.index ?? '0') || 0,
      });
    }
  }

  return {relativeEffects, skinTextures};
}

export function parseParticleLogicXml(xml: string): ParticleLogicRule[] {
  const rules: ParticleLogicRule[] = [];
  const blockRe = /<logic>([\s\S]*?)<\/logic>/g;
  let bm: RegExpExecArray | null;
  while ((bm = blockRe.exec(xml)) !== null) {
    const body = bm[1];
    const titleMatch = /<ParticleTitleNode\b([^>]*?)\/?>/.exec(body);
    if (!titleMatch) continue;
    const attrs = readXmlAttrs(titleMatch[1]);
    if (!attrs.Name) continue;
    rules.push({
      name: attrs.Name,
      supportsView: /type="View"/.test(body),
      requiresRightFiring: /method="IsRightFiring"/.test(body),
      usesEffectLevelBit: /DataProvider="EffectLevel"/.test(body),
    });
  }
  return rules;
}

export function parseSoundConfigXml(xml: string): SoundConfigEntry[] {
  const entries: SoundConfigEntry[] = [];
  const re = /<config\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const attrs = readXmlAttrs(m[1]);
    if (attrs.eventId && attrs.url) {
      entries.push({
        eventId: attrs.eventId,
        url: attrs.url,
        volume: Number(attrs.vol ?? '1') || 1,
        loop: attrs.loop === '1',
      });
    }
  }
  return entries;
}

export function buildEmptyParsedVfxConfigs(): ParsedVfxConfigs {
  return {
    lineLinkEffects: [],
    lineLinkStartEffects: [],
    moveEntityEffects: [],
    eventEffects: [],
    playerStatusEffects: [],
    effectPrefabs: [],
    relativeEffects: [],
    skinTextures: [],
    logicRules: [],
    soundConfigs: [],
  };
}

export function countMissingSoundClips(
  soundConfigs: SoundConfigEntry[],
  availableAudioFiles: string[],
): SoundConfigEntry[] {
  const lowerFiles = availableAudioFiles.map((f) => f.toLowerCase());
  return soundConfigs.filter((cfg) => {
    const baseName = cfg.url.split('/').pop()?.toLowerCase().replace(/\.\./g, '.') ?? '';
    const exactBase = cfg.url.split('/').pop()?.toLowerCase() ?? '';
    return !lowerFiles.some(
      (f) => f.endsWith(exactBase) || (baseName.length > 0 && f.endsWith(baseName)),
    );
  });
}
