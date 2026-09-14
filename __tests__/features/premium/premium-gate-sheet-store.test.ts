import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import {
  PREMIUM_FEATURE_COPY,
  openPremiumGateSheet,
  usePremiumGateSheetStore,
} from '@/features/premium/lib/premium-gate-sheet-store';

describe('premium gate sheet store', () => {
  beforeEach(() => {
    usePremiumGateSheetStore.setState({
      open: false,
      feature: null,
      source: null,
      onContinue: null,
      openCount: 0,
    });
  });

  it('openSheet sets open, feature and source and increments openCount', () => {
    const onContinue = () => {};
    openPremiumGateSheet({ feature: 'track', source: 'track_start', onContinue });

    const state = usePremiumGateSheetStore.getState();
    assert.equal(state.open, true);
    assert.equal(state.feature, 'track');
    assert.equal(state.source, 'track_start');
    assert.equal(state.onContinue, onContinue);
    assert.equal(state.openCount, 1);

    openPremiumGateSheet({ feature: 'pin', source: 'track_pin', onContinue });
    assert.equal(usePremiumGateSheetStore.getState().openCount, 2);
  });

  it('close clears onContinue and sets open false', () => {
    openPremiumGateSheet({ feature: 'notify', source: 'notify_settings', onContinue: () => {} });
    usePremiumGateSheetStore.getState().close();

    const state = usePremiumGateSheetStore.getState();
    assert.equal(state.open, false);
    assert.equal(state.onContinue, null);
    // Feature stays so the host can keep rendering the sheet through its exit animation.
    assert.equal(state.feature, 'notify');
  });

  it('a second open replaces the pending callback', () => {
    const first = () => {};
    const second = () => {};
    openPremiumGateSheet({ feature: 'track', source: 'track_start', onContinue: first });
    openPremiumGateSheet({ feature: 'pin', source: 'track_pin', onContinue: second });

    const state = usePremiumGateSheetStore.getState();
    assert.equal(state.onContinue, second);
    assert.equal(state.feature, 'pin');
    assert.equal(state.source, 'track_pin');
  });

  it('every feature maps to greppable title/body i18n keys', () => {
    for (const [feature, copy] of Object.entries(PREMIUM_FEATURE_COPY)) {
      assert.match(copy.title, /^premiumGate\w+Title$/, feature);
      assert.match(copy.body, /^premiumGate\w+Body$/, feature);
    }
  });
});
