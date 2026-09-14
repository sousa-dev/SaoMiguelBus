import type { LucideIcon } from 'lucide-react-native';
import React from 'react';
import { Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { radius } from '@/lib/tokens';
import { useAppTheme } from '@/lib/theme';

export type MapControlAction = {
  key: string;
  icon: LucideIcon;
  label: string;
  onPress: () => void;
};

/** Comfortably tappable without eating a small preview map. */
const BUTTON = 44;

/**
 * The controls that float over a map.
 *
 * Deliberately NOT `IconButton`, which is built for controls sitting on a known
 * surface. Over map tiles it failed twice, worst on Android:
 *
 *   contrast   its `tonal` background is `surfaceVariant` — #f0f1f2 on light,
 *              which is the colour of a road on the very tiles it floats over,
 *              so the button had no edge at all
 *   shape      a 48dp box at `radius.full` (999) under `elevation`, with a
 *              BORDERLESS ripple, renders on Android as a faceted pale blob
 *              rather than a circle
 *
 * So: a solid `surface` card with a hairline edge (reads on any tile, in either
 * theme), a moderate radius Android draws cleanly, and the ripple clipped to
 * the card by `overflow: 'hidden'`. Buttons in one group share a card and are
 * split by a hairline, which is the shape every map app uses for zoom.
 */
export function MapControls({
  groups,
  style,
}: {
  /** One card per group; buttons within a group are hairline-divided. */
  groups: MapControlAction[][];
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useAppTheme();
  const visible = groups.filter((group) => group.length > 0);

  if (visible.length === 0) {
    return null;
  }

  return (
    <View style={[styles.stack, style]} pointerEvents="box-none">
      {visible.map((group) => (
        <View
          key={group.map((control) => control.key).join('-')}
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          {group.map((control, index) => {
            const Icon = control.icon;
            return (
              <React.Fragment key={control.key}>
                {index > 0 ? (
                  <View style={[styles.divider, { backgroundColor: theme.border }]} />
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={control.label}
                  onPress={control.onPress}
                  android_ripple={{ color: theme.outline }}
                  style={({ pressed }) => [
                    styles.button,
                    // Android gets the ripple; iOS needs the press state drawn.
                    pressed && Platform.OS !== 'android'
                      ? { backgroundColor: theme.surfaceVariant }
                      : null,
                  ]}
                >
                  <Icon size={20} color={theme.text} strokeWidth={2.25} />
                </Pressable>
              </React.Fragment>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    position: 'absolute',
    top: 10,
    right: 10,
    gap: 8,
    alignItems: 'flex-end',
  },
  card: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    // Clips the Android ripple to the card — without it the ripple paints
    // square corners over the rounded edge on every tap.
    overflow: 'hidden',
    ...Platform.select({
      android: { elevation: 3 },
      default: {
        shadowColor: '#000',
        shadowOpacity: 0.18,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      },
    }),
  },
  button: {
    width: BUTTON,
    height: BUTTON,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: { height: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
});
