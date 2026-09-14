import { useCallback } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { PAYWALL_RESULT } from 'react-native-purchases-ui';

import { usePaywall } from '@/features/premium/hooks/usePaywall';
import {
  openPremiumGateSheet,
  type PremiumFeature,
} from '@/features/premium/lib/premium-gate-sheet-store';
import { usePremium } from '@/lib/premium-store';

/**
 * Shared seam for premium-gated actions (tracking, pinning, notifications).
 *
 * - Premium → run the action immediately.
 * - Free (signed in or not) → open the premium gate explainer sheet, which
 *   says what the feature does and is marked as premium. Its single Continue
 *   button then presents the RevenueCat paywall (`presentIfNeeded`).
 *
 * The explainer exists so the paywall never feels like a bait-and-switch: the
 * rider learns what the button would have done before being asked to pay.
 * Every gate has to name its `feature` so no gate can be left without copy.
 *
 * Every paywall outcome has to lead somewhere. This gate is the only caller of
 * `presentIfNeeded` — every other upsell in the app uses `openPaywall`, which
 * presents unconditionally — and `presentPaywallIfNeeded` has one outcome the
 * others do not: `NOT_PRESENTED`, meaning RevenueCat sees the entitlement
 * already and declines to sell it again. Treating that as "nothing to do" is
 * what made a granted account tap a button that did nothing at all, while the
 * very same account could open the paywall from any other CTA.
 *
 * So: entitled — however we found out — runs the action. Failure says so.
 * Only an outright cancel is silent, because the rider chose it.
 */
export function usePremiumGate() {
  const isPremium = usePremium();
  const { t } = useTranslation();
  const { presentIfNeeded } = usePaywall();

  const presentPaywallThenRun = useCallback(
    async (action: () => void, source?: string) => {
      const result = await presentIfNeeded({ source });

      // NOT_PRESENTED means the entitlement is already held and no paywall was
      // needed; PURCHASED/RESTORED mean it is held now. All three are premium,
      // whatever `usePremium()` still believes — `presentIfNeeded` reconciles
      // the store entitlement, so the next tap takes the fast path.
      if (
        result === PAYWALL_RESULT.NOT_PRESENTED ||
        result === PAYWALL_RESULT.PURCHASED ||
        result === PAYWALL_RESULT.RESTORED
      ) {
        action();
        return;
      }

      // null is this hook's failure sentinel — SDK not configured, offerings
      // unfetchable, the native call throwing. Never leave that silent.
      if (result == null || result === PAYWALL_RESULT.ERROR) {
        Alert.alert(t('premiumUnavailableTitle'), t('premiumUnavailableMessage'));
      }
      // CANCELLED falls through in silence: the rider closed it on purpose.
    },
    [presentIfNeeded, t],
  );

  const guardPremiumAction = useCallback(
    async (action: () => void, source: string | undefined, feature: PremiumFeature): Promise<void> => {
      if (isPremium) {
        action();
        return;
      }

      openPremiumGateSheet({
        feature,
        source: source ?? 'unknown',
        onContinue: () => void presentPaywallThenRun(action, source),
      });
    },
    [isPremium, presentPaywallThenRun],
  );

  return { isPremium, guardPremiumAction };
}
