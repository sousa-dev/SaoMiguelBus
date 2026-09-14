import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  type ElementRef,
} from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Polyline } from 'react-native-maps';
import { useTranslation } from 'react-i18next';
import { CloudOff, Map as MapIcon } from 'lucide-react-native';

import { OsmMapView } from '@/components/OsmMapView';
import { AzoresbusVehicleMarker } from '@/features/azoresbus/components/AzoresbusVehicleMarker';
import { AZORESBUS_VEHICLE_MARKER_SIZE } from '@/features/azoresbus/lib/vehicle-marker-overlay';
import { JourneyMapMarker } from '@/features/transit/components/JourneyMapMarker';
import { useJourneyGeometry } from '@/features/transit/hooks/useJourneyGeometry';
import {
  buildJourneyMapData,
  isMappable,
  journeyMapCoordinates,
  type JourneyMapData,
  type JourneyMapPin,
} from '@/features/transit/lib/journey-map-data';
import type { JourneyLiveVehicle } from '@/features/transit/lib/journey-live-markers';
import { journeyPinOverlay } from '@/features/transit/lib/journey-pin-overlay';
import { nearestStops, shouldIncludeUserInBounds } from '@/features/transit/lib/nearest-stop';
import { vehicleMarkerOverlay } from '@/features/live-tracking/lib/vehicle-marker-overlay';
import { coordinateToRegion, fitRegionForCoordinates } from '@/lib/island-map';
import type { MapOverlaySpec } from '@/lib/map-overlays';
import { useNetwork } from '@/lib/network-provider';
import { radius, space, typography } from '@/lib/tokens';
import { useAppTheme } from '@/lib/theme';
import type { TransitJourney } from '@/lib/types';

const PREVIEW_HEIGHT = 200;

/**
 * How tight the map goes when a stop is picked. Close enough to see which side
 * of the road the pole is on — the question the stop page then answers in full.
 */
const FOCUS_DELTA = 0.0035;

export type JourneyMapHandle = {
  focusStop: (pin: JourneyMapPin) => void;
  centerOnUser: () => void;
};

type Props = {
  journey: TransitJourney;
  /** `preview` sits in the card and is not interactive; `full` fills a screen. */
  variant?: 'preview' | 'full';
  highlightedStopId?: number | null;
  onStopPress?: (pin: JourneyMapPin) => void;
  onPress?: () => void;
  /** The real bus behind a ride leg, when the AVL feed could attribute one. */
  liveVehicles?: JourneyLiveVehicle[];
  /** The rider's own position, when known — draws the blue dot. */
  userLocation?: { lat: number; lng: number } | null;
  /** Show the locate control at all (both variants may want it). */
  showLocateControl?: boolean;
  /** No fix yet: tapping the (still-shown) locate control asks for one. */
  onRequestLocation?: () => void;
  /** Reports the built pins/lines once geometry resolves — a caller outside
   *  the map (e.g. the card's "nearest boarding stop" line) needs the same
   *  pins this component already fetched, without fetching them again. */
  onData?: (data: JourneyMapData) => void;
};

/**
 * A journey drawn on a map: the real road path per leg, and its stops.
 *
 * Renders nothing at all when there is no geometry — which is every legacy
 * journey, since that network has neither road shapes nor pole positions. That
 * is deliberate: the alternative is joining stops with straight lines, and on
 * legacy's 108 village-level stops that draws a 12.9 km line from Vila Franca
 * to Furnas straight through the caldera. A rider would believe it.
 */
