import React, { useEffect, useRef, useState } from 'react';
import { cn } from '../../utils/cn';
import { cloudinaryUrl, isCloudinaryUrl } from '../../utils/cloudinaryImage';

/**
 * Loads an image in steps: a tiny blurred preview appears at once (Cloudinary only,
 * ~1 KB), then the resized full image fades in when it has downloaded. Off-screen
 * images wait until scrolled near (lazy). Other URLs load as-is with a soft shimmer.
 *
 * width/height are the display size in CSS px; the image is fetched at 2x for sharp screens.
 */
const ProgressiveImage = ({ src, alt = '', width, height, className, imgClassName }) => {
    const imgRef = useRef(null);
    const [loaded, setLoaded] = useState(false);
    const [useOriginal, setUseOriginal] = useState(false);

    const cloud = isCloudinaryUrl(src);
    const scale = 2;
    const fullSrc = cloud && !useOriginal
        ? cloudinaryUrl(src, { width: width && width * scale, height: height && height * scale })
        : src;
    const previewSrc = cloud
        ? cloudinaryUrl(src, { width: 24, height: width && height ? Math.round((24 * height) / width) : undefined, blur: true })
        : null;

    // New image: start over from the preview
    useEffect(() => {
        setLoaded(false);
        setUseOriginal(false);
    }, [src]);

    // Already in the browser cache: onLoad may have fired before React attached it
    useEffect(() => {
        const img = imgRef.current;
        if (img?.complete && img.naturalWidth > 0) setLoaded(true);
    }, [fullSrc]);

    return (
        <div className={cn('relative overflow-hidden bg-[#F6EEFA]', className)}>
            {!loaded && (previewSrc ? (
                <img
                    src={previewSrc}
                    alt=""
                    aria-hidden="true"
                    className="absolute inset-0 h-full w-full scale-110 object-cover blur-md"
                />
            ) : (
                <span className="absolute inset-0 animate-pulse bg-[#EFE3F5]" aria-hidden="true" />
            ))}
            <img
                ref={imgRef}
                src={fullSrc}
                alt={alt}
                loading="lazy"
                decoding="async"
                onLoad={() => setLoaded(true)}
                onError={() => { if (cloud && !useOriginal) setUseOriginal(true); }}
                className={cn('relative h-full w-full object-cover transition-opacity duration-500', loaded ? 'opacity-100' : 'opacity-0', imgClassName)}
            />
        </div>
    );
};

export default ProgressiveImage;
