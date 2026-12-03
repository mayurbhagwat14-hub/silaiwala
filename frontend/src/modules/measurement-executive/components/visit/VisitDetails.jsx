import React, { useMemo, useState } from 'react';
import { useJsApiLoader } from '@react-google-maps/api';
import {
    Phone, MapPin, Navigation, CalendarClock, Send, Ruler, CheckCircle2, ShieldCheck, ClipboardCheck, Check, Clock3,
} from 'lucide-react';
import DeliveryBoyLiveMap from '../../../../shared/components/DeliveryBoyLiveMap';
import { GOOGLE_MAPS_LIBRARIES, GOOGLE_MAPS_API_KEY } from '../../../../config/maps';
import { Card, Avatar, Pill, PrimaryButton, OutlineButton } from '../ui';
import {
    formatFullAddress, orderNo, refLabel, imageUrl, directionsUrl, serviceLabel, dayLabel, timeLabel, NEW_STATUSES,
} from '../../utils/format';

const toLatLng = (coords) =>
    Array.isArray(coords) && coords.length === 2 && coords[0] && coords[1] ? { lat: coords[1], lng: coords[0] } : null;

const VisitDetails = ({
    request, executiveCoords, onAccept, accepting, onMarkArrival, arriving, onStartMeasurement,
    onOpenVerify, onOpenSummary, onReschedule,
}) => {
    const { isLoaded } = useJsApiLoader({
        id: 'google-map-script',
        googleMapsApiKey: GOOGLE_MAPS_API_KEY,
        libraries: GOOGLE_MAPS_LIBRARIES,
    });
    const [route, setRoute] = useState(null);

    const destination = useMemo(() => toLatLng(request.customerLocation?.coordinates), [request.customerLocation]);
    const origin = useMemo(() => toLatLng(executiveCoords), [executiveCoords]);

    const status = request.status;
    const isNew = NEW_STATUSES.includes(status);
    const arrived = Boolean(request.arrivedAt);
    const service = serviceLabel(request.order);
    const phone = request.customer?.phoneNumber;
    const fallbackDistance = request.distance ? `${request.distance} km` : null;
    const distanceText = route?.distanceValue > 0 ? route.distance : fallbackDistance;

    const openNavigation = () => window.open(directionsUrl(request), '_blank', 'noopener');

    return (
        <div className="space-y-3 px-4">
            {/* Customer */}
            <Card className="p-3.5">
                <div className="flex items-center gap-3">
                    <Avatar src={imageUrl(request.customer?.profileImage)} name={request.customer?.name} size={44} />
                    <div className="min-w-0 flex-1">
                        <p className="truncate text-[17.5px] font-bold leading-tight">{request.customer?.name || 'Customer'}</p>
                        <p className="mt-0.5 text-[14px] text-gray-500">{refLabel(request)}</p>
                    </div>
                    {phone && (
                        <a
                            href={`tel:${phone}`}
                            aria-label="Call customer"
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#6A2A8C] ring-1 ring-[#E3D0F0] transition-colors hover:bg-[#F5EEF9]"
                        >
                            <Phone size={19} strokeWidth={2} />
                        </a>
                    )}
                </div>

                <div className="mt-3 flex items-start gap-2 border-t border-[#F3ECF7] pt-3">
                    <MapPin size={17} className="mt-0.5 shrink-0 text-[#6A2A8C]" />
                    <div className="min-w-0">
                        <p className="text-[13px] text-gray-500">Address</p>
                        <p className="text-[15px] font-semibold leading-snug">{formatFullAddress(request.customerAddress)}</p>
                    </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                    <Pill><Clock3 size={12} /> {dayLabel(request)}, {timeLabel(request)}</Pill>
                    {service && <Pill>{service}</Pill>}
                    {arrived && <Pill tone="green"><Check size={12} strokeWidth={3} /> Arrived</Pill>}
                </div>
            </Card>

            {/* Map */}
            <div className="relative h-56 overflow-hidden rounded-2xl bg-[#EEE7F2] ring-1 ring-[#F0E6F6]">
                {destination && isLoaded ? (
                    <DeliveryBoyLiveMap
                        currentLocation={origin}
                        destination={destination}
                        destinationAddress={formatFullAddress(request.customerAddress)}
                        isLoaded={isLoaded}
                        height="100%"
                        trackingType="measurement"
                        showOverlay={false}
                        onRouteCalculated={setRoute}
                        edgePadding={{ top: 60, bottom: 30, left: 30, right: 30 }}
                    />
                ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-[#6A2A8C]">
                        <MapPin size={30} />
                        <p className="px-8 text-xs text-gray-500">{destination ? 'Loading map…' : 'Map pin not shared — use Navigate to open the address.'}</p>
                    </div>
                )}

                {distanceText && (
                    <div className="absolute right-3 top-3 rounded-xl bg-white px-3 py-1.5 text-center shadow-md">
                        <p className="text-[16.5px] font-bold leading-tight">{distanceText}</p>
                        {route?.duration && <p className="text-[12.5px] text-gray-500">({route.duration})</p>}
                    </div>
                )}

                <button
                    type="button"
                    onClick={openNavigation}
                    aria-label="Open navigation"
                    className="absolute bottom-3 right-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#6A2A8C] text-white shadow-lg"
                >
                    <Navigation size={20} fill="currentColor" />
                </button>
            </div>

            {/* Actions */}
            <div className="space-y-2.5 pt-1">
                {isNew ? (
                    <>
                        <OutlineButton icon={Send} onClick={openNavigation}>Navigate</OutlineButton>
                        <PrimaryButton icon={CheckCircle2} onClick={onAccept} loading={accepting}>Accept Visit</PrimaryButton>
                        {status === 'assigned' && <OutlineButton icon={CalendarClock} onClick={onReschedule}>Reschedule</OutlineButton>}
                    </>
                ) : status === 'accepted' ? (
                    <>
                        <OutlineButton icon={Send} onClick={openNavigation}>Navigate</OutlineButton>
                        {arrived ? (
                            <PrimaryButton icon={Ruler} onClick={onStartMeasurement}>Take Measurements</PrimaryButton>
                        ) : (
                            <PrimaryButton icon={MapPin} onClick={onMarkArrival} loading={arriving}>Mark Arrival</PrimaryButton>
                        )}
                        <OutlineButton icon={CalendarClock} onClick={onReschedule}>Reschedule</OutlineButton>
                    </>
                ) : ['measurements_uploaded', 'otp_sent', 'otp_verified'].includes(status) ? (
                    <PrimaryButton icon={ShieldCheck} onClick={onOpenVerify}>Verify Customer</PrimaryButton>
                ) : status === 'completed' ? (
                    <PrimaryButton icon={ClipboardCheck} onClick={onOpenSummary}>View Measurements</PrimaryButton>
                ) : null}
            </div>
        </div>
    );
};

export default VisitDetails;
