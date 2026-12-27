import {useCallback, useEffect, useRef, useState} from 'react';
import type {
  ChangeEvent,
  CSSProperties,
  FormEvent,
  KeyboardEvent,
  RefObject,
  ReactNode,
} from 'react';
import {Icon, type IconName} from './icons';
import type {
  AuthStatus,
  AuthWebViewState,
  CacheProgressEvent,
  CacheSummary,
  DesktopPage,
  DesktopSettings,
  DesktopSettingsPatch,
  DesktopTheme,
  DesktopUpdateInfo,
  DesktopVideo,
  DesktopWindowState,
  FavoriteFolderContentRequest,
  FavoriteFolderSummary,
  FavoriteSearchContentRequest,
  FavoriteSourceSummary,
  FavoriteVideoContentRequest,
  PlaybackAudioEvent,
  PlaybackQueueContext,
  PlaybackQueueItem,
  PlaybackQueueMode,
  PlaybackSnapshot,
  QrStatusEvent,
  SearchContentRequest,
  SyncStartRequest,
  SyncSnapshot,
  UserProfile,
} from '../shared/types';
import {ElectronAudioPlayerAdapter} from './audio/electronAudioPlayer';
import {AudioSettingsPanel} from './audio/AudioSettingsPanel';
import {
  PrototypeImmersivePage,
  PrototypePage,
  PrototypeSelect,
  type PrototypeRoute,
} from './PrototypePages';
import {
  loadDesktopUserPreferences,
  saveDesktopUserPreferences,
  type DesktopUserPreferences,
} from './preferences';
import {getImportedSourcesStorageKey} from '../shared/libraryFilters';
import {SmoothProgressInput} from './SmoothProgressInput';
import {
  applyDesktopSettingsPatch,
  mergeDesktopSettingsPatches,
} from './settingsState';
import {
  bindDesktopMediaSession,
  updateDesktopMediaSession,
} from './mediaSession';

type Route = PrototypeRoute;
type NoticeTone = 'info' | 'success' | 'error';

type Notice = {
  id: number;
  tone: NoticeTone;
  message: string;
};

type AsyncState = 'idle' | 'loading' | 'success' | 'error';

const NAV_ITEMS: Array<{
  route: Route;
  label: string;
  icon: IconName;
}> = [
  {route: 'library', label: '音乐库', icon: 'folder'},
  {route: 'search', label: '搜索', icon: 'search'},
  {route: 'settings', label: '设置', icon: 'settings'},
];

const THEME_OPTIONS: Array<{
  value: DesktopTheme;
  label: string;
  description: string;
}> = [{value: 'light', label: '浅色', description: '适合明亮环境'}];

/** 单次 IPC 队列窗口大小，必须小于等于主进程的安全上限。 */
const PLAYBACK_QUEUE_BATCH_SIZE = 500;

/** 播放到窗口尾部前提前装载下一批，避免切歌时等待 IPC。 */
const PLAYBACK_QUEUE_PREFETCH_THRESHOLD = 80;

/** 音频滑动条停止操作后再持久化，避免拖动过程频繁写设置文件。 */
const SETTINGS_PERSIST_DEBOUNCE_MS = 160;

type PlaybackQueueWindow = {
  items: PlaybackQueueItem[];
  nextIndex: number;
  queueKey: string;
  loading: boolean;
  retryAt: number;
};

const EMPTY_PLAYBACK: PlaybackSnapshot = {
  state: 'idle',
  trackId: null,
  trackTitle: null,
  trackArtist: null,
  artwork: null,
  position: 0,
  duration: 0,
  volume: 1,
  queueLength: 0,
  queueIndex: -1,
  queue: [],
  mode: 'sequential',
  queueContext: null,
  sleepTimerSeconds: null,
  networkOnline: true,
  cached: false,
  error: null,
  diagnostic: null,
};

const EMPTY_SYNC: SyncSnapshot = {
  state: 'idle',
  taskId: null,
  completed: 0,
  total: 0,
  phase: 'idle',
  uid: null,
  processedVideos: 0,
  totalVideos: 0,
  skippedTasks: 0,
  failedTasks: 0,
  message: null,
  canRetry: false,
  startedAt: null,
  finishedAt: null,
  error: null,
};

const EMPTY_UPDATE: DesktopUpdateInfo = {
  status: 'idle',
  currentVersion: '',
  latestVersion: null,
  releaseDate: null,
  notes: null,
  downloadUrl: null,
  portableUrl: null,
  sha256: null,
  blockmapUrl: null,
  source: null,
  checkedAt: null,
  error: null,
};

