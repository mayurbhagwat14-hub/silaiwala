// Port of shared/components/VisitLiveMap.jsx: the measurement executive travelling to the customer.
import React, { useState } from 'react';
import { Clock, Navigation } from 'lucide-react-native';
import DeliveryBoyLiveMap from './DeliveryBoyLiveMap';
import { GOOGLE_MAPS_API_KEY } from '../../lib/config';
import { addressLatLng, addressLine, toLatLng } from '../../shared/utils/executiveVisit';
import { Box, Txt, I } from '../ui/primitives';

const timeAgo = (d) => {
  if (!d) return '';
  const s = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
};

const VisitLiveMap = ({ address, location, height = 280 }) => {
  const [route, setRoute] = useState({ distance: null, eta: null });
  const dest = addressLatLng(address);
  const exec = toLatLng(location);
  return (
    <Box className="overflow-hidden rounded-2xl border border-[#EFE6F4] bg-white">
      {/* A build without a Maps key crashes when a native map is mounted */}
      {dest && GOOGLE_MAPS_API_KEY ? (
        <DeliveryBoyLiveMap
          currentLocation={exec}
          fallbackOrigin={exec || dest}
          destination={dest}
          destinationAddress={addressLine(address)}
          height={height}
          trackingType="measurement"
          onRouteCalculated={(d) => {
            if (d?.distanceValue !== -1) setRoute({ distance: d?.distance || null, eta: d?.duration || null });
          }}
        />
      ) : (
        <Box className="flex items-center justify-center" style={{ height: 120 }}>
          <Txt className="text-sm text-gray-400">{dest ? 'Map is not available right now' : 'Address is not pinned on the map'}</Txt>
        </Box>
      )}
      <Box className="flex items-center justify-between gap-3 px-4 py-2.5">
        {exec ? (
          <>
            <Box className="flex items-center gap-1.5">
              <I icon={Navigation} size={14} color="#6A2A8C" />
              <Txt className="text-[13px] font-semibold text-[#6A2A8C]">{`${route.distance ? `${route.distance} away` : 'Live location'}${route.eta ? ` · ${route.eta}` : ''}`}</Txt>
            </Box>
            <Box className="flex items-center gap-1">
              <I icon={Clock} size={12} color="#9ca3af" />
              <Txt className="text-[13px] text-gray-400">{timeAgo(location?.updatedAt)}</Txt>
            </Box>
          </>
        ) : (
          <Txt className="text-[13px] text-gray-500">Waiting for the executive&apos;s live location…</Txt>
        )}
      </Box>
    </Box>
  );
};

export default VisitLiveMap;
