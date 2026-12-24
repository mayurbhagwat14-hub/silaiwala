import { SOCKET_URL } from '../config/constants';

// Values the backend stores when no real photo was uploaded
const EMPTY_VALUES = new Set(['null', 'undefined', '[object object]', 'default_profile.png', 'default.png', 'no-photo.jpg']);

// Files that ship with this website (frontend/public), not with the backend
const SITE_FILE = /^\/(?:(?:images|assets|icons|landing|brand|src)\/|[^/]+\.(?:png|jpe?g|svg|webp|avif)$)/i;

// Upload links saved while running locally / over LAN; they only open on that machine
const LOCAL_UPLOAD = /^https?:\/\/(?:localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)(?::\d+)?\/(?:api\/(?:v1\/)?)?uploads\//i;

const uploadUrl = (file) => `${SOCKET_URL}/api/v1/uploads/${file}`;

/** Turn any stored image value (full URL, relative path, Windows path, { url }) into a loadable URL, or ''. */
export const getImageUrl = (img) => {
    if (Array.isArray(img)) return getImageUrl(img[0]);
    if (img && typeof img === 'object') return getImageUrl(img.secure_url || img.url || img.image);
    if (!img || typeof img !== 'string') return '';

    const raw = img.trim();
    if (/^(data|blob):/i.test(raw)) return raw;

    const clean = raw.replace(/\\/g, '/');
    if (!clean || EMPTY_VALUES.has(clean.replace(/^.*\//, '').toLowerCase())) return '';
    if (LOCAL_UPLOAD.test(clean)) return uploadUrl(clean.replace(LOCAL_UPLOAD, ''));
    if (/^https?:\/\//i.test(clean)) return clean;
    if (clean.startsWith('//')) return `https:${clean}`;
    if (SITE_FILE.test(clean)) return clean;

    const upload = clean.match(/(?:^|\/)uploads\/(.+)$/i);
    if (upload) return uploadUrl(upload[1]);
    return `${SOCKET_URL}${clean.startsWith('/') ? '' : '/'}${clean}`;
};
