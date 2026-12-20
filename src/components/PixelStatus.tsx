import React from 'react';
import {
  Animated,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, {Path, G} from 'react-native-svg';
import {useReducedMotion} from '../hooks/useReducedMotion';
import {usePixelPhase} from '../hooks/usePixelPhase';
import {lightColors, vermilion} from '../theme/colors';

const ink = lightColors.text;
const paper = '#FFE9C2';
const peach = '#F49962';
const loopMs = 1320;
type State = 'loading' | 'searching' | 'audio' | 'idle' | 'missing';

/** 以同一像素网格绘制猫头，偏移量由各个场景决定。 */
function Kitten({x, y}: {x: number; y: number}) {
  return (
    <G transform={'translate(' + x + ' ' + y + ')'}>
      <Path fill={ink} d="M2 0h3v1h2v2h8V1h2V0h3v7h2v6h-3v2H3v-2H0V7h2z" />
      <Path
        fill={paper}
        d="M3 2h1v1h2v1H4v2H3zM18 2h1v4h-1V4h-2V3h2zM7 9h2v3H7zM14 9h2v3h-2z"
      />
      <Path fill={peach} d="M10 12h3v1h-1v1h-1v-1h-1z" />
      <Path
        fill={vermilion}
        d="M0 8h2V6h2V4h3V2h8v2h3v2h2v2h2v5h-4V7h-2V5H6v2H4v6H0z"
      />
    </G>
  );
}

/** 黑胶标签和高光绕中心转动，播放键内用反色轮廓保留可见性。 */
function Record({color}: {color: string}) {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 32 32">
      <Path
        fill={color}
        d="M11 1h10v2h4v2h2v2h2v4h2v10h-2v4h-2v2h-2v2h-4v2H11v-2H7v-2H5v-2H3v-4H1V11h2V7h2V5h2V3h4z"
      />
      <Path fill={vermilion} d="M13 10h6v2h3v8h-3v2h-6v-2h-3v-8h3z" />
      <Path
        fill={peach}
        d="M5 11h2V8h3V6h3v2h-2v2H9v2H7v3H5zM19 24h3v-2h2v-3h2v4h-2v2h-2v1h-3z"
      />
      <Path fill={paper} d="M15 15h2v2h-2z" />
    </Svg>
  );
}

