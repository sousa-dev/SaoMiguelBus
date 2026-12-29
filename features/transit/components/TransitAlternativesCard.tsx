import { useRouter } from 'expo-router';
import { ChevronRight, Route, type LucideIcon } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Card } from '@/components/ui/Card';
import { resolveEnabledModules } from '@/config/island';
import { useBootstrap } from '@/features/transit/hooks/useTransitQueries';
import {
  alternativesPersona,
  resolveTransitAlternatives,
  type TransitAlternativeTarget,
} from '@/features/transit/lib/transit-alternatives';
import { track } from '@/lib/analytics';
import { withAlpha } from '@/lib/color-utils';
import { getModule } from '@/lib/modules';
import { useNetwork } from '@/lib/network-provider';
import { usePersonalizationStore } from '@/lib/personalization-store';
import { hitSlop, iconSize, radius, space, typography } from '@/lib/tokens';
import { useAppTheme } from '@/lib/theme';

type Props = {
  origin: string;
  destination: string;
  /** The empty state above already shows its own "get directions" button. */
  directionsAlreadyOffered: boolean;
  /** Opens the directions screen for this search — the screen's own handler. */
  onDirections: () => void;
};

/**
 * Shown under the transit empty state, to visitors only: the other in-app ways
 * to make the trip when no bus was found. Who counts as a visitor and which
 * rows appear is decided in `features/transit/lib/transit-alternatives.ts`.
 *
 * Mounted only while the empty state is on screen, so one mount is one empty
 * result — which is what the impression is keyed on.
 */
export function TransitAlternativesCard({
  origin,
  destination,
  directionsAlreadyOffered,
  onDirections,
}: Props) {
  const theme = useAppTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { isOnline } = useNetwork();
  const bootstrap = useBootstrap();
  const userType = usePersonalizationStore((s) => s.userType);

  const toursModule = getModule('events');
  const toursEnabled = resolveEnabledModules(bootstrap.data?.island?.enabledModules).includes(
    'events',
  );
  const targets = resolveTransitAlternatives({
    userType,
    language: i18n.language,
    isOnline,
    toursEnabled,
    directionsAlreadyOffered,
  });
  const visible = targets.length > 0;
  const persona = alternativesPersona(userType);

  useEffect(() => {
    if (!visible) {
      return;
    }
    track('transit', 'alternatives_card_impression', { origin, destination, persona });
  }, [visible, origin, destination, persona]);

  if (!visible) {
    return null;
  }

  const rows: Record<
    TransitAlternativeTarget,
    { label: string; Icon: LucideIcon; accent: string; open: () => void }
  > = {
    directions: {
      label: t('transitAlternativesDirections'),
      Icon: Route,
      accent: theme.primary,
      open: onDirections,
    },
    tours: {
      label: t('transitAlternativesTours'),
      Icon: toursModule?.Icon ?? Route,
      accent: toursModule?.accent ?? theme.primary,
      // Same push the hub's "experiences" tile uses for the tours list.
      open: () => router.push('/tours'),
    },
  };

  const onRowPress = (target: TransitAlternativeTarget) => {
    track('transit', 'alternatives_card_click', { target, origin, destination });
    rows[target].open();
  };

  return (
    <Card style={styles.card}>
      <Text style={[typography.headline, { color: theme.onSurface }]}>
        {t('transitAlternativesTitle')}
      </Text>
      <Text style={[typography.body, styles.body, { color: theme.onSurfaceMuted }]}>
        {t('transitAlternativesBody')}
      </Text>
      {targets.map((target) => {
        const { label, Icon, accent } = rows[target];
        return (
          <Pressable
            key={target}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => onRowPress(target)}
            android_ripple={Platform.OS === 'android' ? { color: theme.outline } : undefined}
            style={({ pressed }) => [
              styles.row,
              { borderTopColor: theme.divider, opacity: pressed ? 0.92 : 1 },
            ]}
          >
            <View style={[styles.iconChip, { backgroundColor: withAlpha(accent, 0.12) }]}>
              <Icon size={iconSize.md} color={accent} />
            </View>
            <Text style={[typography.bodyStrong, styles.label, { color: theme.onSurface }]} numberOfLines={2}>
              {label}
            </Text>
            <ChevronRight size={iconSize.md} color={theme.onSurfaceMuted} />
          </Pressable>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  // The empty state above brings its own bottom padding; the native ad below
  // has none, so the gap to it lives here.
  card: { marginBottom: space.md, paddingBottom: space.sm },
  body: { marginTop: space.xs, marginBottom: space.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: hitSlop.minTouch,
    paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  iconChip: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { flex: 1, minWidth: 0 },
});
