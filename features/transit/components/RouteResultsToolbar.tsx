import { Star } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { space, typography } from '@/lib/tokens';
import { useProfileStore } from '@/lib/profile-store';
import { useAppTheme } from '@/lib/theme';

type Props = {
  origin: string;
  destination: string;
};

/**
 * Saving the search the rider just ran.
 *
 * Reading the saved list is NOT here — that lives in the planner's
 * `FavoriteSearchesButton`, because a rider needs their favourites before they
 * have a search, not after.
 */
export function RouteResultsToolbar({ origin, destination }: Props) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const isFavorite = useProfileStore((s) => s.isFavoriteRoute(origin, destination));
  const toggleFavorite = useProfileStore((s) => s.toggleFavoriteRoute);

  if (!origin.trim() || !destination.trim()) {
    return null;
  }

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: theme.warningSurface,
          borderColor: theme.warning,
        },
      ]}
    >
      {/* The label is part of the target: it names the action, so tapping it
          has to perform it. It was previously a bare Text next to a
          star-sized hit area. */}
      <Pressable
        onPress={() => toggleFavorite(origin, destination)}
        style={styles.action}
        accessibilityRole="button"
        accessibilityState={{ selected: isFavorite }}
        accessibilityLabel={isFavorite ? t('removeFavorites') : t('addFavorites')}
        hitSlop={8}
      >
        <Text numberOfLines={1} style={[typography.label, styles.label, { color: theme.text }]}>
          {isFavorite ? t('removeFavorites') : t('addFavorites')}
        </Text>
        <Star
          size={20}
          color={isFavorite ? theme.warning : theme.muted}
          fill={isFavorite ? theme.warning : 'transparent'}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: space.sm,
    marginBottom: space.md,
  },
  action: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingVertical: space.md,
    paddingHorizontal: space.xs,
  },
  label: { flexShrink: 1 },
});
