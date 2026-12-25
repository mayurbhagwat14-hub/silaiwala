// Shared formatting helpers for the Measurement Executive screens.

export const TIME_SLOTS = [
    '10:00 AM - 12:00 PM',
    '12:00 PM - 02:00 PM',
    '02:00 PM - 04:00 PM',
    '04:00 PM - 06:00 PM',
    '06:00 PM - 08:00 PM',
];

export const ACTIVE_STATUSES = ['accepted', 'otp_sent', 'otp_verified', 'measurements_uploaded'];
export const NEW_STATUSES = ['pending', 'assigned'];

/** The kinds of request an executive gets. All use the same cards; only the name differs. */
export const JOB_TYPES = {
    tailor_at_home: { label: 'Tailor at Home', path: (id) => `/executive/requests/${id}` },
    home_visit: { label: 'Home Visit', path: (id) => `/executive/visits/${id}` },
    bridal_visit: { label: 'Bridal Home Visit', path: (id) => `/executive/bridal-visits/${id}` },
};
export const jobTypeLabel = (type) => (JOB_TYPES[type] || JOB_TYPES.tailor_at_home).label;
export const jobPath = (job) => (JOB_TYPES[job.jobType] || JOB_TYPES.tailor_at_home).path(job._id);
export const historyPath = (job) => `/executive/history/${job.jobType}/${job._id}`;

/** Still waiting for accept / decline (admin-assigned visits never need it) */
export const isNewJob = (job) => job.jobType === 'tailor_at_home' && NEW_STATUSES.includes(job.status);
/** Being worked on right now (an assigned visit counts only once the trip has started) */
export const isOngoingJob = (job) =>
    job.jobType === 'tailor_at_home' ? ACTIVE_STATUSES.includes(job.status) : ['on_the_way', 'arrived'].includes(job.status);

/** Measurement request / home visit / bridal visit → one shape for the appointment cards */
export const fromRequest = (r) => ({ ...r, jobType: 'tailor_at_home' });
export const fromHomeVisit = (v) => ({
    _id: v._id,
    jobType: 'home_visit',
    status: v.status,
    reference: v.requestId,
    customer: { name: v.contactName, profileImage: v.customer?.profileImage },
    customerAddress: v.address,
    scheduledDate: v.preferredDate,
    scheduledTimeSlot: v.preferredTimeSlot,
    services: v.interests || [],
});
export const fromBridalVisit = (b) => ({
    _id: b._id,
    jobType: 'bridal_visit',
    status: 'scheduled',
    reference: b.bookingId,
    customer: { name: b.customer?.name },
    customerAddress: b.address,
    scheduledDate: b.visit?.date,
    scheduledTimeSlot: b.visit?.timeSlot,
    services: (b.items || []).map((i) => i.outfitName),
});

/** "10:00 AM" → minutes since midnight, ASAP first */
const slotMinutes = (job) => {
    const m = timeLabel(job).match(/(\d+):(\d+)\s*(AM|PM)/i);
    return m ? (Number(m[1]) % 12 + (/pm/i.test(m[3]) ? 12 : 0)) * 60 + Number(m[2]) : -1;
};
export const bySchedule = (a, b) =>
    (requestDay(a) || '').localeCompare(requestDay(b) || '') || slotMinutes(a) - slotMinutes(b);

/** Local date as YYYY-MM-DD (same format the customer checkout stores) */
export const toDateStr = (d = new Date()) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

export const todayStr = () => toDateStr(new Date());

/** The day a request is planned for (YYYY-MM-DD) or null for "as soon as possible" */
export const requestDay = (req) => {
    if (req?.scheduledDate && /^\d{4}-\d{2}-\d{2}$/.test(req.scheduledDate)) return req.scheduledDate;
    if (req?.scheduledTime) return toDateStr(new Date(req.scheduledTime));
    return null;
};

/** Today = planned today, overdue, or ASAP. Upcoming = a later day. */
export const isForToday = (req) => {
    const day = requestDay(req);
    return !day || day <= todayStr();
};

