/**
 * Hệ thống âm thanh tổng hợp bằng Web Audio API cho trường thử nghiệm Phantom II.
 * Nếu gói tài nguyên có file âm thanh (.wav/.ogg/.mp3), có thể nạp thêm qua loadClipMap().
 */

export class RangeSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private customBuffers: {
    shot?: AudioBuffer;
    reload?: AudioBuffer;
    mode?: AudioBuffer;
    skill?: AudioBuffer;
  } = {};

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const length = Math.floor(this.ctx.sampleRate * 0.25);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public async loadClipMap(audioUrls: Record<string, string>): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const entries = Object.entries(audioUrls);
    const tryDecode = async (keywords: string[]): Promise<AudioBuffer | undefined> => {
      const match = entries.find(([name]) => keywords.some((k) => name.includes(k)));
      if (!match) return undefined;
      try {
        const res = await fetch(match[1]);
        const buf = await res.arrayBuffer();
        return await ctx.decodeAudioData(buf);
      } catch {
        return undefined;
      }
    };

    const [shot, reload, mode, skill] = await Promise.all([
      tryDecode(['fire', 'shot', 'shoot', 'gun']),
      tryDecode(['reload', 'mag', 'clip']),
      tryDecode(['mode', 'switch', 'click']),
      tryDecode(['skill', 'ability', 'overdrive', 'buff']),
    ]);

    this.customBuffers = {shot, reload, mode, skill};
  }

  private playBuffer(buf: AudioBuffer, gainVal: number, rate = 1): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = gainVal;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start();
    return true;
  }

  public playShot(skillActive: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (this.customBuffers.shot) {
      const jitter = 0.94 + Math.random() * 0.12;
      this.playBuffer(
        this.customBuffers.shot,
        0.34,
        skillActive ? jitter * 1.12 : jitter,
      );
      return;
    }

    const now = ctx.currentTime;
    const pitchVar = 0.94 + Math.random() * 0.12;

    // Punch low body
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const baseFreq = skillActive ? 225 : 185;
    osc.frequency.setValueAtTime(baseFreq * pitchVar, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.068);
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.24, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);

    // Crisp suppressed snap noise
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime((skillActive ? 2600 : 1950) * pitchVar, now);
      filter.Q.value = 1.4;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.18, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.06);
    }
  }

  public playDryFire(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.025);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  public playReloadStart(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.customBuffers.reload) {
      this.playBuffer(this.customBuffers.reload, 0.3);
      return;
    }
    const now = ctx.currentTime;
    const tones = [
      {f: 540, t: 0, d: 0.055, g: 0.08},
      {f: 310, t: 0.14, d: 0.09, g: 0.11},
    ];
    for (const s of tones) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(s.f, now + s.t);
      osc.frequency.exponentialRampToValueAtTime(s.f * 0.65, now + s.t + s.d);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(s.g, now + s.t);
      gain.gain.exponentialRampToValueAtTime(0.001, now + s.t + s.d);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + s.t);
      osc.stop(now + s.t + s.d + 0.01);
    }
  }

  public playReloadComplete(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const tones = [
      {f: 420, t: 0, d: 0.06, g: 0.1},
      {f: 840, t: 0.08, d: 0.07, g: 0.12},
    ];
    for (const s of tones) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(s.f, now + s.t);
      osc.frequency.exponentialRampToValueAtTime(s.f * 1.25, now + s.t + s.d);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(s.g, now + s.t);
      gain.gain.exponentialRampToValueAtTime(0.001, now + s.t + s.d);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + s.t);
      osc.stop(now + s.t + s.d + 0.01);
    }
  }

  public playModeSwitch(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.customBuffers.mode) {
      this.playBuffer(this.customBuffers.mode, 0.25);
      return;
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(1120, now + 0.035);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playSkillActivate(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.customBuffers.skill) {
      this.playBuffer(this.customBuffers.skill, 0.34);
      return;
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.24);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playTargetHit(isHeadshot: boolean, eliminated: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freq = isHeadshot ? 1480 : 960;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * (eliminated ? 1.18 : 0.92), now + 0.09);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(eliminated ? 0.16 : 0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (eliminated ? 0.18 : 0.08));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playElectricBallLaunch(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.24);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(950, now);
    filter.Q.value = 2.2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playElectricExplode(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Sub boom (tái dựng eventId=100183 phantom_smg_explode.mp3)
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.36);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(380, now + 0.28);
      filter.Q.value = 1.2;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.24, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.29);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.3);
    }
  }

  public playCritHit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1680, now);
    osc.frequency.exponentialRampToValueAtTime(2240, now + 0.065);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playBossAttackWarn(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(135, now + 0.32);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playBossSlam(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.42);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.36, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  public playPlayerHurt(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.14);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playEmpPulse(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.35);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1200, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  public playHeal(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [523, 659, 784];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.055);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.09, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.2);
    });
  }

  public playBossDefeat(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [220, 330, 440, 554];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.08);
      osc.frequency.exponentialRampToValueAtTime(f * 1.15, now + idx * 0.08 + 0.45);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.14, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.52);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.55);
    });
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
