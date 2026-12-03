// Product photos: big swipeable hero (no fade/blur), thumbnails underneath, tap → full-screen viewer.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Expand } from 'lucide-react';
import { getImageUrl } from '../../../../utils/imageUrl';

const FALLBACK = 'https://placehold.co/600x750/e6e8f0/843d9b?text=Product';
const onImgError = (e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK; };

/** Horizontal scroll-snap strip that reports / follows the active slide. */
const useSlider = (index, onIndexChange) => {
    const ref = useRef(null);
    const fromScroll = useRef(false);

    const onScroll = useCallback(() => {
        const el = ref.current;
        if (!el || !el.clientWidth) return;
        const i = Math.round(el.scrollLeft / el.clientWidth);
        if (i !== index) {
            fromScroll.current = true;
            onIndexChange(i);
        }
    }, [index, onIndexChange]);

    // Thumbnail / dot taps move the strip.
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        if (fromScroll.current) { fromScroll.current = false; return; }
        el.scrollTo({ left: index * el.clientWidth, behavior: 'smooth' });
    }, [index]);

    return { ref, onScroll };
};

const Lightbox = ({ images, alt, index, onIndexChange, onClose }) => {
    const { ref, onScroll } = useSlider(index, onIndexChange);

    // Open on the tapped photo without animating.
    useEffect(() => {
        const el = ref.current;
        if (el) el.scrollLeft = index * el.clientWidth;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'Escape') onClose();
            if (e.key === 'ArrowRight') onIndexChange(Math.min(images.length - 1, index + 1));
            if (e.key === 'ArrowLeft') onIndexChange(Math.max(0, index - 1));
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [index, images.length, onClose, onIndexChange]);

    return createPortal(
        <div className="fixed inset-0 z-[400] flex flex-col bg-black" role="dialog" aria-modal="true" aria-label="Photo viewer">
            <div className="flex items-center justify-between px-3 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] text-white">
                <span className="rounded-full bg-white/10 px-3 py-1 text-[13.5px] font-semibold">{index + 1} / {images.length}</span>
                <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 active:scale-95">
                    <X size={20} />
                </button>
            </div>

            <div ref={ref} onScroll={onScroll} className="no-scrollbar flex flex-1 snap-x snap-mandatory overflow-x-auto">
                {images.map((src, i) => (
                    <div key={i} className="flex h-full w-full shrink-0 snap-center items-center justify-center">
                        <img src={src} alt={`${alt} ${i + 1}`} onError={onImgError} className="max-h-full max-w-full select-none object-contain" draggable={false} />
                    </div>
                ))}
            </div>

            {images.length > 1 && (
                <div className="no-scrollbar flex justify-center gap-2 overflow-x-auto px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
                    {images.map((src, i) => (
                        <button
                            key={i}
                            type="button"
                            onClick={() => onIndexChange(i)}
                            className={`h-14 w-12 shrink-0 overflow-hidden rounded-lg ring-2 transition ${i === index ? 'ring-white' : 'opacity-50 ring-transparent'}`}
                        >
                            <img src={src} alt="" onError={onImgError} className="h-full w-full object-cover" />
                        </button>
                    ))}
                </div>
            )}
        </div>,
        document.body,
    );
};

/**
 * @param images   raw image paths (getImageUrl is applied here)
 * @param overlay  buttons drawn on top of the hero (back / wishlist / share)
 * @param badge    chip drawn bottom-right of the hero (rating)
 */
const ProductGallery = ({ images = [], alt = 'Product', overlay, badge }) => {
    const urls = (images.length ? images : [FALLBACK]).map((src) => getImageUrl(src) || FALLBACK);
    const [index, setIndex] = useState(0);
    const [viewer, setViewer] = useState(false);
    const { ref, onScroll } = useSlider(index, setIndex);

    // New product → back to the first photo.
    const first = urls[0];
    const [shownFor, setShownFor] = useState(first);
    if (shownFor !== first) {
        setShownFor(first);
        setIndex(0);
    }

    return (
        <div>
            <div className="relative w-full overflow-hidden bg-[#F4F1F6]">
                <div ref={ref} onScroll={onScroll} className="no-scrollbar flex h-[min(58vh,460px)] snap-x snap-mandatory overflow-x-auto">
                    {urls.map((src, i) => (
                        <button
                            key={i}
                            type="button"
                            onClick={() => { setIndex(i); setViewer(true); }}
                            className="h-full w-full shrink-0 snap-center"
                            aria-label="View photo full screen"
                        >
                            <img src={src} alt={`${alt} ${i + 1}`} onError={onImgError} loading={i ? 'lazy' : 'eager'} className="h-full w-full object-cover" draggable={false} />
                        </button>
                    ))}
                </div>

                {overlay && <div className="pointer-events-none absolute inset-x-0 top-0 z-20 [&>*]:pointer-events-auto">{overlay}</div>}

                <div className="pointer-events-none absolute inset-x-3.5 bottom-3 z-20 flex items-center justify-between">
                    <span className="pointer-events-auto flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[12.5px] font-semibold text-white">
                        <Expand size={11} /> {urls.length > 1 ? `${index + 1}/${urls.length}` : 'Tap to zoom'}
                    </span>
                    {urls.length > 1 && (
                        <span className="flex gap-1.5">
                            {urls.map((_, i) => (
                                <span key={i} className={`h-1.5 rounded-full transition-all ${i === index ? 'w-5 bg-white' : 'w-1.5 bg-white/60'}`} />
                            ))}
                        </span>
                    )}
                    <span className="pointer-events-auto">{badge}</span>
                </div>
            </div>

            {urls.length > 1 && (
                <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pt-3">
                    {urls.map((src, i) => (
                        <button
                            key={i}
                            type="button"
                            onClick={() => setIndex(i)}
                            className={`h-14 w-12 shrink-0 overflow-hidden rounded-xl border-2 bg-white transition-all ${i === index ? 'border-primary shadow-sm' : 'border-transparent opacity-70'}`}
                        >
                            <img src={src} alt="" onError={onImgError} className="h-full w-full object-cover" />
                        </button>
                    ))}
                </div>
            )}

            {viewer && <Lightbox images={urls} alt={alt} index={index} onIndexChange={setIndex} onClose={() => setViewer(false)} />}
        </div>
    );
};

export default ProductGallery;
