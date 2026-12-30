// Port of shared/utils/executiveVisit.js
// Customer-requested measurement executive home visits — shared by customer, admin and executive views
import { useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { SOCKET_URL } from '../../lib/config';
import { getToken } from '../../lib/auth';

// Must match backend ExecutiveVisit.TIME_SLOTS
export const VISIT_TIME_SLOTS = ['10:00 AM', '12:00 PM', '2:00 PM', '4:00 PM', '6:00 PM'];

export const VISIT_STATUS = {
    awaiting_payment: { label: 'Payment Pending', tone: 'amber', hint: 'Pay the visit charge to send your request' },
    pending: { label: 'Requested', tone: 'amber', hint: 'Admin will assign an executive soon' },
    assigned: { label: 'Executive Assigned', tone: 'violet', hint: 'Your executive will start on the visit day' },
    on_the_way: { label: 'On The Way', tone: 'blue', hint: 'Your executive is coming — track live' },
    arrived: { label: 'Visit In Progress', tone: 'blue', hint: 'Measurements and orders are being taken' },
    completed: { label: 'Completed', tone: 'green', hint: 'Visit completed' },
    rejected: { label: 'Declined', tone: 'red', hint: 'Admin could not take this request' },
    cancelled: { label: 'Cancelled', tone: 'gray', hint: 'This visit was cancelled' },
};

export const VISIT_STEPS = [
    { key: 'pending', label: 'Requested' },
    { key: 'assigned', label: 'Assigned' },
    { key: 'on_the_way', label: 'On the way' },
    { key: 'arrived', label: 'At your home' },
    { key: 'completed', label: 'Done' },
];

export const visitStepIndex = (status) => VISIT_STEPS.findIndex((s) => s.key === status);

/** Executive location payload → map coordinate */
export const toLatLng = (loc) => {
    const lat = Number(loc?.latitude ?? loc?.lat);
    const lng = Number(loc?.longitude ?? loc?.lng);
    return Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0) ? { lat, lng } : null;
};

/** Address GeoJSON point → map coordinate */
export const addressLatLng = (address) => {
    const c = address?.location?.coordinates;
    return Array.isArray(c) && c.length === 2 ? toLatLng({ latitude: c[1], longitude: c[0] }) : null;
};

export const addressLine = (a = {}) => [a.street, a.landmark, a.city, a.state, a.zipCode].filter(Boolean).join(', ');

export const mapsDirectionsUrl = (address) => {
    const p = addressLatLng(address);
    const dest = p ? `${p.lat},${p.lng}` : encodeURIComponent(addressLine(address));
    return `https://www.google.com/maps/dir/?api=1&destination=${dest}`;
};

/**
 * Joins the visit's socket room and reports status changes and live executive location.
 * Callbacks may change between renders; the socket is only rebuilt when visitId changes.
 */
export const useVisitSocket = (visitId, { onUpdate, onLocation } = {}) => {
    const handlers = useRef({ onUpdate, onLocation });
    useEffect(() => {
        handlers.current = { onUpdate, onLocation };
    });

    useEffect(() => {
        if (!visitId) return undefined;
        const socket = io(SOCKET_URL, { auth: { token: getToken() }, transports: ['websocket', 'polling'] });
        const join = () => socket.emit('join_visit_room', visitId);
        const onStatus = (data) => {
            if (String(data?.visitId) === String(visitId)) handlers.current.onUpdate?.(data);
        };
        const onLoc = (data) => {
            if (String(data?.visitId) === String(visitId)) handlers.current.onLocation?.(data);
        };
        socket.on('connect', join);
        socket.on('visit_updated', onStatus);
        socket.on('visit_location', onLoc);
        return () => {
            socket.emit('leave_visit_room', visitId);
            socket.disconnect();
        };
    }, [visitId]);
};
