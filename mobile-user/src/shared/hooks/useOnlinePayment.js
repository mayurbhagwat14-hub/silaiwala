// Port of shared/hooks/useOnlinePayment.js
import { useEffect, useState } from 'react';
import api from '../../lib/api';

// Admin → Settings → Payments → Razorpay toggle
let lastKnown = true;

export const fetchOnlinePayment = async () => {
    try {
        const res = await api.get('/cms/settings');
        lastKnown = res.data?.data?.paymentGateways?.razorpay?.enabled !== false;
    } catch {
        // keep the last known value; the server still rejects payments when the toggle is off
    }
    return lastKnown;
};

export default function useOnlinePayment() {
    const [enabled, setEnabled] = useState(lastKnown);
    useEffect(() => { fetchOnlinePayment().then(setEnabled); }, []);
    return enabled;
}
