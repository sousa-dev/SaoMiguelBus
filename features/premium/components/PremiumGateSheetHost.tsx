import React, { useCallback, useEffect, useRef, useState } from 'react';
import { InteractionManager, Platform } from 'react-native';

import { PremiumGateSheet } from '@/features/premium/components/PremiumGateSheet';
import { usePremiumGateSheetStore } from '@/features/premium/lib/premium-gate-sheet-store';
import { track } from '@/lib/analytics';

/**
 * iOS refuses to present a second native modal (the RevenueCat paywall) while
 * the RN `Modal` is still animating out — "already presenting". The slide-out
 * takes ~300 ms, so wait a little longer than that before running Continue.
 */
const CONTINUE_DELAY_MS = Platform.OS === 'ios' ? 400 : 0;

/** Single app-root host for the premium gate explainer. Mount once in the root layout. */
export function PremiumGateSheetHost() {
  const open = usePremiumGateSheetStore((s) => s.open);
  const feature = usePremiumGateSheetStore((s) => s.feature);
  const source = usePremiumGateSheetStore((s) => s.source);
  const openCount = usePremiumGateSheetStore((s) => s.openCount);
  const close = usePremiumGateSheetStore((s) => s.close);

  // The callback the rider confirmed, held until the sheet has actually gone.
  const [pending, setPending] = useState<(() => void) | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (openCount === 0 || !open) {
      return;
    }
    track('premium', 'gate_explainer_open', { feature, source });
    // Keyed on openCount so a re-open with the same feature still logs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCount]);

  const onContinue = useCallback(() => {
    const { onContinue: confirmed } = usePremiumGateSheetStore.getState();
    track('premium', 'gate_explainer_continue', { feature, source });
    // Capture before close() clears it from the store.
    setPending(() => confirmed);
    close();
  }, [close, feature, source]);

  // Run the confirmed action only once the RN Modal has dismissed.
  useEffect(() => {
    if (open || !pending) {
      return;
    }
    let cancelled = false;
    const handle = InteractionManager.runAfterInteractions(() => {
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (cancelled) {
          return;
        }
        setPending(null);
        pending();
      }, CONTINUE_DELAY_MS);
    });
    return () => {
      cancelled = true;
      handle.cancel();
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [open, pending]);

  if (!feature) {
    return null;
  }

  return <PremiumGateSheet visible={open} feature={feature} onContinue={onContinue} />;
}
