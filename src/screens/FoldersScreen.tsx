import {useReducedMotion} from '../hooks/useReducedMotion';
import {PixelScene} from '../components/PixelScene';
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View,
  FlatList,
  RefreshControl,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Alert,
  ToastAndroid,
  Text,
  TextInput,
  StatusBar,
  BackHandler,
  Modal,
  KeyboardAvoidingView,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { usePlayerStore } from '../store/playerStore';
import { useProgressStore } from '../store/progressStore';
import { IconButton } from '../components/IconButton';
import { Loading } from '../components/Loading';
import { Empty } from '../components/Empty';
import { ErrorView } from '../components/ErrorView';
import { Button } from '../components/Button';
import {
  favoriteService,
  loadGlobalIndexCache,
  subscribeFavoriteFolderUpdates,
} from '../services/favoriteService';
import { importedPlaylistService } from '../services/importedPlaylistService';
import { loadQueue, playWithIntent, resolveCurrentTrack } from '../services/trackPlayer';
import { useAuthStore } from '../store/authStore';
import { prefetchAudioUrl } from '../services/dataPrefetcher';
import { useSettingsStore } from '../store/settingsStore';
import { useImportedPlaylistStore } from '../store/importedPlaylistStore';
import { useSyncStore } from '../store/syncStore';
import { useTheme } from '../theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type {
  FavoriteFolder,
  ImportedPlaylist,
} from '../types/domain';
import FastImage from 'react-native-fast-image';
import { formatDuration } from '../utils/format';
import {useNetworkRecoveryRefresh} from '../hooks/useNetworkRecoveryRefresh';
import {filterFavoriteVideos} from '../utils/favoriteSearch';
import type {FavoriteSearchMode} from '../utils/favoriteSearch';
import {getFavoriteSearchRefreshKey} from '../utils/playbackRefreshKey';

interface HomePlaylistItem {
  sourceKey: string;
  origin: 'owned' | 'collectedFavorite' | 'subscribedSeason';
  id: number;
  title: string;
  mediaCount: number;
  syncState?: FavoriteFolder['syncState'];
  ownerName?: string;
  source?: ImportedPlaylist;
}

interface PlaylistCoverThumbnailProps {
  origin: HomePlaylistItem['origin'];
  folderId?: number;
  initialCover?: string;
  uid: string | null;
  onCoverResolved: (uid: string, folderId: number, cover: string) => void;
}

const PlaylistCoverThumbnail = React.memo<PlaylistCoverThumbnailProps>(
  ({origin, folderId, initialCover, uid, onCoverResolved}) => {
    const t = useTheme();

    useEffect(() => {
      if (origin !== 'owned' || !folderId || !uid || initialCover) {
        return;
      }
      const controller = new AbortController();
      favoriteService
        .getFolderCoverPreview(folderId, controller.signal)
        .then(cover => {
          if (cover && !controller.signal.aborted) {
            onCoverResolved(uid, folderId, cover);
          }
        })
        .catch(() => {});
      return () => controller.abort();
    }, [folderId, initialCover, onCoverResolved, origin, uid]);

    const iconName =
      origin === 'subscribedSeason'
        ? 'view-grid-outline'
        : origin === 'collectedFavorite'
          ? 'folder-heart-outline'
          : 'folder-music-outline';

    return (
      <View
        style={{
          width: '100%',
          aspectRatio: 1,
          borderRadius: t.radius.sm,
          overflow: 'hidden',
          backgroundColor: t.colors.primaryLight,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: t.spacing.sm,
        }}>
        {initialCover ? (
          <FastImage
            source={{uri: initialCover}}
            style={{width: '100%', height: '100%'}}
            resizeMode={FastImage.resizeMode.cover}
          />
        ) : (
          <Icon name={iconName} size={29} color={t.colors.primary} />
        )}
      </View>
    );
  },
);

const EMPTY_IMPORTED_CATALOG: ImportedPlaylist[] = [];
const EMPTY_VISIBLE_SOURCE_KEYS: string[] = [];