/** 阶段 3 桌面端应用根组件，负责导航、认证状态和全局操作提示。 */
export function App(): JSX.Element {
  const [route, setRoute] = useState<Route>('library');
  // 播放层独立于内容导航，关闭时保留原路由与当前播放会话。
  const [immersiveOpen, setImmersiveOpen] = useState(false);
  const closeImmersive = useCallback(() => setImmersiveOpen(false), []);
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null);
  const [selectedSourceKey, setSelectedSourceKey] = useState<string | null>(null);
  const [auth, setAuth] = useState<AuthStatus>({
    loggedIn: false,
    uid: null,
  });
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<DesktopSettings | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [qrImageDataUrl, setQrImageDataUrl] = useState('');
  const [qrExpiresAt, setQrExpiresAt] = useState<number | null>(null);
  const [qrStatus, setQrStatus] = useState('准备登录');
  const [qrBusy, setQrBusy] = useState(false);
  const [webViewState, setWebViewState] = useState<AuthWebViewState>({
    open: false,
    mode: null,
  });
  const [notices, setNotices] = useState<Notice[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [playback, setPlayback] = useState<PlaybackSnapshot>(EMPTY_PLAYBACK);
  const [sync, setSync] = useState<SyncSnapshot>(EMPTY_SYNC);
  const [updateInfo, setUpdateInfo] = useState<DesktopUpdateInfo>(EMPTY_UPDATE);
  const [spectrum, setSpectrum] = useState<number[]>([]);
  const [cacheSummary, setCacheSummary] = useState<CacheSummary | null>(null);
  const [cacheProgress, setCacheProgress] = useState<CacheProgressEvent | null>(
    null,
  );
  const [cacheBusy, setCacheBusy] = useState(false);
  const [isWindowMaximized, setIsWindowMaximized] = useState(false);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const audioAdapterRef = useRef<ElectronAudioPlayerAdapter | null>(null);
  const playbackRef = useRef(playback);
  const settingsRef = useRef<DesktopSettings | null>(null);
  const pendingSettingsPatchRef = useRef<DesktopSettingsPatch>({});
  const settingsPersistTimerRef = useRef<number | null>(null);
  const settingsPersistInFlightRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const noticeSequenceRef = useRef(0);
  const authRefreshSequenceRef = useRef(0);
  const playbackWindowRef = useRef<PlaybackQueueWindow | null>(null);

  /** 追加全局操作提示，并保留最近的提示历史。 */
  const pushNotice = useCallback((tone: NoticeTone, message: string): void => {
    const id = ++noticeSequenceRef.current;
    setNotices(current => [...current, {id, tone, message}].slice(-12));
    window.setTimeout(() => {
      setNotices(current => current.filter(notice => notice.id !== id));
    }, 5000);
  }, []);

  /** 刷新脱敏登录状态和公开账号资料。 */
  const refreshAuth = useCallback(async (): Promise<void> => {
    const sequence = ++authRefreshSequenceRef.current;
    const status = await window.nyamiDesktop.auth.getStatus();
    if (sequence !== authRefreshSequenceRef.current) {
      return;
    }
    setAuth(status);
    if (!status.loggedIn) {
      setProfile(null);
      return;
    }
    if (status.profile) {
      setProfile(status.profile);
    }
    try {
      const nextProfile = await window.nyamiDesktop.auth.getProfile();
      if (sequence !== authRefreshSequenceRef.current) {
        return;
      }
      setProfile(nextProfile);
    } catch (error) {
      if (sequence !== authRefreshSequenceRef.current) {
        return;
      }
      setProfile(current =>
        current?.uid === status.uid ? current : status.profile ?? null,
      );
      pushNotice('error', getErrorMessage(error, '账号资料加载失败'));
    }
  }, [pushNotice]);

  /** 启动二维码登录并更新登录弹窗状态。 */
  const startQrLogin = useCallback(async (): Promise<void> => {
    setQrBusy(true);
    setQrStatus('正在生成二维码…');
    try {
      const result = await window.nyamiDesktop.auth.startQrLogin();
      setQrImageDataUrl(result.qrImageDataUrl);
      setQrExpiresAt(result.expiresAt);
      setQrStatus('请使用 Bilibili 客户端扫码');
    } catch (error) {
      setQrStatus(getErrorMessage(error, '二维码生成失败'));
      pushNotice('error', getErrorMessage(error, '二维码生成失败'));
    } finally {
      setQrBusy(false);
    }
  }, [pushNotice]);

  /** 打开网页登录视图。 */
  const openWebLogin = useCallback(async (): Promise<void> => {
    setLoginOpen(false);
    try {
      await window.nyamiDesktop.auth.openWebLogin();
      pushNotice('info', '网页登录已打开，请在页面内完成登录');
    } catch (error) {
      pushNotice('error', getErrorMessage(error, '网页登录打开失败'));
    }
  }, [pushNotice]);

  /** 关闭网页登录视图并返回登录方式选择弹窗。 */
  const closeWebLoginAndReturn = useCallback(async (): Promise<void> => {
    const mode = webViewState.mode;
    try {
      await window.nyamiDesktop.auth.closeWebLogin();
      if (mode === 'login') {
        setQrImageDataUrl('');
        setQrExpiresAt(null);
        setQrStatus('准备登录');
        setLoginOpen(true);
      }
    } catch (error) {
      pushNotice('error', getErrorMessage(error, '关闭网页登录失败'));
    }
  }, [pushNotice, webViewState.mode]);

  /** 请求 Bilibili Cookie 续期。 */
  const renewLogin = useCallback(async (): Promise<void> => {
    setLoginOpen(false);
    try {
      await window.nyamiDesktop.auth.renew();
      await refreshAuth();
      pushNotice('success', '登录状态已续期');
    } catch (error) {
      pushNotice('error', getErrorMessage(error, '登录续期失败'));
    }
  }, [pushNotice, refreshAuth]);

  /** 退出登录并清理当前账号在 Renderer 中的展示状态。 */
  const logout = useCallback(async (): Promise<void> => {
    try {
      await window.nyamiDesktop.auth.logout();
      authRefreshSequenceRef.current += 1;
      setAuth({loggedIn: false, uid: null});
      setProfile(null);
      setLoginOpen(false);
      setQrImageDataUrl('');
      pushNotice('success', '已退出登录');
    } catch (error) {
      pushNotice('error', getErrorMessage(error, '退出登录失败'));
    }
  }, [pushNotice]);

  /** 聚焦全局搜索并切换到搜索页。 */
  const focusSearch = useCallback((): void => {
    setRoute('search');
    window.requestAnimationFrame(() => searchInputRef.current?.focus());
  }, []);

  /** 提交全局搜索条件。 */
  const submitSearch = useCallback((value: string): void => {
    const normalized = value.trim();
    setSearchQuery(normalized);
    setRoute('search');
  }, []);

  /** 记录最近播放的视频，供首页继续聆听区恢复真实播放轨迹。 */
  const rememberRecentVideo = useCallback((video: DesktopVideo): void => {
    try {
      const raw = window.localStorage.getItem('nyami-recent-played');
      const previous = raw ? (JSON.parse(raw) as DesktopVideo[]) : [];
      const next = [
        video,
        ...previous.filter(item => item.bvid !== video.bvid),
      ].slice(0, 30);
      window.localStorage.setItem('nyami-recent-played', JSON.stringify(next));
    } catch {
      // 本地存储不可用时不影响播放流程。
    }
  }, []);

  /** 清理大队列窗口，避免旧播放来源继续追加项目。 */
  const clearPlaybackWindow = useCallback((): void => {
    playbackWindowRef.current = null;
  }, []);

  /** 在播放窗口接近尾部时追加下一批项目，保持超大收藏夹连续播放。 */
  const appendPlaybackWindow = useCallback(
    async (
      snapshot: PlaybackSnapshot,
      force = false,
    ): Promise<void> => {
      const pending = playbackWindowRef.current;
      if (
        !pending ||
        pending.loading ||
        pending.retryAt > Date.now() ||
        snapshot.state === 'idle' ||
        snapshot.state === 'error' ||
        snapshot.queueIndex < 0
      ) {
        return;
      }
      const remaining = snapshot.queue.length - snapshot.queueIndex - 1;
      if (
        (!force && remaining > PLAYBACK_QUEUE_PREFETCH_THRESHOLD) ||
        pending.nextIndex >= pending.items.length
      ) {
        return;
      }
      const batchEnd = Math.min(
        pending.nextIndex + PLAYBACK_QUEUE_BATCH_SIZE,
        pending.items.length,
      );
      const batch = pending.items.slice(pending.nextIndex, batchEnd);
      if (!batch.length) {
        return;
      }
      pending.loading = true;
      try {
        const next = await window.nyamiDesktop.playback.appendQueue({
          items: batch,
          queueKey: pending.queueKey,
        });
        if (playbackWindowRef.current !== pending) {
          return;
        }
        pending.nextIndex = batchEnd;
        pending.retryAt = 0;
        setPlayback(next);
      } catch (error) {
        if (playbackWindowRef.current === pending) {
          pending.retryAt = Date.now() + 5000;
          pushNotice(
            'error',
            getErrorMessage(error, '加载后续播放队列失败'),
          );
        }
      } finally {
        if (playbackWindowRef.current === pending) {
          pending.loading = false;
        }
      }
    },
    [pushNotice],
  );

  /** 在播放列表滚动到底部时主动请求下一批队列项目。 */
  const requestPlaybackWindowAppend = useCallback((): void => {
    void appendPlaybackWindow(playback, true);
  }, [appendPlaybackWindow, playback]);

  /** 执行播放器的播放/暂停控制。 */
  const togglePlayback = useCallback(async (): Promise<void> => {
    if (!playback.trackId) {
      pushNotice('info', '请先从内容卡片选择一首歌曲');
      return;
    }
    if (
      playback.state === 'loading' ||
      playback.diagnostic?.retrying === true
    ) {
      return;
    }
    try {
      const audioState = await audioAdapterRef.current?.getState();
      const shouldPause =
        playback.state === 'playing' || audioState === 'playing';
      const next =
        shouldPause
          ? await window.nyamiDesktop.playback.pause()
          : await window.nyamiDesktop.playback.play();
      setPlayback(next);
      if (next.error) {
        pushNotice('error', next.error);
      }
    } catch (error) {
      pushNotice('error', getErrorMessage(error, '播放失败'));
    }
  }, [
    playback.diagnostic?.retrying,
    playback.state,
    playback.trackId,
    pushNotice,
  ]);

  /** 从内容卡片创建队列项目并立即播放。 */
  const playVideo = useCallback(
    (video: DesktopVideo): void => {
      rememberRecentVideo(video);
      clearPlaybackWindow();
      void window.nyamiDesktop.playback
        .loadQueue({
          items: [toPlaybackQueueItem(video)],
          startIndex: 0,
          autoplay: true,
          expandParts: true,
          context: getPopularQueueContext(video),
        })
        .then(snapshot => {
          setPlayback(snapshot);
          if (snapshot.error) {
            pushNotice('error', snapshot.error);
          }
        })
        .catch(error => {
          pushNotice('error', getErrorMessage(error, '音频加载失败'));
        });
    },
    [clearPlaybackWindow, pushNotice, rememberRecentVideo],
  );

  /** 将大列表切成安全窗口载入播放器，支持收藏夹和全局随机连续播放。 */
  const playQueueItems = useCallback(
    (
      items: PlaybackQueueItem[],
      shuffle: boolean,
      context: PlaybackQueueContext | null = null,
      startIndex = 0,
    ): void => {
      if (!items.length) {
        pushNotice('info', '当前列表没有可播放内容');
        return;
      }
      const queue = shuffle ? shuffleQueueItems(items) : items;
      const safeStartIndex = shuffle
        ? 0
        : Math.min(Math.max(0, startIndex), queue.length - 1);
      const windowStart = shuffle
        ? 0
        : Math.max(0, safeStartIndex - PLAYBACK_QUEUE_BATCH_SIZE + 1);
      const windowEnd = Math.min(
        windowStart + PLAYBACK_QUEUE_BATCH_SIZE,
        queue.length,
      );
      const queueKey = makeRequestId('playback-window');
      playbackWindowRef.current = {
        items: queue,
        nextIndex: windowEnd,
        queueKey,
        loading: false,
        retryAt: 0,
      };
      void window.nyamiDesktop.playback
        .loadQueue({
          items: queue.slice(windowStart, windowEnd),
          startIndex: safeStartIndex - windowStart,
          autoplay: true,
          expandParts: false,
          context,
          queueKey,
        })
        .then(snapshot => {
          setPlayback(snapshot);
          if (snapshot.error) {
            pushNotice('error', snapshot.error);
          }
        })
        .catch(error => {
          if (playbackWindowRef.current?.queueKey === queueKey) {
            clearPlaybackWindow();
          }
          pushNotice('error', getErrorMessage(error, '收藏夹播放失败'));
        });
    },
    [clearPlaybackWindow, pushNotice],
  );

  /** 将内容视频转换为播放器项目后交给窗口化队列。 */
  const playVideos = useCallback(
    (
      videos: DesktopVideo[],
      shuffle: boolean,
      context: PlaybackQueueContext | null = null,
      startIndex = 0,
    ): void => {
      playQueueItems(
        videos.map(toPlaybackQueueItem),
        shuffle,
        context,
        startIndex,
      );
    },
    [playQueueItems],
  );

  /** 将内容卡片追加到当前播放队列。 */
  const addVideoToQueue = useCallback(
    (video: DesktopVideo): void => {
      const item = toPlaybackQueueItem(video);
      const pending = playbackWindowRef.current;
      if (pending && !pending.items.some(current => current.id === item.id)) {
        pending.items.push(item);
      }
      void window.nyamiDesktop.playback
        .addToQueue({
          item,
          autoplay: false,
          context: getPopularQueueContext(video),
        })
        .then(snapshot => {
          setPlayback(snapshot);
          pushNotice('success', '已加入播放队列');
        })
        .catch(error => {
          pushNotice('error', getErrorMessage(error, '加入播放队列失败'));
        });
    },
    [pushNotice],
  );

  /** 调整播放进度并同步主进程状态。 */
  const seekPlayback = useCallback(
    (position: number): void => {
      void window.nyamiDesktop.playback
        .seek({position})
        .then(setPlayback)
        .catch(error => {
          pushNotice('error', getErrorMessage(error, '调整播放进度失败'));
        });
    },
    [pushNotice],
  );

  /** 调整播放器音量。 */
  const setPlaybackVolume = useCallback(
    (volume: number): void => {
      void window.nyamiDesktop.playback
        .setVolume({volume})
        .then(setPlayback)
        .catch(error => {
          pushNotice('error', getErrorMessage(error, '调整音量失败'));
        });
    },
    [pushNotice],
  );

  /** 切换播放顺序模式。 */
  const setPlaybackMode = useCallback(
    (mode: PlaybackQueueMode): void => {
      void window.nyamiDesktop.playback
        .setMode({mode})
        .then(setPlayback)
        .catch(error => {
          pushNotice('error', getErrorMessage(error, '切换播放模式失败'));
        });
    },
    [pushNotice],
  );

  /** 从播放队列移除一个项目。 */
  const removePlaybackItem = useCallback(
    (trackId: string): void => {
      const pending = playbackWindowRef.current;
      if (pending) {
        const pendingIndex = pending.items.findIndex(
          item => item.id === trackId,
        );
        if (pendingIndex >= 0) {
          pending.items.splice(pendingIndex, 1);
          if (pendingIndex < pending.nextIndex) {
            pending.nextIndex -= 1;
          }
        }
      }
      void window.nyamiDesktop.playback
        .removeFromQueue({trackId})
        .then(setPlayback)
        .catch(error => {
          pushNotice('error', getErrorMessage(error, '移除队列项目失败'));
        });
    },
    [pushNotice],
  );

  /** 按拖拽结果保存播放队列顺序。 */
  const reorderPlaybackQueue = useCallback(
    (trackIds: string[]): void => {
      clearPlaybackWindow();
      void window.nyamiDesktop.playback
        .reorderQueue({trackIds})
        .then(setPlayback)
        .catch(error => {
          pushNotice('error', getErrorMessage(error, '调整播放队列失败'));
        });
    },
    [clearPlaybackWindow, pushNotice],
  );

  /** 从队列面板选择指定歌曲并保持其余项目顺序。 */
  const playQueueTrack = useCallback(
    (trackId: string): void => {
      const pending = playbackWindowRef.current;
      const sourceItems = pending?.items ?? playback.queue;
      const startIndex = sourceItems.findIndex(item => item.id === trackId);
      if (startIndex < 0) {
        return;
      }
      playQueueItems(sourceItems, false, playback.queueContext, startIndex);
    },
    [playQueueItems, playback.queue, playback.queueContext],
  );

  /** 读取音频和图片缓存摘要，供设置页展示容量。 */
  const refreshCacheSummary = useCallback(async (): Promise<void> => {
    try {
      setCacheSummary(await window.nyamiDesktop.cache.getSummary());
    } catch (error) {
      pushNotice('error', getErrorMessage(error, '缓存摘要读取失败'));
    }
  }, [pushNotice]);

  /** 清理缓存并刷新容量摘要。 */
  const clearCache = useCallback(async (): Promise<void> => {
    setCacheBusy(true);
    try {
      setCacheSummary(await window.nyamiDesktop.cache.clear());
      pushNotice('success', '音频和图片缓存已清理');
    } catch (error) {
      pushNotice('error', getErrorMessage(error, '缓存清理失败'));
    } finally {
      setCacheBusy(false);
      setCacheProgress(null);
    }
  }, [pushNotice]);

  /** 打开系统保存对话框导出脱敏日志。 */
  const exportLogs = useCallback(async (): Promise<void> => {
    try {
      const result = await window.nyamiDesktop.logs.export();
      if (!result.cancelled && result.path) {
        pushNotice('success', `日志已导出（${formatBytes(result.bytes)}）`);
      }
    } catch (error) {
      pushNotice('error', getErrorMessage(error, '日志导出失败'));
    }
  }, [pushNotice]);

  /** 手动检查发布清单，并把结果转换成设置页提示。 */
  const checkForUpdates = useCallback(async (): Promise<void> => {
    setUpdateInfo(current => ({...current, status: 'checking', error: null}));
    try {
      const result = await window.nyamiDesktop.updates.check();
      setUpdateInfo(result);
      if (result.status === 'available' && result.latestVersion) {
        pushNotice('success', `发现新版本 v${result.latestVersion}`);
        return;
      }
      if (result.status === 'disabled') {
        pushNotice('info', '尚未配置更新源');
        return;
      }
      if (result.status === 'up-to-date') {
        pushNotice('success', '当前已是最新版本');
        return;
      }
      if (result.error) {
        pushNotice('error', result.error);
      }
    } catch (error) {
      const message = getErrorMessage(error, '检查更新失败');
      setUpdateInfo(current => ({...current, status: 'error', error: message}));
    }
  }, [pushNotice]);

  /** 提交更新请求，下载期间禁用重复操作，失败后允许重试。 */
  const installUpdate = useCallback(async (): Promise<void> => {
    setUpdateInfo(current => ({...current, status: 'installing', error: null}));
    try {
      setUpdateInfo(await window.nyamiDesktop.updates.install());
    } catch (error) {
      const message = getErrorMessage(error, '更新失败');
      setUpdateInfo(current => ({...current, status: 'available', error: message}));
    }
  }, []);

  /** 打开已校验的安装包地址，由用户手动下载和确认升级。 */
  const openUpdateDownload = useCallback(async (): Promise<void> => {
    try {
      const opened = await window.nyamiDesktop.updates.openDownload();
      if (!opened) {
        pushNotice('info', '请先检查更新');
      }
    } catch (error) {
      pushNotice('error', getErrorMessage(error, '打开更新地址失败'));
    }
  }, [pushNotice]);

  /** 注册全局快捷键，支持 Ctrl+K、Space 和 Ctrl+方向键。 */
  useEffect(() => {
    // 沉浸页面自行管理快捷键，避免一次空格或方向键产生两次 IPC。
    if (immersiveOpen) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (event.ctrlKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        focusSearch();
        return;
      }
      if (isTyping) {
        return;
      }
      if (event.code === 'Space') {
        event.preventDefault();
        void togglePlayback();
        return;
      }
      if (event.ctrlKey && event.key === 'ArrowLeft') {
        event.preventDefault();
        void window.nyamiDesktop.playback.skipPrevious().then(setPlayback);
      }
      if (event.ctrlKey && event.key === 'ArrowRight') {
        event.preventDefault();
        void window.nyamiDesktop.playback.skipNext().then(setPlayback);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [focusSearch, immersiveOpen, togglePlayback]);

  /** 创建隐藏音频元素，接收主进程来源、命令和网络状态事件。 */
  useEffect(() => {
    const element = audioElementRef.current;
    if (!element) {
      return;
    }
    // 同一音频元素在开发热更新时仍保留原媒体源，需继续使用已绑定的适配器。
    const adapter = audioAdapterRef.current ?? new ElectronAudioPlayerAdapter(element, event => {
      void window.nyamiDesktop.playback
        .reportAudioEvent(event)
        .then(setPlayback)
        .catch(() => undefined);
    });
    audioAdapterRef.current = adapter;
    void adapter.setup();
    const unsubscribeSpectrum = adapter.subscribeSpectrum(setSpectrum);
    const unsubscribeSource = window.nyamiDesktop.playback.onSourceChanged(
      event => adapter.loadSource(event.source),
    );
    const unsubscribeCommand = window.nyamiDesktop.playback.onCommand(event => {
      void adapter.handleCommand(event.command).catch(error => {
        const audioEvent: PlaybackAudioEvent = {
          type: 'error',
          trackId: event.command.trackId,
          message: getErrorMessage(error, '音频播放命令失败'),
        };
        void window.nyamiDesktop.playback.reportAudioEvent(audioEvent);
      });
    });
    const reportNetwork = (type: 'network-online' | 'network-offline') => {
      const event: PlaybackAudioEvent = {type};
      void window.nyamiDesktop.playback
        .reportAudioEvent(event)
        .then(setPlayback)
        .catch(() => undefined);
    };
    const handleOnline = () => reportNetwork('network-online');
    const handleOffline = () => reportNetwork('network-offline');
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    reportNetwork(navigator.onLine ? 'network-online' : 'network-offline');
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsubscribeSource();
      unsubscribeCommand();
      unsubscribeSpectrum();
      // React 重放副作用时节点仍在页面中，只有实际卸载才释放音频图。
      if (audioElementRef.current !== element) {
        adapter.dispose();
        audioAdapterRef.current = null;
      }
    };
  }, []);

  /** 注册 Windows 系统媒体控制，并复用主进程播放状态接口。 */
  useEffect(() => {
    const disposeMediaSession = bindDesktopMediaSession({
      getSnapshot: () => playbackRef.current,
      onPlay: () => {
        void window.nyamiDesktop.playback
          .play()
          .then(setPlayback)
          .catch(error => {
            pushNotice('error', getErrorMessage(error, '系统播放控制失败'));
          });
      },
      onPause: () => {
        void window.nyamiDesktop.playback
          .pause()
          .then(setPlayback)
          .catch(error => {
            pushNotice('error', getErrorMessage(error, '系统暂停控制失败'));
          });
      },
      onStop: () => {
        void window.nyamiDesktop.playback
          .stop()
          .then(setPlayback)
          .catch(error => {
            pushNotice('error', getErrorMessage(error, '系统停止控制失败'));
          });
      },
      onNext: () => {
        void window.nyamiDesktop.playback
          .skipNext()
          .then(setPlayback)
          .catch(error => {
            pushNotice('error', getErrorMessage(error, '系统下一首控制失败'));
          });
      },
      onPrevious: () => {
        void window.nyamiDesktop.playback
          .skipPrevious()
          .then(setPlayback)
          .catch(error => {
            pushNotice('error', getErrorMessage(error, '系统上一首控制失败'));
          });
      },
      onSeek: position => {
        void window.nyamiDesktop.playback
          .seek({position})
          .then(setPlayback)
          .catch(error => {
            pushNotice('error', getErrorMessage(error, '系统进度控制失败'));
          });
      },
    });
    return disposeMediaSession;
  }, [pushNotice]);

  /** 播放状态变化后更新系统媒体元数据、状态和进度。 */
  useEffect(() => {
    updateDesktopMediaSession(playback);
  }, [playback]);

  /** 设置变化后把完整音频参数快照发送到 AudioWorklet。 */
  useEffect(() => {
    if (settings?.audio) {
      audioAdapterRef.current?.setAudioSettings(settings.audio);
    }
  }, [settings?.audio]);

  /** 初始化认证、设置、播放状态和跨进程事件订阅。 */
  useEffect(() => {
    const unsubscribeQr = window.nyamiDesktop.auth.onQrStatus(
      (event: QrStatusEvent) => {
        setQrStatus(event.message);
        if (event.expiresAt) {
          setQrExpiresAt(event.expiresAt);
        }
        if (event.auth) {
          setAuth(event.auth);
          if (event.auth.profile !== undefined) {
            setProfile(event.auth.profile ?? null);
          }
        }
        if (event.status === 'success') {
          setQrBusy(false);
          setLoginOpen(false);
          void refreshAuth();
          pushNotice('success', event.message);
        }
        if (event.status === 'error' || event.status === 'expired') {
          pushNotice('error', event.message);
        }
      },
    );
    const unsubscribeWebView = window.nyamiDesktop.auth.onWebViewState(
      (event: AuthWebViewState) => {
        setWebViewState(event);
      },
    );
    const unsubscribeSettings = window.nyamiDesktop.settings.onChanged(
      next => {
        settingsRef.current = next;
        setSettings(next);
      },
    );
    const unsubscribePlayback = window.nyamiDesktop.playback.onStateChanged(
      event => {
        setPlayback(event.snapshot);
        void appendPlaybackWindow(event.snapshot);
      },
    );
    const unsubscribeSync = window.nyamiDesktop.sync.onStateChanged(event =>
      setSync(event.snapshot),
    );
    const unsubscribeCache = window.nyamiDesktop.cache.onProgress(
      (event: CacheProgressEvent) => setCacheProgress(event),
    );
    void Promise.all([
      refreshAuth(),
      window.nyamiDesktop.settings.get().then(next => {
        settingsRef.current = next;
        setSettings(next);
      }),
      window.nyamiDesktop.playback.getState().then(setPlayback),
      window.nyamiDesktop.sync.getStatus().then(setSync),
      window.nyamiDesktop.cache.getSummary().then(setCacheSummary),
      window.nyamiDesktop.updates.getStatus().then(setUpdateInfo),
    ]).catch(error => {
      pushNotice('error', getErrorMessage(error, '桌面运行时初始化失败'));
    });
    return () => {
      unsubscribeQr();
      unsubscribeWebView();
      unsubscribeSettings();
      unsubscribePlayback();
      unsubscribeSync();
      unsubscribeCache();
    };
  }, [
    appendPlaybackWindow,
    pushNotice,
    refreshAuth,
  ]);

  /** 初始化自绘窗口边框状态，并订阅主进程的最大化变化。 */
  useEffect(() => {
    const handleWindowState = (state: DesktopWindowState): void => {
      setIsWindowMaximized(state.isMaximized);
    };
    const unsubscribe =
      window.nyamiDesktop.window.onStateChanged(handleWindowState);
    void window.nyamiDesktop.window
      .getState()
      .then(handleWindowState)
      .catch(() => undefined);
    return unsubscribe;
  }, []);

  /** 登录弹窗打开后自动生成首张二维码。 */
  useEffect(() => {
    if (loginOpen && !auth.loggedIn && !qrImageDataUrl && !qrBusy) {
      void startQrLogin();
    }
  }, [auth.loggedIn, loginOpen, qrBusy, qrImageDataUrl, startQrLogin]);

  /** 根据用户设置将页面映射为桌面主题类名。 */
  const themeClassName = 'theme-light';

  /** 写入 Renderer 设置快照，并让音频适配器立即接收最新参数。 */
  const setSettingsSnapshot = useCallback((next: DesktopSettings): void => {
    settingsRef.current = next;
    setSettings(next);
    audioAdapterRef.current?.setAudioSettings(next.audio);
  }, []);

  /** 将合并后的设置补丁持久化到主进程，失败时保留当前 UI 状态并提示用户。 */
  const flushSettingsPatch = useCallback(async (): Promise<void> => {
    if (settingsPersistInFlightRef.current) {
      return;
    }
    const patch = pendingSettingsPatchRef.current;
    pendingSettingsPatchRef.current = {};
    if (
      !patch.audio &&
      !patch.window &&
      patch.theme === undefined &&
      patch.quality === undefined &&
      patch.closeToTray === undefined &&
      patch.autoSyncIndex === undefined
    ) {
      return;
    }
    settingsPersistInFlightRef.current = true;
    try {
      const next = await window.nyamiDesktop.settings.update(patch);
      setSettingsSnapshot(next);
    } catch (error) {
      pushNotice('error', getErrorMessage(error, '设置保存失败'));
    } finally {
      settingsPersistInFlightRef.current = false;
      if (
        Object.keys(pendingSettingsPatchRef.current).length > 0 &&
        settingsPersistTimerRef.current === null
      ) {
        settingsPersistTimerRef.current = window.setTimeout(() => {
          settingsPersistTimerRef.current = null;
          void flushSettingsPatch();
        }, SETTINGS_PERSIST_DEBOUNCE_MS);
      }
    }
  }, [pushNotice, setSettingsSnapshot]);

  /** 延迟提交设置补丁，连续拖动时只保留停止后的最后一次写入。 */
  const scheduleSettingsPersist = useCallback((): void => {
    if (settingsPersistTimerRef.current !== null) {
      window.clearTimeout(settingsPersistTimerRef.current);
    }
    settingsPersistTimerRef.current = window.setTimeout(() => {
      settingsPersistTimerRef.current = null;
      void flushSettingsPatch();
    }, SETTINGS_PERSIST_DEBOUNCE_MS);
  }, [flushSettingsPatch]);

  /** 修改桌面设置，先更新音频链路，再合并延迟持久化补丁。 */
  const updateSettings = useCallback(
    (patch: DesktopSettingsPatch): void => {
      const current = settingsRef.current;
      if (current) {
        const next = applyDesktopSettingsPatch(current, patch);
        settingsRef.current = next;
        setSettings(next);
        if (patch.audio) {
          audioAdapterRef.current?.setAudioSettings(next.audio);
        }
      }
      pendingSettingsPatchRef.current = mergeDesktopSettingsPatches(
        pendingSettingsPatchRef.current,
        patch,
      );
      scheduleSettingsPersist();
    },
    [scheduleSettingsPersist],
  );

  useEffect(
    () => () => {
      if (settingsPersistTimerRef.current !== null) {
        window.clearTimeout(settingsPersistTimerRef.current);
        settingsPersistTimerRef.current = null;
      }
      if (Object.keys(pendingSettingsPatchRef.current).length > 0) {
        void flushSettingsPatch();
      }
    },
    [flushSettingsPatch],
  );

  /** 删除指定收藏来源的本地索引，并让主进程校验当前账号。 */
  const deleteFavoriteSourceIndexes = useCallback(
    async (sourceKeys: readonly string[]): Promise<void> => {
      if (!auth.uid) {
        throw new Error('请先登录 Bilibili 账号');
      }
      const requestId = makeRequestId('delete-favorite-source-indexes');
      try {
        await window.nyamiDesktop.content.deleteFavoriteSourceIndexes({
          requestId,
          uid: auth.uid,
          sourceKeys: [...sourceKeys],
        });
      } finally {
        void window.nyamiDesktop.content.cancel({requestId});
      }
    },
    [auth.uid],
  );

  /** 请求主进程最小化当前窗口。 */
  const minimizeWindow = useCallback((): void => {
    void window.nyamiDesktop.window.minimize();
  }, []);

  /** 切换当前窗口的最大化状态，并同步自绘边框状态。 */
  const toggleWindowMaximize = useCallback(async (): Promise<void> => {
    try {
      const state = await window.nyamiDesktop.window.toggleMaximize();
      setIsWindowMaximized(state.isMaximized);
    } catch (error) {
      pushNotice('error', getErrorMessage(error, '窗口状态切换失败'));
    }
  }, [pushNotice]);

  /** 请求主进程关闭当前窗口，关闭到托盘策略仍由主进程统一处理。 */
  const closeWindow = useCallback((): void => {
    void window.nyamiDesktop.window.close();
  }, []);

  const activeProfile = getActiveProfile(auth, profile);
  const prototypePageProps = {
    auth,
    audioElementRef,
    onAddVideo: addVideoToQueue,
    onNext: () => {
      void window.nyamiDesktop.playback.skipNext().then(setPlayback);
    },
    onNotice: pushNotice,
    onModeChange: setPlaybackMode,
    onOpenLogin: () => setLoginOpen(true),
    onPause: () => {
      void window.nyamiDesktop.playback.pause().then(setPlayback);
    },
    onPlay: () => {
      void togglePlayback();
    },
    onPlayVideo: playVideo,
    onPlayVideos: playVideos,
    onPrevious: () => {
      void window.nyamiDesktop.playback.skipPrevious().then(setPlayback);
    },
    onRemoveTrack: removePlaybackItem,
    onQueueReachEnd: requestPlaybackWindowAppend,
    onRouteChange: setRoute,
    onSelectFolder: (folderId: number) => {
      setSelectedFolderId(folderId);
      setSelectedSourceKey(`ownedFavorite:${folderId}`);
    },
    onSelectSource: (sourceKey: string) => {
      setSelectedSourceKey(sourceKey);
    },
    onSeek: seekPlayback,
    onSelectTrack: playQueueTrack,
    onUpdateSettings: updateSettings,
    onVolume: setPlaybackVolume,
    playback,
    profile: activeProfile,
    settings,
    searchQuery,
    spectrum,
    sync,
    route,
    selectedFolderId,
    selectedSourceKey,
  } satisfies Parameters<typeof PrototypePage>[0];

  return (
    <div
      className={`desktop-app prototype-app ${themeClassName} ${
        isWindowMaximized ? 'window-maximized' : 'window-restored'
      }`}>
      {immersiveOpen ? (
        <PrototypeImmersivePage {...prototypePageProps} onExit={closeImmersive} />
      ) : (
        <>
          <WindowTitlebar
            isMaximized={isWindowMaximized}
            onClose={closeWindow}
            onMinimize={minimizeWindow}
            onToggleMaximize={() => void toggleWindowMaximize()}
          />
          <div className="desktop-frame">
            <Sidebar
              auth={auth}
              profile={activeProfile}
              route={route}
              onLogin={() => setLoginOpen(true)}
              onRouteChange={setRoute}
            />
            <section className="workspace">
              <header
                className={
                  route === 'search'
                    ? 'workspace-header search-route'
                    : 'workspace-header'
                }>
                <div className="breadcrumb-block">
                  <p className="section-kicker">
                    {getRouteHeader(route).eyebrow}
                  </p>
                  <h1>{getRouteHeader(route).title}</h1>
                </div>
                <form
                  className={
                    route === 'search'
                      ? 'global-search is-hidden'
                      : 'global-search'
                  }
                  onSubmit={(event: FormEvent<HTMLFormElement>) => {
                    event.preventDefault();
                    submitSearch(searchQuery);
                  }}>
                  <Icon name="search" size={18} />
                  <input
                    aria-label="搜索 Bilibili 视频"
                    onChange={event => setSearchQuery(event.target.value)}
                    placeholder="搜索视频、音乐或 UP 主"
                    ref={searchInputRef}
                    value={searchQuery}
                  />
                  <kbd>Ctrl K</kbd>
                </form>
                <div className="header-actions">
                  {webViewState.open ? (
                    <button
                      className="webview-close-button"
                      onClick={() => void closeWebLoginAndReturn()}
                      type="button">
                      <Icon name="x" size={16} />
                      {webViewState.mode === 'login'
                        ? '返回登录方式'
                        : '关闭网页登录'}
                    </button>
                  ) : null}
                </div>
              </header>

              {webViewState.open ? (
                <div className="webview-banner" role="status">
                  <span className="status-dot online" />
                  {webViewState.mode === 'refresh'
                    ? '正在安全续期 Bilibili 登录状态…'
                    : 'Bilibili 网页已打开，请在上方页面完成登录'}
                </div>
              ) : null}

              <main className="page-scroll">
                {route === 'settings' ? (
                  <SettingsPage
                    auth={auth}
                    cacheBusy={cacheBusy}
                    cacheProgress={cacheProgress}
                    cacheSummary={cacheSummary}
                    onClearCache={() => void clearCache()}
                    onExportLogs={() => void exportLogs()}
                    onLogin={() => setLoginOpen(true)}
                    onCancelSync={() => {
                      void window.nyamiDesktop.sync.cancel().then(setSync);
                    }}
                    onStartSync={request => {
                      void window.nyamiDesktop.sync
                        .start(request)
                        .then(setSync)
                        .catch(error => {
                          pushNotice(
                            'error',
                            getErrorMessage(error, '收藏同步启动失败'),
                          );
                        });
                    }}
                    onDeleteSourceIndexes={deleteFavoriteSourceIndexes}
                    onNotice={pushNotice}
                    sync={sync}
                    onLogout={() => void logout()}
                    onRenew={() => void renewLogin()}
                    onRefreshCache={() => void refreshCacheSummary()}
                    onCheckForUpdates={() => void checkForUpdates()}
                    onUpdate={updateSettings}
                    onInstallUpdate={() => void installUpdate()}
                    onOpenUpdateDownload={() => void openUpdateDownload()}
                    profile={activeProfile}
                    settings={settings}
                    updateInfo={updateInfo}
                  />
                ) : (
                  <PrototypePage {...prototypePageProps} />
                )}
              </main>

              <PlayerPlaceholder
                audioElementRef={audioElementRef}
                playback={playback}
                onModeChange={setPlaybackMode}
                onNext={() =>
                  void window.nyamiDesktop.playback.skipNext().then(setPlayback)
                }
                onPause={() =>
                  void window.nyamiDesktop.playback.pause().then(setPlayback)
                }
                onPlay={() => void togglePlayback()}
                onPrevious={() =>
                  void window.nyamiDesktop.playback
                    .skipPrevious()
                    .then(setPlayback)
                }
                onRemove={removePlaybackItem}
                onReorder={reorderPlaybackQueue}
                onQueueReachEnd={requestPlaybackWindowAppend}
                onSeek={seekPlayback}
                onSelectTrack={playQueueTrack}
                onOpenPlayback={() => setImmersiveOpen(true)}
                onVolume={setPlaybackVolume}
              />
            </section>
          </div>
        </>
      )}

      <audio
        aria-hidden="true"
        className="desktop-audio-element"
        ref={audioElementRef}
      />

      <NoticeStack notices={notices.slice(-3)} />

      {loginOpen ? (
        <LoginDialog
          auth={auth}
          busy={qrBusy}
          expiresAt={qrExpiresAt}
          imageDataUrl={qrImageDataUrl}
          onClose={() => setLoginOpen(false)}
          onLogout={() => void logout()}
          onRenew={() => void renewLogin()}
          onStartQr={() => void startQrLogin()}
          onWebLogin={() => void openWebLogin()}
          profile={activeProfile}
          status={qrStatus}
        />
      ) : null}
    </div>
  );
}

/** 自绘桌面窗口标题栏，承载拖拽区域和 Windows 窗口控制按钮。 */
function WindowTitlebar({
  isMaximized,
  onClose,
  onMinimize,
  onToggleMaximize,
}: {
  isMaximized: boolean;
  onClose: () => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
}): JSX.Element {
  return (
    <header
      className="window-titlebar"
      onDoubleClick={event => {
        if ((event.target as HTMLElement).closest('button')) {
          return;
        }
        onToggleMaximize();
      }}>
      <div className="window-titlebar-caption">
        <span className="window-titlebar-mark">N</span>
        <strong>Nyami</strong>
        <span>桌面播放器</span>
      </div>
      <div className="window-titlebar-controls">
        <button
          aria-label="最小化窗口"
          className="window-control"
          onClick={onMinimize}
          title="最小化"
          type="button">
          <Icon name="minus" size={16} />
        </button>
        <button
          aria-label={isMaximized ? '还原窗口' : '最大化窗口'}
          aria-pressed={isMaximized}
          className="window-control"
          onClick={onToggleMaximize}
          title={isMaximized ? '还原' : '最大化'}
          type="button">
          <Icon name={isMaximized ? 'restore' : 'maximize'} size={15} />
        </button>
        <button
          aria-label="关闭窗口"
          className="window-control window-control-close"
          onClick={onClose}
          title="关闭"
          type="button">
          <Icon name="x" size={16} />
        </button>
      </div>
    </header>
  );
}

/** 渲染桌面端侧边栏导航和账号入口。 */
export function Sidebar({
  auth,
  profile,
  route,
  onLogin,
  onRouteChange,
}: {
  auth: AuthStatus;
  profile: UserProfile | null;
  route: Route;
  onLogin: () => void;
  onRouteChange: (route: Route) => void;
}): JSX.Element {
  return (
    <aside className="sidebar">
      <div className="brand-lockup">
        <div className="brand-mark">NYAMI</div>
        <span>art book / record archive</span>
      </div>
      <nav aria-label="主导航" className="primary-nav">
        <p className="nav-label">LIBRARY</p>
        <div className="nav-list">
          {NAV_ITEMS.map(item => (
            <button
              aria-current={route === item.route ? 'page' : undefined}
              className={route === item.route ? 'nav-item active' : 'nav-item'}
              key={item.route}
              onClick={() => onRouteChange(item.route)}
              type="button">
              <Icon name={item.icon} size={18} />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </nav>
      <div className="sidebar-bottom">
        {auth.loggedIn ? (
          <button className="sidebar-account" onClick={onLogin} type="button">
            <Avatar profile={profile} />
            <span className="sidebar-account-copy">
              <strong>{profile?.name ?? 'Bilibili 账号'}</strong>
              <small>
                {profile?.uid ?? auth.uid
                  ? `UID ${profile?.uid ?? auth.uid}`
                  : '已登录'}
              </small>
            </span>
          </button>
        ) : (
          <button className="sidebar-login" onClick={onLogin} type="button">
            <Icon name="log-in" size={17} />
            <span>登录 Bilibili</span>
          </button>
        )}
      </div>
    </aside>
  );
}

/** 搜索页支持分页、取消请求、重试和公开结果浏览。 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function SearchPage({
  initialTrigger,
  inputRef,
  onAddVideo,
  onNotice,
  onPlayVideo,
  onSearch,
  query,
  setQuery,
}: {
  initialTrigger: number;
  inputRef: React.RefObject<HTMLInputElement>;
  onAddVideo: (video: DesktopVideo) => void;
  onNotice: (tone: NoticeTone, message: string) => void;
  onPlayVideo: (video: DesktopVideo) => void;
  onSearch: (value: string) => void;
  query: string;
  setQuery: (value: string) => void;
}): JSX.Element {
  const [page, setPage] = useState(1);
  const [state, setState] = useState<AsyncState>('idle');
  const [result, setResult] = useState<DesktopPage<DesktopVideo> | null>(null);
  const [error, setError] = useState('');
  const requestIdRef = useRef<string | null>(null);
  const queryRef = useRef(query);
  queryRef.current = query;

  /** 取消上一笔搜索请求，避免旧结果覆盖当前关键词。 */
  const cancelActiveRequest = useCallback((): void => {
    const requestId = requestIdRef.current;
    if (requestId) {
      void window.nyamiDesktop.content.cancel({requestId});
      requestIdRef.current = null;
    }
  }, []);

  /** 请求搜索分页，并将取消视为正常的交互结果。 */
  const load = useCallback(
    async (targetPage: number): Promise<void> => {
      const normalized = queryRef.current.trim();
      if (!normalized) {
        setState('idle');
        setResult(null);
        return;
      }
      cancelActiveRequest();
      const requestId = makeRequestId('search');
      requestIdRef.current = requestId;
      setState('loading');
      setError('');
      const request: SearchContentRequest = {
        requestId,
        keyword: normalized,
        page: targetPage,
      };
      try {
        const next = await window.nyamiDesktop.content.search(request);
        if (requestIdRef.current !== requestId) {
          return;
        }
        setResult(next);
        setPage(targetPage);
        setState('success');
      } catch (requestError) {
        if (requestIdRef.current !== requestId || isAbortError(requestError)) {
          return;
        }
        const message = getErrorMessage(requestError, '搜索失败');
        setError(message);
        setState('error');
        onNotice('error', message);
      } finally {
        if (requestIdRef.current === requestId) {
          requestIdRef.current = null;
        }
      }
    },
    [cancelActiveRequest, onNotice],
  );

  useEffect(() => {
    if (initialTrigger > 0) {
      void load(1);
    }
  }, [initialTrigger, load]);

  useEffect(
    () => () => {
      cancelActiveRequest();
    },
    [cancelActiveRequest],
  );

  /** 处理搜索表单提交。 */
  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    onSearch(query);
  };

  /** 处理 Escape，给用户一个明确的取消入口。 */
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape' && state === 'loading') {
      event.preventDefault();
      cancelActiveRequest();
      setState('idle');
    }
  };

  return (
    <div className="page-stack">
      <PageIntro
        eyebrow="SEARCH"
        title="搜索 Bilibili 内容"
        description="搜索请求在主进程执行，输入框始终保持可用；按 Esc 或点击取消即可中止当前请求。"
      />
      <form className="search-panel" onSubmit={handleSubmit}>
        <Icon name="search" size={19} />
        <input
          aria-label="搜索关键词"
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            setQuery(event.target.value)
          }
          onKeyDown={handleKeyDown}
          placeholder="例如：周杰伦、钢琴、日语歌"
          ref={inputRef}
          value={query}
        />
        {state === 'loading' ? (
          <button
            className="subtle-button"
            onClick={event => {
              event.preventDefault();
              cancelActiveRequest();
              setState('idle');
            }}
            type="button">
            取消
          </button>
        ) : (
          <button className="primary-button compact" type="submit">
            搜索
          </button>
        )}
      </form>
      {state === 'idle' && !result ? (
        <EmptyState
          icon="search"
          message="输入关键词开始搜索公开视频"
          secondary="未登录也可以浏览搜索结果"
        />
      ) : null}
      {state === 'loading' ? <LoadingState label="正在搜索 Bilibili" /> : null}
      {state === 'error' ? (
        <ErrorState message={error} onRetry={() => void load(page)} />
      ) : null}
      {state === 'success' && result?.items.length === 0 ? (
        <EmptyState icon="search" message={`没有找到“${query}”的结果`} />
      ) : null}
      {state === 'success' && result?.items.length ? (
        <>
          <div className="result-meta-row">
            <span>“{query}”的搜索结果</span>
            {result.total !== null ? (
              <small>约 {result.total.toLocaleString()} 条</small>
            ) : null}
          </div>
          <VideoGrid
            items={result.items}
            onAddVideo={onAddVideo}
            onPlayVideo={onPlayVideo}
          />
          <Pagination
            hasMore={result.hasMore}
            loading={false}
            onNext={() => void load(page + 1)}
            onPrevious={() => void load(page - 1)}
            page={page}
          />
        </>
      ) : null}
    </div>
  );
}

