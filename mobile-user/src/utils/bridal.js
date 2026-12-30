// Port of modules/customer/utils/bridal.js
// Shared bridal booking helpers (customer + admin views)

// Must match backend BridalBooking.TIME_SLOTS
export const BRIDAL_TIME_SLOTS = ['10:00 AM', '12:00 PM', '2:00 PM', '4:00 PM', '6:00 PM'];

export const BRIDAL_STATUS = {
    pending_review: { label: 'Under Review', tone: 'amber', hint: 'Admin is reviewing your request' },
    date_proposed: { label: 'New Date Proposed', tone: 'violet', hint: 'Admin suggested another date — please respond' },
    awaiting_payment: { label: 'Pay Advance', tone: 'violet', hint: 'Accepted! Pay the advance to confirm' },
    confirmed: { label: 'Confirmed', tone: 'green', hint: 'Advance paid — admin is assigning your team' },
    team_assigned: { label: 'Team Assigned', tone: 'green', hint: 'Your team is ready' },
    in_progress: { label: 'In Progress', tone: 'blue', hint: 'Stitching has started' },
    fitting: { label: 'Fitting', tone: 'blue', hint: 'Trial & fitting stage' },
    ready: { label: 'Ready', tone: 'green', hint: 'Outfits are ready for delivery' },
    out_for_delivery: { label: 'Out for Delivery', tone: 'blue', hint: 'On the way to you' },
    delivered: { label: 'Delivered', tone: 'green', hint: 'Delivered — congratulations!' },
    rejected: { label: 'Rejected', tone: 'red', hint: 'Admin could not take this request' },
    cancelled: { label: 'Cancelled', tone: 'gray', hint: 'This booking was cancelled' },
};

export const TONE_CLASSES = {
    amber: 'bg-amber-50 text-amber-700 ring-amber-200',
    violet: 'bg-[#F3E9F9] text-[#6A2A8C] ring-[#E3D0F0]',
    green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    blue: 'bg-sky-50 text-sky-700 ring-sky-200',
    red: 'bg-rose-50 text-rose-600 ring-rose-200',
    gray: 'bg-gray-100 text-gray-600 ring-gray-200',
};

// Customer-facing progress steps (image: Requested → Assigned → In Progress → Fitting → Delivery)
export const BRIDAL_PROGRESS = [
    { key: 'requested', label: 'Requested', statuses: ['pending_review', 'date_proposed', 'awaiting_payment', 'confirmed'] },
    { key: 'assigned', label: 'Assigned', statuses: ['team_assigned'] },
    { key: 'in_progress', label: 'In Progress', statuses: ['in_progress'] },
    { key: 'fitting', label: 'Fitting', statuses: ['fitting', 'ready'] },
    { key: 'delivery', label: 'Delivery', statuses: ['out_for_delivery', 'delivered'] },
];

export const progressIndex = (status) => BRIDAL_PROGRESS.findIndex((s) => s.statuses.includes(status));

export const formatINR = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

export const formatDate = (d) => {
    if (!d) return '';
    const date = new Date(d.length === 10 ? `${d}T00:00:00` : d);
    return Number.isNaN(date.getTime()) ? d : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** YYYY-MM-DD for today + n days, in local time */
export const dateFromToday = (n = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    const pad = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Service categories that should open the bridal booking flow instead of the tailor list */
export const isBridalCategory = (name) => /bridal/i.test(String(name || ''));

export const apiError =(e, fallback) => e?.response?.data?.message || e?.response?.data?.error || fallback;

export const isCancelError = (e) => e?.name === 'CanceledError' || String(e?.message || '').toLowerCase().includes('cancel');
