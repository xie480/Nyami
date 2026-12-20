import {config} from '../config';
import {
  AuthRequiredError,
  NetworkError,
  RateLimitError,
  ResourceUnavailableError,
} from '../core/errors';
import {
  getVideoTagCacheEntries,
  getVideoTagCacheRevision,
  upsertVideoTagCacheBatch,
} from '../db/operations';
import {biliApi} from './biliApi';
import {
  normalizeRecommendationTitleKey as normalizeSharedRecommendationTitleKey,
} from '../../packages/core/src/recommendation/filters';
import LoggerService from './LoggerService';
import {trimSearchVideo, trimVideoTags} from './transformers';
import {useAuthStore} from '../store/authStore';
import {useSettingsStore} from '../store/settingsStore';
import {useTagBackfillStore} from '../store/tagBackfillStore';
import {
  beginBackgroundSyncNotification,
  finishBackgroundSyncNotification,
  updateBackgroundSyncNotification,
} from './backgroundSyncNotification';
import {
  forEachInYieldingBatches,
  UI_FRIENDLY_BATCH_SIZE,
} from '../utils/yielding';
import type {
  FavoriteVideo,
  TagProfile,
  TagPreference,
  TagRecommendation,
  VideoTag,
  VideoTagCacheEntry,
} from '../types/domain';

export interface TagBackfillProgress {
  totalVideoCount: number;
  completedVideoCount: number;
  successfulVideoCount: number;
  emptyVideoCount: number;
  failedVideoCount: number;
  paused: boolean;
}

export interface TagRecommendationSearchResult {
  recommendations: TagRecommendation[];
  failedSearchCount: number;
  hasMore: boolean;
}

export interface TagRecommendationSearchOptions {
  page?: number;
  excludeVideoIds?: string[];
  excludeVideoTitles?: string[];
  /** Null disables the duration ceiling; omitted values use the persisted app preference. */
  durationLimitSeconds?: number | null;
  tagBlacklist?: string[];
  maxRecommendations?: number;
}

/** 当前 tag 缓存对画像计算的持久化修订号。 */
export function getTagProfileCacheRevision(): number {
  return getVideoTagCacheRevision();
}

interface BackgroundBackfillTask {
  uid: string;
  controller: AbortController;
  scheduledVideoIds: Set<string>;
  pendingVideos: Map<string, FavoriteVideo>;
  promise: Promise<void>;
  accepting: boolean;
  completedVideoCount: number;
  successfulVideoCount: number;
  emptyVideoCount: number;
  failedVideoCount: number;
}

let backgroundBackfillTask: BackgroundBackfillTask | null = null;
let backgroundBackfillPaused = false;
let backgroundBackfillEpoch = 0;

function uniqueVideos(videos: FavoriteVideo[]): FavoriteVideo[] {
  const unique = new Map<string, FavoriteVideo>();
  for (const video of videos) {
    if (video.bvid && video.attr === 0 && !unique.has(video.bvid)) {
      unique.set(video.bvid, video);
    }
  }
  return Array.from(unique.values());
}

async function uniqueVideosYielding(
  videos: FavoriteVideo[],
  signal?: AbortSignal,
): Promise<FavoriteVideo[]> {
  const seen = new Set<string>();
  const unique: FavoriteVideo[] = [];
  await forEachInYieldingBatches(videos, video => {
    if (video.bvid && video.attr === 0 && !seen.has(video.bvid)) {
      seen.add(video.bvid);
      unique.push(video);
    }
  }, signal);
  return unique;
}

function* favoriteVideoIds(
  videos: FavoriteVideo[],
): IterableIterator<string> {
  for (const video of videos) yield video.bvid;
}

function normalizedTagKey(tagName: string): string {
  return tagName.trim().toLocaleLowerCase();
}

export function normalizeRecommendationTitleKey(title: string): string {
  return normalizeSharedRecommendationTitleKey(title);
}

function decodeTags(entry: VideoTagCacheEntry | undefined): VideoTag[] {
  return entry?.tags ?? [];
}

