import React, {useCallback, useEffect, useRef, useState} from 'react';
import type {
  ChangeEvent,
  CSSProperties,
  FormEvent,
  RefObject,
} from 'react';
import {Icon} from './icons';
import type {
  AuthStatus,
  DesktopAudioSettings,
  DesktopPeqFilterType,
  DesktopPage,
  DesktopSettings,
  DesktopSettingsPatch,
  DesktopVideo,
  FavoriteSourceSummary,
  PlaybackSnapshot,
  PlaybackQueueMode,
  PlaybackQueueContext,
  SyncSnapshot,
  UserProfile,
} from '../shared/types';
import {
  filterVisibleFavoriteIndex,
  filterVisibleFavoriteSources,
  getImportedSourcesStorageKey,
  getSyncStatusLabel,
} from '../shared/libraryFilters';
import {
  DEFAULT_DESKTOP_AUDIO_SETTINGS,
  DESKTOP_GRAPHIC_PRESETS,
  GRAPHIC_BAND_FREQUENCIES,
} from './audio/eqPresets';
import coverBlueUrl from './assets/cover-blue.png';
import coverForestUrl from './assets/cover-forest.png';
import coverNightUrl from './assets/cover-night.png';
import coverPinkUrl from './assets/cover-pink.png';
import coverPortraitUrl from './assets/cover-portrait.png';
import coverSummerUrl from './assets/cover-summer.png';
import {VinylStage} from './immersive/VinylStage';
import {ICE_LAKE as scene} from './immersive/scenes';
import {SmoothProgressInput} from './SmoothProgressInput';
import {
  filterSearchVideosByTags,
  type SearchTagFilterState,
} from '../shared/searchTagFilters';
import {
  DEFAULT_SEARCH_FILTER_PREFERENCES,
  LEGACY_SEARCH_TAG_FILTER_STORAGE_KEY,
  SEARCH_FILTER_PREFERENCES_STORAGE_KEY,
  normalizeSearchFilterPreferences,
  type SearchFilterPreferences,
} from '../shared/searchFilterPreferences';

/** PC 端设计稿对应的路由集合，沉浸式页面不参与普通导航。 */
export type PrototypeRoute =
  | 'search'
  | 'library'
  | 'folder-detail'
  | 'settings';

type PrototypeNoticeTone = 'info' | 'success' | 'error';

const DEFAULT_SEARCH_KEYWORD = '音乐';
const SOURCE_COVER_HYDRATION_LIMIT = 16;

/** 读取桌面搜索筛选方案，并兼容旧版仅保存标签的本地键。 */
function loadSearchFilterPreferences(): SearchFilterPreferences {
  if (typeof window === 'undefined') {
    return cloneSearchFilterPreferences(DEFAULT_SEARCH_FILTER_PREFERENCES);
  }
  try {
    const stored = window.localStorage.getItem(
      SEARCH_FILTER_PREFERENCES_STORAGE_KEY,
    );
    if (stored) {
      return normalizeSearchFilterPreferences(JSON.parse(stored));
    }
    const legacyStored = window.localStorage.getItem(
      LEGACY_SEARCH_TAG_FILTER_STORAGE_KEY,
    );
    if (legacyStored) {
      return normalizeSearchFilterPreferences({
        tagFilter: JSON.parse(legacyStored),
      });
    }
  } catch {
    // 本地筛选偏好损坏时使用默认条件，不阻断搜索页面。
  }
  return cloneSearchFilterPreferences(DEFAULT_SEARCH_FILTER_PREFERENCES);
}

/** 复制搜索方案及标签数组，避免多个表单状态共享引用。 */
function cloneSearchFilterPreferences(
  preferences: SearchFilterPreferences,
): SearchFilterPreferences {
  return {
    ...preferences,
    tagFilter: {
      ...preferences.tagFilter,
      whitelistTags: [...preferences.tagFilter.whitelistTags],
      blacklistTags: [...preferences.tagFilter.blacklistTags],
    },
  };
}

type PrototypePageProps = {
  audioElementRef: RefObject<HTMLAudioElement | null>;
  route: PrototypeRoute;
  auth: AuthStatus;
  profile: UserProfile | null;
  playback: PlaybackSnapshot;
  spectrum: number[];
  searchQuery: string;
  settings: DesktopSettings | null;
  sync: SyncSnapshot;
  onRouteChange: (route: PrototypeRoute) => void;
  onSelectFolder: (folderId: number) => void;
  onSelectSource: (sourceKey: string) => void;
  onPlayVideo: (video: DesktopVideo) => void;
  onPlayVideos: (
    videos: DesktopVideo[],
    shuffle: boolean,
    context?: PlaybackQueueContext | null,
    startIndex?: number,
  ) => void;
  onAddVideo: (video: DesktopVideo) => void;
  onNotice: (tone: PrototypeNoticeTone, message: string) => void;
  onUpdateSettings: (patch: DesktopSettingsPatch) => void;
  onOpenLogin: () => void;
  onPlay: () => void;
  onPause: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onQueueReachEnd: () => void;
  onSeek: (position: number) => void;
  onVolume: (volume: number) => void;
  onModeChange: (mode: PlaybackQueueMode) => void;
  onSelectTrack: (trackId: string) => void;
  onRemoveTrack: (trackId: string) => void;
  selectedFolderId: number | null;
  selectedSourceKey: string | null;
};

type PrototypeTrack = {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  year: number;
  duration: number;
  cover: string;
};

const MOCK_TRACKS: PrototypeTrack[] = [
  {
    id: 'nyami-summer',
    title: '夏がまた終わらない',
    artist: 'Sena Mori',
    album: '夏の記憶',
    genre: 'Indie Pop',
    year: 2024,
    duration: 267,
    cover: coverSummerUrl,
  },
  {
    id: 'nyami-transparent',
    title: '雨のち、透明',
    artist: 'Mio Kato',
    album: '未明の庭',
    genre: 'Ambient',
    year: 2023,
    duration: 234,
    cover: coverPinkUrl,
  },
  {
    id: 'nyami-night',
    title: '夜のコレクション',
    artist: 'Lumen',
    album: '夜行標本',
    genre: 'Electronic',
    year: 2022,
    duration: 312,
    cover: coverNightUrl,
  },
  {
    id: 'nyami-blue-hour',
    title: 'Blue Hour',
    artist: 'Haru & Sea',
    album: '海辺の手紙',
    genre: 'Alternative',
    year: 2024,
    duration: 241,
    cover: coverBlueUrl,
  },
  {
    id: 'nyami-city',
    title: '眠れない街',
    artist: 'Rin Oda',
    album: '睡眠前奏曲',
    genre: 'Ambient',
    year: 2021,
    duration: 213,
    cover: coverForestUrl,
  },
  {
    id: 'nyami-lens',
    title: '雨上がりのレンズ',
    artist: 'Yuki Nara',
    album: '窓辺の標本',
    genre: 'Indie Pop',
    year: 2020,
    duration: 286,
    cover: coverPortraitUrl,
  },
  {
    id: 'nyami-dawn',
    title: '黎明之前的潮汐',
    artist: 'Aoi Kiri',
    album: '潮汐记录',
    genre: 'Field Recording',
    year: 2024,
    duration: 198,
    cover: coverBlueUrl,
  },
  {
    id: 'nyami-static',
    title: '静电与微光',
    artist: 'Mori Nao',
    album: '微光档案',
    genre: 'Electronic',
    year: 2023,
    duration: 255,
    cover: coverForestUrl,
  },
];

const EQ_FREQUENCIES = [...GRAPHIC_BAND_FREQUENCIES];

/** 渲染设计稿对应的普通页面内容。 */
export function PrototypePage(props: PrototypePageProps): JSX.Element {
  switch (props.route) {
    case 'search':
      return <DesignSearchPage {...props} />;
    case 'library':
      return <DesignLibraryPage {...props} />;
    case 'folder-detail':
      return <FolderDetailPage {...props} />;
    case 'settings':
      return <div className="prototype-empty-page" />;
    default:
      return <DesignLibraryPage {...props} />;
  }
}

