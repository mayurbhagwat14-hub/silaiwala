// In-app navigation for the rider (Zomato / Google-Maps style):
//  • Overview: road route, distance / ETA, stop details, "Start Navigation"
//  • Navigation: map follows the rider (heading arrow), next-turn banner with live distance,
//    remaining time / distance, auto re-route when off the route, voice prompts, keeps the
//    screen awake, and "Arrived" → marks arrival (generates the OTP) → verification screen.
// The rider's position is pushed to the backend every few seconds so the customer's tracking
// map moves live. Google Maps stays available as a fallback.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { GoogleMap, MarkerF, PolylineF, useJsApiLoader } from '@react-google-maps/api';
import toast from 'react-hot-toast';
import {
  ArrowLeft, Navigation, Phone, Route, Clock, MapPin, Store, User, Loader2, X, Crosshair, Volume2, VolumeX,
  ArrowUp, ArrowUpLeft, ArrowUpRight, CornerUpLeft, CornerUpRight, Undo2, RotateCcw, RotateCw, Merge, Split, Flag,
  ExternalLink, ChevronRight,
} from 'lucide-react';
import { safeBack } from '../../../utils/navigation';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import { getTaskStops, googleNavUrl } from '../utils/taskStops';
import { detailedRoutePath } from '../../../shared/utils/routePath';
import { GOOGLE_MAPS_LIBRARIES, GOOGLE_MAPS_API_KEY, DEFAULT_MAP_CENTER } from '../../../config/maps';

const OFF_ROUTE_M = 45;          // further than this from the line → re-route
const REROUTE_COOLDOWN_MS = 15000;
const STEP_DONE_M = 22;          // reached the end of a step
const ARRIVE_M = 120;            // "Arrived" becomes the main action

// Testing override saved by the delivery dashboard ("manual_location"), if any
const readManualLocation = () => {
  try {
    const loc = JSON.parse(localStorage.getItem('manual_location') || 'null');
    return loc?.latitude && loc?.longitude ? { lat: loc.latitude, lng: loc.longitude } : null;
  } catch {
    return null;
  }
};

