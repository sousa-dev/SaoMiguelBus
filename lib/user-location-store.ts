import { useCallback, useEffect } from 'react';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { logger } from '@/lib/logger';

export type LocationPermission = 'granted' | 'denied' | 'undetermined';
export type UserCoords = { lat: number; lng: number };

/**
 * How stale a cached fix may be and still be worth seeding with. A few minutes
 * of walking cannot move a rider past more than a stop or two, and the live
 * watcher overwrites it as soon as it has anything better.
 */
const LAST_KNOWN_MAX_AGE_MS = 5 * 60 * 1000;

type UserLocationState = {
  coords: UserCoords | null;
  permission: LocationPermission;
};

const useStore = create<UserLocationState>(() => ({
  coords: null,
  permission: 'undetermined',
}));

/**
 * One watcher for the whole app, reference-counted.
 *
 * Every map wants the blue dot, and several can be mounted at once — a screen
 * of expanded journey cards is a screen of maps. A watcher per map would be a
 * GPS subscription per map, so they all share this one: it starts when the
 * first map asks and stops when the last one goes away.
 */
let subscribers = 0;
let watcher: { remove: () => void } | null = null;
let starting = false;

async function ensureWatching(prompt: boolean): Promise<void> {
  if (watcher || starting || Platform.OS === 'web') {
    return;
  }
  starting = true;
  try {
    const Location = await import('expo-location');

    // Read the permission WITHOUT prompting first. Opening a screen that
    // happens to contain a map is not consent to be asked for location; only
    // a deliberate tap on the locate control is (`prompt`).
    let { status } = await Location.getForegroundPermissionsAsync();
    if (status !== 'granted') {
      if (!prompt) {
        return;
      }
      ({ status } = await Location.requestForegroundPermissionsAsync());
    }
    if (status !== 'granted') {
      useStore.setState({ permission: 'denied' });
      return;
    }
    useStore.setState({ permission: 'granted' });

    // Seed before watching. `watchPositionAsync` reports on a NEW fix — its
    // `distanceInterval` is 50 metres — so someone standing still would other-
    // wise see nothing at all, sometimes for as long as they stand there.
    try {
      const cached = await Location.getLastKnownPositionAsync({
        maxAge: LAST_KNOWN_MAX_AGE_MS,
      });
      if (cached) {
        useStore.setState({
          coords: { lat: cached.coords.latitude, lng: cached.coords.longitude },
        });
      } else {
        // Nothing cached (a fresh boot, or location just switched on): ask for
        // one outright rather than leaving a map that never says where you are.
        const fresh = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (fresh) {
          useStore.setState({
            coords: { lat: fresh.coords.latitude, lng: fresh.coords.longitude },
          });
        }
      }
    } catch (error) {
      logger.warn('user location initial fix failed', error);
    }

    const subscription = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Balanced, distanceInterval: 50, timeInterval: 10000 },
      (position) =>
        useStore.setState({
          coords: { lat: position.coords.latitude, lng: position.coords.longitude },
        }),
    );

    // Everyone may have unmounted while we were awaiting permission.
    if (subscribers === 0) {
      subscription.remove();
      return;
    }
    watcher = subscription;
  } catch (error) {
    logger.warn('user location watch failed', error);
    useStore.setState({ permission: 'denied' });
  } finally {
    starting = false;
  }
}

function releaseWatcher(): void {
  if (subscribers > 0 || !watcher) {
    return;
  }
  watcher.remove();
  watcher = null;
}

export type UseUserLocation = UserLocationState & {
  /** Prompt for permission — the locate control's first tap, never automatic. */
  request: () => void;
};

/**
 * The viewer's position for a map, without ever prompting on its own.
 *
 * Already granted (anywhere else in the app) means the dot and any walking
 * distances appear with no prompt and no tap. Otherwise nothing is requested
 * until `request()` runs.
 */
export function useUserLocation({ enabled = true }: { enabled?: boolean } = {}): UseUserLocation {
  const coords = useStore((state) => state.coords);
  const permission = useStore((state) => state.permission);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    subscribers += 1;
    void ensureWatching(false);
    return () => {
      subscribers -= 1;
      releaseWatcher();
    };
  }, [enabled]);

  const request = useCallback(() => {
    void ensureWatching(true);
  }, []);

  return { coords, permission, request };
}

/** Test-only: drop the shared watcher and its state. */
export function resetUserLocationForTests(): void {
  watcher?.remove();
  watcher = null;
  subscribers = 0;
  starting = false;
  useStore.setState({ coords: null, permission: 'undetermined' });
}
