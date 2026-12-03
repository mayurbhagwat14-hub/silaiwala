import React, { useState, useEffect, useCallback, useRef } from 'react';
import { GoogleMap, Marker, DirectionsRenderer, Polyline } from '@react-google-maps/api';
import { detailedRoutePath } from '../utils/routePath';
import { Navigation, Clock, MapPin, Loader2, Bike, Ruler } from 'lucide-react';

const containerStyle = { width: '100%', height: '100%' };
const defaultCenter = { lat: 28.6139, lng: 77.2090 };

const toValidCoord = (loc) => {
  if (!loc) return null;
  const lat = Number(loc.lat ?? loc.latitude);
  const lng = Number(loc.lng ?? loc.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
    return null;
  }
  return { lat, lng };
};

// Rider on a scooter (inline, so the map never depends on a third-party image host)
const RIDER_BIKE_ICON = `data:image/svg+xml;utf-8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">
  <circle cx="24" cy="24" r="22" fill="#6A2A8C" fill-opacity="0.22"/>
  <circle cx="24" cy="24" r="16" fill="#6A2A8C" stroke="#FFFFFF" stroke-width="2.5"/>
  <circle cx="17.5" cy="28.5" r="3" fill="none" stroke="#FFFFFF" stroke-width="2"/>
  <circle cx="30.5" cy="28.5" r="3" fill="none" stroke="#FFFFFF" stroke-width="2"/>
  <path d="M17.5 28.5h6l3-7h3.5M26.5 21.5l4 7M21 21.5h4" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`)}`;

// Re-route only when the rider really moved or the route got old (saves Directions calls
// and stops the map from jumping on every GPS tick)
const REROUTE_DISTANCE_M = 120;
const REROUTE_AFTER_MS = 60000;

const metersBetween = (a, b) => {
  if (!a || !b) return Infinity;
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

/** Glides a marker from its last position to the new one instead of jumping */
const useAnimatedPosition = (target, durationMs = 1000) => {
  const [pos, setPos] = useState(target);
  const fromRef = useRef(target);
  const frameRef = useRef(null);

  useEffect(() => {
    if (!target) { setPos(null); fromRef.current = null; return undefined; }
    const from = fromRef.current;
    // First fix, or a big jump (e.g. GPS correction): place directly
    if (!from || metersBetween(from, target) > 500) {
      fromRef.current = target;
      setPos(target);
      return undefined;
    }
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / durationMs);
      const ease = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
      const next = { lat: from.lat + (target.lat - from.lat) * ease, lng: from.lng + (target.lng - from.lng) * ease };
      fromRef.current = next;
      setPos(next);
      if (t < 1) frameRef.current = requestAnimationFrame(step);
    };
    cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameRef.current);
  }, [target?.lat, target?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  return pos;
};

const EXECUTIVE_MARKER_SVG = `data:image/svg+xml;utf-8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">
  <circle cx="24" cy="24" r="22" fill="#843D9B" fill-opacity="0.25"/>
  <circle cx="24" cy="24" r="16" fill="#843D9B" stroke="#FFFFFF" stroke-width="2.5"/>
  <path d="M18 24 L30 24 M21 21 L21 24 M24 20 L24 24 M27 21 L27 24" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/>
</svg>
`)}`;

