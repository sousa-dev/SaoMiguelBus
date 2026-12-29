import { deriveAreaKey } from '@/lib/stop-areas';
import { foldStopName } from '@/lib/stop-match';
import type { Stop } from '@/lib/types';

/** Every name the search accepts outright: each stop, and each village they belong to. */
export function buildKnownPlaces(stops: readonly Pick<Stop, 'name'>[]): Set<string> {
  const names = new Set<string>();
  for (const { name } of stops) {
    names.add(foldStopName(name));
    const area = deriveAreaKey(name);
    if (area) names.add(foldStopName(area));
  }
  return names;
}
