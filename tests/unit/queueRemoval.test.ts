import {expect, it, jest} from '@jest/globals';
import TrackPlayer, {Capability} from 'react-native-track-player';
import {removeFromQueue, setupPlayer} from '../../src/services/trackPlayer';
import {usePlayerStore} from '../../src/store/playerStore';
import type {FavoriteVideo} from '../../src/types/domain';

jest.mock('react-native-track-player', () => ({
  __esModule: true,
  AppKilledPlaybackBehavior: {ContinuePlayback: 'continue-playback'},
  IOSCategory: {Playback: 'playback'},
  IOSCategoryMode: {Default: 'default'},
  Capability: {
    Play: 'play',
    Pause: 'pause',
    SkipToPrevious: 'previous',
    SkipToNext: 'next',
    SeekTo: 'seek',
    Stop: 'stop',
  },
  default: {
    setupPlayer: jest.fn(),
    updateOptions: jest.fn(),
    setVolume: jest.fn(),
    getQueue: jest.fn(),
    getActiveTrackIndex: jest.fn(),
    remove: jest.fn(),
    reset: jest.fn(),
  },
}));
jest.mock('../../src/core/storage', () => ({
  storage: {getString: jest.fn(), setString: jest.fn(), delete: jest.fn()},
}));
jest.mock('../../src/services/audioService', () => ({}));
jest.mock('../../src/services/audioCache', () => ({}));
jest.mock('../../src/services/netStatus', () => ({}));
jest.mock('../../src/services/homeRecommendationService', () => ({}));
jest.mock('../../src/services/LoggerService', () => ({info: jest.fn()}));
jest.mock('../../src/services/performanceMonitor', () => ({}));
jest.mock('../../src/services/sleepTimer', () => ({}));
jest.mock('../../src/store/settingsStore', () => ({
  useSettingsStore: {getState: () => ({mixWithOthers: false})},
}));
jest.mock('../../src/store/authStore', () => ({}));
jest.mock('../../src/db/operations', () => ({}));
jest.mock('../../src/native/AudioDSPModule', () => ({
  audioDSP: {getDiagnostics: jest.fn()},
}));

/** 检查传给原生服务的动作集合，系统是否展示控件仍需真机验证。 */
it('向系统媒体会话声明播放、切歌和拖动进度能力', async () => {
  await setupPlayer();
  expect(TrackPlayer.updateOptions).toHaveBeenCalledWith(expect.objectContaining({
    notificationCapabilities: expect.arrayContaining([
      Capability.Play,
      Capability.Pause,
      Capability.SkipToNext,
      Capability.SkipToPrevious,
      Capability.SeekTo,
    ]),
  }));
});

const songs = [{bvid: 'A'}, {bvid: 'B'}, {bvid: 'C'}] as FavoriteVideo[];

/** 验证分 P 使用原生索引删除，连续点击也不会漏删前一次的曲目。 */
it('同步移除已预载的全部分 P 和原始顺序记录', async () => {
  usePlayerStore.getState().setQueue(songs, 'A');
  jest.mocked(TrackPlayer.getQueue)
    .mockResolvedValueOnce(['A', 'B', 'B', 'C'].map(id => ({id, url: id})))
    .mockResolvedValueOnce([{id: 'A', url: 'A'}, {id: 'C', url: 'C'}])
    .mockResolvedValue([{id: 'A', url: 'A'}]);
  await Promise.all([removeFromQueue('B'), removeFromQueue('C')]);
  expect(TrackPlayer.remove).toHaveBeenNthCalledWith(1, [2, 1]);
  expect(TrackPlayer.remove).toHaveBeenNthCalledWith(2, [1]);
  expect(usePlayerStore.getState().queue).toEqual([songs[0]]);
  expect(usePlayerStore.getState().originalQueue).toEqual([songs[0]]);
  expect(TrackPlayer.reset).not.toHaveBeenCalled();
});

/** 最后一首删除后，播放器和界面都应清空。 */
it('删除唯一曲目会停止播放并清空当前标识', async () => {
  usePlayerStore.getState().setQueue([songs[0]], 'A');
  await removeFromQueue('A');
  expect(TrackPlayer.reset).toHaveBeenCalledTimes(1);
  expect(usePlayerStore.getState().currentBvid).toBeNull();
});

/** 删除当前曲目时应沿当前顺序选中下一首，保留原生暂停状态。 */
it('删除正在播放的多分 P 曲目后选中下一首', async () => {
  usePlayerStore.getState().setQueue(songs, 'B');
  jest.mocked(TrackPlayer.getQueue)
    .mockResolvedValueOnce(['A', 'B', 'B', 'C'].map(id => ({id, url: id})));
  jest.mocked(TrackPlayer.getActiveTrackIndex).mockResolvedValueOnce(1);
  await removeFromQueue('B');
  expect(TrackPlayer.remove).toHaveBeenLastCalledWith([2, 1]);
  expect(usePlayerStore.getState().currentBvid).toBe('C');
  expect(usePlayerStore.getState().currentCid).toBeNull();
});
