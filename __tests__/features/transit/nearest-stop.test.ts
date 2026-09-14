import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { JourneyMapPin } from '@/features/transit/lib/journey-map-data';
import {
  CLOSER_STOP_MIN_SAVING_METRES,
  formatWalkDistance,
  nearestStops,
  shouldIncludeUserInBounds,
} from '@/features/transit/lib/nearest-stop';

// Roughly 0.001° of latitude is 111 m; the pins below sit on one meridian so
// the distances are easy to reason about.
const LNG = -25.67;
const pin = (
  id: number,
  kind: JourneyMapPin['kind'],
  lat: number,
  legIndex = 0,
): JourneyMapPin => ({
  id: `p${id}`,
  kind,
  legIndex,
  stopId: id,
  name: `Stop ${id}`,
  time: '10:00',
  coordinate: { latitude: lat, longitude: LNG },
  step: id,
  color: '#000',
});

const direct: JourneyMapPin[] = [
  pin(1, 'board', 37.740),
  pin(2, 'stop', 37.745),
  pin(3, 'stop', 37.750),
  pin(4, 'alight', 37.760),
];

describe('nearestStops', () => {
  it('measures the boarding stop and finds no closer stop when standing at it', () => {
    const result = nearestStops(direct, { lat: 37.740, lng: LNG });
    assert.equal(result.boarding.length, 1);
    assert.equal(result.boarding[0].pin.stopId, 1);
    assert.ok(result.boarding[0].metres < 1);
    assert.equal(result.nearest?.pin.stopId, 1);
    assert.equal(result.closer, null);
  });

  it('suggests an intermediate stop when it saves a real walk', () => {
    // 20 m from stop 3, ~1.1 km from the boarding stop.
    const result = nearestStops(direct, { lat: 37.75018, lng: LNG });
    assert.equal(result.closer?.pin.stopId, 3);
    assert.ok(result.closer!.savesMetres >= CLOSER_STOP_MIN_SAVING_METRES);
  });

  it('stays quiet when the closer stop barely saves anything', () => {
    // Halfway between stop 1 (board) and stop 2, 555 m from each; stop 2 is
    // nearer by well under the threshold.
    const result = nearestStops(direct, { lat: 37.7428, lng: LNG });
    assert.equal(result.nearest?.pin.stopId, 2);
    assert.equal(result.closer, null);
  });

  it('lists both boarding stops of a two-bus journey, in order', () => {
    const twoLegs: JourneyMapPin[] = [
      pin(1, 'board', 37.740),
      pin(2, 'change', 37.750, 1),
      pin(3, 'alight', 37.760, 1),
    ];
    const result = nearestStops(twoLegs, { lat: 37.7501, lng: LNG });
    assert.deepEqual(
      result.boarding.map((b) => b.pin.stopId),
      [1, 2],
    );
    // The change is closer than the first boarding stop by ~1.1 km, so it is
    // offered as the closer stop as well.
    assert.equal(result.closer?.pin.stopId, 2);
  });

  it('still measures everything when the user is far away', () => {
    const result = nearestStops(direct, { lat: 37.9, lng: LNG });
    assert.ok(result.boarding[0].metres > 15000);
    assert.equal(shouldIncludeUserInBounds(result), false);
  });

  it('includes a nearby user in the framing', () => {
    const result = nearestStops(direct, { lat: 37.742, lng: LNG });
    assert.equal(shouldIncludeUserInBounds(result), true);
    assert.equal(shouldIncludeUserInBounds(null), false);
  });

  it('handles a journey with no pins', () => {
    const result = nearestStops([], { lat: 37.74, lng: LNG });
    assert.deepEqual(result, { boarding: [], nearest: null, closer: null });
  });
});

describe('formatWalkDistance', () => {
  it('rounds short walks to ten metres', () => {
    assert.equal(formatWalkDistance(347), '350 m');
    assert.equal(formatWalkDistance(3), '10 m');
  });

  it('switches to kilometres with one decimal in the locale', () => {
    assert.equal(formatWalkDistance(1234, 'en'), '1.2 km');
    assert.equal(formatWalkDistance(1234, 'pt'), '1,2 km');
    assert.equal(formatWalkDistance(3000, 'en'), '3 km');
  });
});
