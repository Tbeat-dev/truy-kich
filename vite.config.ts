import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';

const PHANTOM_PACK_SUBPATH = 'assets/weapon/phantom_smg2_clone';
const PHANTOM_PACK_RELATIVE_DIR = `public/${PHANTOM_PACK_SUBPATH}`;

function walkFiles(dir: string, baseDir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, baseDir, out);
    } else if (entry.isFile()) {
      out.push(path.relative(baseDir, full).replace(/\\/g, '/'));
    }
  }
  return out;
}

function buildPhantomAssetManifest() {
  const packDir = path.resolve(process.cwd(), PHANTOM_PACK_RELATIVE_DIR);
  const files = walkFiles(packDir, packDir).sort();
  const byExt = (exts: string[]) =>
    files.filter((f) => exts.some((e) => f.toLowerCase().endsWith(e)));

  return {
    available: files.length > 0,
    basePath: `/${PHANTOM_PACK_SUBPATH}`,
    relativeDir: PHANTOM_PACK_RELATIVE_DIR,
    files,
    objFiles: byExt(['.obj']),
    mtlFiles: byExt(['.mtl']),
    textureFiles: byExt(['.png', '.jpg', '.jpeg', '.webp']),
    audioFiles: byExt(['.wav', '.ogg', '.mp3']),
    jsonFiles: byExt(['.json']),
    hasInventoryJson: files.some((f) => f.toLowerCase() === 'inventory.json'),
    hasWeaponJson: files.some((f) => f.toLowerCase() === 'weapon.json'),
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __PHANTOM_ASSET_MANIFEST__: JSON.stringify(buildPhantomAssetManifest()),
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
});
