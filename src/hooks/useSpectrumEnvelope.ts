import {useEffect, useRef, useState} from 'react';

const ATTACK_MS = 280;
const RELEASE_MS = 420;

/**
 * 用最后一次真实采样完成收尾。只在启停期间调度帧，快速恢复时沿用当前高度。
 * @param samples 播放中的频段，停播或失去采样时传空数组
 * @param reduced 系统要求减少动态效果时立即切换
 * @returns 当前要绘制的频段和高度、颜色共用的过渡系数
 */
export function useSpectrumEnvelope(samples: number[], reduced: boolean) {
  const active = samples.length > 0;
  const last = useRef<number[]>([]);
  const progress = useRef(0);
  const [gain, setGain] = useState(0);

  useEffect(() => {
    if (samples.length) last.current = samples;
  }, [samples]);

  useEffect(() => {
    const start = progress.current;
    const target = active ? 1 : 0;
    if (reduced || start === target) {
      progress.current = target;
      setGain(target);
      return;
    }

    const duration = active ? ATTACK_MS : RELEASE_MS;
    const started = performance.now();
    let frame: number;
    /** 平滑插值使首尾速度为零，避免暂停时柱条突降。 */
    const step = () => {
      const t = Math.min(1, (performance.now() - started) / duration);
      progress.current = start + (target - start) * t * t * (3 - 2 * t);
      setGain(progress.current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [active, reduced]);

  return {bins: active || gain === 0 ? samples : last.current, gain};
}
