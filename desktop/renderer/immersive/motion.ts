/** 将 128 段实时频谱压缩为舞台材质、光照与粒子共用的包络。 */
export type Energy = {bass: number; mid: number; high: number};

export const SILENCE: Energy = {bass: 0, mid: 0, high: 0};
const MID_START = 2;
const HIGH_START = 16;
const HIGH_END = 72;
const BEAT_GAP = 0.21;
const WAVE_SECONDS = 1.24;
const BASS_FLOOR = 0.035;
const BASS_RANGE = 0.092;

/** 计算指定半开区间的峰值和均值，窄带强音与宽带鼓声均能驱动画面。 */
function band(bins: number[], start: number, end: number): number {
  let peak = 0;
  let sum = 0;
  const limit = Math.min(bins.length, end);
  for (let i = start; i < limit; i++) {
    peak = Math.max(peak, bins[i]);
    sum += bins[i];
  }
  return 0.6 * peak + 0.4 * sum / Math.max(1, limit - start);
}

/** 读取 Worklet 的归一化频谱，按每组约 180 Hz 分离低频、主体和泛音。 */
export function readEnergy(bins: number[]): Energy {
  return {
    bass: band(bins, 0, MID_START),
    mid: band(bins, MID_START, HIGH_START),
    high: band(bins, HIGH_START, HIGH_END),
  };
}

/** 按秒数平滑插值。上升快、衰减慢，避免 15 Hz 采样在高刷屏上出现阶梯。 */
export function follow(value: number, target: number, seconds: number): number {
  const time = target > value ? 0.13 : 0.38;
  return value + (target - value) * (1 - Math.exp(-seconds / time));
}

/** 以缓慢跟随的低频均值作为基线，持续低音不会一直触发爆发效果。 */
export class GrooveMotion {
  energy = {...SILENCE};
  pulse = 0;
  // 六个槽位覆盖传播周期，每对数值存储一圈水波的进度和力度。
  readonly waves = new Float32Array(12);
  private cursor = 0;
  private elapsed = WAVE_SECONDS;
  private impulse = 0;
  strength = 0;
  time = 0;
  angle = 0;
  private baseline = 0;
  private armed = true;

  /** 减少动态效果时清除残留波前，保留唱片角度。 */
  quiet(): void {
    this.energy = {...SILENCE};
    this.pulse = 0;
    this.waves.fill(0);
    this.elapsed = WAVE_SECONDS;
    this.impulse = 0;
    this.strength = 0;
    this.baseline = 0;
    this.armed = true;
  }

  /** 按帧间隔和频段能量推进环境，暂停时仅让已有水波和光照自然消退。 */
  advance(seconds: number, target: Energy, playing = true): void {
    if (!playing) target = SILENCE;
    const energy = this.energy;
    energy.bass = follow(energy.bass, target.bass, seconds);
    energy.mid = follow(energy.mid, target.mid, seconds);
    energy.high = follow(energy.high, target.high, seconds);
    // 在平滑前检测短促鼓点。持续低音须先回落才能再次触发，防止反复发波。
    const rise = target.bass - this.baseline;
    this.baseline += rise * (1 - Math.exp(-seconds * 5));
    this.elapsed += seconds;
    for (let i = 0; i < this.waves.length; i += 2) {
      this.waves[i] = Math.min(1, this.waves[i] + seconds / WAVE_SECONDS);
    }
    if (rise < BASS_FLOOR) this.armed = true;
    if (seconds > 0 && this.armed && rise > BASS_FLOOR && this.elapsed >= BEAT_GAP) {
      this.strength = Math.min(1, (rise - BASS_FLOOR) / BASS_RANGE);
      this.elapsed = 0;
      this.waves[this.cursor] = 0;
      this.waves[this.cursor + 1] = this.strength;
      this.cursor = (this.cursor + 2) % this.waves.length;
      this.armed = false;
    }
    // 两级缓动保留起势和余韵，鼓点不改变环境时钟和转盘速度。
    const hit = this.strength * Math.exp(-this.elapsed / .19);
    this.impulse += (hit - this.impulse) * (1 - Math.exp(-seconds / .064));
    this.pulse += (this.impulse - this.pulse) * (1 - Math.exp(-seconds / .085));
    this.time += seconds * .78;
    if (playing) this.angle += seconds * Math.PI / 12;
  }
}