const DESTINATION_PIN_SVG = `data:image/svg+xml;utf-8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="42" height="50" viewBox="0 0 42 50">
  <defs>
    <filter id="shadow" x="-20%" y="-10%" width="140%" height="140%">
      <feDropShadow dx="0" dy="3" stdDeviation="3" flood-opacity="0.35"/>
    </filter>
  </defs>
  <path d="M21 2 C11 2 3 10 3 20 C3 33 21 48 21 48 C21 48 39 33 39 20 C39 10 31 2 21 2 Z" fill="#EF4444" stroke="#FFFFFF" stroke-width="2.5" filter="url(#shadow)"/>
  <circle cx="21" cy="19" r="7" fill="#FFFFFF"/>
  <circle cx="21" cy="19" r="4" fill="#EF4444"/>
</svg>
`)}`;

/**
 * DeliveryBoyLiveMap - Renders true road-following Google Maps DRIVING route
 * (Zomato/Swiggy style) between active partner/executive and destination.
 */
const DeliveryBoyLiveMap = ({
  currentLocation,
  riderLocation,
  fallbackOrigin,
  destination,
  destinationAddress,
  previewRoute,
  isLoaded,
  height = '400px',
  trackingType = 'delivery', // 'delivery' | 'measurement'
  onRouteCalculated,
  showOverlay = true, // floating 'Live Delivery Route' bar
  rounded = true, // card look; false = edge-to-edge (full-screen navigation)
  recenterKey = 0, // bump to fit the route again
  edgePadding = null, // { top, bottom, left, right } — room for overlays on top of the map
}) => {
  const [directions, setDirections] = useState(null);
  const [previewDirections, setPreviewDirections] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null);
  const [isCalculatingRoute, setIsCalculatingRoute] = useState(false);
  const [routeEndLocation, setRouteEndLocation] = useState(null);

  const onRouteCalculatedRef = useRef(onRouteCalculated);
  onRouteCalculatedRef.current = onRouteCalculated;
  const mapRef = useRef(null);

  // Normalize origin location
  const rawOrigin = currentLocation?.lat || currentLocation?.latitude
    ? currentLocation
    : riderLocation?.lat || riderLocation?.latitude
      ? riderLocation
      : fallbackOrigin;

  const activeOrigin = toValidCoord(rawOrigin);
  const activeDest = toValidCoord(destination);
  const animatedOrigin = useAnimatedPosition(activeOrigin);

  // Where / when / to what the current route was computed
  const lastRouteRef = useRef({ origin: null, at: 0, destKey: null });
  const destKey = activeDest ? `${activeDest.lat.toFixed(5)},${activeDest.lng.toFixed(5)}` : destinationAddress || null;

  const runNavRoute = useCallback(async () => {
    if (!isLoaded || !window.google?.maps?.DirectionsService) return;
    if (!activeOrigin) return;
    if (!activeDest && !destinationAddress) return;

    const last = lastRouteRef.current;
    const sameDest = last.destKey === destKey;
    const movedLittle = metersBetween(last.origin, activeOrigin) < REROUTE_DISTANCE_M;
    const fresh = Date.now() - last.at < REROUTE_AFTER_MS;
    if (sameDest && movedLittle && fresh) return;
    lastRouteRef.current = { origin: activeOrigin, at: Date.now(), destKey };

    setIsCalculatingRoute(true);
    const directionsService = new window.google.maps.DirectionsService();
    const routeDestination = activeDest
      ? { lat: activeDest.lat, lng: activeDest.lng }
      : destinationAddress;

    try {
      directionsService.route(
        {
          origin: { lat: activeOrigin.lat, lng: activeOrigin.lng },
          destination: routeDestination,
          travelMode: window.google.maps.TravelMode.DRIVING,
        },
        (result, status) => {
          setIsCalculatingRoute(false);
          if (status === window.google.maps.DirectionsStatus.OK && result?.routes?.[0]?.legs?.[0]) {
            setDirections(result);
            const leg = result.routes[0].legs[0];
            const endLoc = { lat: leg.end_location.lat(), lng: leg.end_location.lng() };
            setRouteEndLocation(endLoc);

            const info = {
              distance: leg.distance.text,
              duration: leg.duration.text,
              distanceValue: leg.distance.value,
            };
            setRouteInfo(info);
            onRouteCalculatedRef.current?.(info);
          } else {
            console.warn('Driving directions could not be calculated:', status);
            // Do not render hawa-mai straight line; keep clean map with markers
            setDirections(null);
            onRouteCalculatedRef.current?.({ distance: 'Calculating...', duration: '', distanceValue: -1 });
          }
        }
      );
    } catch (err) {
      console.error('DirectionsService error:', err);
      setIsCalculatingRoute(false);
    }
  }, [
    activeOrigin?.lat,
    activeOrigin?.lng,
    activeDest?.lat,
    activeDest?.lng,
    destinationAddress,
    destKey,
    isLoaded,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    runNavRoute();
  }, [runNavRoute]);

  // Preview route for prior stages (if supplied)
  useEffect(() => {
    if (!isLoaded || !window.google?.maps?.DirectionsService || !previewRoute) {
      setPreviewDirections(null);
      return;
    }

    const { origin, destination: dest, originAddress, destAddress } = previewRoute;
    const o = toValidCoord(origin) || originAddress;
    const d = toValidCoord(dest) || destAddress;
    if (!o || !d) return;

    const directionsService = new window.google.maps.DirectionsService();
    directionsService.route(
      {
        origin: o,
        destination: d,
        travelMode: window.google.maps.TravelMode.DRIVING,
      },
      (result, status) => {
        if (status === window.google.maps.DirectionsStatus.OK) {
          setPreviewDirections(result);
        }
      }
    );
  }, [isLoaded, previewRoute]);

  const markerDest = routeEndLocation || activeDest;

  // Keep the moving rider on screen without re-fitting the whole route every GPS tick
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !activeOrigin || !window.google) return;
    const bounds = map.getBounds?.();
    if (bounds && !bounds.contains(activeOrigin)) map.panTo(activeOrigin);
  }, [activeOrigin?.lat, activeOrigin?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fit bounds cleanly with comfortable padding: on a new route, a new destination or "recenter"
  const hasOrigin = Boolean(activeOrigin);
  useEffect(() => {
    if (!mapRef.current || !window.google) return;

    if (directions?.routes?.[0]?.bounds) {
      mapRef.current.fitBounds(directions.routes[0].bounds, edgePadding || {
        top: 60,
        bottom: 60,
        left: 60,
        right: 60,
      });
      return;
    }

    if (previewDirections?.routes?.[0]?.bounds) {
      mapRef.current.fitBounds(previewDirections.routes[0].bounds, {
        top: 60,
        bottom: 60,
        left: 60,
        right: 60,
      });
      return;
    }

    if (activeOrigin && markerDest) {
      const bounds = new window.google.maps.LatLngBounds();
      bounds.extend({ lat: activeOrigin.lat, lng: activeOrigin.lng });
      bounds.extend({ lat: markerDest.lat, lng: markerDest.lng });
      mapRef.current.fitBounds(bounds, edgePadding || {
        top: 70,
        bottom: 70,
        left: 70,
        right: 70,
      });
    }
  }, [directions, previewDirections, hasOrigin, markerDest?.lat, markerDest?.lng, recenterKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isLoaded) {
    return (
      <div style={{ height }} className="bg-slate-100 rounded-3xl flex flex-col items-center justify-center p-6 text-center space-y-2">
        <Loader2 className="w-7 h-7 text-[#843D9B] animate-spin" />
        <p className="text-xs font-bold text-slate-500">Loading Navigation Map...</p>
      </div>
    );
  }

  const center = activeOrigin || activeDest || defaultCenter;
  const routePath = detailedRoutePath(directions);

  return (
    <div style={{ height }} className={rounded ? 'rounded-3xl overflow-hidden border border-slate-200/80 shadow-md relative bg-slate-50' : 'overflow-hidden relative bg-slate-50'}>
      <GoogleMap
        mapContainerStyle={containerStyle}
        center={center}
        zoom={14}
        onLoad={(map) => { mapRef.current = map; }}
        options={{
          disableDefaultUI: true,
          zoomControl: showOverlay,
          gestureHandling: 'greedy',
          styles: [
            { featureType: 'poi', stylers: [{ visibility: 'off' }] },
            { featureType: 'transit', stylers: [{ visibility: 'off' }] },
            {
              featureType: 'road',
              elementType: 'geometry',
              stylers: [{ lightness: 20 }]
            }
          ],
        }}
      >
        {/* Preview directions (grey subtle path) */}
        {previewDirections && (
          <DirectionsRenderer
            directions={previewDirections}
            options={{
              suppressMarkers: true,
              preserveViewport: !directions,
              polylineOptions: {
                strokeColor: '#94A3B8',
                strokeWeight: 4,
                strokeOpacity: 0.5,
              },
            }}
          />
        )}

        {/* Casing / Shadow line for active route (Zomato-style depth) */}
        {routePath && (
          <Polyline
            path={routePath}
            options={{
              strokeColor: '#3B0764',
              strokeOpacity: 0.22,
              strokeWeight: 9,
              zIndex: 1,
            }}
          />
        )}

        {/* Primary Active Driving Polyline */}
        {directions && (
          <DirectionsRenderer
            directions={directions}
            options={{
              suppressMarkers: true,
              suppressPolylines: true, // the line below follows every road (steps), not the simplified overview
              preserveViewport: !!edgePadding, // our fitBounds applies the padding
            }}
          />
        )}
        {routePath && (
          <Polyline
            path={routePath}
            options={{ strokeColor: '#843D9B', strokeWeight: 5.5, strokeOpacity: 1, zIndex: 2 }}
          />
        )}

        {/* Destination Pin (Custom Styled) */}
        {markerDest && (
          <Marker
            position={markerDest}
            icon={window.google ? {
              url: DESTINATION_PIN_SVG,
              scaledSize: new window.google.maps.Size(36, 42),
              anchor: new window.google.maps.Point(18, 42),
            } : undefined}
            zIndex={50}
          />
        )}

        {/* Active Origin / Moving Partner Marker */}
        {animatedOrigin && (
          <Marker
            position={animatedOrigin}
            icon={window.google ? {
              url: trackingType === 'measurement' ? EXECUTIVE_MARKER_SVG : RIDER_BIKE_ICON,
              scaledSize: trackingType === 'measurement'
                ? new window.google.maps.Size(44, 44)
                : new window.google.maps.Size(44, 44),
              anchor: trackingType === 'measurement'
                ? new window.google.maps.Point(22, 22)
                : new window.google.maps.Point(22, 22),
            } : undefined}
            zIndex={100}
          />
        )}
      </GoogleMap>

      {/* Floating Zomato-Style Live Route Status Bar */}
      {showOverlay && <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none z-10">
        <div className="bg-white/95 backdrop-blur-md px-3.5 py-2 rounded-2xl shadow-lg border border-purple-100 flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-xl bg-purple-50 text-[#843D9B] flex items-center justify-center font-bold">
            {trackingType === 'measurement' ? <Ruler size={15} /> : <Bike size={15} />}
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-[11.5px] font-black uppercase tracking-wider text-gray-800">
                {trackingType === 'measurement' ? 'Executive Driving Route' : 'Live Delivery Route'}
              </span>
            </div>
            <p className="text-[12.5px] font-semibold text-gray-500 leading-tight">
              {isCalculatingRoute
                ? 'Routing via road...'
                : routeInfo
                  ? `${routeInfo.duration} (${routeInfo.distance}) via fastest road`
                  : 'Fastest road navigation'}
            </p>
          </div>
        </div>

        {routeInfo?.duration && (
          <div className="bg-[#843D9B] text-white px-3 py-1.5 rounded-xl shadow-lg font-black text-xs flex items-center gap-1.5">
            <Clock size={13} />
            <span>{routeInfo.duration}</span>
          </div>
        )}
      </div>}
    </div>
  );
};

export default DeliveryBoyLiveMap;