/** 收藏页展示当前账号的收藏夹目录和视频分页。 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function FavoritesPage({
  auth,
  onAddVideo,
  onLogin,
  onNotice,
  onPlayVideo,
  profile,
}: {
  auth: AuthStatus;
  onAddVideo: (video: DesktopVideo) => void;
  onLogin: () => void;
  onNotice: (tone: NoticeTone, message: string) => void;
  onPlayVideo: (video: DesktopVideo) => void;
  profile: UserProfile | null;
}): JSX.Element {
  const [folderState, setFolderState] = useState<AsyncState>('idle');
  const [folders, setFolders] = useState<FavoriteFolderSummary[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null);
  const [videoState, setVideoState] = useState<AsyncState>('idle');
  const [videos, setVideos] = useState<DesktopPage<DesktopVideo> | null>(null);
  const [videoPage, setVideoPage] = useState(1);
  const [favoriteSearchQuery, setFavoriteSearchQuery] = useState('');
  const [favoriteSearchState, setFavoriteSearchState] =
    useState<AsyncState>('idle');
  const [favoriteSearchResult, setFavoriteSearchResult] =
    useState<DesktopPage<DesktopVideo> | null>(null);
  const [favoriteSearchPage, setFavoriteSearchPage] = useState(1);
  const [error, setError] = useState('');
  const folderRequestRef = useRef(makeRequestId('favorite-folders'));
  const videoRequestRef = useRef(makeRequestId('favorite-videos'));
  const favoriteSearchRequestRef = useRef(makeRequestId('favorite-search'));

  /** 加载当前账号收藏夹目录。 */
  const loadFolders = useCallback(async (): Promise<void> => {
    if (!auth.loggedIn || !auth.uid) {
      setFolders([]);
      setSelectedFolderId(null);
      setFolderState('idle');
      return;
    }
    const requestId = makeRequestId('favorite-folders');
    folderRequestRef.current = requestId;
    setFolderState('loading');
    setError('');
    const request: FavoriteFolderContentRequest = {
      requestId,
      uid: auth.uid,
    };
    try {
      const next = await window.nyamiDesktop.content.getFavoriteFolders(
        request,
      );
      setFolders(next);
      setSelectedFolderId(current => current ?? next[0]?.id ?? null);
      setFolderState('success');
    } catch (requestError) {
      if (isAbortError(requestError)) {
        return;
      }
      const message = getErrorMessage(requestError, '收藏夹目录加载失败');
      setError(message);
      setFolderState('error');
      onNotice('error', message);
    }
  }, [auth.loggedIn, auth.uid, onNotice]);

  /** 加载选中收藏夹的视频分页。 */
  const loadVideos = useCallback(
    async (folderId: number, targetPage: number): Promise<void> => {
      if (!auth.loggedIn || !auth.uid) {
        return;
      }
      const requestId = makeRequestId('favorite-videos');
      videoRequestRef.current = requestId;
      setVideoState('loading');
      setError('');
      const request: FavoriteVideoContentRequest = {
        requestId,
        uid: auth.uid,
        mediaId: folderId,
        page: targetPage,
      };
      try {
        const next = await window.nyamiDesktop.content.getFavoriteVideos(
          request,
        );
        setVideos(next);
        setVideoPage(targetPage);
        setVideoState('success');
      } catch (requestError) {
        if (isAbortError(requestError)) {
          return;
        }
        const message = getErrorMessage(requestError, '收藏视频加载失败');
        setError(message);
        setVideoState('error');
        onNotice('error', message);
      }
    },
    [auth.loggedIn, auth.uid, onNotice],
  );

  /** 搜索已经同步到本地的收藏视频。 */
  const loadFavoriteSearch = useCallback(
    async (targetPage: number): Promise<void> => {
      if (!auth.loggedIn || !auth.uid || !favoriteSearchQuery.trim()) {
        return;
      }
      const requestId = makeRequestId('favorite-search');
      favoriteSearchRequestRef.current = requestId;
      setFavoriteSearchState('loading');
      setError('');
      const request: FavoriteSearchContentRequest = {
        requestId,
        uid: auth.uid,
        keyword: favoriteSearchQuery.trim(),
        page: targetPage,
      };
      try {
        const next = await window.nyamiDesktop.content.searchFavorites(request);
        setFavoriteSearchResult(next);
        setFavoriteSearchPage(targetPage);
        setFavoriteSearchState('success');
      } catch (requestError) {
        if (isAbortError(requestError)) {
          return;
        }
        const message = getErrorMessage(requestError, '本地收藏搜索失败');
        setError(message);
        setFavoriteSearchState('error');
        onNotice('error', message);
      }
    },
    [auth.loggedIn, auth.uid, favoriteSearchQuery, onNotice],
  );

  /** 提交本地收藏搜索，并切换到搜索结果视图。 */
  const submitFavoriteSearch = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!favoriteSearchQuery.trim()) {
      setFavoriteSearchResult(null);
      setFavoriteSearchState('idle');
      return;
    }
    setSelectedFolderId(null);
    void loadFavoriteSearch(1);
  };

  /** 清除本地收藏搜索并恢复收藏夹浏览。 */
  const clearFavoriteSearch = (): void => {
    setFavoriteSearchQuery('');
    setFavoriteSearchResult(null);
    setFavoriteSearchState('idle');
    setFavoriteSearchPage(1);
  };

  /** 切换账号时清除旧账号的本地搜索结果，避免跨账号短暂展示。 */
  useEffect(() => {
    clearFavoriteSearch();
  }, [auth.uid]);

  useEffect(() => {
    void loadFolders();
    return () => {
      void window.nyamiDesktop.content.cancel({
        requestId: folderRequestRef.current,
      });
      void window.nyamiDesktop.content.cancel({
        requestId: videoRequestRef.current,
      });
      void window.nyamiDesktop.content.cancel({
        requestId: favoriteSearchRequestRef.current,
      });
    };
  }, [loadFolders]);

  useEffect(() => {
    if (selectedFolderId !== null) {
      void loadVideos(selectedFolderId, 1);
    } else {
      setVideos(null);
      setVideoState('idle');
    }
  }, [loadVideos, selectedFolderId]);

  if (!auth.loggedIn || !auth.uid) {
    return (
      <div className="page-stack">
        <PageIntro
          eyebrow="LIBRARY"
          title="你的收藏夹"
          description="登录后可以读取 Bilibili 收藏夹目录，并在桌面上分页浏览收藏视频。"
        />
        <EmptyState
          action={
            <button className="primary-button" onClick={onLogin} type="button">
              <Icon name="log-in" size={17} />
              登录后查看收藏
            </button>
          }
          icon="heart"
          message="登录后解锁收藏夹"
          secondary="公开搜索内容仍然可以正常使用"
        />
      </div>
    );
  }

  return (
    <div className="page-stack">
      <PageIntro
        eyebrow="LIBRARY"
        title={profile?.name ? `${profile.name} 的收藏夹` : '我的收藏夹'}
        description="目录和视频列表采用独立请求，切换收藏夹时不会阻塞整个窗口；搜索使用已同步的本地索引。"
      />
      <form
        className="search-panel library-search-panel"
        onSubmit={submitFavoriteSearch}>
        <Icon name="search" size={19} />
        <input
          aria-label="搜索本地收藏"
          onChange={event => {
            setFavoriteSearchQuery(event.target.value);
            setFavoriteSearchResult(null);
            setFavoriteSearchState('idle');
          }}
          placeholder="搜索已同步收藏：标题、UP 主或收藏夹"
          value={favoriteSearchQuery}
        />
        {favoriteSearchQuery ? (
          <button
            className="subtle-button"
            onClick={event => {
              event.preventDefault();
              clearFavoriteSearch();
            }}
            type="button">
            清除
          </button>
        ) : null}
        <button className="primary-button compact" type="submit">
          搜索收藏
        </button>
      </form>
      {favoriteSearchQuery.trim() ? (
        <section className="library-content favorite-search-results">
          <div className="panel-heading">
            <div>
              <p className="section-kicker">LOCAL INDEX</p>
              <h3>收藏搜索结果</h3>
            </div>
            {favoriteSearchResult?.total !== null &&
            favoriteSearchResult?.total !== undefined ? (
              <span className="muted-label">
                {favoriteSearchResult.total.toLocaleString()} 个视频
              </span>
            ) : null}
          </div>
          {favoriteSearchState === 'idle' ? (
            <EmptyState icon="search" message="提交关键词搜索已同步收藏" />
          ) : null}
          {favoriteSearchState === 'loading' ? (
            <LoadingState label="正在搜索本地收藏" />
          ) : null}
          {favoriteSearchState === 'error' ? (
            <ErrorState
              message={error}
              onRetry={() => void loadFavoriteSearch(favoriteSearchPage)}
            />
          ) : null}
          {favoriteSearchState === 'success' &&
          favoriteSearchResult?.items.length === 0 ? (
            <EmptyState
              icon="search"
              message={`没有找到“${favoriteSearchQuery.trim()}”的收藏`}
            />
          ) : null}
          {favoriteSearchState === 'success' &&
          favoriteSearchResult?.items.length ? (
            <>
              <VideoGrid
                items={favoriteSearchResult.items}
                onAddVideo={onAddVideo}
                onPlayVideo={onPlayVideo}
              />
              <Pagination
                hasMore={favoriteSearchResult.hasMore}
                loading={false}
                onNext={() => void loadFavoriteSearch(favoriteSearchPage + 1)}
                onPrevious={() =>
                  void loadFavoriteSearch(favoriteSearchPage - 1)
                }
                page={favoriteSearchPage}
              />
            </>
          ) : null}
        </section>
      ) : null}
      {!favoriteSearchQuery.trim() ? (
        <div className="library-layout">
          <aside className="folder-panel">
            <div className="panel-heading">
              <div>
                <p className="section-kicker">FOLDERS</p>
                <h3>收藏目录</h3>
              </div>
              <span className="count-badge">{folders.length}</span>
            </div>
            {folderState === 'loading' ? (
              <LoadingState label="正在读取目录" compact />
            ) : null}
            {folderState === 'error' ? (
              <ErrorState
                compact
                message={error}
                onRetry={() => void loadFolders()}
              />
            ) : null}
            {folderState === 'success' && folders.length === 0 ? (
              <EmptyState compact icon="folder" message="还没有收藏夹" />
            ) : null}
            <div className="folder-list">
              {folders.map(folder => (
                <button
                  className={
                    selectedFolderId === folder.id
                      ? 'folder-item active'
                      : 'folder-item'
                  }
                  key={folder.id}
                  onClick={() => setSelectedFolderId(folder.id)}
                  type="button">
                  <Icon name="folder" size={17} />
                  <span>
                    <strong>{folder.title}</strong>
                    <small>{folder.mediaCount.toLocaleString()} 个视频</small>
                  </span>
                  <Icon name="chevron-right" size={14} />
                </button>
              ))}
            </div>
          </aside>
          <section className="library-content">
            <div className="panel-heading">
              <div>
                <p className="section-kicker">VIDEOS</p>
                <h3>
                  {folders.find(folder => folder.id === selectedFolderId)
                    ?.title ?? '选择收藏夹'}
                </h3>
              </div>
              {videos?.total !== null && videos?.total !== undefined ? (
                <span className="muted-label">
                  {videos.total.toLocaleString()} 个视频
                </span>
              ) : null}
            </div>
            {videoState === 'loading' ? (
              <LoadingState label="正在读取收藏视频" />
            ) : null}
            {videoState === 'error' ? (
              <ErrorState
                message={error}
                onRetry={() =>
                  selectedFolderId === null
                    ? undefined
                    : void loadVideos(selectedFolderId, videoPage)
                }
              />
            ) : null}
            {videoState === 'success' && videos?.items.length === 0 ? (
              <EmptyState icon="folder" message="这个收藏夹暂时为空" />
            ) : null}
            {videoState === 'success' && videos?.items.length ? (
              <>
                {videos.description ? (
                  <p className="folder-description">{videos.description}</p>
                ) : null}
                <VideoGrid
                  items={videos.items}
                  onAddVideo={onAddVideo}
                  onPlayVideo={onPlayVideo}
                />
                <Pagination
                  hasMore={videos.hasMore}
                  loading={false}
                  onNext={() =>
                    selectedFolderId === null
                      ? undefined
                      : void loadVideos(selectedFolderId, videoPage + 1)
                  }
                  onPrevious={() =>
                    selectedFolderId === null
                      ? undefined
                      : void loadVideos(selectedFolderId, videoPage - 1)
                  }
                  page={videoPage}
                />
              </>
            ) : null}
          </section>
        </div>
      ) : null}
    </div>
  );
}

