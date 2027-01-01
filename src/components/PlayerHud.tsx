import {
  Crosshair,
  Heart,
  Layers,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  Zap,
} from 'lucide-react';
import {HudSnapshot} from '../game/range/FpsRangeEngine';
import {formatCompactNumber} from '../game/boss/bossLogic';
import {
  CardCategory,
  RARITY_COLOR,
  RARITY_LABEL_VI,
  UpgradeCardDef,
} from '../game/boss/rogueliteData';

interface PlayerHudProps {
  hud: HudSnapshot;
  onTriggerEmp: () => void;
  onTriggerCritBuff: () => void;
  onTriggerMedkit: () => void;
  onTriggerShieldBoost: () => void;
  onTriggerSkillE: () => void;
  onTriggerReload: () => void;
  onNextBoss: (advanceLevel: boolean) => void;
  onBackToHome: () => void;
}

const DARK_PANEL_BG = 'rgba(13, 19, 30, 0.9)';

function OperativePortraitSvg() {
  return (
    <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
      <defs>
        <linearGradient id="opBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1c2a3e" />
          <stop offset="100%" stopColor="#0f1724" />
        </linearGradient>
        <linearGradient id="opHair" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6cf5d4" />
          <stop offset="100%" stopColor="#1ca88d" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" fill="url(#opBg)" />
      {/* Subtle tactical halo */}
      <circle cx="32" cy="28" r="21" fill="none" stroke="rgba(232,150,46,0.38)" strokeWidth="1.5" />
      {/* Armored shoulders */}
      <path d="M8 64 L16 47 L32 52 L48 47 L56 64 Z" fill="#232c3d" stroke="#e8962e" strokeWidth="1.4" />
      <path d="M23 50 L32 57 L41 50 L38 64 L26 64 Z" fill="#3a4559" />
      {/* Hair buns & back hair */}
      <circle cx="17" cy="18" r="8" fill="url(#opHair)" />
      <circle cx="47" cy="18" r="8" fill="url(#opHair)" />
      <path d="M16 32 Q14 14 32 13 Q50 14 48 32 L46 42 L18 42 Z" fill="url(#opHair)" />
      {/* Face */}
      <path d="M22 28 Q22 44 32 45 Q42 44 42 28 Q42 20 32 20 Q22 20 22 28 Z" fill="#f7dfd2" />
      {/* Bangs */}
      <path d="M21 27 Q26 19 32 23 Q38 19 43 27 Q39 18 32 17 Q25 18 21 27 Z" fill="url(#opHair)" />
      {/* Eyes */}
      <rect x="25.5" y="30" width="4.2" height="2.6" rx="1" fill="#1b2a3b" />
      <rect x="34.3" y="30" width="4.2" height="2.6" rx="1" fill="#1b2a3b" />
      <rect x="26.4" y="30.5" width="1.6" height="1.2" fill="#7fffe5" />
      <rect x="35.2" y="30.5" width="1.6" height="1.2" fill="#7fffe5" />
      {/* Tactical headset mic */}
      <path d="M20 34 Q19 40 28 40" fill="none" stroke="#e8962e" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="29" cy="40" r="1.4" fill="#5ff6ff" />
      {/* Subtle mouth */}
      <path d="M29.5 38 Q32 39.5 34.5 38" fill="none" stroke="#b96d6b" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function WeaponSilhouetteSvg({dualActive}: {dualActive: boolean}) {
  return (
    <svg viewBox="0 0 112 36" className="w-[96px] h-[30px]" aria-hidden="true">
      {dualActive ? (
        <>
          {/* Left crimson-emerald Phantom */}
          <g transform="translate(2,3) scale(0.92)">
            <path
              d="M4 18 L18 14 L46 14 L52 17 L50 22 L38 22 L33 30 L26 30 L28 22 L12 22 L7 28 L2 26 Z"
              fill="#b82c42"
              stroke="#5eff75"
              strokeWidth="1.2"
            />
            <rect x="19" y="10" width="22" height="3.5" fill="#e8b24c" />
          </g>
          {/* Right violet-gold Phantom */}
          <g transform="translate(54,4) scale(0.92)">
            <path
              d="M4 18 L18 14 L46 14 L52 17 L50 22 L38 22 L33 30 L26 30 L28 22 L12 22 L7 28 L2 26 Z"
              fill="#5d42c4"
              stroke="#5ff6ff"
              strokeWidth="1.2"
            />
            <rect x="19" y="10" width="22" height="3.5" fill="#f3c65e" />
          </g>
        </>
      ) : (
        <g transform="translate(16,2) scale(1.1)">
          <path
            d="M4 18 L18 14 L52 14 L60 17 L58 22 L42 22 L36 30 L29 30 L31 22 L14 22 L9 28 L3 26 Z"
            fill="#343f52"
            stroke="#e8962e"
            strokeWidth="1.3"
          />
          <rect x="21" y="10" width="26" height="3.5" fill="#e8b24c" />
          <circle cx="56" cy="18.5" r="2.2" fill="#5ff6ff" />
        </g>
      )}
    </svg>
  );
}

function CardCategoryIcon({category, color}: {category: CardCategory; color: string}) {
  const cls = 'w-5 h-5';
  switch (category) {
    case 'offense':
      return <Crosshair className={cls} style={{color}} />;
    case 'tempo':
      return <RotateCcw className={cls} style={{color}} />;
    case 'elemental':
      return <Zap className={cls} style={{color}} />;
    case 'survival':
      return <Shield className={cls} style={{color}} />;
    case 'utility':
      return <Sparkles className={cls} style={{color}} />;
  }
}

export function BossTopBar({hud}: {hud: HudSnapshot}) {
  const b = hud.bossHud;
  const r = hud.rogueliteHud;
  if (!b || !r) return null;

  if (!r.isBossStage) {
    const total = Math.max(1, r.enemiesTotalInStage);
    const doneRatio = Math.max(0, Math.min(1, (total - r.enemiesRemaining) / total));
    return (
      <div
        className="pointer-events-none flex flex-col items-center flex-1 max-w-[480px] min-w-[200px]"
        data-testid="stage-progress-bar"
      >
        <div
          className="w-full px-3 py-1.5 rounded border border-[#5bb3ff]/40"
          style={{backgroundColor: DARK_PANEL_BG}}
        >
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span
                className="text-xs sm:text-sm font-bold text-[#f8f6f1] truncate"
                style={{fontFamily: 'var(--font-display)'}}
              >
                Màn {r.stage}/{r.totalStages} · {r.sectorName}
              </span>
            </div>
            <span className="text-[10px] font-mono font-semibold text-[#5ff6ff] shrink-0 whitespace-nowrap">
              Còn {r.enemiesRemaining}/{r.enemiesTotalInStage}
            </span>
          </div>

          <div className="relative w-full h-3 bg-[#0a0f18] rounded-xs overflow-hidden border border-white/15">
            <div
              className="absolute inset-0 origin-left will-change-transform"
              style={{
                transform: `scaleX(${doneRatio})`,
                background: 'linear-gradient(90deg, #0284c7 0%, #38bdf8 60%, #5ff6ff 100%)',
              }}
            />
            <div
              className="absolute inset-0 flex items-center justify-center text-[10px] font-mono font-semibold text-white tabular-nums"
              style={{textShadow: '0 1px 2px rgba(0,0,0,0.95)'}}
            >
              Thường: {r.normalAlive} · Tinh Anh: {r.eliteAlive}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 mt-0.5 text-[10px] text-[#b9c4d4] tabular-nums whitespace-nowrap">
            <span>
              ST: <strong className="text-[#f8f6f1] font-mono">{formatCompactNumber(b.stats.totalDamage)}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              CM: <strong className="text-[#ffb247] font-mono">{b.critRatePct}%</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Thẻ: <strong className="text-[#c084fc] font-mono">{r.cardsPickedCount}</strong>
            </span>
          </div>
        </div>
      </div>
    );
  }

  const hpRatio = Math.max(0, Math.min(1, b.hp / Math.max(1, b.maxHp)));
  const hpPct = hpRatio * 100;
  const barColor = b.staggered
    ? '#5ff6ff'
    : b.phase === 3
      ? '#ef4444'
      : b.phase === 2
        ? '#f97316'
        : '#e63946';

  return (
    <div
      className="pointer-events-none flex flex-col items-center flex-1 max-w-[480px] min-w-[200px]"
      data-testid="boss-health-bar"
    >
      <div
        className="w-full px-3 py-1.5 rounded border border-[#e8962e]/45"
        style={{backgroundColor: DARK_PANEL_BG}}
      >
        <div className="flex items-baseline justify-between gap-2 mb-1">
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="text-[10px] font-mono font-bold text-[#ffcf66] shrink-0">
              M{r.stage}/{r.totalStages}
            </span>
            <span
              className="text-xs sm:text-sm font-bold text-[#f8f6f1] truncate"
              style={{fontFamily: 'var(--font-display)'}}
            >
              {b.name}
            </span>
          </div>
          <span
            className="text-[10px] font-mono font-semibold shrink-0 whitespace-nowrap"
            style={{
              color: b.staggered
                ? '#5ff6ff'
                : b.phase === 3
                  ? '#ff5a6b'
                  : b.phase === 2
                    ? '#ffb247'
                    : '#d6dce6',
            }}
          >
            {b.attackState === 'defeated'
              ? 'Đã hạ'
              : b.staggered
                ? 'Choáng +35%'
                : b.phase === 3
                  ? 'Pha 3 · Quá tải'
                  : b.phase === 2
                    ? 'Pha 2 · Nộ'
                    : 'BOSS'}
          </span>
        </div>

        {/* Segmented HP bar (GPU scaleX, zero layout reflow) */}
        <div className="relative w-full h-3 bg-[#0a0f18] rounded-xs overflow-hidden border border-white/15">
          <div
            className="absolute inset-0 origin-left will-change-transform"
            style={{
              transform: `scaleX(${hpRatio})`,
              background: `linear-gradient(90deg, ${barColor} 0%, #ffb05c 100%)`,
            }}
          />
          <div className="absolute top-0 bottom-0 w-px bg-black/75" style={{left: '30%'}} />
          <div className="absolute top-0 bottom-0 w-px bg-black/75" style={{left: '60%'}} />
          <div
            className="absolute inset-0 flex items-center justify-center text-[10px] font-mono font-semibold text-white tabular-nums"
            style={{textShadow: '0 1px 2px rgba(0,0,0,0.95)'}}
          >
            {formatCompactNumber(b.hp)} / {formatCompactNumber(b.maxHp)} ({hpPct.toFixed(0)}%)
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 mt-0.5 text-[10px] text-[#b9c4d4] tabular-nums whitespace-nowrap">
          <span>
            DPS: <strong className="text-[#5ff6ff] font-mono">{formatCompactNumber(b.dps)}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            CM: <strong className="text-[#ffb247] font-mono">{b.critRatePct}%</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Thẻ: <strong className="text-[#c084fc] font-mono">{r.cardsPickedCount}</strong>
          </span>
          {r.normalAlive + r.eliteAlive > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#ffcf66]">+{r.normalAlive + r.eliteAlive} hộ vệ</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function FloatingDamageLayer(_props: {hud: HudSnapshot}) {
  // Floating damage numbers are rendered imperatively by a zero-React-overhead DOM pool in FpsRangeEngine.
  return null;
}

export function RogueliteCardDraftOverlay({
  hud,
  onPickCard,
  onReroll,
}: {
  hud: HudSnapshot;
  onPickCard: (cardId: string) => void;
  onReroll: () => void;
}) {
  const r = hud.rogueliteHud;
  if (!r || r.runPhase !== 'draft' || r.draftCards.length === 0) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-label="Chọn thẻ nâng cấp Roguelite"
      data-testid="card-draft-overlay"
    >
      <div className="w-full max-w-[860px] flex flex-col gap-4">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded border border-[#e8962e]/45 bg-[#0d131e]">
          <div>
            <div className="text-[11px] font-mono text-[#5ff6ff]">
              HOÀN THÀNH MÀN {r.stage}/{r.totalStages} · {r.sectorName}
            </div>
            <h2
              className="text-xl sm:text-2xl font-bold text-[#f8f6f1]"
              style={{fontFamily: 'var(--font-display)'}}
            >
              Chọn 1 Thẻ Nâng Cấp
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-[#c7d0df] font-mono">
              <Layers className="w-3.5 h-3.5 text-[#c084fc]" />
              Đã sở hữu: {r.cardsPickedCount}
            </span>
            <button
              type="button"
              disabled={r.rerollsRemaining <= 0}
              onClick={onReroll}
              className="flex items-center gap-1.5 px-3 py-2 rounded border border-[#38bdf8]/60 bg-[#122033] text-xs font-semibold text-[#e0f2fe] hover:border-[#5ff6ff] disabled:opacity-40 cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Đổi thẻ ({r.rerollsRemaining})</span>
            </button>
          </div>
        </div>

        {/* 3 Upgrade Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {r.draftCards.map((card: UpgradeCardDef, idx: number) => {
            const rarityColor = RARITY_COLOR[card.rarity];
            return (
              <button
                key={`${card.id}-${idx}`}
                type="button"
                onClick={() => onPickCard(card.id)}
                className="group relative flex flex-col justify-between text-left p-4 rounded border-2 bg-[#111827] hover:bg-[#162033] transition-colors cursor-pointer min-h-[210px]"
                style={{borderColor: rarityColor}}
                data-testid={`upgrade-card-${idx}`}
              >
                <div className="flex flex-col gap-3">
                  {/* Top row: Rarity & shortcut key */}
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-xs"
                      style={{
                        color: '#0b0f17',
                        backgroundColor: rarityColor,
                      }}
                    >
                      {RARITY_LABEL_VI[card.rarity]}
                    </span>
                    <span className="text-[11px] font-mono text-[#cbd5e1] border border-white/20 px-1.5 py-0.5 rounded-xs">
                      [{idx + 1}]
                    </span>
                  </div>

                  {/* Icon + Title */}
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-10 h-10 rounded flex items-center justify-center border shrink-0 bg-[#0b111c]"
                      style={{borderColor: `${rarityColor}88`}}
                    >
                      <CardCategoryIcon category={card.category} color={card.accentHex} />
                    </div>
                    <h3
                      className="text-base font-bold text-[#f8f6f1] leading-snug"
                      style={{fontFamily: 'var(--font-display)'}}
                    >
                      {card.name}
                    </h3>
                  </div>

                  <p className="text-xs text-[#b8c4d6] leading-relaxed">{card.summary}</p>
                </div>

                {/* Stat boosts */}
                <div className="mt-4 pt-3 border-t border-white/10 flex flex-col gap-1">
                  {card.statLines.map((line, li) => (
                    <div
                      key={li}
                      className="text-xs font-mono font-semibold"
                      style={{color: rarityColor}}
                    >
                      • {line}
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer tip */}
        <div className="text-center text-xs text-[#cbd5e1]">
          Bấm chuột vào thẻ hoặc nhấn phím <strong className="text-[#ffcf66]">[1] / [2] / [3]</strong> để tiếp tục vào Màn {r.stage + 1}
        </div>
      </div>
    </div>
  );
}

export function BossOutcomeOverlay({
  hud,
  onNextBoss,
  onBackToHome,
}: {
  hud: HudSnapshot;
  onNextBoss: (advanceLevel: boolean) => void;
  onBackToHome: () => void;
}) {
  const b = hud.bossHud;
  const r = hud.rogueliteHud;
  if (!b || !r) return null;
  const victory = r.runPhase === 'victory';
  const defeated = r.runPhase === 'defeat';
  if (!victory && !defeated) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
      <div
        className="w-full max-w-[460px] rounded border p-6 flex flex-col gap-5"
        style={{
          backgroundColor: 'rgba(13, 19, 30, 0.96)',
          borderColor: victory ? 'rgba(251,191,36,0.7)' : 'rgba(239,68,68,0.65)',
        }}
        role="dialog"
        aria-label={victory ? 'Chiến thắng 30 màn' : 'Thất bại'}
      >
        <div className="flex flex-col gap-1">
          <div
            className="text-xs font-mono font-semibold tracking-wide"
            style={{color: victory ? '#fbbf24' : '#f87171'}}
          >
            {victory
              ? `CHINH PHỤC ${r.totalStages}/${r.totalStages} MÀN`
              : `DỪNG CHÂN TẠI MÀN ${r.stage}/${r.totalStages} · ${r.sectorName}`}
          </div>
          <h2
            className="text-3xl font-bold text-[#f8f6f1]"
            style={{fontFamily: 'var(--font-display)'}}
          >
            {victory ? 'Chiến Thắng Tuyệt Đối' : 'Thất Bại'}
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-x-6 gap-y-3 border-y border-white/15 py-4 text-xs tabular-nums">
          <div>
            <div className="text-[#9aa7ba]">Tổng sát thương</div>
            <div className="text-lg font-bold font-mono text-[#f8f6f1]">
              {formatCompactNumber(b.stats.totalDamage)}
            </div>
          </div>
          <div>
            <div className="text-[#9aa7ba]">Chí mạng cao nhất</div>
            <div className="text-lg font-bold font-mono text-[#ffad28]">
              {formatCompactNumber(b.stats.maxCritDamage)}
            </div>
          </div>
          <div>
            <div className="text-[#9aa7ba]">Quái hạ (Tinh anh)</div>
            <div className="text-base font-semibold font-mono text-[#5ff6ff]">
              {r.enemiesKilledTotal} ({r.elitesKilledTotal})
            </div>
          </div>
          <div>
            <div className="text-[#9aa7ba]">Boss đã hạ · Thẻ</div>
            <div className="text-base font-semibold font-mono text-[#c084fc]">
              {b.stats.bossesDefeated} · {r.cardsPickedCount} thẻ
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNextBoss(false)}
            className="flex-1 py-2.5 px-4 rounded bg-[#e8962e] text-[#111418] text-sm font-semibold hover:bg-[#f0a542] transition-colors cursor-pointer"
          >
            Chơi lại từ Màn 1 [N]
          </button>
          <button
            type="button"
            onClick={onBackToHome}
            className="py-2.5 px-4 rounded border border-white/20 text-[#f1efe9] text-sm font-medium hover:border-[#e8962e] transition-colors cursor-pointer"
          >
            Trang chủ
          </button>
        </div>
      </div>
    </div>
  );
}

export function PlayerHudDock({
  hud,
  onTriggerEmp,
  onTriggerCritBuff,
  onTriggerMedkit,
  onTriggerShieldBoost,
  onTriggerSkillE,
  onTriggerReload,
  onNextBoss,
}: PlayerHudProps) {
  const b = hud.bossHud;
  const p = b?.player;
  const hpRatio = p ? Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp))) : 1;
  const shieldRatio = p ? Math.max(0, Math.min(1, p.shield / Math.max(1, p.maxShield))) : 1;
  const energyRatio = p ? Math.max(0, Math.min(1, p.energy / 100)) : 0;
  const rageRatio = p ? Math.max(0, Math.min(1, p.rage / 100)) : 0;
  const orbRatio = Math.min(1, hud.skillOrbShots / Math.max(1, hud.skillOrbShotsRequired));

  return (
    <div className="w-full flex flex-row items-end justify-between gap-1.5 sm:gap-2 flex-nowrap overflow-hidden">
      {/* LEFT: Compact Player Portrait + Breakdown + Shield (Blue) + HP (Red) */}
      {b && p ? (
        <div
          className="flex items-center gap-2 px-2 py-1.5 rounded border border-[#e8962e]/35 pointer-events-auto shrink-0"
          style={{backgroundColor: DARK_PANEL_BG}}
          data-testid="player-status-hud"
        >
          {/* Portrait + Rank crest */}
          <div className="relative flex flex-col items-center shrink-0">
            <div className="w-[46px] h-[46px] sm:w-[52px] sm:h-[52px] rounded-xs overflow-hidden border border-[#e8962e]/70 bg-[#141c28]">
              <OperativePortraitSvg />
            </div>
            <div
              className="-mt-2 px-1.5 py-[1px] rounded-xs border border-[#ffd27d] text-[8px] font-bold tracking-wide text-[#1a1306] leading-none whitespace-nowrap"
              style={{
                background: 'linear-gradient(180deg, #ffd478 0%, #d49422 100%)',
              }}
            >
              GIÁP VÀNG
            </div>
          </div>

          {/* Compact Bars */}
          <div className="flex flex-col gap-1 w-[112px] sm:w-[126px] md:w-[160px]">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] font-semibold text-[#f1efe9] leading-none whitespace-nowrap">
                Lv.<span className="text-[#ffcf66] font-mono">{p.breakdownLevel}</span>
              </span>
              <div className="flex items-center gap-1" aria-label={`Đột phá cấp ${p.breakdownLevel}`}>
                {[1, 2, 3].map((pip) => {
                  const active = p.breakdownLevel >= pip;
                  return (
                    <span
                      key={pip}
                      className="w-2 h-2 rotate-45 border"
                      style={{
                        borderColor: active ? '#ffcf66' : 'rgba(255,255,255,0.28)',
                        backgroundColor: active ? '#f59e0b' : 'transparent',
                      }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Shield / Armor Bar (Blue) */}
            <div className="flex items-center gap-1">
              <Shield className="w-3 h-3 text-[#5bb3ff] shrink-0" aria-hidden="true" />
              <div className="relative flex-1 h-3.5 bg-[#0a101a] border border-white/15 rounded-xs overflow-hidden">
                <div
                  className="absolute inset-0 origin-left will-change-transform"
                  style={{
                    transform: `scaleX(${shieldRatio})`,
                    background: 'linear-gradient(90deg, #1d4ed8 0%, #3b9eff 100%)',
                  }}
                />
                <span
                  className="absolute inset-0 flex items-center justify-end pr-1 text-[9px] sm:text-[10px] font-mono font-semibold text-white tabular-nums"
                  style={{textShadow: '0 1px 1px rgba(0,0,0,0.95)'}}
                >
                  {formatCompactNumber(p.shield)}
                </span>
              </div>
            </div>

            {/* HP Bar (Red) */}
            <div className="flex items-center gap-1">
              <Heart className="w-3 h-3 text-[#ff5a66] shrink-0" aria-hidden="true" />
              <div className="relative flex-1 h-3.5 bg-[#0a101a] border border-white/15 rounded-xs overflow-hidden">
                <div
                  className="absolute inset-0 origin-left will-change-transform"
                  style={{
                    transform: `scaleX(${hpRatio})`,
                    background: 'linear-gradient(90deg, #b91c1c 0%, #ef4444 100%)',
                  }}
                />
                <span
                  className="absolute inset-0 flex items-center justify-end pr-1 text-[9px] sm:text-[10px] font-mono font-semibold text-white tabular-nums"
                  style={{textShadow: '0 1px 1px rgba(0,0,0,0.95)'}}
                >
                  {formatCompactNumber(p.hp)}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div
          className="px-3 py-2 rounded border border-white/15 flex flex-col gap-0.5 shrink-0"
          style={{backgroundColor: DARK_PANEL_BG}}
        >
          <span
            className="text-xs font-semibold text-[#f1efe9]"
            style={{fontFamily: 'var(--font-display)'}}
          >
            PHANTOM II
          </span>
          <span className="text-[10px] text-[#b4becd] whitespace-nowrap">
            {hud.effectiveIntervalMs}ms · [B] {hud.fireMode === 'auto' ? 'Auto' : 'Burst 3'}
          </span>
        </div>
      )}

      {/* CENTER: Single compact horizontal bar ([C] EMP + Năng/Nộ + [1][2][3][E] + [N]) */}
      {b && p && (
        <div
          className="flex items-center gap-1.5 px-2 py-1.5 rounded border border-[#5bb3ff]/25 pointer-events-auto shrink-0"
          style={{backgroundColor: DARK_PANEL_BG}}
        >
          {/* Left Circular EMP Button [C] */}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTriggerEmp();
            }}
            title="Xung Điện EMP [C] (40 Năng lượng · làm choáng Boss)"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 flex flex-col items-center justify-center transition-colors cursor-pointer shrink-0"
            style={{
              borderColor:
                p.energy >= 40 && p.empCooldownSec <= 0 ? '#a855f7' : 'rgba(255,255,255,0.2)',
              background:
                p.energy >= 40 && p.empCooldownSec <= 0
                  ? 'radial-gradient(circle, #6d28d9 0%, #241046 100%)'
                  : '#141a24',
            }}
          >
            <Zap className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#e9d5ff]" />
            <span className="text-[8px] font-mono font-bold text-white leading-none">
              {p.empCooldownSec > 0 ? `${Math.ceil(p.empCooldownSec)}s` : 'C'}
            </span>
          </button>

          {/* Dual Energy/Rage micro-bars + Tactical Item Slots */}
          <div className="flex flex-col gap-1">
            <div className="hidden md:flex items-center gap-2 text-[9px] font-mono tabular-nums">
              <div className="flex items-center gap-1 flex-1">
                <span className="text-[#7ec6ff]">NL</span>
                <div className="relative flex-1 h-1.5 bg-[#0a101a] rounded-xs overflow-hidden border border-white/15 min-w-[44px]">
                  <div
                    className="absolute inset-0 origin-left bg-[#3b9eff]"
                    style={{transform: `scaleX(${energyRatio})`}}
                  />
                </div>
                <span className="text-[#dce6f5] w-5 text-right">{Math.round(p.energy)}</span>
              </div>
              <div className="flex items-center gap-1 flex-1">
                <span className="text-[#ffcf66]">Nộ</span>
                <div className="relative flex-1 h-1.5 bg-[#0a101a] rounded-xs overflow-hidden border border-white/15 min-w-[44px]">
                  <div
                    className="absolute inset-0 origin-left bg-[#e8962e]"
                    style={{transform: `scaleX(${rageRatio})`}}
                  />
                </div>
                <span className="text-[#dce6f5] w-5 text-right">{Math.round(p.rage)}</span>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {/* [1] Crit & Damage Ammo Buff */}
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTriggerCritBuff();
                }}
                title="Đạn Bạo Kích [1] (+30% Chí mạng, +35% Sát thương · 8s)"
                className="w-9 h-8 sm:w-10 sm:h-9 rounded-xs border flex flex-col items-center justify-center cursor-pointer transition-colors"
                style={{
                  borderColor:
                    p.critBuffRemainingSec > 0
                      ? '#ffcf66'
                      : p.critBuffCharges > 0 && p.critBuffCooldownSec <= 0
                        ? 'rgba(232,150,46,0.65)'
                        : 'rgba(255,255,255,0.14)',
                  backgroundColor:
                    p.critBuffRemainingSec > 0 ? 'rgba(232,150,46,0.24)' : 'rgba(20,30,48,0.88)',
                }}
              >
                <Crosshair className="w-3.5 h-3.5 text-[#ffcf66]" />
                <span className="text-[8px] font-mono text-[#e8edf5] leading-none mt-0.5">
                  {p.critBuffRemainingSec > 0
                    ? `${p.critBuffRemainingSec.toFixed(0)}s`
                    : p.critBuffCooldownSec > 0
                      ? `${Math.ceil(p.critBuffCooldownSec)}s`
                      : `1·${p.critBuffCharges}`}
                </span>
              </button>

              {/* [2] Medkit Heal */}
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTriggerMedkit();
                }}
                title="Hộp Cứu Thương [2] (+85,000 HP · +45,000 Giáp)"
                className="w-9 h-8 sm:w-10 sm:h-9 rounded-xs border flex flex-col items-center justify-center cursor-pointer transition-colors"
                style={{
                  borderColor:
                    p.medkitCharges > 0 && p.medkitCooldownSec <= 0
                      ? 'rgba(74,222,128,0.65)'
                      : 'rgba(255,255,255,0.14)',
                  backgroundColor: 'rgba(20,30,48,0.88)',
                }}
              >
                <Heart className="w-3.5 h-3.5 text-[#4ade80]" />
                <span className="text-[8px] font-mono text-[#e8edf5] leading-none mt-0.5">
                  {p.medkitCooldownSec > 0
                    ? `${Math.ceil(p.medkitCooldownSec)}s`
                    : `2·${p.medkitCharges}`}
                </span>
              </button>

              {/* [3] Shield Recharge */}
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTriggerShieldBoost();
                }}
                title="Giáp Năng Lượng [3] (Đầy giáp · giảm 55% sát thương)"
                className="w-9 h-8 sm:w-10 sm:h-9 rounded-xs border flex flex-col items-center justify-center cursor-pointer transition-colors"
                style={{
                  borderColor:
                    p.shieldBoostRemainingSec > 0
                      ? '#5ff6ff'
                      : p.shieldBoostCharges > 0 && p.shieldBoostCooldownSec <= 0
                        ? 'rgba(91,179,255,0.65)'
                        : 'rgba(255,255,255,0.14)',
                  backgroundColor:
                    p.shieldBoostRemainingSec > 0
                      ? 'rgba(59,158,255,0.24)'
                      : 'rgba(20,30,48,0.88)',
                }}
              >
                <Shield className="w-3.5 h-3.5 text-[#5bb3ff]" />
                <span className="text-[8px] font-mono text-[#e8edf5] leading-none mt-0.5">
                  {p.shieldBoostRemainingSec > 0
                    ? `${p.shieldBoostRemainingSec.toFixed(0)}s`
                    : p.shieldBoostCooldownSec > 0
                      ? `${Math.ceil(p.shieldBoostCooldownSec)}s`
                      : `3·${p.shieldBoostCharges}`}
                </span>
              </button>

              {/* [E] Dual Wield indicator button */}
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTriggerSkillE();
                }}
                title="Skill E — Cầm Hai Tay (Không tốn đạn, giới hạn 1000 viên, nổ cầu điện khi chạm vật thể)"
                className="w-10 h-8 sm:w-11 sm:h-9 rounded-xs border flex flex-col items-center justify-center cursor-pointer transition-colors"
                style={{
                  borderColor: hud.skillActive
                    ? '#5ff6ff'
                    : hud.skillCooldownSec > 0
                      ? 'rgba(255,255,255,0.14)'
                      : 'rgba(95,246,255,0.6)',
                  backgroundColor: hud.skillActive
                    ? 'rgba(95,246,255,0.22)'
                    : 'rgba(20,30,48,0.88)',
                }}
              >
                <span className="text-[9px] font-bold text-[#5ff6ff] leading-none">
                  {hud.skillActive
                    ? `${hud.skillRemainingSec.toFixed(0)}s`
                    : hud.skillCooldownSec > 0
                      ? `${Math.ceil(hud.skillCooldownSec)}s`
                      : 'DUAL'}
                </span>
                <span className="text-[8px] font-mono text-[#dce6f5] leading-none mt-0.5">[E]</span>
              </button>
            </div>
          </div>

          {/* Right Circular Restart / Next Boss Button [N] */}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onNextBoss(b.attackState === 'defeated');
            }}
            title={
              b.attackState === 'defeated'
                ? 'Triệu hồi Boss cấp tiếp [N]'
                : 'Đặt lại trận Boss [N]'
            }
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 border-[#e8962e]/70 bg-[#1a2232] flex flex-col items-center justify-center hover:border-[#ffcf66] transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#ffcf66]" />
            <span className="text-[8px] font-mono font-bold text-[#f8f6f1] leading-none">
              N
            </span>
          </button>
        </div>
      )}

      {/* RIGHT: Compact Weapon Silhouette + Skill E + Ammo Counter */}
      <div
        className="px-2 sm:px-2.5 py-1.5 rounded border border-[#e8962e]/35 flex flex-col items-end gap-0.5 pointer-events-auto shrink-0 w-[142px] sm:w-[158px] md:w-[196px]"
        style={{backgroundColor: DARK_PANEL_BG}}
      >
        <div className="flex items-center justify-between w-full gap-1.5">
          <div className="flex flex-col items-start min-w-0">
            <span
              className="text-[10px] font-semibold leading-tight truncate max-w-[100px] md:max-w-[120px]"
              style={{color: hud.skillActive ? '#5ff6ff' : '#ffcf66'}}
            >
              {hud.skillActive
                ? `2 Tay · ${hud.skillRemainingSec.toFixed(1)}s`
                : '[E] Cầm Hai Tay'}
            </span>
            <span className="text-[9px] text-[#aeb9cc] leading-tight whitespace-nowrap">
              {hud.skillActive
                ? hud.skillOrbShots >= hud.skillOrbShotsRequired
                  ? 'Cầu điện: SẴN'
                  : `Cầu: ${hud.skillOrbShots}/${hud.skillOrbShotsRequired}`
                : `${hud.fireMode === 'auto' ? 'Auto' : 'Burst 3'} [B]`}
            </span>
          </div>
          <div className="hidden md:block shrink-0 scale-75 origin-right -my-1.5 -mr-1">
            <WeaponSilhouetteSvg dualActive={hud.skillActive} />
          </div>
        </div>

        {/* Orb charge bar when Skill E is active */}
        {hud.skillActive && (
          <div className="relative w-full h-1 bg-white/15 rounded-xs overflow-hidden">
            <div
              className="absolute inset-0 origin-left bg-[#5ff6ff]"
              style={{transform: `scaleX(${orbRatio})`}}
            />
          </div>
        )}

        {/* Ammo Display */}
        {hud.skillActive ? (
          <div className="flex items-baseline justify-between w-full gap-1">
            <span className="text-[9px] text-[#5ff6ff] whitespace-nowrap">
              Free ({hud.ammoInMag})
            </span>
            <div className="flex items-baseline gap-1 leading-none">
              <span
                className="text-2xl font-bold tabular-nums"
                style={{
                  fontFamily: 'var(--font-display)',
                  color: hud.skillAmmoLimit - hud.skillShotsFired <= 0 ? '#ef4444' : '#5ff6ff',
                }}
                data-testid="ammo-in-mag"
              >
                {Math.max(0, hud.skillAmmoLimit - hud.skillShotsFired)}
              </span>
              <span
                className="text-[10px] font-mono text-[#9aa3af] tabular-nums"
                data-testid="ammo-reserve"
              >
                /{hud.skillAmmoLimit}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-baseline justify-between w-full gap-1">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerReload();
              }}
              className="text-[9px] text-[#aeb9cc] hover:text-[#e8962e] cursor-pointer whitespace-nowrap"
            >
              {hud.isReloading
                ? `Nạp ${Math.round(hud.reloadProgress * 100)}%`
                : '[R] nạp'}
            </button>
            <div className="flex items-baseline gap-1 leading-none">
              <span
                className="text-2xl font-bold tabular-nums"
                style={{
                  fontFamily: 'var(--font-display)',
                  color:
                    hud.ammoInMag === 0
                      ? '#ef4444'
                      : hud.ammoInMag <= 10
                        ? '#f59e0b'
                        : '#f8f6f1',
                }}
                data-testid="ammo-in-mag"
              >
                {hud.ammoInMag}
              </span>
              <span
                className="text-[10px] font-mono text-[#9aa3af] tabular-nums"
                data-testid="ammo-reserve"
              >
                /{hud.reserveAmmo}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
