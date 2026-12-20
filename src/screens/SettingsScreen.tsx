import {SectionCover} from '../components/PixelScene';
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { View, StatusBar, Image, Linking, Alert, Platform, ToastAndroid, TextInput, TouchableOpacity, InteractionManager } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  Text, ScrollView, StyleSheet,
} from 'react-native';
import { Masthead } from '../components/Masthead';
import { Dialog } from '../components/Dialog';
import { ListItem } from '../components/ListItem';
import { Switch } from '../components/Switch';
import { Button } from '../components/Button';
import LoggerService from '../services/LoggerService';
import { useSettingsStore } from '../store/settingsStore';
// Removed useUserStore - authentication now handled by authStore
import { useSyncStore } from '../store/syncStore';
import { audioCache } from '../services/audioCache';
import { favoriteService } from '../services';
import { useAuthStore } from '../store/authStore';
import { useUIStore } from '../store/uiStore';
import { formatBytes } from '../utils/format';
import { useTheme } from '../theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useImportedPlaylistStore } from '../store/importedPlaylistStore';
import type { Quality } from '../types/domain';
import { config } from '../config';
import LinearGradient from 'react-native-linear-gradient';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useShallow } from 'zustand/react/shallow';

const QUALITY_OPTIONS: Array<{
  key: Quality;
  title: string;
  subtitle: string;
  /** 是否需要大会员 */
  requiresVip?: boolean;
}> = [
  { key: 'hires', title: 'Hi-Res 无损', subtitle: '无损音频 · 需要 B 站大会员', requiresVip: true },
  { key: 'dolby', title: '杜比全景声', subtitle: '沉浸式环绕声体验', requiresVip: true },
  { key: 'high', title: '高音质', subtitle: '192 kbps' },
  { key: 'medium', title: '标准', subtitle: '132 kbps' },
  { key: 'low', title: '省流', subtitle: '64 kbps' },
];

const EMPTY_VISIBLE_SOURCE_KEYS: string[] = [];

interface GlobalIndexSettingsSectionProps {
  userId: string | null;
  hiddenFolderIds: number[];
  visibleSourceKeys: string[];
  autoRefreshFavoritesOnLaunch: boolean;
  setAutoRefreshFavoritesOnLaunch: (enabled: boolean) => void;
  navigation: any;
  showDialog: (title: string, message: string, actions?: any[]) => void;
}

