/** 将 128 段实时频谱压缩为舞台材质、光照与粒子共用的包络。 */
export type Energy = {bass: number; mid: number; high: number};

export const SILENCE: Energy = {bass: 0, mid: 0, high: 0};
const MID_START = 2;
const HIGH_START = 16;
const HIGH_END = 72;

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
  const time = target > value ? 0.042 : 0.24;
  return value + (target - value) * (1 - Math.exp(-seconds / time));
}

/** 以缓慢跟随的低频均值作为基线，持续低音不会一直触发爆发效果。 */
export class GrooveMotion {
  energy = {...SILENCE};
  pulse = 0;
  time = 0;
  angle = 0;
  private baseline = 0;

  /** 传入真实帧间隔和当前三段能量，原地更新材质时钟、唱片角度和瞬态。 */
  advance(seconds: number, target: Energy): void {
    const energy = this.energy;
    energy.bass = follow(energy.bass, target.bass, seconds);
    energy.mid = follow(energy.mid, target.mid, seconds);
    energy.high = follow(energy.high, target.high, seconds);
    this.baseline += (energy.bass - this.baseline) * (1 - Math.exp(-seconds * 3));
    const impact = Math.min(1, Math.max(0, energy.bass - this.baseline) * 4);
    this.pulse = follow(this.pulse, impact, seconds);
    this.time += seconds * (1 + energy.mid * 0.8 + this.pulse * 1.6);
    this.angle += seconds * (Math.PI / 12 + this.pulse * 0.16);
  }
}
