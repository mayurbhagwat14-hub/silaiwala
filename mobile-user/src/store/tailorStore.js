import { create } from 'zustand';
import api from '../lib/api';
import { isCancel } from '../lib/api';

let latestRequest = 0;

const useTailorStore = create((set) => ({
    tailors: [],
    isLoading: false,
    error: null,

    fetchTailors: async (params = {}) => {
        const { tailors, isLoading } = useTailorStore.getState();
        // Skip a parameterless refetch when data is already there / on the way.
        // A call WITH params (e.g. the location changed) always runs; the newest one wins.
        if (Object.keys(params).length === 0 && (isLoading || tailors.length > 0)) return;

        const requestId = ++latestRequest;
        set({ isLoading: true, error: null });
        try {
            const response = await api.get('/customers/tailors', { params });
            if (requestId !== latestRequest) return; // an older location's answer
            set({ tailors: response.data.data || [], isLoading: false });
        } catch (err) {
            if (requestId !== latestRequest) return;
            if (!isCancel(err)) {
                set({ error: err.message, isLoading: false });
            }
        }
    }
}));

export default useTailorStore;