const GlobalIndexSettingsSection = React.memo(({
  userId,
  hiddenFolderIds,
  visibleSourceKeys,
  autoRefreshFavoritesOnLaunch,
  setAutoRefreshFavoritesOnLaunch,
  navigation,
  showDialog,
}: GlobalIndexSettingsSectionProps) => {
  const t = useTheme();
  const {
    syncStatus,
    progressData,
    syncError,
    startSync,
    abortSync,
    resetSyncState,
  } = useSyncStore(useShallow(state => ({
    syncStatus: state.syncStatus,
    progressData: state.progressData,
    syncError: state.syncError,
    startSync: state.startSync,
    abortSync: state.abortSync,
    resetSyncState: state.resetSyncState,
  })));
  const [globalIndexCount, setGlobalIndexCount] = useState<number | null>(null);
  const syncProgressPercent = progressData && progressData.totalVideos > 0
    ? Math.min(100, Math.round((progressData.processedVideos / progressData.totalVideos) * 100))
    : 0;
  const s = useMemo(() => StyleSheet.create({
    section: {
      fontFamily: 'serif', fontSize: t.fontSize.lg, fontWeight: '700', color: t.colors.primary,
      paddingLeft: 10, borderLeftWidth: 3, borderLeftColor: t.colors.primary,
      marginTop: t.spacing.sm,
      marginBottom: 0,
      marginHorizontal: t.spacing.lg,
    },
    group: {
      backgroundColor: 'transparent',
    },
    separator: {
      height: 0.5,
      backgroundColor: t.colors.divider,
      marginLeft: 52,
    },
  }), [t]);

  useFocusEffect(
    useCallback(() => {
      const currentStatus = useSyncStore.getState().syncStatus;
      if (currentStatus === 'done' || currentStatus === 'error') {
        resetSyncState();
      }
    }, [resetSyncState]),
  );

  useEffect(() => {
    const controller = new AbortController();
    setGlobalIndexCount(null);
    const task = InteractionManager.runAfterInteractions(() => {
      favoriteService.getGlobalIndexYielding(
        hiddenFolderIds,
        visibleSourceKeys,
        controller.signal,
      ).then(videos => {
        if (!controller.signal.aborted) {
          setGlobalIndexCount(videos.length);
        }
      }).catch(() => {
        // 页面离开或索引筛选被新参数取代时，旧请求会被取消。
      });
    });

    return () => {
      controller.abort();
      task.cancel();
    };
  }, [hiddenFolderIds, visibleSourceKeys, syncStatus]);

  const onSyncGlobalIndex = useCallback(() => {
    if (!userId) {
      showDialog('提示', '请先登录');
      return;
    }
    void startSync(userId, hiddenFolderIds);
  }, [hiddenFolderIds, showDialog, startSync, userId]);

  return (
    <>
      <Text style={s.section}>收藏同步</Text>
      <View style={s.group}>
        <ListItem
          title="收藏同步"
          subtitle={
            syncStatus === 'syncing'
              ? progressData
                ? `${progressData.completedTasks}/${progressData.totalTasks} 任务, ${progressData.processedVideos}/${progressData.totalVideos} 视频`
                : '正在获取收藏夹列表...'
              : syncStatus === 'error'
              ? '同步失败，点击重试'
              : syncStatus === 'done'
              ? !!progressData && progressData.totalTasks > 0 && progressData.skippedTasks === progressData.totalTasks
                ? `索引已是最新 (${globalIndexCount ?? '…'} 个视频)`
                : `同步完成 (${globalIndexCount ?? '…'}/${progressData?.totalVideos ?? globalIndexCount ?? '…'} 个视频)`
              : '将收藏夹同步至云端，跨设备共享'
          }
          icon="cloud-sync-outline"
          right={
            <View style={{flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm}}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="开始同步收藏夹索引"
                disabled={syncStatus === 'syncing'}
                onPress={onSyncGlobalIndex}
                hitSlop={8}>
                <Text style={{fontSize: t.fontSize.sm, color: t.colors.primary}}>同步</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="查看同步详情"
                onPress={() => navigation.navigate('SyncDetails')}
                hitSlop={8}>
                <Text style={{fontSize: t.fontSize.sm, color: t.colors.text}}>详情  →</Text>
              </TouchableOpacity>
            </View>
          }
        />
        {syncStatus === 'syncing' && (
          <View style={{alignItems: 'flex-end', paddingHorizontal: t.spacing.lg, paddingBottom: t.spacing.xs}}>
            <Button title="取消同步" variant="text" onPress={abortSync} />
          </View>
        )}
        {syncStatus === 'error' && (
          <View style={{alignItems: 'flex-end', paddingHorizontal: t.spacing.lg, paddingBottom: t.spacing.xs}}>
            <Button title="重试" variant="text" onPress={onSyncGlobalIndex} />
          </View>
        )}
        <View style={s.separator} />
        <ListItem
          title="启动时拉取收藏夹最新视频"
          subtitle="应用启动时自动检查并同步更新"
          icon="download-outline"
          right={
            <Switch
              accessibilityLabel="启动时拉取收藏夹最新视频"
              value={autoRefreshFavoritesOnLaunch}
              onValueChange={setAutoRefreshFavoritesOnLaunch}
            />
          }
        />
        {syncStatus === 'error' && syncError && (
          <View style={{paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.md}}>
            <Text style={{color: t.colors.error, fontSize: t.fontSize.sm}} numberOfLines={3}>
              {syncError}
            </Text>
          </View>
        )}
        {syncStatus === 'syncing' && (
            <View
              style={{
                marginHorizontal: t.spacing.lg,
                marginBottom: t.spacing.md,
                padding: t.spacing.md,
      borderRadius: 4,
                backgroundColor: t.colors.surfaceHigh,
              }}>
            <View style={{flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}}>
              <View style={{flexDirection: 'row', alignItems: 'center'}}>
                <Icon name="database-sync-outline" size={18} color={t.colors.primary} />
                <Text style={{color: t.colors.text, fontSize: t.fontSize.sm, fontWeight: '600', marginLeft: t.spacing.xs}}>索引同步进度</Text>
              </View>
              <Text style={{color: t.colors.primary, fontSize: t.fontSize.sm, fontWeight: '700'}}>{syncProgressPercent}%</Text>
            </View>
            <View style={{height: 8, marginTop: t.spacing.sm, borderRadius: 4, overflow: 'hidden', backgroundColor: t.colors.divider}}>
              <LinearGradient
                colors={[t.colors.primary, t.glass?.colors.accent.secondary ?? t.colors.primary]}
                style={{height: '100%', width: `${syncProgressPercent}%`, borderRadius: 4}}
              />
            </View>
            <View style={{flexDirection: 'row', marginTop: t.spacing.sm}}>
              <View style={{flex: 1}}>
                <Text style={{color: t.colors.textHint, fontSize: t.fontSize.xs}}>已处理视频</Text>
                <Text style={{color: t.colors.text, fontSize: t.fontSize.sm, fontWeight: '600', marginTop: 2}}>
                  {progressData?.processedVideos ?? 0} / {progressData?.totalVideos ?? 0}
                </Text>
              </View>
              <View style={{flex: 1}}>
                <Text style={{color: t.colors.textHint, fontSize: t.fontSize.xs}}>完成任务</Text>
                <Text style={{color: t.colors.text, fontSize: t.fontSize.sm, fontWeight: '600', marginTop: 2}}>
                  {progressData?.completedTasks ?? 0} / {progressData?.totalTasks ?? 0}
                </Text>
              </View>
            </View>
            <Text style={{color: t.colors.textHint, fontSize: 12, lineHeight: 18, marginTop: t.spacing.sm}}>
              B 站限流可能延长同步时间；建议在 Wi-Fi 环境完成。
            </Text>
          </View>
        )}
      </View>
    </>
  );
});

