import React, { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';

import { AdBanner } from '@/features/ads/components/AdBanner';
import { JourneyCard } from '@/features/transit/components/JourneyCard';
import { RouteResultsToolbar } from '@/features/transit/components/RouteResultsToolbar';
import { space } from '@/lib/tokens';
import type { TransitJourney } from '@/lib/types';

type Props = {
  results: TransitJourney[];
  searchDay: string;
  origin: string;
  destination: string;
};

export function RouteResults({ results, searchDay, origin, destination }: Props) {
  if (results.length === 0) {
    return null;
  }

  // The inline rule (after every 2nd card, never after the last) first fires
  // at index 1, so fewer than 3 results would render no ad at all. A results
  // list always carries at least one native ad; short lists take it at the end.
  const hasInlineAd = results.length >= 3;

  return (
    <View style={styles.wrap}>
      <RouteResultsToolbar origin={origin} destination={destination} />
      {results.map((journey, index) => {
        // Mirror the webapp: insert an inline ad after every 2 result cards
        // (never after the last one). Premium/offline users render nothing.
        const showInlineAd = (index + 1) % 2 === 0 && index < results.length - 1;
        return (
          <Fragment key={journey.id}>
            <JourneyCard journey={journey} searchDay={searchDay} />
            {showInlineAd ? (
              <AdBanner on="home" slot={`inline-${index}`} format="native" />
            ) : null}
          </Fragment>
        );
      })}
      {!hasInlineAd ? <AdBanner on="home" slot="inline-end" format="native" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md, marginTop: space.sm },
});
