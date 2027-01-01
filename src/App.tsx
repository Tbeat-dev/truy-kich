/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useEffect, useRef, useState} from 'react';
import {Crosshair, SlidersHorizontal} from 'lucide-react';
import {FpsRangeView} from './components/FpsRangeView';
import {PHANTOM_SMG2_VERIFIED} from './game/weapons/phantomSmg2';
import {getPhantomAssetManifest} from './game/weapons/phantomAssetManifest';
import {FpsRangeEngine} from './game/range/FpsRangeEngine';

type AppScreen = 'home' | 'range' | 'range_tuning';

export default function App() {
  const [screen, setScreen] = useState<AppScreen>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return 'range';
    }
    return 'home';
  });

  if (screen === 'range' || screen === 'range_tuning') {
    return (
      <FpsRangeView
        onBackToHome={() => setScreen('home')}
        initialShowTuning={screen === 'range_tuning'}
      />
    );
  }

  return (
    <HomeLauncher
      onEnterRange={() => setScreen('range')}
      onOpenTuning={() => setScreen('range_tuning')}
    />
  );
}

interface HomeLauncherProps {
  onEnterRange: () => void;
  onOpenTuning: () => void;
}

function HomeLauncher({onEnterRange, onOpenTuning}: HomeLauncherProps) {
  const bgMountRef = useRef<HTMLDivElement | null>(null);
  const manifest = getPhantomAssetManifest();

  useEffect(() => {
    document.body.dataset.state = 'title';
    const el = bgMountRef.current;
    if (!el) return;

    const previewEngine = new FpsRangeEngine(el, () => {}, 'title');
    return () => {
      previewEngine.dispose();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onEnterRange();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onEnterRange]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#14181e]">
      {/* Live 3D sunlit firing range camera backdrop */}
      <div ref={bgMountRef} className="absolute inset-0 w-full h-full" />

      {/* Measured contrast scrim (no backdrop-filter over WebGL) */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(95deg, rgba(16,19,24,0.88) 0%, rgba(16,19,24,0.62) 44%, rgba(16,19,24,0.16) 100%)',
        }}
      />

      {/* Foreground Title & Entry Shell */}
      <main className="relative z-10 h-full flex flex-col justify-between px-8 py-9 sm:px-14 sm:py-12 max-w-[680px]">
        {/* Top subtle brand wordmark */}
        <div className="text-sm font-semibold tracking-wider text-[#e8962e]">
          Phòng Thử Nghiệm Vũ Khí
        </div>

        {/* Focal lockup + concise verified stats + primary CTA */}
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            {/* Custom inline SVG emblem + title */}
            <div className="flex items-center gap-3">
              <svg
                width="38"
                height="38"
                viewBox="0 0 38 38"
                fill="none"
                aria-hidden="true"
              >
                <rect
                  x="2"
                  y="2"
                  width="34"
                  height="34"
                  rx="4"
                  fill="#171b22"
                  stroke="#e8962e"
                  strokeWidth="2"
                />
                <circle cx="19" cy="19" r="8" stroke="#f1efe9" strokeWidth="1.75" />
                <line x1="19" y1="6" x2="19" y2="12" stroke="#e8962e" strokeWidth="2" />
                <line x1="19" y1="26" x2="19" y2="32" stroke="#e8962e" strokeWidth="2" />
                <line x1="6" y1="19" x2="12" y2="19" stroke="#e8962e" strokeWidth="2" />
                <line x1="26" y1="19" x2="32" y2="19" stroke="#e8962e" strokeWidth="2" />
              </svg>
              <h1
                className="text-4xl sm:text-5xl font-bold tracking-tight text-[#f1efe9]"
                style={{fontFamily: 'var(--font-display)', textWrap: 'balance'}}
              >
                Phantom II
              </h1>
            </div>

            <p className="text-[15px] leading-relaxed text-[#d4d8de] max-w-[52ch]">
              Trường bắn thử nghiệm góc nhìn thứ nhất 3D tích hợp module hành vi{' '}
              <span className="font-mono text-[13px] text-[#f1efe9]">phantomSmg2.ts</span>{' '}
              và bộ nạp OBJ/texture cho gói{' '}
              <span className="font-mono text-[13px] text-[#f1efe9]">
                phantom_smg2_clone
              </span>
              .
            </p>
          </div>

          {/* Unboxed verified specs strip (zero pill discipline) */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[#e7e4dc] border-y border-white/15 py-3.5">
            <span className="font-mono tabular-nums">
              <strong className="text-[#f1efe9] font-semibold">
                {PHANTOM_SMG2_VERIFIED.magazineSize}
              </strong>{' '}
              đạn/băng
            </span>
            <span className="text-white/25" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums">
              <strong className="text-[#f1efe9] font-semibold">
                {PHANTOM_SMG2_VERIFIED.reserveAmmo}
              </strong>{' '}
              dự trữ
            </span>
            <span className="text-white/25" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums">
              <strong className="text-[#f1efe9] font-semibold">
                {PHANTOM_SMG2_VERIFIED.fireIntervalMs} ms
              </strong>{' '}
              nhịp bắn
            </span>
          </div>

          {/* Asset status note */}
          <p className="text-xs leading-relaxed text-[#c6ccd4] max-w-[54ch]">
            {manifest.available
              ? `Đã phát hiện gói ${manifest.relativeDir} (${manifest.objFiles.length} OBJ, ${manifest.textureFiles.length} PNG, ${manifest.jsonFiles.length} JSON) — tự động đọc inventory.json và gắn texture trực tiếp.`
              : `Chưa có thư mục ${manifest.relativeDir} trong project — đang dùng model SMG II procedural và cho phép nạp file OBJ/texture trực tiếp trong trường bắn.`}
          </p>

          {/* Primary actions (<= 2) */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              data-start="true"
              onClick={onEnterRange}
              className="flex items-center gap-2 py-3 px-6 rounded bg-[#e8962e] text-[#111418] text-sm font-semibold hover:bg-[#f0a542] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Crosshair className="w-4 h-4" />
              <span>Vào trường thử nghiệm</span>
            </button>
            <button
              type="button"
              onClick={onOpenTuning}
              className="flex items-center gap-2 py-3 px-5 rounded border border-white/20 text-[#f1efe9] text-sm font-medium hover:border-[#e8962e] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              style={{backgroundColor: 'rgba(17, 20, 24, 0.5)'}}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Thông số & nạp asset</span>
            </button>
          </div>
        </div>

        {/* Quiet bottom control hint */}
        <div className="text-xs text-[#c7ccd4]">
          WASD di chuyển · Chuột xoay · Trái/F bắn · Phải ngắm · R nạp · B đổi mode · Q/E skill · Tab thông số
        </div>
      </main>
    </div>
  );
}
