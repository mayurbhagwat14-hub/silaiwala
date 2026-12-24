import React, { useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { cn } from '../../utils/cn';
import { getImageUrl } from '../../utils/imageUrl';

/**
 * Photo in a box with a loading shimmer. When there is no photo (or it fails to load)
 * it tries `fallback`, then shows a plain tile with the first letter of `alt`.
 * It never shows a stock photo in place of a real person or product.
 */
const SafeImage = ({ src, alt = '', className, fallback = '' }) => {
    const candidates = [getImageUrl(src), getImageUrl(fallback)].filter(Boolean);
    const [failed, setFailed] = useState([]);
    const [loadedSrc, setLoadedSrc] = useState('');

    const current = candidates.find((url) => !failed.includes(url));
    const initial = String(alt || '').trim().charAt(0).toUpperCase();

    return (
        <div className={cn('relative overflow-hidden', className)}>
            {current ? (
                <>
                    {loadedSrc !== current && <span aria-hidden="true" className="absolute inset-0 animate-pulse bg-[#F3EEF6]" />}
                    <img
                        key={current}
                        src={current}
                        alt={alt}
                        loading="lazy"
                        className={cn('h-full w-full object-cover transition-opacity duration-300', loadedSrc === current ? 'opacity-100' : 'opacity-0')}
                        onLoad={() => setLoadedSrc(current)}
                        onError={() => setFailed((list) => [...list, current])}
                    />
                </>
            ) : (
                <span
                    role={alt ? 'img' : undefined}
                    aria-label={alt || undefined}
                    className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#F4EBF9] to-[#E6D6F2] font-bold text-[#843D9B]/60"
                >
                    {initial || <ImageIcon size={20} strokeWidth={1.6} />}
                </span>
            )}
        </div>
    );
};

export default SafeImage;
