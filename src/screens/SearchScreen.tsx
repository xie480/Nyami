import {showFailure} from '../services/failureNotice';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import {PixelPulse, PixelStatus} from '../components/PixelStatus';
import {useReducedMotion} from '../hooks/useReducedMotion';
import {RunningCat} from '../components/PixelScene';
import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  FlatList,
  Modal,
  StatusBar,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import FastImage from 'react-native-fast-image';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {useFocusEffect} from '@react-navigation/native';
import {useNetworkRecoveryRefresh} from '../hooks/useNetworkRecoveryRefresh';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {FavoriteFolderPickerSheet} from '../components/FavoriteFolderPickerSheet';
import {Masthead} from '../components/Masthead';
import {PrintArt} from '../components/PrintArt';
import {Keyboard} from 'react-native';
import {IconButton} from '../components/IconButton';
import {
  favoriteService,
  loadGlobalIndexCache,
  subscribeGlobalIndexRevision,
} from '../services/favoriteService';
import {importedPlaylistService} from '../services/importedPlaylistService';
import {
  type OnlineVideoSearchCriteria,
  fetchOnlineVideoSearchPage,
  getOnlineSearchRefreshKey,
  sortOnlineVideoSearchResults,
  subscribeOnlineSearchRefresh,
} from '../services/onlineVideoSearchService';
import {loadQueue, resolveCurrentTrack} from '../services/trackPlayer';
import {prefetchAudioUrl} from '../services/dataPrefetcher';
import {searchVideoToFavoriteVideo} from '../services/transformers';
import {useAuthStore} from '../store/authStore';
import {useImportedPlaylistStore} from '../store/importedPlaylistStore';
import {useFolderDataStore} from '../store/folderDataStore';
import {usePlayerStore} from '../store/playerStore';
import {useProgressStore} from '../store/progressStore';
import {useSettingsStore} from '../store/settingsStore';
import {useTheme} from '../theme';
import {storage} from '../core/storage';
import {formatDuration} from '../utils/format';
import {getFavoriteSearchRefreshKey} from '../utils/playbackRefreshKey';
import {
  buildFavoriteSearchIndex,
  filterFavoriteSearchIndex,
  filterFavoriteVideos,
} from '../utils/favoriteSearch';
import type {FavoriteSearchMode} from '../utils/favoriteSearch';
import type {
  FavoriteVideo,
  OnlineVideoSearchResult,
  OnlineVideoSearchSort,
} from '../types/domain';

type SearchMode = 'bilibili' | 'favorites';
type SearchSort = OnlineVideoSearchSort;

const PAGE_PREFETCH_RATIO = 0.25;
const MIN_SWIPE_DISTANCE = 32;

const SORT_OPTIONS: Array<{key: SearchSort; title: string}> = [
  {key: 'relevance', title: '综合推荐'},
  {key: 'newest', title: '最新发布'},
  {key: 'durationDesc', title: '时长从长到短'},
  {key: 'durationAsc', title: '时长从短到长'},
];

