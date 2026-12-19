import React, {useEffect, useRef} from 'react';
import {
  Animated,
  AppState,
  Easing,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {useReducedMotion} from '../hooks/useReducedMotion';
import {useTheme} from '../theme';
import {vermilion} from '../theme/colors';

/** 唱片馆插画索引。静态引用确保 Metro 离线打包全部场景。 */
const art = {
  coast: require('../assets/pixel/coast.jpg'),
  sunset: require('../assets/pixel/sunset.jpg'),
  tape: require('../assets/pixel/tape.jpg'),
  stars: require('../assets/pixel/stars.jpg'),
  deck: require('../assets/pixel/deck.jpg'),
  crate: require('../assets/pixel/crate.jpg'),
  train: require('../assets/pixel/train.jpg'),
  shop: require('../assets/pixel/shop.jpg'),
  stereo: require('../assets/pixel/stereo.jpg'),
};
type Scene = keyof typeof art;
const cycleMs = 3200;

/** 以场景名和播放状态绘制纯装饰层。切页或切到后台后停掉原生循环。 */
export function PixelScene({
  scene,
  active = true,
}: {
  scene: Scene;
  active?: boolean;
}) {
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const phase = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced || !focused || !active) {
      return;
    }
    const loop = Animated.loop(
      Animated.timing(phase, {
        toValue: 1,
        duration: cycleMs,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      }),
    );
    /** 只在前台运行，重新进入时从第一帧开始。 */
    const sync = (state: string) => {
      loop.stop();
      if (state === 'active') {
        loop.reset();
        loop.start();
      }
    };
    sync(AppState.currentState);
    const subscription = AppState.addEventListener('change', sync);
    return () => {
      subscription.remove();
      loop.stop();
      phase.setValue(0);
    };
  }, [active, focused, phase, reduced]);

  const falling = scene === 'shop' || scene === 'train';
  const sea = scene === 'coast' || scene === 'sunset';
  const music = scene === 'tape' || scene === 'stereo';
  const travel = phase.interpolate({
    inputRange: [0, 1],
    outputRange: falling ? [0, 52] : [0, -18],
  });
  const blink = phase.interpolate({
    inputRange: [0, 0.25, 0.65, 1],
    outputRange: [0, 1, 0.75, 0],
  });
  return (
    <View pointerEvents="none" style={styles.layer} accessible={false}>
      <Image source={art[scene]} style={styles.fill} accessible={false} />
      {active && !reduced && (
        <Animated.View
          style={[
            styles.glints,
            {
              opacity: blink,
              top: sea ? (scene === 'coast' ? '68%' : '55%') : '12%',
              left: falling ? '70%' : sea ? '48%' : '10%',
              transform: [{translateY: sea ? 0 : travel}, {translateX: travel}],
            },
          ]}>
          {music ? (
            <Text style={styles.note}>♫</Text>
          ) : (
            [0, 1, 2, 3, 4].map(i => (
              <View
                key={i}
                style={{
                  position: 'absolute',
                  backgroundColor: falling
                    ? '#ffc5b7'
                    : sea
                    ? '#fffbe4'
                    : vermilion,
                  width: sea ? 7 : 3,
                  height: sea ? 2 : 3,
                  left: i * 11,
                  top: (i * 13) % 21,
                }}
              />
            ))
          )}
        </Animated.View>
      )}
    </View>
  );
}

const chapters = {
  coast: ['01 / DISCOVER', '发现好音乐'],
  tape: ['02 / FOR YOU', '私人选曲'],
  stars: ['03 / LISTENING DNA', '我的听歌偏好'],
  train: ['04 / SEARCH', 'NYAMI'],
  stereo: ['08 / SOUND LAB', '精细调音'],
} as const;

/** 根据栏目布局标题和独立插画，动态字号可把横排标题撑高。 */
export function JournalHeading({
  scene,
  active,
}: {
  scene: keyof typeof chapters;
  active?: boolean;
}) {
  const t = useTheme();
  const [index, title] = chapters[scene];
  const hero = scene === 'coast';
  const compact = scene === 'train';
  const ink = hero ? '#24221F' : t.colors.text;
  const copy = (
    <View style={styles.copy}>
      <Text style={[styles.index, {color: ink}]}>{index}</Text>
      <Text
        accessibilityRole="header"
        style={[
          styles.title,
          {
            color: scene === 'stereo' ? t.colors.primary : ink,
            fontSize: compact ? 18 : hero ? 29 : 24,
          },
        ]}>
        {title}
      </Text>
    </View>
  );
  if (hero) {
    return (
      <View style={[styles.hero, {marginHorizontal: -t.spacing.xl}]}>
        <PixelScene scene={scene} />
        <View style={styles.heroCopy}>{copy}</View>
      </View>
    );
  }
  return (
    <View style={[styles.row, {borderColor: t.colors.divider}]}>
      {copy}
      <View
        style={{flex: 1, aspectRatio: compact || scene === 'stereo' ? 3 : 1.3}}>
        <PixelScene scene={scene} active={active} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {...StyleSheet.absoluteFillObject, overflow: 'hidden'},
  fill: {width: '100%', height: '100%'},
  glints: {position: 'absolute'},
  note: {color: vermilion, fontSize: 18},
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingVertical: 8,
  },
  copy: {flex: 1},
  index: {fontFamily: 'monospace', fontSize: 10, letterSpacing: 1.4},
  title: {fontFamily: 'serif', fontWeight: '700', marginTop: 4},
  hero: {aspectRatio: 2, marginBottom: 14, backgroundColor: '#F7F4EE'},
  heroCopy: {
    width: '60%',
    paddingLeft: 16,
    paddingTop: 8,
    flexDirection: 'row',
  },
});
