import * as Haptics from 'expo-haptics';
import { Star, X } from 'lucide-react-native';
import React from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { IconButton } from '@/components/ui/IconButton';
import { radius, space, typography } from '@/lib/tokens';
import { useProfileStore } from '@/lib/profile-store';
import { useAppTheme } from '@/lib/theme';

type Props = {
  onSelect: (origin: string, destination: string) => void;
};

function capitalizeWords(value: string) {
  const prepositions = new Set(['de', 'da', 'do', 'dos', 'das']);
  return value
    .split(' ')
    .map((word) =>
      prepositions.has(word.toLowerCase()) ? word : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(' ');
}

/**
 * One endpoint of a saved route: the dot from the app's leg diagram, then the
 * stop. Hollow for where the rider gets on, solid for where they get off.
 */
function Endpoint({
  name,
  tone,
  compact,
}: {
  name: string;
  tone: 'origin' | 'destination';
  compact: boolean;
}) {
  const theme = useAppTheme();
  const dot = compact ? DOT_SM : DOT;
  return (
    <View style={[styles.endpoint, compact ? styles.endpointCompact : null]}>
      <View
        style={[
          { width: dot, height: dot, borderRadius: radius.full },
          tone === 'origin'
            ? {
                borderWidth: compact ? 1 : 2,
                borderColor: theme.muted,
                backgroundColor: theme.card,
              }
            : { backgroundColor: theme.primary },
        ]}
      />
      <Text
        numberOfLines={1}
        style={[
          compact ? typography.caption : typography.body,
          styles.endpointText,
          { color: compact ? theme.muted : theme.text },
        ]}
      >
        {capitalizeWords(name)}
      </Text>
    </View>
  );
}

/** A route as the app draws a journey leg: dot, rail, dot. */
function RouteDiagram({
  origin,
  destination,
  compact = false,
}: {
  origin: string;
  destination: string;
  compact?: boolean;
}) {
  const theme = useAppTheme();
  const dot = compact ? DOT_SM : DOT;
  return (
    <View style={compact ? styles.diagramCompact : styles.diagram}>
      {/* The rail runs between the dots, not past them. */}
      <View
        style={[
          styles.rail,
          { backgroundColor: theme.border, left: (dot - 1) / 2, top: dot, bottom: dot },
        ]}
      />
      <Endpoint name={origin} tone="origin" compact={compact} />
      <Endpoint name={destination} tone="destination" compact={compact} />
    </View>
  );
}

/**
 * The saved searches, listed inside the planner's favourites sheet.
 *
 * Each row is drawn as the route it is — stacked endpoints on a rail — rather
 * than as one `A → B` line. A single line made the two stops compete for the
 * same width, so a long origin ate the destination, which is the half that
 * tells two saved routes apart.
 *
 * Every card offers the pair BOTH ways round. A rider who saves the trip out
 * almost always wants the trip back, and saving it twice to get it is busywork
 * the app can do for them. The saved direction leads at full weight; the return
 * rides alongside it, quieter and smaller, so the card still reads as one saved
 * route rather than two. Either side runs the search exactly as the Search
 * button does.
 */
export function FavoritesPanel({ onSelect }: Props) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const routes = useProfileStore((state) => state.favoriteRoutes);
  const removeFavorite = useProfileStore((state) => state.removeFavoriteRoute);

  /**
   * The search starts behind a sheet that takes a moment to slide away, so the
   * tap itself has to confirm it landed — otherwise the rider is looking at an
   * unchanged screen wondering whether anything happened.
   */
  const pick = (origin: string, destination: string) => {
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    onSelect(origin, destination);
  };

  /**
   * A favourite is a handful of taps to rebuild and nothing warns you it has
   * gone, so the ✕ asks first.
   */
  const confirmRemove = (origin: string, destination: string) => {
    Alert.alert(
      t('removeFavorites'),
      t('confirmRemoveFavorite', {
        route: `${capitalizeWords(origin)} → ${capitalizeWords(destination)}`,
      }),
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('removeFavorites'),
          style: 'destructive',
          onPress: () => removeFavorite(origin, destination),
        },
      ],
    );
  };

  if (routes.length === 0) {
    return (
      <View style={styles.empty}>
        <Star size={28} color={theme.border} />
        <Text style={[typography.body, styles.emptyText, { color: theme.muted }]}>
          {t('noFavoriteSearches')}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      {/* Said once for the list, not repeated on every card — the rows are
          identical in kind, so the instruction is about the list. */}
      <Text style={[typography.caption, { color: theme.muted }]}>
        {t('favoriteSearchHint')}
      </Text>
      {routes.map((route) => (
        <View
          key={`${route.origin}-${route.destination}-${route.createdAt}`}
          style={[styles.row, { borderColor: theme.border, backgroundColor: theme.card }]}
        >
          <Pressable
            style={({ pressed }) => [
              styles.saved,
              pressed ? { backgroundColor: theme.surfaceVariant } : null,
            ]}
            onPress={() => pick(route.origin, route.destination)}
            accessibilityRole="button"
            accessibilityHint={t('favoriteSearchHint')}
            accessibilityLabel={`${route.origin} → ${route.destination}`}
          >
            <RouteDiagram origin={route.origin} destination={route.destination} />
          </Pressable>
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <Pressable
            style={({ pressed }) => [
              styles.reverse,
              pressed ? { backgroundColor: theme.surfaceVariant } : null,
            ]}
            onPress={() => pick(route.destination, route.origin)}
            accessibilityRole="button"
            accessibilityHint={t('favoriteSearchHint')}
            accessibilityLabel={`${route.destination} → ${route.origin}`}
          >
            <RouteDiagram origin={route.destination} destination={route.origin} compact />
          </Pressable>
          <IconButton
            icon={X}
            variant="ghost"
            size="sm"
            color={theme.muted}
            accessibilityLabel={t('removeFavorites')}
            onPress={() => confirmRemove(route.origin, route.destination)}
          />
        </View>
      ))}
    </View>
  );
}

const DOT = 8;
/** The return trip is subordinate, so its diagram is drawn a size down. */
const DOT_SM = 6;

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: space.lg, gap: space.sm },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl },
  emptyText: { textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingRight: space.xs,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  /** The saved direction gets the wider half — it is the one being named. */
  saved: {
    flex: 1.3,
    justifyContent: 'center',
    paddingVertical: space.md,
    paddingHorizontal: space.md,
  },
  reverse: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: space.md,
    paddingHorizontal: space.sm,
  },
  divider: { width: StyleSheet.hairlineWidth, marginVertical: space.sm },
  diagram: { gap: space.sm },
  diagramCompact: { gap: space.xs },
  rail: { position: 'absolute', width: 1 },
  endpoint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  endpointCompact: { gap: space.xs },
  endpointText: { flexShrink: 1, fontWeight: '600' },
});
