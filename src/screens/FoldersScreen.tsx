import {useReducedMotion} from '../hooks/useReducedMotion';
import {PrintArt} from '../components/PrintArt';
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
import { useTheme } from '../theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type {
  FavoriteFolder,
  ImportedPlaylist,
} from '../types/domain';
import FastImage from 'react-native-fast-image';
import {useNetworkRecoveryRefresh} from '../hooks/useNetworkRecoveryRefresh';
import {useIsFocused} from '@react-navigation/native';
import {State, usePlaybackState} from 'react-native-track-player';
import {useSpectrumPoller} from '../hooks/useSpectrumPoller';
import {LiveSpectrumBars} from '../components/LiveSpectrumBars';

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
          aspectRatio: 1.03,
          borderRadius: t.radius.sm,
          overflow: 'hidden',
          backgroundColor: t.colors.primaryLight,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 2,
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
  const isFocused = useIsFocused();
  const reducedMotion = useReducedMotion();
  const {width} = useWindowDimensions();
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
  const currentBvid = usePlayerStore(state => state.currentBvid);
  const playback = usePlaybackState();
  const isPlaying = playback.state === State.Playing;
  const {spectrum} = useSpectrumPoller(
    isFocused && isPlaying,
    80,
    64,
    false,
    currentBvid,
  );

  // 根据用户偏好过滤出可见的收藏夹
  const folders = useMemo(
    () =>
      allFolders && loadedFoldersUid === uid
        ? allFolders.filter(folder => !hiddenFolderIds.includes(folder.id))
        : null,
    [allFolders, hiddenFolderIds, loadedFoldersUid, uid],
  );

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

  // 收藏夹首页的全局随机播放需要等待索引缓存就绪后重新计算
  useEffect(() => {
    loadGlobalIndexCache().then(() => setGlobalIndexReady(true));
  }, []);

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
      const message = '已在本机创建收藏夹，正在后台同步';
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
      Alert.alert('需要登录', '请先登录账号后再创建收藏夹');
      return;
    }
    setNewFolderTitle('');
    setFavoriteError(null);
    setCreateFolderVisible(true);
  };

  const statusBarHeight = Platform.OS === 'android' ? Math.max(insets.top, StatusBar.currentHeight ?? 0) : insets.top;

  const s = StyleSheet.create({
    container: { flex: 1, backgroundColor: t.colors.background },
    list: {
      paddingHorizontal: t.spacing.lg,
      paddingTop: 9,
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

  const folderTabs = playlistItems !== null ? (
    <View style={{paddingHorizontal: 13, paddingTop: 0}}>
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
                  minHeight: 32,
                  paddingHorizontal: 4,
                  paddingVertical: 3,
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
<View style={{paddingTop:statusBarHeight}}><View style={{flexDirection:'row',alignItems:'center',marginHorizontal:12,borderColor:t.colors.divider,borderBottomWidth:0.6}}><Text accessibilityRole='header' style={[s.headerTitle,{fontSize:33}]}>收藏夹</Text><Text style={{flex:1,marginLeft:12,paddingLeft:12,borderLeftWidth:.6,borderColor:t.colors.textSub,fontFamily:'serif',fontSize:10,letterSpacing:2,color:t.colors.text}}>LIBRARY</Text>
          <View style={{flexDirection: 'row', alignItems: 'center'}}>
            <IconButton
              name="magnify"
              accessibilityLabel="全站搜索"
              size={22}
              color={t.colors.text}
              onPress={() => navigation.navigate('Search',{initialMode:'favorites'})}
            />
            <IconButton
              name="plus"
              accessibilityLabel="新建收藏夹"
              size={22}
              color={t.colors.text}
              style={{marginLeft: t.spacing.xs}}
              onPress={openCreateFolder}
            />
          </View>
</View></View>




      {importedSyncError && (
        <Text accessibilityLiveRegion="polite" style={{ color: t.colors.textSub, fontSize: t.fontSize.sm, lineHeight: 20, paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.sm }}>
          {importedCatalog.length > 0 ? '外部来源同步失败，保留上次目录' : '外部来源同步失败，可下拉重试'}：{importedSyncError}
        </Text>
      )}
      {error && playlistItems !== null && (
        <Text accessibilityLiveRegion="polite" style={{color: t.colors.error, fontSize: t.fontSize.sm, paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.sm}}>
          收藏夹刷新失败，当前显示已加载内容：{error}
        </Text>
      )}

      {folderTabs}

      {!uid ? (
        <Empty title="登录后，收藏会出现在这里" hint="前往设置登录账号，查看收藏夹与订阅合集" />
      ) : playlistItems === null && !error ? (
        <Loading />
      ) : error && playlistItems === null ? (
        <ErrorView message={error} onRetry={() => load(true)} />
      ) : visiblePlaylistItems!.length === 0 ? (
        <Empty
          title={folderTab === 'owned' ? '还没有自己创建的收藏夹' : folderTab === 'collected' ? '还没有收藏的合集' : '没有可见的收藏夹'}
          hint="可在设置的收藏夹偏好中选择要显示的来源"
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
<TouchableOpacity accessibilityRole="button" accessibilityLabel={'随机播放全部收藏，'+visibleGlobalIndex.length+' 个已同步视频'} onPress={handleRandomPlayAll} style={{width:width-18,alignSelf:"center",marginBottom:7,aspectRatio:341/114,backgroundColor:'#F7F2EB',borderRadius:t.radius.lg,overflow:'hidden'}}><View style={{position:'absolute',left:0,width:'31.7%',height:'100%'}}><PrintArt scene="vinyl" animate={false}/></View><View style={{position:'absolute',right:0,width:'34%',height:'100%'}}><PrintArt scene="shelf" animate={false}/></View><View style={{position:'absolute',bottom:0,left:'31.7%',width:'34.4%',height:'30.7%'}}><PrintArt scene="books" animate={false}/></View><View style={{position:'absolute',left:'31%',width:'40%',top:'11%',height:'43%',backgroundColor:'#F7F2EB',justifyContent:'center'}}><Text numberOfLines={1} adjustsFontSizeToFit style={{fontFamily:'serif',fontWeight:'700',fontSize:16,color:t.colors.text}}><Icon name="shuffle-variant" color={t.colors.primary} size={19}/> 全局随机播放</Text><Text style={{fontSize:10,marginLeft:24,color:t.colors.textSub}}>{visibleGlobalIndex.length} 个已同步视频</Text></View><View style={{position:'absolute',left:'36%',top:'56%'}}><LiveSpectrumBars width={94} spectrum={isPlaying ? spectrum : []} /></View></TouchableOpacity>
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
                      : '收藏夹正在同步，完成后即可打开';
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
                style={{width: '48%', paddingBottom: 0}}>
                <PlaylistCoverThumbnail
                  origin={item.origin}
                  folderId={item.origin === 'owned' && !item.syncState ? item.id : undefined}
                  initialCover={coverUri}
                  uid={uid}
                  onCoverResolved={saveFolderCover}
                />
                <View style={{flex: 1, minWidth: 0, minHeight: 34, justifyContent: 'center'}}>
                  <Text
                    style={{
                      fontFamily: 'serif',
                      fontSize: t.fontSize.lg,
                      color: t.colors.text,
                      fontWeight: '600',
                    }}
numberOfLines={1}>
                    {item.title}
                  </Text>
<Text style={{fontSize:10,color:t.colors.textSub,marginTop:1}} numberOfLines={1}>
                    {item.syncState
                      ? item.syncState === 'retrying' ? '收藏同步重试中' : '正在同步收藏'
: '▶  '+item.mediaCount+' 个视频 · '+itemKind}</Text>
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
