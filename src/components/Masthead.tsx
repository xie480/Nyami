import React from 'react';
import {View,Text,TouchableOpacity} from 'react-native';
import FastImage from 'react-native-fast-image';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {useAuthStore} from '../store/authStore';
import {useTheme} from '../theme';

/** 发现、搜索与设置共用栏头，头像沿用登录用户的真实数据。 */
export function Masthead({onProfile}:{onProfile?:()=>void}){
const {colors:c}=useTheme();
const avatar=useAuthStore(s=>s.userInfo?.avatar);
return <View style={{height:38,flexDirection:'row',alignItems:'center',paddingHorizontal:13,gap:8}}>
<Text style={{fontFamily:'serif',fontWeight:'700',fontSize:19,letterSpacing:9,color:c.text}}>NYAMI</Text>
<View style={{flex:1,height:0.6,backgroundColor:c.divider}}/>
<TouchableOpacity hitSlop={6} accessibilityRole="button" accessibilityLabel="查看用户画像" onPress={onProfile}>
{avatar?<FastImage source={{uri:avatar.replace(/^http:/,'https:').replace(/^\/\//,'https://')}} style={{width:32,height:32,borderRadius:16,borderColor:c.text,borderWidth:0.6}}/>:<Icon name="account-circle-outline" size={32} color={c.text}/>}
</TouchableOpacity>
</View>}
