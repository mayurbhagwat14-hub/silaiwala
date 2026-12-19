import toast from 'react-hot-toast';
import api from '../../../utils/api';
import { createRazorpayInstance, resolveRazorpayKey } from '../../../utils/razorpay';

/**
 * Opens Razorpay for a home visit's charge ("Call Tailor at Home").
 * Resolves with the updated visit once the payment is verified, or null if the
 * customer closed the payment window. Rejects on API / gateway errors.
 */
export const payVisitCharge = (visit, prefill = {}) =>
    new Promise((resolve, reject) => {
        (async () => {
            const { data } = await api.post(`/executive-visits/${visit._id}/pay/razorpay`);
            const order = data.data;
            const rzp = await createRazorpayInstance({
                key: resolveRazorpayKey(order),
                amount: order.amount,
                currency: order.currency || 'INR',
                order_id: order.id,
                name: 'Measurement Expert Visit',
                description: `Visit charge for ${visit.requestId}`,
                prefill: { name: prefill.name || visit.contactName, contact: prefill.phone || visit.contactPhone, email: prefill.email },
                theme: { color: '#6A2A8C' },
                handler: async (resp) => {
                    try {
                        const v = await api.post(`/executive-visits/${visit._id}/pay/verify`, resp);
                        resolve(v.data.data);
                    } catch (e) {
                        reject(e);
                    }
                },
                modal: { ondismiss: () => resolve(null) },
            });
            rzp.on('payment.failed', (r) => toast.error(`Payment failed: ${r.error?.description || 'Cancelled'}`));
            rzp.open();
        })().catch(reject);
    });