interface TagProfileAccumulator {
  cacheByVideoId: Map<string, VideoTagCacheEntry>;
  counts: Map<
    string,
    {tagId: number; tagName: string; videoCount: number; coverUrl?: string}
  >;
  resolvedVideoCount: number;
  taggedVideoCount: number;
}

function createTagProfileAccumulator(
  cacheByVideoId: Map<string, VideoTagCacheEntry>,
): TagProfileAccumulator {
  return {
    cacheByVideoId,
    counts: new Map(),
    resolvedVideoCount: 0,
    taggedVideoCount: 0,
  };
}

function addVideoToTagProfile(
  video: FavoriteVideo,
  accumulator: TagProfileAccumulator,
): void {
  const entry = accumulator.cacheByVideoId.get(video.bvid);
  if (!entry || entry.fetchedAt === null) return;
  accumulator.resolvedVideoCount += 1;

  const tagsForVideo = new Set<string>();
  for (const tag of decodeTags(entry)) {
    const key = normalizedTagKey(tag.tagName);
    if (!key || tag.tagId === 0 || tagsForVideo.has(key)) continue;
    tagsForVideo.add(key);
    const current = accumulator.counts.get(key);
    if (current) {
      current.videoCount += 1;
    } else {
      accumulator.counts.set(key, {
        tagId: tag.tagId,
        tagName: tag.tagName,
        videoCount: 1,
        coverUrl: video.cover,
      });
    }
  }
  if (tagsForVideo.size > 0) accumulator.taggedVideoCount += 1;
}

function finishTagProfile(
  totalVideoCount: number,
  accumulator: TagProfileAccumulator,
): TagProfile {
  const preferences: TagPreference[] = Array.from(accumulator.counts.values())
    .map(tag => ({
      ...tag,
      score:
        accumulator.taggedVideoCount > 0
          ? tag.videoCount / accumulator.taggedVideoCount
          : 0,
    }))
    .sort(
      (left, right) =>
        right.videoCount - left.videoCount ||
        left.tagName.localeCompare(right.tagName, 'zh-CN'),
    );

  return {
    totalVideoCount,
    resolvedVideoCount: accumulator.resolvedVideoCount,
    taggedVideoCount: accumulator.taggedVideoCount,
    pendingVideoCount: Math.max(
      0,
      totalVideoCount - accumulator.resolvedVideoCount,
    ),
    preferences,
  };
}

/**
 * 根据唯一收藏视频和已缓存 tag 生成可解释画像。
 * 每个视频对同名 tag 最多贡献一次，tag_id=0 的特殊标签不参与偏好排序。
 */
export function buildTagProfile(
  videos: FavoriteVideo[],
  cacheEntries: VideoTagCacheEntry[],
): TagProfile {
  const unique = uniqueVideos(videos);
  const cacheByVideoId = new Map(
    cacheEntries.map(entry => [entry.videoId, entry]),
  );
  const accumulator = createTagProfileAccumulator(cacheByVideoId);
  for (const video of unique) {
    addVideoToTagProfile(video, accumulator);
  }
  return finishTagProfile(unique.length, accumulator);
}

async function buildTagProfileYielding(
  videos: FavoriteVideo[],
  cacheEntries: Iterable<VideoTagCacheEntry>,
  signal?: AbortSignal,
): Promise<TagProfile> {
  const cacheByVideoId = new Map<string, VideoTagCacheEntry>();
  await forEachInYieldingBatches(cacheEntries, entry => {
    cacheByVideoId.set(entry.videoId, entry);
  }, signal);

  const accumulator = createTagProfileAccumulator(cacheByVideoId);
  await forEachInYieldingBatches(
    videos,
    video => addVideoToTagProfile(video, accumulator),
    signal,
  );
  return finishTagProfile(videos.length, accumulator);
}

