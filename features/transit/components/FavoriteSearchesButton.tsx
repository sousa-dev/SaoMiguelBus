import { Star } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { InteractionManager, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Sheet } from '@/components/ui/Sheet';
import { FavoritesPanel } from '@/features/transit/components/FavoritesPanel';
import { radius, space, typography } from '@/lib/tokens';
import { useProfileStore } from '@/lib/profile-store';
import { useAppTheme } from '@/lib/theme';

type Props = {
  onSelect: (origin: string, destination: string) => void;
};

/** The route the rider picked, held until the sheet has actually gone. */
type PendingPick = { origin: string; destination: string };

/**
 * How long past "interactions settled" to wait before starting the search.
 *
 * On Android the sheet's `Modal` is a native Dialog with no dismissal callback,
 * and `runAfterInteractions` fires while its slide-out is still on screen. A
 * search started in that window issues two things the dismissing dialog
 * swallows: the `scrollTo` that brings the bus animation into view, and the
 * interstitial's presentation — so the screen sat still and the ad turned up
 * late, while the same search from the Search button (no dialog in the way)
 * was fine. The slide-out takes ~300 ms; wait it out. iOS registers the
 * dismissal as an interaction, so there `runAfterInteractions` already lands
 * after it and no extra wait is needed.
 */
const SEARCH_AFTER_SHEET_MS = Platform.OS === 'android' ? 300 : 0;

/**
 * The saved searches, reachable from an EMPTY planner.
 *
 * They used to open only from the results toolbar, which meant the rider could
 * reach the list only after typing the very search the list exists to save them
 * from typing. A sheet off the planner is the whole point of the feature.
 */
export function FavoriteSearchesButton({ onSelect }: Props) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const count = useProfileStore((s) => s.favoriteRoutes.length);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<PendingPick | null>(null);
  // Held in a ref so the effect below does not re-register every time the
  // parent re-creates its callback; assigned in an effect, never during render.
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  });

  /**
   * Search only once the sheet's `Modal` has really dismissed.
   *
   * Registering the deferral in the same tick as `setOpen(false)` is not the
   * same thing: the modal has not begun animating out yet, so on Android the
   * interaction handle resolves straight away and a full re-render of the
   * transit screen lands on top of the dismissal — the sheet hangs and the
   * search appears not to run at all. iOS happened to schedule it late enough
   * to work. Keying the effect on `open` going false is what makes the wait
   * real, and it is the same shape `PremiumGateSheetHost` uses for the same
   * reason.
   */
  useEffect(() => {
    if (open || !pending) {
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const handle = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => {
        timer = null;
        if (cancelled) {
          return;
        }
        setPending(null);
        onSelectRef.current(pending.origin, pending.destination);
      }, SEARCH_AFTER_SHEET_MS);
    });
    return () => {
      cancelled = true;
      handle.cancel();
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [open, pending]);

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.button,
          { borderColor: theme.border, opacity: pressed ? 0.8 : 1 },
        ]}
        accessibilityRole="button"
        accessibilityLabel={t('favoriteSearches')}
        hitSlop={8}
      >
        <Star size={18} color={theme.warning} />
        <Text numberOfLines={1} style={[typography.label, styles.label, { color: theme.text }]}>
          {t('favoriteSearches')}
        </Text>
        {/* The count is the reason to tap: it says whether the sheet has
            anything in it before the rider spends a tap finding out. */}
        <View style={[styles.countBadge, { backgroundColor: theme.surfaceVariant }]}>
          <Text style={[typography.caption, styles.countText, { color: theme.muted }]}>
            {count}
          </Text>
        </View>
      </Pressable>

      <Sheet visible={open} onClose={() => setOpen(false)} title={t('favoriteSearches')}>
        {/* Closes on pick: it is a chooser, and leaving it up over results that
            have just changed leaves the rider looking at the thing they already
            used rather than at the answer. The search itself waits for the
            dismissal — see the effect above. */}
        <FavoritesPanel
          onSelect={(o, d) => {
            setPending({ origin: o, destination: d });
            setOpen(false);
          }}
        />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingVertical: space.md,
    paddingHorizontal: space.md,
    marginTop: space.sm,
  },
  label: { flexShrink: 1 },
  countBadge: {
    minWidth: 20,
    paddingHorizontal: space.xs,
    paddingVertical: 1,
    borderRadius: 10,
    alignItems: 'center',
  },
  countText: { fontWeight: '700' },
});
