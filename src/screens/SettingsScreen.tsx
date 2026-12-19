import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { View, StatusBar, Image, Dimensions, Linking, Alert, Platform, ToastAndroid, TextInput, TouchableOpacity, InteractionManager } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  Text, ScrollView, StyleSheet,
} from 'react-native';
import { Header } from '../components/Header';
import { Dialog } from '../components/Dialog';
import { ListItem } from '../components/ListItem';
import { Switch } from '../components/Switch';
import { Button } from '../components/Button';
import LoggerService from '../services/LoggerService';
import { useSettingsStore } from '../store/settingsStore';
import type { ThemeMode } from '../store/settingsStore';
// Removed useUserStore - authentication now handled by authStore
import { useSyncStore } from '../store/syncStore';
import { Slider } from '../components/Slider';
import { audioCache } from '../services/audioCache';
import { favoriteService } from '../services';
import { useAuthStore } from '../store/authStore';
import { useUIStore } from '../store/uiStore';
import { formatBytes } from '../utils/format';
import { useTheme } from '../theme';
import { useImportedPlaylistStore } from '../store/importedPlaylistStore';
import type { Quality } from '../types/domain';
import ImageCropPicker from 'react-native-image-crop-picker';
import RNFS from 'react-native-fs';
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

const THEME_OPTIONS: Array<{ key: ThemeMode; title: string }> = [
  { key: 'system', title: '跟随系统' },
  {key: 'light', title: '像素唱片馆 · 暖纸白'},
  {key: 'dark', title: '像素唱片馆 · 夜色'},
  { key: 'glass-light', title: '磨砂玻璃（明亮）' },
  { key: 'glass-dark', title: '磨砂玻璃（暗黑）' },
];

const EMPTY_VISIBLE_SOURCE_KEYS: string[] = [];

interface GlobalIndexSettingsSectionProps {
  userId: string | null;
  hiddenFolderIds: number[];
  visibleSourceKeys: string[];
  navigation: any;
  showDialog: (title: string, message: string, actions?: any[]) => void;
}

