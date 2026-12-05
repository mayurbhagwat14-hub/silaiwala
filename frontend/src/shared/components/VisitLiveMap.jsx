import React, { useState } from 'react';
import { useJsApiLoader } from '@react-google-maps/api';
import { Clock, Navigation } from 'lucide-react';
import DeliveryBoyLiveMap from './DeliveryBoyLiveMap';
import { addressLatLng, addressLine, toLatLng } from '../utils/executiveVisit';

const GOOGLE_MAPS_LIBRARIES = ['places', 'geometry', 'drawing'];

const timeAgo = (d) => {
    if (!d) return '';
    const s = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 1000));
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    return new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
};

/**
 * Live map of the measurement executive travelling to the customer's address.
 * `location` is the latest { latitude, longitude, updatedAt } from the visit or the socket.
 */
const VisitLiveMap = ({ address, location, height = '280px', className = '' }) => {
    const [route, setRoute] = useState({ distance: null, eta: null });
    const { isLoaded } = useJsApiLoader({
        id: 'google-map-script',
        googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '',
        libraries: GOOGLE_MAPS_LIBRARIES,
    });

    const dest = addressLatLng(address);
    const exec = toLatLng(location);

    return (
        <div className={`overflow-hidden rounded-2xl border border-[#EFE6F4] bg-white ${className}`}>
            <div className="relative" style={{ height }}>
                {dest ? (
                    <DeliveryBoyLiveMap
                        currentLocation={exec}
                        fallbackOrigin={exec || dest}
                        destination={dest}
                        destinationAddress={addressLine(address)}
                        isLoaded={isLoaded}
                        height="100%"
                        trackingType="measurement"
                        showOverlay={false}
                        onRouteCalculated={(d) => {
                            if (d?.distanceValue !== -1) setRoute({ distance: d?.distance || null, eta: d?.duration || null });
                        }}
                    />
                ) : (
                    <div className="flex h-full items-center justify-center text-sm text-gray-400">Address is not pinned on the map</div>
                )}
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
                {exec ? (
                    <>
                        <span className="flex items-center gap-1.5 font-semibold text-[#6A2A8C]">
                            <Navigation size={14} />
                            {route.distance ? `${route.distance} away` : 'Live location'}
                            {route.eta ? ` · ${route.eta}` : ''}
                        </span>
                        <span className="flex items-center gap-1 text-gray-400"><Clock size={12} /> {timeAgo(location?.updatedAt)}</span>
                    </>
                ) : (
                    <span className="text-gray-500">Waiting for the executive's live location…</span>
                )}
            </div>
        </div>
    );
};

export default VisitLiveMap;
