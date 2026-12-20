import React from 'react';
import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {StatusBar} from 'react-native';

jest.mock('react-native/Libraries/Settings/Settings', () => ({
  get: jest.fn(),
  set: jest.fn(),
  watchKeys: jest.fn(),
  clearWatch: jest.fn(),
}));

jest.mock('react-native/Libraries/Settings/NativeSettingsManager', () => ({
  getConstants: () => ({settings: {}}),
}));

// 搜索测试没有原生音频会话，固定为前台、暂停状态。
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('react-native-track-player', () => ({
  State: {Playing: 'playing'},
  usePlaybackState: () => ({state: 'paused'}),
}));
jest.mock('../../src/hooks/useSpectrumPoller', () => ({
  useSpectrumPoller: () => ({spectrum: []}),
}));
jest.mock('react-native-vector-icons/MaterialCommunityIcons', () => 'Icon');
jest.mock('react-native-fast-image', () => ({
  __esModule: true,
  default: Object.assign(() => null, {resizeMode: {cover: 'cover'}}),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({top: 0, right: 0, bottom: 0, left: 0}),
}));
jest.mock('../../src/theme', () => ({
  useTheme: () => ({
    colors: require('../../src/theme/colors').lightColors,
    ...require('../../src/theme/spacing'),
    ...require('../../src/theme/typography'),
    isDark: false,
  }),
}));
jest.mock('../../src/components/Loading', () => ({Loading: () => null}));
jest.mock('../../src/hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}));
jest.mock('../../src/hooks/useNetworkRecoveryRefresh', () => ({
  useNetworkRecoveryRefresh: jest.fn(),
}));
jest.mock('../../src/store/authStore', () => {
  const state = {userId: 'test-user'};
  return {
    useAuthStore: Object.assign(
      (selector: (value: typeof state) => unknown) => selector(state),
      {
        getState: () => state,
      },
    ),
  };
});
jest.mock('../../src/store/settingsStore', () => {
  const state = {hiddenFolderIds: []};
  return {
    useSettingsStore: (selector: (value: typeof state) => unknown) =>
      selector(state),
  };
});
jest.mock('../../src/store/importedPlaylistStore', () => {
  const state = {
    catalogByUid: {'test-user': []},
    visibleSourceKeysByUid: {'test-user': []},
    setCatalog: jest.fn(),
  };
  return {
    useImportedPlaylistStore: (selector: (value: typeof state) => unknown) =>
      selector(state),
  };
});
jest.mock('../../src/store/syncStore', () => ({
  useSyncStore: (selector: (value: {syncStatus: string}) => unknown) =>
    selector({syncStatus: 'idle'}),
}));
jest.mock('../../src/store/playerStore', () => {
  const state = {
    playContext: null as unknown,
    setQueue: jest.fn(),
    setResolving: jest.fn(),
    playbackError: '加载音频失败，请检查网络',
  };
  state.setQueue.mockImplementation((...args) => {
    state.playContext = args[2];
  });
  return {
    usePlayerStore: Object.assign(
      (selector: (value: typeof state) => unknown) => selector(state),
      {
        getState: () => state,
      },
    ),
  };
});
jest.mock('../../src/store/progressStore', () => {
  const state = {resetProgress: jest.fn()};
  return {useProgressStore: {getState: () => state}};
});
jest.mock('../../src/services/favoriteService', () => ({
  favoriteService: {
    getFolders: jest.fn(() => Promise.resolve([])),
    getGlobalIndex: jest.fn(() => []),
  },
  loadGlobalIndexCache: jest.fn(() => Promise.resolve()),
  subscribeFavoriteFolderUpdates: jest.fn(() => () => {}),
}));
jest.mock('../../src/services/importedPlaylistService', () => ({
  importedPlaylistService: {
    getCollectedPlaylists: jest.fn(() => Promise.resolve([])),
  },
}));
jest.mock('../../src/services/dataPrefetcher', () => ({
  prefetchAudioUrl: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../src/services/trackPlayer', () => ({
  loadQueue: jest.fn(() => Promise.resolve(1)),
  playWithIntent: jest.fn(() => Promise.resolve()),
  resolveCurrentTrack: jest.fn(() => Promise.resolve()),
}));


import {FoldersScreen} from '../../src/screens/FoldersScreen';

describe('favorite library search entry', () => {
  let screen: ReactTestRenderer;
  const navigation = {navigate: jest.fn()};

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(StatusBar, 'setTranslucent').mockImplementation(() => {});
    await act(async () => {
      screen = renderer.create(<FoldersScreen navigation={navigation} />);
    });
  });

  afterEach(() => {
    act(() => screen.unmount());
    jest.restoreAllMocks();
  });

  it('opens the shared search screen in favorites mode', () => {
    act(() => {
      screen.root.findByProps({
        name: 'magnify',
        accessibilityLabel: '全站搜索',
      }).props.onPress();
    });

    expect(navigation.navigate).toHaveBeenCalledWith('Search', {
      initialMode: 'favorites',
    });
  });
});
