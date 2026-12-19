/**
 * Build a resized / compressed version of a Cloudinary image URL by inserting a
 * transformation after "/upload/". Non-Cloudinary URLs are returned unchanged.
 *
 *   cloudinaryUrl(url, { width: 240, height: 320 })   -> small, auto format & quality
 *   cloudinaryUrl(url, { width: 24, blur: true })     -> ~1 KB blurred placeholder
 */
const CLOUDINARY_UPLOAD = /^(https?:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/i;

export const isCloudinaryUrl = (url) => typeof url === 'string' && CLOUDINARY_UPLOAD.test(url.trim());

export function cloudinaryUrl(url, { width, height, blur = false, quality } = {}) {
    if (!isCloudinaryUrl(url)) return url || '';
    const [, base, rest] = url.trim().match(CLOUDINARY_UPLOAD);

    const parts = ['f_auto', `q_${quality || (blur ? 'auto:low' : 'auto')}`];
    if (width && height) parts.push('c_fill', 'g_auto', `w_${Math.round(width)}`, `h_${Math.round(height)}`);
    else if (width) parts.push('c_limit', `w_${Math.round(width)}`);
    if (blur) parts.push('e_blur:300');

    return `${base}${parts.join(',')}/${rest}`;
}