/** 设置页承载浅色主题、窗口行为、Android 同步偏好和账号操作。 */
function SettingsPage({
  auth,
  cacheBusy,
  cacheProgress,
  cacheSummary,
  onClearCache,
  onCheckForUpdates,
  onCancelSync,
  onExportLogs,
  onLogin,
  onLogout,
  onRenew,
  onRefreshCache,
  onInstallUpdate,
  onOpenUpdateDownload,
  onDeleteSourceIndexes,
  onNotice,
  onStartSync,
  onUpdate,
  profile,
  settings,
  sync,
  updateInfo,
}: {
  auth: AuthStatus;
  cacheBusy: boolean;
  cacheProgress: CacheProgressEvent | null;
  cacheSummary: CacheSummary | null;
  onClearCache: () => void;
  onCheckForUpdates: () => void;
  onCancelSync: () => void;
  onExportLogs: () => void;
  onLogin: () => void;
  onLogout: () => void;
  onRenew: () => void;
  onRefreshCache: () => void;
  onInstallUpdate: () => void;
  onOpenUpdateDownload: () => void;
  onDeleteSourceIndexes: (sourceKeys: readonly string[]) => Promise<void>;
  onNotice: (tone: NoticeTone, message: string) => void;
  onStartSync: (request?: SyncStartRequest) => void;
  onUpdate: (
    patch: Parameters<typeof window.nyamiDesktop.settings.update>[0],
  ) => void;
  profile: UserProfile | null;
  settings: DesktopSettings | null;
  sync: SyncSnapshot;
  updateInfo: DesktopUpdateInfo;
}): JSX.Element {
  const [preferences, setPreferences] = useState<DesktopUserPreferences>(() =>
    loadDesktopUserPreferences(),
  );

  /** 更新 Android 端同步到桌面的偏好并立即持久化。 */
  const updatePreference = useCallback(
    (patch: Partial<DesktopUserPreferences>): void => {
      setPreferences(previous => {
        const next = {...previous, ...patch};
        saveDesktopUserPreferences(next);
        return next;
      });
    },
    [],
  );

  return (
    <div className="page-stack settings-page">
      <PageIntro
        eyebrow="SETTINGS"
        title="桌面设置"
        description="窗口尺寸和主题会保存到本地设置文件，重新启动后继续使用。"
      />
      <AccountSettingsCard
        auth={auth}
        onLogin={onLogin}
        onLogout={onLogout}
        onRenew={onRenew}
        profile={profile}
      />
      {settings ? (
        <AudioSettingsPanel onUpdate={onUpdate} settings={settings.audio} />
      ) : null}
      <section className="settings-card">
        <div className="panel-heading">
          <div>
            <p className="section-kicker">APPEARANCE</p>
            <h3>外观主题</h3>
          </div>
        </div>
        <div className="theme-options">
          {THEME_OPTIONS.map(option => (
            <button
              className="theme-option active"
              key={option.value}
              onClick={() => onUpdate({theme: 'light'})}
              type="button">
              <span className={`theme-swatch swatch-${option.value}`} />
              <span>
                <strong>{option.label}</strong>
                <small>{option.description}</small>
              </span>
              <Icon name="check" size={17} />
            </button>
          ))}
        </div>
      </section>
      <section className="settings-card">
        <div className="panel-heading">
          <div>
            <p className="section-kicker">WINDOW</p>
            <h3>窗口行为</h3>
          </div>
        </div>
        <label className="setting-row">
          <span>
            <strong>关闭窗口时最小化到托盘</strong>
            <small>关闭主窗口后继续在后台播放，可从系统托盘恢复。</small>
          </span>
          <input
            checked={settings?.closeToTray ?? false}
            onChange={event => onUpdate({closeToTray: event.target.checked})}
            type="checkbox"
          />
        </label>
      </section>
      <section className="settings-card">
        <div className="panel-heading">
          <div>
            <p className="section-kicker">LIBRARY</p>
            <h3>收藏索引</h3>
          </div>
        </div>
        <div className="settings-actions-row settings-index-sync-row">
          <span>
            <strong>全局收藏夹索引</strong>
            <small>
              {sync.state === 'running'
                ? sync.phase === 'favorites'
                  ? `已处理 ${sync.processedVideos.toLocaleString()}/${sync.totalVideos.toLocaleString()} 个视频`
                  : sync.message ?? '正在同步收藏夹索引…'
                : sync.state === 'completed'
                ? `已同步 ${sync.processedVideos.toLocaleString()} 个视频，索引已保存在本地`
                : '已同步索引会在启动后直接读取；需要更新时请在下方勾选收藏夹。'}
            </small>
          </span>
          {sync.state === 'running' ? (
            <button
              className="secondary-button"
              onClick={onCancelSync}
              type="button">
              <Icon name="x" size={16} />
              取消同步
            </button>
          ) : null}
        </div>
        <FavoriteIndexManager
          auth={auth}
          onCancelSync={onCancelSync}
          onDeleteSourceIndexes={onDeleteSourceIndexes}
          onNotice={onNotice}
          onStartSync={onStartSync}
          sync={sync}
        />
      </section>
      <section className="settings-card">
        <div className="panel-heading">
          <div>
            <p className="section-kicker">STARTUP / SYNC</p>
            <h3>启动与同步</h3>
          </div>
        </div>
        <label className="setting-row">
          <span>
            <strong>启动时拉取收藏夹最新视频</strong>
            <small>重新启动时增量检查收藏夹，需要更新时可在本页手动同步。</small>
          </span>
          <input
            checked={preferences.autoRefreshFavoritesOnLaunch}
            onChange={event =>
              updatePreference({
                autoRefreshFavoritesOnLaunch: event.target.checked,
              })
            }
            type="checkbox"
          />
        </label>
      </section>
      <section className="settings-card">
        <div className="panel-heading">
          <div>
            <p className="section-kicker">NETWORK / PLAYBACK</p>
            <h3>网络与播放</h3>
          </div>
        </div>
        <label className="setting-row">
          <span>
            <strong>仅 Wi-Fi 下加载</strong>
            <small>使用移动网络时不加载新的在线音频。</small>
          </span>
          <input
            checked={preferences.wifiOnly}
            onChange={event =>
              updatePreference({wifiOnly: event.target.checked})
            }
            type="checkbox"
          />
        </label>
        <label className="setting-row">
          <span>
            <strong>Wi-Fi 下自动缓存已播放音频</strong>
            <small>再次播放时优先使用本机缓存。</small>
          </span>
          <input
            checked={preferences.autoCacheOnWifi}
            onChange={event =>
              updatePreference({autoCacheOnWifi: event.target.checked})
            }
            type="checkbox"
          />
        </label>
        <label className="setting-row">
          <span>
            <strong>自动展开视频分集</strong>
            <small>多分集视频加入队列时展开全部分集。</small>
          </span>
          <input
            checked={preferences.expandMultiPart}
            onChange={event =>
              updatePreference({expandMultiPart: event.target.checked})
            }
            type="checkbox"
          />
        </label>
        <label className="setting-row">
          <span>
            <strong>与其他应用同时播放</strong>
            <small>允许音频与其他桌面应用混合播放。</small>
          </span>
          <input
            checked={preferences.mixWithOthers}
            onChange={event =>
              updatePreference({mixWithOthers: event.target.checked})
            }
            type="checkbox"
          />
        </label>
        <label className="setting-row setting-row-select">
          <span>
            <strong>播放音质</strong>
            <small>仅影响后续请求，实际质量仍以 Bilibili 音源为准。</small>
          </span>
          <PrototypeSelect
            ariaLabel="播放音质"
            className="settings-quality-select"
            onChange={value => {
              const quality = value as DesktopUserPreferences['quality'];
              updatePreference({quality});
              onUpdate({quality});
            }}
            options={[
              {value: 'standard', label: '标准'},
              {value: 'high', label: '高品质'},
              {value: 'best', label: '最高可用'},
            ]}
            value={settings?.quality ?? preferences.quality}
          />
        </label>
      </section>
      <section className="settings-card">
        <div className="panel-heading">
          <div>
            <p className="section-kicker">STORAGE</p>
            <h3>缓存管理</h3>
          </div>
          <button
            aria-label="刷新缓存摘要"
            className="icon-button"
            onClick={onRefreshCache}
            title="刷新缓存摘要"
            type="button">
            <Icon name="refresh" size={16} />
          </button>
        </div>
        <div className="cache-summary-grid">
          <div>
            <span>音频缓存</span>
            <strong>{formatBytes(cacheSummary?.audioBytes ?? 0)}</strong>
          </div>
          <div>
            <span>图片缓存</span>
            <strong>{formatBytes(cacheSummary?.imageBytes ?? 0)}</strong>
          </div>
          <div>
            <span>文件数量</span>
            <strong>{cacheSummary?.fileCount ?? 0}</strong>
          </div>
        </div>
        {cacheProgress ? (
          <div className="cache-progress" role="status">
            <span>
              {cacheProgress.operation === 'clear'
                ? '正在清理缓存'
                : '正在扫描缓存'}
            </span>
            <span>
              {cacheProgress.completed}/{cacheProgress.total}
            </span>
          </div>
        ) : null}
        <div className="settings-actions-row">
          <button
            className="danger-button"
            disabled={cacheBusy}
            onClick={onClearCache}
            type="button">
            <Icon name="trash" size={16} />
            {cacheBusy ? '清理中…' : '清空缓存'}
          </button>
          <small>
            清理会删除已下载音频和图片，播放队列会在下次播放时重新获取。
          </small>
        </div>
      </section>
      <section className="settings-card">
        <div className="panel-heading">
          <div>
            <p className="section-kicker">DIAGNOSTICS</p>
            <h3>诊断日志</h3>
          </div>
        </div>
        <div className="settings-actions-row">
          <button
            className="secondary-button"
            onClick={onExportLogs}
            type="button">
            <Icon name="download" size={16} />
            导出脱敏日志
          </button>
          <small>日志会过滤 Cookie、token、二维码密钥和 URL 查询参数。</small>
        </div>
      </section>
      <section className="settings-card">
        <div className="panel-heading">
          <div>
            <p className="section-kicker">RELEASE</p>
            <h3>版本与更新</h3>
          </div>
          <span className="status-chip">
            {updateInfo.currentVersion
              ? `v${updateInfo.currentVersion}`
              : '读取版本…'}
          </span>
        </div>
        <div className="update-summary" role="status">
          <strong>{getUpdateStatusLabel(updateInfo)}</strong>
          {updateInfo.latestVersion && updateInfo.status === 'available' ? (
            <span>可升级到 v{updateInfo.latestVersion}</span>
          ) : null}
          {updateInfo.error ? <span>{updateInfo.error}</span> : null}
          {updateInfo.notes && updateInfo.status === 'available' ? (
            <small>{getReleaseNoteSummary(updateInfo.notes)}</small>
          ) : null}
        </div>
        <div className="settings-actions-row">
          <button
            className="secondary-button"
            disabled={updateInfo.status === 'checking' || updateInfo.status === 'installing'}
            onClick={onCheckForUpdates}
            type="button">
            <Icon name="refresh" size={16} />
            {updateInfo.status === 'checking' ? '检查中…' : '检查更新'}
          </button>
          {updateInfo.status === 'available' || updateInfo.status === 'installing' ? (
            <button
              className="primary-button"
              disabled={updateInfo.status === 'installing'}
              onClick={onInstallUpdate}
              type="button">
              <Icon name="download" size={16} />
              {updateInfo.status === 'installing' ? '更新中…' : '一键更新'}
            </button>
          ) : null}
          {updateInfo.status === 'available' ? (
            <button className="secondary-button" onClick={onOpenUpdateDownload} type="button">
              手动下载
            </button>
          ) : null}
          <small>
            {updateInfo.status === 'available' || updateInfo.status === 'installing'
              ? '更新会自动重启播放器，保留已下载的音频和缓存。'
              : updateInfo.source
              ? '更新源来自 Nyami GitHub Releases；可用 NYAMI_UPDATE_URL 覆盖。'
              : '更新源地址无效时仍可使用当前版本，请检查 NYAMI_UPDATE_URL。'}
          </small>
        </div>
      </section>
    </div>
  );
}

