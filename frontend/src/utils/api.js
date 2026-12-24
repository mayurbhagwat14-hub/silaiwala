import axios from 'axios';
import { API_URL } from '../config/constants';
import { getToken, removeToken } from './auth';

// Ensure the base URL has a protocol to prevent it from being treated as a relative path
const getBaseUrl = () => {
    let url = import.meta.env.VITE_API_URL || API_URL;
    if (url && !url.startsWith('http') && !url.startsWith('/')) {
        url = `https://${url}`;
    }
    return url;
};

const api = axios.create({
    baseURL: getBaseUrl(),
    withCredentials: true,
});

// Request interceptor for adding JWT token
api.interceptors.request.use(
    (config) => {
        // Prevent Mobile WebView / HTTP caching for GET requests
        if (config.method?.toLowerCase() === 'get') {
            if (config.headers?.set) {
                config.headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
                config.headers.set('Pragma', 'no-cache');
                config.headers.set('Expires', '0');
            } else if (config.headers) {
                config.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
                config.headers['Pragma'] = 'no-cache';
                config.headers['Expires'] = '0';
            }
            config.params = { ...config.params, _t: Date.now() };
            // Identical GETs are NOT cancelled: two sections of a page often need the same data
            // (orders, settings, categories), and aborting one left it empty or loading forever.
        }

        // Global fix for FormData boundary issues
        if (config.data instanceof FormData) {
            if (config.headers && config.headers.has && config.headers.has('Content-Type')) {
                 config.headers.delete('Content-Type');
            } else if (config.headers && config.headers['Content-Type']) {
                 delete config.headers['Content-Type'];
            }
        }

        const token = getToken();
        const hasAuth = config.headers && (config.headers.get?.('Authorization') || config.headers.Authorization);
        if (token && !hasAuth) {
            if (config.headers.set) {
                config.headers.set('Authorization', `Bearer ${token}`);
            } else {
                config.headers.Authorization = `Bearer ${token}`;
            }
        }

        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

// Response interceptor for handling global errors
api.interceptors.response.use(
    (response) => {
        return response;
    },
    (error) => {
        if (axios.isCancel(error)) {
            // Silently handle cancellation, it's expected behavior
        }

        // Catch offline / network disconnect errors
        if (!error.response && (!navigator.onLine || error.message === 'Network Error' || error.code === 'ERR_NETWORK' || error.code === 'ECONNABORTED')) {
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('app_network_offline'));
            }
        }

        // Global error handling: e.g., clear session on explicit 401 from auth endpoints
        if (error.response && error.response.status === 401) {
            const url = error.config?.url || '';
            if (url.includes('/auth/me') || url.includes('/tailors/me') || url.includes('/auth/check-user')) {
                removeToken();
            }
        }
        return Promise.reject(error);
    }
);

export default api;
