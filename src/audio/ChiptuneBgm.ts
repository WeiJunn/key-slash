/**
 * 纯 Web Audio API 硬核 8-bit 街机（Chiptune）动态合成 BGM 引擎
 * - 经典红白机音色：三角波疾走低音 + 方波主旋律 + 16分高速琶音 + 噪声鼓点
 * - 随实时连击数（combo）与 Boss 战状态动态叠加声部与提速，支持独立开关
 */

// MIDI 音高转频率
function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// 普通战斗 32 步（2 小节，16分音符）A 小调街机进行：Am -> F -> C -> G
const NORMAL_BASS: readonly number[] = [
  45, 45, 57, 45, 45, 57, 48, 45,
  41, 41, 53, 41, 41, 53, 45, 41,
  48, 48, 60, 48, 48, 60, 52, 48,
  43, 43, 55, 43, 43, 55, 47, 43,
];

const NORMAL_LEAD: readonly (number | null)[] = [
  69, null, 72, null, 76, null, 72, 74,
  76, null, 72, null, 69, null, null, null,
  65, null, 69, null, 72, null, 69, 71,
  72, null, 74, null, 71, null, 67, null,
];

// Boss 战高燃 32 步（Phrygian 暗黑小调压迫感）
const BOSS_BASS: readonly number[] = [
  40, 40, 52, 40, 41, 41, 53, 41,
  40, 40, 52, 40, 43, 43, 55, 43,
  40, 40, 52, 40, 41, 41, 53, 41,
  47, 47, 59, 47, 46, 46, 58, 46,
];

const BOSS_LEAD: readonly (number | null)[] = [
  76, 76, null, 77, 76, null, 72, 71,
  76, null, 79, null, 77, 76, 72, null,
  76, 76, null, 81, 79, null, 77, 76,
  74, 76, 77, 79, 76, null, null, null,
];

export class ChiptuneBgm {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timerId: number | null = null;

  private enabled = true;
  private playing = false;
  private step = 0;
  private combo = 0;
  private bossActive = false;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public toggle(): boolean {
    this.enabled = !this.enabled;
    if (!this.enabled) {
      this.stopTimer();
    } else if (this.playing) {
      this.startTimer();
    }
    return this.enabled;
  }

  public setCombatState(combo: number, bossActive: boolean): void {
    this.combo = combo;
    this.bossActive = bossActive;
  }

  public start(): void {
    this.playing = true;
    this.step = 0;
    if (this.enabled) {
      this.startTimer();
    }
  }

  public stop(): void {
    this.playing = false;
    this.stopTimer();
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.15);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private startTimer(): void {
    this.stopTimer();
    // 固定稳健 108 BPM（不变奏、不提速，稳稳配合盲打节奏）
    const fixedStepMs = Math.round((60000 / 108) / 4);
    const tick = () => {
      if (!this.playing || !this.enabled) return;
      this.playStep(this.step);
      this.step = (this.step + 1) % 32;
      this.timerId = window.setTimeout(tick, fixedStepMs);
    };
    tick();
  }

  private stopTimer(): void {
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  private playStep(stepIdx: number): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const bassTrack = this.bossActive ? BOSS_BASS : NORMAL_BASS;
    const leadTrack = this.bossActive ? BOSS_LEAD : NORMAL_LEAD;

    // 1. 稳健 8-bit 三角波低音（仅在偶数步弹奏，不急促）
    if (stepIdx % 2 === 0) {
      const bassNote = bassTrack[stepIdx];
      this.triggerTone(ctx, now, midiToFreq(bassNote), 'triangle', 0.14, 0.055);
    }

    // 2. 利落简洁的 8-bit 鼓点：底鼓（0,8,16,24）、军鼓（4,12,20,28）、轻踩镲（每 2 步）
    if (stepIdx % 8 === 0) {
      this.triggerKick(ctx, now);
    }
    if (stepIdx % 8 === 4) {
      this.triggerSnare(ctx, now);
    }
    if (stepIdx % 4 === 2) {
      this.triggerHat(ctx, now, 0.015);
    }

    // 3. 恒定清脆方波主旋律（无高频琶音、无变奏加速）
    const leadNote = leadTrack[stepIdx];
    if (leadNote !== null) {
      const comboBoost = Math.min(this.combo, 30) * 0.0004;
      this.triggerTone(ctx, now, midiToFreq(leadNote), 'square', 0.15, 0.028 + comboBoost);
    }
  }

  private triggerTone(
    ctx: AudioContext,
    now: number,
    freq: number,
    type: OscillatorType,
    dur: number,
    vol: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  private triggerKick(ctx: AudioContext, now: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(130, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.08);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  private triggerSnare(ctx: AudioContext, now: number): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1900, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.09);
  }

  private triggerHat(ctx: AudioContext, now: number, vol: number): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(7200, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.035);
  }
}

export const chiptuneBgm = new ChiptuneBgm();
