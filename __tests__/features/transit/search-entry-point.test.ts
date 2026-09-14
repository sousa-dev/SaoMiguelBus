import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

/**
 * `runSearch` takes optional stops so saved shortcuts can start a search with
 * values that have not reached state yet. That makes every bare handler wiring
 * a trap: React Native hands `onPress` a GestureResponderEvent, so
 * `onPress={onSearch}` calls `runSearch(event)` and the event lands in
 * `nextOrigin`. TypeScript cannot see it — the prop is typed `() => void`,
 * which erases the extra parameters — so it is pinned here instead.
 *
 * Source-text check, like the ad guards: there is no renderer in this setup.
 */
const planner = readFileSync(
  join(process.cwd(), 'features/transit/components/TransitPlannerCard.tsx'),
  'utf8',
);
const screen = readFileSync(join(process.cwd(), 'app/(tabs)/transit/index.tsx'), 'utf8');
const favoritesButton = readFileSync(
  join(process.cwd(), 'features/transit/components/FavoriteSearchesButton.tsx'),
  'utf8',
);

/** The body of `runSearch`, so assertions about it cannot match elsewhere. */
function runSearchBody(): string {
  const start = screen.indexOf('const runSearch = (');
  assert.ok(start > -1, 'transit screen must define runSearch');
  return screen.slice(start, screen.indexOf('\n  };', start));
}

describe('favourites sheet', () => {
  /**
   * Android: starting the search in the same tick as `setOpen(false)` lands a
   * full re-render of the transit screen on top of a modal that has not begun
   * dismissing, and the sheet hangs with the search never appearing to run.
   * Deferring from an effect keyed on the sheet having closed is what makes the
   * wait real on both platforms.
   */
  it('starts the search only after the sheet has closed', () => {
    assert.doesNotMatch(
      favoritesButton,
      /onSelect=\{\([^)]*\) => \{\s*setOpen\(false\);\s*(void )?(InteractionManager|onSelect)/,
      'the pick handler must not run the search itself — it records the pick ' +
        'and closes, and the effect runs it once the modal is really gone',
    );
    assert.match(
      favoritesButton,
      /useEffect\(\(\) => \{\s*if \(open \|\| !pending\) \{\s*return;/,
      'the deferral must be keyed on `open` going false, not registered inline',
    );
  });

  /**
   * Android's Modal is a native Dialog with no dismissal callback, and
   * `runAfterInteractions` fires while its slide-out is still on screen. A
   * search started then has its `scrollTo` and its interstitial swallowed by
   * the dismissing dialog — the same search from the Search button is fine.
   * The wait is the fix, and it is the first thing a tidy-up would remove.
   */
  it('waits out the Android slide-out before starting the search', () => {
    assert.match(
      favoritesButton,
      /const SEARCH_AFTER_SHEET_MS = Platform\.OS === 'android' \? [1-9]\d{2,} : 0;/,
      'Android needs a real delay (hundreds of ms) after interactions settle; iOS does not',
    );
    assert.match(
      favoritesButton,
      /runAfterInteractions\(\(\) => \{\s*timer = setTimeout\(\(\) => \{[\s\S]*?\}, SEARCH_AFTER_SHEET_MS\);/,
      'the search must run from a timer inside runAfterInteractions, on that delay',
    );
  });
});

describe('scroll to the searching state', () => {
  /**
   * Android clamps `scrollTo` to the content height that exists at the moment
   * of the call. From `runSearch` the results wrapper is still empty, so an
   * immediate scroll goes nowhere: the bus animates below the fold unseen and
   * the results just appear. The scroll has to be asked for again from the
   * wrapper's `onLayout`, once it has grown to hold the searching state.
   */
  it('re-scrolls from the results wrapper once it has laid out', () => {
    assert.match(
      screen,
      /onLayout=\{\(event\) => \{[\s\S]*?scrollWhenResultsLayout\.current = false;\s*scrollToResults\(\);/,
      'the results wrapper must consume the pending flag and scroll from onLayout',
    );
    assert.match(
      runSearchBody(),
      /presentSearchStart\(!samePair\);/,
      'runSearch must go through presentSearchStart, holding the answer only ' +
        'for a NEW pair — re-running the same pair updates the mounted list in place',
    );
  });

  /**
   * A favourite is a pair searched before, so its answer is already cached and
   * the first render after the tap would otherwise be the whole result list —
   * seconds of blocked JS on a mid-range Android with nothing painted. Holding
   * the answer for a beat lets the searching state paint first, the same shape
   * a typed search gets for free while its fetch is in flight.
   */
  it('shows the searching state before a cached answer', () => {
    assert.match(
      screen,
      /const ANSWER_HOLD_MS = [1-9]\d{2,};/,
      'the hold must be a real beat (hundreds of ms), not a single frame',
    );
    assert.match(
      screen,
      /const showSearching = \(search\.isFetching && !hasResults\) \|\| answerHeld;/,
      'the searching state must show while the answer is held',
    );
    assert.match(
      screen,
      /\{hasResults && !answerHeld && search\.data \? \(\s*<AdViewportProvider/,
      'the result list must not mount while the answer is held',
    );
  });
});

describe('search entry point', () => {
  it('never hands a press event to a handler that takes arguments', () => {
    assert.doesNotMatch(
      planner,
      /onPress=\{onSearch\}/,
      'onPress={onSearch} passes the gesture event as the first argument; ' +
        'wrap it — onPress={() => onSearch()}',
    );
  });

  it('ignores a non-string origin or destination', () => {
    // Belt and braces: the wrapper above is one edit away from being undone,
    // and the failure is silent — origin becomes an event object.
    assert.match(
      screen,
      /typeof nextOrigin === 'string'/,
      'runSearch must fall back to state unless it is handed a real string',
    );
    assert.match(
      screen,
      /typeof nextDestination === 'string'/,
      'runSearch must fall back to state unless it is handed a real string',
    );
  });
});
