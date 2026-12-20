/** 朱红用于图形，正文采用更深的红色以保证在米色纸面上的对比度。 */
export const vermilion = '#C84C31';

export const lightColors = {
  primary: '#AC402B',
  primaryDark: '#9F3828',
  primaryLight: '#F3DED7',

  background: '#F7F2EB',
  surface: '#FFFEFB',
  surfaceHigh: '#F0EBE3',
  surfaceRaised: '#FFFEFB',
  surfacePressed: '#F3DED7',
  overlay: 'rgba(18, 14, 32, 0.48)',

  text: '#211D1A',
  textSub: '#5C554E',
  textHint: '#72685F',
  divider: '#C8BCAD',

  success: '#087452',
  warning: '#895600',
  error: '#B72B42',
  onSuccess: '#FFFEFB',
  onWarning: '#FFFEFB',
  onError: '#FFFEFB',

  // 用于反色文字（如主色按钮上的文字）
  onPrimary: '#FFFEFB',
};

export const darkColors: typeof lightColors = {
  primary: '#FFAB94',
  primaryDark: '#E98569',
  primaryLight: '#502A23',

  background: '#191715',
  surface: '#25211E',
  surfaceHigh: '#342F2B',
  surfaceRaised: '#302A26',
  surfacePressed: '#50352C',
  overlay: 'rgba(0, 0, 0, 0.64)',

  text: '#FFF8EC',
  textSub: '#D5C8BA',
  textHint: '#BCAD9E',
  divider: '#4A4139',

  success: '#61D6AD',
  warning: '#F2C46D',
  error: '#FF8FA1',
  onSuccess: '#10281F',
  onWarning: '#2B200C',
  onError: '#350D16',

  onPrimary: '#291A16',
};

export type Colors = typeof lightColors;
