/** 场景构图以原始画幅为单位，着色器和 DOM 封面共用一份投影参数。 */
export const FRAME = {width: 1672, height: 941};
export const ICE_LAKE = {
  id: 'aurora', name: '极光冰湖', tint: '#92ffe1',
  x: 836, y: 738, radius: 700, depth: 0.218, tilt: 0, label: 0.286,
} as const;

export type Scene = typeof ICE_LAKE;
