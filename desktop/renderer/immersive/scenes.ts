import galaxy from './galaxy.webp';
import eclipse from './eclipse.webp';
import aurora from './aurora.webp';

/** 场景构图以原始画幅为单位，着色器和 DOM 封面共用一份投影参数。 */
export const FRAME = {width: 1672, height: 941};
export const SCENES = [
  {
    id: 'galaxy', name: '星海银河', image: galaxy, tint: '#b4bbff',
    x: 1075, y: 446, radius: 603, depth: 0.435, tilt: -18, label: 0.293,
  },
  {
    id: 'eclipse', name: '宇宙黑洞', image: eclipse, tint: '#ffbf80',
    x: 521, y: 475, radius: 355, depth: 0.98, tilt: 0, label: 0.316,
  },
  {
    id: 'aurora', name: '极光冰湖', image: aurora, tint: '#92ffe1',
    x: 836, y: 738, radius: 700, depth: 0.218, tilt: 0, label: 0.286,
  },
] as const;

export type Scene = (typeof SCENES)[number];
export const SCENE_KEY = 'nyami.immersive.scene';

/** 只恢复仍然支持的本机主题，首次进入默认使用银河。 */
export function initialScene(): Scene {
  const id = localStorage.getItem(SCENE_KEY);
  return SCENES.find(scene => scene.id === id) ?? SCENES[0];
}
