import {dismissFailure, showFailure, useFailureNotice} from '../../src/services/failureNotice';

test('连续报错只保留最新原因，关闭后可再次提示', () => {
  showFailure('播放失败', '系统错误');
  showFailure('加载失败', '网络中断');
  expect(useFailureNotice.getState()).toEqual({title: '加载失败', message: '网络中断'});
  dismissFailure();
  expect(useFailureNotice.getState()).toBeNull();
  showFailure('播放失败', '系统错误');
  expect(useFailureNotice.getState()).toEqual({title: '播放失败', message: '系统错误'});
  dismissFailure();
});
