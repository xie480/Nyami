import React, {useEffect, useRef} from 'react';
import {Animated} from 'react-native';
import {useReducedMotion} from '../hooks/useReducedMotion';
import {Text, View} from 'react-native';
import Svg, {Circle, Line, Polygon} from 'react-native-svg';
import FastImage from 'react-native-fast-image';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {SoundMark} from './PrintArt';
import {useTheme} from '../theme';
import type {TagPreference, TagProfile} from '../types/domain';

const RADAR_WIDTH = 184;
const RADAR_HEIGHT = 184;
const RADAR_CENTER_X = RADAR_WIDTH / 2;
const RADAR_CENTER_Y = RADAR_HEIGHT / 2;
const RADAR_RADIUS = 87;
const RADAR_RING_LEVELS = [0.25, 0.5, 0.75, 1];
const MAX_RADAR_TAGS = 6;

function getRadarPoint(index: number, count: number, radius: number) {
  const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
  return {
    x: RADAR_CENTER_X + Math.cos(angle) * radius,
    y: RADAR_CENTER_Y + Math.sin(angle) * radius,
  };
}



/** 使用真实标签频次绘制雷达图，首次展示时从中心展开。 */
export const TagProfileRadar = ({
  preferences,
}: {
  preferences: TagPreference[];
}) => {
  const t = useTheme();
  const dimensions = preferences.slice(0, MAX_RADAR_TAGS);
  const reduced = useReducedMotion();
  const reveal = useRef(new Animated.Value(1)).current;
  const visible = dimensions.length > 0;
  useEffect(() => {
    if (reduced || !visible) {
      reveal.setValue(1);
      return;
    }
    reveal.setValue(0.84);
    const animation = Animated.timing(reveal, {
      toValue: 1,
      duration: 360,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [reduced, reveal, visible]);
  if (dimensions.length === 0) {
    return null;
  }

  const maxCount = Math.max(1, ...dimensions.map(item => item.videoCount));
  const axisCount = dimensions.length;
  const ringPoints = (scale: number) =>
    dimensions
      .map((_, index) => getRadarPoint(index, axisCount, RADAR_RADIUS * scale))
      .map(point => `${point.x},${point.y}`)
      .join(' ');
  const dataPoints = dimensions.map((item, index) =>
    getRadarPoint(
      index,
      axisCount,
      RADAR_RADIUS * Math.max(0.12, item.videoCount / maxCount),
    ),
  );

  // 标签放在 SVG 外的独立列，长名称可以换行并撑高图表。
  const bottom = axisCount % 2 === 0 ? axisCount / 2 : -1;
  const right = dimensions.slice(1, Math.ceil(axisCount / 2));
  const left = dimensions.slice(Math.floor(axisCount / 2) + 1).reverse();
  /** 为左右轴留出相等宽度，按从上到下的顺序排列标签。 */
  const labels = (items: TagPreference[], align: 'left' | 'right' | 'center') => (
    <View style={{width: align === 'center' ? '100%' : '25%', justifyContent: 'space-around'}}>
      {items.map(item => (
        <Text key={item.tagId} style={{color: t.colors.textSub, fontSize: 12, lineHeight: 17, paddingVertical: 4, textAlign: align}}>
          {item.tagName}
        </Text>
      ))}
    </View>
  );

  return (
    <View style={{alignItems: 'center'}}>
      {labels([dimensions[0]], 'center')}
      <View style={{width: '100%', maxWidth: 380, flexDirection: 'row'}}>
        {labels(left, 'right')}
        <Animated.View style={{width: '50%', aspectRatio: 1, alignSelf: 'center', transform: [{scale: reveal}]}}>
        <Svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${RADAR_WIDTH} ${RADAR_HEIGHT}`}
          accessible
          accessibilityRole="image"
          accessibilityLabel={`兴趣雷达图，${dimensions
            .map(
              item => `${item.tagName}，出现在 ${item.videoCount} 个收藏视频中`,
            )
            .join('；')}`}>
          {RADAR_RING_LEVELS.map(level => (
            <Polygon
              key={level}
              points={ringPoints(level)}
              fill="none"
              stroke={t.colors.divider}
              strokeWidth={1}
            />
          ))}
          {dimensions.map((item, index) => {
            const endPoint = getRadarPoint(index, axisCount, RADAR_RADIUS);
            return (
              <React.Fragment key={`${item.tagId}:${item.tagName}`}>
                <Line
                  x1={RADAR_CENTER_X}
                  y1={RADAR_CENTER_Y}
                  x2={endPoint.x}
                  y2={endPoint.y}
                  stroke={t.colors.divider}
                  strokeWidth={1}
                />

              </React.Fragment>
            );
          })}
          <Polygon
            points={dataPoints.map(point => `${point.x},${point.y}`).join(' ')}
            fill={t.colors.primary}
            fillOpacity={0.22}
            stroke={t.colors.primary}
            strokeWidth={2.5}
            strokeLinejoin="round"
          />
          {dataPoints.map((point, index) => (
            <Circle
              key={`${dimensions[index].tagId}:${dimensions[index].tagName}`}
              cx={point.x}
              cy={point.y}
              r={4}
              fill={t.colors.primary}
              stroke={t.colors.surface}
              strokeWidth={2}
            />
          ))}
        </Svg>
        </Animated.View>
        {labels(right, 'left')}
      </View>
      {bottom > 0 && labels([dimensions[bottom]], 'center')}
      <View
        style={{
          alignSelf: 'stretch',
          marginTop: t.spacing.xs,
        }}>
        {dimensions.map((item, index) => (
          <View
            key={`${item.tagId}:${item.tagName}`}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              minHeight: 56,
              paddingVertical: t.spacing.xs,
              gap: t.spacing.sm,
              borderBottomWidth: 0.5,
              borderBottomColor: t.colors.divider,
            }}>
            <Text
              style={{
                width: 37,
                color: t.colors.primary,
                fontFamily: 'serif',
                fontSize: 11,
                fontWeight: '700',
              }}>
              NO.{index + 1}
            </Text>
            {item.coverUrl ? (
              <FastImage
                accessible={false}
                source={{uri: item.coverUrl}}
                style={{width: 48, height: 48, borderRadius: 6, backgroundColor: t.colors.surfaceHigh}}
                resizeMode={FastImage.resizeMode.cover}
              />
            ) : (
              <View
                accessible={false}
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 6,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: t.colors.surfaceHigh,
                }}>
                <Icon name="music-note" size={22} color={t.colors.primary} />
              </View>
            )}
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                color: t.colors.text,
                fontSize: t.fontSize.base,
                fontWeight: '600',
              }}>
              {item.tagName}{'\n'}
              <Text style={{color: t.colors.textSub, fontSize: t.fontSize.xs, fontWeight: '400'}}>
                {item.videoCount} 个收藏视频
              </Text>
            </Text>
            <SoundMark width={62} color={t.colors.primary} />
          </View>
        ))}
      </View>
    </View>
  );
};

export const TagProfilePipeline = ({profile}: {profile: TagProfile}) => {
  const t = useTheme();
  const steps = [
    {
      title: '收藏视频',
      detail: '作为画像分析的数据源',
      value: `${profile.totalVideoCount} 个`,
      icon: 'heart-multiple-outline',
    },
    {
      title: '标签解析',
      detail: `${profile.taggedVideoCount} 个视频含可用标签`,
      value: `${profile.resolvedVideoCount}/${profile.totalVideoCount}`,
      icon: 'tag-multiple-outline',
    },
    {
      title: '兴趣维度',
      detail: '按标签覆盖频次形成偏好',
      value: `${profile.preferences.length} 项`,
      icon: 'chart-timeline-variant',
    },
  ] as const;

  return (
    <View style={{marginTop: t.spacing.lg}}>
      {steps.map((step, index) => {
        const isLast = index === steps.length - 1;
        return (
          <View
            key={step.title}
            style={{flexDirection: 'row', minHeight: isLast ? 60 : 70}}>
            <View style={{width: 38, alignItems: 'center'}}>
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: t.colors.primaryLight,
                }}>
                <Icon
                  accessible={false}
                  name={step.icon}
                  size={16}
                  color={t.colors.primary}
                />
              </View>
              {!isLast && (
                <View
                  style={{
                    width: 2,
                    flex: 1,
                    marginVertical: 3,
                    borderRadius: 1,
                    backgroundColor: t.colors.primaryLight,
                  }}
                />
              )}
            </View>
            <View
              style={{
                flex: 1,
                minWidth: 0,
                paddingTop: 2,
                paddingBottom: isLast ? 0 : t.spacing.lg,
              }}>
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: t.spacing.sm,
                }}>
                <Text
                  style={{
                    flexGrow: 1,
                    color: t.colors.text,
                    fontSize: t.fontSize.base,
                    fontWeight: '600',
                  }}>
                  {step.title}
                </Text>
                <Text
                  style={{
                    color: t.colors.primary,
                    fontSize: t.fontSize.sm,
                    fontWeight: '700',
                  }}>
                  {step.value}
                </Text>
              </View>
              <Text
                style={{
                  color: t.colors.textSub,
                  fontSize: t.fontSize.sm,
                  lineHeight: 21,
                  marginTop: t.spacing.xs,
                }}>
                {step.detail}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
};
