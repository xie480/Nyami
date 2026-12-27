import React, {useEffect, useRef} from 'react';
import {GrooveMotion, readEnergy, SILENCE} from './motion';
import {createRenderer} from './renderer';
import {FRAME, type Scene} from './scenes';

type StageProps = {
  scene: Scene;
  playing: boolean;
  artwork: string | null;
  bins: number[];
};

const STALE_MS = 350;
const MAX_STEP = 0.08;

/** 显示真实曲目封面。DOM 图片支持无跨域像素读取许可的 CDN 封面。 */
export function VinylStage({scene, playing, artwork, bins}: StageProps): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const motion = useRef(new GrooveMotion());
  const signal = useRef({at: 0, value: SILENCE});
  const active = useRef(playing);
  const refresh = useRef<() => void>();

  useEffect(() => {
    signal.current = {at: performance.now(), value: readEnergy(bins)};
  }, [bins]);

  useEffect(() => {
    active.current = playing;
    refresh.current?.();
  }, [playing]);

  useEffect(() => {
    const surface = canvas.current!;
    const hub = label.current!;
    const stage = surface.parentElement!;
    const root = stage.parentElement!;
    const gl = surface.getContext('webgl2', {alpha: false, antialias: false, depth: false});
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const image = new Image();
    let renderer: ReturnType<typeof createRenderer> | undefined;
    let frame = 0;
    let last = 0;
    let disposed = false;

    /** 只在播放时推进时间。暂停、后台和减弱动效时停止请求连续帧。 */
    function render(now: number): void {
      frame = 0;
      if (disposed || document.hidden) return;
      const state = motion.current;
      const running = active.current && !reduced.matches;
      if (running) {
        const sample = signal.current;
        const live = now - sample.at < STALE_MS;
        state.advance(last ? Math.min(MAX_STEP, (now - last) / 1000) : 0, live ? sample.value : SILENCE);
        last = now;
        frame = requestAnimationFrame(render);
      } else {
        state.energy = {...SILENCE};
        state.pulse = 0;
      }
      renderer?.draw(state);
      hub.style.transform = 'rotate(' + state.angle + 'rad)';
      root.style.setProperty('--impact', String(state.pulse));
    }

    /** 在恢复播放、可见性或画幅变化后仅唤醒一个动画循环。 */
    function restart(): void {
      cancelAnimationFrame(frame);
      last = 0;
      render(performance.now());
    }

    /** 同步舞台的实际显示尺寸，暂停状态也重绘一帧。 */
    function resize(): void {
      renderer?.resize(surface.clientWidth);
      restart();
    }

    /** 设备重置期间使用 CSS 唱片，保留封面和播放操作。 */
    function lost(event: Event): void {
      event.preventDefault();
      renderer = undefined;
      stage.classList.remove('is-lit');
    }

    /** 纹理解码或上下文恢复后重建材质，已离开页面时停止上传。 */
    function install(): void {
      if (disposed || !gl || gl.isContextLost() || !image.naturalWidth) return;
      renderer = createRenderer(gl, scene, image);
      resize();
      stage.classList.add('is-lit');
    }

    stage.classList.remove('is-lit');
    image.onload = install;
    image.src = scene.image;
    surface.addEventListener('webglcontextlost', lost);
    surface.addEventListener('webglcontextrestored', install);
    document.addEventListener('visibilitychange', restart);
    reduced.addEventListener('change', restart);
    const observer = new ResizeObserver(resize);
    observer.observe(surface);
    refresh.current = restart;
    restart();
    return () => {
      disposed = true;
      refresh.current = undefined;
      image.onload = null;
      observer.disconnect();
      reduced.removeEventListener('change', restart);
      document.removeEventListener('visibilitychange', restart);
      surface.removeEventListener('webglcontextlost', lost);
      surface.removeEventListener('webglcontextrestored', install);
      cancelAnimationFrame(frame);
      renderer?.dispose();
    };
  }, [scene]);

  return (
    <div aria-hidden="true" className="vinyl-stage" style={{backgroundImage: 'url(' + scene.image + ')'}}>
      <canvas ref={canvas} />
      <div className="vinyl-plane" style={{
        left: scene.x / FRAME.width * 100 + '%',
        top: scene.y / FRAME.height * 100 + '%',
        width: scene.radius * 200 / FRAME.width + '%',
        transform: 'translate(-50%,-50%) rotate(' + scene.tilt + 'deg) scaleY(' + scene.depth + ')',
      }}>
        <div className="vinyl-label" ref={label} style={{width: scene.label * 100 + '%'}}>
          {artwork && <img key={artwork} alt="" src={artwork} onError={event => {event.currentTarget.hidden = true;}} />}
        </div>
      </div>
    </div>
  );
}
