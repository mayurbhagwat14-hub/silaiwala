/**
 * Expected delivery date of an order on the tailor side — mirrors backend
 * utils/deliveryEstimate.js (the API also sends `expectedDeliveryDate` on every tailor order).
 */
const DELIVERY_DAYS = { premium: 7, express: 10, standard: 15 };

export const addDays = (base, days) => {
    const d = new Date(base);
    d.setDate(d.getDate() + days);
    return d;
};

export const getExpectedDeliveryDate = (order) => {
    if (!order) return null;
    if (order.expectedDeliveryDate) return new Date(order.expectedDeliveryDate);
    const base = order.acceptedAt || order.createdAt;
    if (!base) return null;
    const type = order.items?.[0]?.deliveryType || 'standard';
    return addDays(base, DELIVERY_DAYS[type] || DELIVERY_DAYS.standard);
};

export const formatDeliveryDate = (date) =>
    date ? new Date(date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';

/** Whole days from today until the date (negative = overdue) */
export const daysUntil = (date) => {
    if (!date) return null;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(date);
    end.setHours(0, 0, 0, 0);
    return Math.round((end - start) / 86400000);
};

/** "Due today", "Due in 3 days", "Overdue by 2 days" + a tone for the badge */
export const describeDue = (date) => {
    const n = daysUntil(date);
    if (n === null) return null;
    if (n < 0) return { text: `Overdue by ${-n} ${n === -1 ? 'day' : 'days'}`, tone: 'red' };
    if (n === 0) return { text: 'Due today', tone: 'amber' };
    if (n === 1) return { text: 'Due tomorrow', tone: 'amber' };
    return { text: `Due in ${n} days`, tone: n <= 3 ? 'amber' : 'green' };
};
