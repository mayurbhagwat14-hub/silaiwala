import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import api from '../../../shared/utils/api';
import { getToken, setToken, removeToken } from '../../../utils/auth';
import { announceTaskAccepted } from '../services/deliveryService';

const normalizeDeliveryBoy = (input) => {
  if (!input) return null;
  // Handle ApiResponse wrapper
  const raw = (input.data && (typeof input.success !== 'undefined' || typeof input.statusCode !== 'undefined')) ? input.data : input;

  const id = raw.id || raw._id;
  const isAvailable = typeof raw.isAvailable === 'boolean'
    ? raw.isAvailable
    : (raw.status === 'active' || raw.status === 'available');

  let status = raw.status;
  if (status === 'active') status = 'available';
  if (status === 'inactive') status = 'offline';
  if (!status) status = isAvailable ? 'available' : 'offline';
  if (!isAvailable) status = 'offline';
  if (isAvailable && status === 'offline') status = 'available';

  return {
    ...raw,
    id,
    _id: id,
    status,
    isAvailable,
    bankDetails: raw.bankDetails || {},
    upiId: raw.upiId || '',
    kycStatus: raw.kycStatus || 'none'
  };
};

const mapBackendStatusToUI = (status) => {
  const map = {
    ready_for_pickup: 'pending',
    assigned: 'accepted',
    picked_up: 'picked-up',
    out_for_delivery: 'out-for-delivery',
    delivered: 'delivered'
  };
  return map[status] || status || 'pending';
};

const toAddressLine = (shippingAddress = {}) => {
  if (!shippingAddress) return '';
  if (typeof shippingAddress === 'string') return shippingAddress;
  if (typeof shippingAddress === 'object') {
    if (typeof shippingAddress.address === 'string' && shippingAddress.address) return shippingAddress.address;
    const parts = [
      shippingAddress.street,
      shippingAddress.locality,
      shippingAddress.city,
      shippingAddress.state,
      shippingAddress.zipCode || shippingAddress.pincode
    ].filter(Boolean);
    if (parts.length > 0) return parts.join(', ');
    if (shippingAddress.receiverName || shippingAddress.name) return `${shippingAddress.receiverName || shippingAddress.name}${shippingAddress.phone ? ' (' + shippingAddress.phone + ')' : ''}`;
  }
  return '';
};

