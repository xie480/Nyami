import {useEffect, useRef} from 'react';
import {Easing, ReduceMotion, useSharedValue, withTiming} from 'react-native-reanimated';
import {PROGRESS_INTERVAL_MS} from '../store/progressStore';

/** 根据播放器采样推进到下一次轮询。定位、切歌和暂停以实测值为准，失去采样时最多推进一拍。 */
export function usePlaybackFraction(position:number,duration:number,playing:boolean) {
  const fraction=duration>0?Math.min(1,Math.max(0,position/duration)):0;
  const value=useSharedValue(fraction);
  const previous=useRef({position,duration,playing});
  useEffect(()=>{
    const last=previous.current;
    previous.current={position,duration,playing};
    const step=PROGRESS_INTERVAL_MS/1000;
    // 连续播放时只修正目标，避免采样间隔抖动时反复重设起点。
    if (!playing || !last.playing || duration!==last.duration || position<last.position || position-last.position>step*1.5) {
      value.value=fraction;
    }
    if(playing && duration>0) {
      const remaining=Math.max(0,duration-position);
      value.value=withTiming(Math.min(1,(position+step)/duration),{
        duration:Math.min(PROGRESS_INTERVAL_MS,remaining*1000),
        easing:Easing.linear,
        // 进度是时间读数，系统减少动效时仍需与真实音频一致。
        reduceMotion:ReduceMotion.Never,
      });
    }
  },[duration,fraction,playing,position,value]);
  return value;
}