export const FoldersScreen = ({ navigation }: any) => {
  const t = useTheme();
  const reducedMotion = useReducedMotion();
  const {width, fontScale} = useWindowDimensions();
  const compactLayout = width < 360 || fontScale > 1.25;
  const uid = useAuthStore((s) => s.userId);
  const hiddenFolderIds = useSettingsStore((s) => s.hiddenFolderIds);
  const importedCatalog = useImportedPlaylistStore(s =>
    uid
      ? s.catalogByUid[uid] ?? EMPTY_IMPORTED_CATALOG
      : EMPTY_IMPORTED_CATALOG,
  );
  const visibleSourceKeys = useImportedPlaylistStore(s =>
    uid
      ? s.visibleSourceKeysByUid[uid] ?? EMPTY_VISIBLE_SOURCE_KEYS
      : EMPTY_VISIBLE_SOURCE_KEYS,
  );
  const setImportedCatalog = useImportedPlaylistStore((s) => s.setCatalog);
  const setQueue = usePlayerStore((s) => s.setQueue);
  const [allFolders, setAllFolders] = useState<FavoriteFolder[] | null>(null);
  const [loadedFoldersUid, setLoadedFoldersUid] = useState<string | null>(null);
  const [folderCoverCache, setFolderCoverCache] = useState<{
    uid: string | null;
    covers: Record<number, string>;
  }>({uid: null, covers: {}});
  const [, setGlobalIndexReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importedSyncError, setImportedSyncError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const insets = useSafeAreaInsets();
  const syncStatus = useSyncStore((s) => s.syncStatus);
  const isSyncing = syncStatus === 'syncing';

  // 根据用户偏好过滤出可见的收藏夹
  const folders = useMemo(
    () =>
      allFolders && loadedFoldersUid === uid
        ? allFolders.filter(folder => !hiddenFolderIds.includes(folder.id))
        : null,
    [allFolders, hiddenFolderIds, loadedFoldersUid, uid],
  );

  // 全局搜索关键字
  const [searchQuery, setSearchQuery] = useState('');
  const [favoriteSearchMode, setFavoriteSearchMode] = useState<FavoriteSearchMode>('keyword');
  const [searchActive, setSearchActive] = useState(false);
  const [folderTab, setFolderTab] = useState<'all' | 'owned' | 'collected'>('all');
  const [createFolderVisible, setCreateFolderVisible] = useState(false);
  const [favoriteError, setFavoriteError] = useState<string | null>(null);
  const [createFolderLoading, setCreateFolderLoading] = useState(false);
  const [newFolderTitle, setNewFolderTitle] = useState('');
  const [newFolderIsPrivate, setNewFolderIsPrivate] = useState(true);
  const visibleImportedSources = importedCatalog.filter(source => visibleSourceKeys.includes(source.sourceKey));
  const playlistItems: HomePlaylistItem[] | null = folders !== null || visibleImportedSources.length > 0
    ? [
        ...(folders ?? []).map(folder => ({
          sourceKey: `ownedFavorite:${folder.id}`,
          origin: 'owned' as const,
          id: folder.id,
          title: folder.title,
          mediaCount: folder.mediaCount,
          syncState: folder.syncState,
        })),
        ...visibleImportedSources.map(source => ({
          sourceKey: source.sourceKey,
          origin: source.kind,
          id: source.remoteId,
          title: source.title,
          mediaCount: source.mediaCount,
          ownerName: source.ownerName,
          source,
        })),
      ]
    : null;

  const visiblePlaylistItems = playlistItems?.filter(item =>
    folderTab === 'all' ||
    (folderTab === 'owned' && item.origin === 'owned') ||
    (folderTab === 'collected' && item.origin !== 'owned'),
  ) ?? null;
  const ownedPlaylistCount = playlistItems?.filter(item => item.origin === 'owned').length ?? 0;
  const collectedPlaylistCount = playlistItems?.filter(item => item.origin !== 'owned').length ?? 0;

  const visibleGlobalIndex = favoriteService.getGlobalIndex(hiddenFolderIds, visibleSourceKeys);
  const searchableGlobalIndex = favoriteService.getGlobalIndex(
    [],
    importedCatalog.map(source => source.sourceKey),
  );
  const normalizedSearchQuery = searchQuery.trim().toLowerCase();
  const isGlobalSearch = searchActive && normalizedSearchQuery.length > 0;
  const isGlobalIndexEmpty = searchableGlobalIndex.length === 0;
  const isSearchDisabled = isSyncing || isGlobalIndexEmpty;
  const filteredVideos = useMemo(() => {
    if (!isGlobalSearch) {
      return [];
    }
    return filterFavoriteVideos(searchableGlobalIndex, normalizedSearchQuery, favoriteSearchMode);
  }, [favoriteSearchMode, isGlobalSearch, normalizedSearchQuery, searchableGlobalIndex]);

  const load = useCallback(
    async (force = false) => {
      if (!uid) {
        setAllFolders(null);
        setLoadedFoldersUid(null);
        setRefreshing(false);
        return;
      }
      setError(null);
      setImportedSyncError(null);
      try {
        const data = await favoriteService.getFolders(uid, force);
        if (useAuthStore.getState().userId === uid) {
          setAllFolders(data);
          setLoadedFoldersUid(uid);
        }
      } catch (e: any) {
        setError(e.message || '加载失败');
      }
      try {
        const sources = await importedPlaylistService.getCollectedPlaylists(uid, force);
        setImportedCatalog(uid, sources);
      } catch (e: any) {
        setImportedSyncError(e.message || '外部收藏来源同步失败');
      }
      setRefreshing(false);
    },
    [uid, setImportedCatalog]
  );

  useNetworkRecoveryRefresh(() => {
    setRefreshing(true);
    return load(true);
  }, Boolean(uid && (error || importedSyncError)));

  const saveFolderCover = useCallback(
    (expectedUid: string, folderId: number, cover: string) => {
      if (useAuthStore.getState().userId !== expectedUid) {
        return;
      }
      setFolderCoverCache(current => ({
        uid: expectedUid,
        covers: {
          ...(current.uid === expectedUid ? current.covers : {}),
          [folderId]: cover,
        },
      }));
    },
    [],
  );

  useEffect(() => {
    setFolderCoverCache({uid, covers: {}});
  }, [uid]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!uid) return;
    return subscribeFavoriteFolderUpdates(updatedUid => {
      if (updatedUid !== uid || useAuthStore.getState().userId !== uid) return;
      void favoriteService.getFolders(uid).then(data => {
        setAllFolders(data);
        setLoadedFoldersUid(uid);
      }).catch(() => {});
    });
  }, [uid]);

  // 【修复】组件挂载时确保全局索引缓存已加载，并触发重新渲染以更新 isGlobalIndexEmpty
  useEffect(() => {
    loadGlobalIndexCache().then(() => setGlobalIndexReady(true));
  }, []);

  useEffect(() => {
    const onBackPress = () => {
      if (searchActive || searchQuery.length > 0) {
        setSearchQuery('');
        setSearchActive(false);
        return true;
      }
      return false;
    };
    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => subscription.remove();
  }, [searchActive, searchQuery]);

  useEffect(() => {
    StatusBar.setBarStyle(t.isDark ? 'light-content' : 'dark-content');
    StatusBar.setTranslucent(true);
  }, [t.isDark]);

  const onRefresh = () => {
    setRefreshing(true);
    load(true);
  };

  const handleCreateFavoriteFolder = async () => {
    if (!uid || createFolderLoading) return;
    setCreateFolderLoading(true);
    setFavoriteError(null);
    try {
      const folder = await favoriteService.createFavoriteFolder(
        uid,
        newFolderTitle,
        newFolderIsPrivate ? 1 : 0,
      );
      setNewFolderTitle('');
      if (allFolders !== null && loadedFoldersUid === uid) {
        setAllFolders(previous => previous
          ? [...previous.filter(item => item.id !== folder.id), folder]
          : [folder]);
        setLoadedFoldersUid(uid);
      }
      setCreateFolderVisible(false);
      const message = '已在本机创建收藏夹，正在后台同步到 B 站';
      if (Platform.OS === 'android') ToastAndroid.show(message, ToastAndroid.SHORT);
      else Alert.alert('完成', message);
    } catch (createError) {
      setFavoriteError(createError instanceof Error ? createError.message : '新建收藏夹失败');
    } finally {
      setCreateFolderLoading(false);
    }
  };

  const openCreateFolder = () => {
    if (!uid) {
      Alert.alert('需要登录', '请先登录 B 站账号后再创建收藏夹');
      return;
    }
    setNewFolderTitle('');
    setFavoriteError(null);
    setCreateFolderVisible(true);
  };

  const cancelSearch = () => {
    setSearchQuery('');
    setSearchActive(false);
  };

  const statusBarHeight = Platform.OS === 'android' ? Math.max(insets.top, StatusBar.currentHeight ?? 0) : insets.top;

  const s = StyleSheet.create({
    container: { flex: 1, backgroundColor: t.colors.background },
    list: {
      paddingHorizontal: t.spacing.lg,
      paddingTop: t.spacing.md,
      paddingBottom: t.spacing.xl,
    },
    cancelSearch: {minHeight: 48, minWidth: 48, marginLeft: t.spacing.sm, alignItems: 'center', justifyContent: 'center'},
    headerContent: {flex: 1, minWidth: 0},
    headerTitle: {
      fontFamily: 'serif',
      fontSize: 30,
      fontWeight: '700',
      color: t.colors.text,
    },
    headerSubtitle: {fontSize: t.fontSize.sm, color: t.colors.textSub, marginTop: t.spacing.xs},
    listTitle: {fontSize: t.fontSize.md, fontWeight: '600', color: t.colors.text, marginTop: t.spacing.xl, marginBottom: t.spacing.sm},
  });

  const handleRandomPlayAll = async () => {
    const shuffled = await favoriteService.getRandomVideos(undefined, 100, hiddenFolderIds, visibleSourceKeys);
    if (shuffled.length === 0) {
      if (Platform.OS === 'android') {
        ToastAndroid.show(
          '全局索引为空或正在同步中，请稍后再试',
          ToastAndroid.SHORT
        );
      } else {
        Alert.alert('提示', '全局索引为空或正在同步中，请稍后再试');
      }
      return;
    }
    // 全局随机队列不属于单个收藏夹，显式清除上一队列的来源上下文。
    setQueue(shuffled, shuffled[0]?.bvid, {});
    // ======== 【P0防闪烁优化】跳转前清空旧播放上下文 ========
    usePlayerStore.getState().setResolving(true);
    useProgressStore.getState().resetProgress();
    // 【P0性能优化】极速并发预取：与 loadQueue Bridge 调用并行执行
    const target = shuffled[0];
    if (target) {
      prefetchAudioUrl(target.bvid, target.parts?.[0]?.cid).catch(() => {});
    }
    const version = await loadQueue(shuffled, shuffled[0]?.bvid);
    // 【修复E】显式调用 play()，不再依赖 _pendingPlay 事件标志
    await playWithIntent();
    // 【P0性能优化】主动触发解析，跳过 PlaybackError 等待
    resolveCurrentTrack(version).catch(() => {});
    navigation.navigate('Player');
  };

  const folderTabs = !searchActive && playlistItems !== null ? (
    <View style={{paddingHorizontal: t.spacing.lg, paddingTop: t.spacing.md}}>
        <View
          style={{
            flexDirection: 'row',
            borderBottomWidth: 1,
            borderColor: t.colors.divider,
          }}>
        {([
          {key: 'all', title: '全部', count: playlistItems.length},
          {key: 'owned', title: '我创建', count: ownedPlaylistCount},
          {key: 'collected', title: '我收藏', count: collectedPlaylistCount},
        ] as const).map(tab => {
          const selected = folderTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              accessibilityRole="tab"
              accessibilityLabel={`${tab.title}，${tab.count} 个播放列表`}
              accessibilityState={{selected}}
              onPress={() => setFolderTab(tab.key)}
                style={{
                  flex: 1,
                  minHeight: 48,
                  paddingHorizontal: 4,
                  paddingVertical: t.spacing.sm,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderBottomWidth: 2,
                  borderColor: selected ? t.colors.primary : 'transparent',
                }}>
                <Text
                  style={{
                    color: selected ? t.colors.primary : t.colors.textSub,
                    fontSize: t.fontSize.sm,
                    fontWeight: selected ? '600' : '400',
                    textAlign: 'center',
                  }}>
                {tab.title} {tab.count}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  ) : null;

  return (
    // 【性能优化】collapsable=false 确保 Android 上屏幕容器不被 View 融合优化
    <View style={s.container} {...(Platform.OS === 'android' ? { collapsable: false as any } : {})}>
      <StatusBar
        barStyle={t.isDark ? 'light-content' : 'dark-content'}
        translucent
        backgroundColor="transparent"
      />
      {searchActive ? (
        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: t.spacing.lg,
          paddingTop: statusBarHeight + t.spacing.sm,
          paddingBottom: t.spacing.md,
        }}>
          <View style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            minHeight: 48,
            paddingHorizontal: t.spacing.md,
            borderRadius: t.radius.full,
            backgroundColor: t.colors.surfaceHigh,
            opacity: isSearchDisabled ? 0.65 : 1,
          }}>
            <Icon name="magnify" size={22} color={t.colors.textHint} />
            <TextInput
              autoFocus={searchActive}
              style={{flex: 1, marginLeft: t.spacing.sm, color: t.colors.text, fontSize: t.fontSize.base, padding: 0}}
              accessibilityLabel={favoriteSearchMode === 'keyword' ? '收藏视频关键词' : '收藏视频作者'}
              placeholder={isSyncing ? '索引同步中，暂不可搜索' : isGlobalIndexEmpty ? '全局索引为空，暂不可搜' : favoriteSearchMode === 'keyword' ? '输入视频标题关键词' : '输入 UP 主名称'}
              placeholderTextColor={t.colors.textHint}
              value={searchQuery}
              onChangeText={setSearchQuery}
              returnKeyType="search"
              editable={!isSearchDisabled}
            />
            {searchQuery.length > 0 && (
              <IconButton
                name="close-circle"
                accessibilityLabel="清空搜索内容"
                size={20}
                color={t.colors.textHint}
                onPress={() => setSearchQuery('')}
              />
            )}
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="取消搜索" onPress={cancelSearch} style={s.cancelSearch}>
            <Text style={{fontSize: t.fontSize.base, color: t.colors.primary}}>取消</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: t.spacing.lg,
          paddingTop: statusBarHeight + t.spacing.sm,
          paddingBottom: t.spacing.sm,
        }}>
          <View style={s.headerContent}>
            <Text
              style={{
                fontFamily: 'monospace',
                color: t.colors.primary,
                letterSpacing: 2,
              }}>
              05 / LIBRARY
            </Text>
            <Text accessibilityRole="header" style={s.headerTitle}>收藏夹</Text>
            <Text style={s.headerSubtitle}>
              {playlistItems === null ? '你的音乐收藏，在这里相遇' : `${playlistItems.length} 个播放列表 · 随时听喜欢的`}
            </Text>
          </View>
          <View style={{flexDirection: 'row', alignItems: 'center'}}>
            <IconButton
              name="magnify"
              accessibilityLabel="搜索所有收藏内容"
              size={27}
              color={t.colors.text}
              onPress={() => setSearchActive(true)}
            />
            <IconButton
              name="plus"
              accessibilityLabel="新建收藏夹"
              size={28}
              color={t.colors.text}
              style={{marginLeft: t.spacing.xs}}
              onPress={openCreateFolder}
            />
          </View>
        </View>
      )}

      {searchActive && (
        <View style={{flexDirection: 'row', paddingHorizontal: t.spacing.lg, paddingBottom: t.spacing.sm, gap: t.spacing.sm}}>
          {([
            {key: 'keyword', title: '关键词'},
            {key: 'author', title: '作者'},
          ] as const).map(option => {
            const selected = favoriteSearchMode === option.key;
            return (
              <TouchableOpacity
                key={option.key}
                accessibilityRole="tab"
                accessibilityLabel={`按${option.title}搜索收藏视频`}
                accessibilityState={{selected}}
                onPress={() => setFavoriteSearchMode(option.key)}
                style={{flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: t.radius.full, borderWidth: 1, borderColor: selected ? t.colors.primary : t.colors.divider, backgroundColor: selected ? t.colors.primaryLight : t.colors.surfaceHigh}}>
                <Text style={{fontSize: t.fontSize.sm, color: selected ? t.colors.primary : t.colors.textSub, fontWeight: selected ? '600' : '400'}}>{option.title}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {importedSyncError && !isGlobalSearch && (
        <Text accessibilityLiveRegion="polite" style={{ color: t.colors.textSub, fontSize: t.fontSize.sm, lineHeight: 20, paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.sm }}>
          {importedCatalog.length > 0 ? '外部来源同步失败，保留上次目录' : '外部来源同步失败，可下拉重试'}：{importedSyncError}
        </Text>
      )}
      {error && playlistItems !== null && !isGlobalSearch && (
        <Text accessibilityLiveRegion="polite" style={{color: t.colors.error, fontSize: t.fontSize.sm, paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.sm}}>
          收藏夹刷新失败，当前显示已加载内容：{error}
        </Text>
      )}

      {folderTabs}

      {!uid ? (
        <Empty title="登录后，收藏会出现在这里" hint="前往设置登录 B 站，查看收藏夹与订阅合集" />
      ) : playlistItems === null && !error ? (
        <Loading />
      ) : error && playlistItems === null ? (
        <ErrorView message={error} onRetry={() => load(true)} />
      ) : searchActive && normalizedSearchQuery.length === 0 ? (
        <Empty search="idle" title="搜索全收藏夹" hint={favoriteSearchMode === 'keyword' ? '输入视频标题关键词，查找本机已同步的收藏内容' : '输入 UP 主名称，查找本机已同步的收藏内容'} />
      ) : !isGlobalSearch && visiblePlaylistItems!.length === 0 ? (
        <Empty
          title={folderTab === 'owned' ? '还没有自己创建的收藏夹' : folderTab === 'collected' ? '还没有收藏的合集' : '没有可见的收藏夹'}
          hint="可在设置的收藏夹偏好中选择要显示的来源"
        />
      ) : isGlobalSearch && filteredVideos.length === 0 ? (
        <Empty
          search="missing"
          title="没有匹配的收藏内容"
          hint="尝试更换搜索词或切换关键词、作者模式"
        />
      ) : isGlobalSearch ? (
        <FlatList
          style={{flex: 1}}
          contentContainerStyle={s.list}
          showsVerticalScrollIndicator={false}
          data={filteredVideos}
          keyExtractor={(it) => it.bvid}
          // ========== 性能优化参数 ==========
          removeClippedSubviews={true}
          maxToRenderPerBatch={10}
          windowSize={5}
          initialNumToRender={10}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          // =================================
          ListHeaderComponent={
            <View style={{paddingHorizontal: t.spacing.xs, paddingBottom: t.spacing.sm}}>
              <Text style={{fontSize: t.fontSize.sm, color: t.colors.textSub}}>
                共 <Text style={{color: t.colors.primary, fontWeight: '600'}}>{filteredVideos.length}</Text> 条收藏内容
              </Text>
            </View>
          }
          ItemSeparatorComponent={() => <View style={{ height: t.spacing.md }} />}
          renderItem={({ item }) => {
            const folderTitle = item.folderIds
              ?.map(folderId => folders?.find(folder => folder.id === folderId)?.title)
              .find(Boolean);
            const sourceTitle = item.sourceKeys
              ?.map(sourceKey => importedCatalog.find(source => source.sourceKey === sourceKey)?.title)
              .find(Boolean);
            const collectionTitle = folderTitle || sourceTitle;
            return (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`播放 ${item.title}，${item.upper?.name || '未知 UP 主'}`}
                activeOpacity={0.72}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: t.spacing.sm,
                  paddingHorizontal: t.spacing.sm,
                  backgroundColor: t.colors.surface,
                  borderRadius: t.radius.lg,
                }}
                onPress={async () => {
                const video = item;
                const playbackContext = {
                  refreshKey: uid
                    ? getFavoriteSearchRefreshKey(uid, searchQuery, favoriteSearchMode)
                    : undefined,
                  favoriteSearch: uid
                    ? {uid, keyword: searchQuery.trim(), mode: favoriteSearchMode}
                    : undefined,
                };
                const isCurrentSelection = () =>
                  usePlayerStore.getState().playContext === playbackContext &&
                  useAuthStore.getState().userId === uid;
                try {
                  // 完整搜索结果属于逻辑队列，原生音频仍由 TrackPlayer 按需缓冲。
                  const queueVideos = filteredVideos;
                  setQueue(queueVideos, video.bvid, playbackContext);
                  // 【P0防闪烁优化】跳转前清空旧播放上下文
                  usePlayerStore.getState().setResolving(true);
                  useProgressStore.getState().resetProgress();
                  prefetchAudioUrl(video.bvid, video.parts?.[0]?.cid).catch(() => {});
                  const version = await loadQueue(queueVideos, video.bvid);
                  if (!isCurrentSelection()) return;
                  if (!version) {
                    throw new Error(usePlayerStore.getState().playbackError || '视频暂时无法播放');
                  }
                  resolveCurrentTrack(version).catch(() => {});
                  navigation.navigate('Player');
                } catch (e: any) {
                  if (!isCurrentSelection()) return;
                  const msg = e.message || '播放失败';
                  if (Platform.OS === 'android') {
                    ToastAndroid.show(msg, ToastAndroid.SHORT);
                  } else {
                    Alert.alert('播放错误', msg);
                  }
                  usePlayerStore.getState().setResolving(false);
                }
                }}
              >
                <View>
                  <FastImage
                    source={{uri: item.cover}}
                    style={{width: compactLayout ? 88 : 112, height: compactLayout ? 64 : 76, borderRadius: 12, backgroundColor: t.colors.surfaceHigh}}
                    resizeMode={FastImage.resizeMode.cover}
                  />
                  <View style={{position: 'absolute', bottom: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.66)', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 7}}>
                    <Text style={{color: '#fff', fontSize: 12}}>{formatDuration(item.duration)}</Text>
                  </View>
                </View>
                <View style={{flex: 1, minWidth: 0, marginLeft: t.spacing.md, justifyContent: 'center'}}>
                  <Text style={{fontSize: t.fontSize.base, color: t.colors.text, fontWeight: '600', marginBottom: t.spacing.xs}} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <View style={{flexDirection: 'row', alignItems: 'center'}}>
                    <Icon name="account-outline" size={16} color={t.colors.textSub} />
                    <Text style={{fontSize: t.fontSize.sm, color: t.colors.textSub, marginLeft: 3, flex: 1}} numberOfLines={1}>
                      {item.upper?.name || '未知 UP 主'}
                    </Text>
                  </View>
                  <Text style={{fontSize: t.fontSize.xs, color: t.colors.textSub, marginTop: 4}} numberOfLines={1}>
                    {collectionTitle ? `收藏夹 · ${collectionTitle}` : '已同步收藏内容'}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      ) : (
        <FlatList
          style={{flex: 1}}
          contentContainerStyle={s.list}
          showsVerticalScrollIndicator={false}
          key="record-shelves"
          numColumns={2}
          columnWrapperStyle={{justifyContent: 'space-between'}}
          data={visiblePlaylistItems}
          // ========== 性能优化参数 ==========
          removeClippedSubviews={true}
          maxToRenderPerBatch={10}
          windowSize={5}
          initialNumToRender={10}
          ListHeaderComponent={
            <View style={{marginBottom: t.spacing.xs}}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  marginTop: t.spacing.md,
                  paddingVertical: t.spacing.sm,
                  borderBottomWidth: 1,
                  borderColor: t.colors.divider,
                }}>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`随机播放全部收藏，${visibleGlobalIndex.length} 个已同步视频`} activeOpacity={0.75} onPress={handleRandomPlayAll} style={{flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center'}}>
                  <View style={{width: '23%', aspectRatio: 1}}>
                    <PixelScene scene="deck" />
                  </View>
                  <View style={{flex: 1, marginLeft: t.spacing.md}}>
                    <Text style={{fontSize: t.fontSize.md, color: t.colors.text, fontWeight: '600'}}>全局随机播放</Text>
                    <Text style={{fontSize: t.fontSize.sm, color: t.colors.textSub, marginTop: 3}}>{visibleGlobalIndex.length} 个已同步视频</Text>
                  </View>
                  <Icon
                    name="shuffle-variant"
                    size={21}
                    color={t.colors.primary}
                  />
                  {!compactLayout && (
                    <View style={{width: '23%', aspectRatio: 1}}>
                      <PixelScene scene="crate" />
                    </View>
                  )}
                </TouchableOpacity>
              </View>
              <Text accessibilityRole="header" style={s.listTitle}>
                {folderTab === 'all' ? '全部播放列表' : folderTab === 'owned' ? '我创建的收藏夹' : '我收藏的播放列表'}
              </Text>
            </View>
          }
          keyExtractor={(it) => it.sourceKey}
          ItemSeparatorComponent={() => (
            <View style={{ height: t.spacing.md }} />
          )}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={t.colors.primary}
            />
          }
          renderItem={({ item }) => {
            const indexedCover = item.origin === 'owned'
              ? visibleGlobalIndex.find(video => video.folderIds?.includes(item.id))?.cover
              : undefined;
            const coverUri = item.source?.cover ||
              (folderCoverCache.uid === uid ? folderCoverCache.covers[item.id] : undefined) ||
              indexedCover;
            const itemKind = item.origin === 'owned' ? '我创建' : item.origin === 'collectedFavorite' ? '他人收藏夹' : '订阅合集';
            return (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`${item.title}，${itemKind}，${item.mediaCount} 个视频${item.syncState ? '，同步尚未完成' : ''}`}
                accessibilityHint="打开播放列表"
                activeOpacity={0.72}
                onPress={() => {
                  if (item.syncState) {
                    const message = item.syncState === 'retrying'
                      ? '收藏夹同步暂未完成，后台会继续重试'
                      : '收藏夹正在同步到 B 站，完成后即可打开';
                    if (Platform.OS === 'android') ToastAndroid.show(message, ToastAndroid.SHORT);
                    else Alert.alert('收藏夹同步中', message);
                    return;
                  }
                  if (item.origin === 'owned') {
                    navigation.navigate('Videos', {
                      mediaId: item.id,
                      title: item.title,
                      mediaCount: item.mediaCount,
                      cover: coverUri,
                    });
                  } else if (item.source) {
                    navigation.navigate('Videos', {source: item.source});
                  }
                }}
                style={{width: '48%', paddingBottom: t.spacing.sm}}>
                <PlaylistCoverThumbnail
                  origin={item.origin}
                  folderId={item.origin === 'owned' && !item.syncState ? item.id : undefined}
                  initialCover={coverUri}
                  uid={uid}
                  onCoverResolved={saveFolderCover}
                />
                <View style={{flex: 1, minWidth: 0, minHeight: 68, justifyContent: 'center'}}>
                  <Text
                    style={{
                      fontFamily: 'serif',
                      fontSize: t.fontSize.lg,
                      color: t.colors.text,
                      fontWeight: '600',
                    }}
                    numberOfLines={2}>
                    {item.title}
                  </Text>
                  <Text style={{fontSize: t.fontSize.sm, color: t.colors.textSub, marginTop: 5}} numberOfLines={1}>
                    {item.syncState
                      ? item.syncState === 'retrying' ? 'B 站同步重试中' : '正在同步到 B 站'
                      : `${item.ownerName ? `${item.ownerName} · ` : ''}${item.mediaCount} 个视频`}
                  </Text>
                  <Text style={{fontSize: t.fontSize.xs, color: t.colors.primary, marginTop: 4}} numberOfLines={1}>{itemKind}</Text>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}
      <Modal
        visible={createFolderVisible}
        animationType={reducedMotion ? 'none' : 'slide'}
        transparent
        onRequestClose={() => {
          if (!createFolderLoading) {
            setCreateFolderVisible(false);
          }
        }}
      >
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{flex: 1, justifyContent: 'flex-end', backgroundColor: t.colors.overlay}}>
          <ScrollView keyboardShouldPersistTaps="handled" style={{
            flexGrow: 0,
            maxHeight: '80%',
            backgroundColor: t.colors.surfaceRaised,
            borderTopLeftRadius: 12,
            borderTopRightRadius: 12,
          }} contentContainerStyle={{padding: t.spacing.lg, paddingBottom: Math.max(insets.bottom, t.spacing.lg)}}>
            <View style={{width: 40, height: 4, alignSelf: 'center', borderRadius: 2, backgroundColor: t.colors.divider, marginBottom: t.spacing.md}} />
            <Text accessibilityRole="header" style={{fontSize: t.fontSize.lg, color: t.colors.text, fontWeight: '700'}}>新建收藏夹</Text>
            <Text style={{fontSize: t.fontSize.sm, color: t.colors.textSub, marginTop: t.spacing.sm}}>给喜欢的内容一个专属位置</Text>
            <Text style={{fontSize: t.fontSize.sm, color: t.colors.text, marginTop: t.spacing.lg, marginBottom: t.spacing.sm}}>收藏夹名称</Text>
            <TextInput
              accessibilityLabel="收藏夹名称"
              value={newFolderTitle}
              onChangeText={setNewFolderTitle}
              placeholder="输入收藏夹名称"
              placeholderTextColor={t.colors.textHint}
              autoFocus
              style={{minHeight: 52, paddingHorizontal: t.spacing.md, color: t.colors.text, fontSize: t.fontSize.base, backgroundColor: t.colors.surfaceHigh, borderRadius: 16}}
            />
            <TouchableOpacity
              accessibilityRole="switch"
              accessibilityLabel="私密收藏夹"
              accessibilityState={{checked: newFolderIsPrivate}}
              accessibilityHint="切换公开或私密，公开收藏夹可被他人查看"
              onPress={() => setNewFolderIsPrivate(value => !value)}
              style={{minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingVertical: t.spacing.md}}>
              <Icon name={newFolderIsPrivate ? 'lock-outline' : 'earth'} size={19} color={t.colors.primary} />
              <Text style={{flex: 1, color: t.colors.text, fontSize: t.fontSize.sm, marginLeft: t.spacing.sm}}>
                {newFolderIsPrivate ? '私密收藏夹' : '公开收藏夹'} · 点按切换
              </Text>
            </TouchableOpacity>
            {favoriteError && (
              <Text accessibilityRole="alert" style={{color: t.colors.error, fontSize: t.fontSize.sm, marginVertical: t.spacing.xs}}>
                {favoriteError}
              </Text>
            )}
            <Button
              title="创建收藏夹"
              onPress={handleCreateFavoriteFolder}
              disabled={!newFolderTitle.trim()}
              loading={createFolderLoading}
              style={{minHeight: 52, marginTop: t.spacing.sm}}
            />
            <Button
              title="关闭"
              variant="secondary"
              onPress={() => setCreateFolderVisible(false)}
              disabled={createFolderLoading}
              style={{minHeight: 48, marginTop: t.spacing.sm}}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};