/** 加载当前收藏集合对应的本地画像快照，不触发网络请求。 */
export async function loadTagProfile(
  videos: FavoriteVideo[],
  signal?: AbortSignal,
): Promise<{profile: TagProfile; cacheEntries: VideoTagCacheEntry[]}> {
  const unique = await uniqueVideosYielding(videos, signal);
  const cacheEntries = await getVideoTagCacheEntries(
    favoriteVideoIds(unique),
    signal,
  );
  return {
    profile: await buildTagProfileYielding(unique, cacheEntries, signal),
    cacheEntries,
  };
}

function retryDelayFor(error: unknown): number {
  return error instanceof ResourceUnavailableError
    ? config.tagRecommendations.unavailableRetryDelayMs
    : config.tagRecommendations.transientRetryDelayMs;
}

function shouldPauseBackfill(error: unknown): boolean {
  return (
    error instanceof AuthRequiredError ||
    error instanceof NetworkError ||
    error instanceof RateLimitError
  );
}

/**
 * 有界并行补齐收藏视频 tag，并按小批次写入本地缓存。
 * 所有请求复用 biliApi 的全局限速；UID 改变或页面取消时停止后续读取。
 */
export async function backfillFavoriteTags(
  expectedUid: string,
  videos: FavoriteVideo[],
  signal: AbortSignal,
  onProgress: (progress: TagBackfillProgress) => void,
  notificationTaskId: string | null = `manual-favorite-tag-backfill:${expectedUid}`,
): Promise<{profile: TagProfile; progress: TagBackfillProgress}> {
  if (notificationTaskId) {
    beginBackgroundSyncNotification(
      notificationTaskId,
      '正在同步收藏标签',
      videos.length,
    );
  }
  try {
    return await runFavoriteTagsBackfill(
      expectedUid,
      videos,
      signal,
      progress => {
        onProgress(progress);
        if (notificationTaskId) {
          updateBackgroundSyncNotification(
            notificationTaskId,
            progress.completedVideoCount,
            progress.totalVideoCount,
            `标签 ${progress.completedVideoCount}/${progress.totalVideoCount} 个视频`,
          );
        }
      },
    );
  } finally {
    if (notificationTaskId) {
      finishBackgroundSyncNotification(notificationTaskId);
    }
  }
}

