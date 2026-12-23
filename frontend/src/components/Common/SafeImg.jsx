import React, { useEffect, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { getImageUrl } from '../../utils/imageUrl';

/**
 * Drop-in <img> replacement that resolves relative/Windows paths and renders a clean
 * fallback (never a browser broken-image icon) when src is missing or fails to load.
 */
const SafeImg = ({
    src,
    alt = '',
    className = '',
    fallback = null,
    fallbackText = '',
    hideOnError = false,
    resolve = true,
    onError,
    ...rest
}) => {
    const resolved = resolve ? getImageUrl(src) : (src || '');
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        setFailed(false);
    }, [resolved]);

    if (!resolved || failed) {
        if (hideOnError) return null;
        if (fallback !== null) return fallback;
        return (
            <span
                aria-hidden="true"
                className={`inline-flex items-center justify-center bg-gradient-to-br from-[#F4EBF9] to-[#E6D6F2] text-[#843D9B]/50 ${className}`}
            >
                {fallbackText ? (
                    <span className="text-xl font-bold uppercase">{String(fallbackText).charAt(0)}</span>
                ) : (
                    <ImageIcon size={20} strokeWidth={1.6} />
                )}
            </span>
        );
    }

    return (
        <img
            src={resolved}
            alt={alt}
            className={className}
            onError={(e) => {
                setFailed(true);
                if (onError) onError(e);
            }}
            {...rest}
        />
    );
};

export default SafeImg;
