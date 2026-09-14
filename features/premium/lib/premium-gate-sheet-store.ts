import { create } from 'zustand';

/** Premium-gated features that get an explainer before the paywall. */
export type PremiumFeature = 'track' | 'pin' | 'notify';

/**
 * i18n key names per feature — a map rather than string building so the keys
 * stay greppable next to the locale files.
 */
export const PREMIUM_FEATURE_COPY: Record<PremiumFeature, { title: string; body: string }> = {
  track: { title: 'premiumGateTrackTitle', body: 'premiumGateTrackBody' },
  pin: { title: 'premiumGatePinTitle', body: 'premiumGatePinBody' },
  notify: { title: 'premiumGateNotifyTitle', body: 'premiumGateNotifyBody' },
};

export interface OpenPremiumGateSheetOptions {
  feature: PremiumFeature;
  /** Analytics source of the gated action (e.g. `track_start`). */
  source: string;
  /** Runs after the rider taps Continue and the sheet has dismissed. */
  onContinue: () => void;
}

interface PremiumGateSheetState {
  open: boolean;
  feature: PremiumFeature | null;
  source: string | null;
  onContinue: (() => void) | null;
  /** Increments on every open so hosts can key effects/remounts on it. */
  openCount: number;
  openSheet: (opts: OpenPremiumGateSheetOptions) => void;
  close: () => void;
}

/**
 * Store behind the single root-mounted `PremiumGateSheetHost`. A gated action
 * for a free rider opens this instead of the paywall; Continue runs
 * `onContinue`, which is the old free path (present the paywall).
 */
export const usePremiumGateSheetStore = create<PremiumGateSheetState>()((set) => ({
  open: false,
  feature: null,
  source: null,
  onContinue: null,
  openCount: 0,
  openSheet: ({ feature, source, onContinue }) =>
    set((state) => ({
      open: true,
      feature,
      source,
      onContinue,
      openCount: state.openCount + 1,
    })),
  close: () => set({ open: false, onContinue: null }),
}));

/** Non-hook opener for use from callbacks and hooks. */
export function openPremiumGateSheet(opts: OpenPremiumGateSheetOptions): void {
  usePremiumGateSheetStore.getState().openSheet(opts);
}