async function runFavoriteTagsBackfill(
  expectedUid: string,
  videos: FavoriteVideo[],
  signal: AbortSignal,
  onProgress: (progress: TagBackfillProgress) => void,
): Promise<{profile: TagProfile; progress: TagBackfillProgress}> {
  const unique = await uniqueVideosYielding(videos, signal);
  const initialEntries = await getVideoTagCacheEntries(
    favoriteVideoIds(unique),
    signal,
  );
  const cacheByVideoId = new Map(
    initialEntries.map(entry => [entry.videoId, entry]),
  );
  const progress: TagBackfillProgress = {
    totalVideoCount: unique.length,
    completedVideoCount: 0,
    successfulVideoCount: 0,
    emptyVideoCount: 0,
    failedVideoCount: 0,
    paused: false,
  };
  onProgress({...progress});

  const uncachedVideos: FavoriteVideo[] = [];
  let scannedVideoCount = 0;
  await forEachInYieldingBatches(unique, video => {
    if (progress.paused) return;
    if (useAuthStore.getState().userId !== expectedUid) {
      progress.paused = true;
      return;
    }

    scannedVideoCount += 1;
    const cached = cacheByVideoId.get(video.bvid);
    const now = Date.now();
    const cacheIsFresh =
      cached?.fetchedAt !== null &&
      cached?.fetchedAt !== undefined &&
      now - cached.fetchedAt < config.cacheTTL.videoTags;
    const isInCooldown =
      cached?.retryAfter !== null &&
      cached?.retryAfter !== undefined &&
      cached.retryAfter > now;

    if (cacheIsFresh || isInCooldown) {
      progress.completedVideoCount += 1;
      if (cacheIsFresh) {
        if ((cached?.tags.length ?? 0) > 0) {
          progress.successfulVideoCount += 1;
        } else {
          progress.emptyVideoCount += 1;
        }
      } else {
        progress.failedVideoCount += 1;
      }
    } else {
      uncachedVideos.push(video);
    }
    if (scannedVideoCount % UI_FRIENDLY_BATCH_SIZE === 0) {
      onProgress({...progress});
    }
  }, signal);
  onProgress({...progress});

  type BackfillOutcome =
    | {kind: 'success'; videoId: string; tags: VideoTag[]; fetchedAt: number}
    | {kind: 'empty'; videoId: string; tags: VideoTag[]; fetchedAt: number}
    | {kind: 'failure'; videoId: string; cached?: VideoTagCacheEntry; retryAfter: number; pause: boolean}
    | {kind: 'accountChanged'}
    | null;

  const batchSize = config.tagRecommendations.backfillBatchSize;
  const concurrency = config.tagRecommendations.backfillConcurrency;
  for (let offset = 0; offset < uncachedVideos.length && !progress.paused; offset += batchSize) {
    const batchGroup = uncachedVideos.slice(offset, offset + batchSize);
    const outcomes: BackfillOutcome[] = new Array(batchGroup.length).fill(null);
    const pendingCacheWrites: Array<{
      videoId: string;
      tags?: VideoTag[];
      fetchedAt?: number | null;
      retryAfter?: number | null;
    }> = [];
    let cacheWriteChain = Promise.resolve();
    let cacheWriteError: unknown = null;
    const flushCacheWrites = () => {
      if (pendingCacheWrites.length === 0) return;
      const writes = pendingCacheWrites.splice(0, pendingCacheWrites.length);
      cacheWriteChain = cacheWriteChain.then(async () => {
        if (!cacheWriteError) await upsertVideoTagCacheBatch(writes);
      }).catch(error => {
        cacheWriteError = error;
      });
    };
    let nextIndex = 0;
    let stopScheduling = false;

    const worker = async (): Promise<void> => {
      while (!stopScheduling && !signal.aborted && nextIndex < batchGroup.length) {
        if (useAuthStore.getState().userId !== expectedUid) {
          progress.paused = true;
          stopScheduling = true;
          return;
        }

        const index = nextIndex++;
        const video = batchGroup[index];
        const cached = cacheByVideoId.get(video.bvid);
        let outcome: BackfillOutcome;
        try {
          const response = await biliApi.getVideoTags(video.bvid, signal);
          if (signal.aborted) {
            outcome = null;
          } else if (useAuthStore.getState().userId !== expectedUid) {
            outcome = {kind: 'accountChanged'};
          } else {
            const tags = trimVideoTags(response);
            const fetchedAt = Date.now();
            outcome = tags.length > 0
              ? {kind: 'success', videoId: video.bvid, tags, fetchedAt}
              : {kind: 'empty', videoId: video.bvid, tags, fetchedAt};
          }
        } catch (error) {
          if (signal.aborted) {
            outcome = null;
          } else if (useAuthStore.getState().userId !== expectedUid) {
            outcome = {kind: 'accountChanged'};
          } else {
            outcome = {
              kind: 'failure',
              videoId: video.bvid,
              cached,
              retryAfter: Date.now() + retryDelayFor(error),
              pause: shouldPauseBackfill(error),
            };
          }
        }

        outcomes[index] = outcome;
        if (outcome) {
          if (outcome.kind === 'success' || outcome.kind === 'empty') {
            const cachedEntry = {
              videoId: outcome.videoId,
              tags: outcome.tags,
              fetchedAt: outcome.fetchedAt,
              retryAfter: null,
            };
            cacheByVideoId.set(outcome.videoId, cachedEntry);
            pendingCacheWrites.push(cachedEntry);
            progress.completedVideoCount += 1;
            if (outcome.kind === 'success') {
              progress.successfulVideoCount += 1;
            } else {
              progress.emptyVideoCount += 1;
            }
          } else if (outcome.kind === 'failure') {
            const cachedEntry = {
              videoId: outcome.videoId,
              tags: outcome.cached?.tags ?? [],
              fetchedAt: outcome.cached?.fetchedAt ?? null,
              retryAfter: outcome.retryAfter,
            };
            cacheByVideoId.set(outcome.videoId, cachedEntry);
            pendingCacheWrites.push({
              videoId: cachedEntry.videoId,
              fetchedAt: cachedEntry.fetchedAt,
              retryAfter: cachedEntry.retryAfter,
            });
            progress.completedVideoCount += 1;
            progress.failedVideoCount += 1;
            if (outcome.pause) progress.paused = true;
          } else {
            progress.paused = true;
          }
          onProgress({...progress});
          if (
            pendingCacheWrites.length >=
              config.tagRecommendations.backfillCacheWriteBatchSize ||
            (outcome.kind === 'failure' && outcome.pause)
          ) {
            flushCacheWrites();
          }
        }
        if (
          outcome?.kind === 'accountChanged' ||
          (outcome?.kind === 'failure' && outcome.pause)
        ) {
          stopScheduling = true;
        }
      }
    };

    await Promise.all(
      Array.from(
        {length: Math.min(concurrency, batchGroup.length)},
        () => worker(),
      ),
    );

    if (
      useAuthStore.getState().userId !== expectedUid ||
      outcomes.some(outcome => outcome?.kind === 'accountChanged')
    ) {
      progress.paused = true;
    }
    flushCacheWrites();
    await cacheWriteChain;
    if (cacheWriteError) throw cacheWriteError;
    onProgress({...progress});
    if (progress.paused || signal.aborted) break;
  }

  return {
    profile: await buildTagProfileYielding(
      unique,
      cacheByVideoId.values(),
      signal,
    ),
    progress: {...progress},
  };
}

