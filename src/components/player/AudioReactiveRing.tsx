import React, {useMemo} from 'react';
import {StyleSheet, View} from 'react-native';
import Svg, {Circle, Defs, LinearGradient, Path, Stop} from 'react-native-svg';
import {useSpectrumEnvelope} from '../../hooks/useSpectrumEnvelope';
import {useSpectrumPoller} from '../../hooks/useSpectrumPoller';
import {AlbumTheme} from '../../utils/albumTheme';

const SPECTRUM_RING_STYLE = {
  barCount: 64,
  maxHeight: 54,
  innerGap: 2,
  frequencyCurve: 2.3,
};
const SPECTRUM_RING_POLL_INTERVAL_MS = 40;
const LEGACY_RING_DIAMETER_GUTTER = 48;
const SPECTRUM_NOISE_GATE = 0.012;
export const AUDIO_REACTIVE_RING_OUTSET = 56;
export const AUDIO_REACTIVE_RING_LAYOUT_GROWTH =
  AUDIO_REACTIVE_RING_OUTSET * 2 - LEGACY_RING_DIAMETER_GUTTER;

interface Props {
  artworkSize: number;
  enabled: boolean;
  isPlaying: boolean;
  sourceKey?: string | null;
  reduceMotion: boolean;
  theme: AlbumTheme;
}

interface RingBarGeometry {
  cosine: number;
  sine: number;
  lowerBin: number;
  upperBin: number;
  binFraction: number;
}

interface RingGeometry {
  center: number;
  innerRadius: number;
  bars: RingBarGeometry[];
}

/** 等角分布圆周采样点，返回每根柱对应的频段与方向。 */
function createRingGeometry(spectrumLength: number, size: number): RingGeometry {
  const center = size / 2;
  const innerRadius =
    center -
    SPECTRUM_RING_STYLE.maxHeight -
    SPECTRUM_RING_STYLE.innerGap;
  const lastBinIndex = Math.max(0, spectrumLength - 1);
  const bars = new Array<RingBarGeometry>(SPECTRUM_RING_STYLE.barCount);

  for (let index = 0; index < SPECTRUM_RING_STYLE.barCount; index += 1) {
    const angle = (index / SPECTRUM_RING_STYLE.barCount) * Math.PI * 2 - Math.PI / 2;
    // 从低到高再折返，避免圆周接缝把最强低音直接接到无声的超高频。
    const distance = Math.min(index, bars.length - index) / (bars.length / 2);
    const binPosition = distance ** SPECTRUM_RING_STYLE.frequencyCurve * lastBinIndex;
    const lowerBin = Math.floor(binPosition);
    bars[index] = {
      cosine: Math.cos(angle),
      sine: Math.sin(angle),
      lowerBin,
      upperBin: Math.min(lastBinIndex, lowerBin + 1),
      binFraction: binPosition - lowerBin,
    };
  }

  return {center, innerRadius, bars};
}

/** 全频均方根驱动共同起伏，局部频段决定各根柱子的差异。 */
function buildRingPath(
  spectrum: number[],
  intensity: number,
  geometry: RingGeometry,
): string {
  const {center, innerRadius, bars} = geometry;
  if (!spectrum.length || !intensity) return '';
  const energy = Math.sqrt(spectrum.reduce((sum, value) =>
    sum + Math.max(0, value - SPECTRUM_NOISE_GATE) ** 2, 0) / spectrum.length);
  const shared = Math.min(0.4, energy * 0.95);
  const pathParts = new Array<string>(bars.length);

  for (let index = 0; index < bars.length; index += 1) {
    const bar = bars[index];
    const lowerValue = Number(spectrum[bar.lowerBin]) || 0;
    const upperValue = Number(spectrum[bar.upperBin]) || 0;
    const rawAmplitude =
      lowerValue + (upperValue - lowerValue) * bar.binFraction;
    const normalizedAmplitude = Math.min(1, Math.max(0, rawAmplitude));
    const visibleAmplitude = normalizedAmplitude <= SPECTRUM_NOISE_GATE
      ? 0
      : Math.pow(
          (normalizedAmplitude - SPECTRUM_NOISE_GATE) /
            (1 - SPECTRUM_NOISE_GATE),
          0.62,
        );
    const length = (shared + (1 - shared) * visibleAmplitude) *
      intensity * SPECTRUM_RING_STYLE.maxHeight;
    const innerX = center + bar.cosine * innerRadius;
    const innerY = center + bar.sine * innerRadius;
    const outerX = center + bar.cosine * (innerRadius + length);
    const outerY = center + bar.sine * (innerRadius + length);
    pathParts[index] =
      `M${innerX.toFixed(1)},${innerY.toFixed(1)}L${outerX.toFixed(1)},${outerY.toFixed(1)}`;
  }

  return pathParts.join('');
}

export const AudioReactiveRing: React.FC<Props> = React.memo(
  ({artworkSize, enabled, isPlaying, sourceKey, reduceMotion, theme}) => {
    const shouldAnimate = enabled && isPlaying && !reduceMotion;
    const {spectrum} = useSpectrumPoller(
      shouldAnimate,
      SPECTRUM_RING_POLL_INTERVAL_MS,
      SPECTRUM_RING_STYLE.barCount,
      false,
      sourceKey,
    );
    const {bins, gain} = useSpectrumEnvelope(shouldAnimate ? spectrum : [], reduceMotion);
    const ringSize = artworkSize + AUDIO_REACTIVE_RING_OUTSET * 2;
    const ringGeometry = useMemo(
      () => createRingGeometry(bins.length, ringSize),
      [ringSize, bins.length],
    );
    const ringPath = useMemo(
      () => buildRingPath(bins, gain, ringGeometry),
      [gain, ringGeometry, bins],
    );

    return (
      <View
        style={[
          styles.ring,
          {width: ringSize, height: ringSize},
          {opacity: 0.56 + gain * 0.44},
        ]}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <Svg
          width={ringSize}
          height={ringSize}
          viewBox={`0 0 ${ringSize} ${ringSize}`}>
          <Defs>
            <LinearGradient
              id="album-spectrum-gradient"
              x1="0"
              y1="0"
              x2="1"
              y2="1">
              <Stop
                offset="0%"
                stopColor={theme.primaryAccent}
                stopOpacity={0.8}
              />
              <Stop
                offset="100%"
                stopColor={theme.secondaryAccent}
                stopOpacity={0.96}
              />
            </LinearGradient>
          </Defs>
          <Circle
            cx={ringSize / 2}
            cy={ringSize / 2}
            r={ringSize / 2 - 3}
            fill="none"
            stroke="rgba(255,255,255,0.15)"
            strokeWidth={1}
          />
          {!!ringPath && <Path
            d={ringPath}
            fill="none"
            stroke="url(#album-spectrum-gradient)"
            strokeWidth={2.4}
            strokeLinecap="butt"
          />}
        </Svg>
      </View>
    );
  },
);

const styles = StyleSheet.create({
  ring: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FFFFFF',
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 3,
  },
});
