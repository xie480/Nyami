import React, {memo} from 'react';
import {StyleProp, ViewStyle} from 'react-native';
import Svg, {Path} from 'react-native-svg';
import {useReducedMotion} from '../hooks/useReducedMotion';
import {useSpectrumEnvelope} from '../hooks/useSpectrumEnvelope';
import {vermilion} from '../theme/colors';

const NOISE_GATE = 0.018;
const IDLE_COLOR = '#958B80';
const CELL_HEIGHT = 2;
const CELL_GAP = 0.65;

interface Props {
  spectrum: number[];
  width: number;
  height?: number;
  style?: StyleProp<ViewStyle>;
}

/** 按低频密、高频疏的分组取真实峰值，返回分段表头的柱高比例。 */
function bandLevel(bins: number[], index: number, count: number) {
  const start = Math.floor(bins.length * (index / count) ** 2);
  const end = Math.ceil(bins.length * ((index + 1) / count) ** 2);
  let peak = 0;
  for (let i = start; i < end; i++) peak = Math.max(peak, bins[i]);
  return Math.min(1, Math.max(0, (peak - NOISE_GATE) / 0.75) ** 0.75);
}

/** 缩小版分段电平表。首行是独立刻度，零输入时没有额外高度。 */
export const LiveSpectrumBars = memo(function LiveSpectrumBars({
  spectrum, width, height = 14, style,
}: Props) {
  const reduced = useReducedMotion();
  const {bins, gain} = useSpectrumEnvelope(spectrum, reduced);
  // 全局卡片仅显示原 17 组的前 14 组，避免将高频空段重新映射到末列。
  const bandCount = width > 60 ? 17 : 7;
  const count = bandCount === 17 ? 14 : bandCount;
  const pitch = width / count;
  const stroke = pitch * 0.62;
  let ticks = '';
  let cells = '';
  for (let i = 0; i < count; i++) {
    const x = (i + 0.5) * pitch;
    const bottom = height - CELL_HEIGHT;
    ticks += `M${x} ${height}v-${CELL_HEIGHT}`;
    const level = bandLevel(bins, i, bandCount) * gain * bottom;
    for (let offset = CELL_GAP; offset < level; offset += CELL_HEIGHT + CELL_GAP) {
      cells += `M${x} ${bottom - offset}v-${Math.min(CELL_HEIGHT, level - offset)}`;
    }
  }
  return (
    <Svg width={width} height={height} style={style}>
      <Path d={ticks} stroke={IDLE_COLOR} strokeWidth={stroke} />
      {gain > 0 && <Path d={ticks + cells} stroke={vermilion} strokeWidth={stroke} opacity={gain} />}
    </Svg>
  );
});
