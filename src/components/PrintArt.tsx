import React from 'react';
import FastImage from 'react-native-fast-image';
import {
  AppState,
  Animated,
  Image,
  StyleSheet,
  View,
  type DimensionValue,
} from 'react-native';
import Svg, {Path} from 'react-native-svg';
import {useIsFocused} from '@react-navigation/native';
import {useReducedMotion} from '../hooks/useReducedMotion';
import {usePixelPhase} from '../hooks/usePixelPhase';
import {vermilion} from '../theme/colors';

/** 仅索引原稿中独立的插画切片，位置采用宽 360 的稿内坐标。 */
const slices = {
  tape: [require('../assets/pixel/tape.jpg'), 440, 394],
  pier: [require('../assets/pixel/pier.jpg'), 360, 147],
  sun: [require('../assets/pixel/sun.jpg'), 169, 60],
  sunset: [require('../assets/pixel/sunset.jpg'), 360, 655],
  cassette: [require('../assets/pixel/cassette.jpg'), 173, 93],
  village: [require('../assets/pixel/village.jpg'), 348, 101],
  fuji: [require('../assets/pixel/fuji.jpg'), 181, 64],
  scope: [require('../assets/pixel/scope.jpg'), 151, 71],
  sakura: [require('../assets/pixel/sakura.jpg'), 233, 25],
  vinyl: [require('../assets/pixel/vinyl.jpg'), 108, 114],
  shelf: [require('../assets/pixel/shelf.jpg'), 116, 114],
  books: [require('../assets/pixel/books.jpg'), 117, 35],
  store: [require('../assets/pixel/store.jpg'), 360, 79],
  window: [require('../assets/pixel/window.jpg'), 217, 81],
  amplifier: [require('../assets/pixel/amplifier.jpg'), 200, 74],
} as const;
type Scene = keyof typeof slices;
// 图层记录原画上的像素矩形和原画尺寸，避免按设备分别裁切。
type Layer = [number, number, number, number, number, number, number];
const layers: Partial<Record<Scene, Layer[]>> = {
  vinyl: [[require('../assets/pixel/ivy.gif'), 145, 0, 124, 183, 269, 284]],
  scope: [
    [require('../assets/pixel/stargazer.gif'), 305, 88, 52, 70, 357, 168],
  ],
  shelf: [[require('../assets/pixel/reader.gif'), 183, 166, 74, 101, 289, 284]],
  window: [
    [require('../assets/pixel/listener.gif'), 308, 81, 72, 77, 513, 191],
  ],
  fuji: [[require('../assets/pixel/lantern.gif'), 249, 17, 57, 55, 428, 151]],
  amplifier: [
    [require('../assets/pixel/kitten.gif'), 208, 26, 43, 56, 473, 175],
    [require('../assets/pixel/meters.gif'), 178, 101, 106, 18, 473, 175],
  ],
  tape: [
    [require('../assets/pixel/spools.gif'), 214, 143, 132, 63, 440, 394],
    [require('../assets/pixel/headphones.gif'), 68, 179, 118, 104, 440, 394],
    [require('../assets/pixel/melody.gif'), 34, 103, 108, 135, 440, 394],
  ],
  pier: [
    [require('../assets/pixel/platform-tail.gif'), 253, 275, 60, 60, 852, 347],
    [require('../assets/pixel/clouds.gif'), 205, 1, 266, 83, 852, 347],
    [require('../assets/pixel/canopy.gif'), 139, 9, 145, 115, 852, 347],
    [require('../assets/pixel/flowers.gif'), 0, 242, 219, 105, 852, 347],
  ],
  sunset: [
    [require('../assets/pixel/dusk-tail.gif'), 89, 1000, 74, 82, 900, 1638],
    [require('../assets/pixel/surf.gif'), 233, 976, 270, 105, 900, 1638],
  ],
};
type Patch = [
  number,
  number,
  number,
  number,
  'drift' | 'sway' | 'wave' | 'spin',
];
// 裁窗只移动画内物体，小幅往返时边缘由原画自然补足。
const patches: Partial<Record<Scene, Patch[]>> = {
  sun: [[103, 44, 34, 14, 'drift']],

  village: [
    [14, 1, 76, 25, 'sway'],
    [230, 62, 69, 9, 'wave'],
  ],
  cassette: [
    [82, 31, 17, 17, 'spin'],
    [125, 46, 17, 17, 'spin'],
  ],
  sakura: [[24, 3, 66, 18, 'sway']],
  store: [[4, 1, 41, 26, 'sway']],
};
/** 从原稿坐标换算为父级百分比，保持局部图层与底图同步缩放。 */
function pct(value: number, total: number): DimensionValue {
  return ((value * 100) / total + '%') as DimensionValue;
}
/** 按场景叠加局部透明帧，离开页面或减少动态效果时只保留原画。 */
export function PrintArt({scene, animate = true}: {scene: Scene; animate?: boolean}) {
  const [source, w, h] = slices[scene];
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const [foreground, setForeground] = React.useState(
    AppState.currentState === 'active',
  );
  React.useEffect(() => {
    const subscription = AppState.addEventListener('change', state =>
      setForeground(state === 'active'),
    );
    return () => subscription.remove();
  }, []);
  const moving = animate && focused && foreground && !reduced;
  const active = moving && !!patches[scene];
  const phase = usePixelPhase(active, scene === 'cassette' ? 3400 : 7600);
  const range = [0, 0.25, 0.5, 0.75, 1];
  const wave = phase.interpolate({
    inputRange: range,
    outputRange: [0, 3, 0, -3, 0],
  });
  const wind = phase.interpolate({
    inputRange: range,
    outputRange: ['0deg', '3deg', '0deg', '-2deg', '0deg'],
  });
  const spin = phase.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  return (
    <View
      pointerEvents="none"
      accessible={false}
      style={[StyleSheet.absoluteFill, {overflow: 'hidden'}]}>
      <Image
        accessible={false}
        source={source}
        resizeMode="stretch"
        style={styles.image}
      />
      {moving &&
        layers[scene]?.map(
          ([asset, x, y, width, height, fullWidth, fullHeight]) => (
            <FastImage
              key={asset}
              source={asset}
              resizeMode={FastImage.resizeMode.stretch}
              style={{
                position: 'absolute',
                left: pct(x, fullWidth),
                top: pct(y, fullHeight),
                width: pct(width, fullWidth),
                height: pct(height, fullHeight),
              }}
            />
          ),
        )}
      {active &&
        patches[scene]?.map(([x, y, width, height, motion], i) => {
          const rotates = motion === 'spin';
          const transform =
            motion === 'drift'
              ? [{translateX: wave}]
              : motion === 'wave'
              ? [
                  {translateX: wave},
                  {
                    translateY: wave.interpolate({
                      inputRange: [-3, 3],
                      outputRange: [-0.9, 0.9],
                    }),
                  },
                ]
              : [{rotate: motion === 'spin' ? spin : wind}];
          return (
            <View
              key={i}
              style={{
                position: 'absolute',
                left: pct(x, w),
                top: pct(y, h),
                width: pct(width, w),
                height: pct(height, h),
                overflow: 'hidden',
                borderRadius: rotates ? 40 : 2,
              }}>
              <Animated.View style={[StyleSheet.absoluteFill, {transform}]}>
                <Image
                  accessible={false}
                  source={source}
                  resizeMode="stretch"
                  style={{
                    position: 'absolute',
                    left: pct(-x, width),
                    top: pct(-y, height),
                    width: pct(w, width),
                    height: pct(h, height),
                  }}
                />
              </Animated.View>
            </View>
          );
        })}
    </View>
  );
}

/** 复用原型中的印刷波纹，作为栏目装饰，不表示实时数据。 */
export function SoundMark({
  width = 72,
  color = vermilion,
}: {
  width?: number;
  color?: string;
}) {
  return (
    <Svg
      width={width}
      height={12}
      viewBox="0 0 72 12"
      preserveAspectRatio="none">
      <Path
        stroke={color}
        strokeWidth={1.4}
        d="M1 11V8M4 11V5M7 11V7M10 11V4M13 11V1M16 11V6M19 11V3M22 11V7M25 11V8M28 11V6M31 11V4M34 11V2M37 11V6M40 11V8M43 11V7M46 11V6M49 11V4M52 11V8M55 11V7M58 11V5M61 11V3M64 11V6M67 11V8M70 11V9"
      />
    </Svg>
  );
}
const styles = StyleSheet.create({image: {width: '100%', height: '100%'}});
