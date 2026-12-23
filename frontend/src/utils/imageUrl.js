import { SOCKET_URL } from '../config/constants';

export const getImageUrl = (img) => {
    if (!img || typeof img !== 'string') return '';
    const clean = img.trim().replace(/\\/g, '/');
    if (!clean || clean === 'null' || clean === 'undefined' || clean === 'default_profile.png' || clean === 'default.png') return '';
    if (clean.startsWith('http') || clean.startsWith('data:') || clean.startsWith('blob:')) return clean;
    const separator = clean.startsWith('/') ? '' : '/';
    return `${SOCKET_URL}${separator}${clean}`;
};
