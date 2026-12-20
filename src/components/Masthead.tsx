import React from 'react';
import {View,Text,TouchableOpacity} from 'react-native';
import FastImage from 'react-native-fast-image';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {useAuthStore} from '../store/authStore';
import {useTheme} from '../theme';
import {SoundMark} from './PrintArt';

/** 按原稿区分发现和收藏栏头，头像沿用登录用户的真实数据。 */
export function Masthead({onProfile,library=false}:{onProfile?:()=>void;library?:boolean}){
const {colors:c}=useTheme();
const avatar=useAuthStore(s=>s.userInfo?.avatar);
return <View style={{height:library?25:38,flexDirection:'row',alignItems:'center',paddingHorizontal:13,gap:8}}>
<Text style={{fontFamily:'serif',fontWeight:'700',fontSize:library?13:19,letterSpacing:library?1:9,color:library?c.primary:c.text}}>NYAMI</Text>
{library?<><Text style={{flex:1,fontFamily:'serif',fontSize:8,letterSpacing:2,color:c.text}}>│  BILIBILI MUSIC PLAYER</Text><SoundMark width={46}/></>:<>
<View style={{flex:1,height:0.6,backgroundColor:c.divider}}/>
<TouchableOpacity hitSlop={6} accessibilityRole="button" accessibilityLabel="查看用户画像" onPress={onProfile}>
{avatar?<FastImage source={{uri:avatar.replace(/^http:/,'https:').replace(/^\/\//,'https://')}} style={{width:32,height:32,borderRadius:16,borderColor:c.text,borderWidth:0.6}}/>:<Icon name="account-circle-outline" size={32} color={c.text}/>}
</TouchableOpacity></>}
</View>}