const GlobalIndexSettingsSection = React.memo(({
  userId,
  hiddenFolderIds,
  visibleSourceKeys,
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
      fontSize: t.fontSize.base,
      fontWeight: '700',
      color: t.colors.textSub,
      marginTop: t.spacing.xl,
      marginBottom: t.spacing.sm,
      marginHorizontal: t.spacing.lg,
    },
    group: {
      marginHorizontal: t.spacing.lg,
            borderRadius: t.radius.lg,
      overflow: 'hidden',
      backgroundColor: t.colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.colors.divider,
    },
    separator: {
      height: 0.5,
      backgroundColor: t.colors.divider,
      marginLeft: t.spacing.lg,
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
      <Text style={s.section}>全局索引</Text>
      <View style={s.group}>
        <ListItem
          title="主页播放列表偏好"
          subtitle="选择主页显示的自有收藏夹、他人收藏夹和订阅合集"
          onPress={() => navigation.navigate('VisibleFolders')}
          showArrow
        />
        <View style={s.separator} />
        <ListItem
          title="同步全局索引"
          subtitle={
            syncStatus === 'syncing'
              ? progressData
                ? `${progressData.completedTasks}/${progressData.totalTasks} 任务, ${progressData.processedVideos}/${progressData.totalVideos} 视频`
                : '正在获取收藏夹列表...'
              : syncStatus === 'error'
              ? '同步失败，详情见下方'
              : syncStatus === 'done'
              ? !!progressData && progressData.totalTasks > 0 && progressData.skippedTasks === progressData.totalTasks
                ? `索引已是最新 (${globalIndexCount ?? '…'} 个视频)`
                : `同步完成 (${globalIndexCount ?? '…'}/${progressData?.totalVideos ?? globalIndexCount ?? '…'} 个视频)`
              : globalIndexCount === null
              ? '正在读取全局索引...'
              : `当前已索引 ${globalIndexCount} 个视频`
          }
          onPress={syncStatus === 'syncing' ? undefined : onSyncGlobalIndex}
        />
        <View style={{flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, paddingHorizontal: t.spacing.lg, paddingBottom: t.spacing.md}}>
              <Button title="查看同步详情" variant="text" onPress={() => navigation.navigate('SyncDetails')} />
              {syncStatus === 'syncing' ? (
                <Button title="取消" variant="text" onPress={abortSync} />
              ) : syncStatus === 'error' ? (
                <Button title="重试" variant="text" onPress={onSyncGlobalIndex} />
              ) : syncStatus === 'done' ? (
                <Text style={{color: t.colors.success, fontSize: t.fontSize.base, marginLeft: t.spacing.sm}}>
                  {!!progressData && progressData.totalTasks > 0 && progressData.skippedTasks === progressData.totalTasks ? '已是最新' : '已完成'}
                </Text>
              ) : (
                <Button title="开始同步" variant="secondary" onPress={onSyncGlobalIndex} />
              )}
        </View>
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
                borderRadius: t.radius.lg,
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
  const {
    quality, autoCacheOnWifi, wifiOnly, hiddenFolderIds,
    expandMultiPart, themeMode, customBackgroundImage, glassBlurAmount,
    mixWithOthers,
    recommendationDurationFilterEnabled, recommendationDurationLimitMinutes,
    recommendationTagBlacklist, cachePersonalizedRecommendations,
    homeRefreshMode, homeRefreshIntervalHours,
    autoRefreshFavoritesOnLaunch,
    setQuality, setAutoCacheOnWifi,
    setWifiOnly, setExpandMultiPart, setThemeMode,
    setCustomBackgroundImage, setGlassBlurAmount,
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
    themeMode: state.themeMode,
    customBackgroundImage: state.customBackgroundImage,
    glassBlurAmount: state.glassBlurAmount,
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
    setThemeMode: state.setThemeMode,
    setCustomBackgroundImage: state.setCustomBackgroundImage,
    setGlassBlurAmount: state.setGlassBlurAmount,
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

  const isGlass = themeMode === 'glass-light' || themeMode === 'glass-dark';

  const [cacheSize, setCacheSize] = useState(0);
  const [cacheCount, setCacheCount] = useState(0);
  const [durationLimitInput, setDurationLimitInput] = useState(String(recommendationDurationLimitMinutes));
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

  const handlePickBackground = useCallback(async () => {
    try {
      const { width, height } = Dimensions.get('window');
      // 使用最大公约数简化宽高比，避免裁剪尺寸过大
      const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
      const divisor = gcd(Math.round(width), Math.round(height));
      const baseW = Math.round(width / divisor);
      const baseH = Math.round(height / divisor);
      // 放大 100 倍以确保精度，同时避免像素值过大
      const cropWidth = baseW * 100;
      const cropHeight = baseH * 100;
      const image = await ImageCropPicker.openPicker({
        mediaType: 'photo',
        cropping: true,
        width: cropWidth,
        height: cropHeight,
        cropperCircleOverlay: false,
        freeStyleCropEnabled: false,
        compressImageQuality: 1,
      });
      if (!image.path) return;
      const destDir = `${RNFS.DocumentDirectoryPath}/backgrounds`;
      const exists = await RNFS.exists(destDir);
      if (!exists) {
        await RNFS.mkdir(destDir);
      } else {
        const files = await RNFS.readDir(destDir);
        for (const file of files) {
          if (file.name.startsWith('custom_bg_')) {
            await RNFS.unlink(file.path).catch(() => {});
          }
        }
      }
      const ext = (image.path.split('.').pop() ?? 'jpg').toLowerCase();
      const destPath = `${destDir}/custom_bg_${Date.now()}.${ext}`;
      await RNFS.copyFile(image.path, destPath);
      setCustomBackgroundImage(`file://${destPath}`);
    } catch (e: any) {
      if (e?.code === 'E_PICKER_CANCELLED' || e?.message === 'User cancelled image selection') {
        // 用户取消，什么都不做
      } else {
        showDialog('错误', '背景图导入失败，请重试');
      }
    }
  }, [setCustomBackgroundImage, showDialog]);

  const handleClearBackground = useCallback(() => {
    showDialog('重置背景图', '确定要恢复默认背景吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '重置', style: 'destructive',
        onPress: () => setCustomBackgroundImage(null),
      },
    ]);
  }, [setCustomBackgroundImage, showDialog]);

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
      fontSize: t.fontSize.base, fontWeight: '700', color: t.colors.text,
      marginTop: t.spacing.xl, marginBottom: t.spacing.sm,
      marginHorizontal: t.spacing.lg,
    },
    group: {
      marginHorizontal: t.spacing.lg,
          borderRadius: t.radius.lg,
          overflow: 'hidden',
      backgroundColor: t.colors.surface,
      borderWidth: StyleSheet.hairlineWidth, borderColor: t.colors.divider,
    },
    sep: { height: 0.5, backgroundColor: t.colors.divider, marginLeft: t.spacing.lg },
    cookieBox: { padding: t.spacing.lg, backgroundColor: t.colors.surface },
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
    accountRow: {flexDirection: 'row', alignItems: 'center', gap: 12},
    accountCopy: {flex: 1, minWidth: 0},
    accountTitle: {fontSize: 18, color: t.colors.text, fontWeight: '700'},
    accountHint: {fontSize: 13, lineHeight: 20, color: t.colors.textSub, marginTop: 4},
        accountAction: {
          minHeight: 48,
          justifyContent: 'center',
          paddingHorizontal: 16,
          borderRadius: t.radius.lg,
          backgroundColor: t.colors.primaryLight,
        },
    themeGrid: {marginHorizontal: t.spacing.lg, flexDirection: 'row', flexWrap: 'wrap', gap: 10},
        themeOption: {
          width: '48%',
          flexGrow: 1,
          minHeight: 82,
          borderWidth: 1,
          borderRadius: t.radius.lg,
          padding: 14,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
        },
    themeCopy: {flex: 1, minWidth: 0},
    themeTitle: {fontSize: 14, fontWeight: '600', lineHeight: 21},
    themeCaption: {fontSize: 12, lineHeight: 18, color: t.colors.textSub, marginTop: 3},
    sectionHint: {marginHorizontal: t.spacing.lg, color: t.colors.textSub, fontSize: 13, lineHeight: 20, marginTop: 8},
  }), [t]);

  return (
    <View style={s.container}>
      <StatusBar barStyle={t.isDark ? 'light-content' : 'dark-content'} translucent backgroundColor="transparent" />
      <Header title="设置" showBack noBorder />
      <ScrollView style={{flex: 1}} contentContainerStyle={{paddingBottom: 28}} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <Text style={s.section}>账户</Text>
      <View style={[s.group, s.cookieBox]}>
        {loggedIn && userInfo ? (
          <View style={s.accountRow}>
              <Image accessible={false} source={{ uri: userInfo.avatar }} style={{ width: 52, height: 52, borderRadius: 18 }} />
              <View style={s.accountCopy}>
                <Text style={s.accountTitle} numberOfLines={2}>{userInfo.name}</Text>
                <Text style={s.accountHint}>UID: {userInfo.uid}</Text>
              </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="退出当前 B 站账号" onPress={handleLogout} style={s.accountAction}>
              <Text style={{color: t.colors.primary, fontSize: 13, fontWeight: '600'}}>退出</Text>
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
        <Text style={s.section}>外观与界面</Text>
        {isGlass && (
          <>
            <View style={s.group}>
              <ListItem
                title="自定义背景图"
                subtitle={customBackgroundImage ? '已设置 · 点击更换' : '导入个性化背景图片'}
                icon="image-outline"
                onPress={handlePickBackground}
                right={
                  customBackgroundImage ? (
                    <Button title="重置" variant="text" onPress={handleClearBackground} />
                  ) : (
                    <Text style={{ color: t.colors.primary, fontSize: 18 }}>+</Text>
                  )
                }
              />
            </View>
            <View style={{ height: t.spacing.lg }} />
          </>
        )}
        <View style={s.themeGrid}>
          {THEME_OPTIONS.map(opt => {
            const selected = themeMode === opt.key;
            const glass = opt.key.startsWith('glass');
            const dark = opt.key.endsWith('dark');
            return (
              <TouchableOpacity
                key={opt.key}
                accessibilityRole="radio"
                accessibilityState={{checked: selected}}
                accessibilityLabel={`${opt.title}主题`}
                activeOpacity={0.75}
                onPress={() => setThemeMode(opt.key)}
                style={[s.themeOption, {backgroundColor: selected ? t.colors.primaryLight : t.colors.surface, borderColor: selected ? t.colors.primary : t.colors.divider}, opt.key === 'system' && {width: '100%'}]}>
                <Icon name={opt.key === 'system' ? 'theme-light-dark' : glass ? 'blur' : dark ? 'weather-night' : 'white-balance-sunny'} size={22} color={selected ? t.colors.primary : t.colors.textSub} />
                <View style={s.themeCopy}>
                  <Text style={[s.themeTitle, {color: selected ? t.colors.primary : t.colors.text}]}>{opt.title}</Text>
                  <Text style={s.themeCaption}>{opt.key === 'system' ? '随设备自动切换明暗' : glass ? '通透层次 · 可自定义背景' : dark ? '低光环境更舒适' : '清晰明亮的日常聆听'}</Text>
                </View>
                {selected && <Icon name="check-circle" size={18} color={t.colors.primary} />}
              </TouchableOpacity>
            );
          })}
        </View>

        {isGlass && (
          <>
            <View style={{ height: t.spacing.lg }} />
            <View style={s.group}>
              <View style={{ padding: t.spacing.lg }}>
                <Text style={{ fontSize: t.fontSize.sm, color: t.colors.text, marginBottom: t.spacing.sm }}>
                  背景模糊度：{glassBlurAmount}
                </Text>
                <Slider
                  value={glassBlurAmount}
                  minimumValue={0}
                  maximumValue={100}
                  accessibilityLabel="磨砂玻璃背景模糊度"
                  step={1}
                  onValueChange={setGlassBlurAmount}
                  minimumTrackColor={t.colors.primary}
                  maximumTrackColor={t.colors.divider}
                  thumbColor={t.colors.primary}
                />
              </View>
            </View>
          </>
        )}

        <GlobalIndexSettingsSection
          userId={userId}
          hiddenFolderIds={hiddenFolderIds}
          visibleSourceKeys={visibleSourceKeys}
          navigation={navigation}
          showDialog={showDialog}
        />

        <Text style={s.section}>启动与同步</Text>
        <View style={s.group}>
          <ListItem
            title="启动时拉取收藏夹最新视频"
            subtitle="重新启动应用时增量检查主页可见目录；仍可手动同步"
            icon="sync"
            right={
              <Switch
                accessibilityLabel="启动时拉取收藏夹最新视频"
                value={autoRefreshFavoritesOnLaunch}
                onValueChange={setAutoRefreshFavoritesOnLaunch}
              />
            }
          />
        </View>

        <Text style={s.section}>首页刷新</Text>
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
                      minHeight: 48,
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
        </View>

        <Text style={s.section}>推荐</Text>
        <View style={s.group}>
          <ListItem
            title="推荐视频时长筛选"
            subtitle={recommendationDurationFilterEnabled ? `仅推荐 ${recommendationDurationLimitMinutes} 分钟以内的视频` : '启用后可设置推荐视频的最长时长'}
            icon="clock-outline"
            right={<Switch accessibilityLabel="推荐视频时长筛选" value={recommendationDurationFilterEnabled} onValueChange={setRecommendationDurationFilterEnabled} />}
          />
          <View style={{height: 0.5, backgroundColor: t.colors.divider, marginLeft: 72}} />
          <View style={{paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.md, opacity: recommendationDurationFilterEnabled ? 1 : 0.55}}>
            <View style={{flexDirection: 'row', alignItems: 'center'}}>
              <Text style={{fontSize: t.fontSize.sm, color: t.colors.textSub}}>最长时长</Text>
              <TextInput
                accessibilityLabel="推荐视频最长时长，分钟"
                value={durationLimitInput}
                onChangeText={setDurationLimitInput}
                onEndEditing={commitDurationLimit}
                keyboardType="number-pad"
                maxLength={4}
                editable={recommendationDurationFilterEnabled}
                style={{
                  width: 72,
                  minHeight: 48,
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
          </View>
          <View style={s.sep} />
          <View>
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
                    borderRadius: t.radius.lg,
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
            title="无缓存收藏夹"
            subtitle="选中的收藏夹将不会自动缓存"
            onPress={() => navigation.navigate('NoCacheFolders')}
            showArrow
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