/** 由真实请求状态控制挂载。空态保持静止，移动层只改原生变换。 */
export function PixelStatus({
  state,
  size = 112,
  color = ink,
}: {
  state: State;
  size?: number;
  color?: string;
}) {
  const reduced = useReducedMotion();
  const empty = state === 'idle' || state === 'missing';
  const phase = usePixelPhase(!reduced && !empty, loopMs);
  const unit = size / 48;
  const bob = phase.interpolate({
    inputRange: [0, 0.2, 0.45, 0.72, 1],
    outputRange: [0, -4, 0, -2, 0].map(n => n * unit * (state === 'loading' ? 0.5 : 1)),
  });
  const spin = phase.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const drop = phase.interpolate({
    inputRange: [0, 0.55, 0.75, 1],
    outputRange: [0, 7, 7, 0].map(n => n * unit),
  });
  const compact = state === 'audio' && size <= 48;
  return (
    <View
      pointerEvents="none"
      accessible={false}
      style={{width: size, height: size}}>
      {state === 'audio' ? (
        <>
          {!compact && (
            <Svg width={size} height={size} viewBox="0 0 48 48">
              <Path fill={ink} d="M4 33h4v-3h30v-4h5v7h2v10H3V33z" />
              <Path fill={vermilion} d="M5 35h38v6H5z" />
              <Path fill={paper} d="M10 32h22v2H10zM36 36h4v2h-4z" />
              <Path
                fill={peach}
                d="M35 18h2v4h-2zM39 14h2v8h-2zM43 10h2v12h-2z"
              />
            </Svg>
          )}
          <Animated.View
            style={{
              position: 'absolute',
              left: compact ? 0 : 9 * unit,
              top: compact ? 0 : unit,
              width: compact ? size : 22 * unit,
              height: compact ? size : 22 * unit,
              transform: [{translateY: compact ? 0 : drop}, {rotate: spin}],
            }}>
            <Record color={color} />
          </Animated.View>
        </>
      ) : (
        <>
          <Animated.View
            style={[StyleSheet.absoluteFill, {transform: [{translateY: empty ? 0 : bob}]}]}>
            <Svg width={size} height={size} viewBox="0 0 48 48">
              {state === 'searching' ? (
                <>
                  <Path
                    fill={ink}
                    d="M2 20h5v2h2v4h9v-4h6v6h5v3h-8v2h-6v3H8v-3h3v-3H7v-3H5v-4H2z"
                  />
                  <Kitten x={9} y={11} />
                  <Path
                    fill={peach}
                    d="M1 31h5v1H1zM3 35h3v1H3zM32 12h2v4h-2zM37 10h2v4h-2z"
                  />
                </>
              ) : (
                <Kitten x={13} y={empty ? 14 : 7} />
              )}
            </Svg>
          </Animated.View>
          <Svg width={size} height={size} viewBox="0 0 48 48">
            {state === 'loading' ? (
              <>
                <Path fill={ink} d="M5 20h38v21H5z" />
                <Path fill={vermilion} d="M7 22h34v17H7z" />
                <Path
                  fill={ink}
                  d="M10 25h28v10H10zM12 19h5v4h-5zM31 19h5v4h-5z"
                />
                <Path
                  fill={paper}
                  d="M13 27h6v6h-6zM29 27h6v6h-6zM16 37h16v2H16z"
                />
                <Path fill={peach} d="M21 29h6v2h-6z" />
              </>
            ) : state === 'searching' ? (
              <>
                <Path
                  fill={ink}
                  d="M34 18h8v2h3v3h2v7h-2v3h-3v2h-9v2h-2v3h-4v-4h2v-2h2v-3h-2v-9h2v-2h3z"
                />
                <Path fill={paper} d="M34 21h8v2h2v7h-2v2h-8v-2h-2v-7h2z" />
                <Path
                  fill={vermilion}
                  d="M37 23h5v2h-3v5h-4v-3h2zM29 36h2v2h-2z"
                />
                <Path fill={peach} d="M8 41h14v2H8z" />
              </>
            ) : (
              <>
                <Path
                  fill={ink}
                  d="M5 27h31v-3h2v-6h8v9h-3v4h-2v10h-9v2h-7v2h-4v-2h-7v-2H5z"
                />
                <Path
                  fill={paper}
                  d="M7 31h8v2h7v9h-6v-2H7zM25 33h8v-2h6v9h-8v2h-6zM38 27h2v-7h4v6h-2v3h-4z"
                />
                <Path
                  fill={peach}
                  d="M9 28h27v2h-6v2H17v-2H9zM5 9h2v3h3v2H7v3H5v-3H2v-2h3zM38 7h2v2h2v2h-2v2h-2v-2h-2V9h2z"
                />
                <Path
                  fill={vermilion}
                  d={
                    state === 'idle'
                      ? 'M21 4h8v3h-5v6h-5V9h2z'
                      : 'M20 2h8v2h2v4h-3v2h-3v1h-2V7h5V5h-5v1h-3V4h1zM22 12h3v2h-3z'
                  }
                />
              </>
            )}
          </Svg>
          {state === 'loading' &&
            [16, 32].map(x => (
              <Animated.View
                key={x}
                style={{
                  position: 'absolute',
                  left: (x - 2) * unit,
                  top: 28 * unit,
                  width: 4 * unit,
                  height: 4 * unit,
                  transform: [{rotate: spin}],
                }}>
                <Svg width="100%" height="100%" viewBox="0 0 4 4">
                  <Path fill={ink} d="M1 0h2v1h1v2H3v1H1V3H0V1h1z" />
                </Svg>
              </Animated.View>
            ))}
        </>
      )}
    </View>
  );
}

/** 小范围加载采用错峰跳动的像素块，颜色和外边距由所在控件提供。 */
export function PixelPulse({
  color = lightColors.primary,
  accessibilityLabel = '加载中',
  style,
}: {
  color?: string;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const phase = usePixelPhase(!reduced, 960);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{busy: true}}
      style={[
        {
          height: 24,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}>
      {[0, 1, 2].map(i => (
        <Animated.View
          key={i}
          style={{
            width: 5,
            height: 5,
            marginHorizontal: 1.5,
            backgroundColor: color,
            transform: [
              {
                translateY: phase.interpolate({
                  inputRange: [
                    0,
                    0.1 + i * 0.18,
                    0.26 + i * 0.18,
                    0.42 + i * 0.18,
                    1,
                  ],
                  outputRange: [0, 0, -5, 0, 0],
                }),
              },
            ],
          }}
        />
      ))}
    </View>
  );
}