const normalizeOrder = (raw) => {
  if (!raw) return null;
  const shippingAddress = raw?.deliveryAddress || raw?.shippingAddress || {};
  const guestInfo = raw?.guestInfo || {};
  const backendStatus = raw?.status || 'pending';
  const uiStatus = mapBackendStatusToUI(backendStatus);
  const itemCount = Array.isArray(raw?.items)
    ? raw.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0)
    : (typeof raw?.items === 'number' ? raw.items : 0);
  const vendorFirst = Array.isArray(raw?.vendorItems) && raw.vendorItems.length > 0 ? raw.vendorItems[0] : null;
  const vendorData = vendorFirst?.vendorId || {};

  const tailor = raw?.tailor || vendorData;
  let vendorAddress = tailor?.location?.address || tailor?.shopAddress || (tailor?.address && typeof tailor.address === 'string' ? tailor.address : (tailor?.address?.street ? `${tailor.address.street}, ${tailor.address.city || ''}` : (tailor?.shopName || vendorFirst?.vendorName ? 'Address in notes' : 'Address unavailable')));

  const deliveryAddressCoords = raw?.deliveryAddress?.location?.coordinates;
  const dropoffCoords = raw?.dropoffLocation?.coordinates || deliveryAddressCoords;
  const derivedLat = Array.isArray(dropoffCoords) && dropoffCoords.length === 2 && dropoffCoords[1] !== 0 ? dropoffCoords[1] : raw?.latitude || null;
  const derivedLng = Array.isArray(dropoffCoords) && dropoffCoords.length === 2 && dropoffCoords[0] !== 0 ? dropoffCoords[0] : raw?.longitude || null;

  const pickupCoords = raw?.pickupLocation?.coordinates;
  const vendorDataCoords = tailor?.location?.coordinates || tailor?.shopLocation?.coordinates;

  // Priority: Latest Shop Profile > Order Snapshot
  const vendorLat = Array.isArray(vendorDataCoords) && vendorDataCoords.length === 2 && vendorDataCoords[1] !== 0
    ? vendorDataCoords[1]
    : (Array.isArray(pickupCoords) && pickupCoords.length === 2 && pickupCoords[1] !== 0 ? pickupCoords[1] : null);

  const vendorLng = Array.isArray(vendorDataCoords) && vendorDataCoords.length === 2 && vendorDataCoords[0] !== 0
    ? vendorDataCoords[0]
    : (Array.isArray(pickupCoords) && pickupCoords.length === 2 && pickupCoords[0] !== 0 ? pickupCoords[0] : null);

  const customerObj = typeof raw?.customer === 'object' ? raw.customer : null;

  return {
    ...raw,
    id: raw?.orderId || raw?._id || raw?.id,
    orderId: raw?.orderId || raw?._id || raw?.id,
    customer: (typeof raw?.customer === 'string' ? raw.customer : customerObj?.name) || shippingAddress?.name || guestInfo?.name || 'Customer',
    phone: (typeof raw?.phone === 'string' ? raw.phone : customerObj?.phoneNumber) || shippingAddress?.phone || shippingAddress?.mobile || guestInfo?.phone || raw?.customerPhone || '',
    address: (typeof raw?.address === 'string' ? raw.address : toAddressLine(raw?.address || shippingAddress)) || 'Address unavailable',
    vendorName: tailor?.shopName || raw?.vendorName || vendorData?.storeName || vendorFirst?.vendorName || 'Tailor',
    vendorAddress: raw?.vendorAddress || vendorAddress,
    vendorPhone: raw?.vendorPhone || tailor?.phone || vendorData?.phone || '',
    taskType: raw?.taskType || (['fabric-ready-for-pickup', 'fabric-picked-up', 'fabric-delivered'].includes(backendStatus) ? 'fabric-pickup' : 'order-delivery'),
    total: Number(raw?.total ?? 0),
    deliveryEarnings: Number(raw?.deliveryEarnings ?? 0),
    deliveryDistance: Number(raw?.deliveryDistance ?? 0),
    status: uiStatus,
    rawStatus: backendStatus,
    items: Array.isArray(raw?.items) ? raw.items : [],
    itemCount,
    latitude: derivedLat,
    longitude: derivedLng,
    vendorLatitude: vendorLat,
    vendorLongitude: vendorLng,
    paymentMethod: raw?.paymentMethod || 'standard',
    paymentStatus: raw?.paymentStatus || 'pending',
    orderType: raw?.orderType || 'standard',
    isTryAndBuy: raw?.orderType === 'try_and_buy' || raw?.orderType === 'check_and_buy',
    isCheckAndBuy: raw?.orderType === 'check_and_buy',
    tryAndBuyCompleted: !!raw?.deliveryFlow?.tryAndBuyCompletedAt,
  };
};

const normalizeReturn = (raw) => {
  if (!raw) return null;
  const id = raw._id || raw.id;
  const status = raw.status || 'approved';
  const customerAddress = raw.orderId?.shippingAddress || {};
  const vendorData = raw.vendorId || {};
  return {
    ...raw,
    id,
    type: 'return',
    customer: customerAddress.name || 'Customer',
    phone: customerAddress.phone || customerAddress.mobile || '',
    address: toAddressLine(customerAddress) || 'Customer Address',
    vendorName: vendorData.storeName || 'Vendor',
    vendorAddress: vendorData.shopAddress || vendorData.address?.street || 'Vendor Address',
    total: Number(raw.refundAmount || 0),
    status: status === 'approved' ? 'pending' : (status === 'processing' ? 'accepted' : status),
    rawStatus: status,
    items: Array.isArray(raw.items) ? raw.items : []
  };
};

