import {PrintArt} from './PrintArt';
import {usePixelPhase} from '../hooks/usePixelPhase';
import React, {useEffect, useRef} from 'react';
import {
  Animated,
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
  radio: require('../assets/pixel/radio.jpg'),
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
/** 以轨道消失点为缩放中心，进入页面时让独立电车图层靠站一次。 */
function ArrivingTram({moving}: {moving: boolean}) {
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!moving) {
      scale.setValue(1);
      return;
    }
    scale.setValue(0.32);
    const approach = Animated.timing(scale, {
      toValue: 1,
      duration: 2400,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
      isInteraction: false,
    });
    approach.start();
    return () => approach.stop();
  }, [moving, scale]);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: '78%',
        top: '54.5%',
        width: '18%',
        height: '27%',
        transform: [{scale}],
      }}>
      <Animated.Image
        accessible={false}
        source={require('../assets/pixel/tram.png')}
        style={{left: '-44%', top: '-10%', width: '100%', height: '100%'}}
      />
    </Animated.View>
  );
}

/** 在导航容器外的弹层绘制耳机猫；弹层关闭后随内容卸载。 */
export function ListeningCat() {
  const reduced = useReducedMotion();
  const phase = usePixelPhase(!reduced);
  const nod = phase.interpolate({
    inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1],
    outputRange: [0, 2, 0, 2, 0, 0],
  });
  return (
    <Animated.View
      accessible={false}
      pointerEvents="none"
      style={{transform: [{translateY: nod}]}}>
      <Svg width={54} height={36} viewBox="0 0 36 24">
        <Path
          fill="#252323"
          d="M6 6h2v2h2v2h8V8h2V6h2v6h2v7h-3v2H7v-2H4v-7h2z"
        />
        <Path
          fill={vermilion}
          d="M4 10V7h2V5h3V3h10v2h3v2h2v3h2v8h-5v-8h1V8h-2V6H8v2H6v2h1v8H2v-8zM30 2h2v2h3v2h-3v5h-5V8h3z"
        />
        <Path fill="#FFF0C7" d="M9 13h3v1H9zM16 13h3v1h-3zM13 15h2v1h-2z" />
      </Svg>
    </Animated.View>
  );
}

const sections = {
  Settings: ['09 / SETTINGS', '设置', 'radio'],
  VisibleFolders: ['10 / HOME FEED', '主页选单', 'shop'],
  NoCacheFolders: ['11 / CACHE', '缓存例外', 'train'],
  SyncDetails: ['12 / SYNC', '收藏同步概览', 'radio'],
  PlaylistRecommendations: ['13 / COLLECTIONS', '合集推荐', 'shop'],
} as const;

/** 根据管理页名称绘制章节编号和横幅，标题保留原生字号缩放。 */
export function SectionCover({page}: {page: keyof typeof sections}) {
  const [index, title, scene] = sections[page];
  const {colors} = useTheme();
  return (
    <View style={{marginVertical: 0}}>
      <Text style={[styles.index, {color: colors.primary}]}>{index}</Text>
      <Text
        accessibilityRole="header"
        style={[
          styles.title,
          {fontSize: 28, color: colors.text, marginTop: 0, marginBottom: 4},
        ]}>
        {title}
      </Text>
      <View style={{aspectRatio: scene === 'radio' ? 804 / 244 : 1254 / 414}}>
        <PixelScene scene={scene} />
      </View>
    </View>
  );
}

/** 搜索结果数量旁的小猫，仅在刷新或加载下一页时跑动。 */
export function RunningCat({active}:{active:boolean}){
 const reduced=useReducedMotion();
 const phase=usePixelPhase(active&&!reduced);
 return <SearchCat phase={phase}/>;
}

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
  const moving = focused && active && !reduced;
  const phase = usePixelPhase(moving);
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
  const music = scene === 'radio' || scene === 'tape' || scene === 'stereo';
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
          <ArrivingTram moving={moving} />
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
            <Svg width="100%" height="100%" viewBox="0 0 10 10">
              <Path fill="#FFF3CB" d="M4 0h2v3H4zM0 5h3v2H0zM7 5h3v2H7z" />
            </Svg>
          </Animated.View>
        ))}
      {scene === 'deck' && (
        <Animated.View style={[styles.disc, {transform: [{rotate: spin}]}]}>
          <Svg width="100%" height="100%" viewBox="0 0 10 10">
            <Path fill="#FFF3CB" d="M4 0h2v3H4zM0 5h3v2H0zM7 5h3v2H7z" />
          </Svg>
        </Animated.View>
      )}
      {(scene === 'stereo' || scene === 'radio') &&
        (scene === 'radio'
          ? [styles.radioLeft, styles.radioRight]
          : [styles.leftMeter, styles.rightMeter]
        ).map((position, i) => (
          <Animated.View
            key={i}
            style={[styles.needle, position, {transform: [{rotate: needle}]}]}>
            <Svg
              width={2}
              height="100%"
              viewBox="0 0 2 20"
              preserveAspectRatio="none">
              <Path fill="#902411" d="M0 0h2v11H0z" />
            </Svg>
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
          <Svg width={60} height={30} viewBox="0 0 60 30">
            <Path
              fill={falling ? '#ffc5b7' : sea ? '#fffbe4' : vermilion}
              d={
                music
                  ? 'M10 6h4V4h8v14h-6v-4h4V8h-8v13H6v-4h4zM32 1h3v2h4v4h-4v7h-7v-4h4z'
                  : sea
                  ? 'M1 4h9v2H1zM11 12h15v2H11zM30 8h6v2h-6zM38 16h12v2H38zM24 19h4v2h-4z'
                  : falling
                  ? 'M0 8h4V6h3v4H4v2H0zM23 16h3v2h4v3h-7zM48 6h3V4h4v4h-3v2h-4z'
                  : 'M4 2h2v3h3v2H6v3H4V7H1V5h3zM30 14h3v4h4v3h-4v4h-3v-4h-4v-3h4zM52 1h2v2h2v2h-2v2h-2V5h-2V3h2z'
              }
            />
          </Svg>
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
  if (scene==='coast')return <View style={{width:'100%'}}><View style={{flexDirection:'row',minHeight:60}}><View style={{flex:1,paddingLeft:13,justifyContent:'center'}}><Text style={[styles.index,{color:t.colors.text}]}>{index}</Text><Text accessibilityRole='header' adjustsFontSizeToFit numberOfLines={1} style={[styles.title,{fontSize:33,color:t.colors.text,marginTop:0}]}>{title}</Text></View><View style={{width:'46.94%',aspectRatio:169/60}}><PrintArt scene='sun'/></View></View><View style={{width:'100%',aspectRatio:360/147,marginTop:-1}}><PrintArt scene='pier'/></View></View>;
  const hero = false;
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
  radioLeft: {left: '63%', top: '58%', height: '14%'},
  radioRight: {left: '70%', top: '58%', height: '14%'},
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
