import { Ionicons } from '@expo/vector-icons';
import { useTranslations } from '@nomad/i18n';
import { colors, useToastBottomOffset } from '@nomad/ui';
import { Tabs, useIsFocused } from 'expo-router';
import type { ComponentProps } from 'react';

import { useMakeBadgeCount, useTonightBadge } from '../../ui/useTabBadges';

type IconName = ComponentProps<typeof Ionicons>['name'];
type TabName = 'discover' | 'tonight' | 'make' | 'me';

// Spec §4.1: Discover, Tonight, Make, Me. The selected tab's icon is filled, the others are outlines, so the
// selection doesn't rest on colour alone.
const TABS: { name: TabName; icon: IconName; outline: IconName }[] = [
  { name: 'discover', icon: 'search', outline: 'search-outline' },
  { name: 'tonight', icon: 'moon', outline: 'moon-outline' },
  { name: 'make', icon: 'sparkles', outline: 'sparkles-outline' },
  { name: 'me', icon: 'person', outline: 'person-outline' },
];

/** The JS tab bar's height above the bottom safe area (React Navigation's default). Toasts sit above it. */
const TAB_BAR_HEIGHT = 49;

type Badge = { text: string; label: string; color: string };

export default function TabsLayout() {
  const t = useTranslations('tabs');
  const needsYou = useMakeBadgeCount();
  const turn = useTonightBadge();
  // Only while the tabs are the top screen: a pushed screen covers the bar, and its toasts sit at the bottom.
  useToastBottomOffset(TAB_BAR_HEIGHT, useIsFocused());

  // Gold is "needs you" (as on the job cards), green is "your turn" (as on Tonight's status tile).
  const badges: Partial<Record<TabName, Badge>> = {
    ...(needsYou > 0 ? { make: { text: String(needsYou), label: t('makeBadge', { count: needsYou }), color: colors.gold } } : {}),
    ...(turn ? { tonight: { text: '', label: t(turn === 'onStage' ? 'tonightOnStage' : 'tonightUpNext'), color: colors.success } } : {}),
  };

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
      }}
    >
      {TABS.map(({ name, icon, outline }) => {
        const badge = badges[name];
        return (
          <Tabs.Screen
            key={name}
            name={name}
            options={{
              title: t(name),
              tabBarButtonTestID: `tab-${name}`,
              tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? icon : outline} color={color} size={size} />,
              tabBarBadge: badge?.text,
              tabBarBadgeStyle: badge ? { backgroundColor: badge.color } : undefined,
              // The badge is a number or a bare dot: say what it means.
              tabBarAccessibilityLabel: badge ? `${t(name)}, ${badge.label}` : undefined,
            }}
          />
        );
      })}
    </Tabs>
  );
}
