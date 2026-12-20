import {PixelPulse, PixelStatus} from '../../src/components/PixelStatus';
import React from 'react';
import {Animated, AppState, Image} from 'react-native';
import {afterEach, describe, expect, it, jest} from '@jest/globals';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {
  JournalHeading,
  PixelScene,
  SectionCover,
  ListeningCat,
} from '../../src/components/PixelScene';

let mockFocused = true;
let mockReduced = false;
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockFocused,
}));
jest.mock('../../src/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced,
}));
jest.mock('../../src/theme', () => ({
  useTheme: () => ({
    colors: require('../../src/theme/colors').lightColors,
    spacing: require('../../src/theme/spacing').spacing,
  }),
}));

/** 每个用例结束后移除动效监听并恢复系统偏好。 */
afterEach(() => {
  jest.restoreAllMocks();
  mockFocused = true;
  mockReduced = false;
});

describe('像素唱片馆', () => {
  /** 校验栏目文字由原生文本承载，静态插图不依赖远端资源。 */
  it.each<[React.ComponentProps<typeof JournalHeading>['scene'], string]>([
    ['coast', '发现好音乐'],
    ['tape', '私人选曲'],
    ['stars', '我的听歌偏好'],
    ['train', 'NYAMI'],
    ['stereo', '精细调音'],
  ])('展示 %s 栏目', (scene, title) => {
    mockReduced = true;
    const loop = jest.spyOn(Animated, 'loop');
    const screen = renderer.create(<JournalHeading scene={scene} />);
    expect(
      screen.root.findByProps({accessibilityRole: 'header'}).props.children,
    ).toBe(title);
    expect(screen.root.findAllByType(Image)[0].props.source).toBeDefined();
    expect(loop).not.toHaveBeenCalled();
    screen.unmount();
  });

  /** 辅助页面沿用真实标题，减少动态效果时弹层和插画均静止。 */
  it.each([
    'Settings',
    'VisibleFolders',
    'NoCacheFolders',
    'SyncDetails',
    'PlaylistRecommendations',
  ] as const)('绘制 %s 管理页插画', page => {
    mockReduced = true;
    const loop = jest.spyOn(Animated, 'loop');
    const screen = renderer.create(
      <>
        <SectionCover page={page} />
        <ListeningCat />
      </>,
    );
    expect(
      screen.root.findByProps({accessibilityRole: 'header'}).props.children,
    ).toBeTruthy();
    expect(loop).not.toHaveBeenCalled();
    screen.unmount();
  });

  /** 模拟系统前后台、播放暂停及路由失焦，不启动真实计时器。 */
  it('在后台、暂停和失焦时停止场景动画', () => {
    const loop = {start: jest.fn(), stop: jest.fn(), reset: jest.fn()};
    jest.spyOn(Animated, 'loop').mockReturnValue(loop);
    const events = jest.spyOn(AppState, 'addEventListener');
    let screen!: ReactTestRenderer;
    act(() => {
      screen = renderer.create(<PixelScene scene="sunset" />);
    });
    const changeListeners = events.mock.calls
      .filter(([event]) => event === 'change')
      .map(([, listener]) => listener);
    changeListeners.forEach(change => change('active'));
    expect(loop.start).toHaveBeenCalled();
    loop.stop.mockClear();
    changeListeners.forEach(change => change('background'));
    expect(loop.stop).toHaveBeenCalled();
    changeListeners.forEach(change => change('active'));
    loop.stop.mockClear();
    act(() => screen.update(<PixelScene scene="sunset" active={false} />));
    expect(loop.stop).toHaveBeenCalled();
    mockFocused = false;
    loop.start.mockClear();
    act(() => screen.update(<PixelScene scene="sunset" />));
    expect(loop.start).not.toHaveBeenCalled();
    act(() => screen.unmount());
  });
});

describe('像素等待反馈', () => {
  /** 请求完成后卸载忙碌态，验证动画不驻留。 */
  it.each(['searching', 'loading', 'audio'] as const)(
    '%s 随请求结束停止',
    state => {
      const loop = {start: jest.fn(), stop: jest.fn(), reset: jest.fn()};
      const createLoop = jest.spyOn(Animated, 'loop').mockReturnValue(loop);
      let screen!: ReactTestRenderer;
      act(() => {
        screen = renderer.create(<PixelStatus state={state} />);
      });
      expect(createLoop).toHaveBeenCalledTimes(1);
      loop.stop.mockClear();
      act(() => screen.update(<PixelStatus state="missing" />));
      expect(loop.stop).toHaveBeenCalled();
      expect(createLoop).toHaveBeenCalledTimes(1);
      act(() => screen.unmount());
    },
  );
  /** 静态搜索提示不驱动计时器，减少动态效果时仍报告忙碌状态。 */
  it('不在空态与减少动态效果时启动循环', () => {
    const loop = jest.spyOn(Animated, 'loop');
    let screen!: ReactTestRenderer;
    act(() => {
      screen = renderer.create(
        <>
          <PixelStatus state="idle" />
          <PixelStatus state="missing" />
        </>,
      );
    });
    expect(loop).not.toHaveBeenCalled();
    mockReduced = true;
    act(() =>
      screen.update(
        <>
          <PixelPulse />
          <PixelStatus state="audio" size={28} />
          <PixelStatus state="searching" />
          <PixelStatus state="loading" />
        </>,
      ),
    );
    expect(
      screen.root.findByProps({accessibilityRole: 'progressbar'}).props
        .accessibilityState.busy,
    ).toBe(true);
    expect(loop).not.toHaveBeenCalled();
    act(() => screen.unmount());
  });
});
