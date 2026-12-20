import {PixelStatus} from '../PixelStatus';
import {useTheme} from '../../theme';
import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {AlbumTheme} from '../../utils/albumTheme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface Props {
  isPlaying: boolean;
  isBuffering: boolean;
  isResolving: boolean;
  playMode: 'sequential' | 'shuffle';
  theme: AlbumTheme;
  onPlayPause: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSetMode: (mode: 'sequential' | 'shuffle') => void;
  modeDisabled?: boolean;
  compact?: boolean;
}

interface SmallControlProps {
  label: string;
  icon: string;
  color: string;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
}

const SmallControl: React.FC<SmallControlProps> = ({
  label,
  icon,
  color,
  onPress,
  disabled,
  selected,
}) => {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{scale: scale.value}],
  }));

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{disabled: !!disabled, selected}}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => {
        scale.value = withTiming(0.93, {duration: 110});
      }}
      onPressOut={() => {
        scale.value = withTiming(1, {duration: 140});
      }}
      style={[styles.sideButton, animatedStyle, disabled && styles.disabled]}>
      <MaterialCommunityIcons name={icon} size={27} color={color} />
    </AnimatedPressable>
  );
};

export const PlaybackControls: React.FC<Props> = ({
  isPlaying,
  isBuffering,
  isResolving,
  playMode,
  theme,
  onPlayPause,
  onPrevious,
  onNext,
  onSetMode,
  modeDisabled = false,
  compact = false,
}) => {
  const {glass} = useTheme();
  const playScale = useSharedValue(1);
  const playStyle = useAnimatedStyle(() => ({
    transform: [{scale: playScale.value}],
  }));
  const isBusy = isBuffering || isResolving;

  return (
    <View style={[styles.row, compact && styles.compactRow]}>
      <SmallControl
        label={playMode === 'shuffle' ? '随机播放模式' : '切换到随机播放'}
        icon="shuffle-variant"
        color={
          playMode === 'shuffle'
            ? theme.primaryAccent
            : theme.secondaryForeground
        }
        onPress={() => onSetMode('shuffle')}
        disabled={modeDisabled}
        selected={playMode === 'shuffle'}
      />
      <SmallControl
        label="上一首"
        icon="skip-previous"
        color={theme.foreground}
        onPress={onPrevious}
      />
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? '暂停' : '播放'}
        accessibilityState={{busy: isBusy}}
        accessibilityHint={isBusy ? '正在准备音频' : undefined}
        onPress={onPlayPause}
        onPressIn={() => {
          playScale.value = withTiming(0.95, {duration: 120});
        }}
        onPressOut={() => {
          playScale.value = withTiming(1, {duration: 150});
        }}
        style={[styles.playOuter, compact && styles.compactPlay, playStyle]}>
        <LinearGradient
          colors={
            glass
              ? [theme.primaryAccent, theme.secondaryAccent]
              : [theme.foreground, theme.foreground]
          }
          start={{x: 0, y: 0}}
          end={{x: 1, y: 1}}
          style={styles.playGradient}>
          <View style={styles.playGlass}>
            {isBusy ? (
              <PixelStatus state="audio" size={36} color={theme.playForeground}/>
            ) : (
              <MaterialCommunityIcons
                name={isPlaying ? 'pause' : 'play'}
                size={30}
                color={theme.playForeground}
                style={!isPlaying ? styles.playIcon : undefined}
              />
            )}
          </View>
        </LinearGradient>
      </AnimatedPressable>
      <SmallControl
        label="下一首"
        icon="skip-next"
        color={theme.foreground}
        onPress={onNext}
      />
      <SmallControl
        label={playMode === 'sequential' ? '顺序播放模式' : '切换到顺序播放'}
        icon="repeat"
        color={
          playMode === 'sequential'
            ? theme.primaryAccent
            : theme.secondaryForeground
        }
        onPress={() => onSetMode('sequential')}
        disabled={modeDisabled}
        selected={playMode === 'sequential'}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    marginBottom: 7,
  },
  sideButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {opacity: 0.48},
  compactRow: {marginTop: 8, marginBottom: 8},
  compactPlay: {width: 54, height: 54, borderRadius: 36},
  playOuter: {
    width: 58,
    height: 58,
    padding: 3,
    borderRadius: 42,
    shadowColor: '#FFFFFF',
    shadowOpacity: 0.38,
    shadowRadius: 18,
    shadowOffset: {width: 0, height: 0},
    elevation: 10,
  },
  playGradient: {
    flex: 1,
    borderRadius: 42,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.78)',
  },
  playGlass: {
    flex: 1,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.32)',
  },
  playIcon: {transform: [{translateX: -2}]},
});
