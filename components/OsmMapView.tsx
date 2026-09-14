import React, { forwardRef, useMemo, useRef, useState } from 'react';
import { LocateFixed, Minus, Plus } from 'lucide-react-native';
import { Platform, StyleSheet, View } from 'react-native';
import MapView, { type MapViewProps, type Region } from 'react-native-maps';
import { useTranslation } from 'react-i18next';

import { AndroidOsmWebMap, type AndroidOsmWebMapHandle } from '@/components/AndroidOsmWebMap';
import { MapControls, type MapControlAction } from '@/components/MapControls';
import { MapLoadingOverlay } from '@/components/MapLoadingOverlay';
import { getIslandMapRegion, coordinateToRegion } from '@/lib/island-map';
import { mergeMapOverlays, mapOverlaysFromChildren, type MapOverlaySpec } from '@/lib/map-overlays';
import { osmMapViewProps } from '@/lib/osm-map-props';
import { useUserLocation } from '@/lib/user-location-store';

export type OsmMapViewProps = MapViewProps & {
  isDark?: boolean;
  showLoadingIndicator?: boolean;
  /** Pan target for the optional center-on-location control. */
  centerCoordinate?: { lat: number; lng: number } | null;
  /** Blue-dot position on Android WebView; defaults to centerCoordinate when omitted. */
  userLocationCoordinate?: { lat: number; lng: number } | null;
  showCenterControl?: boolean;
  /** Off for a small preview map, where zooming is not the point. */
  showZoomControls?: boolean;
  /**
   * Draw the viewer's own position and offer a locate control, without the
   * caller wiring any of it up. On by default: every map in the app wants it,
   * and it costs nothing until permission exists — the dot appears only if
   * location was already granted, and the control only prompts when tapped.
   *
   * Ignored when the caller passes its own `centerCoordinate` /
   * `showsUserLocation` (the live-tracking maps, the location picker), which
   * keep driving the dot themselves.
   */
  autoUserLocation?: boolean;
  /**
   * Shows the locate control even with no fix yet, and routes its tap here
   * instead of `centerOnUser` — the caller's chance to request permission on
   * first tap rather than the map silently doing nothing.
   */
  onRequestCenter?: () => void;
  onMapControlPress?: (action: 'center' | 'zoom_in' | 'zoom_out') => void;
  /** Extra Android overlays when children are wrapper components (traffic / seismic markers). */
  androidOverlays?: MapOverlaySpec;
};

type MapHandle = MapView | AndroidOsmWebMapHandle;

/**
 * iOS: Apple Maps via react-native-maps.
 * Android: Leaflet + OSM tiles in WebView (no Google Maps SDK or logo).
 */