export const SettingsScreen = ({ navigation }: any) => {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const {
    quality, autoCacheOnWifi, wifiOnly, hiddenFolderIds,
    expandMultiPart,
    mixWithOthers,
    recommendationDurationFilterEnabled, recommendationDurationLimitMinutes,
    recommendationTagBlacklist, cachePersonalizedRecommendations,
    homeRefreshMode, homeRefreshIntervalHours,
    autoRefreshFavoritesOnLaunch,
    setQuality, setAutoCacheOnWifi,
    setWifiOnly, setExpandMultiPart,
    setMixWithOthers,
    setRecommendationDurationFilterEnabled, setRecommendationDurationLimitMinutes,
    setRecommendationTagBlacklist, setCachePersonalizedRecommendations,
    setHomeRefreshMode, setHomeRefreshIntervalHours,
    setAutoRefreshFavoritesOnLaunch,
  } = useSettingsStore(useShallow(state => ({
    quality: state.quality,
    autoCacheOnWifi: state.autoCacheOnWifi,
    wifiOnly: state.wifiOnly,
    hiddenFolderIds: state.hiddenFolderIds,
    expandMultiPart: state.expandMultiPart,
    mixWithOthers: state.mixWithOthers,
    recommendationDurationFilterEnabled: state.recommendationDurationFilterEnabled,
    recommendationDurationLimitMinutes: state.recommendationDurationLimitMinutes,
    recommendationTagBlacklist: state.recommendationTagBlacklist,
    cachePersonalizedRecommendations: state.cachePersonalizedRecommendations,
    homeRefreshMode: state.homeRefreshMode,
    homeRefreshIntervalHours: state.homeRefreshIntervalHours,
    autoRefreshFavoritesOnLaunch: state.autoRefreshFavoritesOnLaunch,
    setQuality: state.setQuality,
    setAutoCacheOnWifi: state.setAutoCacheOnWifi,
    setWifiOnly: state.setWifiOnly,
    setExpandMultiPart: state.setExpandMultiPart,
    setMixWithOthers: state.setMixWithOthers,
    setRecommendationDurationFilterEnabled: state.setRecommendationDurationFilterEnabled,
    setRecommendationDurationLimitMinutes: state.setRecommendationDurationLimitMinutes,
    setRecommendationTagBlacklist: state.setRecommendationTagBlacklist,
    setCachePersonalizedRecommendations: state.setCachePersonalizedRecommendations,
    setHomeRefreshMode: state.setHomeRefreshMode,
    setHomeRefreshIntervalHours: state.setHomeRefreshIntervalHours,
    setAutoRefreshFavoritesOnLaunch: state.setAutoRefreshFavoritesOnLaunch,
  })));
  // UID management moved to authStore (userId, userInfo)


  const [cacheSize, setCacheSize] = useState(0);
  const [cacheCount, setCacheCount] = useState(0);
  const [durationLimitInput, setDurationLimitInput] = useState(String(recommendationDurationLimitMinutes));
  const [durationEditorOpen, setDurationEditorOpen] = useState(false);
  const [blacklistImportInput, setBlacklistImportInput] = useState('');

  const [dialogConfig, setDialogConfig] = useState<{
    visible: boolean;
    title?: string;
    message?: string;
    actions?: Array<{ text: string; onPress?: () => void; style?: 'default' | 'cancel' | 'destructive' }>;
  }>({ visible: false });

  const showDialog = useCallback((title: string, message: string, actions?: any[]) => {
    setDialogConfig({ visible: true, title, message, actions });
  }, []);

  const hideDialog = useCallback(() => {
    setDialogConfig(prev => ({ ...prev, visible: false }));
  }, []);

  // Auth state
  const loggedIn = useAuthStore((s) => s.loggedIn);
  const userId = useAuthStore((s) => s.userId);
  const userInfo = useAuthStore((s) => s.userInfo);
  const visibleSourceKeys = useImportedPlaylistStore(s =>
    userId ? s.visibleSourceKeysByUid[userId] ?? EMPTY_VISIBLE_SOURCE_KEYS : EMPTY_VISIBLE_SOURCE_KEYS,
  );
  const isVip = useAuthStore((s) => s.isVip);
  const logout = useAuthStore((s) => s.logout);
  const setLoginModalVisible = useUIStore((s) => s.setLoginModalVisible);

  useEffect(() => {
    setDurationLimitInput(String(recommendationDurationLimitMinutes));
  }, [recommendationDurationLimitMinutes]);

  const importRecommendationTagBlacklist = useCallback(() => {
    const importedKeywords = blacklistImportInput
      .split(/[\n,，、;；\t]+/)
      .map(keyword => keyword.trim())
      .filter(Boolean);
    if (importedKeywords.length === 0) {
      showDialog('提示', '请先粘贴要屏蔽的 tag 关键词，支持换行或逗号分隔');
      return;
    }
    setRecommendationTagBlacklist([...recommendationTagBlacklist, ...importedKeywords]);
    setBlacklistImportInput('');
  }, [blacklistImportInput, recommendationTagBlacklist, setRecommendationTagBlacklist, showDialog]);

  const commitDurationLimit = useCallback(() => {
    const parsedMinutes = Number(durationLimitInput.trim());
    if (!Number.isFinite(parsedMinutes) || parsedMinutes < 1) {
      setDurationLimitInput(String(recommendationDurationLimitMinutes));
      showDialog('时长设置无效', '请输入大于 0 的分钟数');
      return;
    }
    const normalizedMinutes = Math.min(
      config.recommendations.maxDurationLimitMinutes,
      Math.floor(parsedMinutes),
    );
    setRecommendationDurationLimitMinutes(normalizedMinutes);
    setDurationLimitInput(String(normalizedMinutes));
  }, [durationLimitInput, recommendationDurationLimitMinutes, setRecommendationDurationLimitMinutes, showDialog]);

  // 音质选择逻辑（VIP 验证）
  const handleQualitySelect = useCallback((opt: typeof QUALITY_OPTIONS[number]) => {
    if (opt.requiresVip && !loggedIn) {
      showDialog('提示', '请先登录后再选择该音质');
      return;
    }
    if (opt.requiresVip && !isVip) {
      showDialog('大会员专享', `「${opt.title}」需要开通 B 站大会员后方可使用`);
      return;
    }
    setQuality(opt.key);
  }, [loggedIn, isVip, setQuality, showDialog]);
  const triggerLogin = () => setLoginModalVisible(true);
  const handleLogout = async () => {
    await logout();
    setLoginModalVisible(false);
    navigation.replace('Home');
  };

  const refresh = useCallback(() => {
    setCacheSize(audioCache.getTotalSize());
    setCacheCount(audioCache.getCount());
  }, []);

  useEffect(() => {
    const task = InteractionManager.runAfterInteractions(refresh);
    return () => task.cancel();
  }, [refresh]);

  const onClear = () => {
    showDialog('确认清空', '将删除所有已缓存的音频文件', [
      { text: '取消', style: 'cancel' },
      {
        text: '清空', style: 'destructive',
        onPress: async () => { await audioCache.clearAll(); refresh(); },
      },
    ]);
  };

  const s = useMemo(() => StyleSheet.create({
    container: { flex: 1, backgroundColor: t.colors.background },
    section: {
      fontFamily: 'serif', fontSize: t.fontSize.lg, fontWeight: '700', color: t.colors.primary,
      paddingLeft: 10, borderLeftWidth: 3, borderLeftColor: t.colors.primary,
      marginTop: t.spacing.sm, marginBottom: 0,
      marginHorizontal: t.spacing.lg,
    },
    group: {
      backgroundColor: 'transparent',
    },
    sep: { height: 0.5, backgroundColor: t.colors.divider, marginLeft: 52 },
    input: {
      borderWidth: 1, borderColor: t.colors.divider, borderRadius: t.radius.md,
      paddingHorizontal: t.spacing.md, paddingVertical: t.spacing.sm,
      fontSize: t.fontSize.base, color: t.colors.text, minHeight: 48,
    },
    cookieHint: { fontSize: t.fontSize.xs, color: t.colors.textHint, marginTop: t.spacing.sm },
    saveText: {
      color: t.colors.primary,
      fontSize: t.fontSize.base, textAlign: 'right',
    },
    danger: { color: t.colors.error, fontSize: t.fontSize.base },
    accountRow: {flexDirection: 'row', alignItems: 'center', gap: 8},
    accountCopy: {flex: 1, minWidth: 0},
    accountTitle: {fontSize: 16, color: t.colors.text, fontWeight: '700'},
    accountHint: {fontSize: 12, lineHeight: 16, color: t.colors.textSub, marginTop: 2},
        accountAction: {
      minHeight: 34,
      justifyContent: 'center',
      paddingHorizontal: 8,
      borderWidth: 1,
      borderColor: t.colors.primary,
      borderRadius: 3,
    },
    sectionHint: {marginHorizontal: t.spacing.lg, color: t.colors.textSub, fontSize: 13, lineHeight: 20, marginTop: 8},
  }), [t]);

  return (
    <View style={s.container}>
      <StatusBar barStyle={t.isDark ? 'light-content' : 'dark-content'} translucent backgroundColor="transparent" />
      <View style={{paddingTop: Math.max(0, Math.max(insets.top, StatusBar.currentHeight ?? 0) - t.spacing.lg)}}>
        <Masthead onProfile={() => navigation.navigate('TagRecommendations')} />
      </View>
      <ScrollView style={{flex: 1}} contentContainerStyle={{paddingBottom: 28}} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={{marginHorizontal:t.spacing.lg}}><SectionCover page="Settings" /></View>
      <View style={{marginHorizontal: t.spacing.lg, paddingVertical: t.spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.colors.divider}}>
        {loggedIn && userInfo ? (
          <View style={s.accountRow}>
              <Image accessible={false} source={{ uri: userInfo.avatar }} style={{ width: 52, height: 52, borderRadius: 26 }} />
              <View style={s.accountCopy}>
                <Text style={s.accountTitle} numberOfLines={2}>{userInfo.name}</Text>
                <Text style={s.accountHint}>NYAMI 账号</Text>
              </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="退出当前 B 站账号" onPress={handleLogout} style={s.accountAction}>
              <Text style={{color: t.colors.primary, fontSize: 13, fontWeight: '600'}}>退出登录</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="登录 B 站账号" onPress={triggerLogin} style={s.accountRow}>
            <Icon name="account-circle-outline" size={42} color={t.colors.primary} />
            <View style={s.accountCopy}>
              <Text style={s.accountTitle}>连接你的音乐收藏</Text>
              <Text style={s.accountHint}>登录 B 站账号，管理收藏与同步</Text>
            </View>
            <Icon name="chevron-right" size={24} color={t.colors.primary} />
          </TouchableOpacity>
        )}

        
      </View>
        <GlobalIndexSettingsSection
          userId={userId}
          hiddenFolderIds={hiddenFolderIds}
          visibleSourceKeys={visibleSourceKeys}
          autoRefreshFavoritesOnLaunch={autoRefreshFavoritesOnLaunch}
          setAutoRefreshFavoritesOnLaunch={setAutoRefreshFavoritesOnLaunch}
          navigation={navigation}
          showDialog={showDialog}
        />

        <Text style={s.section}>推荐偏好</Text>
        <View style={s.group}>
          <ListItem
            title="自动刷新首页推荐"
            subtitle={
              homeRefreshMode === 'automatic'
                ? '首页打开时按设定间隔检查'
                : '手动模式 · 下拉或点击刷新'
            }
            icon="refresh"
            right={
              <Switch
                accessibilityLabel="自动刷新首页推荐"
                value={homeRefreshMode === 'automatic'}
                onValueChange={enabled =>
                  setHomeRefreshMode(enabled ? 'automatic' : 'manual')
                }
              />
            }
          />
          {homeRefreshMode === 'automatic' && (
            <>
              <View style={s.sep} />
              <View style={{paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.md}}>
                <Text style={{fontSize: t.fontSize.sm, color: t.colors.textSub, marginBottom: t.spacing.sm}}>
                  自动刷新间隔
                </Text>
                <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm}}>
                  {config.recommendations.homeRefreshIntervalOptionsHours.map(hours => {
                    const selected = homeRefreshIntervalHours === hours;
                    return (
                      <TouchableOpacity
                        key={hours}
                        accessibilityRole="button"
                        accessibilityLabel={'首页自动刷新间隔 ' + hours + ' 小时'}
                        accessibilityState={{selected}}
                        onPress={() => setHomeRefreshIntervalHours(hours)}
                        style={{
                          borderWidth: 1,
                          borderColor: selected ? t.colors.primary : t.colors.divider,
                          backgroundColor: selected ? t.colors.primary : t.colors.surfaceHigh,
                          borderRadius: t.radius.full,
                          minHeight: 44,
                          justifyContent: 'center',
                          paddingHorizontal: t.spacing.md,
                          paddingVertical: t.spacing.sm,
                        }}>
                        <Text style={{
                          fontSize: t.fontSize.sm,
                          fontWeight: selected ? '700' : '500',
                          color: selected ? t.colors.onPrimary : t.colors.textSub,
                        }}>
                          {hours} 小时
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </>
          )}
        </View>

        <View style={s.group}>
          <ListItem
            title="推荐视频时长筛选"
            subtitle={recommendationDurationFilterEnabled ? `仅推荐 ${recommendationDurationLimitMinutes} 分钟以内的视频` : '不限时长'}
            icon="clock-outline"
            right={
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="设置推荐视频时长筛选"
                accessibilityState={{expanded: durationEditorOpen}}
                onPress={() => {
                  if (!recommendationDurationFilterEnabled) {
                    setRecommendationDurationFilterEnabled(true);
                  }
                  setDurationEditorOpen(open => !open);
                }}
                hitSlop={8}>
                <Text style={{fontSize: t.fontSize.sm, color: t.colors.text}}>
                  {recommendationDurationFilterEnabled ? `${recommendationDurationLimitMinutes} 分钟` : '不限时长'}  ⌄
                </Text>
              </TouchableOpacity>
            }
          />
          {recommendationDurationFilterEnabled && durationEditorOpen && (
            <>
              <View style={s.sep} />
              <View style={{flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: t.spacing.sm, paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.xs}}>
                <View style={{flexDirection: 'row', alignItems: 'center'}}>
                  <Text style={{fontSize: t.fontSize.sm, color: t.colors.textSub}}>最长时长</Text>
                  <TextInput
                    accessibilityLabel="推荐视频最长时长，分钟"
                    value={durationLimitInput}
                    onChangeText={setDurationLimitInput}
                    onEndEditing={commitDurationLimit}
                    keyboardType="number-pad"
                    maxLength={4}
                    style={{
                      width: 72,
                      minHeight: 44,
                      textAlign: 'center',
                      marginHorizontal: t.spacing.sm,
                      paddingHorizontal: t.spacing.sm,
                      color: t.colors.text,
                      backgroundColor: t.colors.surfaceHigh,
                      borderRadius: t.radius.full,
                    }}
                  />
                  <Text style={{fontSize: t.fontSize.sm, color: t.colors.textSub}}>分钟</Text>
                </View>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => {
                    setRecommendationDurationFilterEnabled(false);
                    setDurationEditorOpen(false);
                  }}
                  hitSlop={8}>
                  <Text style={{fontSize: t.fontSize.sm, color: t.colors.primary}}>不限</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>

        <Text style={s.section}>播放与缓存</Text>
        <View style={s.group}>
          <ListItem
            title="主页显示内容"
            subtitle="设置首页的内容范围与展示方式"
            icon="home-outline"
            onPress={() => navigation.navigate('VisibleFolders')}
            showArrow
          />
          <View style={s.sep} />
          <ListItem
            title="无缓存收藏夹"
            subtitle="不在本地缓存收藏夹中的视频内容，节省存储空间"
            icon="database-outline"
            onPress={() => navigation.navigate('NoCacheFolders')}
            showArrow
          />
        </View>

        <Text style={s.section}>更多推荐设置</Text>
        <View style={s.group}>
          <ListItem
            title="推荐关键词屏蔽"
            subtitle="屏蔽视频标签中包含这些关键词的推荐"
            icon="tag-outline"
            right={<Text style={{fontSize: t.fontSize.sm, color: t.colors.primary}}>{recommendationTagBlacklist.length} 个关键词</Text>}
          />
          <View style={{paddingHorizontal: t.spacing.lg, paddingBottom: t.spacing.md}}>
            <TextInput
              accessibilityLabel="要屏蔽的推荐标签关键词"
              accessibilityHint="支持换行、逗号、顿号或分号分隔，输入后点击导入关键词"
              value={blacklistImportInput}
              onChangeText={setBlacklistImportInput}
              placeholder="支持换行、逗号、顿号或分号分隔"
              placeholderTextColor={t.colors.textHint}
              multiline
              textAlignVertical="top"
              style={[
                s.input,
                {
                  minHeight: 72,
                  marginTop: t.spacing.xs,
                  backgroundColor: t.colors.surfaceHigh,
                  borderColor: 'transparent',
                  borderRadius: 4,
                },
              ]}
            />
            <Button
              title="导入关键词"
              variant="text"
              onPress={importRecommendationTagBlacklist}
              style={{alignSelf: 'flex-end', marginTop: t.spacing.xs, paddingHorizontal: t.spacing.md}}
            />
            {recommendationTagBlacklist.length > 0 ? (
              <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.xs, marginTop: t.spacing.xs}}>
                {recommendationTagBlacklist.map(keyword => (
                  <TouchableOpacity
                    key={keyword.toLocaleLowerCase()}
                    accessibilityRole="button"
                    accessibilityLabel={`移除黑名单关键词 ${keyword}`}
                    onPress={() => setRecommendationTagBlacklist(recommendationTagBlacklist.filter(item => item !== keyword))}
                    style={{flexDirection: 'row', alignItems: 'center', minHeight: 48, maxWidth: '100%', paddingHorizontal: t.spacing.md, paddingVertical: t.spacing.sm, borderRadius: t.radius.full, backgroundColor: t.colors.primaryLight}}>
                    <Text style={{fontSize: t.fontSize.sm, flexShrink: 1, color: t.colors.primary}}>{keyword}</Text>
                    <Icon name="close" size={16} color={t.colors.primary} style={{marginLeft: 8}} />
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <Text style={{fontSize: t.fontSize.xs, color: t.colors.textHint, marginTop: t.spacing.xs}}>
                当前没有屏蔽关键词
              </Text>
            )}
          </View>
          <View style={s.sep} />
          <ListItem
            title="个性化播放缓存"
            subtitle="默认关闭；开启后按现有规则缓存推荐视频"
            icon="play-circle-outline"
            right={<Switch accessibilityLabel="个性化播放缓存" value={cachePersonalizedRecommendations} onValueChange={setCachePersonalizedRecommendations} />}
          />
        </View>

        <Text style={s.section}>音效</Text>
        <View style={s.group}>
          <ListItem
            title="声音实验室"
            subtitle="一键声音预设、图形与参数均衡器"
            icon="tune-vertical"
            onPress={() => navigation.navigate('SoundLab')}
            showArrow
          />
        </View>

        <Text style={s.section}>音质</Text>
        <View style={s.group}>
          {QUALITY_OPTIONS.map((opt, i) => {
            const isVipLocked = opt.requiresVip && !isVip;
            const isSelected = quality === opt.key;
            return (
              <React.Fragment key={opt.key}>
                {i > 0 && <View style={s.sep} />}
                <View>
                  <ListItem
                    title={opt.title}
                    subtitle={opt.subtitle}
                    onPress={() => handleQualitySelect(opt)}
                    right={
                      isVipLocked ? (
                        <Icon name="lock-outline" size={22} color={t.colors.textSub} />
                      ) : isSelected ? (
                        <Icon name="check-circle" size={22} color={t.colors.primary} />
                      ) : null
                    }
                  />
                </View>
              </React.Fragment>
            );
          })}
        </View>
        <Text style={s.sectionHint}>实际播放音质取决于视频音源和 B 站账号权限。</Text>

        <Text style={s.section}>流量</Text>
        <View style={s.group}>
          <ListItem
            title="仅 WiFi 下加载"
            subtitle="使用移动网络时不加载新的在线音频"
            icon="wifi"
            right={<Switch accessibilityLabel="仅 WiFi 下加载音频" value={wifiOnly} onValueChange={setWifiOnly} />}
          />
          <View style={s.sep} />
          <ListItem
            title="WiFi 下自动缓存已播放音频"
            subtitle="再次播放时优先使用本机缓存"
            icon="download-outline"
            right={<Switch accessibilityLabel="WiFi 下自动缓存已播放音频" value={autoCacheOnWifi} onValueChange={setAutoCacheOnWifi} />}
          />
        </View>

        <Text style={s.section}>播放</Text>
        <View style={s.group}>
          <ListItem
            title="自动展开视频分集"
            subtitle="将多分集视频的各集加入播放列表"
            icon="playlist-plus"
            right={<Switch accessibilityLabel="将视频分集加入播放列表" value={expandMultiPart} onValueChange={setExpandMultiPart} />}
          />
          <View style={s.sep} />
          <ListItem
            title="与其他应用同时播放"
            subtitle="允许与其他应用的音频混合播放"
            icon="volume-high"
            right={<Switch accessibilityLabel="与其他应用同时播放" value={mixWithOthers} onValueChange={(v) => { setMixWithOthers(v); ToastAndroid.show('设置已保存，重启应用后生效', ToastAndroid.SHORT); }} />}
          />
        </View>

        <Text style={s.section}>缓存</Text>
        <View style={s.group}>
          <ListItem
            title="已缓存音频"
            icon="download-outline"
            right={
              <Text style={{ color: t.colors.textSub, fontSize: t.fontSize.sm }}>
                {cacheCount}首 / {formatBytes(cacheSize)}
              </Text>
            }
          />
          <View style={s.sep} />
          <ListItem
            title="清空全部缓存"
            onPress={onClear}
            right={<Text style={s.danger}>清空</Text>}
          />
        </View>


        <Text style={s.section}>日志</Text>
        <View style={s.group}>
          <ListItem
            title="导出运行日志"
            subtitle="将应用运行期间的日志导出为文件进行查看"
            onPress={async () => {
              if (Platform.OS === 'android') {
                ToastAndroid.show('日志导出中...', ToastAndroid.SHORT);
              }
              // 稍微延迟一下让 Toast 有机会显示出来
              setTimeout(async () => {
                const success = await LoggerService.exportLogs();
                if (!success) {
                  const msg = '暂无日志数据可导出';
                  if (Platform.OS === 'android') {
                    ToastAndroid.show(msg, ToastAndroid.SHORT);
                  } else {
                    Alert.alert('提示', msg);
                  }
                }
              }, 100);
            }}
            showArrow
          />
          <View style={s.sep} />
          <ListItem
            title="删除日志文件"
            subtitle="清除本地存储的所有历史日志记录"
            onPress={() => {
              showDialog('确认删除', '确定要删除所有本地日志文件吗？\n此操作不可恢复。', [
                { text: '取消', style: 'cancel' },
                {
                  text: '删除', style: 'destructive',
                  onPress: async () => {
                    await LoggerService.clearLogs();
                    const msg = '日志文件已删除';
                    if (Platform.OS === 'android') {
                      ToastAndroid.show(msg, ToastAndroid.SHORT);
                    } else {
                      Alert.alert('提示', msg);
                    }
                  },
                },
              ]);
            }}
            right={<Text style={s.danger}>删除</Text>}
          />
        </View>

        <Text style={s.section}>关于</Text>
        <View style={s.group}>
          <ListItem title="版本号" right={<Text style={{ color: t.colors.textSub }}>v2.0.3</Text>} />
          <View style={s.sep} />
          <ListItem title="开源协议" subtitle="本应用仅供个人学习使用" />
          <View style={s.sep} />
          <ListItem
            title="项目 Github 地址"
            subtitle="如果觉得好用的话，求求给个Star~"
            icon="github"
            onPress={() => Linking.openURL('https://github.com/xie480/Nyami.git')}
            showArrow
          />
        </View>
      </ScrollView>

      <Dialog
        visible={dialogConfig.visible}
        title={dialogConfig.title}
        message={dialogConfig.message}
        actions={dialogConfig.actions}
        onClose={hideDialog}
      />
    </View>
  );
};
