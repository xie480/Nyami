import React, {useState} from 'react';
import {View, Text, StyleSheet, Platform, StatusBar} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {IconButton} from './IconButton';
import {useTheme} from '../theme';

interface Props {
  title: string;
  masthead?: boolean;
  showBack?: boolean;
  left?: React.ReactNode;
  right?: React.ReactNode;
  noBorder?: boolean;
}

export const Header: React.FC<Props> = ({
  title,
  masthead,
  showBack,
  left,
  right,
  noBorder,
}) => {
  const t = useTheme();
  const nav = useNavigation();
  const insets = useSafeAreaInsets();
  const [leftWidth, setLeftWidth] = useState(48);
  const [rightWidth, setRightWidth] = useState(48);
  const sideWidth = Math.max(48, leftWidth, rightWidth);
  const top =
    Platform.OS === 'android'
      ? Math.max(
          0,
          Math.max(insets.top, StatusBar.currentHeight ?? 0) -
            t.spacing.lg -
            t.spacing.sm,
        )
      : insets.top;

  return (
    <View
      style={{
        paddingTop: top,
        paddingLeft: insets.left,
        paddingRight: insets.right,
        backgroundColor: t.glass
          ? t.glass.colors.glass.bg
          : t.colors.background,
        borderBottomWidth: noBorder ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: t.colors.divider,
      }}>
      <View
        style={{
          minHeight: 44,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 0,
        }}>
        <View style={{width: sideWidth, alignItems: 'flex-start'}}>
          <View
            style={styles.actions}
            onLayout={e => setLeftWidth(e.nativeEvent.layout.width)}>
            {left ??
              (showBack ? (
                <IconButton
                  name="arrow-left"
                  size={21}
                  accessibilityLabel="返回上一页"
                  onPress={() => nav.goBack()}
                />
              ) : null)}
          </View>
        </View>
        {masthead ? <View style={{flex:1,alignItems:"center"}}><Text style={{fontFamily:"serif",fontWeight:"700",letterSpacing:4,color:t.colors.primary}}>NYAMI</Text><Text style={{fontFamily:"serif",fontSize:6,letterSpacing:2,color:t.colors.text}}>BILIBILI MUSIC PLAYER</Text></View> : <Text
          accessibilityRole="header"
          style={{
            flex: 1,
            minWidth: 0,
            fontFamily: 'serif',
            fontSize: t.fontSize.xl,
            fontWeight: '600',
            color: t.colors.text,
            textAlign: 'center',
            paddingVertical: 3,
          }}
          numberOfLines={1}>
          {title}
        </Text>}
        <View style={{width: sideWidth, alignItems: 'flex-end'}}>
          <View
            style={styles.actions}
            onLayout={e => setRightWidth(e.nativeEvent.layout.width)}>
            {right}
          </View>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  actions: {flexDirection: 'row', alignItems: 'center', flexShrink: 0},
});