/** 独立承接平台全站搜索与本地全收藏搜索，在线结果仍复用平台收藏写入服务。 */
export const SearchScreen = ({navigation, route}: any) => {
  const t = useTheme();
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const {width, fontScale} = useWindowDimensions();
  const uid = useAuthStore(state => state.userId);
  const setQueue = usePlayerStore(state => state.setQueue);
  const [mode, setMode] = useState<SearchMode>('bilibili');
  const entryMode = route?.params?.initialMode as SearchMode | undefined;
  const [favoriteSearchMode, setFavoriteSearchMode] =
    useState<FavoriteSearchMode>('keyword');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [tagFilter, setTagFilter] = useState('');
  const [onlineResults, setOnlineResults] = useState<OnlineVideoSearchResult[]>(
    [],
  );
  const [favoriteIndex, setFavoriteIndex] = useState<FavoriteVideo[]>([]);
  const [localFavoriteState, setLocalFavoriteState] = useState<{
    uid: string | null;
    bvids: Set<string>;
  }>({uid: null, bvids: new Set()});
  const [favoriteSourceKeys, setFavoriteSourceKeys] = useState<string[]>([]);
  const [onlinePage, setOnlinePage] = useState(0);
  const [onlineHasMore, setOnlineHasMore] = useState(false);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [favoriteLoading, setFavoriteLoading] = useState(false);
  const [didSearch, setDidSearch] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<SearchSort>('relevance');
  const [sortVisible, setSortVisible] = useState(false);
  const [favoritePickerVisible, setFavoritePickerVisible] = useState(false);
  const [selectedVideo, setSelectedVideo] =
    useState<OnlineVideoSearchResult | null>(null);
  const requestId = useRef(0);
  const requestController = useRef<AbortController | null>(null);
  const onlineLoadingRef = useRef(false);
  const onlineEndReachedArmedRef = useRef(false);
  const scrollOffset = useRef(0);
  const [contentHeight, setContentHeight] = useState(0);
  const [listHeight, setListHeight] = useState(0);
  // 下一页沿用已提交的查询，避免输入框中的草稿混入当前列表。
  const submitted = useRef<OnlineVideoSearchCriteria | null>(null);
  const completedPage = useRef(0);
  const favoriteRequestId = useRef(0);
  const favoriteRequestController = useRef<AbortController | null>(null);
  const recommendationDurationFilterEnabled = useSettingsStore(
    state => state.recommendationDurationFilterEnabled,
  );
  const recommendationDurationLimitMinutes = useSettingsStore(
    state => state.recommendationDurationLimitMinutes,
  );
  const setRecommendationDurationFilterEnabled = useSettingsStore(
    state => state.setRecommendationDurationFilterEnabled,
  );
  const previousDurationFilter = useRef({
    enabled: recommendationDurationFilterEnabled,
    minutes: recommendationDurationLimitMinutes,
  });

  const loadFavorites = useCallback(
    async (forceCatalog = false) => {
      if (!uid) {
        setFavoriteIndex([]);
        setFavoriteSourceKeys([]);
        setFavoriteLoading(false);
        return;
      }
      favoriteRequestController.current?.abort();
      const controller = new AbortController();
      favoriteRequestController.current = controller;
      const currentRequestId = ++favoriteRequestId.current;
      setFavoriteLoading(true);
      setError(null);
      try {
        const sources = await importedPlaylistService.getCollectedPlaylists(
          uid,
          forceCatalog,
          controller.signal,
        );
        if (
          controller.signal.aborted ||
          currentRequestId !== favoriteRequestId.current ||
          useAuthStore.getState().userId !== uid
        ) {
          return;
        }
        useImportedPlaylistStore.getState().setCatalog(uid, sources);
        await loadGlobalIndexCache();
        if (
          controller.signal.aborted ||
          currentRequestId !== favoriteRequestId.current ||
          useAuthStore.getState().userId !== uid
        ) {
          return;
        }
        if (storage.getString('lastUid') !== uid) {
          setFavoriteIndex([]);
          setError('收藏索引正在随账号切换，请稍后重试');
          return;
        }
        const allSourceKeys = sources.map(source => source.sourceKey);
        setFavoriteSourceKeys(allSourceKeys);
        const refreshedIndex = favoriteService.getGlobalIndex(
          [],
          allSourceKeys,
        );
        setFavoriteIndex(refreshedIndex);

        const keyword = deferredQuery.trim();
        const refreshKey = getFavoriteSearchRefreshKey(
          uid,
          keyword,
          favoriteSearchMode,
        );
        const matchingVideos = filterFavoriteVideos(
          refreshedIndex,
          keyword,
          favoriteSearchMode,
        );
        usePlayerStore
          .getState()
          .replaceQueueFromSearchRefresh(refreshKey, matchingVideos);
      } catch (loadError) {
        if (
          !controller.signal.aborted &&
          currentRequestId === favoriteRequestId.current
        ) {
          setError(
            loadError instanceof Error ? loadError.message : '读取本地收藏失败',
          );
        }
      } finally {
        if (currentRequestId === favoriteRequestId.current) {
          favoriteRequestController.current = null;
          setFavoriteLoading(false);
        }
      }
    },
    [deferredQuery, favoriteSearchMode, uid],
  );

  const switchSearchMode = useCallback((nextMode: SearchMode) => {
    if (nextMode === mode) {
      return;
    }
    requestController.current?.abort();
    requestId.current += 1;
    onlineLoadingRef.current = false;
    onlineEndReachedArmedRef.current = false;
    setOnlineLoading(false);
    setMode(nextMode);
    setError(null);
  }, [mode]);

  useFocusEffect(
    useCallback(() => {
      if (entryMode === 'bilibili' || entryMode === 'favorites') {
        switchSearchMode(entryMode);
        navigation.setParams({initialMode: undefined});
      }
      if (mode === 'favorites') {
        void loadFavorites();
      }
      return () => {
        if (mode === 'favorites') {
          favoriteRequestId.current += 1;
          favoriteRequestController.current?.abort();
          favoriteRequestController.current = null;
        }
      };
    }, [entryMode, loadFavorites, mode, navigation, switchSearchMode]),
  );

  useEffect(
    () => () => {
      requestId.current += 1;
      requestController.current?.abort();
      favoriteRequestId.current += 1;
      favoriteRequestController.current?.abort();
    },
    [],
  );

  const runOnlineSearch = useCallback(
    async (page = 1) => {
      const criteria = page > 1 ? submitted.current : {
        keyword: query.trim() || tagFilter.trim(),
        tagFilter: tagFilter.trim(),
        sort,
        durationLimitSeconds: recommendationDurationFilterEnabled
          ? recommendationDurationLimitMinutes * 60
          : null,
      };
      if (!criteria || (page > 1 && page !== completedPage.current + 1)) return;
      const {keyword} = criteria;
      if (!keyword) {
        requestController.current?.abort();
        requestId.current += 1;
        onlineLoadingRef.current = false;
        setOnlineLoading(false);
        setOnlineHasMore(false);
        setError('请输入视频关键词，或填写 tag 条件后搜索');
        setOnlineResults([]);
        setDidSearch(false);
        return;
      }
      if (!uid) {
        setError('请先登录账号后再搜索');
        return;
      }
      if (page > 1 && onlineLoadingRef.current) {
        return;
      }
      if (page === 1) {
        requestController.current?.abort();
        onlineEndReachedArmedRef.current = false;
      }

      const controller = new AbortController();
      requestController.current = controller;
      const currentRequestId = ++requestId.current;
      onlineLoadingRef.current = true;
      setOnlineLoading(true);
      setError(null);
      if (page === 1) {
        setOnlineResults([]);
        setOnlineHasMore(false);
        setDidSearch(false);
      }

      try {
        const response = await fetchOnlineVideoSearchPage(
          criteria,
          page,
          controller.signal,
        );
        if (
          currentRequestId !== requestId.current ||
          controller.signal.aborted
        ) {
          return;
        }
        submitted.current = criteria;
        completedPage.current = page;
        const refreshKey = getOnlineSearchRefreshKey(criteria);
        const playerState = usePlayerStore.getState();
        if (page === 1 && playerState.playContext?.refreshKey === refreshKey) {
          playerState.replaceQueueFromSearchRefresh(
            refreshKey,
            response.results.map(searchVideoToFavoriteVideo),
          );
          playerState.setPlayContext({
            ...playerState.playContext,
            onlineSearch: {
              keyword,
              tagFilter: criteria.tagFilter,
              sort,
              page: 1,
              hasMore: response.hasMore,
              durationLimitSeconds: criteria.durationLimitSeconds,
            },
          });
        }
        setOnlineResults(current => {
          const combined =
            page === 1 ? response.results : [...current, ...response.results];
          return Array.from(
            new Map(combined.map(item => [item.bvid, item])).values(),
          );
        });
        setOnlinePage(page);
        setOnlineHasMore(response.hasMore);
        setDidSearch(true);
      } catch (searchError) {
        if (
          currentRequestId === requestId.current &&
          !controller.signal.aborted
        ) {
          setError(
            searchError instanceof Error ? searchError.message : '全站搜索失败',
          );
        }
      } finally {
        if (currentRequestId === requestId.current) {
          onlineLoadingRef.current = false;
          setOnlineLoading(false);
        }
      }
    },
    [
      query,
      recommendationDurationFilterEnabled,
      recommendationDurationLimitMinutes,
      sort,
      tagFilter,
      uid,
    ],
  );

  const refreshOnlineResults = useCallback(async () => {
    const keyword = query.trim() || tagFilter.trim();
    if (!keyword || !uid || onlineLoadingRef.current) {
      return;
    }

    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    const currentRequestId = ++requestId.current;
    onlineLoadingRef.current = true;
    setOnlineLoading(true);
    setError(null);
    onlineEndReachedArmedRef.current = false;

    const criteria = {
      keyword,
      tagFilter: tagFilter.trim(),
      sort,
      durationLimitSeconds: recommendationDurationFilterEnabled
        ? recommendationDurationLimitMinutes * 60
        : null,
    };
    const refreshKey = getOnlineSearchRefreshKey(criteria);
    const targetPage = Math.max(1, onlinePage);

    try {
      const refreshedResults = new Map<string, OnlineVideoSearchResult>();
      let page = 1;
      let hasMore = true;
      while (page <= targetPage && hasMore && !controller.signal.aborted) {
        const response = await fetchOnlineVideoSearchPage(
          criteria,
          page,
          controller.signal,
        );
        response.results.forEach(video =>
          refreshedResults.set(video.bvid, video),
        );
        hasMore = response.hasMore;
        if (!hasMore) {
          break;
        }
        page += 1;
      }
      if (controller.signal.aborted || currentRequestId !== requestId.current) {
        return;
      }

      const results = Array.from(refreshedResults.values());
      const fetchedPage = Math.min(targetPage, page);
      setOnlineResults(results);
      submitted.current = criteria;
      completedPage.current = fetchedPage;
      setOnlinePage(fetchedPage);
      setOnlineHasMore(hasMore);
      setDidSearch(true);

      const playerState = usePlayerStore.getState();
      if (playerState.playContext?.refreshKey === refreshKey) {
        playerState.replaceQueueFromSearchRefresh(
          refreshKey,
          results.map(searchVideoToFavoriteVideo),
        );
        playerState.setPlayContext({
          ...playerState.playContext,
          onlineSearch: {
            ...playerState.playContext.onlineSearch!,
            page: fetchedPage,
            hasMore,
          },
        });
      }
    } catch (refreshError) {
      if (
        currentRequestId === requestId.current &&
        !controller.signal.aborted
      ) {
        setError(
          refreshError instanceof Error
            ? refreshError.message
            : '刷新搜索结果失败',
        );
      }
    } finally {
      if (currentRequestId === requestId.current) {
        onlineLoadingRef.current = false;
        setOnlineLoading(false);
      }
    }
  }, [
    onlinePage,
    query,
    recommendationDurationFilterEnabled,
    recommendationDurationLimitMinutes,
    sort,
    tagFilter,
    uid,
  ]);

  useNetworkRecoveryRefresh(() => {
    if (mode === 'bilibili') {
      return refreshOnlineResults();
    }
    return loadFavorites(true);
  }, Boolean(error && (mode === 'favorites' ? uid : query.trim() || tagFilter.trim())));

  useEffect(
    () =>
      subscribeOnlineSearchRefresh(snapshot => {
        if (mode !== 'bilibili') {
          return;
        }
        const keyword = query.trim() || tagFilter.trim();
        const refreshKey = getOnlineSearchRefreshKey({
          keyword,
          tagFilter: tagFilter.trim(),
          sort,
          durationLimitSeconds: recommendationDurationFilterEnabled
            ? recommendationDurationLimitMinutes * 60
            : null,
        });
        if (snapshot.refreshKey !== refreshKey) {
          return;
        }
        if (usePlayerStore.getState().playContext?.refreshKey !== refreshKey) {
          return;
        }

        setOnlineResults(snapshot.results);
        submitted.current = snapshot.criteria;
        completedPage.current = snapshot.page;
        setOnlinePage(snapshot.page);
        setOnlineHasMore(snapshot.hasMore);
        setDidSearch(true);
        setError(null);
      }),
    [
      mode,
      query,
      recommendationDurationFilterEnabled,
      recommendationDurationLimitMinutes,
      sort,
      tagFilter,
    ],
  );

  useEffect(() => {
    if (mode !== 'favorites' || !uid) {
      return;
    }
    return subscribeGlobalIndexRevision(() => {
      setFavoriteIndex(favoriteService.getGlobalIndex([], favoriteSourceKeys));
    });
  }, [favoriteSourceKeys, mode, uid]);

  useEffect(() => {
    const changed =
      previousDurationFilter.current.enabled !==
        recommendationDurationFilterEnabled ||
      previousDurationFilter.current.minutes !==
        recommendationDurationLimitMinutes;
    previousDurationFilter.current = {
      enabled: recommendationDurationFilterEnabled,
      minutes: recommendationDurationLimitMinutes,
    };
    if (!changed) {
      return;
    }
    if (
      mode === 'bilibili' &&
      (didSearch || onlineLoading) &&
      (query.trim() || tagFilter.trim())
    ) {
      void runOnlineSearch(1);
    }
  }, [
    didSearch,
    mode,
    onlineLoading,
    query,
    recommendationDurationFilterEnabled,
    recommendationDurationLimitMinutes,
    runOnlineSearch,
    tagFilter,
  ]);

  const sortedOnlineResults = useMemo(
    () => sortOnlineVideoSearchResults(onlineResults, sort),
    [onlineResults, sort],
  );
  const favoriteBvids = useMemo(
    () =>
      new Set(
        favoriteIndex
          .filter(video => video.folderIds?.length)
          .map(video => video.bvid),
      ),
    [favoriteIndex],
  );

  const favoriteSearchIndex = useMemo(
    () => buildFavoriteSearchIndex(favoriteIndex),
    [favoriteIndex],
  );

  const filteredFavorites = useMemo(
    () =>
      filterFavoriteSearchIndex(
        favoriteSearchIndex,
        deferredQuery,
        favoriteSearchMode,
      ),
    [deferredQuery, favoriteSearchIndex, favoriteSearchMode],
  );

  const playVideo = useCallback(
    (video: FavoriteVideo) => {
      try {
        const queue =
          mode === 'bilibili'
            ? sortedOnlineResults.map(searchVideoToFavoriteVideo)
            : filteredFavorites;
        const onlineCriteria = submitted.current ? {...submitted.current, sort} : {
          keyword: query.trim() || tagFilter.trim(),
          tagFilter: tagFilter.trim(),
          sort,
          durationLimitSeconds: recommendationDurationFilterEnabled
            ? recommendationDurationLimitMinutes * 60
            : null,
        };
        const playContext =
          mode === 'bilibili'
            ? {
                refreshKey: getOnlineSearchRefreshKey(onlineCriteria),
                includeVideoParts: true,
                onlineSearch: {
                  keyword: onlineCriteria.keyword,
                  tagFilter: onlineCriteria.tagFilter,
                  sort,
                  page: onlinePage,
                  hasMore: onlineHasMore,
                  durationLimitSeconds: onlineCriteria.durationLimitSeconds,
                },
              }
            : {
                refreshKey: uid
                  ? getFavoriteSearchRefreshKey(
                      uid,
                      deferredQuery,
                      favoriteSearchMode,
                    )
                  : undefined,
                favoriteSearch: uid
                  ? {
                      uid,
                      keyword: deferredQuery.trim(),
                      mode: favoriteSearchMode,
                    }
                  : undefined,
              };
        if (mode === 'bilibili') {
          usePlayerStore.getState().setPlayMode('sequential');
        }
        setQueue(queue, video.bvid, playContext);
        usePlayerStore.getState().setResolving(true);
        useProgressStore.getState().resetProgress();
        const selectedIndex = queue.findIndex(item => item.bvid === video.bvid);
        prefetchAudioUrl(video.bvid, video.parts?.[0]?.cid).catch(() => {});
        const previousVideo =
          selectedIndex > 0 ? queue[selectedIndex - 1] : undefined;
        if (previousVideo) {
          prefetchAudioUrl(
            previousVideo.bvid,
            previousVideo.parts?.[0]?.cid,
          ).catch(() => {});
        }
        navigation.navigate('Player');
        void (async () => {
          try {
            const revision = await loadQueue(queue, video.bvid);
            if (!revision) {
              throw new Error(
                usePlayerStore.getState().playbackError || '视频暂时无法播放',
              );
            }
            resolveCurrentTrack(revision).catch(() => {});
          } catch (playError) {
            usePlayerStore.getState().setResolving(false);
            showFailure(
              '播放失败',
              playError instanceof Error
                ? playError.message
                : '视频暂时无法播放',
            );
          }
        })();
      } catch (playError) {
        usePlayerStore.getState().setResolving(false);
        showFailure(
          '播放失败',
          playError instanceof Error ? playError.message : '视频暂时无法播放',
        );
      }
    },
    [
      deferredQuery,
      favoriteSearchMode,
      filteredFavorites,
      mode,
      navigation,
      onlineHasMore,
      onlinePage,
      query,
      recommendationDurationFilterEnabled,
      recommendationDurationLimitMinutes,
      setQueue,
      sort,
      sortedOnlineResults,
      tagFilter,
      uid,
    ],
  );

  const glassBackground = t.glass?.colors.glass.bg ?? t.colors.surface;
  const glassBorder = t.glass?.colors.glass.border ?? t.colors.divider;
  const results: Array<OnlineVideoSearchResult | FavoriteVideo> =
    mode === 'bilibili' ? sortedOnlineResults : filteredFavorites;
  const hasSearched = mode === 'bilibili' ? didSearch : query.trim().length > 0;
  const isLoadingResults =
    onlineLoading ||
    (mode === 'favorites' && (favoriteLoading || query !== deferredQuery));

  const compact = width < 338 || fontScale > 1.2;
  /** 每次向下浏览最多提交一页，空页或网络失败也允许用户再次触发。 */
  const loadNextPage = () => {
    if (mode !== 'bilibili' || !didSearch || !onlineHasMore || onlineLoadingRef.current) return;
    onlineEndReachedArmedRef.current = false;
    void runOnlineSearch(onlinePage + 1);
  };

  // 过滤后不足一屏时，Android 不派发滚动事件。仅为这种情况识别一次向上手势。
  const shortList = mode === 'bilibili' && onlineHasMore &&
    listHeight > 0 && contentHeight <= listHeight + 1;
  const shortListSwipe = Gesture.Pan()
    .enabled(shortList && !onlineLoading)
    .activeOffsetY(-MIN_SWIPE_DISTANCE)
    .failOffsetY(MIN_SWIPE_DISTANCE)
    .runOnJS(true)
    .onEnd((_event, success) => {
      if (success) loadNextPage();
    });

  const resultItem = (item: OnlineVideoSearchResult | FavoriteVideo) => {
    const isOnline = mode === 'bilibili';
    const isFavorite =
      (localFavoriteState.uid === uid &&
        localFavoriteState.bvids.has(item.bvid)) ||
      favoriteBvids.has(item.bvid);
    const author = isOnline
      ? (item as OnlineVideoSearchResult).author
      : (item as FavoriteVideo).upper?.name || '未知 UP 主';
    return (
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: 6,
          backgroundColor: t.glass ? glassBackground : undefined,
          borderBottomWidth: 1,
          borderColor: glassBorder,
        }}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`播放 ${item.title}，${author}，${formatDuration(
            item.duration,
          )}`}
          activeOpacity={0.75}
          style={{
            flex: 1,
            minWidth: 0,
            flexDirection: 'row',
            alignItems: 'center',
          }}
          onPress={() =>
            playVideo(
              isOnline
                ? searchVideoToFavoriteVideo(item as OnlineVideoSearchResult)
                : (item as FavoriteVideo),
            )
          }>
          <View
            style={{
              width: compact ? '41%' : '52%',
              height: compact ? 63 : 68,
              borderRadius: 5,
              overflow: 'hidden',
              backgroundColor: t.colors.surfaceHigh,
            }}>
            <FastImage
              source={{uri: item.cover}}
              style={{width: '100%', height: '100%'}}
              resizeMode={FastImage.resizeMode.cover}
            />
            <View
              style={{
                position: 'absolute',
                bottom: 4,
                right: 4,
                paddingHorizontal: 5,
                paddingVertical: 3,
                borderRadius: 5,
                backgroundColor: 'rgba(15,15,20,0.8)',
              }}>
              <Text style={{fontSize: t.fontSize.xs, color: '#fff'}}>
                {formatDuration(item.duration)}
              </Text>
            </View>
          </View>
          <View style={{flex: 1, minWidth: 0, marginLeft: 9}}>
            <Text
              style={{
                fontFamily:'serif',fontSize:13,
                fontWeight: '600',
                color: t.colors.text,
                lineHeight: 18,
              }}
              numberOfLines={2}>
              {item.title}
            </Text>
            <Text
              style={{
                fontSize: 10,
                color: t.colors.textSub,
                marginTop: t.spacing.xs,
              }}
              numberOfLines={1}>
              {author}
            </Text>

          </View>
        </TouchableOpacity>
        {isOnline && (
          <IconButton
            name={isFavorite ? 'heart' : 'heart-outline'}
            size={17}
            color={isFavorite ? t.colors.primary : t.colors.textSub}
            accessibilityLabel={`${isFavorite ? '已收藏，管理' : '收藏'} ${
              item.title
            }`}
            style={{position:'absolute',right:0,bottom:4,minWidth:30,minHeight:30,padding:3}}
            onPress={() => {
              setSelectedVideo(item as OnlineVideoSearchResult);
              setFavoritePickerVisible(true);
            }}
          />
        )}
      </View>
    );
  };