/** 设计稿搜索页，回车后立即请求真实 Bilibili 搜索结果并应用筛选。 */
function DesignSearchPage(props: PrototypePageProps): JSX.Element {
  const {onNotice} = props;
  const [query, setQuery] = useState(props.searchQuery);
  const [activeQuery, setActiveQuery] = useState(props.searchQuery.trim());
  const [searchRequested, setSearchRequested] = useState(
    Boolean(props.searchQuery.trim()),
  );
  const [initialFilterPreferences] = useState(loadSearchFilterPreferences);
  const [sort, setSort] = useState(initialFilterPreferences.sort);
  const [dateFilter, setDateFilter] = useState(
    initialFilterPreferences.dateFilter,
  );
  const [startDate, setStartDate] = useState(initialFilterPreferences.startDate);
  const [endDate, setEndDate] = useState(initialFilterPreferences.endDate);
  const [minDuration, setMinDuration] = useState(
    initialFilterPreferences.minDuration,
  );
  const [maxDuration, setMaxDuration] = useState(
    initialFilterPreferences.maxDuration,
  );
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [whitelistTagInput, setWhitelistTagInput] = useState('');
  const [blacklistTagInput, setBlacklistTagInput] = useState('');
  const [tagFilter, setTagFilter] = useState<SearchTagFilterState>(
    initialFilterPreferences.tagFilter,
  );
  const [result, setResult] = useState<DesktopPage<DesktopVideo> | null>(null);
  const [searchRevision, setSearchRevision] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [requestError, setRequestError] = useState('');
  const requestIdRef = useRef<string | null>(null);
  const loadingRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        SEARCH_FILTER_PREFERENCES_STORAGE_KEY,
        JSON.stringify({
          sort,
          dateFilter,
          startDate,
          endDate,
          minDuration,
          maxDuration,
          tagFilter,
        }),
      );
    } catch {
      // 本地存储不可用时保留当前会话筛选条件。
    }
  }, [
    dateFilter,
    endDate,
    maxDuration,
    minDuration,
    sort,
    startDate,
    tagFilter,
  ]);

  const cancelActiveRequest = useCallback((): void => {
    const requestId = requestIdRef.current;
    if (requestId) {
      void window.nyamiDesktop.content.cancel({requestId});
      requestIdRef.current = null;
    }
  }, []);

  const getSearchOptions = useCallback(() => {
    const orderMap: Record<
      string,
      'totalrank' | 'click' | 'pubdate' | 'danmaku' | 'stow'
    > = {
      综合排序: 'totalrank',
      最多播放: 'click',
      最新发布: 'pubdate',
      最多弹幕: 'danmaku',
      最多收藏: 'stow',
    };
    const dateOffset =
      dateFilter === '最近一天'
        ? 86400
        : dateFilter === '最近一周'
        ? 86400 * 7
        : dateFilter === '最近半年'
        ? 86400 * 183
        : null;
    const customStart = startDate
      ? new Date(`${startDate}T00:00:00`).getTime() / 1000
      : undefined;
    const customEnd = endDate
      ? new Date(`${endDate}T23:59:59`).getTime() / 1000
      : undefined;
    return {
      order: orderMap[sort],
      startDate:
        customStart ??
        (dateOffset === null ? undefined : Date.now() / 1000 - dateOffset),
      endDate: customEnd,
      minDuration: minDuration ? Math.max(0, Number(minDuration) * 60) : undefined,
      maxDuration: maxDuration ? Math.max(0, Number(maxDuration) * 60) : undefined,
    };
  }, [dateFilter, endDate, maxDuration, minDuration, sort, startDate]);

  const loadPage = useCallback(
    async (page: number, append: boolean): Promise<void> => {
      const normalized = activeQuery.trim() || DEFAULT_SEARCH_KEYWORD;
      if (loadingRef.current) {
        return;
      }
      cancelActiveRequest();
      const requestId = makeRequestId('search');
      requestIdRef.current = requestId;
      loadingRef.current = true;
      setLoading(!append);
      setLoadingMore(append);
      setRequestError('');
      try {
        const next = await window.nyamiDesktop.content.search({
          keyword: normalized,
          page,
          requestId,
          ...getSearchOptions(),
        });
        if (requestIdRef.current !== requestId) {
          return;
        }
        setResult(current => {
          if (!append || !current) {
            return next;
          }
          const existing = new Set(current.items.map(item => item.bvid));
          return {
            ...next,
            items: [
              ...current.items,
              ...next.items.filter(item => !existing.has(item.bvid)),
            ],
          };
        });
      } catch (error) {
        if (requestIdRef.current !== requestId || isAbortError(error)) {
          return;
        }
        const message = error instanceof Error ? error.message : '搜索失败';
        setRequestError(message);
        onNotice('error', message);
      } finally {
        if (requestIdRef.current === requestId) {
          requestIdRef.current = null;
        }
        loadingRef.current = false;
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [activeQuery, cancelActiveRequest, getSearchOptions, onNotice],
  );

  useEffect(() => {
    setQuery(props.searchQuery);
    setActiveQuery(props.searchQuery.trim());
    setSearchRequested(Boolean(props.searchQuery.trim()));
  }, [props.searchQuery]);

  useEffect(() => {
    if (!searchRequested) {
      setResult(null);
      cancelActiveRequest();
      return;
    }
    const timer = window.setTimeout(() => void loadPage(1, false), 80);
    return () => {
      window.clearTimeout(timer);
      cancelActiveRequest();
      loadingRef.current = false;
      setLoading(false);
      setLoadingMore(false);
    };
  }, [
    activeQuery,
    cancelActiveRequest,
    getSearchOptions,
    loadPage,
    searchRevision,
    searchRequested,
  ]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !result?.hasMore) {
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting && !loadingRef.current) {
        void loadPage(result.page + 1, true);
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadPage, result]);

  useEffect(
    () => () => {
      cancelActiveRequest();
    },
    [cancelActiveRequest],
  );

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setSearchRequested(true);
    setSearchRevision(current => current + 1);
    setActiveQuery(query.trim());
  };

  /** 清除当前关键词并取消未完成的搜索请求。 */
  const clearSearch = (): void => {
    cancelActiveRequest();
    loadingRef.current = false;
    setQuery('');
    setActiveQuery('');
    setSearchRequested(false);
    setSearchRevision(current => current + 1);
    setResult(null);
    setLoading(false);
    setLoadingMore(false);
    setRequestError('');
  };

  const addSearchTag = (
    listMode: 'whitelist' | 'blacklist',
  ): void => {
    const input =
      listMode === 'whitelist' ? whitelistTagInput : blacklistTagInput;
    const tag = input.trim();
    if (!tag) {
      return;
    }
    setTagFilter(current => {
      const key = listMode === 'whitelist' ? 'whitelistTags' : 'blacklistTags';
      const tags = current[key];
      return tags.includes(tag)
        ? current
        : {...current, [key]: [...tags, tag]};
    });
    if (listMode === 'whitelist') {
      setWhitelistTagInput('');
    } else {
      setBlacklistTagInput('');
    }
  };

  const filteredItems = filterSearchVideosByTags(
    result?.items ?? [],
    tagFilter,
  );

  const sortOptions: SearchFilterPreferences['sort'][] = [
    '综合排序',
    '最多播放',
    '最新发布',
    '最多弹幕',
    '最多收藏',
  ];
  const dateOptions: SearchFilterPreferences['dateFilter'][] = [
    '全部日期',
    '最近一天',
    '最近一周',
    '最近半年',
  ];

  return (
    <div className="prototype-content prototype-search-page">
      <form
        className="prototype-toolbar prototype-search-toolbar"
        onSubmit={submit}>
        <div className="prototype-search-field-wrap">
          <input
            aria-label="搜索音乐"
            className="prototype-search-field"
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              setQuery(event.target.value)
            }
            placeholder="搜索标题、艺术家、专辑"
            type="search"
            value={query}
          />
          {query ? (
            <button
              aria-label="清除搜索关键词"
              className="prototype-search-clear"
              onClick={clearSearch}
              title="清除搜索关键词"
              type="button">
              <Icon name="x" size={15} />
            </button>
          ) : null}
        </div>
        <button
          className="prototype-button prototype-button-primary"
          type="submit">
          搜索
        </button>
        <button
          className="prototype-filter-more"
          onClick={() => setShowMoreFilters(current => !current)}
          type="button">
          更多筛选 <Icon name="chevron-down" size={14} />
        </button>
        <button
          aria-label={view === 'grid' ? '切换为列表视图' : '切换为网格视图'}
          className="prototype-button prototype-view-toggle"
          onClick={() => setView(current => (current === 'grid' ? 'list' : 'grid'))}
          title={view === 'grid' ? '切换为列表视图' : '切换为网格视图'}
          type="button">
          <Icon name={view === 'grid' ? 'list' : 'maximize'} size={16} />
        </button>
      </form>
      <section
        className={
          showMoreFilters
            ? 'prototype-search-filters is-open'
            : 'prototype-search-filters'
        }>
        <FilterRow label="排序">
          {sortOptions.map(item => (
            <button
              className={
                sort === item
                  ? 'prototype-filter-chip is-selected'
                  : 'prototype-filter-chip'
              }
              key={item}
              onClick={() => setSort(item)}
              type="button">
              {item}
            </button>
          ))}
        </FilterRow>
        <FilterRow label="日期">
          {dateOptions.map(item => (
            <button
              className={
                dateFilter === item
                  ? 'prototype-filter-chip is-selected'
                  : 'prototype-filter-chip'
              }
              key={item}
              onClick={() => setDateFilter(item)}
              type="button">
              {item}
            </button>
          ))}
          <label className="prototype-range-field">
            <span>开始日期</span>
            <input
              onChange={event => setStartDate(event.target.value)}
              type="date"
              value={startDate}
            />
          </label>
          <span>至</span>
          <label className="prototype-range-field">
            <span>结束日期</span>
            <input
              onChange={event => setEndDate(event.target.value)}
              type="date"
              value={endDate}
            />
          </label>
        </FilterRow>
        <FilterRow label="时长">
          <label className="prototype-duration-field">
            <span>最小时长（分钟）</span>
            <input
              min="0"
              onChange={event => setMinDuration(event.target.value)}
              placeholder="不限"
              type="number"
              value={minDuration}
            />
          </label>
          <span>至</span>
          <label className="prototype-duration-field">
            <span>最大时长（分钟）</span>
            <input
              min="0"
              onChange={event => setMaxDuration(event.target.value)}
              placeholder="不限"
              type="number"
              value={maxDuration}
            />
          </label>
        </FilterRow>
        <FilterRow label="标签">
          <div className="prototype-tag-filter-layout">
            <TagFilterSection
              input={whitelistTagInput}
              listMode="whitelist"
              mode={tagFilter.whitelistMode}
              onAdd={() => addSearchTag('whitelist')}
              onInput={setWhitelistTagInput}
              onModeChange={mode =>
                setTagFilter(current => ({...current, whitelistMode: mode}))
              }
              onRemove={tag =>
                setTagFilter(current => ({
                  ...current,
                  whitelistTags: current.whitelistTags.filter(
                    value => value !== tag,
                  ),
                }))
              }
              tags={tagFilter.whitelistTags}
            />
            <TagFilterSection
              input={blacklistTagInput}
              listMode="blacklist"
              onAdd={() => addSearchTag('blacklist')}
              onInput={setBlacklistTagInput}
              onRemove={tag =>
                setTagFilter(current => ({
                  ...current,
                  blacklistTags: current.blacklistTags.filter(
                    value => value !== tag,
                  ),
                }))
              }
              tags={tagFilter.blacklistTags}
            />
          </div>
        </FilterRow>
      </section>
      {requestError ? (
        <div className="prototype-error" role="alert">
          {requestError}
        </div>
      ) : null}
      <div
        className={
          view === 'list'
            ? 'prototype-result-grid is-list'
            : 'prototype-result-grid'
        }>
        {filteredItems.map((video, index) => (
          <TrackCard
            index={index + 1}
            key={video.bvid}
            onPlay={() =>
              props.onPlayVideos(
                filteredItems,
                false,
                {
                  kind: 'search',
                  keyword: activeQuery || DEFAULT_SEARCH_KEYWORD,
                  page: result?.page ?? 1,
                },
                index,
              )
            }
            onQueue={() => props.onAddVideo(video)}
            track={video}
          />
        ))}
      </div>
      <div className="prototype-search-sentinel" ref={sentinelRef} />
      {loadingMore ? (
        <div className="prototype-inline-loading" role="status">
          <span className="prototype-spinner" />
          正在加载更多
        </div>
      ) : null}
      {!filteredItems.length && !loading ? (
        <SearchEmptyState
          hasQuery={Boolean(activeQuery)}
          hasSearched={searchRequested}
          query={activeQuery}
        />
      ) : null}
      {loading && !result?.items.length ? (
        <SearchLoadingState />
      ) : null}
    </div>
  );
}

