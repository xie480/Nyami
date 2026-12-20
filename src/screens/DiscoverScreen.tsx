import {PixelPulse} from '../components/PixelStatus';
import {JournalHeading} from '../components/PixelScene';
import React, {useCallback, useState} from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StatusBar,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import FastImage from 'react-native-fast-image';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Masthead} from '../components/Masthead';
import {FavoriteFolderPickerSheet} from '../components/FavoriteFolderPickerSheet';
import {IconButton} from '../components/IconButton';
import {formatDuration} from '../utils/format';
import {SubscribePlaylistButton} from '../components/SubscribePlaylistButton';
import {useHomeRecommendations} from '../hooks/useHomeRecommendations';
import {usePlayerStore} from '../store/playerStore';
import {useProgressStore} from '../store/progressStore';
import {prefetchAudioUrl} from '../services/dataPrefetcher';
import {loadQueue, resolveCurrentTrack} from '../services/trackPlayer';
import {searchVideoToFavoriteVideo} from '../services/transformers';
import {useTheme} from '../theme';
import {config} from '../config';
import type {
  CollectionRecommendation,
  TagRecommendation,
} from '../types/domain';

function updateTimeLabel(timestamp: number | null): string {
  if (!timestamp) {
    return '首页打开时为你生成';
  }
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 登录后的发现首页：以现有 UID 画像、外部播放列表和平台搜索能力组织推荐入口。 */
export const DiscoverScreen = ({navigation}: any) => {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const {width} = useWindowDimensions();
  const {
    uid,
    feed,
    refreshing,
    refresh,
    homeRefreshMode,
    homeRefreshIntervalHours,
  } = useHomeRecommendations();
  const setQueue = usePlayerStore(state => state.setQueue);

  const startPlayback = useCallback(
    (selectedVideo: TagRecommendation) => {
      const videos = feed.songs.map(searchVideoToFavoriteVideo);
      if (videos.length === 0 || !uid) {
        return;
      }
      try {
        usePlayerStore.getState().setPlayMode('sequential');
        setQueue(videos, selectedVideo.bvid, {
          isPersonalized: true,
          recommendationPage: feed.songPage || 1,
          recommendationHasMore: feed.songHasMore,
        });
        usePlayerStore.getState().setResolving(true);
        useProgressStore.getState().resetProgress();
        prefetchAudioUrl(selectedVideo.bvid).catch(() => {});
        const selectedIndex = videos.findIndex(
          video => video.bvid === selectedVideo.bvid,
        );
        const previousVideo =
          selectedIndex > 0 ? videos[selectedIndex - 1] : undefined;
        if (previousVideo) {
          prefetchAudioUrl(
            previousVideo.bvid,
            previousVideo.parts?.[0]?.cid,
          ).catch(() => {});
        }
        navigation.navigate('Player');
        void (async () => {
          try {
            const revision = await loadQueue(videos, selectedVideo.bvid);
            if (!revision) {
              throw new Error(
                usePlayerStore.getState().playbackError ||
                  '推荐歌曲暂时无法播放',
              );
            }
            resolveCurrentTrack(revision).catch(() => {});
          } catch (error) {
            usePlayerStore.getState().setResolving(false);
            Alert.alert(
              '播放失败',
              error instanceof Error ? error.message : '推荐歌曲暂时无法播放',
            );
          }
        })();
      } catch (error) {
        usePlayerStore.getState().setResolving(false);
        Alert.alert(
          '播放失败',
          error instanceof Error ? error.message : '推荐歌曲暂时无法播放',
        );
      }
    },
    [feed.songHasMore, feed.songPage, feed.songs, navigation, setQueue, uid],
  );

  const openCollection = useCallback(
    (source: CollectionRecommendation) => {
      navigation.navigate('Videos', {
        source,
        title: source.title,
        includeVideoParts: true,
      });
    },
    [navigation],
  );

  const [picked,setPicked]=useState<TagRecommendation|null>(null);
  const c=t.colors;
  const row={flexDirection:'row',alignItems:'center'} as const;
  const heading={fontFamily:'serif',fontWeight:'700',fontSize:18,color:c.text} as const;
  const sub={fontSize:11,color:c.textSub};
  const collections=feed.collections.slice(0,config.recommendations.homePlaylistPreviewCount);
  const songs=feed.songs.slice(0,config.recommendations.homeSongPreviewCount);
  const cardWidth=Math.min(260,(width-42)/2);
  const topInset = Math.max(insets.top, StatusBar.currentHeight ?? 0);
  return <View style={{flex:1,backgroundColor:c.background,paddingTop:topInset}}>
    <StatusBar translucent backgroundColor="transparent" barStyle="dark-content"/>
    <ScrollView contentContainerStyle={{width:'100%',maxWidth:760,alignSelf:'center',paddingBottom:16}} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>void refresh('manual')} colors={[c.primary]}/>}>
    <Masthead onProfile={()=>navigation.navigate('TagRecommendations')}/>
    <JournalHeading scene="coast"/>
    <View style={{paddingHorizontal:13}}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="搜索视频或收藏" onPress={()=>navigation.navigate('Search',{initialMode:'bilibili'})} style={[row,{height:32,marginTop:8,borderWidth:.7,borderRadius:5,paddingHorizontal:9,borderColor:c.textSub,gap:8}]}>
    <Icon name="magnify" size={18} color={c.text}/><Text style={{flex:1,fontSize:12,color:c.textSub}}>搜索视频、音乐</Text>
    <View style={{borderLeftWidth:.6,paddingLeft:10,borderColor:c.textSub}}><Icon name="tune-variant" size={17} color={c.text}/></View></TouchableOpacity>
    <View style={[row,{minHeight:34,borderBottomWidth:.6,borderColor:c.divider}]}>
    <Text style={[sub,{flex:1}]}>{refreshing?'正在为你更新推荐…':feed.updatedAt?'推荐已更新 · '+updateTimeLabel(feed.updatedAt):homeRefreshMode==='automatic'?'每 '+homeRefreshIntervalHours+' 小时自动更新':'下拉刷新，获取推荐'}</Text>
    <TouchableOpacity style={[row,{gap:5,minHeight:32}]} accessibilityRole="button" accessibilityLabel="刷新首页推荐" onPress={()=>void refresh('manual')} disabled={!uid||refreshing}>{refreshing?<PixelPulse/>:<Icon name="refresh" size={15} color={c.text}/>}<Text style={sub}>刷新</Text></TouchableOpacity></View>
    {!!feed.error&&<Text accessibilityRole="alert" style={{color:c.error,fontSize:12}} onPress={()=>void refresh('manual')}>{feed.error} · 重新加载推荐</Text>}
    <TouchableOpacity style={[row,{height:46,justifyContent:'space-between'}]} onPress={()=>navigation.navigate('PlaylistRecommendations')}><Text style={heading}><Text style={{color:c.primary,fontSize:20}}>推荐合集</Text>  /  收藏夹</Text><Text style={sub}>查看全部  →</Text></TouchableOpacity>
    {collections.length?<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:16}}>
    {collections.map(item=><View key={item.sourceKey} style={{width:cardWidth}}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={'打开合集 '+item.title} onPress={()=>openCollection(item)}>
    <FastImage style={{width:cardWidth,height:cardWidth*.87,backgroundColor:c.surfaceHigh,borderRadius:t.radius.md,overflow:'hidden'}} source={{uri:item.cover}}/>
    <View style={{paddingRight:54,marginTop:4}}>
    <Text numberOfLines={1} style={[heading,{fontSize:14}]}>{item.title}</Text><Text numberOfLines={1} style={sub}>{item.ownerName} · {item.mediaCount} 首</Text>
    </View></TouchableOpacity>
    <View style={{position:'absolute',right:0,top:cardWidth*.87+6}}><SubscribePlaylistButton compact source={item}/></View></View>)}</ScrollView>:
    <TouchableOpacity style={[row,{minHeight:62,gap:9}]} onPress={()=>navigation.navigate('VisibleFolders')}><Icon name="playlist-music-outline" size={24} color={c.primary}/><Text style={[sub,{flex:1}]}>{refreshing?'正在整理收藏夹与合集…':'收藏他人歌单或订阅合集后，这里会显示推荐。'}</Text><Text style={[sub,{color:c.primary}]}>管理偏好 →</Text></TouchableOpacity>}
    <TouchableOpacity onPress={()=>navigation.navigate('SongRecommendations')} style={[row,{height:42,marginTop:4,borderTopWidth:.6,borderColor:c.divider,justifyContent:'space-between'}]}>
    <Text style={heading}>歌曲推荐</Text><Text style={sub}>查看全部  →</Text></TouchableOpacity>
    {songs.map(item=><View key={item.bvid} style={[row,{minHeight:53}]}>
    <TouchableOpacity style={[row,{flex:1,gap:10}]} onPress={()=>startPlayback(item)}>
    <FastImage source={{uri:item.cover}} style={{width:44,height:44,borderRadius:t.radius.sm,overflow:'hidden'}}/><View style={{flex:1}}><Text numberOfLines={1} style={[heading,{fontSize:14}]}>{item.title}</Text><Text numberOfLines={1} style={sub}>{item.author} · {formatDuration(item.duration)}</Text></View></TouchableOpacity>
    <IconButton name="heart-outline" size={18} onPress={()=>setPicked(item)}/>
    <IconButton name="dots-vertical" size={18} accessibilityLabel="歌曲操作" onPress={()=>Alert.alert(item.title,item.author,[{text:'播放',onPress:()=>startPlayback(item)},{text:'收藏',onPress:()=>setPicked(item)},{text:'取消'}])}/>
    </View>)}
    {!songs.length&&<TouchableOpacity style={[row,{minHeight:58,gap:10}]} onPress={()=>navigation.navigate('TagRecommendations')}><Icon name="music-note" size={23} color={c.primary}/><Text style={[sub,{flex:1}]}>{refreshing?'正在查找歌曲…':'同步收藏并读取兴趣标签，即可生成歌曲推荐。'}</Text><Text style={[sub,{color:c.primary}]}>用户画像 →</Text></TouchableOpacity>}
    {feed.failedSearchCount>0&&<Text style={sub}>部分兴趣标签搜索失败，稍后刷新可重试。</Text>}
    </View></ScrollView>
    <FavoriteFolderPickerSheet visible={!!picked} video={picked} onClose={()=>setPicked(null)}/>
  </View>
};