export const useDeliveryAuthStore = create(
  persist(
    (set, get) => ({
      deliveryBoy: null,
      token: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: false,
      orders: [],
      returns: [],
      selectedOrder: null,
      isLoadingOrders: false,
      isLoadingOrder: false,
      isUpdatingOrderStatus: false,
      isUpdatingStatus: false,
      dashboardStats: null,

      // --- AUTH ACTIONS ---
      sendOtp: async (phone) => {
        set({ isLoading: true });
        try {
          const res = await api.post('/auth/send-otp', { phone, expectedRole: 'delivery' });
          set({ isLoading: false }); return res.data || res;
        } catch (e) { set({ isLoading: false }); throw e; }
      },
      verifyOtpAndLogin: async (phone, otp) => {
        set({ isLoading: true });
        try {
          const res = await api.post('/auth/verify-otp', { phone, otp, expectedRole: 'delivery' });
          const payload = res.data || res;
          const user = normalizeDeliveryBoy(payload.data);
          setToken(payload.token);
          localStorage.setItem('delivery-refresh-token', payload.refreshToken || payload.token);
          set({ deliveryBoy: user, token: payload.token, refreshToken: payload.refreshToken || payload.token, isAuthenticated: true, isLoading: false });
          return { success: true, deliveryBoy: user };
        } catch (e) { set({ isLoading: false }); throw e; }
      },
      login: async (email, password) => {
        set({ isLoading: true });
        try {
          const res = await api.post('/auth/login', { email, password, expectedRole: 'delivery' });
          const payload = res.data || res;
          const user = normalizeDeliveryBoy(payload.data);
          setToken(payload.token);
          localStorage.setItem('delivery-refresh-token', payload.refreshToken || payload.token);
          set({ deliveryBoy: user, token: payload.token, refreshToken: payload.refreshToken || payload.token, isAuthenticated: true, isLoading: false });
          return { success: true, deliveryBoy: user };
        } catch (e) { set({ isLoading: false }); throw e; }
      },
      sendRegistrationOtp: async (phone, email) => {
        set({ isLoading: true });
        try {
          const res = await api.post('/auth/send-otp', { phoneNumber: phone, email });
          set({ isLoading: false });
          return res.data || res;
        } catch (e) { set({ isLoading: false }); throw e; }
      },
      verifyRegistrationOtp: async (phone, otp) => {
        set({ isLoading: true });
        try {
          const res = await api.post('/auth/verify-otp', { phoneNumber: phone, otp });
          set({ isLoading: false });
          return res.data || res;
        } catch (e) { set({ isLoading: false }); throw e; }
      },
      register: async (data) => {
        set({ isLoading: true });
        try {
          const res = await api.post('/auth/register', data);
          set({ isLoading: false });
          return res.data || res;
        } catch (e) { set({ isLoading: false }); throw e; }
      },
      logout: async () => {
        // Remove FCM token from database BEFORE clearing auth
        try {
            const { removeDeviceTokenOnLogout } = await import('../../../hooks/usePushNotifications');
            await removeDeviceTokenOnLogout();
        } catch (_) {}
        const rt = localStorage.getItem('delivery-refresh-token');
        if (rt) api.post('/delivery/auth/logout', { refreshToken: rt }).catch(() => { });
        set({ deliveryBoy: null, token: null, refreshToken: null, isAuthenticated: false, orders: [], returns: [] });
        removeToken();
        localStorage.removeItem('delivery-refresh-token');
        localStorage.removeItem('delivery-auth-storage');
        window.location.href = '/delivery/login';
      },

      // --- PROFILE ACTIONS ---
      fetchProfile: async () => {
        set({ isLoading: true });
        try {
          const res = await api.get('/deliveries/me');
          const user = normalizeDeliveryBoy(res.data || res);
          set({ deliveryBoy: user, isLoading: false }); return user;
        } catch (e) { set({ isLoading: false }); throw e; }
      },
      fetchProfileSummary: async () => {
        try {
          const res = await api.get('/delivery/orders/profile-summary');
          const merged = normalizeDeliveryBoy({ ...get().deliveryBoy, ...(res.data || res) });
          set({ deliveryBoy: merged }); return merged;
        } catch (e) { throw e; }
      },
      updateProfile: async (data) => {
        set({ isLoading: true });
        try {
          const res = await api.patch('/deliveries/profile', data);
          const user = normalizeDeliveryBoy(res.data || res);
          set({ deliveryBoy: user, isLoading: false }); return user;
        } catch (e) { set({ isLoading: false }); throw e; }
      },
      updateStatus: async (status) => {
        const current = get().deliveryBoy;
        if (!current) return false;

        const isOnline = status === 'available' || status === 'active' || status === true;
        const normalizedStatus = isOnline ? 'available' : 'offline';
        const previousStatus = current.status;
        const previousIsAvailable = current.isAvailable;

        // 🚀 Optimistic Update: Change status instantly in store
        set({ 
          isUpdatingStatus: true, 
          deliveryBoy: normalizeDeliveryBoy({ ...current, status: normalizedStatus, isAvailable: isOnline }) 
        });

        try {
          const res = await api.patch('/deliveries/status', {
            isAvailable: isOnline,
            status: isOnline ? 'active' : 'inactive'
          });
          const payload = res.data?.data || res.data || res;
          set({
            deliveryBoy: normalizeDeliveryBoy({ ...current, ...payload, status: normalizedStatus, isAvailable: isOnline }),
            isUpdatingStatus: false
          });
          return true;
        } catch (e) {
          // ⚠️ Rollback on failure
          set({
            deliveryBoy: normalizeDeliveryBoy({ ...current, status: previousStatus, isAvailable: previousIsAvailable }),
            isUpdatingStatus: false
          });
          throw e;
        }
      },
      _lastLocationUpdate: 0,
      updateLocation: async (latitude, longitude, eta, distanceRemaining, address = null) => {
        // The web app signs in through authStore, so `deliveryBoy` may be empty here —
        // still send the position (customers track the rider from it). Skip only when we
        // know the partner is offline.
        const current = get().deliveryBoy;
        if (current?.status === 'offline') return;
        if (!Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude))) return;
        // Throttle: max once per 5 seconds for smoother live tracking
        const now = Date.now();
        if (now - (get()._lastLocationUpdate || 0) < 5000) return;
        set({ _lastLocationUpdate: now });
        try {
          const payload = { lat: latitude, lng: longitude, eta, distanceRemaining };
          if (address) payload.address = address;
          const res = await api.patch('/deliveries/status', payload);
          if (current) set({ deliveryBoy: normalizeDeliveryBoy({ ...current, ...(res.data || res) }) });
        } catch (e) { console.error("Location Update Failed", e); }
      },

      // --- ORDER ACTIONS ---
      fetchDashboardSummary: async () => {
        try {
          const res = await api.get('/deliveries/stats');
          const p = res.data || res || {};
          const stats = { ...p, recentOrders: (p.recentOrders || []).map(normalizeOrder) };
          set({ dashboardStats: stats });
          return stats;
        } catch (e) { throw e; }
      },
      fetchAvailableOrders: async (opt = {}) => {
        set({ isLoadingOrders: true });
        try {
          const res = await api.get('/deliveries/available-orders', { params: opt });
          const p = res.data || res;
          const ordersList = p?.orders || p?.data || (Array.isArray(p) ? p : []);
          const list = (Array.isArray(ordersList) ? ordersList : []).map(normalizeOrder);
          set({ orders: list, isLoadingOrders: false }); return list;
        } catch (e) { set({ isLoadingOrders: false }); throw e; }
      },
      fetchOrders: async (opt = {}) => {
        set({ isLoadingOrders: true });
        try {
          const res = await api.get('/deliveries/orders', { params: opt });
          const p = res.data || res;
          const ordersList = p?.orders || p?.data || (Array.isArray(p) ? p : []);
          // Sort by latest update to ensure status changes are seen first
          const orders = (Array.isArray(ordersList) ? ordersList : [])
            .map(normalizeOrder)
            .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
          set({ orders, isLoadingOrders: false }); return orders;
        } catch (e) { set({ isLoadingOrders: false }); throw e; }
      },
      fetchOrderById: async (id) => {
        set({ isLoadingOrder: true });
        try {
          const res = await api.get(`/deliveries/orders/${id}`);
          const orderData = res.data?.data || res.data || res;
          const order = normalizeOrder(orderData);
          set({ selectedOrder: order, isLoadingOrder: false }); return order;
        } catch (e) { set({ isLoadingOrder: false }); throw e; }
      },
      acceptOrder: async (id, opt = {}) => {
        const currentOrders = get().orders || [];
        const targetedOrder = currentOrders.find(o => o.id === id || o._id === id || o.orderId === id);

        // 🚀 Optimistic Update: Move order to active state immediately if possible
        if (targetedOrder) {
          set({
            orders: currentOrders.map(o => (o.id === id || o._id === id || o.orderId === id) ? { ...o, status: 'accepted' } : o)
          });
        }

        set({ isUpdatingOrderStatus: true });
        try {
          const res = await api.post(`/deliveries/orders/${id}/accept`, opt);
          announceTaskAccepted(id, res.data?.data);
          const payload = res.data?.data || res.data || res;
          const order = normalizeOrder(payload.order || payload);

          set({
            orders: [order, ...get().orders.filter(o => o.id !== id && o._id !== id && o.orderId !== id)],
            isUpdatingOrderStatus: false
          });
          return order;
        } catch (e) {
          // ⚠️ Rollback: Fetch orders again or revert if we have local copy
          set({ isUpdatingOrderStatus: false });
          get().fetchAvailableOrders();
          throw e;
        }
      },
      rejectOrder: async (id) => {
        set({ isUpdatingOrderStatus: true });
        try {
          // Declining an offer must never drop a task I already accepted (see backend onlyIfPending)
          const res = await api.post(`/deliveries/orders/${id}/reject`, { onlyIfPending: true });
          // Remove order from active orders list locally
          set({
            orders: get().orders.filter(o => o.id !== id),
            isUpdatingOrderStatus: false
          });
          return res.data || res;
        } catch (e) {
          set({ isUpdatingOrderStatus: false });
          throw e;
        }
      },
      cancelOrder: async (id, reason) => {
        set({ isUpdatingOrderStatus: true });
        try {
          // The backend route for a partner canceling/rejecting an assigned task is /deliveries/orders/:id/reject
          const res = await api.post(`/deliveries/orders/${id}/reject`, { reason });
          const payload = res.data?.data || res.data || res;
          const order = normalizeOrder(payload.order || payload);
          set({
            orders: get().orders.map(o => o.id === id ? order : o),
            isUpdatingOrderStatus: false
          });
          return order;
        } catch (e) {
          set({ isUpdatingOrderStatus: false });
          throw e;
        }
      },
      updateOrderStatus: async (id, status, opt = {}) => {
        set({ isUpdatingOrderStatus: true });
        try {
          const res = await api.patch(`/deliveries/orders/${id}/status`, { status, ...opt });
          const payload = res.data?.data || res.data || res;
          const order = normalizeOrder(payload.order || payload);
          if (payload.rider) set({ deliveryBoy: normalizeDeliveryBoy({ ...get().deliveryBoy, ...payload.rider }) });
          if (get().selectedOrder?.id === id) set({ selectedOrder: order });
          set({ isUpdatingOrderStatus: false }); return order;
        } catch (e) { set({ isUpdatingOrderStatus: false }); throw e; }
      },
      completeOrder: async (id, otp, opt = {}) => {
        set({ isUpdatingOrderStatus: true });
        try {
          const res = await api.patch(`/delivery/orders/${id}/status`, { status: 'delivered', otp, ...opt });
          const payload = res.data?.data || res.data || res;
          const order = normalizeOrder(payload.order || payload);
          if (payload.rider) set({ deliveryBoy: normalizeDeliveryBoy({ ...get().deliveryBoy, ...payload.rider }) });
          set({ isUpdatingOrderStatus: false }); return order;
        } catch (e) { set({ isUpdatingOrderStatus: false }); throw e; }
      },
      markArrivedAtCustomer: async (id, opt = {}) => {
        set({ isUpdatingOrderStatus: true });
        try {
          const res = await api.patch(`/delivery/orders/${id}/arrived`, opt);
          const order = normalizeOrder(res.data?.data || res.data || res);
          set({ isUpdatingOrderStatus: false, selectedOrder: order }); return order;
        } catch (e) { set({ isUpdatingOrderStatus: false }); throw e; }
      },
      submitTryAndBuy: async (id, items) => {
        set({ isUpdatingOrderStatus: true });
        try {
          const res = await api.patch(`/delivery/orders/${id}/try-buy`, { items });
          const order = normalizeOrder(res.data?.data || res.data || res);
          set({ isUpdatingOrderStatus: false, selectedOrder: order }); return order;
        } catch (e) { set({ isUpdatingOrderStatus: false }); throw e; }
      },
      setPaymentMethod: async (id, method) => {
        set({ isUpdatingOrderStatus: true });
        try {
          const res = await api.patch(`/delivery/orders/${id}/payment`, { method });
          const data = res.data?.data || res.data || res;
          const order = normalizeOrder(data.order || data);
          set({ isUpdatingOrderStatus: false, selectedOrder: order }); return data;
        } catch (e) { set({ isUpdatingOrderStatus: false }); throw e; }
      },
      completeDeliveryFlow: async (id, { otp, openBoxPhoto, deliveryProofPhoto, paymentMethod, signature, note }) => {
        set({ isUpdatingOrderStatus: true });
        try {
          const res = await api.patch(`/deliveries/orders/${id}/complete`, { otp, openBoxPhoto, deliveryProofPhoto, paymentMethod, signature, note });
          const data = res.data?.data || res.data || res;
          const order = normalizeOrder(data.order || data);
          if (data.rider) set({ deliveryBoy: normalizeDeliveryBoy({ ...get().deliveryBoy, ...data.rider }) });
          set({ isUpdatingOrderStatus: false, selectedOrder: order }); return order;
        } catch (e) { set({ isUpdatingOrderStatus: false }); throw e; }
      },
      resendDeliveryOtp: async (id) => {
        const res = await api.post(`/deliveries/orders/${id}/resend-delivery-otp`);
        return res.data || res;
      },
      getCompanyQR: async (id) => {
        const res = await api.get(`/deliveries/orders/${id}/company-qr`);
        return res.data || res;
      },
      setBalance: (data) => {
        const c = get().deliveryBoy;
        if (c) set({ deliveryBoy: normalizeDeliveryBoy({ ...c, ...data }) });
      },

      // --- RETURN ACTIONS ---
      fetchAvailableReturns: async () => {
        set({ isLoadingOrders: true });
        try {
          const res = await api.get('/delivery/returns/available');
          const list = ((res.data || res)?.returns || []).map(normalizeReturn);
          set({ returns: list, isLoadingOrders: false }); return list;
        } catch (e) { set({ isLoadingOrders: false }); throw e; }
      },
      acceptReturn: async (id) => {
        set({ isUpdatingOrderStatus: true });
        try {
          const res = await api.post(`/delivery/returns/${id}/accept`);
          const ret = normalizeReturn(res.data || res);
          set((s) => ({ returns: s.returns.filter(r => String(r.id) !== String(id)), isUpdatingOrderStatus: false }));
          return ret;
        } catch (e) { set({ isUpdatingOrderStatus: false }); throw e; }
      },
      updateReturnStatus: async (id, status, opt = {}) => {
        set({ isUpdatingOrderStatus: true });
        try {
          const res = await api.patch(`/delivery/returns/${id}/status`, { status, ...opt });
          const ret = normalizeReturn(res.data || res);
          set({ isUpdatingOrderStatus: false }); return ret;
        } catch (e) { set({ isUpdatingOrderStatus: false }); throw e; }
      },

      initialize: () => {
        const token = getToken();
        if (token) {
          const stored = JSON.parse(localStorage.getItem('delivery-auth-storage') || '{}');
          if (stored.state?.deliveryBoy) {
            set({ deliveryBoy: normalizeDeliveryBoy(stored.state.deliveryBoy), token, refreshToken: localStorage.getItem('delivery-refresh-token'), isAuthenticated: true });
          }
        }
      },
    }),
    {
      name: 'delivery-auth-storage',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ token: s.token, refreshToken: s.refreshToken, deliveryBoy: s.deliveryBoy, isAuthenticated: s.isAuthenticated }),
    }
  )
);

if (typeof window !== 'undefined') {
  window.addEventListener('global-auth-failure', (e) => {
    if (e.detail?.scope === 'delivery') useDeliveryAuthStore.getState().logout();
  });
}