/** 搜索页的空状态，用图形和上下文文案区分未搜索与无结果。 */
function SearchEmptyState({
  hasQuery,
  hasSearched,
  query,
}: {
  hasQuery: boolean;
  hasSearched: boolean;
  query: string;
}): JSX.Element {
  return (
    <div className="prototype-search-empty" role="status">
      <svg
        aria-hidden="true"
        preserveAspectRatio="xMidYMid meet"
        viewBox="0 0 160 96">
        <path d="M21 70h118" />
        <path d="M38 58V35l17-12 17 12v23M72 58V29l17-14 17 14v29M106 58V40l17-10 13 10v18" />
        <circle cx="77" cy="70" r="7" />
        <path d="m82 75 8 8" />
      </svg>
      <strong>
        {!hasSearched
          ? '让声音先从一个关键词开始'
          : hasQuery
          ? `没有找到“${query}”`
          : '没有符合当前筛选条件的结果'}
      </strong>
      <span>
        {!hasSearched
          ? '输入歌名、UP 主或专辑名，开始探索 Bilibili'
          : hasQuery
          ? '换个关键词，或放宽筛选条件试试'
          : '调整排序、日期、时长或标签条件后重试'}
      </span>
    </div>
  );
}

/** 搜索请求等待期间展示居中的 NYAMI 轨道动画。 */
function SearchLoadingState(): JSX.Element {
  return (
    <div className="prototype-search-loading" role="status">
      <div className="prototype-search-loading-orbit" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>
      <strong>正在寻找声音</strong>
      <small>正在整理 Bilibili 搜索结果</small>
    </div>
  );
}

/** 渲染一组标签输入、匹配模式和已添加标签。 */
function TagFilterSection({
  input,
  listMode,
  mode,
  onAdd,
  onInput,
  onModeChange,
  onRemove,
  tags,
}: {
  input: string;
  listMode: 'whitelist' | 'blacklist';
  mode?: 'and' | 'or';
  onAdd: () => void;
  onInput: (value: string) => void;
  onModeChange?: (mode: 'and' | 'or') => void;
  onRemove: (tag: string) => void;
  tags: string[];
}): JSX.Element {
  const isWhitelist = listMode === 'whitelist';
  return (
    <section
      aria-label={isWhitelist ? '白名单标签' : '黑名单标签'}
      className={`prototype-tag-filter-section ${
        isWhitelist ? 'is-whitelist' : 'is-blacklist'
      }`}>
      <div className="prototype-tag-filter-section-head">
        <strong>{isWhitelist ? '白名单标签' : '黑名单标签'}</strong>
        <small>{isWhitelist ? '参与匹配' : '固定 And，全部命中才排除'}</small>
      </div>
      <div className="prototype-tag-filter-editor">
        <input
          aria-label={isWhitelist ? '添加白名单标签' : '添加黑名单标签'}
          onChange={event => onInput(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter') {
              event.preventDefault();
              onAdd();
            }
          }}
          placeholder="输入标签后回车"
          value={input}
        />
        <button className="prototype-filter-chip" onClick={onAdd} type="button">
          添加
        </button>
      </div>
      {isWhitelist && mode && onModeChange ? (
        <div
          aria-label="白名单匹配模式"
          className="prototype-mode-switch"
          role="group">
          <button
            className={mode === 'and' ? 'is-active' : ''}
            onClick={() => onModeChange('and')}
            type="button">
            And
          </button>
          <button
            className={mode === 'or' ? 'is-active' : ''}
            onClick={() => onModeChange('or')}
            type="button">
            Or
          </button>
        </div>
      ) : null}
      <div className="prototype-tag-filter-chips">
        {tags.map(tag => (
          <button
            aria-label={`移除${isWhitelist ? '白名单' : '黑名单'}标签 ${tag}`}
            className="prototype-filter-chip is-selected"
            key={tag}
            onClick={() => onRemove(tag)}
            type="button">
            {tag} ×
          </button>
        ))}
      </div>
    </section>
  );
}

/** 渲染与 B 站一致的三行筛选控制。 */
function FilterRow({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}): JSX.Element {
  return (
    <div className="prototype-filter-line">
      <span className="prototype-filter-label">{label}</span>
      <div className="prototype-filter-options">{children}</div>
    </div>
  );
}

export type PrototypeSelectOption = {
  value: string;
  label: string;
};

