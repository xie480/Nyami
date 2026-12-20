import {useEffect, useRef} from 'react';
import {Animated, AppState, Easing} from 'react-native';
const cycleMs = 3200;

/** 传入场景可见状态，返回由原生线程驱动的循环进度。 */
export function usePixelPhase(active: boolean, duration = cycleMs) {
  const phase = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) {
      return;
    }
    const loop = Animated.loop(
      Animated.timing(phase, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      }),
    );
    /** 只在前台运行，重新进入时从第一帧开始。 */
    const sync = (state: string) => {
      loop.stop();
      if (state === 'active') {
        loop.reset();
        loop.start();
      }
    };
    sync(AppState.currentState);
    const subscription = AppState.addEventListener('change', sync);
    return () => {
      subscription.remove();
      loop.stop();
      phase.setValue(0);
    };
  }, [active, phase, duration]);

  return phase;
}
