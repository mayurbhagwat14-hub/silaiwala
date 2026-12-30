// Port of modules/customer/utils/visitPayment.js (native Razorpay SDK)
import toast from '../lib/toast';
import api from '../lib/api';
import Razorpay from '../lib/razorpay';

/**
 * Opens Razorpay for a home visit's charge. Resolves with the updated visit once the payment is
 * verified, or null if the customer closed it / it failed. Rejects on API errors.
 */
export const payVisitCharge = async (visit, prefill = {}) => {
  const { data } = await api.post(`/executive-visits/${visit._id}/pay/razorpay`);
  const order = data.data;
  return new Promise((resolve, reject) => {
    const rzp = new Razorpay({
      key: order.key,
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
    });
    // The native SDK reports both "closed" and "failed" here, and the sheet is gone in both cases
    rzp.on('payment.failed', (r) => {
      toast.error(`Payment failed: ${r.error?.description || 'Cancelled'}`);
      resolve(null);
    });
    rzp.open();
  });
};
