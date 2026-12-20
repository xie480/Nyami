import React from 'react';
import {Animated,Image,StyleSheet,View,type DimensionValue} from 'react-native';
import Svg,{Path} from 'react-native-svg';
import {useIsFocused} from '@react-navigation/native';
import {useReducedMotion} from '../hooks/useReducedMotion';
import {usePixelPhase} from '../hooks/usePixelPhase';
import {vermilion} from '../theme/colors';

/** 仅索引原稿中独立的插画切片，位置采用宽 360 的稿内坐标。 */
const slices={
 pier:[require('../assets/pixel/pier.jpg'),360,147],
 sun:[require('../assets/pixel/sun.jpg'),169,60],
 sunset:[require('../assets/pixel/sunset.jpg'),360,655],
 cassette:[require('../assets/pixel/cassette.jpg'),173,93],
 village:[require('../assets/pixel/village.jpg'),348,101],
 fuji:[require('../assets/pixel/fuji.jpg'),181,64],
 scope:[require('../assets/pixel/scope.jpg'),151,71],
 sakura:[require('../assets/pixel/sakura.jpg'),233,25],
 vinyl:[require('../assets/pixel/vinyl.jpg'),108,114],
 shelf:[require('../assets/pixel/shelf.jpg'),116,114],
 books:[require('../assets/pixel/books.jpg'),117,35],
 store:[require('../assets/pixel/store.jpg'),360,79],
 window:[require('../assets/pixel/window.jpg'),217,81],
 amplifier:[require('../assets/pixel/amplifier.jpg'),200,74],
} as const;
type Scene=keyof typeof slices;
type Patch=[number,number,number,number,'drift'|'sway'|'wave'|'spin'|'tail'|'meter'];
// 裁窗只移动画内物体，小幅往返时边缘由原画自然补足。
const patches:Partial<Record<Scene,Patch[]>>={
 pier:[[140,1,60,26,'drift'],[61,6,47,37,'sway'],[2,102,68,43,'sway'],[153,86,73,13,'wave'],[114,124,12,14,'tail']],
 sun:[[103,44,34,14,'drift']],
 sunset:[[97,398,119,12,'wave'],[97,415,98,12,'drift'],[132,434,48,8,'wave'],[40,409,16,18,'tail'],[1,381,31,57,'sway']],
 village:[[14,1,76,25,'sway'],[230,62,69,9,'wave']],
 cassette:[[82,31,17,17,'spin'],[125,46,17,17,'spin']],
 scope:[[132,42,13,16,'tail'],[49,54,26,14,'sway']],
 fuji:[[1,10,21,35,'sway']],
 sakura:[[24,3,66,18,'sway']],
 vinyl:[[1,0,40,28,'sway'],[47,84,14,8,'spin']],
 shelf:[[82,71,16,12,'tail']],
 store:[[4,1,41,26,'sway']],
 window:[[134,40,22,16,'tail']],
 amplifier:[[99,37,10,11,'meter'],[115,37,10,11,'meter']],
};
/** 从原稿坐标换算为父级百分比，保持局部图层与底图同步缩放。 */
function pct(value:number,total:number):DimensionValue{return (value*100/total+'%') as DimensionValue}
/** 局部动画使用同一时钟。裁窗固定在原图上，背景和控件保持静止。 */
export function PrintArt({scene}:{scene:Scene}){
 const [source,w,h]=slices[scene];
 const focused=useIsFocused();
 const reduced=useReducedMotion();
 const active=focused&&!reduced&&!!patches[scene];
 const phase=usePixelPhase(active,scene==='cassette'?3400:7600);
 const range=[0,.25,.5,.75,1];
 const wave=phase.interpolate({inputRange:range,outputRange:[0,3,0,-3,0]});
 const wind=phase.interpolate({inputRange:range,outputRange:['0deg','3deg','0deg','-2deg','0deg']});
 const tail=phase.interpolate({inputRange:[0,.12,.24,.38,.5,.64,.76,.9,1],outputRange:['0deg','20deg','0deg','-15deg','0deg','14deg','0deg','-18deg','0deg']});
 const spin=phase.interpolate({inputRange:[0,1],outputRange:['0deg','360deg']});
 return <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill,{overflow:'hidden'}]}>
 <Image accessible={false} source={source} resizeMode="stretch" style={styles.image}/>
 {active&&patches[scene]?.map(([x,y,width,height,motion],i)=>{
 const rotates=motion==='spin'||motion==='tail';
 const transform=motion==='drift'?[{translateX:wave}]:motion==='wave'?[{translateX:wave},{translateY:wave.interpolate({inputRange:[-3,3],outputRange:[-.9,.9]})}]:[{rotate:motion==='spin'?spin:motion==='sway'?wind:tail}];
 return <View key={i} style={{position:'absolute',left:pct(x,w),top:pct(y,h),width:pct(width,w),height:pct(height,h),overflow:'hidden',borderRadius:rotates?40:2}}>
 <Animated.View style={[StyleSheet.absoluteFill,{transform}]}>
 {motion==='meter'?<View style={{width:1,height:'55%',backgroundColor:'#832815',alignSelf:'center'}}/>:
 <Image accessible={false} source={source} resizeMode="stretch" style={{position:'absolute',left:pct(-x,width),top:pct(-y,height),width:pct(w,width),height:pct(h,height)}}/>}
 </Animated.View></View>
 })}
 </View>
}

/** 复用原型中的印刷波纹，作为栏目装饰，不表示实时数据。 */
export function SoundMark({width=72,color=vermilion}:{width?:number;color?:string}){
 return <Svg width={width} height={12} viewBox="0 0 72 12" preserveAspectRatio="none"><Path stroke={color} strokeWidth={1.4} d="M1 11V8M4 11V5M7 11V7M10 11V4M13 11V1M16 11V6M19 11V3M22 11V7M25 11V8M28 11V6M31 11V4M34 11V2M37 11V6M40 11V8M43 11V7M46 11V6M49 11V4M52 11V8M55 11V7M58 11V5M61 11V3M64 11V6M67 11V8M70 11V9"/></Svg>
}
const styles=StyleSheet.create({image:{width:'100%',height:'100%'}})
