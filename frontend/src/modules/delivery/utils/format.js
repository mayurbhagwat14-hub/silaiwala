// Formatting helpers for the delivery partner screens.
import { getTaskStops } from './taskStops';

export const money = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

export const shortOrderId = (task) =>
    String(task?.orderId || task?.id || task?._id || '').replace(/^#/, '').slice(-8).toUpperCase();

export const formatDate = (value) => {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const formatTime = (value) => {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }).toUpperCase();
};

/** "Today, 04:30 PM" / "Yesterday, 11:00 AM" / "20 Nov, 09:15 AM" */
export const dayTime = (value) => {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    const today = new Date();
    const yest = new Date();
    yest.setDate(today.getDate() - 1);
    const same = (a, b) => a.toDateString() === b.toDateString();
    const day = same(d, today) ? 'Today' : same(d, yest) ? 'Yesterday' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
    return `${day}, ${formatTime(d)}`;
};

/** Pickup (heading to the pickup stop) or Deliver (parcel in hand) */
export const taskKind = (task) => (getTaskStops(task)?.phase === 'delivery' ? 'deliver' : 'pickup');

/** Short area text: first two parts of an address */
export const area = (address) => {
    if (!address) return '';
    return String(address).split(',').map((s) => s.trim()).filter(Boolean).slice(0, 2).join(', ');
};

export const earningOf = (task) =>
    task?.deliveryPartnerEarning || task?.deliveryEarnings || task?.deliveryFee || 0;

export const isDoneStatus = (status) =>
    ['delivered', 'fabric-delivered', 'fabric-received', 'order-completed', 'product-delivered'].includes(status);

/** Package description: "Stitched Outfit (1)" / "Customer Fabric (2)" */
export const packageLabel = (task) => {
    const count = Array.isArray(task?.items) ? task.items.reduce((s, i) => s + (Number(i.quantity) || 1), 0) : 0;
    const name = task?.taskType === 'fabric-pickup' ? 'Customer Fabric' : 'Stitched Outfit';
    return count ? `${name} (${count})` : name;
};

/** "Prepaid" or "Collect ₹450" */
export const paymentLabel = (task) => {
    if (task?.taskType === 'fabric-pickup') return 'Prepaid';
    const due = Number(task?.remainingPaymentAmount || 0);
    if (task?.paymentStatus !== 'paid' && due > 0 && task?.remainingPaymentStatus !== 'paid') return `Collect ${money(due)}`;
    return 'Prepaid';
};