/** "10:00 AM" from "10:00 AM - 12:00 PM" / scheduledTime, "ASAP" otherwise */
export const timeLabel = (req) => {
    const slot = req?.scheduledTimeSlot;
    if (slot && slot !== 'ASAP') return slot.split('-')[0].trim();
    if (req?.scheduledTime) {
        return new Date(req.scheduledTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }).toUpperCase();
    }
    return 'ASAP';
};

/** "Today", "Tomorrow" or "20 Nov" */
export const dayLabel = (req) => {
    const day = requestDay(req);
    if (!day) return 'Today';
    const t = todayStr();
    if (day === t) return 'Today';
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    if (day === toDateStr(tomorrow)) return 'Tomorrow';
    return formatDate(`${day}T00:00:00`);
};

export const formatDate = (value) => {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const formatShortAddress = (addr) => {
    if (!addr) return 'Address pending';
    if (typeof addr === 'string') return addr.trim() || 'Address pending';
    const parts = [addr.street || addr.addressLine1 || addr.address, addr.city].filter(Boolean);
    return parts.join(', ') || 'Address pending';
};

export const formatFullAddress = (addr) => {
    if (!addr) return 'Address pending';
    if (typeof addr === 'string') return addr.trim() || 'Address pending';
    const parts = [
        addr.street || addr.addressLine1 || addr.address || addr.houseNo,
        addr.landmark,
        addr.city,
        [addr.state, addr.pincode || addr.zipCode || addr.zip].filter(Boolean).join(', '),
    ].filter(Boolean);
    return parts.join(', ') || 'Address pending';
};

/** "Suit (Salwar Kameez)" — service title of the order's items */
export const serviceLabel = (order) => {
    const items = order?.items || [];
    const names = items
        .map((it) => it?.service?.title || it?.service?.name || it?.product?.name || it?.serviceName || it?.name)
        .filter(Boolean);
    if (names.length === 0) return null;
    if (names.length === 1) return names[0];
    return `${names[0]} +${names.length - 1}`;
};

export const orderNo = (req) => req?.order?.orderId || req?.orderIdStr || req?.requestId || '';

/** "Order #ORD-1A2B" — or "Request #MR-…" when the order record no longer exists */
export const refLabel = (req) => {
    if (req?.reference) return `${req.jobType === 'bridal_visit' ? 'Booking' : 'Request'} #${req.reference}`;
    const orderId = req?.order?.orderId || req?.orderIdStr;
    if (orderId) return `Order #${orderId}`;
    return req?.requestId ? `Request #${req.requestId}` : 'Order';
};

export const money = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

export const imageUrl = (path) => {
    if (!path || path === 'default_profile.png') return null;
    if (/^(https?:|data:|blob:)/.test(path)) return path;
    return `${import.meta.env.VITE_API_URL || ''}${path}`;
};

/** Google Maps directions link to the customer (falls back to the address text) */
export const directionsUrl = (req) => {
    const c = req?.customerLocation?.coordinates;
    if (Array.isArray(c) && c.length === 2) {
        return `https://www.google.com/maps/dir/?api=1&destination=${c[1]},${c[0]}`;
    }
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(formatFullAddress(req?.customerAddress))}`;
};

export const statusMeta = (status) => {
    switch (status) {
        case 'pending':
        case 'assigned':
            return { label: 'New Request', tone: 'amber' };
        case 'accepted':
            return { label: 'Accepted', tone: 'purple' };
        case 'scheduled':
            return { label: 'Scheduled', tone: 'purple' };
        case 'on_the_way':
            return { label: 'On The Way', tone: 'purple' };
        case 'arrived':
            return { label: 'In Progress', tone: 'purple' };
        case 'measurements_uploaded':
        case 'otp_sent':
            return { label: 'Awaiting OTP', tone: 'amber' };
        case 'otp_verified':
            return { label: 'Verified', tone: 'green' };
        case 'completed':
            return { label: 'Completed', tone: 'green' };
        case 'cancelled':
            return { label: 'Cancelled', tone: 'red' };
        default:
            return { label: (status || '').replace(/_/g, ' '), tone: 'gray' };
    }
};
