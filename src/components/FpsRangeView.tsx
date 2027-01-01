import React, {useEffect, useRef, useState} from 'react';
import {
  ArrowLeft,
  FolderOpen,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  DEFAULT_PHANTOM_PROTOTYPE_CONFIG,
  PHANTOM_SMG2_VERIFIED,
  PhantomPrototypeConfig,
} from '../game/weapons/phantomSmg2';
import {getPhantomAssetManifest} from '../game/weapons/phantomAssetManifest';
import {createInitialUnityParticleStatus} from '../game/weapons/unityParticlePlayer';
import {FpsRangeEngine, HudSnapshot} from '../game/range/FpsRangeEngine';

interface FpsRangeViewProps {
  onBackToHome: () => void;
  initialShowTuning?: boolean;
}

const INITIAL_HUD: HudSnapshot = {
  ammoInMag: PHANTOM_SMG2_VERIFIED.magazineSize,
  magazineSize: PHANTOM_SMG2_VERIFIED.magazineSize,
  reserveAmmo: PHANTOM_SMG2_VERIFIED.reserveAmmo,
  fireMode: 'auto',
  effectiveIntervalMs: PHANTOM_SMG2_VERIFIED.fireIntervalMs,
  isReloading: false,
  reloadProgress: 0,
  skillActive: false,
  skillRemainingSec: 0,
  skillCooldownSec: 0,
  isAiming: false,
  spreadPx: 10,
  pointerLocked: false,
  muted: false,
  stats: {
    shotsFired: 0,
    shotsHit: 0,
    headshots: 0,
    targetsEliminated: 0,
    totalDamage: 0,
    score: 0,
  },
  accuracyPct: 0,
  hitMarkerKind: 'none',
  lastEventLabel: 'Sẵn sàng',
  assetSource: 'procedural',
  assetStatus: 'idle',
  assetError: null,
  assetPackInfo: null,
  vfxStatus: {
    mode: 'loading',
    reconstructedLabel: 'Tái dựng (procedural + PNG gốc)',
    configsLoaded: [],
    parsedEffectCount: 0,
    uf3dPrefabCount: 0,
    missingAudioEventIds: [],
    spritesLoaded: 0,
    spritesTotal: 9,
    loadedSpriteLabels: [],
    warnings: [],
    counters: {
      muzzleTracers: 0,
      leftMuzzleTracers: 0,
      hitBursts: 0,
      electricOrbsLaunched: 0,
      electricOrbsExploded: 0,
      skillBursts: 0,
      reloads: 0,
      modeSwitches: 0,
    },
    effects: [],
    orbCooldownRemainingSec: 0,
    activeOrbs: 0,
    unityRuntime: createInitialUnityParticleStatus(),
  },
  dualWieldActive: false,
  hasLeftMesh: false,
  playerX: 0,
  playerZ: 1.6,
};

