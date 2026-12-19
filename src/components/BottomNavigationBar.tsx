import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {useActiveTrack} from 'react-native-track-player';
import {GlassView} from './GlassView';
import {MiniPlayer} from './MiniPlayer';
import {useTheme} from '../theme';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useUIStore} from '../store/uiStore';
import {useReducedMotion} from '../hooks/useReducedMotion';

type ActiveTab = 'home' | 'folders' | 'profile' | 'settings' | null;

interface BottomNavigationBarProps {
  navigation: any;
}

const HIDDEN_DOCK_ROUTES = new Set(['Splash', 'Home', 'Player']);
const HOME_DOCK_ROUTES = new Set(['Discover', 'Search', 'PlaylistRecommendations', 'SongRecommendations']);
const FOLDER_DOCK_ROUTES = new Set(['Folders', 'Videos', 'VisibleFolders', 'NoCacheFolders', 'SyncDetails']);

function getActiveTab(routeName: string | null): ActiveTab {
  if (!routeName) return null;
  if (HOME_DOCK_ROUTES.has(routeName)) return 'home';
  if (routeName === 'Settings' || routeName === 'SoundLab') return 'settings';
  if (routeName === 'TagRecommendations') return 'profile';
  if (FOLDER_DOCK_ROUTES.has(routeName)) return 'folders';
  return null;
}

const NAV_ITEMS: Array<{
  key: ActiveTab | 'home';
  title: string;
  icon: string;
  route?: string;
}> = [
  {key: 'home', title: '首页', icon: 'home-variant-outline', route: 'Discover'},
  {key: 'folders', title: '收藏夹', icon: 'folder-outline', route: 'Folders'},
  {
    key: 'profile',
    title: '用户画像',
    icon: 'account-outline',
    route: 'TagRecommendations',
  },
  {key: 'settings', title: '设置', icon: 'cog-outline', route: 'Settings'},
];
const TAB_INDICATOR_DURATION_MS = 150;

/** 应用级播放与导航面板，共用安全区和当前主题材质。 */
const BottomNavigationBarComponent: React.FC<BottomNavigationBarProps> = ({
  navigation,
}) => {
  const t = useTheme();
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const {fontScale} = useWindowDimensions();
  const activeTrack = useActiveTrack();
  const currentRouteName = useUIStore(state => state.currentRouteName);
  const openPlayer = useCallback(
    () => navigation.navigate('Player'),
    [navigation],
  );
  const navigateToTab = useCallback(
    (route: string | undefined) => {
      if (!route || route === currentRouteName) return;
      navigation.navigate(route);
    },
    [currentRouteName, navigation],
  );
  const hasActiveTrack = !!activeTrack;
  const activeTab = getActiveTab(currentRouteName);
  const activeIndex = activeTab
    ? NAV_ITEMS.findIndex(item => item.key === activeTab)
    : -1;
  const [navigationWidth, setNavigationWidth] = useState(0);
  const indicatorTranslateX = useRef(new Animated.Value(0)).current;
  const indicatorWidth = Math.max(
    0,
    (navigationWidth - 8) / NAV_ITEMS.length,
  );
  const glassBackground = t.glass?.colors.glass.bg ?? t.colors.surface;
  const glassBorder = t.glass?.colors.glass.border ??
    (t.isDark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.72)');

  useEffect(() => {
    if (activeIndex < 0 || indicatorWidth === 0) return;
    indicatorTranslateX.stopAnimation();
    Animated.timing(indicatorTranslateX, {
      toValue: activeIndex * indicatorWidth,
      duration: reducedMotion ? 0 : TAB_INDICATOR_DURATION_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [activeIndex, indicatorTranslateX, indicatorWidth, reducedMotion]);

  if (!currentRouteName || HIDDEN_DOCK_ROUTES.has(currentRouteName)) {
    return null;
  }

  return (
    <View
      pointerEvents="box-none"
      style={{
        paddingLeft: Math.max(insets.left, t.glass ? t.spacing.lg : 0),
        paddingRight: Math.max(insets.right, t.glass ? t.spacing.lg : 0),
        backgroundColor: t.glass ? undefined : t.colors.background,
        paddingTop: t.glass ? t.spacing.sm : 0,
        paddingBottom: Math.max(insets.bottom, t.spacing.sm),
      }}>
      <GlassView
        borderRadius={t.glass ? (hasActiveTrack ? 26 : 32) : 0}
        backgroundColor={t.glass ? glassBackground : t.colors.background}
        borderColor={t.glass ? glassBorder : t.colors.divider}
        noShadow>
        <View>
          {hasActiveTrack && (
            <>
              <MiniPlayer
                embedded
                onOpenPlayer={openPlayer}
              />
              <View
                style={{
                  height: StyleSheet.hairlineWidth,
                  marginHorizontal: t.spacing.md,
                  backgroundColor: t.colors.divider,
                }}
              />
            </>
          )}
          <View
            style={{
              minHeight: 62 + Math.max(0, fontScale - 1) * 30,
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 4,
            }}
            onLayout={event => setNavigationWidth(event.nativeEvent.layout.width)}>
            {activeIndex >= 0 && indicatorWidth > 0 && (
              <Animated.View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: 4,
                  top: 0,
                  height: 2,
                  width: indicatorWidth,
                  borderRadius: 27,
                  backgroundColor: t.colors.primary,
                  transform: [{translateX: indicatorTranslateX}],
                }}
              />
            )}
            {NAV_ITEMS.map(item => {
              const selected = item.key === activeTab;
              const disabled = !item.route;
              const tintColor = disabled
                ? t.colors.textHint
                : selected
                  ? t.colors.primary
                  : t.colors.textSub;

              return (
                <TouchableOpacity
                  key={item.key}
                  accessibilityRole="tab"
                  accessibilityLabel={disabled ? `${item.title}（后续开放）` : item.title}
                  accessibilityState={{selected, disabled}}
                  disabled={disabled}
                  onPress={() => navigateToTab(item.route)}
                  activeOpacity={0.75}
                  style={{
                    flex: 1,
                    minHeight: 54 + Math.max(0, fontScale - 1) * 30,
                    paddingVertical: 6,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 27,
                    backgroundColor: 'transparent',
                    opacity: disabled ? 0.58 : 1,
                  }}>
                  <Icon accessible={false} name={selected ? item.icon.replace('-outline', '') : item.icon} size={22} color={tintColor} />
                  <Text
                    numberOfLines={1}
                    style={{
                      color: tintColor,
                      fontSize: t.fontSize.xs,
                      fontWeight: selected ? '600' : '500',
                      marginTop: 2,
                    }}>
                    {item.title}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </GlassView>
    </View>
  );
};

export const BottomNavigationBar = React.memo(BottomNavigationBarComponent);
