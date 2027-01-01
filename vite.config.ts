import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function scanPhantomAssetPack() {
  const relBase = 'public/assets/weapon/phantom_smg2_clone';
  const absBase = path.resolve(__dirname, relBase);
  const publicBase = '/assets/weapon/phantom_smg2_clone';
  if (!fs.existsSync(absBase)) {
    return {
      available: false,
      basePath: publicBase,
      relativeDir: relBase,
      files: [] as string[],
      objFiles: [] as string[],
      mtlFiles: [] as string[],
      textureFiles: [] as string[],
      audioFiles: [] as string[],
      jsonFiles: [] as string[],
      hasInventoryJson: false,
      hasWeaponJson: false,
    };
  }

  const collected: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        const rel = path.relative(absBase, full).split(path.sep).join('/');
        collected.push(rel);
      }
    }
  };
  walk(absBase);
  collected.sort();

  const lower = (f: string) => f.toLowerCase();
  return {
    available: collected.length > 0,
    basePath: publicBase,
    relativeDir: relBase,
    files: collected,
    objFiles: collected.filter((f) => lower(f).endsWith('.obj')),
    mtlFiles: collected.filter((f) => lower(f).endsWith('.mtl')),
    textureFiles: collected.filter((f) =>
      /\.(png|jpg|jpeg|webp|bmp)$/i.test(f),
    ),
    audioFiles: collected.filter((f) =>
      /\.(wav|ogg|mp3|m4a)$/i.test(f),
    ),
    jsonFiles: collected.filter((f) => lower(f).endsWith('.json')),
    hasInventoryJson: collected.some((f) => lower(f).endsWith('inventory.json')),
    hasWeaponJson: collected.some((f) => lower(f).endsWith('weapon.json')),
  };
}

export default defineConfig(() => {
  const phantomManifest = scanPhantomAssetPack();
  return {
    define: {
      __PHANTOM_ASSET_MANIFEST__: JSON.stringify(phantomManifest),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react', 'three'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