/**
 * 收藏索引来源管理面板。
 * 负责读取远端收藏来源的本地同步状态，并把用户选择传给同步或删除操作。
 */
function FavoriteIndexManager({
  auth,
  onCancelSync,
  onDeleteSourceIndexes,
  onNotice,
  onStartSync,
  sync,
}: {
  auth: AuthStatus;
  onCancelSync: () => void;
  onDeleteSourceIndexes: (sourceKeys: readonly string[]) => Promise<void>;
  onNotice: (tone: NoticeTone, message: string) => void;
  onStartSync: (request?: SyncStartRequest) => void;
  sync: SyncSnapshot;
}): JSX.Element {
  const [open, setOpen] = useState(true);
  const [sources, setSources] = useState<FavoriteSourceSummary[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [loadState, setLoadState] = useState<AsyncState>('idle');
  const [deleting, setDeleting] = useState(false);
  const requestIdRef = useRef<string | null>(null);

  /** 取消上一轮来源读取，避免快速刷新时旧响应覆盖新列表。 */
  const cancelActiveRequest = useCallback((): void => {
    const requestId = requestIdRef.current;
    if (!requestId) {
      return;
    }
    requestIdRef.current = null;
    void window.nyamiDesktop.content.cancel({requestId});
  }, []);

  /** 读取收藏来源并保留当前仍存在的勾选项。 */
  const loadSources = useCallback(async (): Promise<void> => {
    if (!auth.loggedIn || !auth.uid) {
      setSources([]);
      setSelectedKeys([]);
      setLoadState('idle');
      return;
    }
    cancelActiveRequest();
    const requestId = makeRequestId('favorite-index-sources');
    requestIdRef.current = requestId;
    setLoadState('loading');
    try {
      const result = await window.nyamiDesktop.content.getFavoriteSources({
        requestId,
        uid: auth.uid,
      });
      setSources(result);
      setSelectedKeys(current =>
        current.filter(sourceKey =>
          result.some(source => source.sourceKey === sourceKey),
        ),
      );
      setLoadState('success');
    } catch (error) {
      setLoadState('error');
      onNotice(
        'error',
        error instanceof Error ? error.message : '收藏来源读取失败',
      );
    } finally {
      if (requestIdRef.current === requestId) {
        requestIdRef.current = null;
      }
      void window.nyamiDesktop.content.cancel({requestId});
    }
  }, [auth.loggedIn, auth.uid, cancelActiveRequest, onNotice]);

  useEffect(() => {
    if (!auth.loggedIn) {
      cancelActiveRequest();
      setOpen(false);
      setSources([]);
      setSelectedKeys([]);
      setLoadState('idle');
      return;
    }
    setOpen(true);
    setSources([]);
    setSelectedKeys([]);
    setLoadState('idle');
  }, [auth.loggedIn, auth.uid, cancelActiveRequest]);

  useEffect(() => {
    if (open && auth.loggedIn && auth.uid && loadState === 'idle') {
      void loadSources();
    }
  }, [auth.loggedIn, auth.uid, loadSources, loadState, open]);

  useEffect(() => {
    if (open && sync.state === 'completed') {
      void loadSources();
    }
  }, [loadSources, open, sync.state]);

  useEffect(
    () => () => {
      cancelActiveRequest();
    },
    [cancelActiveRequest],
  );

  const selectedSet = new Set(selectedKeys);
  const allSelected =
    sources.length > 0 && selectedKeys.length === sources.length;
  const syncedCount = sources.filter(
    source => source.syncStatus === 'success',
  ).length;
  const syncActive = sync.state === 'running';
  const librarySourceKeys = readLibraryImportedSourceKeys(auth.uid, sources);
  const canSyncLibrarySources =
    loadState === 'success' && librarySourceKeys.length > 0;

  /** 切换一个来源的选择状态。 */
  const toggleSource = (sourceKey: string): void => {
    setSelectedKeys(current =>
      current.includes(sourceKey)
        ? current.filter(value => value !== sourceKey)
        : [...current, sourceKey],
    );
  };

  /** 删除选中的本地索引，并刷新来源状态。 */
  const deleteSelected = async (): Promise<void> => {
    if (!selectedKeys.length || deleting || sync.state === 'running') {
      return;
    }
    const confirmed = window.confirm(
      `确定删除 ${selectedKeys.length} 个收藏夹的本地索引吗？远端收藏不会被删除。`,
    );
    if (!confirmed) {
      return;
    }
    setDeleting(true);
    try {
      await onDeleteSourceIndexes(selectedKeys);
      setSelectedKeys([]);
      await loadSources();
      onNotice('success', '已删除选中的本地收藏索引');
    } catch (error) {
      onNotice(
        'error',
        error instanceof Error ? error.message : '收藏索引删除失败',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="favorite-index-manager">
      <div className="favorite-index-manager-head">
        <div>
          <strong>收藏夹索引管理</strong>
          <small>
            {open
              ? `已同步 ${syncedCount}/${sources.length} 个收藏夹`
              : '查看已同步来源，并选择需要同步或删除的本地索引'}
          </small>
        </div>
        <button
          className="secondary-button"
          disabled={!auth.loggedIn || sync.state === 'running'}
          onClick={() => {
            const next = !open;
            setOpen(next);
            if (next) {
              void loadSources();
            }
          }}
          type="button">
          <Icon
            className={
              open
                ? 'favorite-index-toggle-icon is-open'
                : 'favorite-index-toggle-icon'
            }
            name={open ? 'chevron-down' : 'list'}
            size={16}
          />
          {open ? '收起来源' : '管理收藏夹'}
        </button>
      </div>
      {open ? (
        <div className="favorite-index-manager-body">
          <div className="favorite-index-manager-toolbar">
            <span>
              已选择 {selectedKeys.length}/{sources.length}
            </span>
            <div>
              <button
                className="text-button"
                disabled={!sources.length}
                onClick={() =>
                  setSelectedKeys(
                    allSelected
                      ? []
                      : sources.map(source => source.sourceKey),
                  )
                }
                type="button">
                {allSelected ? '取消全选' : '全选'}
              </button>
              <button
                className="text-button"
                disabled={!selectedKeys.length}
                onClick={() => setSelectedKeys([])}
                type="button">
                清空选择
              </button>
              <button
                aria-label="刷新收藏夹索引来源"
                className="icon-button"
                disabled={loadState === 'loading'}
                onClick={() => void loadSources()}
                title="刷新来源"
                type="button">
                <Icon
                  className={loadState === 'loading' ? 'spin' : undefined}
                  name="refresh"
                  size={15}
                />
              </button>
            </div>
          </div>
          {loadState === 'loading' ? (
            <div className="favorite-index-manager-empty" role="status">
              正在读取收藏夹索引
            </div>
          ) : null}
          {loadState === 'error' ? (
            <div className="favorite-index-manager-empty">
              <span>收藏来源读取失败</span>
              <button
                className="text-button"
                onClick={() => void loadSources()}
                type="button">
                重试
              </button>
            </div>
          ) : null}
          {loadState === 'success' && !sources.length ? (
            <div className="favorite-index-manager-empty">
              当前账号没有可用收藏夹
            </div>
          ) : null}
          {sources.length ? (
            <div className="favorite-index-source-list">
              {sources.map(source => (
                <label
                  className={`favorite-index-source-row ${
                    selectedSet.has(source.sourceKey) ? 'is-selected' : ''
                  }`}
                  key={source.sourceKey}>
                  <input
                    checked={selectedSet.has(source.sourceKey)}
                    disabled={sync.state === 'running' || deleting}
                    onChange={() => toggleSource(source.sourceKey)}
                    type="checkbox"
                  />
                  <span className="favorite-index-source-copy">
                    <strong title={source.title}>{source.title}</strong>
                    <small>
                      {source.mediaCount.toLocaleString()} 首 ·{' '}
                      {getFavoriteIndexStatusLabel(
                        getDisplayedFavoriteIndexStatus(
                          source.syncStatus,
                          syncActive,
                        ),
                      )}
                    </small>
                  </span>
                  <span
                    className={`favorite-index-status-dot is-${getDisplayedFavoriteIndexStatus(
                      source.syncStatus,
                      syncActive,
                    )}`}
                    title={getFavoriteIndexStatusLabel(
                      getDisplayedFavoriteIndexStatus(
                        source.syncStatus,
                        syncActive,
                      ),
                    )}
                  />
                </label>
              ))}
            </div>
          ) : null}
          <div className="favorite-index-manager-actions">
            <button
              className="secondary-button"
              disabled={
                !canSyncLibrarySources ||
                deleting ||
                sync.state === 'running'
              }
              onClick={() => {
                setSelectedKeys(librarySourceKeys);
                onStartSync({
                  force: sync.state === 'failed',
                  sourceKeys: [...librarySourceKeys],
                });
              }}
              title="仅同步音乐库当前导入的收藏夹"
              type="button">
              <Icon name="refresh" size={15} />
              仅同步导入收藏夹
            </button>
            {sync.state === 'running' ? (
              <button
                className="secondary-button"
                onClick={onCancelSync}
                type="button">
                <Icon name="x" size={15} />
                取消同步
              </button>
            ) : null}
            <button
              className="secondary-button"
              disabled={
                !selectedKeys.length ||
                deleting ||
                sync.state === 'running'
              }
              onClick={() =>
                onStartSync({
                  force: sync.state === 'failed',
                  sourceKeys: [...selectedKeys],
                })
              }
              type="button">
              <Icon name="refresh" size={15} />
              {sync.state === 'failed' ? '重试选中' : '同步选中'}
            </button>
            <button
              className="danger-button"
              disabled={
                !selectedKeys.length ||
                deleting ||
                sync.state === 'running'
              }
              onClick={() => void deleteSelected()}
              type="button">
              <Icon name="trash" size={15} />
              {deleting ? '删除中…' : '删除选中索引'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** 读取音乐库当前导入的来源，并限制在本次远端目录内。 */
function readLibraryImportedSourceKeys(
  uid: string | null,
  sources: readonly FavoriteSourceSummary[],
): string[] {
  if (!uid || !sources.length) {
    return [];
  }
  let storedRaw: string | null;
  try {
    storedRaw = window.localStorage.getItem(getImportedSourcesStorageKey(uid));
  } catch {
    return [];
  }
  if (storedRaw === null) {
    return sources.map(source => source.sourceKey);
  }
  try {
    const parsed: unknown = JSON.parse(storedRaw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const available = new Set(sources.map(source => source.sourceKey));
    return Array.from(
      new Set(
        parsed.filter(
          (value): value is string =>
            typeof value === 'string' && available.has(value),
        ),
      ),
    );
  } catch {
    return [];
  }
}

/** 将收藏来源同步状态转换成设置页可读文案。 */
function getFavoriteIndexStatusLabel(
  status: FavoriteSourceSummary['syncStatus'],
): string {
  switch (status) {
    case 'success':
      return '已同步';
    case 'syncing':
    case 'running':
      return '同步中';
    case 'failed':
      return '同步失败';
    default:
      return '未同步';
  }
}

/** 仅在同步任务运行时展示同步中，避免持久化旧状态误导用户。 */
function getDisplayedFavoriteIndexStatus(
  status: FavoriteSourceSummary['syncStatus'],
  syncActive: boolean,
): FavoriteSourceSummary['syncStatus'] {
  if (!syncActive && (status === 'syncing' || status === 'running')) {
    return 'idle';
  }
  return status;
}

/** 设置页顶部的账号状态卡片，集中提供登录、续期和退出操作。 */
function AccountSettingsCard({
  auth,
  onLogin,
  onLogout,
  onRenew,
  profile,
}: {
  auth: AuthStatus;
  onLogin: () => void;
  onLogout: () => void;
  onRenew: () => void;
  profile: UserProfile | null;
}): JSX.Element {
  return (
    <section className="settings-card account-settings-card">
      <div className="panel-heading">
        <div>
          <p className="section-kicker">ACCOUNT</p>
          <h3>账号与登录</h3>
        </div>
      </div>
      {auth.loggedIn ? (
        <div className="account-settings-summary">
          <Avatar profile={profile} size="large" />
          <div>
            <strong>{profile?.name ?? 'Bilibili 账号'}</strong>
            <span>
              {profile?.uid ?? auth.uid
                ? `UID ${profile?.uid ?? auth.uid}`
                : '已登录'}
            </span>
            <small>
              {auth.refreshAvailable
                ? '支持自动续期'
                : '建议重新扫码获取续期凭证'}
            </small>
          </div>
          <div className="account-settings-actions">
            <button
              className="secondary-button"
              onClick={onRenew}
              type="button">
              <Icon name="refresh" size={16} />
              续期登录
            </button>
            <button className="danger-button" onClick={onLogout} type="button">
              <Icon name="log-out" size={16} />
              退出登录
            </button>
          </div>
        </div>
      ) : (
        <div className="account-settings-summary logged-out">
          <div className="avatar avatar-large avatar-placeholder">
            <Icon name="user" size={22} />
          </div>
          <div>
            <strong>尚未登录</strong>
            <span>公开内容仍可浏览</span>
          </div>
          <button className="primary-button" onClick={onLogin} type="button">
            <Icon name="log-in" size={16} />
            去登录
          </button>
        </div>
      )}
    </section>
  );
}

/** 受控登录弹窗，提供二维码、网页登录、续期和退出登录入口。 */
function LoginDialog({
  auth,
  busy,
  expiresAt,
  imageDataUrl,
  onClose,
  onLogout,
  onRenew,
  onStartQr,
  onWebLogin,
  profile,
  status,
}: {
  auth: AuthStatus;
  busy: boolean;
  expiresAt: number | null;
  imageDataUrl: string;
  onClose: () => void;
  onLogout: () => void;
  onRenew: () => void;
  onStartQr: () => void;
  onWebLogin: () => void;
  profile: UserProfile | null;
  status: string;
}): JSX.Element {
  return (
    <div
      aria-modal="true"
      className="modal-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      role="dialog">
      <section className="login-dialog">
        <div className="dialog-header">
          <div>
            <p className="section-kicker">BILIBILI ACCOUNT</p>
            <h2>{auth.loggedIn ? '账号已连接' : '连接 Bilibili 账号'}</h2>
          </div>
          <button
            aria-label="关闭登录窗口"
            className="icon-button"
            onClick={onClose}
            type="button">
            <Icon name="x" size={18} />
          </button>
        </div>
        {auth.loggedIn ? (
          <div className="logged-in-dialog">
            <Avatar profile={profile} size="large" />
            <strong>{profile?.name ?? 'Bilibili 账号'}</strong>
            <span>
              {profile?.uid ?? auth.uid
                ? `UID ${profile?.uid ?? auth.uid}`
                : '已登录'}
            </span>
            <p>
              登录凭证保存在 Windows 安全存储中，Renderer 不会读取完整 Cookie。
            </p>
            <div className="dialog-actions">
              <button
                className="secondary-button"
                onClick={onRenew}
                type="button">
                <Icon name="refresh" size={16} />
                续期登录
              </button>
              <button
                className="danger-button"
                onClick={onLogout}
                type="button">
                <Icon name="log-out" size={16} />
                退出登录
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="login-method-tabs">
              <span className="login-method active">扫码登录</span>
              <button
                className="text-button"
                onClick={onWebLogin}
                type="button">
                <Icon name="user" size={15} />
                网页登录
              </button>
            </div>
            <div className="qr-login-stage">
              {imageDataUrl ? (
                <img
                  alt="Bilibili 登录二维码"
                  className="qr-image"
                  src={imageDataUrl}
                />
              ) : (
                <div className="qr-placeholder">
                  <Icon name="loader" size={22} />
                  正在准备二维码
                </div>
              )}
            </div>
            <p aria-live="polite" className="login-status">
              {status}
            </p>
            {expiresAt ? (
              <p className="muted-label">
                二维码有效期至 {new Date(expiresAt).toLocaleTimeString()}
              </p>
            ) : null}
            <div className="dialog-actions">
              <button
                className="primary-button"
                disabled={busy}
                onClick={onStartQr}
                type="button">
                <Icon name="refresh" size={16} />
                {busy ? '生成中…' : '重新生成二维码'}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

/** 渲染统一视频卡片网格，保留封面比例避免异步图片造成布局跳动。 */
function VideoGrid({
  items,
  onAddVideo,
  onPlayVideo,
}: {
  items: DesktopVideo[];
  onAddVideo: (video: DesktopVideo) => void;
  onPlayVideo: (video: DesktopVideo) => void;
}): JSX.Element {
  return (
    <div className="video-grid">
      {items.map(video => (
        <VideoCard
          item={video}
          key={video.bvid}
          onAdd={() => onAddVideo(video)}
          onPlay={() => onPlayVideo(video)}
        />
      ))}
    </div>
  );
}

/** 渲染一个公开视频摘要卡片。 */
function VideoCard({
  item,
  onAdd,
  onPlay,
}: {
  item: DesktopVideo;
  onAdd: () => void;
  onPlay: () => void;
}): JSX.Element {
  return (
    <article className="video-card" onDoubleClick={onPlay}>
      <button
        aria-label={`播放 ${item.title}`}
        className="video-cover-button"
        onClick={onPlay}
        type="button">
        <div className="video-cover-wrap">
          <VideoCoverImage src={item.cover} />
          <span className="duration-chip">{formatDuration(item.duration)}</span>
        </div>
      </button>
      <div className="video-card-body">
        <h3 title={item.title}>{item.title}</h3>
        <p>{item.author}</p>
        <div className="video-card-meta">
          <span>{formatDate(item.pubtime)}</span>
          {item.source === 'favorite' ? (
            <span className="source-chip">已收藏</span>
          ) : null}
          <button
            aria-label={`将 ${item.title} 加入队列`}
            className="queue-add-button"
            onClick={onAdd}
            title="加入播放队列"
            type="button">
            <Icon name="plus" size={14} />
          </button>
        </div>
      </div>
    </article>
  );
}

/** 加载视频封面，失败时回退到稳定占位图，避免显示原生破图图标。 */
function VideoCoverImage({src}: {src: string}): JSX.Element {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div aria-label="视频封面暂不可用" className="cover-placeholder">
        <Icon name="play" size={22} />
      </div>
    );
  }

  return (
    <img
      alt=""
      className="video-cover"
      loading="lazy"
      onError={() => setFailed(true)}
      src={src}
    />
  );
}

/** 渲染页面标题区。 */
function PageIntro({
  description,
  eyebrow,
  title,
}: {
  description: string;
  eyebrow: string;
  title: string;
}): JSX.Element {
  return (
    <section className="page-intro">
      <p className="section-kicker">{eyebrow}</p>
      <h2>{title}</h2>
      <p>{description}</p>
    </section>
  );
}

/** 渲染区块标题和可选动作。 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function SectionHeading({
  action,
  eyebrow,
  title,
}: {
  action?: ReactNode;
  eyebrow: string;
  title: string;
}): JSX.Element {
  return (
    <div className="section-heading">
      <div>
        <p className="section-kicker">{eyebrow}</p>
        <h2>{title}</h2>
      </div>
      {action}
    </div>
  );
}

/** 渲染统一加载状态。 */
function LoadingState({
  label,
  compact = false,
}: {
  label: string;
  compact?: boolean;
}): JSX.Element {
  return (
    <div
      className={compact ? 'state-card compact' : 'state-card'}
      role="status">
      <Icon className="spin" name="loader" size={20} />
      <span>{label}</span>
    </div>
  );
}

/** 渲染统一空状态，并在需要时提供主操作。 */
function EmptyState({
  action,
  compact = false,
  icon,
  message,
  secondary,
}: {
  action?: ReactNode;
  compact?: boolean;
  icon: IconName;
  message: string;
  secondary?: string;
}): JSX.Element {
  return (
    <div
      className={
        compact ? 'state-card empty-state compact' : 'state-card empty-state'
      }>
      <span className="state-icon">
        <Icon name={icon} size={21} />
      </span>
      <strong>{message}</strong>
      {secondary ? <span>{secondary}</span> : null}
      {action}
    </div>
  );
}

/** 渲染统一错误状态和重试入口。 */
function ErrorState({
  compact = false,
  message,
  onRetry,
}: {
  compact?: boolean;
  message: string;
  onRetry: () => void;
}): JSX.Element {
  return (
    <div
      className={
        compact ? 'state-card error-state compact' : 'state-card error-state'
      }
      role="alert">
      <span className="state-icon error">
        <Icon name="alert" size={21} />
      </span>
      <strong>{message}</strong>
      <button className="text-button" onClick={onRetry} type="button">
        <Icon name="refresh" size={15} />
        重试
      </button>
    </div>
  );
}

/** 渲染统一分页控制，避免列表页面重复实现边界判断。 */
function Pagination({
  hasMore,
  loading,
  onNext,
  onPrevious,
  page,
}: {
  hasMore: boolean;
  loading: boolean;
  onNext: () => void;
  onPrevious: () => void;
  page: number;
}): JSX.Element {
  return (
    <nav aria-label="分页" className="pagination">
      <button
        aria-label="上一页"
        className="icon-button"
        disabled={loading || page <= 1}
        onClick={onPrevious}
        title="上一页"
        type="button">
        <Icon name="chevron-left" size={17} />
      </button>
      <span>第 {page} 页</span>
      <button
        aria-label="下一页"
        className="icon-button"
        disabled={loading || !hasMore}
        onClick={onNext}
        title="下一页"
        type="button">
        <Icon name="chevron-right" size={17} />
      </button>
    </nav>
  );
}

/** 渲染底部播放器、进度控制和可拖拽播放队列。 */
function PlayerPlaceholder({
  audioElementRef,
  playback,
  onModeChange,
  onNext,
  onPause,
  onPlay,
  onPrevious,
  onRemove,
  onQueueReachEnd,
  onReorder,
  onSeek,
  onSelectTrack,
  onOpenPlayback,
  onVolume,
}: {
  audioElementRef: RefObject<HTMLAudioElement | null>;
  playback: PlaybackSnapshot;
  onModeChange: (mode: PlaybackQueueMode) => void;
  onNext: () => void;
  onPause: () => void;
  onPlay: () => void;
  onPrevious: () => void;
  onRemove: (trackId: string) => void;
  onQueueReachEnd: () => void;
  onReorder: (trackIds: string[]) => void;
  onSeek: (position: number) => void;
  onSelectTrack: (trackId: string) => void;
  onOpenPlayback: () => void;
  onVolume: (volume: number) => void;
}): JSX.Element {
  const isPlaying = playback.state === 'playing';
  const isLoading =
    playback.state === 'loading' || playback.diagnostic?.retrying === true;
  const [queueOpen, setQueueOpen] = useState(false);
  const [draggedTrackId, setDraggedTrackId] = useState<string | null>(null);

  /** 将拖拽中的队列项目移动到目标位置。 */
  const handleDrop = (targetId: string): void => {
    if (!draggedTrackId || draggedTrackId === targetId) {
      return;
    }
    const ids = playback.queue.map(item => item.id);
    const sourceIndex = ids.indexOf(draggedTrackId);
    const targetIndex = ids.indexOf(targetId);
    if (sourceIndex < 0 || targetIndex < 0) {
      return;
    }
    const [moved] = ids.splice(sourceIndex, 1);
    ids.splice(targetIndex, 0, moved);
    onReorder(ids);
    setDraggedTrackId(null);
  };

  return (
    <footer className="player-placeholder">
      <div className="player-main-row">
        <button
          aria-label="打开沉浸播放"
          title="沉浸播放 · 极光冰湖"
          className="player-track player-track-button"
          onClick={onOpenPlayback}
          type="button">
          <PlayerArtworkImage src={playback.artwork} />
          <div className="player-track-copy">
            <strong title={playback.trackTitle ?? '尚未选择歌曲'}>
              {playback.trackTitle ?? '尚未选择歌曲'}
            </strong>
            <div className="player-track-meta">
              <span>{playback.trackArtist ?? '选择内容卡片开始播放'}</span>
              {playback.cached ? (
                <span className="player-state-badge cached">已缓存</span>
              ) : null}
              {playback.state === 'error' ? (
                <span className="player-state-badge error">播放失败</span>
              ) : null}
            </div>
          </div>
        </button>
        <div className="player-controls">
          <button
            aria-label="上一首"
            className="player-step-button"
            onClick={onPrevious}
            title="上一首"
            type="button">
            <Icon name="arrow-left" size={17} />
          </button>
          <button
            aria-label={isLoading ? '加载中' : isPlaying ? '暂停' : '播放'}
            className={`player-main-button${isLoading ? ' is-loading' : ''}`}
            disabled={isLoading}
            onClick={isPlaying ? onPause : onPlay}
            title={isLoading ? '加载中' : isPlaying ? '暂停' : '播放'}
            type="button">
            <Icon
              className={isLoading ? 'player-loading-icon' : undefined}
              name={isLoading ? 'loader' : isPlaying ? 'pause' : 'play'}
              size={18}
            />
          </button>
          <button
            aria-label="下一首"
            className="player-step-button"
            onClick={onNext}
            title="下一首"
            type="button">
            <Icon name="arrow-right" size={17} />
          </button>
        </div>
        <div className="player-actions">
          <label className="player-volume-control">
            <Icon name="volume" size={15} />
            <span className="sr-only">音量</span>
            <input
              aria-label="音量"
              max="1"
              min="0"
              onChange={event => onVolume(Number(event.target.value))}
              step="0.01"
              style={
                {
                  '--range-progress': `${Math.round(playback.volume * 100)}%`,
                } as CSSProperties
              }
              type="range"
              value={playback.volume}
            />
          </label>
          <button
            aria-expanded={queueOpen}
            className="player-tool-button queue-toggle"
            onClick={() => setQueueOpen(current => !current)}
            title="播放队列"
            type="button">
            <Icon name="list" size={15} />
          </button>
          <button
            aria-label="切换播放模式"
            aria-pressed={playback.mode === 'shuffle'}
            className="player-tool-button queue-mode-button"
            onClick={() =>
              onModeChange(
                playback.mode === 'shuffle' ? 'sequential' : 'shuffle',
              )
            }
            title={playback.mode === 'shuffle' ? '随机播放' : '顺序播放'}
            type="button">
            <Icon
              name={playback.mode === 'shuffle' ? 'shuffle' : 'repeat'}
              size={15}
            />
          </button>
        </div>
      </div>
      <div className="player-progress-row">
        <span className="player-time">{formatDuration(playback.position)}</span>
        <SmoothProgressInput
          ariaLabel="播放进度"
          audioElementRef={audioElementRef}
          className="player-progress-input"
          onSeek={onSeek}
          playback={playback}
        />
        <span className="player-time">{formatDuration(playback.duration)}</span>
      </div>
      {playback.diagnostic ? (
        <div className="player-diagnostic" role="status">
          {playback.diagnostic.message}
          {playback.diagnostic.retrying ? '…' : ''}
        </div>
      ) : null}
      {queueOpen ? (
        <div
          className="queue-panel-backdrop"
          onMouseDown={event => {
            if (event.target === event.currentTarget) {
              setQueueOpen(false);
            }
          }}>
          <div
            className="queue-panel"
            onScroll={event => {
              const target = event.currentTarget;
              if (
                target.scrollTop + target.clientHeight >=
                target.scrollHeight - 96
              ) {
                onQueueReachEnd();
              }
            }}
            role="dialog">
            <div className="queue-panel-header">
              <strong>播放队列</strong>
              <span>{playback.queueLength} 首</span>
            </div>
            {playback.queue.length ? (
              playback.queue.map(item => (
                <div
                  className={
                    item.id === playback.trackId
                      ? 'queue-item active'
                      : 'queue-item'
                  }
                  draggable
                  key={item.id}
                  onDragEnd={() => setDraggedTrackId(null)}
                  onDragOver={event => event.preventDefault()}
                  onDrop={() => handleDrop(item.id)}
                  onDragStart={() => setDraggedTrackId(item.id)}>
                  <span className="queue-drag-handle">⋮⋮</span>
                  <button
                    aria-current={
                      item.id === playback.trackId ? 'true' : undefined
                    }
                    className="queue-item-play"
                    onClick={() => onSelectTrack(item.id)}
                    type="button">
                    <strong>{item.title}</strong>
                    <small>{item.artist}</small>
                  </button>
                  <button
                    aria-label="移除队列项目"
                    className="queue-item-remove"
                    onClick={() => onRemove(item.id)}
                    type="button">
                    <Icon name="x" size={13} />
                  </button>
                </div>
              ))
            ) : (
              <div className="queue-empty">
                队列为空，点击内容卡片开始播放。
              </div>
            )}
          </div>
        </div>
      ) : null}
    </footer>
  );
}

/** 加载播放器封面，失败时回退到统一占位图。 */
function PlayerArtworkImage({src}: {src: string | null}): JSX.Element {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className="player-art">
        <Icon name="play" size={18} />
      </div>
    );
  }

  return (
    <img
      alt=""
      className="player-art player-art-image"
      onError={() => setFailed(true)}
      src={src}
    />
  );
}

/** 渲染短时提示栈。 */
function NoticeStack({notices}: {notices: Notice[]}): JSX.Element {
  return (
    <div aria-live="polite" className="notice-stack">
      {notices.map(notice => (
        <div className={`notice-toast ${notice.tone}`} key={notice.id}>
          <Icon
            name={
              notice.tone === 'error'
                ? 'alert'
                : notice.tone === 'success'
                ? 'check'
                : 'sparkles'
            }
            size={16}
          />
          <span>{notice.message}</span>
        </div>
      ))}
    </div>
  );
}

/** 渲染账号头像，缺少头像时使用无障碍友好的默认图标。 */
function Avatar({
  profile,
  size = 'small',
}: {
  profile: UserProfile | null;
  size?: 'small' | 'large';
}): JSX.Element {
  if (profile?.avatar) {
    return (
      <img alt="" className={`avatar avatar-${size}`} src={profile.avatar} />
    );
  }
  return (
    <span className={`avatar avatar-${size} avatar-placeholder`}>
      <Icon name="user" size={size === 'large' ? 22 : 16} />
    </span>
  );
}

/** 只保留属于当前账号的资料，避免登录切换期间显示旧用户。 */
function getActiveProfile(
  auth: AuthStatus,
  profile: UserProfile | null,
): UserProfile | null {
  if (!auth.loggedIn || !profile) {
    return null;
  }
  if (auth.uid && profile.uid !== auth.uid) {
    return null;
  }
  return profile;
}

/** 将秒数格式化为播放器和卡片可读的时长。 */
function formatDuration(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return '--:--';
  }
  const seconds = Math.floor(value);
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, '0');
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    return `${hours}:${String(minutes % 60).padStart(2, '0')}:${remainder}`;
  }
  return `${minutes}:${remainder}`;
}

/** 将缓存和导出文件大小转成便于设置页阅读的单位。 */
/** 将更新状态转换为设置页的简短提示。 */
function getUpdateStatusLabel(info: DesktopUpdateInfo): string {
  if (info.status === 'installing') {
    return '正在下载并校验安装包…';
  }
  if (info.status === 'available') {
    return '发现可用更新';
  }
  if (info.status === 'checking') {
    return '正在检查更新';
  }
  if (info.status === 'up-to-date') {
    return '当前已是最新版本';
  }
  if (info.status === 'disabled') {
    return '更新源未配置';
  }
  if (info.status === 'error') {
    return '更新检查失败';
  }
  return '尚未检查更新';
}

/** 将发布说明压缩为设置页可读的一行摘要。 */
function getReleaseNoteSummary(notes: string): string {
  return notes
    .replace(/[#>*`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB'];
  const unitIndex = Math.min(
    units.length - 1,
    Math.floor(Math.log(value) / Math.log(1024)),
  );
  return `${(value / 1024 ** unitIndex).toFixed(unitIndex === 0 ? 0 : 1)} ${
    units[unitIndex]
  }`;
}

/** 将 Unix 秒时间戳格式化为内容卡片日期。 */
function formatDate(value: number): string {
  if (!value) {
    return '日期未知';
  }
  return new Date(value * 1000).toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

/** 读取主进程或网络错误的安全展示文案。 */
function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** 判断请求是否因用户取消而结束。 */
function isAbortError(error: unknown): boolean {
  return (
    (error instanceof Error && error.name === 'AbortError') ||
    (error instanceof Error && error.message.includes('请求已取消'))
  );
}

/** 生成仅用于当前 Renderer 生命周期的请求 ID。 */
function makeRequestId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 计算播放器进度百分比，避免无效时长产生布局异常。 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function getProgressPercent(snapshot: PlaybackSnapshot): number {
  if (!snapshot.duration || snapshot.duration <= 0) {
    return 0;
  }
  return Math.min(
    100,
    Math.max(0, (snapshot.position / snapshot.duration) * 100),
  );
}

/** 将内容卡片转换为跨进程播放队列项目。 */
function toPlaybackQueueItem(video: DesktopVideo): PlaybackQueueItem {
  return {
    id: video.bvid,
    bvid: video.bvid,
    title: video.title,
    artist: video.author,
    artwork: video.cover,
    duration: video.duration,
    ...(video.page !== undefined ? {page: video.page} : {}),
    ...(video.source ? {source: video.source} : {}),
  };
}

/** 复制并打散收藏夹队列，避免修改调用方持有的数组。 */
function shuffleQueueItems(items: PlaybackQueueItem[]): PlaybackQueueItem[] {
  const next = [...items];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const target = Math.floor(Math.random() * (index + 1));
    [next[index], next[target]] = [next[target], next[index]];
  }
  return next;
}

/** 将首页/发现热门结果标记为可自动续页的热门队列。 */
function getPopularQueueContext(
  video: DesktopVideo,
): PlaybackQueueContext | null {
  return video.source === 'popular' ? {kind: 'popular', page: 1} : null;
}

/** 返回设计稿顶栏使用的路由编号、分组和标题。 */
function getRouteHeader(route: Route): {eyebrow: string; title: string} {
  const headers: Record<Route, {eyebrow: string; title: string}> = {
    library: {eyebrow: '01 / LIBRARY', title: 'LIBRARY'},
    search: {eyebrow: '02 / SEARCH', title: 'SEARCH'},
    'folder-detail': {
      eyebrow: '01 / LIBRARY / FOLDER',
      title: 'FOLDER DETAIL',
    },
    settings: {eyebrow: '03 / SETTINGS', title: 'SETTINGS'},
  };
  return headers[route];
}