/** 后台标签回填只消费已稳定的 UID 索引快照；B 站请求仍共用全局限速器。 */
function enqueueFavoriteTagsBackfill(
  expectedUid: string,
  videos: FavoriteVideo[],
  taskEpoch: number,
  alreadyUnique = false,
): void {
  if (backgroundBackfillPaused || taskEpoch !== backgroundBackfillEpoch) {
    return;
  }
  const candidates = alreadyUnique ? videos : uniqueVideos(videos);
  if (
    !expectedUid ||
    candidates.length === 0 ||
    useAuthStore.getState().userId !== expectedUid
  ) {
    return;
  }

  const currentTask = backgroundBackfillTask;
  if (currentTask) {
    if (
      currentTask.uid === expectedUid &&
      currentTask.accepting &&
      !currentTask.controller.signal.aborted
    ) {
      for (const video of candidates) {
        if (!currentTask.scheduledVideoIds.has(video.bvid)) {
          currentTask.scheduledVideoIds.add(video.bvid);
          currentTask.pendingVideos.set(video.bvid, video);
        }
      }
      useTagBackfillStore.getState().setTotalVideoCount(
        expectedUid,
        currentTask.scheduledVideoIds.size,
      );
      updateBackgroundSyncNotification(
        `favorite-tag-backfill:${expectedUid}`,
        currentTask.completedVideoCount,
        currentTask.scheduledVideoIds.size,
        `标签 ${currentTask.completedVideoCount}/${currentTask.scheduledVideoIds.size} 个视频`,
      );
      return;
    }

    if (currentTask.uid !== expectedUid) {
      currentTask.controller.abort();
    }
    currentTask.promise.then(() =>
      enqueueFavoriteTagsBackfill(expectedUid, candidates, taskEpoch),
    );
    return;
  }

  const controller = new AbortController();
  const task: BackgroundBackfillTask = {
    uid: expectedUid,
    controller,
    scheduledVideoIds: new Set(candidates.map(video => video.bvid)),
    pendingVideos: new Map(candidates.map(video => [video.bvid, video])),
    promise: Promise.resolve(),
    accepting: true,
    completedVideoCount: 0,
    successfulVideoCount: 0,
    emptyVideoCount: 0,
    failedVideoCount: 0,
  };
  backgroundBackfillTask = task;
  useTagBackfillStore.getState().begin(expectedUid, task.scheduledVideoIds.size);

  task.promise = (async () => {
    const notificationTaskId = `favorite-tag-backfill:${expectedUid}`;
    beginBackgroundSyncNotification(
      notificationTaskId,
      '正在同步收藏标签',
      task.scheduledVideoIds.size,
    );
    try {
      while (!controller.signal.aborted && task.pendingVideos.size > 0) {
        const batch = Array.from(task.pendingVideos.values());
        task.pendingVideos.clear();
        const result = await backfillFavoriteTags(
          expectedUid,
          batch,
          controller.signal,
          progress => {
            const cumulativeProgress: TagBackfillProgress = {
              totalVideoCount: task.scheduledVideoIds.size,
              completedVideoCount:
                task.completedVideoCount + progress.completedVideoCount,
              successfulVideoCount:
                task.successfulVideoCount + progress.successfulVideoCount,
              emptyVideoCount:
                task.emptyVideoCount + progress.emptyVideoCount,
              failedVideoCount:
                task.failedVideoCount + progress.failedVideoCount,
              paused: progress.paused,
            };
            useTagBackfillStore.getState().updateProgress(
              expectedUid,
              cumulativeProgress,
            );
            updateBackgroundSyncNotification(
              notificationTaskId,
              cumulativeProgress.completedVideoCount,
              cumulativeProgress.totalVideoCount,
              `标签 ${cumulativeProgress.completedVideoCount}/${cumulativeProgress.totalVideoCount} 个视频`,
            );
          },
          null,
        );

        task.completedVideoCount += result.progress.completedVideoCount;
        task.successfulVideoCount += result.progress.successfulVideoCount;
        task.emptyVideoCount += result.progress.emptyVideoCount;
        task.failedVideoCount += result.progress.failedVideoCount;
        const interrupted = controller.signal.aborted || result.progress.paused;
        useTagBackfillStore.getState().updateProgress(expectedUid, {
          totalVideoCount: task.scheduledVideoIds.size,
          completedVideoCount: task.completedVideoCount,
          successfulVideoCount: task.successfulVideoCount,
          emptyVideoCount: task.emptyVideoCount,
          failedVideoCount: task.failedVideoCount,
          paused: interrupted,
        });
        updateBackgroundSyncNotification(
          notificationTaskId,
          task.completedVideoCount,
          task.scheduledVideoIds.size,
          `标签 ${task.completedVideoCount}/${task.scheduledVideoIds.size} 个视频`,
        );

        if (interrupted) {
          if (taskEpoch === backgroundBackfillEpoch) {
            backgroundBackfillPaused = true;
            backgroundBackfillEpoch += 1;
          }
          useTagBackfillStore.getState().finish(expectedUid, 'paused');
          return;
        }
      }

      const interrupted =
        controller.signal.aborted || useAuthStore.getState().userId !== expectedUid;
      useTagBackfillStore.getState().updateProgress(expectedUid, {
        totalVideoCount: task.scheduledVideoIds.size,
        completedVideoCount: task.completedVideoCount,
        successfulVideoCount: task.successfulVideoCount,
        emptyVideoCount: task.emptyVideoCount,
        failedVideoCount: task.failedVideoCount,
        paused: interrupted,
      });
      useTagBackfillStore.getState().finish(expectedUid, interrupted ? 'paused' : 'done');
    } catch (error) {
      useTagBackfillStore.getState().finish(
        expectedUid,
        controller.signal.aborted ? 'paused' : 'error',
        controller.signal.aborted
          ? null
          : error instanceof Error ? error.message : '后台读取兴趣标签失败',
      );
    } finally {
      task.accepting = false;
      if (backgroundBackfillTask === task) {
        backgroundBackfillTask = null;
      }
      finishBackgroundSyncNotification(notificationTaskId);
    }
  })();
}

