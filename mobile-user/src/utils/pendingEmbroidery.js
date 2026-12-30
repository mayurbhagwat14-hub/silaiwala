// Port of modules/customer/utils/pendingEmbroidery.js
import { sessionStore } from '../lib/storage';

/**
 * Embroidery designs picked on the Embroidery Hub, waiting to be added to the next
 * stitching service the customer configures (ServiceDetail picks them up once).
 * Kept for this browser session only.
 */
const KEY = 'pending_embroidery_addons';

export const getPendingEmbroidery = () => {
    try {
        const list = JSON.parse(sessionStore.getItem(KEY) || '[]');
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
};

export const setPendingEmbroidery = (designs) => {
    try {
        if (designs?.length) sessionStore.setItem(KEY, JSON.stringify(designs));
        else sessionStore.removeItem(KEY);
    } catch { /* private mode */ }
};

export const clearPendingEmbroidery = () => setPendingEmbroidery([]);
