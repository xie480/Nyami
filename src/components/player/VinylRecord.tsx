import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Animated as RNAnimated, StyleSheet, View} from 'react-native';
import FastImage from 'react-native-fast-image';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import {AlbumTheme} from '../../utils/albumTheme';
import {
  AUDIO_REACTIVE_RING_OUTSET,
  AudioReactiveRing,
} from './AudioReactiveRing';

interface Props {
  artworkUri?: string;
  sourceKey?: string | null;
  size: number;
  isPlaying: boolean;
  isVisible: boolean;
  reduceMotion: boolean;
  theme: AlbumTheme;
}

interface CoverLayers {
  current?: string;
  previous?: string;
  currentLoaded: boolean;
}

export const VinylRecord: React.FC<Props> = ({
  artworkUri,
  sourceKey,
  size,
  isPlaying,
  isVisible,
  reduceMotion,
  theme,
}) => {
  const rotation = useSharedValue(0);
  const rotationOffset = useSharedValue(0);
  const artworkFade = useRef(new RNAnimated.Value(1)).current;
  const currentArtwork = useRef(artworkUri);
  const [coverLayers, setCoverLayers] = useState<CoverLayers>({
    current: artworkUri,
    currentLoaded: Boolean(artworkUri),
  });
  const shouldSpin = isPlaying && isVisible && !reduceMotion;
  const previousCoverOpacity = useMemo(
    () => artworkFade.interpolate({inputRange: [0, 1], outputRange: [1, 0]}),
    [artworkFade],
  );

  useEffect(() => {
    cancelAnimation(rotation);
    if (shouldSpin) {
      rotation.value = withRepeat(
        withTiming(1, {duration: 22000, easing: Easing.linear}),
        -1,
        false,
      );
    } else {
      rotationOffset.value =
        (rotationOffset.value + rotation.value * 360) % 360;
      rotation.value = 0;
    }
    return () => cancelAnimation(rotation);
  }, [rotation, rotationOffset, shouldSpin]);

  const fadeToCurrentCover = useCallback(
    (uri?: string) => {
      if (currentArtwork.current !== uri) {
        return;
      }
      if (!isVisible) {
        artworkFade.stopAnimation();
        artworkFade.setValue(1);
        setCoverLayers({current: uri, currentLoaded: true});
        return;
      }
      RNAnimated.timing(artworkFade, {
        toValue: 1,
        duration: 480,
        useNativeDriver: true,
      }).start(({finished}) => {
        if (finished && currentArtwork.current === uri) {
          setCoverLayers(current => ({
            current: current.current,
            currentLoaded: true,
          }));
        }
      });
    },
    [artworkFade, isVisible],
  );

  useEffect(() => {
    if (!isVisible) {
      currentArtwork.current = artworkUri;
      artworkFade.stopAnimation();
      artworkFade.setValue(1);
      setCoverLayers({current: artworkUri, currentLoaded: true});
      return;
    }
    if (currentArtwork.current === artworkUri) {
      return;
    }
    currentArtwork.current = artworkUri;
    setCoverLayers(current => ({
      current: artworkUri,
      previous: current.currentLoaded
        ? current.current
        : current.previous || current.current,
      currentLoaded: false,
    }));
    artworkFade.stopAnimation();
    artworkFade.setValue(0);
    if (!artworkUri) {
      fadeToCurrentCover(undefined);
    }
  }, [artworkFade, artworkUri, fadeToCurrentCover, isVisible]);

  const spinningStyle = useAnimatedStyle(() => ({
    transform: [{rotateZ: `${rotationOffset.value + rotation.value * 360}deg`}],
  }));
  const recordSize = Math.max(96, size);
  const stageSize = recordSize + AUDIO_REACTIVE_RING_OUTSET * 2;

  return (
    <Animated.View
      style={[
        styles.stage,
        {width: stageSize, height: stageSize},
        spinningStyle,
      ]}>
      <AudioReactiveRing
        artworkSize={recordSize}
        enabled={isVisible}
        isPlaying={isPlaying}
        sourceKey={sourceKey}
        reduceMotion={reduceMotion}
        theme={theme}
      />
      <View
        style={[
          styles.record,
          {width: recordSize, height: recordSize, borderRadius: recordSize / 2},
        ]}>
        {/* 同心刻纹随唱片整体转动，封面只占中央标签区域。 */}
        {[0.03, 0.055, 0.09, 0.13, 0.16, 0.2, 0.24].map(inset => (
          <View
            key={inset}
            style={[styles.groove, {margin: recordSize * inset}]}
          />
        ))}
        <View
          style={[
            styles.artworkFrame,
            {borderRadius: recordSize / 2, margin: recordSize * 0.26},
          ]}>
          <RNAnimated.View
            style={[styles.artworkClip, {borderRadius: recordSize / 2}]}>
            {coverLayers.previous ? (
              <RNAnimated.View
                style={[
                  StyleSheet.absoluteFill,
                  {opacity: previousCoverOpacity},
                ]}>
                <FastImage
                  source={{uri: coverLayers.previous}}
                  style={StyleSheet.absoluteFill}
                  resizeMode={FastImage.resizeMode.cover}
                />
              </RNAnimated.View>
            ) : null}
            {coverLayers.current ? (
              <RNAnimated.View
                style={[StyleSheet.absoluteFill, {opacity: artworkFade}]}>
                <FastImage
                  key={coverLayers.current}
                  source={{uri: coverLayers.current}}
                  style={StyleSheet.absoluteFill}
                  resizeMode={FastImage.resizeMode.cover}
                  onLoad={() => fadeToCurrentCover(coverLayers.current)}
                  onError={() => {
                    if (currentArtwork.current === coverLayers.current) {
                      const fallbackArtwork = coverLayers.previous;
                      currentArtwork.current = fallbackArtwork;
                      setCoverLayers({
                        current: fallbackArtwork,
                        currentLoaded: true,
                      });
                      artworkFade.setValue(1);
                    }
                  }}
                />
              </RNAnimated.View>
            ) : null}
          </RNAnimated.View>
          <View style={styles.innerHighlight} pointerEvents="none" />
          <View style={styles.hub} pointerEvents="none" />
        </View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  record: {
    backgroundColor: '#111014',
    borderColor: '#35303A',
    borderWidth: 1.5,
    shadowColor: '#0A0D12',
    shadowOffset: {width: 0, height: 18},
    shadowOpacity: 0.24,
    shadowRadius: 24,
    elevation: 14,
  },
  groove: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 1,
    borderRadius: 999,
    borderColor: '#28262C',
    borderRightColor: '#49454A',
    borderLeftColor: '#3E3941',
  },
  artworkFrame: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  artworkClip: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  innerHighlight: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    borderRadius: 999,
  },
  hub: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 13,
    left: '50%',
    top: '50%',
    marginLeft: -5,
    marginTop: -5,
    backgroundColor: '#111014',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
    shadowColor: '#FFFFFF',
    shadowOpacity: 0.48,
    shadowRadius: 8,
    elevation: 4,
  },
});
