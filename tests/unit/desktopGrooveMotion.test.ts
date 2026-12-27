import {
  follow,
  GrooveMotion,
  readEnergy,
  SILENCE,
} from '../../desktop/renderer/immersive/motion';

describe('桌面唱片律动', () => {
  it('持续低音上的短鼓点能激发向外传播的波前，微小起伏不重触发', () => {
    const motion = new GrooveMotion();
    const bed = {...SILENCE, bass: 0.75};
    for (let i = 0; i < 120; i++) motion.advance(1 / 60, bed);
    motion.advance(1 / 15, {...bed, bass: 0.77});
    expect(motion.pulse).toBeLessThan(0.02);
    motion.advance(1 / 15, {...bed, bass: 0.87});
    expect(motion.strength).toBeGreaterThan(0.78);
    expect(motion.waves[2]).toBe(0);
    for (let i = 0; i < 20; i++) motion.advance(1 / 60, bed);
    expect(motion.waves[2]).toBeGreaterThan(0.25);
    expect(motion.pulse).toBeLessThan(0.4);
    motion.quiet();
    expect(motion.strength).toBe(0);
    expect(motion.pulse).toBe(0);
  });

  it('连续重拍保留上一圈水波，光照平滑且环境与唱片匀速', () => {
    const motion = new GrooveMotion();
    const idle = new GrooveMotion();
    let peak = 0;
    for (let i = 0; i < 60; i++) {
      const before = motion.pulse;
      motion.advance(1 / 60, {...SILENCE, bass: i % 20 < 4 ? 1 : 0});
      idle.advance(1 / 60, SILENCE);
      peak = Math.max(peak, motion.pulse);
      expect(Math.abs(motion.pulse - before)).toBeLessThan(.09);
    }
    expect(peak).toBeGreaterThan(.35);
    expect(motion.waves[0]).toBeGreaterThan(motion.waves[2]);
    expect(motion.waves[2]).toBeGreaterThan(motion.waves[4]);
    expect(motion.waves[5]).toBe(1);
    expect(motion.time).toBe(idle.time);
    expect(motion.angle).toBe(idle.angle);
    motion.quiet();
    expect(motion.waves.every(value => value === 0)).toBe(true);
  });

  it('空频谱和静音不会产生模拟鼓点', () => {
    const motion = new GrooveMotion();
    motion.advance(0.1, readEnergy([]));
    expect(motion.energy).toEqual(SILENCE);
    expect(motion.pulse).toBe(0);
    expect(motion.angle).toBeGreaterThan(0);
  });

  it('分别识别低音、中频和高频并忽略超高频噪声', () => {
    const bins = new Array(128).fill(0);
    bins[110] = 1;
    expect(readEnergy(bins)).toEqual(SILENCE);
    bins[1] = 1;
    expect(readEnergy(bins)).toEqual({bass: 0.8, mid: 0, high: 0});
    bins[2] = 1;
    bins[16] = 1;
    expect(readEnergy(bins).mid).toBeGreaterThan(0.6);
    expect(readEnergy(bins).high).toBeGreaterThan(0.6);
  });

  it('低音起始出现峰值，持续低音回落，停帧不会改变角度', () => {
    const motion = new GrooveMotion();
    const bass = {...SILENCE, bass: 0.9};
    motion.advance(0.1, bass);
    expect(motion.strength).toBeGreaterThan(0.8);
    for (let i = 0; i < 180; i++) {
      motion.advance(1 / 60, bass);
    }
    expect(motion.pulse).toBeLessThan(0.01);
    const angle = motion.angle;
    motion.advance(0, SILENCE);
    expect(motion.angle).toBe(angle);
  });

  it('不同刷新率下包络按同一时间常数衰减', () => {
    expect(follow(1, 0, 0.1)).toBeCloseTo(follow(follow(1, 0, 0.05), 0, 0.05), 6);
  });
});
