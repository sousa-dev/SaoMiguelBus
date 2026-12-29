import { useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, InteractionManager, Keyboard, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Screen } from '@/components/Screen';
import { EmptyState } from '@/components/ui/StateView';
import { buildKnownPlaces } from '@/lib/known-place';
import { foldStopName } from '@/lib/stop-match';
import { space } from '@/lib/tokens';
import { Bus, Clock, Shuffle } from 'lucide-react-native';

import { Banner } from '@/components/ui/Banner';
import { AdBanner } from '@/features/ads/components/AdBanner';
import { InterstitialOrchestrator } from '@/features/ads/components/InterstitialOrchestrator';
import { AdViewportProvider, useAdViewportSource } from '@/features/ads/lib/ad-viewport';
import { ActiveTrackingSection } from '@/features/transit/components/ActiveTrackingSection';
import { HopOnHopOffCtaRow } from '@/features/hop-on-hop-off/components/HopOnHopOffCtaRow';
import { useHopOnHopOffPromo } from '@/features/hop-on-hop-off/hooks/useHopOnHopOffPromo';
import { DidYouMean } from '@/features/transit/components/DidYouMean';
import { MinibusTransitLink } from '@/features/transit/components/MinibusTransitLink';
import { TransitPricesLink } from '@/features/transit/components/TransitPricesLink';
import { PinnedRoutesSection } from '@/features/transit/components/PinnedRoutesSection';
import { RouteResults } from '@/features/transit/components/RouteResults';
import { SearchingState } from '@/features/transit/components/SearchingState';
import { ScheduleChangeBanner } from '@/features/transit/components/ScheduleChangeBanner';
import { ServiceAnnouncementPrompt } from '@/features/transit/components/ServiceAnnouncementPrompt';
import { SchedulePreviewStrip } from '@/features/transit/components/SchedulePreviewNotice';
import { RouteWeatherGrid } from '@/features/transit/components/RouteWeatherGrid';
import { TransitAlternativesCard } from '@/features/transit/components/TransitAlternativesCard';
import { TransitInstructionCard } from '@/features/transit/components/TransitInstructionCard';
import { TransitPlannerCard } from '@/features/transit/components/TransitPlannerCard';
import { TransitWebShell } from '@/features/transit/components/TransitWebShell';
import { useRouteWeather } from '@/features/transit/hooks/useRouteWeather';
import {
  useCanSearchOffline,
  useTransitSearchWithOffline,
} from '@/features/transit/hooks/useOfflineSearch';
import { useBootstrap, useStops } from '@/features/transit/hooks/useTransitQueries';
import {
  useResolvedTransitDataset,
  useScheduleConfig,
} from '@/features/transit/hooks/useScheduleConfig';
import type { TransitDataset } from '@/lib/types';
import { TransitMapLinks } from '@/features/transit/components/TransitMapLinks';
import { AzoresbusLiveHubCard } from '@/features/azoresbus/components/AzoresbusLiveHubCard';
import { useOpenAzoresbusLiveTracking } from '@/features/azoresbus/hooks/useOpenAzoresbusLiveTracking';
import { useLiveVehicleCounts } from '@/features/live-tracking/hooks/useLiveVehicleCounts';
import { resolveLiveCount } from '@/features/live-tracking/lib/liveCounts';
import { isLiveEntryEnabled } from '@/features/live-tracking/lib/liveEntryVisibility';
import { useLiveTrackingDevStore } from '@/features/live-tracking/lib/live-tracking-dev-store';
import { useUserDataMigration } from '@/features/transit/hooks/useUserDataMigration';
import { useNetwork } from '@/lib/network-provider';
import { WifiOff } from 'lucide-react-native';
import { migrateLegacyFavorites, useProfileStore } from '@/lib/profile-store';
import { useAppTheme } from '@/lib/theme';
import { resolveDayType } from '@/lib/transit-format';
import { resolveEnabledModules } from '@/config/island';

/** Legacy webapp treats an unset time as midnight and returns the full day schedule. */
const DEFAULT_SEARCH_TIME = '00:00';

/**
 * Breathing room above the results when the screen jumps to them, so the last
 * line of the search form stays visible. Landing with the answer flush against
 * the top edge reads as though the form has gone.
 */
