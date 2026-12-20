import {useReducedMotion} from '../../hooks/useReducedMotion';
/**
 * SpectrumView - Native OpenGL 频谱可视化组件
 *
 * 通过 requireNativeComponent 桥接到 android/.../module/SpectrumViewManager.kt，
 * 使用 OpenGL ES 2.0 渲染实时 FFT 频谱、猫耳动态显示和霓虹发光效果。
 *
 * 数据流：useSpectrumPoller → spectrumData prop → SpectrumViewManager → SpectrumGLSurfaceView
 *
 * 增强功能：
 * - 空闲状态检测（无频谱数据时显示呼吸动画占位引导层）
 */
import React, { useEffect, useRef } from 'react';
import {
  requireNativeComponent,
  ViewStyle,
  Platform,
  View,
  Text,
  Animated,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {useTheme} from '../../theme';

interface NativeSpectrumViewProps {
  spectrumData: number[];
  catEarLeft?: number[];
  catEarRight?: number[];
  style?: ViewStyle;
}

// 仅在 Android 上可用，通过 DSPPackage 注册的 "SpectrumView"
const NativeSpectrumView: React.ComponentType<NativeSpectrumViewProps> | null =
  Platform.OS === 'android'
    ? (requireNativeComponent('SpectrumView') as any)
    : null;

interface Props {
  style?: ViewStyle;
  /** 当前歌曲是否处于真实播放状态。 */
  isPlaying: boolean;
  /** 频谱电平 (0~1 归一化值)，推荐 128 bins */
  spectrumData?: number[];
  /** 猫耳左声道数据 (16 bins) */
  catEarLeft?: number[];
  /** 猫耳右声道数据 (16 bins) */
  catEarRight?: number[];
}

/**
 * 判断原生频谱数据是否尚未提供。
 */
function isSpectrumIdle(data: number[]): boolean {
  return !data || data.length === 0;
}

/**
 * 空闲状态呼吸动画占位组件
 */
const IdleOverlay: React.FC<{ style?: ViewStyle; isPlaying: boolean }> = ({
  style,
  isPlaying,
}) => {
  const t = useTheme();
  const reduced = useReducedMotion();
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduced) {
      pulseAnim.setValue(1);
      return;
    }
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.4,
          duration: 1200,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1200,
          useNativeDriver: true,
        }),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [pulseAnim, reduced]);

  return (
    <View
      style={[
        {
          ...StyleSheet.absoluteFillObject,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: t.isDark
            ? 'rgba(0,0,0,0.36)'
            : 'rgba(255,255,255,0.82)',
          borderRadius: 0,
        },
        style,
      ]}
      pointerEvents="none"
    >
      <Animated.View style={{ opacity: pulseAnim, alignItems: 'center' }}>
        <Icon name="waveform" size={27} color={t.colors.primary} style={{marginBottom: 8}} />
        <Text style={{ color: t.colors.text, fontSize: 13, fontWeight: '600' }}>
          {isPlaying ? '正在等待音频采样' : '播放时显示实时频谱'}
        </Text>
        <Text style={{ color: t.colors.textSub, fontSize: 10, marginTop: 4 }}>
          随音乐电平变化
        </Text>
      </Animated.View>
    </View>
  );
};

/**
 * OpenGL 频谱可视化组件
 *
 * 使用方式：
 * ```tsx
 * <SpectrumView style={{ width: '100%', height: 120 }} spectrumData={data} />
 * ```
 */
export const SpectrumView: React.FC<Props> = ({
  style,
  isPlaying,
  spectrumData = [],
  catEarLeft = [],
  catEarRight = [],
}) => {
  const idle = isSpectrumIdle(spectrumData);

  // Android: 渲染 Native OpenGL 组件
  if (NativeSpectrumView) {
    return (
      <View style={[{ position: 'relative' }, style]}>
        <NativeSpectrumView
          style={{ width: '100%', height: '100%' }}
          spectrumData={spectrumData}
          catEarLeft={catEarLeft}
          catEarRight={catEarRight}
        />
        {/* 空闲状态叠加占位层 */}
        {(!isPlaying || idle) && <IdleOverlay isPlaying={isPlaying} />}
      </View>
    );
  }

  // iOS / Fallback: 显示降级占位
  return (
    <View
      style={[
        {
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: 'rgba(0,0,0,0.3)',
          borderRadius: 12,
        },
        style,
      ]}
    >
      <Text style={{ color: '#888', fontSize: 12 }}>
        频谱可视化需要 Android OpenGL 支持
      </Text>
    </View>
  );
};

// 内联 StyleSheet 用于 IdleOverlay
const StyleSheet = {
  absoluteFillObject: {
    position: 'absolute' as const,
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
};
