import {showFailure} from '../services/failureNotice';
import {PixelStatus} from '../components/PixelStatus';
import LinearGradient from 'react-native-linear-gradient';
import {PrintArt} from '../components/PrintArt';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Alert,
  AccessibilityInfo,
  AppState,
  Linking,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  ToastAndroid,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import {useShallow} from 'zustand/react/shallow';
import TrackPlayer, {
  State,
  useActiveTrack,
  usePlaybackState,
} from 'react-native-track-player';
import {
  useFocusEffect,
  useIsFocused,
  useNavigation,
} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {IconButton} from '../components/IconButton';
import {FavoriteFolderPickerSheet} from '../components/FavoriteFolderPickerSheet';
import {ProgressBar} from '../components/ProgressBar';
import {AlbumBackground} from '../components/player/AlbumBackground';
import {PlaybackControls} from '../components/player/PlaybackControls';
import {PlayerActionPanel} from '../components/player/PlayerActionPanel';
import {PlayerMoreSheet} from '../components/player/PlayerMoreSheet';
import {SleepTimerSheet} from '../components/player/SleepTimerSheet';
import {TrackInfo} from '../components/player/TrackInfo';
import {VinylRecord} from '../components/player/VinylRecord';
import {AUDIO_REACTIVE_RING_LAYOUT_GROWTH} from '../components/player/AudioReactiveRing';
import {
  pausePlayback,
  playSpecificPart,
  resumePlayback,
  retryCurrentTrack,
  skipToNext,
  skipToPrevious,
} from '../services/trackPlayer';
import {scheduleSleepTimer} from '../services/sleepTimer';
import {favoriteService} from '../services/favoriteService';
import {createBilibiliVideoUrl} from '../utils/bilibiliVideoUrl';
import {useTheme} from '../theme';
import {useAlbumTheme} from '../hooks/useAlbumTheme';
import {useSettingsStore} from '../store/settingsStore';
import {usePlayerStore} from '../store/playerStore';
import {useFolderDataStore} from '../store/folderDataStore';
import {useAuthStore} from '../store/authStore';
import {useSyncStore} from '../store/syncStore';
import {useProgressStore} from '../store/progressStore';
import {useUIStore} from '../store/uiStore';
import type {OnlineVideoSearchResult} from '../types/domain';

