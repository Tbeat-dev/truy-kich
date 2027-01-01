export interface PhantomAssetManifest {
  available: boolean;
  basePath: string;
  relativeDir: string;
  files: string[];
  objFiles: string[];
  mtlFiles: string[];
  textureFiles: string[];
  audioFiles: string[];
  jsonFiles: string[];
  hasInventoryJson: boolean;
  hasWeaponJson: boolean;
}

declare global {
  const __PHANTOM_ASSET_MANIFEST__: PhantomAssetManifest | undefined;
}

export const PHANTOM_PACK_RELATIVE_DIR = 'public/assets/weapon/phantom_smg2_clone';
export const PHANTOM_PACK_SUBPATH = 'assets/weapon/phantom_smg2_clone';

export const DEFAULT_EMPTY_MANIFEST: PhantomAssetManifest = {
  available: false,
  basePath: `/${PHANTOM_PACK_SUBPATH}`,
  relativeDir: PHANTOM_PACK_RELATIVE_DIR,
  files: [],
  objFiles: [],
  mtlFiles: [],
  textureFiles: [],
  audioFiles: [],
  jsonFiles: [],
  hasInventoryJson: false,
  hasWeaponJson: false,
};

/**
 * Resolve a relative asset path inside `public/` against Vite's configured `BASE_URL`.
 */
export function resolvePublicAssetUrl(relPath: string): string {
  const cleanRel = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const baseEnv =
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as {env?: {BASE_URL?: string}}).env?.BASE_URL) ||
    '/';
  const normalizedBase = baseEnv.endsWith('/') ? baseEnv : `${baseEnv}/`;
  return `${normalizedBase}${cleanRel}`;
}

export function getPhantomAssetManifest(): PhantomAssetManifest {
  if (typeof __PHANTOM_ASSET_MANIFEST__ !== 'undefined' && __PHANTOM_ASSET_MANIFEST__) {
    return __PHANTOM_ASSET_MANIFEST__;
  }
  return DEFAULT_EMPTY_MANIFEST;
}