const RESULTS_SCROLL_PADDING = 12;

/**
 * The ScrollView's own content padding. `onLayout` reports a child's offset
 * within its PARENT, and the results wrapper sits inside `TransitWebShell`, so
 * the shell's own top offset has to be added back to get a scroll coordinate.
 * Derived from the same token `styles.content` uses, so the two cannot drift.
 */
const SHELL_TOP_OFFSET = space.md;

/**
 * How long a rider-started search shows the searching state before the answer
 * is allowed on screen, even when the answer is already in hand.
 *
 * A favourite is, by definition, a pair searched before, so react-query has it
 * cached and the FIRST render after the tap is the whole result list — 38
 * cards and their inline ad slots, measured at 3.8 s of blocked JS plus a 1.3 s
 * UI-thread stall on a Galaxy A35 (debug build). Nothing paints during that:
 * the sheet slides away, the screen sits still, then results and the ad land
 * together. A typed search never hits this because its first render is the
 * cheap searching state and the heavy mount happens later, behind the bus
 * animation. Holding the answer for a beat gives every search that same shape;
 * it also keeps a cache hit from flashing the searching state for one frame on
 * a fast phone.
 */
const ANSWER_HOLD_MS = 400;

function searchParam(value: string | string[] | undefined): string {
  if (value == null) {
    return '';
  }
  return typeof value === 'string' ? value : (value[0] ?? '');
}