export const OsmMapView = forwardRef<MapHandle, OsmMapViewProps>(function OsmMapView(
  {
    isDark = false,
    showLoadingIndicator = true,
    children,
    androidOverlays,
    provider,
    mapType,
    style,
    initialRegion,
    region,
    centerCoordinate,
    userLocationCoordinate,
    showCenterControl = true,
    showZoomControls = true,
    autoUserLocation = true,
    onRequestCenter,
    onMapControlPress,
    showsUserLocation,
    scrollEnabled = true,
    zoomEnabled = true,
    minZoomLevel,
    maxZoomLevel,
    onMapReady,
    onMapLoaded,
    onRegionChangeComplete,
    onPress,
    onLongPress,
    ...rest
  },
  ref,
) {
  const { t } = useTranslation();
  const mapRef = useRef<MapHandle | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentRegion, setCurrentRegion] = useState<Region | null>(() =>
    isConcreteRegion(region) ? region : initialRegion ?? null,
  );

  const controlledRegion = isConcreteRegion(region) ? region : null;
  const androidOverlaySpec = useMemo(
    () => mergeMapOverlays(androidOverlays ?? { markers: [], polylines: [] }, mapOverlaysFromChildren(children)),
    [androidOverlays, children],
  );
  // Frozen once, for the FIRST HTML build only — `AndroidOsmWebMap` keeps the
  // WebView alive across re-renders and reads this just to boot it, which is
  // what stops the WebView reloading (the old "flashing"). It also backstops
  // the live value below before any real region exists.
  const androidInitialRegionRef = useRef<Region | null>(null);
  if (!androidInitialRegionRef.current) {
    androidInitialRegionRef.current =
      initialRegion ?? controlledRegion ?? currentRegion ?? getIslandMapRegion();
  }
  // Live, unlike the ref above — geometry that resolves after mount (a late
  // leg, a direction swap) flows through here so `AndroidOsmWebMap` can push
  // it to the already-booted WebView instead of leaving Android stuck on
  // whatever region existed at first paint.
  const androidLiveRegion =
    initialRegion ?? controlledRegion ?? currentRegion ?? androidInitialRegionRef.current;

  // A caller that drives the dot itself (the live-tracking maps, the location
  // picker) keeps full control; every other map finds the viewer on its own.
  const callerDrivesLocation = centerCoordinate !== undefined || showsUserLocation !== undefined;
  const auto = useUserLocation({ enabled: autoUserLocation && !callerDrivesLocation });
  const effectiveCenterCoordinate = callerDrivesLocation ? centerCoordinate : auto.coords;
  const effectiveShowsUserLocation = callerDrivesLocation ? showsUserLocation : !!auto.coords;
  const effectiveOnRequestCenter = callerDrivesLocation
    ? onRequestCenter
    : autoUserLocation
      ? auto.request
      : undefined;

  if (Platform.OS === 'web') {
    return null;
  }

  const osm = osmMapViewProps();
  const targetRegion = currentRegion ?? controlledRegion ?? initialRegion ?? null;
  const hideLoading = () => setLoading(false);
  const setRefs = (node: MapHandle | null) => {
    mapRef.current = node;
    if (typeof ref === 'function') {
      ref(node);
    } else if (ref) {
      (ref as React.MutableRefObject<MapHandle | null>).current = node;
    }
  };

  const handleMapReady: MapViewProps['onMapReady'] = (...args) => {
    hideLoading();
    onMapReady?.(...args);
  };

  const handleMapLoaded: MapViewProps['onMapLoaded'] = (...args) => {
    hideLoading();
    onMapLoaded?.(...args);
  };

  const handleRegionChangeComplete: MapViewProps['onRegionChangeComplete'] = (next, details) => {
    setCurrentRegion(next);
    onRegionChangeComplete?.(next, details);
  };

  const zoomBy = (factor: number) => {
    if (!targetRegion) {
      return;
    }
    onMapControlPress?.(factor < 1 ? 'zoom_in' : 'zoom_out');
    const next = {
      ...targetRegion,
      latitudeDelta: targetRegion.latitudeDelta * factor,
      longitudeDelta: targetRegion.longitudeDelta * factor,
    };
    setCurrentRegion(next);
    mapRef.current?.animateToRegion(next, 180);
  };

  const centerOnUser = () => {
    if (!effectiveCenterCoordinate) {
      return;
    }
    onMapControlPress?.('center');
    const next = coordinateToRegion(effectiveCenterCoordinate, 0.012);
    setCurrentRegion(next);
    mapRef.current?.animateToRegion(next, 220);
  };

  const dotCoordinate = userLocationCoordinate ?? effectiveCenterCoordinate;
  const userLocation =
    effectiveShowsUserLocation && dotCoordinate
      ? { latitude: dotCoordinate.lat, longitude: dotCoordinate.lng }
      : null;

  // Zoom is one card with a divider; locating yourself is a separate control
  // and reads as one — the same grouping every map app uses.
  const controlGroups: MapControlAction[][] = [
    ...(showZoomControls
      ? [
          [
            {
              key: 'zoom-in',
              icon: Plus,
              label: t('mapZoomIn'),
              onPress: () => zoomBy(0.55),
            },
            {
              key: 'zoom-out',
              icon: Minus,
              label: t('mapZoomOut'),
              onPress: () => zoomBy(1.8),
            },
          ],
        ]
      : []),
    ...((effectiveCenterCoordinate || effectiveOnRequestCenter) && showCenterControl
      ? [
          [
            {
              key: 'center',
              icon: LocateFixed,
              label: t('mapCenterOnLocation'),
              onPress: effectiveCenterCoordinate ? centerOnUser : effectiveOnRequestCenter!,
            },
          ],
        ]
      : []),
  ];

  if (Platform.OS === 'android') {
    return (
      <View style={style}>
        <AndroidOsmWebMap
          ref={setRefs}
          initialRegion={androidLiveRegion}
          overlays={androidOverlaySpec}
          isDark={isDark}
          scrollEnabled={scrollEnabled}
          zoomEnabled={zoomEnabled}
          minZoomLevel={minZoomLevel}
          maxZoomLevel={maxZoomLevel}
          showsUserLocation={!!effectiveShowsUserLocation}
          userLocation={userLocation}
          onMapReady={(event) => handleMapReady(event)}
          onMapLoaded={(event) => handleMapLoaded(event)}
          onRegionChangeComplete={(next, details) => handleRegionChangeComplete(next, details)}
          onPress={onPress}
          onLongPress={onLongPress}
        />
        <MapControls groups={controlGroups} />
        {showLoadingIndicator ? <MapLoadingOverlay visible={loading} /> : null}
      </View>
    );
  }

  return (
    <View style={style}>
      <MapView
        ref={setRefs}
        style={StyleSheet.absoluteFill}
        {...osm}
        provider={provider ?? osm.provider}
        mapType={mapType ?? osm.mapType}
        initialRegion={initialRegion}
        region={region}
        showsUserLocation={effectiveShowsUserLocation}
        scrollEnabled={scrollEnabled}
        zoomEnabled={zoomEnabled}
        minZoomLevel={minZoomLevel}
        maxZoomLevel={maxZoomLevel}
        onMapReady={handleMapReady}
        onMapLoaded={handleMapLoaded}
        onRegionChangeComplete={handleRegionChangeComplete}
        onPress={onPress}
        onLongPress={onLongPress}
        {...rest}
      >
        {children}
      </MapView>
      <MapControls groups={controlGroups} />
      {showLoadingIndicator ? <MapLoadingOverlay visible={loading} /> : null}
    </View>
  );
});


function isConcreteRegion(value: MapViewProps['region']): value is Region {
  return (
    value != null &&
    typeof value.latitude === 'number' &&
    typeof value.longitude === 'number' &&
    typeof value.latitudeDelta === 'number' &&
    typeof value.longitudeDelta === 'number'
  );
}
