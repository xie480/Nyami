import React, {useEffect, useState} from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import {AlbumTheme} from '../../utils/albumTheme';
import {
  getSleepTimerEndAt,
  subscribeSleepTimer,
} from '../../services/sleepTimer';

interface Props {
  theme: AlbumTheme;
  onQueue: () => void;
  onEffects: () => void;
  onTimer: () => void;
  onMore: () => void;
  compact?: boolean;
}

interface ActionProps {
  label: string;
  icon: string;
  color: string;
  accessibilityLabel?: string;
  disabled?: boolean;
  onPress?: () => void;
}

const Action: React.FC<ActionProps> = ({
  label,
  icon,
  color,
  accessibilityLabel,
  disabled,
  onPress,
}) => (
  <TouchableOpacity
    accessibilityRole="button"
    accessibilityLabel={
      disabled ? `${label}，当前不可用` : accessibilityLabel ?? label
    }
    disabled={disabled}
    accessibilityState={{disabled: !!disabled}}
    onPress={onPress}
    activeOpacity={0.72}
    style={[styles.action, disabled && styles.disabled]}>
    <MaterialCommunityIcons name={icon} size={25} color={color} />
    <Text style={[styles.label, {color}]} numberOfLines={1}>
      {label}
    </Text>
  </TouchableOpacity>
);

export const PlayerActionPanel: React.FC<Props> = ({
  theme,
  onQueue,
  onEffects,
  onTimer,
  onMore,
  compact = false,
}) => {
  const isFocused = useIsFocused();
  const [timerActive, setTimerActive] = useState(() => {
    const endsAt = getSleepTimerEndAt();
    return endsAt !== null && endsAt > Date.now();
  });

  useEffect(() => {
    if (!isFocused) {
      return;
    }
    const updateTimerState = () => {
      const endsAt = getSleepTimerEndAt();
      setTimerActive(endsAt !== null && endsAt > Date.now());
    };
    const unsubscribe = subscribeSleepTimer(updateTimerState);
    const interval = setInterval(updateTimerState, 1000);
    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [isFocused]);

  return (
    <View style={[styles.panel, compact && styles.compactPanel]}>
      <Action
        label="播放列表"
        icon="playlist-music"
        color={theme.foreground}
        onPress={onQueue}
      />
      <Action
        label="音效"
        icon="tune-variant"
        color={theme.foreground}
        onPress={onEffects}
      />
      <Action
        label={timerActive ? '定时中' : '定时'}
        icon={timerActive ? 'timer-sand' : 'timer-outline'}
        color={timerActive ? theme.primaryAccent : theme.foreground}
        accessibilityLabel={timerActive ? '查看或取消定时暂停' : '设置定时暂停'}
        onPress={onTimer}
      />
      <Action
        label="更多"
        icon="dots-horizontal"
        color={theme.foreground}
        onPress={onMore}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  panel: {
    minHeight: 88,
    flexDirection: 'row',
    alignItems: 'center',
  },
  compactPanel: {minHeight: 72},
  action: {
    minWidth: 64,
    minHeight: 64,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  label: {fontSize: 12, fontWeight: '500', marginTop: 5},
  disabled: {opacity: 0.52},
});
