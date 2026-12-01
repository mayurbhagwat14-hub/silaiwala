import api from '../../../utils/api';

/** Tell every screen (e.g. the new-task popup) that this task is now mine */
export const announceTaskAccepted = (...ids) => {
    const list = ids.flatMap((v) => (v && typeof v === 'object' ? [v._id, v.orderId] : [v])).filter(Boolean).map(String);
    try { window.dispatchEvent(new CustomEvent('delivery:task-accepted', { detail: { ids: list } })); } catch { /* no window */ }
};

const deliveryService = {
    // Profile
    getProfile: async () => {
        const response = await api.get('/deliveries/me');
        return response.data;
    },

    updateProfile: async (data) => {
        const response = await api.patch('/deliveries/profile', data);
        return response.data;
    },

    updateStatus: async (data) => {
        const response = await api.patch('/deliveries/status', data);
        return response.data;
    },

    submitDocuments: async (documents) => {
        const response = await api.post('/deliveries/documents', { documents });
        return response.data;
    },

    getStats: async () => {
        const response = await api.get('/deliveries/stats');
        return response.data;
    },

    /** { performance, earnings: { daily, weekly, monthly, monthTotal } } */
    getInsights: async () => {
        const response = await api.get('/deliveries/insights');
        return response.data;
    },

    /** Upload one image (KYC, vehicle docs) → URL */
    uploadImage: async (file) => {
        const formData = new FormData();
        formData.append('image', file);
        const response = await api.post('/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
        return response.data?.data;
    },

    // Orders
    getAssignedOrders: async (status, noCache = false) => {
        let url = status ? `/deliveries/orders?status=${status}` : '/deliveries/orders';
        if (noCache) url += (url.includes('?') ? '&' : '?') + `_t=${Date.now()}`;
        const response = await api.get(url);
        return response.data;
    },

    getCompletedOrders: async () => {
        const response = await api.get('/deliveries/orders?status=completed');
        return response.data;
    },

    getAvailableOrders: async (noCache = false) => {
        const url = noCache ? `/deliveries/available-orders?_t=${Date.now()}` : '/deliveries/available-orders';
        const response = await api.get(url);
        return response.data;
    },

    acceptOrder: async (orderId) => {
        const response = await api.post(`/deliveries/orders/${orderId}/accept`);
        announceTaskAccepted(orderId, response.data?.data);
        return response.data;
    },

    /** Decline a request. onlyIfPending (default) → the backend refuses if I already accepted it. */
    rejectOrder: async (orderId, { onlyIfPending = true } = {}) => {
        const response = await api.post(`/deliveries/orders/${orderId}/reject`, { onlyIfPending });
        return response.data;
    },

    updateDeliveryStatus: async (orderId, status, message, proof, otp, paymentMethod = null) => {
        const body = { status, message, proof, otp };
        if (paymentMethod) body.paymentMethod = paymentMethod;
        const response = await api.patch(`/deliveries/orders/${orderId}/status`, body);
        return response.data;
    },

    completeDelivery: async (orderId, { otp, deliveryProofPhoto, paymentMethod }) => {
        const response = await api.patch(`/deliveries/orders/${orderId}/complete`, {
            otp,
            deliveryProofPhoto,
            paymentMethod
        });
        return response.data?.data || response.data;
    },

    // Notifications
    getNotifications: async () => {
        const response = await api.get('/notifications');
        return response.data;
    },

    markNotificationAsRead: async (id) => {
        const response = await api.patch(`/notifications/${id}/read`);
        return response.data;
    },

    markAllNotificationsRead: async () => {
        const response = await api.patch('/notifications/read-all');
        return response.data;
    }
};

export default deliveryService;