export const PlayerScreen = () => {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const {width: screenWidth, height: screenHeight, fontScale} = useWindowDimensions();
  const [recordSlotHeight, setRecordSlotHeight] = useState(0);

  const {
    storeQueue,
    storeCurrentBvid,
    currentCid,
    isResolving,
    playbackError,
    playMode,
    togglePlayMode,
  } = usePlayerStore(
    useShallow(state => ({
      storeQueue: state.queue,
      storeCurrentBvid: state.currentBvid,
      currentCid: state.currentCid,
      isResolving: state.isResolving,
      playbackError: state.playbackError,
      playMode: state.playMode,
      togglePlayMode: state.togglePlayMode,
    })),
  );

  const {fallbackTrack, fallbackDuration} = useMemo(() => {
    const current = storeQueue.find(video => video.bvid === storeCurrentBvid);
    return {
      fallbackTrack: current
        ? {
            id: current.bvid,
            title: current.title,
            artist: current.upper?.name || '未知歌手',
            artwork: current.cover,
            duration: current.duration,
          }
        : null,
      fallbackDuration: current?.duration ?? 0,
    };
  }, [storeQueue, storeCurrentBvid]);

  const {progressPosition, progressDuration} = useProgressStore(
    useShallow(state => ({
      progressPosition: state.position,
      progressDuration: state.duration,
    })),
  );
  const cachePersonalizedRecommendations = useSettingsStore(
    state => state.cachePersonalizedRecommendations,
  );
  const setCachePersonalizedRecommendations = useSettingsStore(
    state => state.setCachePersonalizedRecommendations,
  );
  const playerArtworkBlurAmount = useSettingsStore(
    state => state.playerArtworkBlurAmount,
  );
  const setPlayerArtworkBlurAmount = useSettingsStore(
    state => state.setPlayerArtworkBlurAmount,
  );
  const syncStatus = useSyncStore(state => state.syncStatus);
  const isPersonalized = usePlayerStore(
    state => !!state.playContext?.isPersonalized,
  );
  const currentFolderId = usePlayerStore(
    state => state.playContext?.folderId ?? null,
  );
  const updateFavoriteFolderMembership = usePlayerStore(
    state => state.updateFavoriteFolderMembership,
  );
  const uid = useAuthStore(state => state.userId);
  const activeTrack = useActiveTrack();
  const playback = usePlaybackState();

  const [isMoreSheetVisible, setIsMoreSheetVisible] = useState(false);
  const [isSleepTimerSheetVisible, setIsSleepTimerSheetVisible] =
    useState(false);
  const [favoritePickerVisible, setFavoritePickerVisible] = useState(false);
  const [folderFavoriteOverride, setFolderFavoriteOverride] = useState<{
    bvid: string;
    folderId: number;
    included: boolean;
  } | null>(null);
  const [folderFavoriteLoading, setFolderFavoriteLoading] = useState(false);
  const favoriteMutationRef = useRef(false);
  const [isReduceMotionEnabled, setIsReduceMotionEnabled] = useState(false);
  const [isAppActive, setIsAppActive] = useState(
    AppState.currentState === 'active',
  );
  const isMotionActive = isFocused && isAppActive;

  const track =
    isResolving && activeTrack?.id !== storeCurrentBvid
      ? (fallbackTrack as any) || null
      : activeTrack || (fallbackTrack as any) || null;
  const trackId = track?.id;
  const currentVideo = usePlayerStore(
    useShallow(state =>
      trackId ? state.queue.find(video => video.bvid === trackId) : undefined,
    ),
  );
  const isLocalFavoriteFolderPlayback =
    currentFolderId !== null && !isPersonalized;
  const isSavedInCurrentFolder = isLocalFavoriteFolderPlayback && currentVideo
    ? folderFavoriteOverride?.bvid === currentVideo.bvid &&
      folderFavoriteOverride.folderId === currentFolderId
      ? folderFavoriteOverride.included
      : true
    : false;
  const isTrackFavorited = isLocalFavoriteFolderPlayback
    ? isSavedInCurrentFolder
    : !!currentVideo?.folderIds?.length;
  const favoriteTarget = useMemo<OnlineVideoSearchResult | null>(() => {
    if (!currentVideo) {
      return null;
    }
    return {
      aid: currentVideo.aid ?? 0,
      bvid: currentVideo.bvid,
      title: currentVideo.title,
      cover: currentVideo.cover,
      duration: currentVideo.duration,
      pubtime: currentVideo.pubtime,
      authorId: currentVideo.upper.mid,
      author: currentVideo.upper.name,
      tags: [],
    };
  }, [currentVideo]);
  const currentVideoUrl = createBilibiliVideoUrl(currentVideo?.bvid);
  const openCurrentVideoOnBilibili = useCallback(async () => {
    if (!currentVideoUrl) {
      return;
    }

    setIsMoreSheetVisible(false);
    try {
      await Linking.openURL(currentVideoUrl);
    } catch {
      showFailure('无法打开视频', '请检查设备是否可以打开视频链接。');
    }
  }, [currentVideoUrl]);

  const handleLocalFolderFavorite = useCallback(async () => {
    if (!currentVideo || currentFolderId === null || !uid) {
      Alert.alert('需要登录', '请先登录账号再管理收藏状态。');
      return;
    }
    if (!isSavedInCurrentFolder) {
      setFavoritePickerVisible(true);
      return;
    }
    if (favoriteMutationRef.current) return;

    const targetBvid = currentVideo.bvid;
    const targetFolderId = currentFolderId;
    favoriteMutationRef.current = true;
    setFolderFavoriteLoading(true);
    setFolderFavoriteOverride({
      bvid: targetBvid,
      folderId: targetFolderId,
      included: false,
    });
    useFolderDataStore.getState().removeVideoFromCurrentFolder(
      targetFolderId,
      targetBvid,
    );
    updateFavoriteFolderMembership(targetBvid, targetFolderId, false);
    try {
      await favoriteService.removeVideoFromFavoriteFolder(
        uid,
        targetBvid,
        currentVideo.aid ?? 0,
        targetFolderId,
      );
      const message = '已从本机取消收藏，正在后台同步';
      if (Platform.OS === 'android') ToastAndroid.show(message, ToastAndroid.SHORT);
      else Alert.alert('已取消收藏', message);
    } catch (error) {
      updateFavoriteFolderMembership(targetBvid, targetFolderId, true);
      useFolderDataStore.getState().upsertVideoInCurrentFolder(
        targetFolderId,
        {...currentVideo, folderIds: [...new Set([...(currentVideo.folderIds ?? []), targetFolderId])]},
      );
      setFolderFavoriteOverride({
        bvid: targetBvid,
        folderId: targetFolderId,
        included: true,
      });
      const message = error instanceof Error ? error.message : '本地取消收藏失败';
      if (Platform.OS === 'android') ToastAndroid.show(message, ToastAndroid.LONG);
      else showFailure('取消收藏失败', message);
    } finally {
      favoriteMutationRef.current = false;
      setFolderFavoriteLoading(false);
    }
  }, [currentFolderId, currentVideo, isSavedInCurrentFolder, uid, updateFavoriteFolderMembership]);

  const handleFavoritePickerSaved = useCallback((folderIds: number[]) => {
    if (!currentVideo) return;
    for (const folderId of folderIds) {
      updateFavoriteFolderMembership(currentVideo.bvid, folderId, true);
      useFolderDataStore.getState().upsertVideoInCurrentFolder(
        folderId,
        {...currentVideo, folderIds: [...new Set([...(currentVideo.folderIds ?? []), folderId])]},
      );
    }
    if (currentFolderId !== null && folderIds.includes(currentFolderId)) {
      setFolderFavoriteOverride({
        bvid: currentVideo.bvid,
        folderId: currentFolderId,
        included: true,
      });
    }
  }, [currentFolderId, currentVideo, updateFavoriteFolderMembership]);

  const artworkUri =
    typeof track?.artwork === 'string' ? track.artwork : undefined;
  const coverTheme = useAlbumTheme(
    artworkUri,
    t.colors.primary,
    isMotionActive,
  );
  // 纸色模式叠加真实封面色调，固定前景色避免亮封面让暮色场景上的控件变黑。
  const albumTheme = useMemo(
    () =>
      t.glass
        ? coverTheme
        : {
            ...coverTheme,
            primaryAccent: '#FF684E',
            secondaryAccent: '#FF9474',
            foreground: '#FFF3E0',
            secondaryForeground: '#EFE1CF',
            playForeground: '#151622',
            effectiveBackgroundColor: '#101222',
          },
    [coverTheme, t.glass],
  );
  const statusBarStyle =
    t.glass && albumTheme.foreground === '#17191E' ? 'dark-content' : 'light-content';
  const duration = progressDuration || fallbackDuration;
  const isPlaying = playback.state === State.Playing;
  const trackUrl = track?.url;
  const isPlaceholder =
    typeof trackUrl === 'string' && trackUrl.startsWith('placeholder://');
  const isBuffering =
    !isPlaceholder &&
    (playback.state === State.Buffering || playback.state === State.Loading);
  const statusBarHeight =
    Platform.OS === 'android'
      ? Math.max(insets.top, StatusBar.currentHeight ?? 0)
      : insets.top;
  const availableHeight = Math.max(
    0,
    screenHeight - statusBarHeight - insets.bottom,
  );
  const compact = availableHeight < 660 || fontScale > 1.25;
  // Measure the space left by real controls and scaled text instead of estimating it.
  const recordSize = Math.max(0, Math.min(
      screenWidth * 0.63,
    recordSlotHeight - AUDIO_REACTIVE_RING_LAYOUT_GROWTH,
  ));
  const seekDuration = progressDuration || duration;
  const hasResetProgressOnFocus = useRef(false);
  useFocusEffect(
    React.useCallback(() => {
      if (!hasResetProgressOnFocus.current) {
        if (isResolving) {
          useProgressStore.getState().resetProgress();
        }
        hasResetProgressOnFocus.current = true;
      }
      return () => {
        hasResetProgressOnFocus.current = false;
      };
    }, [isResolving]),
  );

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(enabled => {
      if (mounted) {
        setIsReduceMotionEnabled(enabled);
      }
    });
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setIsReduceMotionEnabled,
    );
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      setIsAppActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  const onSeekEnd = useCallback((progress: number) => {
    void TrackPlayer.seekTo(progress * seekDuration).then(async () => {
      const sample = await TrackPlayer.getProgress();
      useProgressStore.getState().updateProgress(sample.position, sample.duration, sample.buffered);
    });
  }, [seekDuration]);

  const onSetPlayMode = (mode: 'sequential' | 'shuffle') => {
    if (syncStatus !== 'syncing' && mode !== playMode) {
      togglePlayMode();
    }
  };

  if (!track) {
    return (
      <View style={[styles.loading, {backgroundColor: t.colors.background}]}>
        <StatusBar
          barStyle={statusBarStyle}
          translucent
          backgroundColor="transparent"
        />
        <PixelStatus state="audio" />
        <Text style={[styles.loadingText, {color: t.colors.textSub}]}>正在准备音频</Text>
        <IconButton
          name="chevron-down"
          size={28}
          color={t.colors.text}
          accessibilityLabel="关闭播放详情"
          onPress={() => navigation.goBack()}
          style={[styles.loadingBack, {top: statusBarHeight + 8}]}
        />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.screen,
        {backgroundColor: albumTheme.effectiveBackgroundColor},
      ]}>
      <StatusBar
        barStyle={statusBarStyle}
        translucent
        backgroundColor="transparent"
      />
      {!t.glass && <View pointerEvents="none" style={{position:"absolute",width:"100%",height:"84%"}}><PrintArt scene="sunset"/></View>}
      <View
        style={[StyleSheet.absoluteFill, !t.glass && styles.coverTint]}
        pointerEvents="none">
        <AlbumBackground
          artworkUri={artworkUri}
          theme={coverTheme}
          isVisible={isMotionActive}
          blurAmount={playerArtworkBlurAmount}
        />
      </View>
      {!t.glass && (
        <LinearGradient
          pointerEvents="none"
          colors={[
            '#10122266',
            '#10122200',
            '#10122200',
            '#101222EB',
            '#101222',
          ]}
          locations={[0, 0.2, 0.56, 0.68, 1]}
          style={StyleSheet.absoluteFill}
        />
      )}

      <View
        style={[
          styles.content,
          {
            paddingTop: statusBarHeight,
            paddingBottom: Math.max(12, insets.bottom + 12),
            paddingHorizontal: Math.min(26, screenWidth * 0.062),
          },
        ]}>
        <View style={styles.header}>
          <IconButton
            name="chevron-down"
            size={28}
            color={albumTheme.foreground}
            accessibilityLabel="关闭播放详情"
            onPress={() => navigation.goBack()}
            style={styles.headerButton}
          />
          <View style={styles.headerCopy}>
            <Text
              style={[
                styles.headerEyebrow,
                {color: albumTheme.secondaryForeground},
              ]}>
              NOW PLAYING
            </Text>
          </View>
          <View style={styles.headerButton} />
        </View>

        <View
          style={[styles.recordSlot, !compact && styles.raisedRecord]}
          onLayout={event =>
            setRecordSlotHeight(event.nativeEvent.layout.height)
          }>
          {recordSize >= 64 && <VinylRecord
            artworkUri={artworkUri}
            sourceKey={track?.id ?? null}
            size={recordSize}
            isPlaying={isPlaying}
            isVisible={isMotionActive}
            reduceMotion={isReduceMotionEnabled}
            theme={albumTheme}
          />}
        </View>

        <TrackInfo
          title={track.title || '未知歌曲'}
          artist={track.artist || '未知歌手'}
          theme={albumTheme}
          onFavorite={
            isLocalFavoriteFolderPlayback && currentVideo
              ? handleLocalFolderFavorite
              : favoriteTarget
                ? () => setFavoritePickerVisible(true)
                : undefined
          }
          isFavorited={isTrackFavorited}
          favoriteLoading={isLocalFavoriteFolderPlayback && folderFavoriteLoading}
          favoriteAccessibilityLabel={isLocalFavoriteFolderPlayback ? '已收藏，从当前收藏夹移除' : '已收藏，管理当前歌曲的收藏'}
          compact={compact}
        />

        <View style={styles.progressSection}>
          <ProgressBar
            key={track.id}
            playing={isPlaying && !isResolving && !isBuffering}
            progress={seekDuration > 0 ? progressPosition / seekDuration : 0}
            position={progressPosition}
            duration={seekDuration}
            colors={[albumTheme.primaryAccent, albumTheme.secondaryAccent]}
            trackColor={`${albumTheme.foreground}33`}
            thumbColor={albumTheme.primaryAccent}
            timeColor={albumTheme.secondaryForeground}
            onSeekEnd={onSeekEnd}
          />
        </View>

        {playbackError ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`${playbackError}，点击重试`}
            onPress={() => retryCurrentTrack()}
            style={[styles.playbackError, {backgroundColor: `${albumTheme.foreground}12`}]}>
            <Text numberOfLines={2} style={[styles.playbackErrorText, {color: albumTheme.foreground}]}>
              {playbackError} · 点击重试
            </Text>
          </TouchableOpacity>
        ) : null}

        <PlaybackControls
          isPlaying={isPlaying}
          isBuffering={isBuffering}
          isResolving={isResolving}
          playMode={playMode}
          theme={albumTheme}
          onPlayPause={() => (isPlaying ? pausePlayback() : resumePlayback())}
          onPrevious={skipToPrevious}
          onNext={skipToNext}
          onSetMode={onSetPlayMode}
          modeDisabled={syncStatus === 'syncing'}
          compact={compact}
        />

        <PlayerActionPanel
          theme={albumTheme}
          onQueue={() => useUIStore.getState().setPlaylistVisible(true)}
          onEffects={() => navigation.navigate('SoundLab')}
          onTimer={() => setIsSleepTimerSheetVisible(true)}
          onMore={() => setIsMoreSheetVisible(true)}
          compact={compact}
        />
      </View>

      <SleepTimerSheet
        visible={isSleepTimerSheetVisible}
        theme={albumTheme}
        onStart={minutes => {
          scheduleSleepTimer(minutes, () => pausePlayback());
        }}
        onClose={() => setIsSleepTimerSheetVisible(false)}
      />

      <PlayerMoreSheet
        visible={isMoreSheetVisible}
        isPersonalized={isPersonalized}
        cachePersonalizedRecommendations={cachePersonalizedRecommendations}
        blurAmount={playerArtworkBlurAmount}
        parts={currentVideo?.parts ?? []}
        bvid={currentVideo?.bvid}
        currentCid={currentCid}
        theme={albumTheme}
        onTogglePersonalizedCaching={setCachePersonalizedRecommendations}
        onBlurAmountChange={setPlayerArtworkBlurAmount}
        onOpenBilibiliVideo={openCurrentVideoOnBilibili}
        onSelectPart={part => {
          if (currentVideo) {
            playSpecificPart(currentVideo.bvid, part.cid, part.title);
          }
          setIsMoreSheetVisible(false);
        }}
        onClose={() => setIsMoreSheetVisible(false)}
      />

      <FavoriteFolderPickerSheet
        visible={favoritePickerVisible}
        video={favoriteTarget}
        onSaved={handleFavoritePickerSaved}
        onClose={() => setFavoritePickerVisible(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {flex: 1, overflow: 'hidden'},
  content: {flex: 1},
  loading: {flex: 1, alignItems: 'center', justifyContent: 'center'},
  loadingText: {fontSize: 14, marginTop: 16},
  loadingBack: {position: 'absolute', left: 20},
  header: {
    minHeight: 44,zIndex:1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: {alignItems: 'center', justifyContent: 'center'},
  coverTint: {opacity: 0.12},
  raisedRecord: {justifyContent: 'flex-start',paddingTop: 0,marginTop:-34},
  headerEyebrow: {fontSize: 9, fontWeight: '500', letterSpacing: 4},
  recordSlot: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressSection: {marginTop: 0},
  playbackError: {minHeight: 48, paddingHorizontal: 12, borderRadius: 12, justifyContent: 'center', alignItems: 'center'},
  playbackErrorText: {fontSize: 12, lineHeight: 18, textAlign: 'center'},
});