const meters = (a, b) => {
  if (!a || !b) return Infinity;
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

const fmtDistance = (m) => {
  if (!Number.isFinite(m)) return '--';
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
};

const fmtDuration = (s) => {
  if (!Number.isFinite(s)) return '--';
  const mins = Math.max(1, Math.round(s / 60));
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)} h ${mins % 60} min`;
};

const stripHtml = (html = '') => html.replace(/<div[^>]*>/gi, '. ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

const MANEUVER_ICON = {
  'turn-left': CornerUpLeft, 'turn-sharp-left': CornerUpLeft, 'turn-slight-left': ArrowUpLeft,
  'turn-right': CornerUpRight, 'turn-sharp-right': CornerUpRight, 'turn-slight-right': ArrowUpRight,
  'keep-left': ArrowUpLeft, 'keep-right': ArrowUpRight, 'ramp-left': ArrowUpLeft, 'ramp-right': ArrowUpRight,
  'fork-left': Split, 'fork-right': Split, merge: Merge,
  'uturn-left': Undo2, 'uturn-right': Undo2,
  'roundabout-left': RotateCcw, 'roundabout-right': RotateCw,
  straight: ArrowUp,
};

const toLatLng = (p) => (p ? { lat: typeof p.lat === 'function' ? p.lat() : p.lat, lng: typeof p.lng === 'function' ? p.lng() : p.lng } : null);

const LiveTracking = () => {
  const navigate = useNavigate();
  const { id: orderId } = useParams();
  const { updateLocation, fetchOrderById, updateOrderStatus } = useDeliveryAuthStore();
  const { isLoaded } = useJsApiLoader({ id: 'google-map-script', googleMapsApiKey: GOOGLE_MAPS_API_KEY, libraries: GOOGLE_MAPS_LIBRARIES });

  const [order, setOrder] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [rider, setRider] = useState(readManualLocation);
  const [heading, setHeading] = useState(0);
  const [route, setRoute] = useState(null); // DirectionsResult
  const [stepIndex, setStepIndex] = useState(0);
  const [navigating, setNavigating] = useState(false);
  const [following, setFollowing] = useState(true);
  const [voiceOn, setVoiceOn] = useState(() => localStorage.getItem('nav_voice') !== 'off');
  const [arriving, setArriving] = useState(false);

  const mapRef = useRef(null);
  const lastRerouteRef = useRef(0);
  const prevPosRef = useRef(null);
  const spokenRef = useRef(-1);
  const wakeLockRef = useRef(null);

  // ── Order + stop we're heading to ──
  useEffect(() => {
    let alive = true;
    fetchOrderById(orderId)
      .then((o) => { if (alive) setOrder(o || null); })
      .catch(() => { if (alive) setLoadError(true); });
    return () => { alive = false; };
  }, [orderId, fetchOrderById]);

  const stops = getTaskStops(order);
  const target = stops?.target;
  const isPickup = stops?.phase === 'pickup';
  const targetIsCustomer = target?.kind === 'customer';
  const shortId = String(order?.orderId || order?.id || orderId || '').slice(-8).toUpperCase();

  // ── GPS (skipped when a manual test location is set) ──
  useEffect(() => {
    if (readManualLocation()) return undefined;
    if (!navigator.geolocation) {
      toast.error('Location is not supported on this device');
      return undefined;
    }
    const watchId = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const next = { lat: coords.latitude, lng: coords.longitude };
        const prev = prevPosRef.current;
        if (Number.isFinite(coords.heading) && coords.heading !== null && (coords.speed || 0) > 0.7) {
          setHeading(coords.heading);
        } else if (prev && meters(prev, next) > 4 && window.google?.maps?.geometry) {
          setHeading(window.google.maps.geometry.spherical.computeHeading(new window.google.maps.LatLng(prev), new window.google.maps.LatLng(next)));
        }
        prevPosRef.current = next;
        setRider(next);
      },
      (err) => toast.error(err?.code === 1 ? 'Allow location access to navigate' : 'Could not get your location'),
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  // ── Route ──
  const computeRoute = useCallback((origin) => {
    if (!isLoaded || !origin || !target || !window.google?.maps) return;
    const destination = target.coords || target.address;
    if (!destination) return;
    lastRerouteRef.current = Date.now();
    const service = new window.google.maps.DirectionsService();
    const modes = [window.google.maps.TravelMode.TWO_WHEELER, window.google.maps.TravelMode.DRIVING].filter(Boolean);
    const attempt = (i) => {
      if (i >= modes.length) return;
      service.route({ origin, destination, travelMode: modes[i] }, (result, status) => {
        if (status === 'OK' && result?.routes?.[0]?.legs?.[0]) {
          setRoute(result);
          setStepIndex(0);
          spokenRef.current = -1;
        } else {
          attempt(i + 1);
        }
      });
    };
    attempt(0);
  }, [isLoaded, target?.coords?.lat, target?.coords?.lng, target?.address]); // eslint-disable-line react-hooks/exhaustive-deps

  // First route as soon as we know where the rider is
  useEffect(() => {
    if (!route && rider) computeRoute(rider);
  }, [rider, route, computeRoute]);

  const leg = route?.routes?.[0]?.legs?.[0];
  const steps = leg?.steps || [];
  const path = useMemo(() => detailedRoutePath(route) || [], [route]);
  const destination = toLatLng(leg?.end_location) || target?.coords || null;

  // ── Progress along the route + re-route when off it ──
  useEffect(() => {
    if (!rider || !steps.length) return;
    // Advance past finished steps (also catches skipped ones)
    let idx = stepIndex;
    while (idx < steps.length - 1 && meters(rider, toLatLng(steps[idx].end_location)) < STEP_DONE_M) idx += 1;
    if (idx !== stepIndex) setStepIndex(idx);

    if (!navigating || !window.google?.maps?.geometry || path.length < 2) return;
    const line = new window.google.maps.Polyline({ path });
    const onRoute = window.google.maps.geometry.poly.isLocationOnEdge(new window.google.maps.LatLng(rider), line, OFF_ROUTE_M / 111320);
    if (!onRoute && Date.now() - lastRerouteRef.current > REROUTE_COOLDOWN_MS) {
      toast('Re-routing…', { icon: '🧭', id: 'reroute' });
      computeRoute(rider);
    }
  }, [rider?.lat, rider?.lng, steps.length, navigating]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = steps[stepIndex];
  const next = steps[stepIndex + 1];
  const toManeuver = current ? meters(rider, toLatLng(current.end_location)) : Infinity;
  const remainingM = current
    ? toManeuver + steps.slice(stepIndex + 1).reduce((s, st) => s + st.distance.value, 0)
    : leg?.distance?.value ?? Infinity;
  const remainingS = leg ? (leg.duration.value * remainingM) / Math.max(leg.distance.value, 1) : Infinity;
  const toDestination = meters(rider, destination);
  const nearTarget = toDestination < ARRIVE_M;
  const arrivalClock = Number.isFinite(remainingS)
    ? new Date(Date.now() + remainingS * 1000).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    : '--';

  // ── Share position (customer tracking) ──
  useEffect(() => {
    if (rider) updateLocation(rider.lat, rider.lng, fmtDuration(remainingS), Number.isFinite(remainingM) ? Math.round(remainingM) : undefined);
  }, [rider?.lat, rider?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Camera follows the rider while navigating ──
  useEffect(() => {
    if (!navigating || !following || !rider || !mapRef.current) return;
    mapRef.current.panTo(rider);
  }, [navigating, following, rider?.lat, rider?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  // Overview: show the whole route
  const fitRoute = useCallback(() => {
    const map = mapRef.current;
    if (!map || !window.google) return;
    const bounds = new window.google.maps.LatLngBounds();
    [rider, destination, ...path.filter((_, i) => i % 10 === 0)].filter(Boolean).forEach((p) => bounds.extend(p));
    if (!bounds.isEmpty()) map.fitBounds(bounds, { top: 80, bottom: 320, left: 40, right: 40 });
  }, [rider, destination, path]);

  useEffect(() => { if (!navigating) fitRoute(); }, [route, navigating]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Voice prompt for each new step ──
  useEffect(() => {
    if (!navigating || !voiceOn || !current || spokenRef.current === stepIndex || !window.speechSynthesis) return;
    spokenRef.current = stepIndex;
    const say = new SpeechSynthesisUtterance(`In ${fmtDistance(toManeuver)}, ${stripHtml(current.instructions)}`);
    say.lang = 'en-IN';
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(say);
  }, [navigating, voiceOn, stepIndex, current]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Keep the screen on while navigating ──
  useEffect(() => {
    if (!navigating) return undefined;
    navigator.wakeLock?.request('screen').then((lock) => { wakeLockRef.current = lock; }).catch(() => {});
    return () => {
      wakeLockRef.current?.release?.().catch(() => {});
      wakeLockRef.current = null;
      window.speechSynthesis?.cancel();
    };
  }, [navigating]);

  const startNavigation = () => {
    if (!rider) return toast.error('Waiting for your location…');
    if (!route) computeRoute(rider);
    setNavigating(true);
    setFollowing(true);
    mapRef.current?.setZoom(17);
    mapRef.current?.panTo(rider);
  };

  const stopNavigation = () => {
    setNavigating(false);
    setTimeout(fitRoute, 50);
  };

  const toggleVoice = () => {
    const nextVal = !voiceOn;
    setVoiceOn(nextVal);
    localStorage.setItem('nav_voice', nextVal ? 'on' : 'off');
    if (!nextVal) window.speechSynthesis?.cancel();
  };

  const openGoogleMaps = () => {
    const url = googleNavUrl(target);
    if (!url) return toast.error('Address not available for this stop');
    window.open(url, '_blank', 'noopener');
  };

  // Mark arrival (same call as Order Details: it generates the OTP) → verification screen
  const handleArrived = async () => {
    setArriving(true);
    try {
      const status = isPickup ? 'reached-pickup' : 'reached-dropoff';
      const stage = isPickup ? order?.pickupDeliveryStatus : (order?.dropoffDeliveryStatus || order?.pickupDeliveryStatus);
      if (stage !== status) {
        await updateOrderStatus(orderId, status);
        toast.success(isPickup || targetIsCustomer ? 'OTP sent to the customer' : 'OTP sent to the tailor');
      }
      navigate(`/delivery/orders/${orderId}`, { replace: true });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not mark arrival');
    } finally {
      setArriving(false);
    }
  };

  const ManeuverIcon = (current && MANEUVER_ICON[current.maneuver]) || (current ? ArrowUp : Flag);
  const NextIcon = (next && MANEUVER_ICON[next.maneuver]) || ArrowUp;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-white font-sans text-[#1E1529]">
      {/* Header (overview) / turn banner (navigating) */}
      {navigating ? (
        <div className="absolute inset-x-3 top-3 z-20 overflow-hidden rounded-2xl bg-[#2E1840] text-white shadow-xl">
          <div className="flex items-center gap-3 px-4 py-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10">
              {nearTarget ? <Flag size={28} /> : <ManeuverIcon size={30} strokeWidth={2.4} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[24px] font-bold leading-tight">{nearTarget ? 'Arriving' : fmtDistance(toManeuver)}</p>
              <p className="line-clamp-2 text-[15px] leading-snug text-white/85">
                {nearTarget ? target?.name : current ? stripHtml(current.instructions) : 'Calculating route…'}
              </p>
            </div>
          </div>
          {next && !nearTarget && (
            <div className="flex items-center gap-2 bg-black/25 px-4 py-2 text-[14px] text-white/80">
              Then <NextIcon size={15} /> <span className="truncate">{stripHtml(next.instructions)}</span>
            </div>
          )}
        </div>
      ) : (
        <div className="relative z-20 flex items-center gap-3 border-b border-[#F0E6F6] bg-white px-4 py-3">
          <button type="button" onClick={() => safeBack(navigate, '/delivery/tasks')} aria-label="Go back" className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#F5EEF9]">
            <ArrowLeft size={21} />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[18.5px] font-bold">{targetIsCustomer ? 'Navigate to Customer' : 'Navigate to Tailor'}</h1>
            {!!shortId && <p className="truncate text-[13px] text-gray-500">Order #{shortId} · {isPickup ? 'Pickup' : 'Drop'}</p>}
          </div>
          <button type="button" onClick={openGoogleMaps} aria-label="Open in Google Maps" className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F5EEF9] text-[#6A2A8C]">
            <ExternalLink size={16} />
          </button>
        </div>
      )}

      {/* Map */}
      <div className="relative flex-1">
        {!order || !isLoaded ? (
          <div className="flex h-full flex-col items-center justify-center bg-slate-50">
            {loadError ? <p className="text-sm font-semibold text-slate-500">Could not load this order</p> : (
              <>
                <Loader2 size={28} className="animate-spin text-[#6A2A8C]" />
                <p className="mt-2 text-xs font-semibold text-slate-500">Loading route…</p>
              </>
            )}
          </div>
        ) : (
          <GoogleMap
            mapContainerStyle={{ width: '100%', height: '100%' }}
            center={rider || destination || DEFAULT_MAP_CENTER}
            zoom={15}
            onLoad={(map) => { mapRef.current = map; }}
            onDragStart={() => navigating && setFollowing(false)}
            options={{
              disableDefaultUI: true,
              clickableIcons: false,
              gestureHandling: 'greedy',
              styles: [{ featureType: 'poi', stylers: [{ visibility: 'off' }] }, { featureType: 'transit', stylers: [{ visibility: 'off' }] }],
            }}
          >
            {path.length > 1 && (
              <>
                <PolylineF path={path} options={{ strokeColor: '#3B0764', strokeOpacity: 0.25, strokeWeight: 11, zIndex: 1 }} />
                <PolylineF path={path} options={{ strokeColor: '#7B35A0', strokeOpacity: 1, strokeWeight: 6.5, zIndex: 2 }} />
              </>
            )}
            {destination && (
              <MarkerF
                position={destination}
                zIndex={50}
                icon={{ path: window.google.maps.SymbolPath.CIRCLE, scale: 9, fillColor: '#E5243B', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 3 }}
              />
            )}
            {rider && (
              <>
                <MarkerF position={rider} zIndex={99} icon={{ path: window.google.maps.SymbolPath.CIRCLE, scale: 20, fillColor: '#7B35A0', fillOpacity: 0.15, strokeWeight: 0 }} />
                <MarkerF
                  position={rider}
                  zIndex={100}
                  icon={{
                    path: window.google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
                    scale: 6.5,
                    rotation: heading,
                    fillColor: '#6A2A8C',
                    fillOpacity: 1,
                    strokeColor: '#fff',
                    strokeWeight: 2.5,
                    anchor: new window.google.maps.Point(0, 2.6),
                  }}
                />
              </>
            )}
          </GoogleMap>
        )}

        {order && isLoaded && (
          <div className={`absolute right-3 z-10 flex flex-col gap-2 ${navigating ? 'top-[124px]' : 'top-3'}`}>
            {navigating && (
              <button type="button" onClick={toggleVoice} aria-label={voiceOn ? 'Mute voice' : 'Unmute voice'} className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#6A2A8C] shadow-md">
                {voiceOn ? <Volume2 size={19} /> : <VolumeX size={19} />}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (navigating) {
                  setFollowing(true);
                  mapRef.current?.setZoom(17);
                  if (rider) mapRef.current?.panTo(rider);
                } else fitRoute();
              }}
              aria-label="Re-center"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#6A2A8C] shadow-md"
            >
              <Crosshair size={19} />
            </button>
          </div>
        )}
        {navigating && !following && (
          <button
            type="button"
            onClick={() => { setFollowing(true); if (rider) mapRef.current?.panTo(rider); }}
            className="absolute bottom-[200px] left-1/2 z-10 -translate-x-1/2 rounded-full bg-white px-4 py-2 text-[14.5px] font-semibold text-[#6A2A8C] shadow-lg"
          >
            Re-center
          </button>
        )}
        {!rider && order && (
          <div className="absolute left-3 top-3 z-10 flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 shadow-md">
            <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
            <span className="text-[12.5px] font-bold text-slate-700">Finding your location…</span>
          </div>
        )}
      </div>

      {/* Bottom panel */}
      {order && target && (
        <div className="relative z-20 rounded-t-[26px] bg-white px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-3 shadow-[0_-12px_36px_-12px_rgba(42,15,56,0.3)]">
          <span className="mx-auto mb-3 block h-1 w-10 rounded-full bg-slate-200" />

          {navigating ? (
            <>
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[24px] font-bold leading-tight text-emerald-600">{fmtDuration(remainingS)}</p>
                  <p className="text-[14px] text-gray-500">{fmtDistance(remainingM)} · Arrive {arrivalClock}</p>
                </div>
                {target.phone && (
                  <a href={`tel:${target.phone}`} aria-label="Call" className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500 text-white">
                    <Phone size={18} />
                  </a>
                )}
                <button type="button" onClick={stopNavigation} aria-label="Exit navigation" className="flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                  <X size={20} />
                </button>
              </div>
              <button
                type="button"
                onClick={handleArrived}
                disabled={arriving}
                className={`mt-3 flex h-[52px] w-full items-center justify-center gap-2 rounded-xl text-[16.5px] font-semibold transition-colors disabled:opacity-60 ${nearTarget ? 'bg-[#6A2A8C] text-white' : 'bg-[#F5EEF9] text-[#6A2A8C]'}`}
              >
                {arriving ? <Loader2 size={18} className="animate-spin" /> : <MapPin size={18} />}
                {isPickup ? "I've Arrived at Pickup" : "I've Arrived at Drop"}
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2.5">
                <div className="flex flex-1 items-center gap-2 rounded-2xl bg-[#F6EEFA] px-3 py-2.5">
                  <Route size={18} className="text-[#6A2A8C]" />
                  <div>
                    <p className="text-[16.5px] font-bold leading-tight">{fmtDistance(remainingM)}</p>
                    <p className="text-[12px] text-slate-500">Distance</p>
                  </div>
                </div>
                <div className="flex flex-1 items-center gap-2 rounded-2xl bg-[#F6EEFA] px-3 py-2.5">
                  <Clock size={18} className="text-[#6A2A8C]" />
                  <div>
                    <p className="text-[16.5px] font-bold leading-tight">{fmtDuration(remainingS)}</p>
                    <p className="text-[12px] text-slate-500">Est. time</p>
                  </div>
                </div>
              </div>

              <div className="mt-3.5 flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F3E9F8] text-[#6A2A8C]">
                  {targetIsCustomer ? <User size={20} /> : <Store size={20} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-bold tracking-wider text-[#6A2A8C]">{isPickup ? 'PICKUP FROM' : 'DELIVER TO'}</p>
                  <p className="truncate text-[16.5px] font-bold">{target.name}</p>
                  <p className="line-clamp-1 text-[13.5px] text-slate-500">{target.address || 'Address not provided'}</p>
                </div>
                {target.phone && (
                  <a href={`tel:${target.phone}`} aria-label="Call" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
                    <Phone size={18} />
                  </a>
                )}
              </div>

              <button
                type="button"
                onClick={startNavigation}
                className="mt-4 flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#6A2A8C] text-[16.5px] font-semibold text-white shadow-md active:scale-[0.98]"
              >
                <Navigation size={18} fill="currentColor" /> Start Navigation
              </button>
              <div className="mt-2 flex items-center justify-center gap-4">
                <button type="button" onClick={openGoogleMaps} className="flex items-center gap-1 py-1.5 text-[14px] font-semibold text-gray-500">
                  <ExternalLink size={13} /> Google Maps
                </button>
                <button type="button" onClick={() => navigate(`/delivery/orders/${orderId}`)} className="flex items-center gap-1 py-1.5 text-[14px] font-semibold text-[#6A2A8C]">
                  Order details <ChevronRight size={14} />
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default LiveTracking;