/** 暂停后台标签回填并等待当前批次结束，避免与索引阶段争用 API 和数据库写入。 */
export async function pauseFavoriteTagsBackfill(): Promise<void> {
  backgroundBackfillPaused = true;
  backgroundBackfillEpoch += 1;
  const task = backgroundBackfillTask;
  if (!task) {
    return;
  }
  task.accepting = false;
  task.controller.abort();
  await task.promise;
}

/** 解除暂停闸门并安排当前索引已有视频的标签回填。 */
export function resumeFavoriteTagsBackfill(
  expectedUid: string,
  videos: FavoriteVideo[] | Promise<FavoriteVideo[]>,
): void {
  backgroundBackfillPaused = false;
  backgroundBackfillEpoch += 1;
  const taskEpoch = backgroundBackfillEpoch;
  Promise.resolve(videos)
    .then(async resolvedVideos => {
      const candidates = await uniqueVideosYielding(resolvedVideos);
      if (taskEpoch !== backgroundBackfillEpoch) {
        return;
      }
      enqueueFavoriteTagsBackfill(expectedUid, candidates, taskEpoch, true);
    })
    .catch(error => {
      LoggerService.warn(
        'tagRecommendationService',
        'resumeFavoriteTagsBackfill',
        '无法准备后台标签回填队列:',
        error,
      );
    });
}