export default function TransitScreen() {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  // `stop` is the Azores Offline Map app's bus-stop deep link (saomiguelhub://transit?stop=…,
  // SDD 03 §6.3 in that repo). It carries a NAME, not an id. Now that a stop page
  // exists, a name we can resolve goes straight there — what that link always
  // meant. One that resolves to nothing still falls back to filling `destination`,
  // the "acceptable" degraded target that doc names explicitly, because a
  // dead-end deep link is worse than a useful approximation.
  const params = useLocalSearchParams<{
    origin?: string;
    destination?: string;
    stop?: string;
    /** Timestamp set by a saved search — see the auto-search effect below. */
    searchAt?: string;
  }>();
  const { isOnline, isPremium } = useNetwork();
  const canSearchOffline = useCanSearchOffline();
  const bootstrap = useBootstrap();
  const showMinibus = resolveEnabledModules(bootstrap.data?.island?.enabledModules).includes('minibus');
  const { visible: showHopOnOff } = useHopOnHopOffPromo();
  const { data: stops = [], isLoading: stopsLoading } = useStops();
  // Maps exist only where geometry does, which today means AzoresBus.
  const resolvedDataset = useResolvedTransitDataset();
  const hasMaps = resolvedDataset === 'azoresbus';
  // Live tracking is gated on two independent things: the server flag (does
  // this feature exist here at all) and the dataset (maps only exist for
  // AzoresBus). Whether the AVL is actually up is answered by the shared
  // live-counts cache below, never by probing the vendor from this screen.
  const { showTracking } = useScheduleConfig();
  const liveTrackingPossible = showTracking && hasMaps;
  // The hub's ONLY tracking-related request: a cached count, never a vendor
  // call by itself (see `GET /api/v3/transit/live-counts`). The live map
  // screen still probes health for real -- its polling is what keeps this
  // cache warm for everyone else.
  const liveCounts = useLiveVehicleCounts({ enabled: liveTrackingPossible && isOnline });
  const azoresbusLive = resolveLiveCount(liveCounts.data?.azoresbus);
  // Shown whenever the feature exists for this island, online or not, up or
  // down -- a control that disappears on outage reads as removed. `enabled`
  // only toggles the card's own grey/caption state; the destination screen
  // explains offline vs. outage itself.
  const showLiveEntry = liveTrackingPossible;
  const forceLiveTrackingUnavailable = useLiveTrackingDevStore((s) => s.forceUnavailable);
  const liveEntryEnabled =
    liveTrackingPossible &&
    isLiveEntryEnabled(isOnline, azoresbusLive.available) &&
    !forceLiveTrackingUnavailable;
  const { openLiveTracking } = useOpenAzoresbusLiveTracking();
  // Re-point saved favourites and recents whenever the active network changes
  // (03 §5d). Driven by the stop list, never by a date.
  useUserDataMigration();
  const addRecentSearch = useProfileStore((s) => s.addRecentSearch);

  const [origin, setOrigin] = useState(() => searchParam(params.origin));
  const [destination, setDestination] = useState(() => searchParam(params.destination) || searchParam(params.stop));
  const [date, setDate] = useState(() => new Date());
  const [time, setTime] = useState(DEFAULT_SEARCH_TIME);
  const [searchEnabled, setSearchEnabled] = useState(false);
  // ON unless the rider says otherwise, and it resets with the screen: a rider
  // who once wanted a single bus should not silently keep getting fewer options
  // days later without remembering why.
  const [allowTransfers, setAllowTransfers] = useState(true);
  const [interstitialTrigger, setInterstitialTrigger] = useState(0);

  // Resolved once the stops list is in hand, so a cold start still lands on the
  // stop page rather than racing the query.
  useEffect(() => {
    const wanted = searchParam(params.stop);
    if (!wanted || stops.length === 0) {
      return;
    }
    const folded = wanted.trim().toLowerCase();
    const match = stops.find((stop) => stop.name.trim().toLowerCase() === folded);
    if (match) {
      // `push`, not `replace`: the stop page needs the transit index under it so back
      // returns here instead of leaving the app.
      router.push({
        pathname: '/(tabs)/transit/stop/[stopId]',
        params: { stopId: String(match.id) },
      });
    }
  }, [params.stop, stops, router]);

  useEffect(() => {
    const nextOrigin = searchParam(params.origin);
    const nextDestination = searchParam(params.destination) || searchParam(params.stop);
    if (nextOrigin) {
      setOrigin(nextOrigin);
    }
    if (nextDestination) {
      setDestination(nextDestination);
    }
  }, [params.origin, params.destination, params.stop]);

  const day = useMemo(
    () => resolveDayType(date, bootstrap.data?.holidays),
    [date, bootstrap.data?.holidays],
  );

  useEffect(() => {
    void migrateLegacyFavorites();
  }, []);

  /**
   * Switching network empties the form.
   *
   * The two networks do not share stop names — that is the whole reason
   * `useUserDataMigration` exists to re-point saved favourites. Carrying a
   * legacy stop across to AzoresBus leaves the rider holding a name the new
   * network cannot resolve, and the results underneath it are answers about a
   * network they are no longer looking at. Clearing is the honest state.
   *
   * Only a real SWITCH counts. The dataset starts null and resolves once
   * bootstrap lands, and treating that first null → 'legacy' step as a change
   * would wipe an origin and destination that arrived by deep link or saved
   * search before the config did.
   */
  const previousDataset = useRef<TransitDataset | null>(null);
  useEffect(() => {
    const previous = previousDataset.current;
    previousDataset.current = resolvedDataset;
    if (previous == null || previous === resolvedDataset) {
      return;
    }
    setOrigin('');
    setDestination('');
    setSearchEnabled(false);
  }, [resolvedDataset]);

  const searchParams = useMemo(
    () => ({
      origin,
      destination,
      day,
      userTime: time.replace(':', 'h'),
      allowTransfers,
      enabled: searchEnabled && Boolean(origin && destination),
    }),
    [origin, destination, day, time, searchEnabled, allowTransfers],
  );

  const search = useTransitSearchWithOffline(searchParams);
  const hasResults = Boolean(search.data && search.data.length > 0);
  const earliestArrival = search.data?.[0]?.end;
  const routeWeather = useRouteWeather({
    origin,
    destination,
    date,
    time,
    earliestArrival,
    enabled: searchParams.enabled && hasResults,
  });
  const showRouteWeather = Boolean(
    routeWeather.data?.origin && routeWeather.data.destination,
  );

  useEffect(() => {
    if (search.data && search.data.length > 0 && searchEnabled) {
      addRecentSearch({ origin, destination, day, time });
    }
  }, [search.data, searchEnabled, origin, destination, day, time, addRecentSearch]);

  /**
   * Roll the interstitial the moment a search STARTS, not when results land.
   * The ad's own planning (session policy, then a first-party fetch) and the
   * search fetch then overlap instead of queueing, and the results render
   * underneath the ad so they are already there when it closes. Policy and
   * show rate are unchanged — only the timing moves. Called from every path
   * that starts a search.
   *
   * Results can also arrive with no click at all — from the cache, or on a
   * dataset switch — and those are results shown too, so they enter the same
   * pool. The ref keeps one search from rolling twice (once at the click, once
   * when its results land): the click sets it, the arrival consumes it, and an
   * arrival that finds it clear is one the rider did not start.
   */
  const interstitialRolledAtStartRef = useRef(false);

  const rollSearchInterstitial = () => {
    // The ad may present within a frame of this call. A keyboard left up can
    // sit above a native interstitial and cover its close control.
    Keyboard.dismiss();
    interstitialRolledAtStartRef.current = true;
    setInterstitialTrigger((value) => value + 1);
  };

  useEffect(() => {
    if (!searchEnabled || search.isFetching || search.data == null) {
      return;
    }
    if (interstitialRolledAtStartRef.current) {
      interstitialRolledAtStartRef.current = false;
      return;
    }
    setInterstitialTrigger((value) => value + 1);
  }, [searchEnabled, search.isFetching, search.data]);

  const scrollRef = useRef<ScrollView>(null);
  // Lets the inline native ad slots below the fold hold off requesting an ad
  // until the rider actually scrolls towards them.
  const adViewport = useAdViewportSource();
  // Where the answer starts, measured rather than estimated — the block above it
  // changes height with the schedule banner, the ad and the map link.
  const resultsY = useRef<number | null>(null);
  /**
   * Set when a search the USER ran starts; consumed by the results wrapper's
   * `onLayout` once the searching state has actually been laid out.
   *
   * The scroll cannot be trusted to land from `runSearch` alone. At that moment
   * the wrapper is still empty — the searching state renders on the NEXT pass —
   * so the content is not yet tall enough to reach, and Android clamps
   * `scrollTo` to the offset that exists right then: the screen stays on the
   * planner, the bus animates below the fold unseen, and the results simply
   * appear. iOS happened to tolerate the early call. So the scroll is asked for
   * twice: immediately (which is enough on iOS) and again from `onLayout`, which
   * fires precisely when the wrapper grows to hold the animation. The second is
   * a harmless repeat to the same offset wherever the first already landed.
   */
  const scrollWhenResultsLayout = useRef(false);
  const scrollToResults = () => {
    if (resultsY.current === null) {
      return;
    }
    scrollRef.current?.scrollTo({
      y: Math.max(0, SHELL_TOP_OFFSET + resultsY.current - RESULTS_SCROLL_PADDING),
      animated: true,
    });
  };
  /**
   * Move to the answer the moment a search STARTS, not when it lands.
   *
   * Waiting for the fetch to settle left the rider on an unchanged screen with
   * nothing but a spinner on the Search button to say anything had happened —
   * worst of all from a favourite, where a sheet slides away and the screen
   * behind it looks untouched. The results wrapper holds the searching state,
   * so arriving early lands on the bus animation and the journeys fill in
   * underneath it. Only a search the USER ran scrolls: results also arrive from
   * the cache on mount and on a dataset switch, and yanking the screen then
   * would be the app moving on its own.
   */
  /** True from a rider-started search until the searching state has had its beat. */
  const [answerHeld, setAnswerHeld] = useState(false);
  useEffect(() => {
    if (!answerHeld) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | null = null;
    // After interactions, so the cheap commit with the searching state is on
    // its way to the screen before the heavy one is even scheduled.
    const handle = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => {
        timer = null;
        setAnswerHeld(false);
      }, ANSWER_HOLD_MS);
    });
    return () => {
      handle.cancel();
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [answerHeld]);

  /**
   * Everything a rider-started search shows before its answer: see ANSWER_HOLD_MS.
   *
   * `holdAnswer` is false when the pair is unchanged. Re-running the same pair
   * (a new time, transfers toggled) keeps the mounted list and updates it in
   * place, which is cheap; unmounting it for a beat and mounting it again would
   * cost the full list render a second time for nothing.
   */
  const presentSearchStart = (holdAnswer: boolean) => {
    scrollWhenResultsLayout.current = true;
    if (holdAnswer) {
      setAnswerHeld(true);
      // No immediate scroll: the wrapper is about to change height (empty or
      // the old list → the searching state), so `onLayout` will land the scroll
      // exactly when there is something to land on. Scrolling now, before that
      // commit, showed the block that sits below an empty wrapper — the
      // instructions and their ad — for most of a second on a slower phone.
      return;
    }
    // Same pair: the mounted list stays and its height does not change, so
    // `onLayout` will not fire — this is the one case the immediate scroll is for.
    scrollToResults();
  };

  /**
   * The one way a search starts — the Search button, a favourite, a pinned
   * route. Callers that bring their own stops pass them in rather than setting
   * state and hoping this reads it back: state has not flushed yet at the call,
   * so the arguments are the only reliable source.
   */
  const runSearch = (nextOrigin?: string, nextDestination?: string) => {
    // Defaults are not enough. A bare `onPress={onSearch}` hands this a
    // GestureResponderEvent, which is truthy, sails past the guard below and
    // ends up in `setOrigin` — a silent failure that TypeScript cannot catch
    // through a prop typed `() => void`.
    const searchOrigin = typeof nextOrigin === 'string' ? nextOrigin : origin;
    const searchDestination =
      typeof nextDestination === 'string' ? nextDestination : destination;
    if (!searchOrigin || !searchDestination || !canSearchOffline) {
      return;
    }
    const samePair = searchOrigin === origin && searchDestination === destination;
    setOrigin(searchOrigin);
    setDestination(searchDestination);
    setSearchEnabled(true);
    rollSearchInterstitial();
    presentSearchStart(!samePair);
    // A new pair is a new query key, which react-query fetches on its own;
    // refetching here would re-run the search being replaced. Re-running the
    // SAME pair is the only case that needs a nudge.
    if (samePair) {
      search.refetch();
    }
    // Rotate the top banner on each new search (webapp re-calls loadAdBanner).
    void queryClient.invalidateQueries({ queryKey: ['ad', 'home'] });
  };

  const knownPlaces = useMemo(() => buildKnownPlaces(stops), [stops]);

  /**
   * Typing edits the form; only Search, or picking a real place, searches.
   *
   * After a first search the query stayed enabled, so every letter of the next
   * name was sent as its own search ("j", "jo", "joao"...) and each one answered
   * "no routes" while the rider was still typing.
   */
  const editOrigin = (value: string) => {
    setOrigin(value);
    if (value !== origin && !knownPlaces.has(foldStopName(value))) {
      setSearchEnabled(false);
    }
  };
  const editDestination = (value: string) => {
    setDestination(value);
    if (value !== destination && !knownPlaces.has(foldStopName(value))) {
      setSearchEnabled(false);
    }
  };

  const openDirections = () => {
    if (!isOnline) {
      return;
    }
    router.push({
      pathname: '/(tabs)/transit/directions',
      params: {
        origin,
        destination,
        day,
        start: time.replace(':', 'h'),
      },
    });
  };

  /**
   * A search the rider picked from a saved shortcut rather than typed.
   *
   * Identical to pressing Search, deliberately: the favourites sheet now opens
   * from the planner rather than from under the results, so there is no longer
   * a reason for a picked search to behave differently from a typed one — it
   * fills the same boxes, spins the same button and lands on the same answer.
   */
  const applySearch = (nextOrigin: string, nextDestination: string) => {
    runSearch(nextOrigin, nextDestination);
  };

  /**
   * A search arriving from elsewhere in the app — today, a saved search picked
   * in the profile modal.
   *
   * Prefilling the form is not what the rider asked for; they picked a route
   * they already know and want the times. So this enables the query and makes
   * the same move to the results the Search button does, leaving the trip
   * through the modal indistinguishable from typing it here and pressing
   * Search.
   *
   * Gated on `searchAt` rather than on origin+destination being present, so a
   * plain `?origin=&destination=` deep link keeps its current behaviour of
   * filling the form and waiting for the rider.
   */
  useEffect(() => {
    if (!searchParam(params.searchAt) || !origin || !destination) {
      return;
    }
    setSearchEnabled(true);
    rollSearchInterstitial();
    presentSearchStart(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.searchAt, origin, destination]);

  const showSearching = (search.isFetching && !hasResults) || answerHeld;
  const showEmptyResults =
    searchEnabled && !answerHeld && !search.isFetching && search.data && search.data.length === 0;
  // Offer the retry only when a change of bus would actually find something.
  // `transfersAvailable` is undefined when there is no honest number to show
  // (transfers were already allowed, or the API is too old to say) and 0 when a
  // change genuinely would not help — neither should promise a rider anything.
  const canOfferTransfers = Boolean(
    showEmptyResults && !allowTransfers && (search.transfersAvailable ?? 0) > 0,
  );
  // A late-time search can legitimately find nothing after the chosen hour
  // while service still runs earlier in the day — that is not "no route
  // between these stops" and must not say so. Checked after the transfers
  // offer: if turning transfers on would already find something, that is the
  // more useful prompt.
  const canOfferWholeDay = Boolean(
    showEmptyResults && !canOfferTransfers && (search.earlierJourneysAvailable ?? 0) > 0,
  );
  // A name the server did not recognise: "no routes between these stops" would
  // blame the timetable for a typo, so the suggestions replace that message.
  const suggestions = showEmptyResults ? search.suggestions : undefined;
  const showInstructions = !searchEnabled && !hasResults;

  return (
    <Screen withStackHeader>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onScroll={adViewport.onScroll}
        scrollEventThrottle={adViewport.scrollEventThrottle}
      >
        <TransitWebShell>
          {!isOnline && !canSearchOffline ? (
            <Banner
              variant="offline"
              icon={WifiOff}
              message={isPremium ? t('offlineSearchNoCacheBody') : t('offlinePremiumRequired')}
            />
          ) : null}

          <ActiveTrackingSection />
          <PinnedRoutesSection onSelect={(o, d) => applySearch(o, d)} />

          <AdBanner on="home" slot="top" />

          {/* Renders nothing until the server arms a cutover instant (03 §2). */}
          <ScheduleChangeBanner />

          {/* Directly under the banner, because it is the same subject: the
              banner says the timetables are changing, this offers to tell them
              on the day without needing the app open. Renders nothing unless an
              announcement is genuinely pending and permission is absent. */}
          <ServiceAnnouncementPrompt />

          {/* Below the schedule banner on purpose: the network map shows the NEW
              timetables, so the "these are not in force yet" warning has to be
              read first or the map quietly contradicts it. */}
          {/* Map and "Ao vivo" share one row to keep the hub short: the live
              entry answers the next question the map raises ("where are they
              now"), so they read as a pair. Each half stretches to fill when the
              other is absent. No margin — TransitWebShell's column gap spaces it. */}
          {hasMaps || showLiveEntry ? (
            <View style={styles.mapLiveRow}>
              {hasMaps ? (
                <View style={styles.mapLiveCell}>
                  <TransitMapLinks stopsCount={stops.length} />
                </View>
              ) : null}
              {showLiveEntry ? (
                <View style={styles.mapLiveCell}>
                  <AzoresbusLiveHubCard
                    enabled={liveEntryEnabled}
                    isOnline={isOnline}
                    vehicleCount={azoresbusLive.count}
                    isLoading={liveCounts.isLoading}
                    onPress={() => {
                      void openLiveTracking({ source: 'transit_hub' });
                    }}
                  />
                </View>
              ) : null}
            </View>
          ) : null}

          <View>
          {!stopsLoading || !isOnline ? (
            <TransitPlannerCard
              origin={origin}
              destination={destination}
              date={date}
              time={time}
              stops={stops}
              isOnline={canSearchOffline}
              directionsOnline={isOnline}
              // A cached answer never sets isFetching, so while it is held the
              // button would sit idle beside a screen that says it is searching.
              searching={search.isFetching || answerHeld}
              allowTransfers={allowTransfers}
              onOriginChange={editOrigin}
              onDestinationChange={editDestination}
              onDateChange={setDate}
              onTimeChange={setTime}
              onSearch={runSearch}
              onDirections={openDirections}
              onAllowTransfersChange={setAllowTransfers}
              onFavoriteSelect={(o, d) => applySearch(o, d)}
            />
          ) : (
            <ActivityIndicator color={theme.primary} style={{ marginVertical: space.xl }} />
          )}
          </View>

          <View
            onLayout={(event) => {
              resultsY.current = event.nativeEvent.layout.y;
              // The wrapper just grew to hold the searching state (or the
              // results themselves, on a cache hit) — now the scroll can land.
              if (scrollWhenResultsLayout.current && event.nativeEvent.layout.height > 0) {
                scrollWhenResultsLayout.current = false;
                scrollToResults();
              }
            }}
          >
          {showSearching ? <SearchingState variant="journeys" date={date} /> : null}

          {showEmptyResults ? (
            suggestions ? (
              <DidYouMean
                origin={origin}
                destination={destination}
                suggestions={suggestions}
                onPick={applySearch}
              />
            ) : canOfferTransfers ? (
              <EmptyState
                icon={Shuffle}
                title={t('noDirectRoutesMessage', { origin, destination })}
                description={t('noDirectRoutesSubtitle', {
                  count: search.transfersAvailable ?? 0,
                })}
                actionLabel={t('enableTransfersButton')}
                onAction={() => setAllowTransfers(true)}
              />
            ) : canOfferWholeDay ? (
              <EmptyState
                icon={Clock}
                title={t('noRoutesAfterTimeMessage', { time })}
                actionLabel={t('noRoutesAfterTimeAction')}
                onAction={() => setTime(DEFAULT_SEARCH_TIME)}
              />
            ) : (
              <EmptyState
                icon={Bus}
                title={t('noRoutesMessage', { origin, destination })}
                description={t('noRoutesSubtitle')}
                actionLabel={isOnline ? t('tryDirectionsButton') : undefined}
                onAction={isOnline ? openDirections : undefined}
              />
            )
          ) : null}

          {/* Visitors only: other in-app ways to make the trip. Renders nothing
              for a local rider. The plain "no connection" state above already
              has its own directions button, so the card does not repeat it. */}
          {showEmptyResults ? (
            <TransitAlternativesCard
              origin={origin}
              destination={destination}
              directionsAlreadyOffered={!suggestions && !canOfferTransfers && !canOfferWholeDay}
              onDirections={openDirections}
            />
          ) : null}

          {/* A results view always carries one native ad. With no journeys to
              interleave it with, it sits under the empty state. On screen from
              the start, so it loads at once — no viewport provider needed. */}
          {showEmptyResults ? <AdBanner on="home" slot="inline-end" format="native" /> : null}

          {showRouteWeather && !answerHeld && routeWeather.data?.origin && routeWeather.data.destination ? (
            <RouteWeatherGrid
              origin={routeWeather.data.origin}
              destination={routeWeather.data.destination}
            />
          ) : null}

          {/* The caveat rides with the RESULTS, not the screen (03 §3). */}
          {hasResults && !answerHeld ? <SchedulePreviewStrip /> : null}

          {hasResults && !answerHeld && search.data ? (
            <AdViewportProvider value={adViewport.value}>
              <RouteResults
                results={search.data}
                searchDay={day}
                origin={origin}
                destination={destination}
              />
            </AdViewportProvider>
          ) : null}
          </View>

          {showInstructions ? <TransitPricesLink /> : null}
          {showInstructions && showMinibus ? <MinibusTransitLink /> : null}
          {showInstructions && showMinibus && showHopOnOff ? (
            <HopOnHopOffCtaRow source="transit" />
          ) : null}
          {showInstructions ? <TransitInstructionCard /> : null}
          {showInstructions ? <AdBanner on="home" slot="instructions" format="native" /> : null}
        </TransitWebShell>
      </ScrollView>
      {/* `ready` deliberately does not wait for the fetch — see rollSearchInterstitial. */}
      <InterstitialOrchestrator trigger={interstitialTrigger} ready={searchEnabled} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: space.md,
    paddingBottom: space['4xl'],
    alignItems: 'center',
  },
  mapLiveRow: {
    flexDirection: 'row',
    gap: space.sm,
    alignSelf: 'stretch',
  },
  mapLiveCell: { flex: 1 },
});