const [showTags,setShowTags]=useState(false);
const c=t.colors;
const row={flexDirection:'row',alignItems:'center'} as const;
const tabText={fontFamily:'serif',fontSize:12,color:c.text} as const;
const chip={...row,paddingHorizontal:8,minHeight:26,borderWidth:.6,borderRadius:4,borderColor:c.textSub,gap:4};
const listHeader=(<View>
<View style={[row,{justifyContent:'space-between',minHeight:44,borderBottomWidth:.6,borderColor:c.divider}]}>
{mode==='bilibili'?<>
<TouchableOpacity style={[row,{gap:5,minHeight:40}]} accessibilityLabel="筛选兴趣标签" onPress={()=>setShowTags(!showTags)}><Icon name="tune-variant" size={16} color={c.text}/><Text style={[tabText,{color:tagFilter?c.primary:c.text}]}>筛选</Text></TouchableOpacity>
<TouchableOpacity hitSlop={6} style={chip} onPress={()=>setRecommendationDurationFilterEnabled(!recommendationDurationFilterEnabled)}><Text style={tabText}>{recommendationDurationFilterEnabled?'时长 ≤ '+recommendationDurationLimitMinutes+'分钟':'不限时长'}</Text><Icon name={recommendationDurationFilterEnabled?'chevron-down':'chevron-up'} size={14} color={c.text}/></TouchableOpacity>
<TouchableOpacity hitSlop={6} style={chip} accessibilityLabel="选择搜索结果排序" onPress={()=>setSortVisible(true)}><Text style={tabText}>{SORT_OPTIONS.find(option=>option.key===sort)?.title}</Text><Icon name="chevron-down" size={14} color={c.text}/></TouchableOpacity>
</>:([['keyword','按标题'],['author','按作者']] as const).map(([key,title])=><TouchableOpacity key={key} onPress={()=>setFavoriteSearchMode(key)} style={[chip,{justifyContent:'center',width:'48%',borderColor:key===favoriteSearchMode?c.primary:c.divider}]}><Text style={[tabText,{color:key===favoriteSearchMode?c.primary:c.text}]}>{title}</Text></TouchableOpacity>)}
</View>
{mode==='bilibili'&&showTags&&<TextInput value={tagFilter} onChangeText={setTagFilter} accessibilityLabel="按兴趣标签筛选" placeholder="兴趣标签，例如：日语、治愈" placeholderTextColor={c.textHint} returnKeyType="search" onSubmitEditing={()=>runOnlineSearch(1)} style={{height:36,fontSize:13,padding:4,color:c.text,borderBottomWidth:.6,borderColor:c.divider}}/>}
      {error && (
        <View
          accessibilityLiveRegion="polite"
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            padding: t.spacing.md,
            marginBottom: t.spacing.md,
            gap: t.spacing.sm,
            borderWidth: 1,
            borderColor: glassBorder,
            borderRadius: 5,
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
              fontSize: t.fontSize.sm,
              lineHeight: 22,
              color: t.colors.text,
            }}>
            {error}
          </Text>
        </View>
      )}
      {(results.length > 0 || didSearch) && (
<View style={[row,{height:37,borderBottomWidth:.6,borderColor:c.divider,marginBottom:4}]}><Text accessibilityLiveRegion="polite" style={tabText}><Text style={{color:c.primary,fontSize:16}}>{results.length}</Text> 个结果</Text><View style={{width:74,height:30}}><RunningCat active={isLoadingResults}/></View></View>
      )}
    </View>
  );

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
<View style={{paddingTop:Math.max(insets.top,StatusBar.currentHeight??0)}}><Masthead onProfile={()=>navigation.navigate('TagRecommendations')}/></View>
<View style={{flex:1,width:'100%',maxWidth:760,alignSelf:'center',paddingHorizontal:13}}>
<View style={[row,{height:26}]}><Text style={{fontSize:9,fontFamily:'serif',letterSpacing:2,color:c.text}}>DISCOVER</Text><View style={{flex:1,height:25}}><PrintArt scene="sakura"/></View></View>
<View style={[row,{height:42,gap:10}]}>
<IconButton name="arrow-left" onPress={()=>navigation.goBack()} style={{minWidth:24,padding:0,minHeight:38}} size={20}/>
{(['bilibili','favorites'] as const).map((type,i)=><TouchableOpacity key={type} accessibilityRole="tab" accessibilityState={{selected:mode===type}} hitSlop={6} onPress={()=>switchSearchMode(type)}><Text style={{fontFamily:'serif',fontSize:type===mode?18:13,fontWeight:type===mode?'700':'400',color:type===mode?c.text:c.textSub}}>{i?'收藏夹搜索':'全站搜索'}</Text></TouchableOpacity>)}</View>
<View style={[row,{borderWidth:.7,borderColor:c.textSub,borderRadius:5,height:34,paddingLeft:8,paddingRight:3,gap:6}]}>
<Icon name="magnify" size={18} color={c.text}/>
<TextInput value={query} onChangeText={setQuery} onSubmitEditing={()=>mode==='bilibili'&&runOnlineSearch(1)} returnKeyType="search" accessibilityLabel={mode==='bilibili'?'全站搜索关键词':'搜索收藏'} placeholder={mode==='bilibili'?'搜索视频、音乐、创作者':favoriteSearchMode==='keyword'?'输入视频标题':'输入创作者名称'} placeholderTextColor={c.textHint} style={{flex:1,padding:0,color:c.text,fontSize:13}}/>
{!!query&&<IconButton name="close-circle" size={15} style={{minWidth:30,minHeight:28,padding:0}} onPress={()=>setQuery('')} accessibilityLabel="清空搜索关键词"/>}
{mode==='bilibili'&&<TouchableOpacity accessibilityRole="button" disabled={onlineLoading} hitSlop={5} onPress={()=>{Keyboard.dismiss();void runOnlineSearch(1)}} style={{height:26,width:49,alignItems:'center',justifyContent:'center',backgroundColor:c.primary,borderRadius:4}}>{onlineLoading?<PixelPulse color={c.onPrimary}/>:<Text style={{color:c.onPrimary,fontSize:12}}>搜索</Text>}</TouchableOpacity>}
</View>
        <GestureDetector gesture={shortListSwipe}>
        <View collapsable={false} style={{flex: 1}}>
        <FlatList
          scrollEnabled={!shortList}
          onContentSizeChange={(_, height) => setContentHeight(height)}
          style={{flex: 1}}
          data={results}
          ListHeaderComponent={listHeader}
          refreshControl={
            <RefreshControl
              refreshing={results.length > 0 && (mode === 'bilibili' ? onlineLoading && !onlineHasMore : favoriteLoading)}
              onRefresh={() => {
                if (mode === 'bilibili') {
                  void refreshOnlineResults();
                } else {
                  void loadFavorites(true);
                }
              }}
              tintColor={t.colors.primary}
              colors={[t.colors.primary]}
            />
          }
          keyExtractor={item => item.bvid}
          renderItem={({item}) => resultItem(item)}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          onLayout={event => setListHeight(event.nativeEvent.layout.height)}
          onScrollBeginDrag={event => {
            scrollOffset.current = event.nativeEvent.contentOffset.y;
            onlineEndReachedArmedRef.current = !onlineLoadingRef.current;
          }}
          onScroll={({nativeEvent: {contentOffset, contentSize, layoutMeasurement}}) => {
            const advancing = contentOffset.y > scrollOffset.current;
            scrollOffset.current = contentOffset.y;
            const remaining = contentSize.height - layoutMeasurement.height - contentOffset.y;
            if (onlineEndReachedArmedRef.current && advancing &&
                remaining <= layoutMeasurement.height * PAGE_PREFETCH_RATIO) {
              loadNextPage();
            }
          }}
          scrollEventThrottle={64}
          contentContainerStyle={{flexGrow: 1, paddingBottom: 24}}
          ListEmptyComponent={
            <View
              accessibilityLiveRegion="polite"
              style={{
                alignItems: 'center',
                paddingVertical: t.spacing.xxl,
                paddingHorizontal: t.spacing.md,
              }}>
              {error && !isLoadingResults ? (
                <Icon accessible={false} name="wifi-off" size={36} color={t.colors.textSub}/>
              ) : (
                <PixelStatus state={isLoadingResults ? 'searching' : hasSearched ? 'missing' : 'idle'} />
              )}
              <Text
                style={{
                  fontSize: t.fontSize.lg,
                  fontWeight: '600',
                  lineHeight: 25,
                  color: t.colors.text,
                  textAlign: 'center',
                  marginTop: t.spacing.lg,
                }}>
                {isLoadingResults
                  ? mode === 'bilibili'
                    ? '正在搜索内容…'
                    : '正在读取收藏…'
                  : error
                  ? '暂时无法显示结果'
                  : mode === 'bilibili'
                  ? didSearch
                    ? '没有找到匹配的视频'
                    : '想听什么，搜一下'
                  : query.trim()
                  ? '没有找到匹配的收藏'
                  : '在收藏中找回喜欢'}
              </Text>
              {!isLoadingResults && (
                <Text
                  style={{
                    fontSize: t.fontSize.sm,
                    lineHeight: 22,
                    color: t.colors.textSub,
                    textAlign: 'center',
                    marginTop: t.spacing.sm,
                  }}>
                  {error
                    ? '请根据上方提示检查后重试。'
                    : mode === 'bilibili'
                    ? didSearch
                      ? onlineHasMore ? '本页暂无匹配项，上滑或点击下方按钮继续查找。' : '试试其他关键词，或放宽标签与时长条件。'
                      : '输入关键词或兴趣标签，发现音乐视频。'
                    : query.trim()
                    ? '试试其他关键词，或切换标题与作者搜索。'
                    : '支持搜索本机已同步的收藏视频。'}
                </Text>
              )}
              {error && !isLoadingResults && (
                <TouchableOpacity
                  accessibilityRole="button"
                  activeOpacity={0.7}
                  onPress={() =>
                    mode === 'bilibili'
                      ? runOnlineSearch(1)
                      : loadFavorites(true)
                  }
                  style={{
                    minHeight: 48,
                    paddingHorizontal: t.spacing.lg,
                    marginTop: t.spacing.md,
                    justifyContent: 'center',
                    borderRadius: 5,
                    backgroundColor: t.colors.primaryLight,
                  }}>
                  <Text
                    style={{
                      fontSize: t.fontSize.base,
                      fontWeight: '600',
                      color: t.colors.primary,
                    }}>
                    重试
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          }
          ListFooterComponent={
            results.length > 0 || (mode === 'bilibili' && didSearch && onlineHasMore) ? (
              <View
                style={{paddingVertical: t.spacing.lg, alignItems: 'center'}}>
                {isLoadingResults ? (
                  <PixelPulse color={t.colors.primary} />
                ) : mode === 'bilibili' && onlineHasMore ? (
                  <TouchableOpacity accessibilityRole="button" onPress={loadNextPage} style={{minHeight: 44, justifyContent: 'center'}}>
                    <Text style={{color: t.colors.primary}}>{error ? '重试加载下一页' : `已查 ${onlinePage} 页 · 加载更多结果 ↓`}</Text>
                  </TouchableOpacity>
                ) : (
                  <Text style={{fontSize: t.fontSize.sm, color: t.colors.textSub}}>已显示全部结果</Text>
                )}
              </View>
            ) : null
          }
        />
        </View>
        </GestureDetector>
      </View>

      <Modal
        visible={sortVisible}
        transparent
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setSortVisible(false)}>
        <View
          style={{
            flex: 1,
            justifyContent: 'flex-end',
            backgroundColor: t.colors.overlay,
          }}>
          <TouchableWithoutFeedback
            accessible={false}
            onPress={() => setSortVisible(false)}>
            <View
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
              }}
            />
          </TouchableWithoutFeedback>
          <View
            accessibilityViewIsModal
            style={{
              width: '100%',
              maxWidth: 640,
              maxHeight: '85%',
              alignSelf: 'center',
              padding: t.spacing.xl,
              paddingBottom:
                Math.max(insets.bottom, t.spacing.md) + t.spacing.md,
              borderTopLeftRadius: 12,
              borderTopRightRadius: 12,
              backgroundColor: t.colors.surfaceRaised,
            }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                marginBottom: t.spacing.md,
              }}>
              <Text
                accessibilityRole="header"
                style={{
                  flex: 1,
                  fontSize: t.fontSize.xl,
                  fontWeight: '700',
                  color: t.colors.text,
                }}>
                结果排序
              </Text>
              <IconButton
                name="close"
                accessibilityLabel="关闭排序"
                onPress={() => setSortVisible(false)}
              />
            </View>
            <ScrollView
              style={{flexShrink: 1}}
              showsVerticalScrollIndicator={false}>
              {SORT_OPTIONS.map(option => (
                <TouchableOpacity
                  key={option.key}
                  accessibilityRole="button"
                  accessibilityState={{selected: sort === option.key}}
                  activeOpacity={0.7}
                  onPress={() => {
                    setSort(option.key);
                    setSortVisible(false);
                  }}
                  style={{
                    minHeight: 56,
                    padding: t.spacing.md,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: t.spacing.sm,
                    borderRadius: 5,
                    backgroundColor:
                      sort === option.key
                        ? t.colors.primaryLight
                        : 'transparent',
                  }}>
                  <Text
                    style={{
                      flex: 1,
                      fontSize: t.fontSize.base,
                      fontWeight: sort === option.key ? '600' : '400',
                      color:
                        sort === option.key ? t.colors.primary : t.colors.text,
                    }}>
                    {option.title}
                  </Text>
                  {sort === option.key && (
                    <Icon
                      accessible={false}
                      name="check"
                      size={22}
                      color={t.colors.primary}
                    />
                  )}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <FavoriteFolderPickerSheet
        visible={favoritePickerVisible}
        video={selectedVideo}
        onSaved={folderIds => {
          if (!selectedVideo || !uid) {
            return;
          }
          const video = searchVideoToFavoriteVideo(selectedVideo);
          const savedVideo = {
            ...video,
            folderIds: [...new Set([...(video.folderIds ?? []), ...folderIds])],
          };
          setLocalFavoriteState(current => {
            const bvids =
              current.uid === uid ? new Set(current.bvids) : new Set<string>();
            bvids.add(selectedVideo.bvid);
            return {uid, bvids};
          });
          setFavoriteIndex(current => [
            savedVideo,
            ...current.filter(item => item.bvid !== savedVideo.bvid),
          ]);
          for (const folderId of folderIds) {
            useFolderDataStore.getState().upsertVideoInCurrentFolder(folderId, {
              ...savedVideo,
              folderIds: [folderId],
            });
          }
        }}
        onClose={() => {
          setFavoritePickerVisible(false);
          setSelectedVideo(null);
        }}
      />
    </View>
  );
};