/**
 * 用画像 Top tag 查询 B 站音乐分区，合并相同 BVID 并排除本地已收藏视频。
 */
export async function searchTagRecommendations(
  profile: TagProfile,
  favoriteVideos: FavoriteVideo[],
  signal: AbortSignal,
  options: TagRecommendationSearchOptions = {},
): Promise<TagRecommendationSearchResult> {
  const page = options.page ?? 1;
  if (!Number.isSafeInteger(page) || page < 1) {
    throw new Error('推荐页码无效');
  }
  const favorites = uniqueVideos(favoriteVideos);
  const favoriteIds = new Set(favorites.map(video => video.bvid));
  const favoriteTitles = new Set(
    [...favorites.map(video => video.title), ...(options.excludeVideoTitles ?? [])]
      .map(normalizeRecommendationTitleKey)
      .filter(Boolean),
  );
  for (const videoId of options.excludeVideoIds ?? []) {
    if (videoId) favoriteIds.add(videoId);
  }
  const settings = useSettingsStore.getState();
  const durationLimitSeconds = options.durationLimitSeconds === undefined
    ? settings.recommendationDurationFilterEnabled
      ? settings.recommendationDurationLimitMinutes * 60
      : null
    : options.durationLimitSeconds;
  const normalizedBlacklist = (options.tagBlacklist ?? settings.recommendationTagBlacklist)
    .map(normalizedTagKey)
    .filter(Boolean);
  const maxRecommendations = options.maxRecommendations ?? config.tagRecommendations.maxRecommendations;
  const preferences = profile.preferences.slice(
    0,
    config.tagRecommendations.maxProfileTags,
  );
  const preferencesByName = new Map(
    profile.preferences.map(preference => [
      normalizedTagKey(preference.tagName),
      preference,
    ]),
  );
  const recommendationById = new Map<string, TagRecommendation>();
  let failedSearchCount = 0;
  let hasMore = false;

  type SearchPage = Awaited<ReturnType<typeof biliApi.searchVideos>>;
  const searchResponses: (SearchPage | null)[] = Array(preferences.length).fill(null);
  let nextPreferenceIndex = 0;
  let stopSchedulingSearches = false;
  const searchWorker = async () => {
    while (!signal.aborted && !stopSchedulingSearches) {
      const preferenceIndex = nextPreferenceIndex++;
      const preference = preferences[preferenceIndex];
      if (!preference) return;
      try {
        searchResponses[preferenceIndex] = await biliApi.searchVideos(
          preference.tagName,
          page,
          signal,
          config.tagRecommendations.musicTid,
        );
      } catch (error) {
        if (signal.aborted) return;
        failedSearchCount += 1;
        if (shouldPauseBackfill(error)) {
          stopSchedulingSearches = true;
        }
      }
    }
  };
  const workerCount = Math.min(
    preferences.length,
    config.tagRecommendations.searchConcurrency,
  );
  await Promise.all(Array.from({length: workerCount}, () => searchWorker()));

  // 请求并行执行，结果按画像标签原顺序合并，确保同分推荐仍然稳定。
  for (let preferenceIndex = 0; preferenceIndex < preferences.length; preferenceIndex += 1) {
    const response = searchResponses[preferenceIndex];
    if (!response) continue;
    hasMore ||= (response.numPages ?? page) > page;
    for (const searchItem of response.result ?? []) {
        if (
          !searchItem.aid ||
          !searchItem.bvid ||
          favoriteIds.has(searchItem.bvid)
        ) {
          continue;
        }
        const video = trimSearchVideo(searchItem);
        if (favoriteTitles.has(normalizeRecommendationTitleKey(video.title))) {
          continue;
        }
        if (
          durationLimitSeconds !== null &&
          (video.duration <= 0 || video.duration > durationLimitSeconds)
        ) {
          continue;
        }
        if (
          video.tags.some(tag => {
            const normalizedTag = normalizedTagKey(tag);
            return normalizedBlacklist.some(keyword => normalizedTag.includes(keyword));
          })
        ) {
          continue;
        }
        const matchedTags = Array.from(
          new Set(
            video.tags
              .map(tag => preferencesByName.get(normalizedTagKey(tag))?.tagName)
              .filter((tagName): tagName is string => Boolean(tagName)),
          ),
        );
        if (matchedTags.length === 0) {
          const searchedPreference = preferences[preferenceIndex];
          const normalizedSearchTag = searchedPreference
            ? normalizedTagKey(searchedPreference.tagName)
            : '';
          const queryWasBlacklisted = normalizedBlacklist.some(keyword =>
            normalizedSearchTag.includes(keyword),
          );
          if (searchedPreference && !queryWasBlacklisted) {
            // B 站的搜索结果 tag 字段并不总是完整；成功命中画像 tag 的查询
            // 本身即可作为“至少匹配一个画像 tag”的证据。
            matchedTags.push(searchedPreference.tagName);
          }
        }
        if (matchedTags.length === 0) {
          continue;
        }
        const score = matchedTags.reduce(
          (total, tagName) =>
            total +
            (preferencesByName.get(normalizedTagKey(tagName))?.score ?? 0),
          0,
        );
        const existing = recommendationById.get(video.bvid);
        if (existing) {
          const mergedTags = Array.from(
            new Set([...existing.matchedTags, ...matchedTags]),
          );
          const mergedScore = mergedTags.reduce(
            (total, tagName) =>
              total +
              (preferencesByName.get(normalizedTagKey(tagName))?.score ?? 0),
            0,
          );
          recommendationById.set(video.bvid, {
            ...existing,
            matchedTags: mergedTags,
            score: mergedScore,
          });
        } else {
          recommendationById.set(video.bvid, {...video, matchedTags, score});
        }
    }
  }

  const recommendations = Array.from(recommendationById.values())
    .sort(
      (left, right) =>
        right.score - left.score ||
        right.pubtime - left.pubtime ||
        left.title.localeCompare(right.title, 'zh-CN'),
    )
    .slice(0, Math.max(0, maxRecommendations));

  return {recommendations, failedSearchCount, hasMore};
}

/** 画像标签候选不足时，用音乐分区关键词补充首页最低数量。 */
export async function searchFallbackMusicRecommendations(
  favoriteVideos: FavoriteVideo[],
  signal: AbortSignal,
  options: TagRecommendationSearchOptions = {},
): Promise<TagRecommendationSearchResult> {
  return searchTagRecommendations(
    {
      totalVideoCount: 0,
      resolvedVideoCount: 0,
      taggedVideoCount: 0,
      pendingVideoCount: 0,
      preferences: [{tagId: 0, tagName: '音乐', videoCount: 0, score: 0}],
    },
    favoriteVideos,
    signal,
    options,
  );
}
