import { create } from 'zustand';
import axios from 'axios';
import api from '../../../shared/utils/api';
import { fromBridalVisit, fromHomeVisit, fromRequest } from '../utils/format';

const useMeasurementStore = create((set, get) => ({
    profile: null,
    stats: null,
    requests: [],
    loading: false,
    error: null,

    // Auth
    login: async (credentials) => {
        set({ loading: true, error: null });
        try {
            const res = await api.post('/auth/login', credentials);
            set({ loading: false });
            return res.data;
        } catch (error) {
            set({ error: error.response?.data?.message || 'Login failed', loading: false });
            throw error;
        }
    },

    register: async (data) => {
        set({ loading: true, error: null });
        try {
            const res = await api.post('/auth/register', { ...data, role: 'measurement_executive' });
            set({ loading: false });
            return res.data;
        } catch (error) {
            const errData = error.response?.data;
            const errorMsg = errData?.errors?.[0] || errData?.message || 'Registration failed';
            set({ error: errorMsg, loading: false });
            throw error;
        }
    },

    logout: () => {
        try {
            localStorage.removeItem('executive_token');
            localStorage.removeItem('executive_user');
        } catch (e) {}
        set({ profile: null, stats: null, requests: [], error: null, loading: false });
    },

    // Profile & Dashboard
    fetchDashboard: async () => {
        set({ loading: true, error: null });
        try {
            const res = await api.get('/measurement-executive/dashboard');
            if (res.data?.data) {
                set({ 
                    profile: res.data.data.profile, 
                    stats: res.data.data.stats, 
                    loading: false,
                    error: null
                });
            } else {
                set({ loading: false });
            }
        } catch (error) {
            if (axios.isCancel(error) || error.name === 'CanceledError' || error.code === 'ERR_CANCELED') return;
            set({ error: error.response?.data?.message || error.message || 'Failed to load dashboard', loading: false });
        }
    },

    toggleAvailability: async (status) => {
        try {
            const res = await api.put('/measurement-executive/availability', { status });
            set(state => ({
                profile: { ...state.profile, availabilityStatus: res.data.data.availabilityStatus }
            }));
            return res.data;
        } catch (error) {
            console.error('Error toggling availability:', error);
            throw error;
        }
    },

    updateLocation: async (coordinates) => {
        try {
            await api.put('/measurement-executive/location', { coordinates });
        } catch (error) {
            console.error('Location update failed:', error);
        }
    },

    updateProfile: async (data) => {
        try {
            const res = await api.put('/measurement-executive/profile', data);
            set(state => ({
                profile: res.data.data
            }));
            
            // Re-fetch dashboard to update stats and user object if needed
            await get().fetchDashboard();
            return res.data;
        } catch (error) {
            console.error('Profile update failed:', error);
            throw error;
        }
    },

    // Requests
    fetchRequests: async (statusFilter = 'pending') => {
        set({ loading: true, error: null });
        try {
            const res = await api.get(`/measurement-executive/requests?status=${statusFilter}`);
            set({ requests: res.data.data, loading: false });
        } catch (error) {
            set({ error: error.response?.data?.message || 'Failed to load requests', loading: false });
        }
    },

    getRequestDetail: async (id) => {
        set({ loading: true, error: null });
        try {
            const res = await api.get(`/measurement-executive/requests/${id}`);
            set({ loading: false });
            return res.data.data;
        } catch (error) {
            set({ error: error.response?.data?.message || 'Failed to load request details', loading: false });
            throw error;
        }
    },

    acceptRequest: async (id) => {
        try {
            await api.put(`/measurement-executive/requests/${id}/accept`);
            get().fetchRequests('active');
        } catch (error) {
            throw error;
        }
    },

    rejectRequest: async (id) => {
        try {
            await api.put(`/measurement-executive/requests/${id}/reject`);
            get().fetchRequests('pending');
        } catch (error) {
            throw error;
        }
    },

    // OTP
    generateOTP: async (id) => {
        try {
            await api.post(`/measurement-executive/requests/${id}/generate-otp`);
        } catch (error) {
            throw error;
        }
    },

    verifyOTP: async (id, otp, consents) => {
        await api.post(`/measurement-executive/requests/${id}/verify-otp`, { otp, consents });
    },

    // Visit
    markArrival: async (id) => {
        const res = await api.put(`/measurement-executive/requests/${id}/arrive`);
        return res.data?.data;
    },

    rescheduleRequest: async (id, payload) => {
        const res = await api.put(`/measurement-executive/requests/${id}/reschedule`, payload);
        return res.data?.data;
    },

    /** Every job type (Tailor at Home, Home Visit, Bridal) as one new / active / completed list */
    fetchAllRequests: async () => {
        const list = (url) => api.get(url).then((r) => r.data?.data || []).catch(() => []);
        const [pending, active, visits, bridals, history] = await Promise.all([
            list('/measurement-executive/requests?status=pending'),
            list('/measurement-executive/requests?status=active'),
            list('/executive-visits/partner/list'),
            list('/bridal/partner/executive/visits'),
            list('/measurement-executive/history'),
        ]);
        return {
            pending: pending.map(fromRequest),
            active: [
                ...active.map(fromRequest),
                ...visits.filter((v) => ['assigned', 'on_the_way', 'arrived'].includes(v.status)).map(fromHomeVisit),
                ...bridals.filter((b) => b.visit?.status !== 'completed').map(fromBridalVisit),
            ],
            completed: history.filter((j) => j.status === 'completed'),
        };
    },

    // Upload
    uploadMeasurements: async (id, formData) => {
        try {
            await api.post(`/measurement-executive/requests/${id}/upload`, formData);
        } catch (error) {
            throw error;
        }
    },

    completeMeasurement: async (id) => {
        try {
            await api.put(`/measurement-executive/requests/${id}/complete`);
            get().fetchRequests('completed');
        } catch (error) {
            throw error;
        }
    }
}));

export default useMeasurementStore;
