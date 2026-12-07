/**
 * 纯 Web Audio API 合成音效系统
 * 无需外部音频素材，支持主线盲打与肉鸽割草的分层打击感音效。
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private muted = false;
  private noiseBuffer: AudioBuffer | null = null;

  /** 按需初始化 AudioContext（浏览器要求用户手势触发），并挂载总线压限器防止连击爆音 */
  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.92;
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-12, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.09, this.ctx.currentTime);
      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  /** 获取带压限的总线输出节点 */
  private getOutputNode(ctx: AudioContext): AudioNode {
    return this.masterGain ?? ctx.destination;
  }

  /** 五声音阶连击音高倍率 + ±2% 拟真微扰，连打流畅悦耳不刺耳 */
  private getComboPitchMult(combo: number): number {
    const pentatonic = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const step = Math.min(pentatonic.length - 1, Math.floor(Math.max(0, combo) / 2));
    const semitone = pentatonic[step] * 0.55;
    const jitter = 1 + (Math.random() - 0.5) * 0.04;
    return Math.pow(2, semitone / 12) * jitter;
  }

  /** 极短瞬态打击点击 + 扎实低中频砍击重锤，赋予每一刀真实的物理力道 */
  private playHitTransient(
    ctx: AudioContext,
    out: AudioNode,
    now: number,
    bodyFreq: number,
    volume: number
  ): void {
    // 1) 低中频入肉重锤（力道核心：快速下潜到 52Hz）
    const punch = ctx.createOscillator();
    const pGain = ctx.createGain();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(Math.max(130, bodyFreq * 0.85), now);
    punch.frequency.exponentialRampToValueAtTime(48, now + 0.068);
    pGain.gain.setValueAtTime(volume * 1.45, now);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    punch.connect(pGain);
    pGain.connect(out);
    punch.start(now);
    punch.stop(now + 0.08);

    // 2) 中频刀锋切入瞬态
    const thump = ctx.createOscillator();
    const tGain = ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(bodyFreq, now);
    thump.frequency.exponentialRampToValueAtTime(Math.max(60, bodyFreq * 0.34), now + 0.042);
    tGain.gain.setValueAtTime(volume * 0.95, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.046);
    thump.connect(tGain);
    tGain.connect(out);
    thump.start(now);
    thump.stop(now + 0.05);

    // 3) 高频脆裂切口噪声
    const click = ctx.createBufferSource();
    click.buffer = this.getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(2900, now);
    hp.Q.value = 1.25;
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(volume * 0.88, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    click.connect(hp);
    hp.connect(cGain);
    cGain.connect(out);
    click.start(now);
    click.stop(now + 0.032);
  }

  /** 生成缓存白噪声 Buffer（用于斩击/爆裂/卡壳音效） */
  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.4);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  /** 主线盲打：清脆机械轴敲击声 */
  public playKeyClick(combo = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const pitchBoost = Math.min(combo, 30) * 8;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520 + pitchBoost, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.045);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  /** 主线盲打：错误提示音 */
  public playKeyError(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.linearRampToValueAtTime(110, now + 0.11);

    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /** 主线盲打：单词完成清脆和弦 */
  public playWordComplete(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [523.25, 659.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.035);
      gain.gain.setValueAtTime(0.06, now + idx * 0.035);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.035 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.035);
      osc.stop(now + idx * 0.035 + 0.15);
    });
  }

  /** 新字母解锁庆祝音效 */
  public playUnlockFanfare(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];

    notes.forEach((freq, i) => {
      const t = now + i * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  /**
   * 肉鸽实战 - 轻击（单字命中）
   * 清脆短音效，音高随连击微升，绝不拖泥带水
   */
  public playLightHit(combo: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 音高按半音微升（上限 24 连击）
    const semitone = Math.min(combo, 24) * 0.5;
    const baseFreq = 440 * Math.pow(2, semitone / 12);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 1.35, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.65, now + 0.055);

    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  /**
   * 肉鸽实战 - 击杀/处决分层音效
   * 1) 瞬态爆点（切入脆响）
   * 2) 低频重击（Sub-bass）
   * 3) 高频斩击/爆裂噪声
   * 4) 金属斩铁泛音（精英/Boss 叠加五度共鸣）
   */
  public playKillExecution(isElite = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    // 层 0：强力入肉脆裂瞬态
    this.playHitTransient(ctx, out, now, isElite ? 280 : 230, isElite ? 0.28 : 0.21);

    // 层 1：Sub-bass 低频重击（深沉下潜到 28Hz，拉满斩断分量）
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(isElite ? 178 : 148, now);
    subOsc.frequency.exponentialRampToValueAtTime(28, now + (isElite ? 0.28 : 0.21));

    subGain.gain.setValueAtTime(isElite ? 0.42 : 0.32, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + (isElite ? 0.3 : 0.23));

    subOsc.connect(subGain);
    subGain.connect(out);
    subOsc.start(now);
    subOsc.stop(now + 0.29);

    // 层 2：斩击/爆裂滤波噪声
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isElite ? 3100 : 2300, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.14);
    filter.Q.value = 1.5;

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(isElite ? 0.24 : 0.17, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(out);
    noise.start(now);
    noise.stop(now + 0.17);

    // 层 3：清脆金属斩铁泛音（精英/Boss 叠加五度泛音共鸣）
    const metalFreqs = isElite ? [1680, 2520] : [1380];
    metalFreqs.forEach((f, idx) => {
      const t = now + idx * 0.018;
      const metal = ctx.createOscillator();
      const metalGain = ctx.createGain();
      metal.type = 'triangle';
      metal.frequency.setValueAtTime(f, t);
      metal.frequency.exponentialRampToValueAtTime(f * 1.48, t + 0.09);
      metalGain.gain.setValueAtTime(isElite ? 0.11 : 0.085, t);
      metalGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      metal.connect(metalGain);
      metalGain.connect(out);
      metal.start(t);
      metal.stop(t + 0.12);
    });
  }

  /** 肉鸽实战 - Shift 切换主副武器机械咔哒音 */
  public playWeaponSwap(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [680, 1020].forEach((f, idx) => {
      const t = now + idx * 0.032;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.05);
    });
  }

  /** 高频触发音效的节流时间戳（防止多把武器/金币同时触发导致爆音） */
  private lastOrbitSoundMs = 0;
  private lastCoinSoundMs = 0;

  /** 肉鸽实战 - 全武器差异化轻击 / 挥砍剑气音效（五声音阶连击上行 + 瞬态切入感） */
  public playWeaponLightHit(style: string, combo: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;
    const pitchMult = this.getComboPitchMult(combo);

    // 统一叠加扎实入肉瞬态，让每一下敲击都有真实挥砍重量
    this.playHitTransient(ctx, out, now, 195 * Math.min(1.22, pitchMult), 0.145);

    if (style === 'blade_wave' || style === 'crystal_katana' || style === 'earth_greatsword') {
      // 挥砍剑气 / 晶蟹太刀 / 裂地重剑：厚重劈砍低频 + 破风撕裂噪声 + 金属剑鸣
      const isHeavy = style === 'earth_greatsword';
      const isCrystal = style === 'crystal_katana';

      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = isHeavy ? 1.1 : 1.75;
      filter.frequency.setValueAtTime((isHeavy ? 1600 : 3200) * pitchMult, now);
      filter.frequency.exponentialRampToValueAtTime(isHeavy ? 240 : 460, now + (isHeavy ? 0.13 : 0.105));
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(isHeavy ? 0.22 : 0.185, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + (isHeavy ? 0.14 : 0.115));
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      noise.start(now);
      noise.stop(now + 0.15);

      // 额外劈砍低中频沉重感（230Hz -> 68Hz），避免只有高频发飘
      const cleaveBody = ctx.createOscillator();
      const cbGain = ctx.createGain();
      cleaveBody.type = 'sawtooth';
      const cbLp = ctx.createBiquadFilter();
      cbLp.type = 'lowpass';
      cbLp.frequency.setValueAtTime(520, now);
      cleaveBody.frequency.setValueAtTime((isHeavy ? 180 : 230) * Math.min(1.15, pitchMult), now);
      cleaveBody.frequency.exponentialRampToValueAtTime(64, now + 0.085);
      cbGain.gain.setValueAtTime(isHeavy ? 0.16 : 0.115, now);
      cbGain.gain.exponentialRampToValueAtTime(0.001, now + 0.092);
      cleaveBody.connect(cbLp);
      cbLp.connect(cbGain);
      cbGain.connect(out);
      cleaveBody.start(now);
      cleaveBody.stop(now + 0.1);

      const bladeOsc = ctx.createOscillator();
      const bladeGain = ctx.createGain();
      bladeOsc.type = isCrystal ? 'sine' : 'triangle';
      bladeOsc.frequency.setValueAtTime((isCrystal ? 1750 : isHeavy ? 310 : 1180) * pitchMult, now);
      bladeOsc.frequency.exponentialRampToValueAtTime(isCrystal ? 880 : isHeavy ? 90 : 420, now + 0.085);
      bladeGain.gain.setValueAtTime(isHeavy ? 0.16 : 0.095, now);
      bladeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      bladeOsc.connect(bladeGain);
      bladeGain.connect(out);
      bladeOsc.start(now);
      bladeOsc.stop(now + 0.1);
      return;
    }

    if (style === 'blood_whip') {
      // 血红恶魔鞭：噼啪抽鞭脆响（高通爆裂 + 鞭尾尖啸）
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2400, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.18, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.065);

      const crack = ctx.createOscillator();
      const cGain = ctx.createGain();
      crack.type = 'sawtooth';
      crack.frequency.setValueAtTime(620 * pitchMult, now);
      crack.frequency.exponentialRampToValueAtTime(2100 * pitchMult, now + 0.04);
      cGain.gain.setValueAtTime(0.08, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      crack.connect(cGain);
      cGain.connect(ctx.destination);
      crack.start(now);
      crack.stop(now + 0.055);
      return;
    }

    if (style === 'whirl_axe' || style === 'boomerang_axe') {
      // 旋风战斧 / 回旋双刃斧：呼呼破空旋转风声
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 3.2;
      bp.frequency.setValueAtTime(650 * pitchMult, now);
      bp.frequency.exponentialRampToValueAtTime(1450 * pitchMult, now + 0.05);
      bp.frequency.exponentialRampToValueAtTime(520, now + 0.11);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      noise.connect(bp);
      bp.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.13);
      return;
    }

    if (style === 'shuriken') {
      // 猩红苦无：锋利手里剑破空咻声
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(2600 * pitchMult, now);
      osc.frequency.exponentialRampToValueAtTime(820, now + 0.055);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.065);
      return;
    }

    if (style === 'ice_lance') {
      // 寒冰圣枪：清冽冰枪破空音
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1680 * pitchMult, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.075);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.085);
      return;
    }

    if (style === 'prism_bow') {
      // 棱镜折射弓：弓弦轻弹 + 晶莹折射泛音
      [980, 1470].forEach((f, i) => {
        const t = now + i * 0.022;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f * pitchMult, t);
        osc.frequency.exponentialRampToValueAtTime(f * 1.25 * pitchMult, t + 0.05);
        gain.gain.setValueAtTime(0.08, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.07);
      });
      return;
    }

    if (style === 'king_bible') {
      // 国王圣经：圣光钟鸣和弦
      [659.25, 987.77].forEach((f) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f * pitchMult, now);
        gain.gain.setValueAtTime(0.065, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.12);
      });
      return;
    }

    if (style === 'pierce_laser') {
      // 离子激光：高频清脆电光扫频
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1250 * pitchMult, now);
      osc.frequency.exponentialRampToValueAtTime(380, now + 0.07);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
      return;
    }

    if (style === 'shotgun_pellet') {
      // 樱花霰弹：短促爆裂噪声 + 脆响
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400 * pitchMult, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.07);
      return;
    }

    if (style === 'rocket') {
      // 火箭筒：低沉推进短音
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240 * pitchMult, now);
      osc.frequency.exponentialRampToValueAtTime(90, now + 0.085);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.095);
      return;
    }

    if (style === 'homing_orb') {
      // 冰霜法杖：清灵魔球叮咚音
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(780 * pitchMult, now);
      osc.frequency.exponentialRampToValueAtTime(1180 * pitchMult, now + 0.06);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.075);
      return;
    }

    this.playLightHit(combo);
  }

  /** 武器自动进化后的轻量回声层：不抢主音，只让阶段变化持续可听 */
  public playWeaponEcho(combo: number, stage: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + 0.035;
    const semitone = Math.min(combo, 24) * 0.45;
    const pitchMult = Math.pow(2, semitone / 12);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = stage >= 3 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime((stage >= 3 ? 620 : 880) * pitchMult, now);
    osc.frequency.exponentialRampToValueAtTime((stage >= 3 ? 430 : 610) * pitchMult, now + 0.08);
    gain.gain.setValueAtTime(0.026 + stage * 0.005, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** 肉鸽实战 - 挥霍穿透剑波呼啸音（居合剑波 / 天丛云） */
  public playSwordWave(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.8;
    bp.frequency.setValueAtTime(2600, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.16);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.16, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.18);

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.15);
    oGain.gain.setValueAtTime(0.075, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  /** 肉鸽实战 - 震地重压 / 裂地大震低频轰鸣 */
  public playSeismicSlam(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.28);
    sGain.gain.setValueAtTime(0.3, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    sub.connect(sGain);
    sGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.31);

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(680, now);
    lp.frequency.exponentialRampToValueAtTime(120, now + 0.22);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.16, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.25);
  }

  /** 肉鸽实战 - 引力黑洞生成低沉吸力脉冲 */
  public playGravityWell(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.32);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  /** 肉鸽实战 - 时空凝滞 / THE WORLD 时间骤降失真重锤音 */
  public playTimeStop(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.42);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2400, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.42);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  /** 肉鸽实战 - 精英破盾清脆碎裂音 */
  public playShieldBreak(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [1320, 1760, 2349].forEach((f, idx) => {
      const t = now + idx * 0.02;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.12);
      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  /** 肉鸽实战 - 护体圣环 / 回旋斧撞击敌人轻巧音效（自带 90ms 节流防爆音） */
  public playOrbitHit(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastOrbitSoundMs < 90) return;
    this.lastOrbitSoundMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.055);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  /** 肉鸽实战 - 经验金币吸附解压叮咚音（自带 80ms 节流） */
  public playCoinPickup(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastCoinSoundMs < 80) return;
    this.lastCoinSoundMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.setValueAtTime(1568, now + 0.028);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /** 肉鸽实战 - 8-bit 连杀阶位升阶播报短音 */
  public playStreakMilestone(tier: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const base = 523.25 * Math.pow(1.12, Math.min(tier, 5));
    const notes = [base, base * 1.25, base * 1.5];
    notes.forEach((f, idx) => {
      const t = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  /** 肉鸽实战 - 武器卡壳（机械卡膛双短音 + 低通阻尼，清晰不刺耳） */
  public playWeaponJam(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.setValueAtTime(102, now + 0.042);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(620, now);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.12);

    const clack = ctx.createBufferSource();
    clack.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900, now);
    bp.Q.value = 2.4;
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.09, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    clack.connect(bp);
    bp.connect(cGain);
    cGain.connect(out);
    clack.start(now);
    clack.stop(now + 0.05);
  }

  /** Boss 词间空格衔接命中：清脆换气双音 */
  public playSpaceLink(combo: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;
    const pitchMult = this.getComboPitchMult(combo);

    this.playHitTransient(ctx, out, now, 260, 0.11);
    [740, 1110].forEach((f, idx) => {
      const t = now + idx * 0.024;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * pitchMult, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.18 * pitchMult, t + 0.065);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.08);
    });
  }

  /** Boss 分裂召唤技能音效：深沉低鸣 + 诡异增四度上扬 */
  public playBossSummon(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(95, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.32);
    sGain.gain.setValueAtTime(0.28, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    sub.connect(sGain);
    sGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.36);

    [311.13, 440, 622.25].forEach((f, idx) => {
      const t = now + idx * 0.04;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.15, t + 0.18);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1600, t);
      gain.gain.setValueAtTime(0.075, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  /** Boss 登场演出：深沉压迫的低频轰鸣 + 不谐和暗金召唤和声 */
  public playBossEntrance(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(78, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 1.05);
    subGain.gain.setValueAtTime(0.34, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.08);
    sub.connect(subGain);
    subGain.connect(out);
    sub.start(now);
    sub.stop(now + 1.1);

    const rumble = ctx.createBufferSource();
    rumble.buffer = this.getNoiseBuffer(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, now);
    lp.frequency.exponentialRampToValueAtTime(90, now + 0.85);
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.001, now);
    rumbleGain.gain.linearRampToValueAtTime(0.2, now + 0.12);
    rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    rumble.connect(lp);
    lp.connect(rumbleGain);
    rumbleGain.connect(out);
    rumble.start(now);
    rumble.stop(now + 1.0);

    [110, 164.81, 233.08].forEach((freq, idx) => {
      const t = now + 0.08 + idx * 0.12;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.08, t + 0.55);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, t);
      filter.frequency.exponentialRampToValueAtTime(360, t + 0.55);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.075, t + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.64);
    });
  }

  /** Boss 暗影飞弹发射：幽异呼啸 + 高频下坠能量 Zap */
  public playBossMissileLaunch(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const whoosh = ctx.createBufferSource();
    whoosh.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.2;
    bp.frequency.setValueAtTime(340, now);
    bp.frequency.exponentialRampToValueAtTime(2400, now + 0.3);
    const whooshGain = ctx.createGain();
    whooshGain.gain.setValueAtTime(0.16, now);
    whooshGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    whoosh.connect(bp);
    bp.connect(whooshGain);
    whooshGain.connect(out);
    whoosh.start(now);
    whoosh.stop(now + 0.36);

    const zap = ctx.createOscillator();
    const zapGain = ctx.createGain();
    zap.type = 'sawtooth';
    zap.frequency.setValueAtTime(1480, now + 0.04);
    zap.frequency.exponentialRampToValueAtTime(210, now + 0.28);
    zapGain.gain.setValueAtTime(0.085, now + 0.04);
    zapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    zap.connect(zapGain);
    zapGain.connect(out);
    zap.start(now + 0.04);
    zap.stop(now + 0.31);

    const shadow = ctx.createOscillator();
    const shadowGain = ctx.createGain();
    shadow.type = 'triangle';
    shadow.frequency.setValueAtTime(92, now);
    shadow.frequency.exponentialRampToValueAtTime(58, now + 0.42);
    shadowGain.gain.setValueAtTime(0.12, now);
    shadowGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    shadow.connect(shadowGain);
    shadowGain.connect(out);
    shadow.start(now);
    shadow.stop(now + 0.45);
  }

  /** 打错惩罚减少 Boss 技能 CD 的短促警示金属音 */
  public playBossCdPenalty(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime + 0.03;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.075);
    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** 棱镜 Boss 虚空光束蓄力：上扬星渊共鸣音 */
  public playBossBeamCharge(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.45);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(600, now);
    lp.frequency.exponentialRampToValueAtTime(2400, now + 0.45);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.32);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  /** 棱镜 Boss 虚空光束发射：贯穿高频能量炮 + 深沉重低音轰鸣 */
  public playBossBeamFire(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(150, now);
    sub.frequency.exponentialRampToValueAtTime(30, now + 0.48);
    sGain.gain.setValueAtTime(0.4, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    sub.connect(sGain);
    sGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.54);

    const beam = ctx.createOscillator();
    const bGain = ctx.createGain();
    beam.type = 'sawtooth';
    beam.frequency.setValueAtTime(920, now);
    beam.frequency.exponentialRampToValueAtTime(220, now + 0.42);
    bGain.gain.setValueAtTime(0.14, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    beam.connect(bGain);
    bGain.connect(out);
    beam.start(now);
    beam.stop(now + 0.48);

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, now);
    bp.frequency.exponentialRampToValueAtTime(480, now + 0.36);
    bp.Q.value = 1.1;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.22, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(out);
    noise.start(now);
    noise.stop(now + 0.4);
  }

  /** 棱镜 Boss 星渊致盲：刺耳闪光高鸣 + 低沉暗影吞没感 */
  public playBossBlind(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    // 高频致盲闪鸣（短暂耳鸣感，低音量不刺耳）
    const ring = ctx.createOscillator();
    const rGain = ctx.createGain();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(1980, now);
    ring.frequency.exponentialRampToValueAtTime(1320, now + 0.55);
    rGain.gain.setValueAtTime(0.09, now);
    rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    ring.connect(rGain);
    rGain.connect(out);
    ring.start(now);
    ring.stop(now + 0.6);

    // 暗影合拢低频吞没
    const veil = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const vGain = ctx.createGain();
    veil.type = 'sawtooth';
    veil.frequency.setValueAtTime(220, now);
    veil.frequency.exponentialRampToValueAtTime(46, now + 0.48);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.48);
    vGain.gain.setValueAtTime(0.24, now);
    vGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    veil.connect(lp);
    lp.connect(vGain);
    vGain.connect(out);
    veil.start(now);
    veil.stop(now + 0.54);
  }

  /** 棱镜 Boss 空间瞬移闪现音效 */
  public playBossBlink(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.16);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  /** 辟邪珠荡魔净化：清亮钟磬和弦 + 低频荡魔气浪 */
  public playWardingPurify(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(160, now);
    sub.frequency.exponentialRampToValueAtTime(52, now + 0.24);
    sGain.gain.setValueAtTime(0.24, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    sub.connect(sGain);
    sGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.28);

    [587.33, 880, 1174.66, 1760].forEach((f, idx) => {
      const t = now + idx * 0.028;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.095, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  /** 肉鸽实战 - 空格 EMP 震荡波 */
  public playEmpBlast(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.35);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.35);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  /** 肉鸽实战 - 连锁闪电 */
  public playChainLightning(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1350, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.09);

    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  /** 肉鸽实战 - 玩家受击 */
  public playPlayerHurt(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.22);

    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  /** 肉鸽实战 - 寒冰新星 / 冻结碎裂 */
  public playFrostNova(shatter = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = shatter ? [1480, 2217, 2960] : [1174, 1568];
    freqs.forEach((f, idx) => {
      const t = now + idx * 0.025;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.75, t + 0.14);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  /** 肉鸽实战 - 业火尸爆 */
  public playCorpseExplode(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.28);
    subGain.gain.setValueAtTime(0.28, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.31);

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.24);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.18, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.26);
  }

  /** 肉鸽实战 - 剑气 6 层全屏十字居合斩 */
  public playCrossSlash(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1760, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.24);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  /** 肉鸽实战 - 羁绊阶数质变解锁音效 */
  public playSynergyUnlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => {
      const t = now + i * 0.05;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  /** 实战 - 自动成长音阶 */
  public playLevelUp(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [440, 554.37, 659.25, 880];
    freqs.forEach((f, i) => {
      const t = now + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }
}

export const audioManager = new AudioManager();