export function FpsRangeView({onBackToHome, initialShowTuning = false}: FpsRangeViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FpsRangeEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [paused, setPaused] = useState(false);
  const [tuningOpen, setTuningOpen] = useState(initialShowTuning);
  const [config, setConfig] = useState<PhantomPrototypeConfig>({
    ...DEFAULT_PHANTOM_PROTOTYPE_CONFIG,
  });
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const manifest = getPhantomAssetManifest();

  useEffect(() => {
    document.body.dataset.state = paused || tuningOpen ? 'paused' : 'playing';
  }, [paused, tuningOpen]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    document.body.dataset.state = 'playing';

    const engine = new FpsRangeEngine(
      el,
      (snap) => {
        setHud(snap);
      },
      'playing',
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setMode(paused || tuningOpen ? 'paused' : 'playing');
  }, [paused, tuningOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        if (tuningOpen) {
          setTuningOpen(false);
        } else {
          setPaused((prev) => !prev);
        }
      } else if (e.code === 'Tab') {
        e.preventDefault();
        setTuningOpen((prev) => !prev);
        setPaused(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tuningOpen]);

  const updateConfigField = <K extends keyof PhantomPrototypeConfig>(
    key: K,
    val: PhantomPrototypeConfig[K],
  ) => {
    setConfig((prev) => {
      const next = {...prev, [key]: val};
      engineRef.current?.setPrototypeConfig({[key]: val});
      return next;
    });
  };

  const handleResetConfig = () => {
    const fresh = {...DEFAULT_PHANTOM_PROTOTYPE_CONFIG};
    setConfig(fresh);
    engineRef.current?.resetPrototypeConfig();
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !engineRef.current) return;
    setImportError(null);
    setImporting(true);
    try {
      await engineRef.current.importLocalAssetFiles(files);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Không nạp được gói file đã chọn.',
      );
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const spread = Math.max(4, Math.min(34, hud.spreadPx));
  const hitColor =
    hud.hitMarkerKind === 'kill'
      ? '#f97316'
      : hud.hitMarkerKind === 'head'
        ? '#facc15'
        : '#f1efe9';

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#111418]">
      {/* Isolated WebGL canvas mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Center Dynamic Reticle (pointer-events-none) */}
      {!paused && !tuningOpen && (
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none z-10"
          aria-hidden="true"
        >
          {/* Center dot with crisp dark ring */}
          <div
            className="absolute w-1.5 h-1.5 rounded-full -translate-x-1/2 -translate-y-1/2"
            style={{
              backgroundColor: hud.skillActive ? '#5ff6ff' : '#ff9f2e',
              boxShadow: '0 0 0 1px rgba(10,12,16,0.92)',
            }}
          />
          {/* 4 reticle ticks with dark outline for daylight contrast */}
          <div
            className="absolute w-[2px] h-2.5 -translate-x-1/2"
            style={{
              bottom: `${spread}px`,
              backgroundColor: '#f8fafc',
              boxShadow: '0 0 0 1px rgba(10,12,16,0.88)',
            }}
          />
          <div
            className="absolute w-[2px] h-2.5 -translate-x-1/2"
            style={{
              top: `${spread}px`,
              backgroundColor: '#f8fafc',
              boxShadow: '0 0 0 1px rgba(10,12,16,0.88)',
            }}
          />
          <div
            className="absolute h-[2px] w-2.5 -translate-y-1/2"
            style={{
              right: `${spread}px`,
              backgroundColor: '#f8fafc',
              boxShadow: '0 0 0 1px rgba(10,12,16,0.88)',
            }}
          />
          <div
            className="absolute h-[2px] w-2.5 -translate-y-1/2"
            style={{
              left: `${spread}px`,
              backgroundColor: '#f8fafc',
              boxShadow: '0 0 0 1px rgba(10,12,16,0.88)',
            }}
          />

          {/* Hit marker */}
          {hud.hitMarkerKind !== 'none' && (
            <svg
              width="32"
              height="32"
              viewBox="0 0 32 32"
              className="absolute -translate-x-1/2 -translate-y-1/2"
            >
              <path
                d="M7 7 L12 12 M25 7 L20 12 M7 25 L12 20 M25 25 L20 20"
                stroke={hitColor}
                strokeWidth="2.5"
                strokeLinecap="square"
              />
            </svg>
          )}
        </div>
      )}

      {/* Perimeter HUD Wrapper (no backdrop-filter over WebGL!) */}
      <div className="fixed inset-0 pointer-events-none z-20 flex flex-col justify-between p-4 sm:p-5">
        {/* Top Row: Compact Range Score (Left) + Utility Icon Controls (Right) */}
        <div className="flex items-start justify-between gap-4">
          <div
            className="px-3.5 py-2 rounded border border-white/15 flex flex-col gap-0.5 min-w-[230px]"
            style={{backgroundColor: 'rgba(17, 20, 24, 0.86)'}}
          >
            <div className="flex items-baseline gap-2.5">
              <span
                className="text-2xl font-bold tracking-tight text-[#f1efe9] tabular-nums leading-none"
                style={{fontFamily: 'var(--font-display)'}}
                data-testid="range-score"
              >
                {hud.stats.score}
              </span>
              <span className="text-xs text-[#d6d1c6]">
                ĐIỂM · {hud.stats.targetsEliminated} hạ · {hud.accuracyPct}% trúng
              </span>
            </div>
            <div className="text-[11px] text-[#aeb6c2] truncate max-w-[340px]">
              {hud.lastEventLabel}
            </div>
          </div>

          <div className="flex items-center gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={() => {
                setTuningOpen((v) => !v);
                setPaused(false);
              }}
              tabIndex={-1}
              aria-label="Mở thông số prototype và tài nguyên"
              className="flex items-center gap-1.5 h-9 px-3 rounded border border-white/15 text-xs font-medium text-[#f1efe9] hover:border-[#e8962e] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              style={{backgroundColor: 'rgba(17, 20, 24, 0.86)'}}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Thông số [Tab]</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                engineRef.current?.resetRange();
              }}
              tabIndex={-1}
              aria-label="Đặt lại mục tiêu và đạn"
              title="Đặt lại mục tiêu & đạn [T]"
              className="flex items-center justify-center w-9 h-9 rounded border border-white/15 text-[#f1efe9] hover:border-[#e8962e] transition-colors cursor-pointer"
              style={{backgroundColor: 'rgba(17, 20, 24, 0.86)'}}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                engineRef.current?.toggleMute();
              }}
              tabIndex={-1}
              aria-label={hud.muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
              title="Âm thanh [M]"
              className="flex items-center justify-center w-9 h-9 rounded border border-white/15 text-[#f1efe9] hover:border-[#e8962e] transition-colors cursor-pointer"
              style={{backgroundColor: 'rgba(17, 20, 24, 0.86)'}}
            >
              {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                setPaused((v) => !v);
                setTuningOpen(false);
              }}
              tabIndex={-1}
              aria-label="Tạm dừng trường thử nghiệm"
              title="Tạm dừng [Esc]"
              className="flex items-center justify-center w-9 h-9 rounded border border-white/15 text-[#f1efe9] hover:border-[#e8962e] transition-colors cursor-pointer"
              style={{backgroundColor: 'rgba(17, 20, 24, 0.86)'}}
            >
              {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onBackToHome}
              tabIndex={-1}
              aria-label="Quay lại màn hình chính"
              className="flex items-center gap-1.5 h-9 px-3 rounded border border-white/15 text-xs font-medium text-[#f1efe9] hover:border-[#e8962e] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              style={{backgroundColor: 'rgba(17, 20, 24, 0.86)'}}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Quay lại</span>
            </button>
          </div>
        </div>

        {/* Bottom Row: Mode & Skill (Left) + Ammo (Right) — keeps center clear for gun & floor */}
        <div className="flex items-end justify-between gap-4">
          {/* Bottom-left: Weapon Identity, Fire Mode, Skill & Key hints */}
          <div
            className="px-3.5 py-2.5 rounded border border-white/15 flex flex-col gap-1.5 min-w-[235px]"
            style={{backgroundColor: 'rgba(17, 20, 24, 0.86)'}}
          >
            <div className="flex items-baseline justify-between gap-4">
              <span
                className="text-sm font-semibold tracking-wide text-[#f1efe9]"
                style={{fontFamily: 'var(--font-display)'}}
              >
                PHANTOM II
              </span>
              <span className="text-[11px] font-mono tabular-nums text-[#e8962e]">
                {hud.effectiveIntervalMs} ms
              </span>
            </div>

            <div className="flex items-center gap-3 text-xs text-[#d0d5dc]">
              <span>
                Chế độ:{' '}
                <strong className="text-[#f1efe9] font-medium">
                  {hud.fireMode === 'auto' ? 'Auto' : 'Burst 3'}
                </strong>{' '}
                [B]
              </span>
              <span aria-hidden="true">·</span>
              <span
                style={{
                  color: hud.skillActive
                    ? '#5ff6ff'
                    : hud.skillCooldownSec > 0
                      ? '#9aa3af'
                      : '#e8962e',
                }}
              >
                {hud.skillActive
                  ? `Dual Wield ${hud.skillRemainingSec.toFixed(1)}s`
                  : hud.skillCooldownSec > 0
                    ? `Hồi ${hud.skillCooldownSec.toFixed(1)}s`
                    : 'Skill [E] · Dual'}
              </span>
            </div>

            <div className="flex items-center gap-3 text-[11px] text-[#d0d5dc]">
              <span
                style={{
                  color: hud.vfxStatus.orbCooldownRemainingSec > 0 ? '#9aa3af' : '#5ff6ff',
                }}
              >
                {hud.vfxStatus.orbCooldownRemainingSec > 0
                  ? `Cầu điện hồi ${hud.vfxStatus.orbCooldownRemainingSec.toFixed(1)}s`
                  : 'Cầu điện [V]'}
              </span>
              <span aria-hidden="true">·</span>
              <span className={hud.dualWieldActive ? 'text-[#5ff6ff]' : 'text-[#aeb6c2]'}>
                {hud.dualWieldActive
                  ? `Đôi (Phải + Trái${hud.hasLeftMesh ? ' OBJ' : ''})`
                  : 'Đơn (Súng phải)'}
              </span>
            </div>

            <div className="text-[11px] text-[#9aa3af] truncate max-w-[270px]">
              {hud.assetStatus === 'error'
                ? 'Lỗi tải mesh · Dùng tạm SMG II'
                : hud.assetStatus === 'loading'
                  ? 'Đang tải mesh Phantom II...'
                  : hud.assetSource === 'procedural'
                    ? 'SMG II procedural (tạm)'
                    : `${hud.assetPackInfo?.selectedObjName ?? 'Phantom II'} (OBJ thật)`}{' '}
              · WASD · F/Trái bắn
            </div>
            {hud.assetError && (
              <div className="text-[11px] text-red-300 truncate max-w-[280px]">
                {hud.assetError}
              </div>
            )}
          </div>

          {/* Bottom-right: Ammo Readout */}
          <div
            className="px-4 py-2.5 rounded border border-white/15 flex flex-col items-end min-w-[164px]"
            style={{backgroundColor: 'rgba(17, 20, 24, 0.86)'}}
          >
            <div className="flex items-baseline gap-2 leading-none">
              <span
                className="text-4xl font-bold tabular-nums"
                style={{
                  fontFamily: 'var(--font-display)',
                  color: hud.ammoInMag === 0 ? '#ef4444' : hud.ammoInMag <= 10 ? '#f59e0b' : '#f1efe9',
                }}
                data-testid="ammo-in-mag"
              >
                {hud.ammoInMag}
              </span>
              <span className="text-sm font-mono text-[#9aa3af] tabular-nums" data-testid="ammo-reserve">
                / {hud.reserveAmmo}
              </span>
            </div>

            {hud.isReloading ? (
              <div className="w-full mt-2 flex flex-col gap-1">
                <div className="w-full h-1 bg-white/15 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-[#e8962e]"
                    style={{width: `${Math.round(hud.reloadProgress * 100)}%`}}
                  />
                </div>
                <span className="text-[11px] text-[#e8962e] text-right">Đang nạp đạn</span>
              </div>
            ) : (
              <div className="mt-1.5 text-[11px] text-[#9aa3af] tabular-nums">
                Băng {hud.magazineSize} · [R] nạp
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Prototype Tuning & Asset Pack Drawer */}
      {tuningOpen && (
        <div
          className="fixed right-4 sm:right-5 top-16 bottom-28 w-[min(360px,calc(100vw-2rem))] z-30 rounded border border-white/15 flex flex-col overflow-hidden"
          style={{backgroundColor: 'rgba(20, 24, 30, 0.96)'}}
          role="dialog"
          aria-label="Thông số prototype và gói tài nguyên"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
            <div>
              <h2
                className="text-sm font-semibold text-[#f1efe9]"
                style={{fontFamily: 'var(--font-display)'}}
              >
                Thông số Prototype & Tài nguyên
              </h2>
              <p className="text-[11px] text-[#9aa3af]">
                Chỉnh live · Không thay đổi thông số gốc đã xác minh
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTuningOpen(false)}
              aria-label="Đóng bảng thông số"
              className="p-1.5 text-[#c7ccd4] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-5 text-xs">
            {/* Verified section */}
            <section className="flex flex-col gap-1.5 pb-3 border-b border-white/10">
              <div className="text-[11px] font-medium text-[#5ff6ff]">
                Thông số đã xác minh
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-[#f1efe9]">
                <div>
                  <div className="text-[10px] text-[#9aa3af]">Băng đạn</div>
                  <div className="text-sm font-semibold">{PHANTOM_SMG2_VERIFIED.magazineSize}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#9aa3af]">Dự trữ</div>
                  <div className="text-sm font-semibold">{PHANTOM_SMG2_VERIFIED.reserveAmmo}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#9aa3af]">Nhịp bắn</div>
                  <div className="text-sm font-semibold">{PHANTOM_SMG2_VERIFIED.fireIntervalMs} ms</div>
                </div>
              </div>
            </section>

            {/* Unverified / Prototype tuning sliders */}
            <section className="flex flex-col gap-3 pb-3 border-b border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#e8962e]">
                  Thông số tạm đặt (chưa xác minh)
                </span>
                <button
                  type="button"
                  onClick={handleResetConfig}
                  className="text-[11px] text-[#c7ccd4] hover:text-[#e8962e] underline cursor-pointer"
                >
                  Đặt lại mặc định
                </button>
              </div>

              <SliderField
                label="Sát thương thân"
                value={config.baseDamage}
                min={8}
                max={80}
                step={1}
                unit="HP"
                onChange={(v) => updateConfigField('baseDamage', v)}
              />
              <SliderField
                label="Hệ số headshot"
                value={config.headshotMultiplier}
                min={1.0}
                max={3.0}
                step={0.05}
                unit="×"
                onChange={(v) => updateConfigField('headshotMultiplier', v)}
              />
              <SliderField
                label="Thời gian nạp đạn"
                value={config.reloadDurationMs}
                min={600}
                max={3500}
                step={50}
                unit="ms"
                onChange={(v) => updateConfigField('reloadDurationMs', v)}
              />
              <SliderField
                label="Độ giật dọc mỗi phát"
                value={Number((config.verticalRecoilRad * 1000).toFixed(1))}
                min={2}
                max={40}
                step={0.5}
                unit="mrad"
                onChange={(v) => updateConfigField('verticalRecoilRad', v / 1000)}
              />
              <SliderField
                label="Độ tản bắn hông"
                value={Number((config.baseSpreadRad * 1000).toFixed(1))}
                min={1}
                max={45}
                step={0.5}
                unit="mrad"
                onChange={(v) => updateConfigField('baseSpreadRad', v / 1000)}
              />
              <SliderField
                label="Hệ số nhịp bắn Skill"
                value={config.skillFireRateMultiplier}
                min={0.45}
                max={1.0}
                step={0.05}
                unit="×"
                onChange={(v) => updateConfigField('skillFireRateMultiplier', v)}
              />
              <SliderField
                label="Thời lượng Skill"
                value={config.skillDurationMs}
                min={2000}
                max={12000}
                step={500}
                unit="ms"
                onChange={(v) => updateConfigField('skillDurationMs', v)}
              />
              <SliderField
                label="Hồi chiêu Skill"
                value={config.skillCooldownMs}
                min={4000}
                max={25000}
                step={1000}
                unit="ms"
                onChange={(v) => updateConfigField('skillCooldownMs', v)}
              />
            </section>

            {/* Asset pack status & local loader */}
            <section className="flex flex-col gap-2.5">
              <div className="text-[11px] font-medium text-[#f1efe9]">
                Gói tài nguyên Phantom II
              </div>
              <p className="text-[11px] leading-relaxed text-[#b7bec8]">
                Đường dẫn tương đối: <code className="font-mono text-[#e8962e]">public/assets/weapon/phantom_smg2_clone/</code>
              </p>
              {hud.assetStatus === 'loading' && (
                <div className="text-[11px] text-[#e8962e]">
                  Đang đọc inventory.json và nạp mesh Phantom II...
                </div>
              )}
              {hud.assetStatus === 'error' && hud.assetError && (
                <div className="text-[11px] text-red-300 leading-relaxed border border-red-400/30 rounded p-2 bg-red-950/30">
                  Lỗi asset: {hud.assetError} (đang giữ model tạm làm fallback).
                </div>
              )}
              {manifest.available && hud.assetStatus !== 'error' ? (
                <div className="text-[11px] text-[#5ff6ff]">
                  Đã phát hiện {manifest.files.length} file ({manifest.objFiles.length} OBJ,{' '}
                  {manifest.textureFiles.length} PNG, {manifest.jsonFiles.length} JSON).
                </div>
              ) : !manifest.available ? (
                <div className="text-[11px] text-[#d4a568] leading-relaxed">
                  Chưa tìm thấy thư mục gói asset trong project hiện tại. Đang dùng model
                  SMG II procedural thay thế.
                </div>
              ) : null}

              {hud.assetPackInfo && (
                <div className="text-[11px] text-[#c7ccd4] border-t border-white/10 pt-2 flex flex-col gap-1.5">
                  <div>
                    Mesh đang dùng:{' '}
                    <span className="text-[#f1efe9] font-mono">
                      {hud.assetPackInfo.selectedObj ?? '—'}
                    </span>{' '}
                    ({hud.assetPackInfo.selectedObjTriangles.toLocaleString()} tam giác)
                  </div>
                  <div>
                    Texture:{' '}
                    <span className="font-mono text-[#f1efe9]">
                      {hud.assetPackInfo.selectedTextures.join(', ') || 'Mặc định'}
                    </span>
                  </div>
                  {hud.assetPackInfo.inventorySummary && (
                    <div>inventory.json: {hud.assetPackInfo.inventorySummary}</div>
                  )}
                  {hud.assetPackInfo.weaponConfigSummary && (
                    <div>weapon.json: {hud.assetPackInfo.weaponConfigSummary}</div>
                  )}

                  {/* Switch between verified dual textures */}
                  {hud.assetPackInfo.selectedTextures.length > 1 && (
                    <div className="flex items-center gap-2 pt-1">
                      <span className="text-[#9aa3af]">Skin:</span>
                      <button
                        type="button"
                        onClick={() => engineRef.current?.selectSkinVariant('a')}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                          hud.assetPackInfo.activeSkin === 'a'
                            ? 'bg-[#e8962e] text-[#111418] border-[#e8962e]'
                            : 'border-white/15 text-[#d0d5dc] hover:border-[#e8962e]'
                        }`}
                      >
                        A · Tím/Vàng
                      </button>
                      <button
                        type="button"
                        onClick={() => engineRef.current?.selectSkinVariant('b')}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                          hud.assetPackInfo.activeSkin === 'b'
                            ? 'bg-[#e8962e] text-[#111418] border-[#e8962e]'
                            : 'border-white/15 text-[#d0d5dc] hover:border-[#e8962e]'
                        }`}
                      >
                        B · Đỏ/Lục
                      </button>
                    </div>
                  )}

                  {/* Switch between valid decoded OBJ meshes */}
                  {hud.assetSource === 'public_manifest' &&
                    hud.assetPackInfo.availableObjCandidates.length > 1 && (
                      <div className="flex flex-col gap-1 pt-1">
                        <span className="text-[#9aa3af]">Chọn mesh hợp lệ khác:</span>
                        <div className="flex flex-wrap gap-1.5">
                          {hud.assetPackInfo.availableObjCandidates.map((cand) => {
                            const label = cand.split('/').pop()?.replace(/^weapon__phantom_smg2_2__\d+__/, '').replace(/\.obj$/i, '') ?? cand;
                            const isActive = cand.endsWith(hud.assetPackInfo?.selectedObj ?? '');
                            return (
                              <button
                                key={cand}
                                type="button"
                                onClick={() => engineRef.current?.selectManifestObj(cand)}
                                className={`px-2 py-1 rounded text-[10px] font-mono border cursor-pointer ${
                                  isActive
                                    ? 'border-[#5ff6ff] text-[#5ff6ff] bg-[#5ff6ff]/10'
                                    : 'border-white/15 text-[#c7ccd4] hover:border-[#e8962e]'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                  {hud.assetPackInfo.warnings.length > 0 && (
                    <div className="text-[10px] text-[#d4a568] border-t border-white/10 pt-1.5 flex flex-col gap-0.5">
                      {hud.assetPackInfo.warnings.map((w, idx) => (
                        <div key={idx}>• {w}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {importError && (
                <div className="text-[11px] text-red-400">{importError}</div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".obj,.mtl,.png,.jpg,.jpeg,.webp,.json,.wav,.ogg,.mp3"
                className="hidden"
                onChange={handleFilesSelected}
              />

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded bg-[#e8962e] text-[#111418] font-semibold hover:bg-[#f0a542] transition-colors cursor-pointer disabled:opacity-60"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>{importing ? 'Đang nạp...' : 'Nạp file OBJ/texture'}</span>
                </button>
                {hud.assetSource !== 'procedural' && (
                  <button
                    type="button"
                    onClick={() => engineRef.current?.useProceduralFallback()}
                    className="py-2 px-3 rounded border border-white/15 text-[#f1efe9] hover:border-[#e8962e] cursor-pointer"
                  >
                    Dùng mẫu tạm
                  </button>
                )}
              </div>
            </section>

            {/* VFX & Audio adapter status */}
            <section className="flex flex-col gap-2 pt-3 border-t border-white/10">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#5ff6ff]">
                  VFX & Âm thanh ({hud.vfxStatus.reconstructedLabel})
                </span>
                <span className="text-[10px] font-mono text-[#e8962e]">
                  {hud.vfxStatus.spritesLoaded}/{hud.vfxStatus.spritesTotal} PNG
                </span>
              </div>

              <div className="text-[11px] text-[#c7ccd4] leading-relaxed flex flex-col gap-1">
                <div>
                  Config đã đọc:{' '}
                  <span className="font-mono text-[#f1efe9]">
                    {hud.vfxStatus.configsLoaded.length > 0
                      ? hud.vfxStatus.configsLoaded.join(', ')
                      : 'Đang nạp...'}
                  </span>
                </div>
                <div>
                  Event đã ánh xạ: <strong className="text-[#f1efe9]">{hud.vfxStatus.parsedEffectCount}</strong> ·{' '}
                  Prefab Unity (.uf3d): <strong className="text-[#e8962e]">{hud.vfxStatus.uf3dPrefabCount}</strong>{' '}
                  (tái dựng procedural + PNG, không fetch .uf3d)
                </div>
                <div>
                  Âm thanh thiếu trong gói:{' '}
                  <span className="font-mono text-[#e8962e]">
                    {hud.vfxStatus.missingAudioEventIds.length > 0
                      ? hud.vfxStatus.missingAudioEventIds.join(', ')
                      : 'Không'}
                  </span>{' '}
                  (dùng Web Audio tổng hợp)
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono tabular-nums text-[#f1efe9] bg-black/25 p-2 rounded border border-white/10">
                <div>Bắn (P/T): {hud.vfxStatus.counters.muzzleTracers} / {hud.vfxStatus.counters.leftMuzzleTracers}</div>
                <div>Hit burst: {hud.vfxStatus.counters.hitBursts}</div>
                <div>
                  Cầu điện [V]: {hud.vfxStatus.counters.electricOrbsLaunched}/
                  {hud.vfxStatus.counters.electricOrbsExploded} nổ
                </div>
                <div>Skill [E]: {hud.vfxStatus.counters.skillBursts}</div>
                <div>Nạp [R]: {hud.vfxStatus.counters.reloads}</div>
                <div>Đổi mode [B]: {hud.vfxStatus.counters.modeSwitches}</div>
              </div>

              {/* Per-effect honest status tracker */}
              {hud.vfxStatus.effects.length > 0 && (
                <div className="flex flex-col gap-1.5 pt-1" data-testid="vfx-effects-list">
                  <div className="text-[11px] font-medium text-[#f1efe9]">
                    Trạng thái từng effect (chỉ báo chạy sau khi phát thật):
                  </div>
                  <div className="flex flex-col gap-1 max-h-56 overflow-y-auto pr-0.5">
                    {hud.vfxStatus.effects.map((eff) => {
                      const runtimeText =
                        eff.runtimeState === 'active'
                          ? 'Đang chạy'
                          : eff.runtimeState === 'played'
                            ? `Đã phát (${eff.playCount})`
                            : 'Chờ kích hoạt';
                      const runtimeClass =
                        eff.runtimeState === 'active'
                          ? 'text-[#5ff6ff]'
                          : eff.runtimeState === 'played'
                            ? 'text-emerald-300'
                            : 'text-[#8c95a3]';
                      const assetBadge =
                        eff.assetState === 'missing_asset'
                          ? 'Thiếu asset'
                          : eff.assetState === 'procedural_only'
                            ? 'Procedural'
                            : 'PNG tái dựng';
                      const assetClass =
                        eff.assetState === 'missing_asset'
                          ? 'text-amber-300'
                          : eff.assetState === 'procedural_only'
                            ? 'text-[#d4a568]'
                            : 'text-[#9bd8f0]';
                      return (
                        <div
                          key={eff.id}
                          className="p-1.5 rounded border border-white/10 bg-black/25 flex flex-col gap-0.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="font-medium text-[#f1efe9] truncate">{eff.label}</span>
                            <span className={`font-mono shrink-0 ${runtimeClass}`}>
                              {runtimeText}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[9px]">
                            <span className="font-mono text-[#8f99a8] truncate">{eff.configRef}</span>
                            <span className={`shrink-0 ${assetClass}`}>{assetBadge}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setTuningOpen(false);
                  window.setTimeout(() => engineRef.current?.triggerSecondaryOrb(), 120);
                }}
                className="w-full py-1.5 px-3 rounded border border-[#5ff6ff]/40 text-[#5ff6ff] hover:bg-[#5ff6ff]/10 text-[11px] font-medium cursor-pointer"
              >
                Thử phóng cầu điện (PHANTOM_SMG_ELECTRIC_BALL)
              </button>

              {hud.vfxStatus.warnings.length > 0 && (
                <div className="text-[10px] text-[#d4a568] border border-amber-500/25 rounded p-2 bg-amber-950/20 flex flex-col gap-1 max-h-24 overflow-y-auto">
                  {hud.vfxStatus.warnings.map((w, idx) => (
                    <div key={idx}>• {w}</div>
                  ))}
                </div>
              )}
            </section>

            {/* Unity Converted VFX Runtime (SSJJParticle / SSJJParticleSystem) */}
            <section
              className="flex flex-col gap-2 pt-3 border-t border-white/10"
              data-testid="unity-converted-vfx-panel"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#5ff6ff]">
                  Unity Converted VFX Runtime
                </span>
                <span className="text-[10px] font-mono text-[#e8962e]">
                  {hud.vfxStatus.unityRuntime.assetLoaded.jsonLoaded ? 'JSON đã nạp' : 'Đang nạp JSON'}
                </span>
              </div>

              {/* Group 1: Asset loaded */}
              <div className="p-2 rounded border border-white/10 bg-black/25 flex flex-col gap-1 text-[10px]">
                <div className="font-medium text-[#9bd8f0]">
                  Tài nguyên đã nạp (asset loaded)
                </div>
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono tabular-nums text-[#d8dee6]">
                  <div>
                    Particle: {hud.vfxStatus.unityRuntime.assetLoaded.particlesTotal}
                  </div>
                  <div>
                    System: {hud.vfxStatus.unityRuntime.assetLoaded.systemsTotal}
                  </div>
                  <div>
                    Muzzle ref: {hud.vfxStatus.unityRuntime.assetLoaded.muzzleComponentsTotal}
                  </div>
                  <div>
                    Transform: {hud.vfxStatus.unityRuntime.assetLoaded.transformsTotal}
                  </div>
                  <div>
                    Mat ref: {hud.vfxStatus.unityRuntime.assetLoaded.materialsResolved}/
                    {hud.vfxStatus.unityRuntime.assetLoaded.particlesTotal}
                  </div>
                  <div className="col-span-2">
                    OBJ VFX: {hud.vfxStatus.unityRuntime.assetLoaded.customMeshesResolvedRefs}/
                    {hud.vfxStatus.unityRuntime.assetLoaded.customMeshesTotal} ref (
                    {hud.vfxStatus.unityRuntime.assetLoaded.customMeshesLoaded} file OBJ cache)
                  </div>
                  <div>
                    PNG cache: {hud.vfxStatus.unityRuntime.assetLoaded.texturesLoaded}
                  </div>
                  <div>
                    Quad: {hud.vfxStatus.unityRuntime.assetLoaded.quadMeshes}
                  </div>
                </div>
                <div className="text-[9px] text-[#aeb6c2] font-mono">
                  Exact/Fuzzy/Fallback PNG: {hud.vfxStatus.unityRuntime.assetLoaded.exactPng} /{' '}
                  {hud.vfxStatus.unityRuntime.assetLoaded.fuzzyPng} /{' '}
                  {hud.vfxStatus.unityRuntime.assetLoaded.fallbackPng}
                </div>
                <div className="text-[9px] text-[#d4a568] leading-snug pt-0.5">
                  {hud.vfxStatus.unityRuntime.assetLoaded.shaderLimitationNote}
                </div>
              </div>

              {/* Group 2: Effect rendered (honest live runtime status) */}
              <div className="p-2 rounded border border-white/10 bg-black/25 flex flex-col gap-1.5 text-[10px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-emerald-300">
                    Hiệu ứng đã render (effect rendered)
                  </span>
                  <span className="font-mono tabular-nums text-[#f1efe9]">
                    {hud.vfxStatus.unityRuntime.effectRendered.activeParticles}/
                    {hud.vfxStatus.unityRuntime.effectRendered.maxActiveParticles}
                  </span>
                </div>
                <div className="text-[9px] font-mono tabular-nums text-[#b7bec8]">
                  Đã sinh: {hud.vfxStatus.unityRuntime.effectRendered.totalSpawned} · Frame có VFX:{' '}
                  {hud.vfxStatus.unityRuntime.effectRendered.totalRenderedFrames}
                </div>
                <div className="flex flex-col gap-1 max-h-52 overflow-y-auto pr-0.5">
                  {hud.vfxStatus.unityRuntime.effectRendered.systems.map((sys) => {
                    const badge =
                      sys.state === 'active'
                        ? `Đang chạy (${sys.activeInstances})`
                        : sys.state === 'rendered'
                          ? `Đã render (${sys.renderedFrames}f)`
                          : 'Chưa render';
                    const cls =
                      sys.state === 'active'
                        ? 'text-[#5ff6ff]'
                        : sys.state === 'rendered'
                          ? 'text-emerald-300'
                          : 'text-[#8c95a3]';
                    return (
                      <div
                        key={sys.name}
                        className="flex items-center justify-between gap-2 px-1.5 py-1 rounded bg-white/[0.03] border border-white/5"
                      >
                        <div className="min-w-0 flex flex-col">
                          <span className="text-[10px] text-[#f1efe9] truncate">{sys.label}</span>
                          <span className="text-[9px] font-mono text-[#8f99a8] truncate">
                            {sys.name} · {sys.particleCount}p{sys.loop ? ' · loop' : ''}
                          </span>
                        </div>
                        <span className={`font-mono text-[9px] shrink-0 ${cls}`}>{badge}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {paused && !tuningOpen && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center p-4"
          style={{backgroundColor: 'rgba(10, 12, 16, 0.72)'}}
          role="dialog"
          aria-label="Tạm dừng trường thử nghiệm"
        >
          <div
            className="w-full max-w-sm rounded border border-white/15 p-6 flex flex-col gap-5"
            style={{backgroundColor: '#181c22'}}
          >
            <div>
              <h2
                className="text-xl font-bold text-[#f1efe9]"
                style={{fontFamily: 'var(--font-display)'}}
              >
                Tạm dừng trường thử nghiệm
              </h2>
              <p className="text-xs text-[#9aa3af] mt-1">
                Phantom II · {hud.stats.shotsHit}/{hud.stats.shotsFired} trúng ({hud.accuracyPct}%) ·{' '}
                {hud.stats.targetsEliminated} mục tiêu hạ
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="w-full py-2.5 px-4 rounded bg-[#e8962e] text-[#111418] text-sm font-semibold hover:bg-[#f0a542] transition-colors cursor-pointer"
              >
                Tiếp tục bắn
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  setTuningOpen(true);
                }}
                className="w-full py-2.5 px-4 rounded border border-white/15 text-[#f1efe9] text-sm font-medium hover:border-[#e8962e] transition-colors cursor-pointer"
              >
                Chỉnh thông số prototype & nạp asset
              </button>
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.resetRange();
                  setPaused(false);
                }}
                className="w-full py-2.5 px-4 rounded border border-white/15 text-[#f1efe9] text-sm font-medium hover:border-[#e8962e] transition-colors cursor-pointer"
              >
                Đặt lại mục tiêu & đạn
              </button>
              <button
                type="button"
                onClick={onBackToHome}
                className="w-full py-2.5 px-4 rounded text-[#b7bec8] hover:text-white text-sm font-medium transition-colors cursor-pointer"
              >
                Quay lại màn hình chính
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface SliderFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (value: number) => void;
}

function SliderField({label, value, min, max, step, unit, onChange}: SliderFieldProps) {
  return (
    <label className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[#d6d9df]">{label}</span>
        <span className="font-mono tabular-nums text-[#f1efe9]">
          {value} {unit}
        </span>
      </div>
      <input
        type="range"
        className="range-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
