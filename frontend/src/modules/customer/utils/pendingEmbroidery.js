/**
 * Embroidery designs picked on the Embroidery Hub, waiting to be added to the next
 * stitching service the customer configures (ServiceDetail picks them up once).
 * Kept for this browser session only.
 */
const KEY = 'pending_embroidery_addons';

export const getPendingEmbroidery = () => {
    try {
        const list = JSON.parse(sessionStorage.getItem(KEY) || '[]');
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
};

export const setPendingEmbroidery = (designs) => {
    try {
        if (designs?.length) sessionStorage.setItem(KEY, JSON.stringify(designs));
        else sessionStorage.removeItem(KEY);
    } catch { /* private mode */ }
};

export const clearPendingEmbroidery = () => setPendingEmbroidery([]);
