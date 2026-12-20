import {create} from 'zustand';

interface FailureNotice {
  title: string;
  message: string;
}

/** 页面共用一个错误弹窗，连续报错时只显示最近一次。 */
export const useFailureNotice = create<FailureNotice | null>(() => null);

/** 接收操作标题和错误原因，通知根视图显示主题弹窗。 */
export function showFailure(title: string, message: string): void {
  useFailureNotice.setState({title, message}, true);
}

/** 清除当前错误，避免下一次打开时显示旧消息。 */
export function dismissFailure(): void {
  useFailureNotice.setState(null, true);
}
