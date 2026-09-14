import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { PREMIUM_FEATURE_COPY, type PremiumFeature } from '@/features/premium/lib/premium-gate-sheet-store';
import { space, typography } from '@/lib/tokens';
import { useAppTheme } from '@/lib/theme';

type Props = {
  visible: boolean;
  feature: PremiumFeature;
  onContinue: () => void;
  onDismiss: () => void;
};

/**
 * "What this does" explainer shown to free riders before the paywall. Not
 * dismissable: the only way out is Continue, which hands over to the paywall.
 */
export function PremiumGateSheet({ visible, feature, onContinue, onDismiss }: Props) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const copy = PREMIUM_FEATURE_COPY[feature];

  return (
    <Sheet
      visible={visible}
      onClose={() => {}}
      onDismiss={onDismiss}
      dismissable={false}
      scrollable={false}
      title={t(copy.title)}
    >
      <View style={styles.content}>
        <Badge label={t('premiumGateBadge')} tone="accent" size="compact" />
        <Text style={[typography.body, styles.body, { color: theme.text }]}>{t(copy.body)}</Text>
        <Button
          label={t('premiumGateContinue')}
          onPress={onContinue}
          fullWidth
          style={styles.button}
          accessibilityLabel={t('premiumGateContinue')}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.lg },
  body: { marginTop: space.md },
  button: { marginTop: space.xl },
});
