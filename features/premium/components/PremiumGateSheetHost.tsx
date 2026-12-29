import React, { useCallback, useEffect, useRef } from 'react';
import { InteractionManager, Platform } from 'react-native';

import { PremiumGateSheet } from '@/features/premium/components/PremiumGateSheet';
import { usePremiumGateSheetStore } from '@/features/premium/lib/premium-gate-sheet-store';
import { track } from '@/lib/analytics';

/** Single app-root host for the premium gate explainer. Mount once in the root layout. */
export function PremiumGateSheetHost() {
  const open = usePremiumGateSheetStore((s) => s.open);
  const feature = usePremiumGateSheetStore((s) => s.feature);
  const source = usePremiumGateSheetStore((s) => s.source);
  const openCount = usePremiumGateSheetStore((s) => s.openCount);
  const close = usePremiumGateSheetStore((s) => s.close);

  // Capture synchronously before close() clears the callback from the store.
  const pendingRef = useRef<(() => void) | null>(null);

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
    pendingRef.current = confirmed;
    close();
  }, [close, feature, source]);

  // Backing out: nothing is pending, so neither dismissal path opens the paywall.
  const onClose = useCallback(() => {
    track('premium', 'gate_explainer_dismiss', { feature, source });
    pendingRef.current = null;
    close();
  }, [close, feature, source]);

  const runPending = useCallback(() => {
    if (usePremiumGateSheetStore.getState().open) {
      return;
    }
    const confirmed = pendingRef.current;
    pendingRef.current = null;
    confirmed?.();
  }, []);

  // iOS calls Modal.onDismiss after the native slide-out completes. A fixed
  // delay from close() can race the animation and make RevenueCat fail to show.
  // Android has no onDismiss callback, so defer until its interactions finish.
  useEffect(() => {
    if (Platform.OS === 'ios' || open || !pendingRef.current) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | null = null;
    const handle = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(runPending, 0);
    });
    return () => {
      handle.cancel();
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [open, runPending]);

  if (!feature) {
    return null;
  }

  return (
    <PremiumGateSheet
      visible={open}
      feature={feature}
      onContinue={onContinue}
      onClose={onClose}
      onDismiss={runPending}
    />
  );
}