export const JourneyMap = forwardRef<JourneyMapHandle, Props>(function JourneyMap(
  {
    journey,
    variant = 'full',
    highlightedStopId = null,
    onStopPress,
    onPress,
    liveVehicles = [],
    userLocation = null,
    showLocateControl = false,
    onRequestLocation,
    onData,
  },
  ref,
) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { isOnline } = useNetwork();
  const mapRef = useRef<ElementRef<typeof OsmMapView>>(null);

  const { geometries, isLoading } = useJourneyGeometry(journey, isOnline);
  const data = useMemo(
    () => buildJourneyMapData(journey, geometries),
    // `geometries` itself is a fresh array on every call (`useJourneyGeometry`
    // builds it with `results.map(...)`), so depending on the array would
    // recompute — and, worse, re-fire the `onData` effect below — on every
    // render even when nothing changed. The per-leg VALUES are what react-query
    // keeps referentially stable, and a journey has at most two ride legs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [journey, geometries[0], geometries[1]],
  );
  useEffect(() => {
    onData?.(data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  const includeUserInBounds = useMemo(
    () => !!userLocation && shouldIncludeUserInBounds(nearestStops(data.pins, userLocation)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.pins, userLocation?.lat, userLocation?.lng],
  );
  const region = useMemo(() => {
    const coords = journeyMapCoordinates(data);
    if (includeUserInBounds && userLocation) {
      coords.push({ latitude: userLocation.lat, longitude: userLocation.lng });
    }
    return fitRegionForCoordinates(coords, 0.01);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, includeUserInBounds, userLocation?.lat, userLocation?.lng]);

  const androidOverlays = useMemo(
    (): MapOverlaySpec => ({
      markers: [
        ...data.pins.map((pin) =>
          journeyPinOverlay(
            pin,
            pin.stopId === highlightedStopId,
            onStopPress ? () => onStopPress(pin) : undefined,
          ),
        ),
        ...liveVehicles.flatMap((vehicle) => {
          const marker = vehicleMarkerOverlay(vehicle, vehicle.color, vehicle.label, {
            idPrefix: 'transit-live',
            size: AZORESBUS_VEHICLE_MARKER_SIZE,
            pulsing: true,
          });
          return marker ? [marker] : [];
        }),
      ],
      polylines: data.lines.map((line) => ({
        id: line.id,
        coordinates: line.coordinates,
        strokeColor: line.color,
        strokeWidth: variant === 'preview' ? 4 : 5,
      })),
    }),
    [data, highlightedStopId, liveVehicles, onStopPress, variant],
  );

  useImperativeHandle(ref, () => ({
    focusStop(pin: JourneyMapPin) {
      mapRef.current?.animateToRegion(
        coordinateToRegion(
          { lat: pin.coordinate.latitude, lng: pin.coordinate.longitude },
          FOCUS_DELTA,
        ),
        350,
      );
    },
    centerOnUser() {
      if (!userLocation) return;
      mapRef.current?.animateToRegion(coordinateToRegion(userLocation, 0.012), 220);
    },
  }));

  // Tiles come over the network and on Android so does Leaflet itself, so an
  // offline map is a grey box. Say why instead of showing one.
  if (!isOnline) {
    return (
      <Notice
        icon={CloudOff}
        text={t('transitMapOffline')}
        height={variant === 'preview' ? PREVIEW_HEIGHT : undefined}
      />
    );
  }

  if (isLoading) {
    return (
      <View
        style={[
          styles.notice,
          variant === 'preview' ? { height: PREVIEW_HEIGHT } : styles.fill,
          { borderColor: theme.border, backgroundColor: theme.surfaceVariant },
        ]}
      >
        <ActivityIndicator color={theme.primary} />
      </View>
    );
  }

  if (!isMappable(data)) {
    return variant === 'preview' ? null : (
      <Notice icon={MapIcon} text={t('transitMapUnavailable')} />
    );
  }

  const map = (
    <OsmMapView
      ref={mapRef}
      style={styles.fill}
      initialRegion={region}
      scrollEnabled={variant === 'full'}
      zoomEnabled={variant === 'full'}
      androidOverlays={androidOverlays}
      accessibilityLabel={variant === 'preview' ? t('transitOpenMap') : t('transitMapA11y')}
      showsUserLocation={!!userLocation}
      userLocationCoordinate={userLocation}
      centerCoordinate={userLocation}
      showCenterControl={showLocateControl}
      // The preview is a launchpad, not a map to work in: locating yourself is
      // worth a control there, zooming is what the full map is for.
      showZoomControls={variant === 'full'}
      onRequestCenter={showLocateControl ? onRequestLocation : undefined}
      // Preview isn't scrollable, so a tap that doesn't land on a control
      // (those are separate views, drawn above the map and handle their own
      // touch) can safely mean "open the full page" instead of "pan".
      onPress={variant === 'preview' ? onPress : undefined}
    >
      {data.lines.map((line) => (
        <Polyline
          key={line.id}
          coordinates={line.coordinates}
          strokeColor={line.color}
          strokeWidth={variant === 'preview' ? 4 : 5}
        />
      ))}
      {/* iOS only: these are custom views, which the Android extractor drops —
          Android gets the same pins through `androidOverlays` above. */}
      {Platform.OS === 'ios'
        ? data.pins.map((pin) => (
            <JourneyMapMarker
              key={pin.id}
              pin={pin}
              highlighted={pin.stopId === highlightedStopId}
              onPress={onStopPress ? () => onStopPress(pin) : undefined}
            />
          ))
        : null}
      {Platform.OS === 'ios'
        ? liveVehicles.map((vehicle) => (
            <AzoresbusVehicleMarker
              key={`live-${vehicle.id}`}
              vehicle={vehicle}
              pinColor={vehicle.color}
              label={vehicle.label}
              pulsing
            />
          ))
        : null}
    </OsmMapView>
  );

  if (variant === 'preview') {
    // A plain View, not a Pressable wrapping the map: the whole subtree used
    // to be one `box-only` tap target for `onPress`, which also swallowed
    // touches meant for the locate control drawn on top of the map. The map
    // itself now carries `onPress` (see above) and reports a tap only when it
    // doesn't land on one of its own controls, so both keep working.
    return (
      <View style={[styles.mapFrame, { height: PREVIEW_HEIGHT, borderColor: theme.border }]}>
        {map}
        {/* The map body opens the full map too, but only an explicit control
            SAYS so — a preview that silently happens to be tappable is a
            gesture nobody discovers. */}
        {onPress ? (
          <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={t('transitOpenMap')}
            style={[
              styles.openMapButton,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <MapIcon size={14} color={theme.primary} />
            <Text style={[typography.caption, { color: theme.primary, fontWeight: '700' }]}>
              {t('transitOpenMap')}
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return <View style={styles.fill}>{map}</View>;
});

function Notice({
  icon: Icon,
  text,
  height,
}: {
  icon: typeof CloudOff;
  text: string;
  height?: number;
}) {
  const theme = useAppTheme();
  return (
    <View
      style={[
        styles.notice,
        height ? { height } : styles.fill,
        { borderColor: theme.border, backgroundColor: theme.surfaceVariant },
      ]}
    >
      <Icon size={22} color={theme.muted} />
      <Text
        style={[
          typography.caption,
          { color: theme.muted, marginTop: space.sm, textAlign: 'center' },
        ]}
      >
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  /**
   * The MAP frame carries no centring and no padding, and that is load-bearing.
   * `alignItems: 'center'` sizes the cross axis to content, and a `MapView` with
   * `flex: 1` has no intrinsic width — so it collapses to zero width and renders
   * nothing while the absolutely-positioned zoom controls and loading spinner
   * keep painting, which looks exactly like a map that never finishes loading.
   */
  openMapButton: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingVertical: 6,
    paddingHorizontal: space.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  mapFrame: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  /** Text/spinner boxes, which DO want their content centred. */
  notice: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.md,
  },
});
