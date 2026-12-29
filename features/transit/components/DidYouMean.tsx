import { MapPinOff } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { track } from '@/lib/analytics';
import { iconSize, space, typography } from '@/lib/tokens';
import { useAppTheme } from '@/lib/theme';
import type { StopNameSuggestions } from '@/lib/types';

type Props = {
  origin: string;
  destination: string;
  suggestions: StopNameSuggestions;
  onPick: (origin: string, destination: string) => void;
};

const SIDES = ['origin', 'destination'] as const;

/**
 * Shown instead of "no routes" when a typed name matched no stop.
 *
 * Tapping a name runs the search with that side replaced and the other left as
 * typed, so a rider who misspelt both fixes them one at a time.
 */
export function DidYouMean({ origin, destination, suggestions, onPick }: Props) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const typed = { origin, destination };

  useEffect(() => {
    track('transit', 'did_you_mean_impression', { origin, destination });
  }, [origin, destination]);

  return (
    <Card style={styles.card}>
      {SIDES.map((side) => {
        const names = suggestions[side];
        if (!names?.length) {
          return null;
        }
        return (
          <View key={side} style={styles.side}>
            <View style={styles.titleRow}>
              <MapPinOff size={iconSize.md} color={theme.onSurfaceMuted} />
              <Text style={[typography.headline, styles.title, { color: theme.onSurface }]}>
                {t('didYouMeanTitle', { name: typed[side].trim() })}
              </Text>
            </View>
            <Text style={[typography.body, { color: theme.onSurfaceMuted }]}>
              {t('didYouMeanLabel')}
            </Text>
            <View style={styles.names}>
              {names.map((name) => (
                <Button
                  key={name}
                  label={name}
                  variant="outline"
                  onPress={() => {
                    track('transit', 'did_you_mean_click', {
                      side,
                      typed: typed[side],
                      picked: name,
                    });
                    if (side === 'origin') {
                      onPick(name, destination);
                    } else {
                      onPick(origin, name);
                    }
                  }}
                />
              ))}
            </View>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: space.md, gap: space.lg },
  side: { gap: space.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1, minWidth: 0 },
  names: { gap: space.sm },
});