/** 绘制跨平台下拉菜单，避免使用系统原生弹出层破坏 NYAMI 视觉。 */
export function PrototypeSelect({
  ariaLabel,
  className,
  iconOnly = false,
  onChange,
  options,
  value,
}: {
  ariaLabel: string;
  className?: string;
  iconOnly?: boolean;
  onChange: (value: string) => void;
  options: PrototypeSelectOption[];
  value: string;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selected = options.find(option => option.value === value) ?? options[0];

  useEffect(() => {
    if (!open) {
      return;
    }
    const handlePointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  const selectOption = (next: string): void => {
    onChange(next);
    setOpen(false);
  };

  return (
    <div
      className={`prototype-select-menu ${open ? 'is-open' : ''} ${
        className ?? ''
      }`.trim()}
      ref={rootRef}>
      <button
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        className="prototype-select-trigger"
        onClick={() => setOpen(current => !current)}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            setOpen(false);
            return;
          }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const currentIndex = Math.max(
              0,
              options.findIndex(option => option.value === value),
            );
            const offset = event.key === 'ArrowDown' ? 1 : -1;
            const nextIndex =
              (currentIndex + offset + options.length) % options.length;
            selectOption(options[nextIndex].value);
          }
        }}
        type="button">
        {!iconOnly ? <span>{selected?.label ?? ''}</span> : null}
        {!iconOnly ? <Icon name="chevron-down" size={13} /> : null}
      </button>
      {open ? (
        <div className="prototype-select-options" role="listbox">
          {options.map(option => (
            <button
              aria-selected={option.value === value}
              className={
                option.value === value
                  ? 'prototype-select-option is-selected'
                  : 'prototype-select-option'
              }
              key={option.value}
              onClick={() => selectOption(option.value)}
              role="option"
              type="button">
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** 仅在真实同步运行时展示同步中，避免恢复旧状态造成误导。 */
function getDisplayedSyncStatus(
  status: FavoriteSourceSummary['syncStatus'],
  syncActive: boolean,
): FavoriteSourceSummary['syncStatus'] {
  if (!syncActive && (status === 'syncing' || status === 'running')) {
    return 'idle';
  }
  return status;
}

/** 音乐库页读取真实收藏夹，并提供导入范围与全局随机播放。 */
function DesignLibraryPage(props: PrototypePageProps): JSX.Element {
  const [sources, setSources] = useState<FavoriteSourceSummary[]>([]);
  const [visibleSourceKeys, setVisibleSourceKeys] = useState<string[]>([]);
  const [allFavoriteIndex, setAllFavoriteIndex] = useState<DesktopVideo[]>([]);
  const [favoriteIndex, setFavoriteIndex] = useState<DesktopVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const syncActive = refreshing || props.sync.state === 'running';

  const persistVisibleSourceKeys = (next: string[]): void => {
    setVisibleSourceKeys(next);
    setFavoriteIndex(filterVisibleFavoriteIndex(allFavoriteIndex, next));
    if (props.auth.uid) {
      try {
        window.localStorage.setItem(
          getImportedSourcesStorageKey(props.auth.uid),
          JSON.stringify(next),
        );
      } catch {
        // 仅持久化失败时保留本次会话选择。
      }
    }
  };

  useEffect(() => {
    if (!importOpen || !props.auth.loggedIn || !props.auth.uid) {
      return;
    }
    const requestId = makeRequestId('favorite-source-import');
    setImportLoading(true);
    void window.nyamiDesktop.content
      .getFavoriteSources({
        requestId,
        uid: props.auth.uid,
      })
      .then(nextSources => {
        setSources(nextSources);
      })
      .catch(error => {
        if (!isAbortError(error)) {
          props.onNotice(
            'info',
            error instanceof Error ? error.message : '收藏夹目录读取失败',
          );
        }
      })
      .finally(() => {
        setImportLoading(false);
        void window.nyamiDesktop.content.cancel({requestId});
      });
    return () => {
      void window.nyamiDesktop.content.cancel({requestId});
    };
  }, [importOpen, props.auth.loggedIn, props.auth.uid, props.onNotice]);

  useEffect(() => {
    if (!props.auth.loggedIn || !props.auth.uid) {
      setSources([]);
      setVisibleSourceKeys([]);
      setAllFavoriteIndex([]);
      setFavoriteIndex([]);
      setLoading(false);
      return;
    }
    let disposed = false;
    const uid = props.auth.uid;
    const sourcesRequestId = makeRequestId('favorite-sources');
    const indexRequestId = makeRequestId('favorite-index');
    let coverRequestId: string | null = null;
    setLoading(true);
    const loadSources = async (): Promise<FavoriteSourceSummary[]> => {
      const indexedSources =
        await window.nyamiDesktop.content.getFavoriteSources({
          requestId: sourcesRequestId,
          uid,
          localOnly: true,
        });
      if (indexedSources.length) {
        return indexedSources;
      }
      return window.nyamiDesktop.content.getFavoriteSources({
        requestId: sourcesRequestId,
        uid,
      });
    };
    void Promise.all([
      loadSources(),
      window.nyamiDesktop.content.getFavoriteIndex({
        requestId: indexRequestId,
        uid,
      }),
    ])
      .then(([nextSources, nextIndex]) => {
        if (disposed) {
          return;
        }
        const storageKey = getImportedSourcesStorageKey(uid);
        const storedRaw = window.localStorage.getItem(storageKey);
        let stored: string[] = [];
        if (storedRaw !== null) {
          try {
            const parsed: unknown = JSON.parse(storedRaw);
            stored = Array.isArray(parsed)
              ? parsed.filter(
                  (value): value is string => typeof value === 'string',
                )
              : [];
          } catch {
            stored = [];
          }
        }
        const nextVisibleKeys = storedRaw === null
          ? nextSources.map(source => source.sourceKey)
          : stored.filter(sourceKey =>
              nextSources.some(source => source.sourceKey === sourceKey),
            );
        setSources(nextSources);
        setVisibleSourceKeys(nextVisibleKeys);
        setAllFavoriteIndex(nextIndex);
        setFavoriteIndex(
          filterVisibleFavoriteIndex(nextIndex, nextVisibleKeys),
        );

        const sourceByKey = new Map(
          nextSources.map(source => [source.sourceKey, source]),
        );
        const coverKeys = nextVisibleKeys
          .map(sourceKey => sourceByKey.get(sourceKey))
          .filter(
            (source): source is FavoriteSourceSummary =>
              Boolean(source && !source.cover),
          )
          .slice(0, SOURCE_COVER_HYDRATION_LIMIT)
          .map(source => source.sourceKey);
        if (coverKeys.length) {
          coverRequestId = makeRequestId('favorite-source-covers');
          void window.nyamiDesktop.content
            .getFavoriteSources({
              requestId: coverRequestId,
              uid,
              sourceKeys: coverKeys,
              localOnly: true,
            })
            .then(hydratedSources => {
              if (disposed) {
                return;
              }
              const hydratedByKey = new Map(
                hydratedSources
                  .filter(source => Boolean(source.cover))
                  .map(source => [source.sourceKey, source.cover]),
              );
              if (!hydratedByKey.size) {
                return;
              }
              setSources(current =>
                current.map(source => ({
                  ...source,
                  cover: hydratedByKey.get(source.sourceKey) ?? source.cover,
                })),
              );
            })
            .catch(error => {
              if (!disposed && !isAbortError(error)) {
                props.onNotice(
                  'info',
                  '部分收藏夹封面暂时无法读取',
                );
              }
            })
            .finally(() => {
              if (coverRequestId) {
                void window.nyamiDesktop.content.cancel({
                  requestId: coverRequestId,
                });
              }
            });
        }
      })
      .catch(error => {
        if (!disposed) {
          props.onNotice(
            'error',
            error instanceof Error ? error.message : '收藏索引读取失败',
          );
          setSources([]);
          setVisibleSourceKeys([]);
          setAllFavoriteIndex([]);
          setFavoriteIndex([]);
        }
      })
      .finally(() => {
        if (!disposed) {
          setLoading(false);
        }
      });
    return () => {
      disposed = true;
      void window.nyamiDesktop.content.cancel({requestId: sourcesRequestId});
      void window.nyamiDesktop.content.cancel({requestId: indexRequestId});
      if (coverRequestId) {
        void window.nyamiDesktop.content.cancel({requestId: coverRequestId});
      }
    };
  }, [props.auth.loggedIn, props.auth.uid, props.onNotice]);

  const toggleImportedSource = (sourceKey: string): void => {
    const next = visibleSourceKeys.includes(sourceKey)
      ? visibleSourceKeys.filter(value => value !== sourceKey)
      : [...visibleSourceKeys, sourceKey];
    persistVisibleSourceKeys(next);
  };

  const allSourcesSelected =
    sources.length > 0 &&
    sources.every(source => visibleSourceKeys.includes(source.sourceKey));

  const refreshImportedSources = async (): Promise<void> => {
    if (!props.auth.uid || refreshing || !visibleSourceKeys.length) {
      return;
    }
    setRefreshing(true);
    const requestId = makeRequestId('refresh-favorite-sources');
    try {
      const nextSources = await window.nyamiDesktop.content.refreshFavoriteSources({
        requestId,
        uid: props.auth.uid,
        sourceKeys: visibleSourceKeys,
      });
      const refreshedIndex = await window.nyamiDesktop.content.getFavoriteIndex({
        requestId: makeRequestId('favorite-index-refresh-all'),
        uid: props.auth.uid,
      });
      setSources(current => {
        const refreshed = new Map(
          nextSources.map(source => [source.sourceKey, source]),
        );
        return current.map(source => refreshed.get(source.sourceKey) ?? source);
      });
      setAllFavoriteIndex(refreshedIndex);
      setFavoriteIndex(
        filterVisibleFavoriteIndex(refreshedIndex, visibleSourceKeys),
      );
      props.onNotice('success', '导入收藏夹已刷新');
    } catch (error) {
      props.onNotice(
        'error',
        error instanceof Error ? error.message : '导入收藏夹刷新失败',
      );
    } finally {
      setRefreshing(false);
      void window.nyamiDesktop.content.cancel({requestId});
    }
  };

  const importedTracks = dedupeVideos(favoriteIndex);
  const recentTracks = importedTracks
    .sort((left, right) => (right.favTime ?? 0) - (left.favTime ?? 0))
    .slice(0, 8);
  const syncNote = syncActive
    ? 'SYNCING / BILIBILI'
    : sources.some(source => source.syncStatus === 'success')
    ? 'SYNCED / LOCAL ARCHIVE'
    : 'NOT SYNCED / LOCAL ARCHIVE';
  const folderCards = filterVisibleFavoriteSources(sources, visibleSourceKeys).map(
    source => ({
      sourceKey: source.sourceKey,
      title: source.title,
      subtitle: `${source.kind === 'owned' ? 'Bilibili 收藏夹' : '导入来源'} · ${getSyncStatusLabel(
        getDisplayedSyncStatus(source.syncStatus, syncActive),
      )}`,
      count: source.mediaCount,
      cover: source.cover,
    }),
  );

  return (
    <div className="prototype-content">
      <section className="prototype-section prototype-library-section">
        <SectionHeading
          action={
            <div className="prototype-library-actions">
              <button
                className="prototype-button prototype-button-quiet"
                disabled={!props.auth.loggedIn || importLoading}
                onClick={() => setImportOpen(true)}
                type="button">
                <Icon name="folder" size={15} />
                导入收藏夹
              </button>
              <button
                aria-label="刷新导入收藏夹"
                className="prototype-button prototype-button-quiet prototype-refresh-button"
                disabled={refreshing || !visibleSourceKeys.length}
                onClick={() => void refreshImportedSources()}
                title="刷新导入收藏夹"
                type="button">
                <Icon className={refreshing ? 'spin' : undefined} name="refresh" size={15} />
                {refreshing ? '刷新中' : '刷新'}
              </button>
              <button
                className="prototype-button prototype-button-primary"
                disabled={!importedTracks.length}
                onClick={() => props.onPlayVideos(importedTracks, true, null, 0)}
                type="button">
                <Icon name="shuffle" size={15} />
                全局随机播放
              </button>
            </div>
          }
          title="你的收藏与合辑"
          note={syncNote}
        />
        {loading && !folderCards.length ? (
          <div className="prototype-loading-panel prototype-nyami-loader" role="status">
            <span className="prototype-loader-orbit" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <strong>正在读取收藏夹</strong>
            <small>索引状态会在读取完成后更新</small>
          </div>
        ) : null}
        {!loading && !folderCards.length ? (
          <div className="prototype-empty-state">
            {props.auth.loggedIn ? '还没有导入收藏夹' : '登录 Bilibili 后即可读取收藏夹'}
          </div>
        ) : null}
        <div className="prototype-card-grid">
          {folderCards.map(folder => (
            <button
              className="prototype-card prototype-folder-card"
              key={folder.sourceKey}
              onClick={() => {
                props.onSelectSource(folder.sourceKey);
                props.onRouteChange('folder-detail');
              }}
              type="button">
              <div className="prototype-cover">
                <SourceCover cover={folder.cover} title={folder.title} />
              </div>
              <div className="prototype-card-body">
                <h3>{folder.title}</h3>
                <div className="prototype-card-meta">{folder.subtitle}</div>
                <div className="prototype-card-actions">
                  <span className="prototype-meta">{folder.count} 首</span>
                  <span aria-hidden="true">→</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>
      {importOpen ? (
        <div
          className="prototype-modal-backdrop"
          onMouseDown={event => {
            if (event.target === event.currentTarget) {
              setImportOpen(false);
            }
          }}>
          <section
            aria-label="导入收藏夹"
            aria-modal="true"
            className="prototype-import-modal"
            role="dialog">
            <div className="prototype-modal-head">
              <div>
                <span className="prototype-meta">PLAYLIST SOURCES</span>
                <h2>导入收藏夹</h2>
              </div>
              <div className="prototype-modal-head-actions">
                <button
                  className="prototype-button prototype-button-quiet"
                  disabled={!sources.length}
                  onClick={() =>
                    persistVisibleSourceKeys(
                      allSourcesSelected
                        ? []
                        : sources.map(source => source.sourceKey),
                    )
                  }
                  type="button">
                  {allSourcesSelected ? '取消全选' : '全选'}
                </button>
                <button
                  aria-label="关闭导入收藏夹"
                  onClick={() => setImportOpen(false)}
                  type="button">
                  <Icon name="x" size={16} />
                </button>
              </div>
            </div>
            <div className="prototype-import-grid">
              {importLoading ? (
                <div className="prototype-empty-state">
                  正在读取收藏夹目录
                </div>
              ) : null}
              {sources.map(source => (
                <label className="prototype-import-option" key={source.sourceKey}>
                  <input
                    checked={visibleSourceKeys.includes(source.sourceKey)}
                    onChange={() => toggleImportedSource(source.sourceKey)}
                    type="checkbox"
                  />
                  <span>
                    <strong>{source.title}</strong>
                    <small>
                      {source.mediaCount.toLocaleString()} 首 ·{' '}
                      {getSyncStatusLabel(
                        getDisplayedSyncStatus(source.syncStatus, syncActive),
                      )}
                    </small>
                  </span>
                </label>
              ))}
            </div>
            <button
              className="prototype-button prototype-button-primary"
              onClick={() => setImportOpen(false)}
              type="button">
              完成（{importedTracks.length} 首）
            </button>
          </section>
        </div>
      ) : null}
      <section className="prototype-section">
        <SectionHeading title="最近添加" note="LAST 30 DAYS" />
        <TrackList
          items={recentTracks}
          onPlay={(_video, index) =>
            props.onPlayVideos(recentTracks, false, null, index)
          }
          currentTrackId={props.playback.trackId}
        />
      </section>
      {!props.auth.loggedIn ? (
        <button
          className="prototype-inline-link"
          onClick={props.onOpenLogin}
          type="button">
          登录 Bilibili 以读取真实收藏夹
        </button>
      ) : null}
    </div>
  );
}

/** 收藏夹详情页复用统一曲目列表和实际播放队列。 */
function FolderDetailPage(props: PrototypePageProps): JSX.Element {
  const {onNotice} = props;
  const [tracks, setTracks] = useState<DesktopVideo[]>([]);
  const [description, setDescription] = useState('');
  const [folderTitle, setFolderTitle] = useState('');
  const [folderCover, setFolderCover] = useState('');
  const [sourceKind, setSourceKind] = useState<FavoriteSourceSummary['kind']>('owned');
  const [loading, setLoading] = useState(false);
  const sourceKey =
    props.selectedSourceKey ??
    (props.selectedFolderId !== null
      ? `ownedFavorite:${props.selectedFolderId}`
      : null);

  useEffect(() => {
    if (!sourceKey || !props.auth.loggedIn || !props.auth.uid) {
      setTracks([]);
      setDescription('');
      setFolderTitle('');
      setFolderCover('');
      setLoading(false);
      return;
    }
    let disposed = false;
    const summaryRequestId = makeRequestId(`source-summary-${sourceKey}`);
    const videosRequestId = makeRequestId(`source-videos-${sourceKey}`);
    setLoading(true);
    setTracks([]);
    setDescription('');
    setFolderTitle('');
    setFolderCover('');
    const loadSourceVideos = async (): Promise<DesktopVideo[]> => {
      const items: DesktopVideo[] = [];
      let page = 1;
      while (page <= 1000) {
        const next = await window.nyamiDesktop.content.getFavoriteSourceVideos({
          requestId: videosRequestId,
          uid: props.auth.uid as string,
          sourceKey,
          page,
          localOnly: true,
        });
        items.push(...next.items);
        if (!next.hasMore || !next.items.length) {
          break;
        }
        page += 1;
      }
      return dedupeVideos(items);
    };
    const summaryPromise = window.nyamiDesktop.content.getFavoriteSources({
      requestId: summaryRequestId,
      uid: props.auth.uid,
      sourceKeys: [sourceKey],
      localOnly: true,
    });
    const videosPromise = loadSourceVideos();
    void Promise.allSettled([summaryPromise, videosPromise])
      .then(([summaryResult, videosResult]) => {
        if (disposed) {
          return;
        }
        if (summaryResult.status === 'fulfilled') {
          const summary = summaryResult.value[0];
          setDescription(summary?.description ?? '');
          setFolderTitle(summary?.title ?? '');
          setFolderCover(summary?.cover ?? '');
          setSourceKind(summary?.kind ?? 'owned');
        } else if (!isAbortError(summaryResult.reason)) {
          onNotice('info', '收藏夹摘要暂时无法读取');
        }
        if (videosResult.status === 'fulfilled') {
          setTracks(videosResult.value);
          return;
        }
        if (!isAbortError(videosResult.reason)) {
          const message =
            videosResult.reason instanceof Error
              ? videosResult.reason.message
              : '收藏夹歌曲读取失败';
          onNotice('error', message);
        }
        setTracks([]);
      })
      .finally(() => {
        if (!disposed) {
          setLoading(false);
        }
      });
    return () => {
      disposed = true;
      void window.nyamiDesktop.content.cancel({requestId: summaryRequestId});
      void window.nyamiDesktop.content.cancel({requestId: videosRequestId});
    };
  }, [onNotice, props.auth.loggedIn, props.auth.uid, sourceKey]);

  const cover = tracks[0]?.cover || folderCover || coverSummerUrl;
  const totalDuration = tracks.reduce((sum, track) => sum + track.duration, 0);
  const playSource = (shuffle: boolean, startIndex = 0): void => {
    if (!sourceKey) {
      return;
    }
    props.onPlayVideos(
      tracks,
      shuffle,
      {kind: 'favorite', sourceKey},
      startIndex,
    );
  };
  return (
    <div className="prototype-content">
      <section className="prototype-detail-head">
        <div className="prototype-detail-cover">
          <SourceCover cover={cover} title={folderTitle || '收藏夹'} />
        </div>
        <div className="prototype-detail-copy">
          <div className="prototype-meta">
            {sourceKind === 'owned' ? 'COLLECTION / OWNED' : 'COLLECTION / IMPORTED'}
          </div>
          <h2>{folderTitle || '选择收藏夹'}</h2>
          <p>{description || '这里展示当前收藏夹中已同步的视频内容'}</p>
          <div className="prototype-actions">
            <button
              className="prototype-button prototype-button-primary"
              disabled={!tracks.length}
              onClick={() => playSource(false)}
              type="button">
              播放全部
            </button>
            <button
              className="prototype-button prototype-button-quiet"
              disabled={!tracks.length}
              onClick={() => playSource(true)}
              type="button">
              随机播放
            </button>
          </div>
        </div>
        <div className="prototype-stats">
          <div>
            <strong>{loading ? '…' : tracks.length}</strong>
            <span>TRACKS</span>
          </div>
          <div>
            <strong>{Math.round(totalDuration / 60)} min</strong>
            <span>LISTENING TIME</span>
          </div>
          <div>
            <strong>
              {tracks[0]
                ? formatYear(tracks[0].favTime ?? tracks[0].pubtime)
                : '—'}
            </strong>
            <span>UPDATED</span>
          </div>
        </div>
      </section>
      <TrackList
        items={tracks}
        onPlay={(video, index) => {
          const startIndex = tracks.findIndex(item => item.bvid === video.bvid);
          playSource(false, startIndex >= 0 ? startIndex : index);
        }}
        currentTrackId={props.playback.trackId}
      />
      {loading ? (
        <div className="prototype-loading-panel prototype-nyami-loader" role="status">
          <span className="prototype-loader-orbit" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <strong>正在读取收藏夹内容</strong>
        </div>
      ) : null}
      {!loading && !tracks.length ? (
        <div className="prototype-empty-state">没有读取到该收藏夹的视频</div>
      ) : null}
    </div>
  );
}

/** 声音实验室采用真实桌面音频设置，同时保留原型的频谱布局。 */
function SoundLabPage(props: PrototypePageProps): JSX.Element {
  const audio = props.settings?.audio ?? DEFAULT_DESKTOP_AUDIO_SETTINGS;
  const gains =
    audio.graphicGains.length === EQ_FREQUENCIES.length
      ? audio.graphicGains
      : EQ_FREQUENCIES.map(() => 0);
  const updateAudio = (patch: Partial<DesktopAudioSettings>): void => {
    props.onUpdateSettings({audio: patch});
  };
  const changedBands = gains.filter(value => value !== 0).length;
  const professional = audio.mode === 'parametric';
  const applyPreset = (
    preset: (typeof DESKTOP_GRAPHIC_PRESETS)[number],
  ): void => {
    updateAudio({
      graphicPreset: preset.id,
      graphicGains: [...preset.gains],
      mode: 'graphic',
    });
  };
  return (
    <div className="prototype-content">
      <div className="prototype-toolbar prototype-lab-toolbar">
        <span className="prototype-meta">GRAPHIC EQ / PEQ / LIMITER</span>
        <div
          className="prototype-mode-switch"
          role="group"
          aria-label="EQ 版本">
          <button
            className={!professional ? 'is-active' : ''}
            onClick={() => updateAudio({mode: 'graphic'})}
            type="button">
            标准版
          </button>
          <button
            className={professional ? 'is-active' : ''}
            onClick={() => updateAudio({mode: 'parametric'})}
            type="button">
            专业版
          </button>
        </div>
        <button
          className="prototype-button prototype-button-quiet"
          onClick={() =>
            updateAudio({
              graphicGains: EQ_FREQUENCIES.map(() => 0),
              graphicPreset: 'flat',
            })
          }
          type="button">
          重置参数
        </button>
        <button
          className="prototype-button prototype-button-primary"
          onClick={() => props.onNotice('success', 'EQ 预设已保存到桌面设置')}
          type="button">
          保存预设
        </button>
      </div>
      <section className="prototype-lab-layout">
        <div className="prototype-chart-panel">
          <SectionHeading
            title="实时频谱"
            note={
              changedBands ? `${changedBands} BANDS / CUSTOM` : 'FLAT / 0.0 dB'
            }
          />
          <SpectrumGraph
            isPlaying={props.playback.state === 'playing' && audio.spectrumEnabled}
            values={props.spectrum}
          />
          {professional ? (
            <div className="prototype-peq-grid">
              {audio.peqBands.map((band, index) => (
                <div
                  className="prototype-peq-band"
                  key={`${band.frequency}-${index}`}>
                  <label className="prototype-peq-enabled">
                    <input
                      aria-label={`启用 PEQ ${index + 1}`}
                      checked={band.enabled}
                      onChange={event => {
                        const next = audio.peqBands.map((item, itemIndex) =>
                          itemIndex === index
                            ? {...item, enabled: event.target.checked}
                            : item,
                        );
                        updateAudio({peqBands: next});
                      }}
                      type="checkbox"
                    />
                    <span>PEQ {index + 1}</span>
                  </label>
                  <label>
                    <span>滤波器类型</span>
                    <PrototypeSelect
                      ariaLabel={`PEQ ${index + 1} 滤波器类型`}
                      className="audio-settings-select"
                      onChange={value => {
                        const next = audio.peqBands.map((item, itemIndex) =>
                          itemIndex === index
                            ? {
                                ...item,
                                type: value as DesktopPeqFilterType,
                              }
                            : item,
                        );
                        updateAudio({peqBands: next});
                      }}
                      options={[
                        {value: 'Peak', label: '峰值 · Peak'},
                        {value: 'LowShelf', label: '低频搁架'},
                        {value: 'HighShelf', label: '高频搁架'},
                        {value: 'LowPass', label: '低通'},
                        {value: 'HighPass', label: '高通'},
                        {value: 'Notch', label: '陷波'},
                        {value: 'BandPass', label: '带通'},
                      ]}
                      value={band.type}
                    />
                  </label>
                  <label>
                    <span>频率</span>
                    <input
                      aria-label={`PEQ ${index + 1} 频率`}
                      max="20000"
                      min="20"
                      onChange={event => {
                        const next = audio.peqBands.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, frequency: Number(event.target.value) }
                            : item,
                        );
                        updateAudio({peqBands: next});
                      }}
                      type="number"
                      value={band.frequency}
                    />
                  </label>
                  <label>
                    <span>增益</span>
                    <input
                      aria-label={`PEQ ${index + 1} 增益`}
                      max="18"
                      min="-18"
                      onChange={event => {
                        const next = audio.peqBands.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, gain: Number(event.target.value) }
                            : item,
                        );
                        updateAudio({peqBands: next});
                      }}
                      step="0.5"
                      type="number"
                      value={band.gain}
                    />
                  </label>
                  <label>
                    <span>Q</span>
                    <input
                      aria-label={`PEQ ${index + 1} Q 值`}
                      max="20"
                      min="0.1"
                      onChange={event => {
                        const next = audio.peqBands.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, q: Number(event.target.value) }
                            : item,
                        );
                        updateAudio({peqBands: next});
                      }}
                      step="0.1"
                      type="number"
                      value={band.q}
                    />
                  </label>
                </div>
              ))}
            </div>
          ) : (
            <div className="prototype-eq-grid">
              {EQ_FREQUENCIES.map((frequency, index) => (
                <label className="prototype-eq-band" key={frequency}>
                  <input
                    aria-label={`${frequency} Hz 增益`}
                    max="12"
                    min="-12"
                    onChange={event => {
                      const next = [...gains];
                      next[index] = Number(event.target.value);
                      updateAudio({
                        graphicPreset: 'custom',
                        graphicGains: next,
                      });
                    }}
                    step="0.5"
                    type="range"
                    value={gains[index]}
                  />
                  <output>{formatGain(gains[index])}</output>
                  <span>
                    {frequency >= 1000 ? `${frequency / 1000}k` : frequency}
                  </span>
                </label>
              ))}
            </div>
          )}
          <div className="prototype-preset-list">
            <span className="prototype-meta">ANDROID PRESETS</span>
            <div>
              {DESKTOP_GRAPHIC_PRESETS.map(preset => (
                <div className="prototype-preset-item" key={preset.id}>
                  <button
                    className={
                      audio.graphicPreset === preset.id ? 'is-active' : ''
                    }
                    onClick={() => applyPreset(preset)}
                    type="button">
                    {preset.label}
                  </button>
                  <small>{preset.description}</small>
                </div>
              ))}
            </div>
          </div>
        </div>
        <aside className="prototype-control-panel">
          <h3>动态控制</h3>
          <SettingSwitch
            checked={audio.limiterEnabled}
            label="Limiter"
            onChange={value => updateAudio({limiterEnabled: value})}
            subtitle="峰值保护"
          />
          <SettingSwitch
            checked={audio.mode === 'parametric'}
            label="PEQ"
            onChange={value =>
              updateAudio({mode: value ? 'parametric' : 'graphic'})
            }
            subtitle="参数均衡"
          />
          <SettingSwitch
            checked={audio.spectrumEnabled}
            label="实时频谱"
            onChange={value => updateAudio({spectrumEnabled: value})}
            subtitle="视觉反馈"
          />
          <label className="prototype-setting-row">
            <span>
              <strong>输出增益</strong>
              <small>安全范围 -6 dB</small>
            </span>
            <input
              aria-label="输出增益"
              max="6"
              min="-6"
              type="range"
              defaultValue="0"
            />
          </label>
        </aside>
      </section>
    </div>
  );
}

type ImmersiveProps = Pick<PrototypePageProps,
  | 'playback' | 'spectrum' | 'audioElementRef'
  | 'onPlay' | 'onPause' | 'onPrevious' | 'onNext' | 'onSeek' | 'onVolume'
  | 'onModeChange' | 'onSelectTrack' | 'onRemoveTrack' | 'onQueueReachEnd'
> & {onExit: () => void};

const CONTROLS_IDLE_MS = 2100;
const HIDE_TRACK_INFO_KEY = 'nyami.immersive.hideTrackInfo';

/** 从现有播放器读取队列、封面与频谱，打开极光冰湖时沿用原音频元素。 */
export function PrototypeImmersivePage(props: ImmersiveProps): JSX.Element {
  const {playback, onPrevious, onNext, onPause, onPlay, onExit} = props;
  const [queuePhase, setQueuePhase] = useState<'closed' | 'open' | 'closing'>('closed');
  const queueOpen = queuePhase === 'open';
  const [controls, setControls] = useState(true);
  const player = useRef<HTMLElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const fullscreenLabel = fullscreen ? '退出全屏' : '进入全屏';

  useEffect(() => {
    /** 系统退出全屏时同步按钮，避免图标和窗口状态脱节。 */
    function syncFullscreen(): void {
      setFullscreen(document.fullscreenElement === player.current);
    }
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  /** 只让沉浸播放区域全屏，移除该区域时浏览器会自动恢复窗口。 */
  async function toggleFullscreen(): Promise<void> {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await player.current?.requestFullscreen();
  }
  const [showInfo, setShowInfo] = useState(() => localStorage.getItem(HIDE_TRACK_INFO_KEY) !== 'true');

  /** 同步切换标题与作者，并保留本机下次进入时的选择。 */
  function toggleInfo(): void {
    localStorage.setItem(HIDE_TRACK_INFO_KEY, String(showInfo));
    setShowInfo(!showInfo);
  }
  const [seek, setSeek] = useState<number | null>(null);
  const timer = useRef(0);
  const queueButton = useRef<HTMLButtonElement>(null);
  const playing = playback.state === 'playing';
  const toggle = playing ? onPause : onPlay;
  const title = playback.trackTitle || (playback.trackId ? '正在载入' : '暂无播放');

  /** 鼠标停止移动后收起控件，键盘焦点、悬停和拖动由 CSS 独立保持。 */
  const reveal = useCallback((): void => {
    setControls(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setControls(false), CONTROLS_IDLE_MS);
  }, []);

  useEffect(() => {
    reveal();
    return () => window.clearTimeout(timer.current);
  }, [reveal]);

  useEffect(() => {
    setQueuePhase(phase => phase === 'open' ? 'closing' : phase);
    setSeek(null);
  }, [playback.trackId]);

  useEffect(() => {
    if (queueOpen) {
      document.querySelector<HTMLButtonElement>('.prototype-queue-head-actions button')?.focus();
    }
  }, [queueOpen]);

  /** 关闭侧栏后把焦点送回原按钮，键盘用户不必重新遍历控制区。 */
  const closeQueue = useCallback((): void => {
    setQueuePhase('closing');
    queueButton.current?.focus();
    reveal();
  }, [reveal]);

  useEffect(() => {
    /** 处理播放与退出；保留原生按钮和滑块的键盘语义。 */
    function handleKey(event: KeyboardEvent): void {
      if (event.defaultPrevented || event.altKey || event.metaKey) return;
      if (event.key === 'Escape') {
        if (queueOpen) closeQueue();
        else if (document.fullscreenElement) void document.exitFullscreen();
        else onExit();
        return;
      }
      if (queueOpen || event.target instanceof HTMLInputElement) return;
      if (event.code === 'Space') {
        if (event.target instanceof HTMLButtonElement && event.target.matches(':focus-visible')) return;
        event.preventDefault();
        if (!event.repeat && playback.trackId) toggle();
      } else if (event.key === 'ArrowLeft') onPrevious();
      else if (event.key === 'ArrowRight') onNext();
      else return;
      reveal();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [closeQueue, onNext, onPrevious, onExit, playback.trackId, queueOpen, reveal, toggle]);

  return (
    <main ref={player} className="vinyl-player" data-theme={scene.id}
      data-shown={controls || queueOpen}
      style={{'--vinyl-tint': scene.tint} as CSSProperties}
      onPointerMove={reveal} onPointerDown={reveal}>
      <VinylStage scene={scene} playing={playing} bins={props.spectrum} artwork={playback.artwork} />
      <header className="vinyl-heading">
        <span className="vinyl-brand">NYAMI</span>
        <div className="vinyl-actions vinyl-reveal">
          <button type="button" role="switch" aria-checked={showInfo} aria-label="显示标题和作者"
            title={showInfo ? '隐藏标题和作者' : '显示标题和作者'} onClick={toggleInfo}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <path d="M2 12Q12 -2 22 12Q12 26 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {!showInfo && <path d="M4 3L20 21" />}
            </svg>
          </button>
          <button type="button" aria-label={fullscreenLabel} title={fullscreenLabel} onClick={toggleFullscreen}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={fullscreen
                ? 'M3 8h5V3 M16 3v5h5 M21 16h-5v5 M8 21v-5H3'
                : 'M3 8V3h5 M16 3h5v5 M21 16v5h-5 M8 21H3v-5'} />
            </svg>
          </button>
          <button type="button" aria-label="返回上一页" title="退出沉浸播放 · Esc" onClick={onExit}>
            <Icon name="chevron-down" size={20} />
          </button>
        </div>
      </header>
      <section className="vinyl-copy" key={playback.trackId} aria-live="polite">
        {showInfo && <>
          <h1 title={title} data-long={title.length > 12}>{title}</h1>
          <p title={playback.trackArtist ?? undefined}>{playback.trackArtist}</p>
        </>}
        {playback.state === 'loading' && <small>缓冲中…</small>}
        {playback.state === 'error' && <small role="alert">{playback.error}</small>}
      </section>
      <footer className="vinyl-reveal vinyl-footer">
        <div className="vinyl-transport">
          <button type="button" aria-label="上一首" onClick={onPrevious} disabled={!playback.queueLength}>
            <Icon name="arrow-left" size={17} />
          </button>
          <button type="button" aria-label={playing ? '暂停' : '播放'} onClick={toggle} disabled={!playback.trackId}>
            <Icon name={playing ? 'pause' : 'play'} size={16} />
          </button>
          <button type="button" aria-label="下一首" onClick={onNext} disabled={!playback.queueLength}>
            <Icon name="arrow-right" size={17} />
          </button>
          <div className="vinyl-time" onPointerLeave={() => setSeek(null)} onBlur={() => setSeek(null)}>
            <SmoothProgressInput ariaLabel="播放进度" audioElementRef={props.audioElementRef}
              playback={playback} onSeek={position => {
                setSeek(position);
                props.onSeek(position);
              }} />
            <output>{formatDuration(seek ?? playback.position)} / {formatDuration(playback.duration)}</output>
          </div>
        </div>
        <div className="vinyl-tools">
          <label>
            <Icon name="volume" size={15} />
            <input type="range" aria-label="音量" min="0" max="1" step="0.01" value={playback.volume}
              style={{'--volume': playback.volume} as CSSProperties}
              onChange={event => props.onVolume(Number(event.target.value))} />
          </label>
          <button type="button" aria-label="随机播放" aria-pressed={playback.mode === 'shuffle'}
            onClick={() => props.onModeChange(playback.mode === 'shuffle' ? 'sequential' : 'shuffle')}>
            <Icon name={playback.mode === 'shuffle' ? 'shuffle' : 'repeat'} size={16} />
          </button>
          <button type="button" aria-label="打开播放队列" aria-expanded={queueOpen}
            ref={queueButton} onClick={() => setQueuePhase('open')}>
            <Icon name="list" size={18} />
          </button>
        </div>
      </footer>
      {queuePhase !== 'closed' && (
        <PrototypeQueueDrawer closing={!queueOpen} onExited={() => setQueuePhase('closed')}
          onClose={closeQueue} onQueueReachEnd={props.onQueueReachEnd}
          onRemoveTrack={props.onRemoveTrack} onSelectTrack={props.onSelectTrack} playback={playback} />
      )}
    </main>
  );
}

/** 将现有播放器队列绘制为沉浸式页面可复用的侧栏抽屉。 */
export function PrototypeQueueDrawer({
  closing,
  onExited,
  onClose,
  onQueueReachEnd,
  onRemoveTrack,
  onSelectTrack,
  playback,
}: {
  closing: boolean;
  onExited: () => void;
  onClose?: () => void;
  onQueueReachEnd?: () => void;
  onRemoveTrack: (trackId: string) => void;
  onSelectTrack: (trackId: string) => void;
  playback: PlaybackSnapshot;
}): JSX.Element {
  return (
    <div
      className="prototype-queue-overlay"
      data-closing={closing}
      aria-hidden={closing}
      onAnimationEnd={event => {
        // 仅遮罩退场结束时卸载，忽略子元素冒泡的动画事件。
        if (closing && event.target === event.currentTarget) onExited();
      }}
      onMouseDown={event => {
        if (event.target === event.currentTarget) {
          onClose?.();
        }
      }}>
      <aside
        className="prototype-queue-drawer"
        onScroll={event => {
          const target = event.currentTarget;
          if (
            target.scrollTop + target.clientHeight >=
            target.scrollHeight - 96
          ) {
            onQueueReachEnd?.();
          }
        }}>
        <div className="prototype-queue-head">
          <div>
            <div className="prototype-meta">NOW / QUEUE</div>
            <h2>播放队列</h2>
          </div>
          <div className="prototype-queue-head-actions">
            <span>{playback.queueLength} 首</span>
            {onClose ? (
              <button aria-label="关闭播放队列" onClick={onClose} type="button">
                <Icon name="x" size={15} />
              </button>
            ) : null}
          </div>
        </div>
        <div className="prototype-queue-list">
          {playback.queue.map((item, index) => (
            <div
              className={
                item.id === playback.trackId
                  ? 'prototype-queue-item is-current'
                  : 'prototype-queue-item'
              }
              key={item.id}>
              <span>{String(index + 1).padStart(2, '0')}</span>
              <button
                aria-current={
                  item.id === playback.trackId ? 'true' : undefined
                }
                onClick={() => onSelectTrack(item.id)}
                type="button">
                <strong>{item.title}</strong>
                <small>{item.artist}</small>
              </button>
              <button
                aria-label={`移除 ${item.title}`}
                onClick={() => onRemoveTrack(item.id)}
                type="button">
                <Icon name="x" size={14} />
              </button>
            </div>
          ))}
          {!playback.queue.length ? (
            <div className="prototype-empty-state">队列为空</div>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

function SectionHeading({
  action,
  title,
  note,
}: {
  action?: React.ReactNode;
  title: string;
  note: string;
}): JSX.Element {
  return (
    <div className="prototype-section-head">
      <h2>{title}</h2>
      <div className="prototype-section-head-meta">
        <span>{note}</span>
        {action}
      </div>
    </div>
  );
}

/** 渲染收藏夹封面，并在远端图片失效时保留可辨识的本地占位。 */
function SourceCover({
  cover,
  title,
}: {
  cover: string;
  title: string;
}): JSX.Element {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [cover]);
  const initials = title.trim().slice(0, 2) || 'NY';
  const hue = Array.from(title).reduce(
    (total, character) => total + character.charCodeAt(0),
    0,
  ) % 360;
  return (
    <>
      {cover && !failed ? (
        <img
          alt={`${title}封面`}
          onError={() => setFailed(true)}
          src={cover}
        />
      ) : (
        <span
          aria-label={`${title}封面占位`}
          className="prototype-source-cover-placeholder"
          style={{'--source-cover-hue': hue} as CSSProperties}>
          {initials}
        </span>
      )}
    </>
  );
}

function TrackCard({
  index,
  onPlay,
  onQueue,
  track,
}: {
  index: number;
  onPlay: () => void;
  onQueue: () => void;
  track: DesktopVideo;
}): JSX.Element {
  return (
    <article className="prototype-card">
      <div className="prototype-cover">
        <img alt={`${track.title}封面`} src={track.cover || coverSummerUrl} />
        <span className="prototype-card-index">
          {formatYear(track.pubtime)} / {track.tags[0] ?? 'Archive'}
        </span>
      </div>
      <div className="prototype-card-body">
        <h3>{track.title}</h3>
        <div className="prototype-card-meta">
          {track.author} · {track.tags[0] ?? 'Music'}
        </div>
        <div className="prototype-card-actions">
          <button
            aria-label={`播放 ${track.title}`}
            onClick={onPlay}
            type="button">
            <Icon name="play" size={14} />
          </button>
          <button
            aria-label={`加入 ${track.title} 到队列`}
            onClick={onQueue}
            type="button">
            <Icon name="plus" size={14} />
          </button>
          <span className="prototype-meta">
            {formatDuration(track.duration)}
          </span>
        </div>
      </div>
      <span className="sr-only">第 {index} 首</span>
    </article>
  );
}

function TrackList({
  currentTrackId,
  items,
  onPlay,
}: {
  currentTrackId: string | null;
  items: DesktopVideo[];
  onPlay: (video: DesktopVideo, index: number) => void;
}): JSX.Element {
  return (
    <div className="prototype-track-list">
      {items.map((track, index) => (
        <div
          className={
            track.bvid === currentTrackId
              ? 'prototype-track-row is-current'
              : 'prototype-track-row'
          }
          key={track.bvid}
          onClick={() => onPlay(track, index)}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              onPlay(track, index);
            }
          }}
          role="button"
          tabIndex={0}>
          <span>{String(index + 1).padStart(2, '0')}</span>
          <div>
            <strong>{track.title}</strong>
            <small>
              {track.author} · {track.tags[0] ?? 'Music'}
            </small>
          </div>
          <span>{track.tags[0] ?? 'Archive'}</span>
          <span>{formatDuration(track.duration)}</span>
          <span
            aria-hidden="true"
            className="prototype-track-play-indicator">
            <Icon name="play" size={14} />
          </span>
        </div>
      ))}
    </div>
  );
}

function SettingSwitch({
  checked,
  label,
  onChange,
  subtitle,
}: {
  checked: boolean;
  label: string;
  onChange: (value: boolean) => void;
  subtitle: string;
}): JSX.Element {
  return (
    <div className="prototype-setting-row">
      <span>
        <strong>{label}</strong>
        <small>{subtitle}</small>
      </span>
      <button
        aria-pressed={checked}
        className={checked ? 'prototype-switch is-on' : 'prototype-switch'}
        onClick={() => onChange(!checked)}
        type="button"
      />
    </div>
  );
}

/** 按视频 ID 去重，保证今日精选和近期播放不会重复渲染。 */
function dedupeVideos(videos: DesktopVideo[]): DesktopVideo[] {
  const seen = new Set<string>();
  return videos.filter(video => {
    if (seen.has(video.bvid)) {
      return false;
    }
    seen.add(video.bvid);
    return true;
  });
}

/** 复制并随机打散候选视频，避免刷新时始终保持同一顺序。 */
function shuffleVideos(videos: DesktopVideo[]): DesktopVideo[] {
  const next = [...videos];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const target = Math.floor(Math.random() * (index + 1));
    [next[index], next[target]] = [next[target], next[index]];
  }
  return next;
}

function SpectrumGraph({
  isPlaying,
  values,
}: {
  isPlaying: boolean;
  values: number[];
}): JSX.Element {
  const points = isPlaying && values.length
    ? values
        .slice(0, 12)
        .map((value, index) => `${index * 60},${180 - Math.round(value * 120)}`)
        .join(' ')
    : '0,100 720,100';
  return (
    <svg
      aria-label="实时频谱曲线"
      className="prototype-spectrum"
      preserveAspectRatio="none"
      role="img"
      viewBox="0 0 720 220">
      <g stroke="var(--prototype-line)" strokeWidth="1">
        <line x1="0" x2="720" y1="40" y2="40" />
        <line x1="0" x2="720" y1="100" y2="100" />
        <line x1="0" x2="720" y1="160" y2="160" />
      </g>
      <polyline
        fill="none"
        points={points}
        stroke="var(--prototype-accent)"
        strokeWidth="3"
      />
    </svg>
  );
}

function toDesktopVideo(track: PrototypeTrack): DesktopVideo {
  return {
    aid: Number(track.id.replace(/\D/g, '').slice(0, 8)) || undefined,
    author: track.artist,
    authorId: 0,
    bvid: track.id,
    cover: track.cover,
    duration: track.duration,
    pubtime: new Date(`${track.year}-08-18T00:00:00Z`).getTime() / 1000,
    tags: [track.genre],
    title: track.title,
    source: 'popular',
  };
}

function formatDuration(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(
    safe % 60,
  ).padStart(2, '0')}`;
}

/** 格式化 EQ 增益，始终显示方向和一位小数。 */
function formatGain(value: number): string {
  return `${value > 0 ? '+' : ''}${value.toFixed(1)} dB`;
}

function formatYear(value: number): string {
  if (!value) {
    return '2024.08.18';
  }
  return new Date(value * 1000).toISOString().slice(0, 10).replaceAll('-', '.');
}

function makeRequestId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 判断内容请求是否因页面切换或刷新而主动取消。 */
function isAbortError(error: unknown): boolean {
  return (
    (error instanceof Error && error.name === 'AbortError') ||
    (error instanceof Error && error.message.includes('请求已取消'))
  );
}
