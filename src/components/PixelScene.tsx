import React, {useEffect, useRef} from 'react';
import {
  Animated,
  AppState,
  Easing,
  type DimensionValue,
  Image,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, {Path} from 'react-native-svg';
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

/** 搜索时沿铁路线追逐音符，结束后保留静止的小猫。 */
function SearchCat({phase}: {phase: Animated.Value}) {
  const stride = phase.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0, 10, 20, 10, 0],
  });
  const bounce = phase.interpolate({
    inputRange: [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1],
    outputRange: [0, -3, 0, -3, 0, -3, 0, -3, 0],
  });
  return (
    <Animated.View
      style={{
        position: 'absolute',
        bottom: 2,
        left: '5%',
        transform: [{translateX: stride}, {translateY: bounce}],
      }}>
      <Svg width={48} height={24} viewBox="0 0 32 16">
        <Path
          fill="#201D1C"
          d="M1 6h4v2h3V7h5V2h2v2h3V2h2v7h-2v2h2v2h-4v-2h-5v2H7v-2h1V10H4V8H1Z"
        />
        <Path fill="#FFF7E7" d="M18 5h1v2h-1z" />
        <Path
          fill="#DE492B"
          d="M13 3h4v1h-2v2h1v3h-4V6h1zM25 2h2v1h2v2h-2v4h-4V7h2z"
        />
      </Svg>
    </Animated.View>
  );
}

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

  const spin = phase.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const needle = phase.interpolate({
    inputRange: [0, 0.2, 0.4, 0.7, 1],
    outputRange: ['-22deg', '26deg', '-8deg', '13deg', '-22deg'],
  });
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
      <Image
        source={art[scene]}
        resizeMode={scene === 'tape' ? 'stretch' : 'cover'}
        style={styles.fill}
        accessible={false}
      />
      {scene === 'coast' && (
        <>
          <Animated.View
            style={{
              position: 'absolute',
              left: '46%',
              top: '24%',
              transform: [{translateX: travel}],
              opacity: blink,
            }}>
            <Svg width={48} height={12} viewBox="0 0 48 12">
              <Path fill="#FFFEFB" d="M0 10h7V7h6V5h5V2h9v3h6v3h7v2h8v2H0z" />
            </Svg>
          </Animated.View>
          <Animated.View style={[styles.crossingLamp, {opacity: blink}]} />
        </>
      )}
      {scene === 'train' && <SearchCat phase={phase} />}
      {/* 旋钮轴心取自对应素材的相对坐标，不对整幅插画做形变。 */}
      {scene === 'tape' &&
        [
          {left: '52%', top: '40%'},
          {left: '77%', top: '49%'},
        ].map(({left, top}) => (
          <Animated.View
            key={left}
            style={[
              styles.reel,
              {
                left: left as DimensionValue,
                top: top as DimensionValue,
                transform: [{rotate: spin}],
              },
            ]}>
            <View style={styles.spoke} />
          </Animated.View>
        ))}
      {scene === 'deck' && (
        <Animated.View style={[styles.disc, {transform: [{rotate: spin}]}]}>
          <View style={styles.spoke} />
        </Animated.View>
      )}
      {scene === 'stereo' &&
        [styles.leftMeter, styles.rightMeter].map((position, i) => (
          <Animated.View
            key={i}
            style={[styles.needle, position, {transform: [{rotate: needle}]}]}>
            <View style={styles.tip} />
          </Animated.View>
        ))}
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
  const {width, fontScale} = useWindowDimensions();
  const [index, title] = chapters[scene];
  const hero = scene === 'coast';
  // 放大字体时将文案移出画面，避开右侧红日和下方房檐。
  const stacked = hero && width / fontScale < 375;
  const compact = scene === 'train';
  const ink = hero && !stacked ? '#24221F' : t.colors.text;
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
  if (stacked) {
    return (
      <View>
        <View style={styles.row}>{copy}</View>
        <View style={styles.hero}>
          <PixelScene scene={scene} />
        </View>
      </View>
    );
  }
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
        style={{
          flex: 1,
          aspectRatio: compact || scene === 'stereo' ? 3 : 1.12,
        }}>
        <PixelScene scene={scene} active={active} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {...StyleSheet.absoluteFillObject, overflow: 'hidden'},
  fill: {width: '100%', height: '100%'},
  reel: {
    position: 'absolute',
    width: 10,
    height: 10,
    marginLeft: -5,
    marginTop: -5,
    borderRadius: 5,
    backgroundColor: '#2D2522',
  },
  spoke: {width: 2, height: 3, marginLeft: 4, backgroundColor: '#FFF3CB'},
  disc: {
    position: 'absolute',
    left: '55%',
    top: '62%',
    width: 12,
    height: 12,
    marginLeft: -6,
    marginTop: -6,
  },
  needle: {position: 'absolute', top: '51%', width: 1, height: '16%'},
  leftMeter: {left: '46%'},
  rightMeter: {left: '56%'},
  tip: {backgroundColor: '#902411', height: '50%'},
  crossingLamp: {
    position: 'absolute',
    left: '87.2%',
    top: '50.6%',
    marginLeft: -3,
    marginTop: -3,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFF3AF',
  },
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
