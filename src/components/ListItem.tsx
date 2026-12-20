import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme } from '../theme';

interface Props {
  title: string;
  subtitle?: string;
  icon?: string;
  iconBg?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  showArrow?: boolean;
}

/** 通用设置列表行：复用纸色行样式，同时保留不小于 48dp 的触控高度。 */
export const ListItem: React.FC<Props> = ({
  title, subtitle, icon, iconBg, right, onPress, showArrow,
}) => {
  const t = useTheme();
  const Container: any = onPress ? TouchableOpacity : View;

  const s = StyleSheet.create({
    container: {
      flexDirection: 'row',
      minHeight: 48,
      alignItems: 'center',
      paddingVertical: t.spacing.xs,
      paddingHorizontal: t.spacing.md,
      backgroundColor: t.colors.background,
    },
    iconBox: {
      width: 24, height: 24, borderRadius: 0,
      alignItems: 'center', justifyContent: 'center',
      marginRight: t.spacing.md,
      backgroundColor: iconBg ?? 'transparent',
    },
    content: { flex: 1, minWidth: 0 },
    title: { fontSize: t.fontSize.base, color: t.colors.text, fontWeight: '500' },
    subtitle: { fontSize: t.fontSize.xs, color: t.colors.textSub, marginTop: 2, lineHeight: 16 },
    right: { marginLeft: t.spacing.xs },
  });

  return (
    <Container {...(onPress ? {activeOpacity: 0.7, onPress, accessibilityRole: 'button'} : {})} style={s.container}>
      {icon && (
        <View style={s.iconBox}>
          <Icon accessible={false} name={icon} size={20} color={t.colors.text} />
        </View>
      )}
      <View style={s.content}>
        <Text style={s.title}>{title}</Text>
        {subtitle && <Text style={s.subtitle}>{subtitle}</Text>}
      </View>
      {right ? <View style={s.right}>{right}</View> : null}
      {showArrow && (
        <Icon name="chevron-right" size={22} color={t.colors.textHint} />
      )}
    </Container>
  );
};
