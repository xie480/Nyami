import {showFailure} from '../services/failureNotice';
import {PixelPulse, PixelStatus} from '../components/PixelStatus';
import {State, usePlaybackState} from 'react-native-track-player';
import {PrintArt} from '../components/PrintArt';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  FlatList,
  Platform,
  RefreshControl,
  StatusBar,
  Text,
  ToastAndroid,
  TouchableOpacity,
  View,
} from 'react-native';
import FastImage from 'react-native-fast-image';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {Header} from '../components/Header';
import {useHomeRecommendations} from '../hooks/useHomeRecommendations';
import {loadMorePersonalizedSongs} from '../services/homeRecommendationService';
import {prefetchAudioUrl} from '../services/dataPrefetcher';
import {loadQueue, resolveCurrentTrack} from '../services/trackPlayer';
import {searchVideoToFavoriteVideo} from '../services/transformers';
import {useAuthStore} from '../store/authStore';
import {usePlayerStore} from '../store/playerStore';
import {useProgressStore} from '../store/progressStore';
import {useTheme} from '../theme';
import type {TagRecommendation} from '../types/domain';

export const SongRecommendationsScreen = ({navigation}: any) => {
  const t = useTheme();
  const {uid, feed, refreshing, refresh} = useHomeRecommendations();
  const [songs, setSongs] = useState<TagRecommendation[]>(feed.songs);
  const [page, setPage] = useState(feed.songPage);
  const [hasMore, setHasMore] = useState(feed.songHasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const loadControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    loadControllerRef.current?.abort();
    loadControllerRef.current = null;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    setSongs(feed.songs);
    setPage(feed.songPage);
    setHasMore(feed.songHasMore);
  }, [uid, feed.updatedAt, feed.songs, feed.songPage, feed.songHasMore]);

  useEffect(
    () => () => {
      loadControllerRef.current?.abort();
      loadControllerRef.current = null;
    },
    [],
  );

  const loadMore = useCallback(async () => {
    if (!uid || !hasMore || loadingMoreRef.current) {
      return;
    }
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const controller = new AbortController();
    loadControllerRef.current = controller;
    const nextPage = page + 1;
    try {
      const result = await loadMorePersonalizedSongs(
        uid,
        nextPage,
        songs.map(song => song.bvid),
        controller.signal,
      );
      if (controller.signal.aborted || useAuthStore.getState().userId !== uid) {
        return;
      }
      const knownBvids = new Set(songs.map(song => song.bvid));
      const nextSongs = result.recommendations.filter(song => {
        if (knownBvids.has(song.bvid)) {
          return false;
        }
        knownBvids.add(song.bvid);
        return true;
      });
      if (nextSongs.length > 0) {
        setSongs(current => [...current, ...nextSongs]);
      }
      setPage(nextPage);
      setHasMore(result.hasMore);
    } catch (error) {
      if (!controller.signal.aborted) {
        const message =
          error instanceof Error ? error.message : '加载推荐歌曲失败';
        if (Platform.OS === 'android') {
          ToastAndroid.show(message, ToastAndroid.SHORT);
        } else {
          showFailure('加载失败', message);
        }
      }
    } finally {
      if (loadControllerRef.current === controller) {
        loadControllerRef.current = null;
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [hasMore, page, songs, uid]);

  const startPlayback = useCallback(
    (selectedSong: TagRecommendation) => {
      const queue = songs.map(searchVideoToFavoriteVideo);
      if (queue.length === 0 || !uid) {
        return;
      }
      try {
        usePlayerStore.getState().setPlayMode('sequential');
        usePlayerStore.getState().setQueue(queue, selectedSong.bvid, {
          isPersonalized: true,
          recommendationPage: page,
          recommendationHasMore: hasMore,
        });
        usePlayerStore.getState().setResolving(true);
        useProgressStore.getState().resetProgress();
        const selectedIndex = queue.findIndex(
          song => song.bvid === selectedSong.bvid,
        );
        prefetchAudioUrl(selectedSong.bvid).catch(() => {});
        const previousSong =
          selectedIndex > 0 ? queue[selectedIndex - 1] : undefined;
        if (previousSong) {
          prefetchAudioUrl(
            previousSong.bvid,
            previousSong.parts?.[0]?.cid,
          ).catch(() => {});
        }
        navigation.navigate('Player');
        void (async () => {
          try {
            const revision = await loadQueue(queue, selectedSong.bvid);
            if (!revision) {
              throw new Error(
                usePlayerStore.getState().playbackError ||
                  '推荐歌曲暂时无法播放',
              );
            }
            resolveCurrentTrack(revision).catch(() => {});
          } catch (error) {
            usePlayerStore.getState().setResolving(false);
            const message =
              error instanceof Error ? error.message : '推荐歌曲暂时无法播放';
            showFailure('播放失败', message);
          }
        })();
      } catch (error) {
        usePlayerStore.getState().setResolving(false);
        const message =
          error instanceof Error ? error.message : '推荐歌曲暂时无法播放';
        showFailure('播放失败', message);
      }
    },
    [hasMore, navigation, page, songs, uid],
  );

  const playing = usePlaybackState().state === State.Playing;
  const currentBvid = usePlayerStore(state => state.currentBvid);
  const renderSong = useCallback(
    ({item, index}: {item: TagRecommendation; index: number}) => (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`第 ${index + 1} 首，播放 ${item.title}，${
          item.author
        }`}
        activeOpacity={0.75}
        onPress={() => startPlayback(item)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: 4,
          borderBottomWidth: 0.5,
          borderColor: t.colors.divider,
          backgroundColor:
            item.bvid === currentBvid ? t.colors.primaryLight : 'transparent',
        }}>
        <Text
          style={{width: 30, fontFamily: 'monospace', color: t.colors.textSub}}>
          {String(index + 1).padStart(2, '0')}
        </Text>
        <FastImage
          source={{uri: item.cover}}
          style={{
            width: 66,
            height: 46,
            borderRadius: 8,
            backgroundColor: t.colors.surfaceHigh,
          }}
          resizeMode={FastImage.resizeMode.cover}
        />
        <View style={{flex: 1, minWidth: 0, marginHorizontal: t.spacing.md}}>
          <Text
            style={{
              fontFamily:'serif',fontSize: 14,
              lineHeight: 19,
              fontWeight: '600',
              color: t.colors.text,
            }}
            numberOfLines={1}>
            {item.title}
          </Text>
          <Text
            style={{
              fontSize: t.fontSize.sm,
              color: t.colors.textSub,
              marginTop: t.spacing.xs,
            }}
            numberOfLines={1}>
            {[item.author, ...item.matchedTags.slice(0, 1)]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
        <Icon
          accessible={false}
          name={
            playing && item.bvid === currentBvid
              ? 'equalizer'
              : 'play-circle-outline'
          }
          size={21}
          color={t.colors.primary}
        />
      </TouchableOpacity>
    ),
    [playing, currentBvid, startPlayback, t.colors, t.fontSize, t.spacing],
  );

  const listHeader = (
    <View style={{paddingBottom:8,borderBottomWidth:0.6,borderColor:t.colors.divider}}>
<View style={{height:108}}><View style={{position:'absolute',right:0,bottom:0,width:'49.7%',height:93}}><PrintArt scene='cassette' animate={false}/></View><Text style={{fontFamily:'serif',fontSize:7,letterSpacing:3.5,color:t.colors.text,marginTop:5}}>NYAMI MUSIC JOURNAL</Text><Text accessibilityRole='header' numberOfLines={1} adjustsFontSizeToFit style={{width:'50%',fontFamily:'serif',fontSize:42,fontWeight:'700',color:t.colors.text}}>私人选曲</Text><Text style={{fontFamily:'serif',fontSize:10,letterSpacing:2.5,color:t.colors.primary}}>FOR YOU ───</Text>
<Text accessibilityLiveRegion='polite' style={{fontSize:10,color:t.colors.textSub,marginTop:3,width:'49%'}}>
        {refreshing
          ? '正在为你更新推荐…'
          : feed.updatedAt
          ? `更新于 ${new Date(feed.updatedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}`
          : '下拉刷新，获取音乐推荐'}
      </Text>
</View><View style={{aspectRatio:348/101}}><PrintArt scene='village' animate={false}/></View>
      {feed.failedSearchCount > 0 && (
        <Text
          style={{
            fontSize: t.fontSize.sm,
            lineHeight: 21,
            color: t.colors.textSub,
            marginTop: t.spacing.sm,
          }}>
          部分兴趣标签搜索失败，稍后下拉刷新可重试。
        </Text>
      )}
      {feed.error && (
        <View
          accessibilityLiveRegion="polite"
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: t.spacing.sm,
            padding: t.spacing.md,
            borderWidth: 1,
            borderColor: t.colors.divider,
            borderRadius: 5,
            marginTop: t.spacing.lg,
            backgroundColor: t.colors.surface,
          }}>
          <Icon
            accessible={false}
            name="alert-circle-outline"
            size={20}
            color={t.colors.error}
          />
          <Text
            style={{
              flex: 1,
              color: t.colors.text,
              fontSize: t.fontSize.sm,
              lineHeight: 22,
            }}>
            {feed.error}
          </Text>
        </View>
      )}
      {songs.length > 0 && (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: t.spacing.md,
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: 9,
          }}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="播放全部推荐歌曲"
            activeOpacity={0.7}
            onPress={() => startPlayback(songs[0])}
            style={{
              minHeight: 32,
              paddingHorizontal: 12,
              paddingVertical: 3,
              flexDirection: 'row',
              alignItems: 'center',
              gap: t.spacing.sm,
              borderRadius: 5,
              backgroundColor: t.colors.primary,
            }}>
            <Icon
              accessible={false}
              name="play"
              size={22}
              color={t.colors.onPrimary}
            />
            <Text
              style={{
                fontSize: t.fontSize.base,
                fontWeight: '600',
                color: t.colors.onPrimary,
              }}>
              全部播放
            </Text>
          </TouchableOpacity>
          <Text style={{fontSize: t.fontSize.sm, color: t.colors.textSub}}>
            {songs.length} 首为你而选
          </Text>
        </View>
      )}
    </View>
  );

  const listFooter = loadingMore ? (
    <View
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: t.spacing.sm,
        paddingVertical: t.spacing.lg,
      }}>
      <PixelPulse color={t.colors.primary} />
      <Text style={{fontSize: t.fontSize.sm, color: t.colors.textSub}}>
        正在加载更多歌曲…
      </Text>
    </View>
  ) : hasMore && songs.length > 0 ? (
    <TouchableOpacity
      accessibilityRole="button"
      activeOpacity={0.7}
      disabled={!uid || refreshing}
      onPress={() => loadMore()}
      style={{
        minHeight: 48,
        padding: t.spacing.md,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: t.colors.divider,
        borderRadius: 5,
        marginTop: t.spacing.sm,
      }}>
      <Text
        style={{
          fontSize: t.fontSize.sm,
          fontWeight: '600',
          color: t.colors.primary,
        }}>
        加载更多推荐
      </Text>
    </TouchableOpacity>
  ) : songs.length > 0 ? (
    <Text
      style={{
        fontSize: t.fontSize.sm,
        color: t.colors.textSub,
        textAlign: 'center',
        paddingVertical: t.spacing.xl,
      }}>
      已显示全部推荐，下拉可更新
    </Text>
  ) : null;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: t.glass ? 'transparent' : t.colors.background,
      }}>
      <StatusBar
        barStyle={t.isDark ? 'light-content' : 'dark-content'}
        translucent
        backgroundColor="transparent"
      />
      <Header
        title="歌曲推荐"
        showBack
        noBorder
        right={
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="刷新歌曲推荐"
            accessibilityState={{
              disabled: !uid || refreshing,
              busy: refreshing,
            }}
            activeOpacity={0.7}
            disabled={!uid || refreshing}
            onPress={() => refresh('manual')}
            style={{
              width: 48,
              height: 48,
              justifyContent: 'center',
              alignItems: 'center',
              opacity: !uid || refreshing ? 0.5 : 1,
            }}>
            {refreshing ? (
              <PixelPulse color={t.colors.primary} />
            ) : (
              <Icon
                accessible={false}
                name="refresh"
                size={22}
                color={t.colors.primary}
              />
            )}
          </TouchableOpacity>
        }
      />
      <FlatList
        style={{width: '100%', maxWidth: 880, alignSelf: 'center'}}
        data={songs}
        keyExtractor={item => item.bvid}
        renderItem={renderSong}
        ListHeaderComponent={listHeader}
        ListFooterComponent={listFooter}
        contentContainerStyle={{
          paddingHorizontal: 8,
          paddingBottom: 24,
          flexGrow: songs.length === 0 ? 1 : undefined,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh('manual')}
            tintColor={t.colors.primary}
            colors={[t.colors.primary]}
          />
        }
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={1.8}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={7}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View
            style={{
              flex: 1,
              justifyContent: 'center',
              alignItems: 'center',
              paddingVertical: t.spacing.xxl,
              paddingHorizontal: t.spacing.lg,
            }}>
            {refreshing ? (
              <PixelStatus state="loading" size={96} />
            ) : (
              <View
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: 24,
                  backgroundColor: t.colors.surfaceHigh,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Icon
                  accessible={false}
                  name="music-note-outline"
                  size={34}
                  color={t.colors.textSub}
                />
              </View>
            )}
            <Text
              style={{
                fontSize: t.fontSize.lg,
                lineHeight: 26,
                fontWeight: '600',
                color: t.colors.text,
                textAlign: 'center',
                marginTop: t.spacing.lg,
              }}>
              {refreshing
                ? '正在整理推荐歌曲…'
                : feed.error
                ? '推荐暂时没有加载成功'
                : '让推荐更懂你的喜好'}
            </Text>
            {!refreshing && (
              <>
                <Text
                  style={{
                    fontSize: t.fontSize.sm,
                    lineHeight: 22,
                    color: t.colors.textSub,
                    textAlign: 'center',
                    marginTop: t.spacing.sm,
                  }}>
                  {feed.error
                    ? '稍后重试，继续发现喜欢的音乐。'
                    : '同步收藏并读取兴趣标签，即可开始你的音乐推荐。'}
                </Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  activeOpacity={0.7}
                  disabled={Boolean(feed.error) && !uid}
                  onPress={() =>
                    feed.error
                      ? refresh('manual')
                      : navigation.navigate('TagRecommendations')
                  }
                  style={{
                    minHeight: 48,
                    justifyContent: 'center',
                    paddingHorizontal: t.spacing.lg,
                    marginTop: t.spacing.lg,
                    borderRadius: 5,
                    backgroundColor: t.colors.primaryLight,
                  }}>
                  <Text
                    style={{
                      fontSize: t.fontSize.base,
                      fontWeight: '600',
                      color: t.colors.primary,
                    }}>
                    {feed.error ? '重新加载推荐' : '查看用户画像'}
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        }
      />
    </View>
  );
};
