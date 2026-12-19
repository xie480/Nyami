import {expect, it, jest} from '@jest/globals';
import {useSettingsStore} from '../../src/store/settingsStore';

jest.mock('../../src/core/storage', () => ({
  storage: {getString: () => undefined},
}));

/** 还原旧版本偏好，验证主题固定且收藏与网络设置不丢失。 */
it.each(['system', 'glass-dark', 'glass-light', 'dark', 'light'])(
  '从 %s 升级为纸色主题',
  themeMode => {
    const merge = useSettingsStore.persist.getOptions().merge!;
    const result = merge(
      {
        themeMode,
        customBackgroundImage: 'file:///old.jpg',
        glassBlurAmount: 32,
        wifiOnly: true,
        hiddenFolderIds: [42],
      },
      useSettingsStore.getState(),
    );
    expect(result).toMatchObject({
      themeMode: 'light',
      customBackgroundImage: null,
      glassBlurAmount: 0,
      wifiOnly: true,
      hiddenFolderIds: [42],
    });
    expect(result).not.toHaveProperty('setThemeMode');
  },
);
