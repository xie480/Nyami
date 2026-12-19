import {PixelScene} from '../components/PixelScene';
import React, {useEffect} from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  StatusBar,
  TouchableOpacity,
  Platform,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {Button} from '../components/Button';
import {useAuthStore} from '../store/authStore';
import {useUIStore} from '../store/uiStore';
import {useTheme} from '../theme';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

export const HomeScreen = ({navigation}: any) => {
  const t = useTheme();
  const loggedIn = useAuthStore(s => s.loggedIn);
  const setLoginModalVisible = useUIStore(s => s.setLoginModalVisible);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (loggedIn) {
      navigation.replace('Discover');
    }
  }, [loggedIn, navigation]);

  const paddingTop =
    Platform.OS === 'android'
      ? Math.max(insets.top, StatusBar.currentHeight ?? 0)
      : insets.top;
  const s = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: t.glass ? 'transparent' : t.colors.background,
    },
    scrollContent: {
      flexGrow: 1,
      paddingTop: paddingTop + t.spacing.lg,
      paddingBottom: insets.bottom + t.spacing.xl,
      paddingHorizontal: t.spacing.xl,
    },
    toolbar: {alignItems: 'flex-end'},
    settings: {
      minHeight: 48,
      minWidth: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: t.spacing.sm,
      paddingHorizontal: t.spacing.md,
      borderRadius: t.radius.full,
      backgroundColor: t.colors.surface,
      borderWidth: 1,
      borderColor: t.colors.divider,
    },
    content: {
      flex: 1,
      justifyContent: 'center',
      width: '100%',
      maxWidth: 420,
      alignSelf: 'center',
      paddingVertical: 40,
    },
    brand: {alignItems: 'center', marginBottom: 40},
    iconWrap: {
      width: '100%',
      aspectRatio: 2,
      marginTop: t.spacing.xl,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: t.spacing.sm,
    },
    title: {
      fontFamily: 'serif',
      fontSize: 30,
      letterSpacing: 6,
      lineHeight: 46,
      fontWeight: '700',
      color: t.colors.text,
      textAlign: 'center',
    },
    subtitle: {
      fontSize: 24,
      fontFamily: 'serif',
      fontWeight: '700',
      lineHeight: 34,
      color: t.colors.textSub,
      textAlign: 'center',
      marginTop: t.spacing.sm,
    },
    footer: {
      fontSize: t.fontSize.sm,
      lineHeight: 22,
      color: t.colors.textSub,
      textAlign: 'center',
      marginTop: t.spacing.lg,
    },
  });

  return (
    <View style={s.container}>
      <StatusBar
        barStyle={t.isDark ? 'light-content' : 'dark-content'}
        translucent
        backgroundColor="transparent"
      />
      <ScrollView
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator={false}>
        <View style={s.toolbar}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="打开设置"
            activeOpacity={0.7}
            onPress={() => navigation.navigate('Settings')}
            style={s.settings}>
            <Icon
              accessible={false}
              name="cog-outline"
              size={20}
              color={t.colors.textSub}
            />
            <Text style={{fontSize: t.fontSize.sm, color: t.colors.textSub}}>
              设置
            </Text>
          </TouchableOpacity>
        </View>
        <View style={s.content}>
          <View style={s.brand}>
            <Text accessibilityRole="header" style={s.title}>
              NYAMI
            </Text>
            <Text style={s.subtitle}>猫在听，你也在听</Text>
            <View style={s.iconWrap}>
              <PixelScene scene="coast" />
            </View>
          </View>
          <Button
            title="使用 B 站账号登录"
            onPress={() => setLoginModalVisible(true)}
          />
          <Text style={s.footer}>
            登录后，发现收藏、歌单和属于你的音乐推荐。
          </Text>
        </View>
      </ScrollView>
    </View>
  );
};
