// Building blocks for the pickup → delivery flow screens (mockup: Pickup & Delivery Flow).
import React, { useEffect, useRef, useState } from 'react';
import { Camera, Image as ImageIcon, Loader2, X, Eraser, Check } from 'lucide-react';

/** Shop with parcels — "Verify Pickup" */
export const ShopIllustration = () => (
    <svg viewBox="0 0 160 130" className="mx-auto h-32 w-40" aria-hidden="true">
        <ellipse cx="80" cy="118" rx="62" ry="8" fill="#EDE2F4" />
        <rect x="34" y="52" width="92" height="62" rx="6" fill="#8E44B5" />
        <rect x="44" y="70" width="30" height="44" rx="3" fill="#6A2A8C" />
        <rect x="84" y="70" width="32" height="24" rx="3" fill="#F3E9F9" />
        <path d="M28 52l10-24h84l10 24z" fill="#B57BD3" />
        {[0, 1, 2, 3, 4, 5].map((i) => (
            <path key={i} d={`M${28 + i * 17.3} 52 a8.6 8.6 0 0 0 17.3 0`} fill={i % 2 ? '#fff' : '#E9D7F3'} />
        ))}
        <rect x="96" y="92" width="34" height="26" rx="3" fill="#F2B84B" />
        <rect x="96" y="92" width="34" height="7" fill="#E1A231" />
        <rect x="108" y="78" width="26" height="18" rx="3" fill="#F7CB6E" />
        <path d="M121 78v18" stroke="#E1A231" strokeWidth="3" />
    </svg>
);

/** Phone with a shield tick — OTP / delivery verification */
export const PhoneShieldIllustration = ({ label }) => (
    <svg viewBox="0 0 160 130" className="mx-auto h-32 w-40" aria-hidden="true">
        <circle cx="80" cy="66" r="56" fill="#F1E6F8" />
        <rect x="52" y="14" width="56" height="100" rx="10" fill="#fff" stroke="#6A2A8C" strokeWidth="3.5" transform="rotate(-8 80 64)" />
        <path d="M80 42l18 7v13c0 12-8 20-18 24-10-4-18-12-18-24V49z" fill="#8E44B5" transform="rotate(-8 80 64)" />
        <path d="M72 62l6 6 11-12" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" transform="rotate(-8 80 64)" />
        {label && <text x="80" y="104" textAnchor="middle" fontSize="11" fontWeight="700" fill="#6A2A8C" transform="rotate(-8 80 64)">{label}</text>}
    </svg>
);

/** Green tick with confetti — success screens */
export const SuccessBadge = () => (
    <div className="relative mx-auto h-28 w-40">
        <svg viewBox="0 0 160 112" className="absolute inset-0 h-full w-full" aria-hidden="true">
            {[[24, 26, '#F4B400', 18], [34, 84, '#6A2A8C', -24], [128, 22, '#E5243B', 30], [138, 78, '#22A55A', -12], [52, 10, '#22A55A', 45], [110, 100, '#F4B400', 12]].map(([x, y, c, r], i) => (
                <rect key={i} x={x} y={y} width="9" height="4" rx="2" fill={c} transform={`rotate(${r} ${x} ${y})`} />
            ))}
            {[[30, 50, '#6A2A8C'], [132, 96, '#E5243B'], [118, 10, '#22A55A']].map(([x, y, c], i) => <circle key={i} cx={x} cy={y} r="3" fill={c} />)}
        </svg>
        <span className="absolute left-1/2 top-1/2 flex h-[70px] w-[70px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#22A55A] text-white shadow-[0_10px_24px_-8px_rgba(34,165,90,0.7)] ring-8 ring-[#E3F6EA]">
            <Check size={38} strokeWidth={3.2} />
        </span>
    </div>
);

/** Six separate OTP boxes; value is a string of digits */
export const OtpBoxes = ({ value, onChange, length = 6, autoFocus = true }) => {
    const refs = useRef([]);
    const digits = Array.from({ length }, (_, i) => value[i] || '');

    useEffect(() => { if (autoFocus) refs.current[0]?.focus(); }, [autoFocus]);

    const setAt = (i, raw) => {
        const clean = raw.replace(/\D/g, '');
        if (clean.length > 1) {
            const next = clean.slice(0, length);
            onChange(next);
            refs.current[Math.min(next.length, length) - 1]?.focus();
            return;
        }
        const arr = [...digits];
        arr[i] = clean;
        onChange(arr.join('').slice(0, length));
        if (clean && i < length - 1) refs.current[i + 1]?.focus();
    };

    return (
        <div className="flex justify-center gap-2">
            {digits.map((d, i) => (
                <input
                    key={i}
                    ref={(el) => { refs.current[i] = el; }}
                    value={d}
                    onChange={(e) => setAt(i, e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Backspace' && !digits[i] && i > 0) refs.current[i - 1]?.focus(); }}
                    inputMode="numeric"
                    autoComplete={i === 0 ? 'one-time-code' : 'off'}
                    maxLength={length}
                    aria-label={`OTP digit ${i + 1}`}
                    className="h-12 w-11 rounded-xl border border-[#E0D0EA] bg-white text-center text-[21px] font-bold outline-none transition-all focus:border-[#6A2A8C] focus:ring-2 focus:ring-[#6A2A8C]/20"
                />
            ))}
        </div>
    );
};

/** Photo slot: preview with remove, or Camera / Gallery buttons */
export const PhotoCapture = ({ photo, processing, onCamera, onGallery, onRemove, label = 'Parcel photo' }) => (
    <div className="overflow-hidden rounded-2xl bg-[#F6F2F9]">
        {photo ? (
            <div className="relative aspect-[4/3]">
                <img src={photo} alt={label} className="h-full w-full object-cover" />
                {processing && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40"><Loader2 className="h-8 w-8 animate-spin text-white" /></div>
                )}
                <button type="button" onClick={onRemove} disabled={processing} aria-label="Remove photo" className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white">
                    <X size={16} />
                </button>
            </div>
        ) : processing ? (
            <div className="flex aspect-[4/3] flex-col items-center justify-center gap-2 text-[#6A2A8C]">
                <Loader2 className="h-7 w-7 animate-spin" />
                <span className="text-[13.5px] font-semibold">Processing photo…</span>
            </div>
        ) : (
            <div className="flex aspect-[4/3] flex-col items-center justify-center gap-3 px-4 text-center">
                <p className="text-[14px] text-[#6F6279]">Add a clear photo of the {label.toLowerCase()}</p>
                <div className="flex gap-2">
                    <button type="button" onClick={onCamera} className="flex items-center gap-1.5 rounded-xl bg-[#6A2A8C] px-4 py-2.5 text-[14.5px] font-semibold text-white">
                        <Camera size={16} /> Camera
                    </button>
                    <button type="button" onClick={onGallery} className="flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-[14.5px] font-semibold text-[#6A2A8C] ring-1 ring-[#E6DAEE]">
                        <ImageIcon size={16} /> Gallery
                    </button>
                </div>
            </div>
        )}
    </div>
);

/** Finger / mouse signature pad. onChange(dataUrl | null) */
export const SignaturePad = ({ onChange }) => {
    const canvasRef = useRef(null);
    const drawing = useRef(false);
    const [empty, setEmpty] = useState(true);

    useEffect(() => {
        const canvas = canvasRef.current;
        const ratio = window.devicePixelRatio || 1;
        const { width, height } = canvas.getBoundingClientRect();
        canvas.width = width * ratio;
        canvas.height = height * ratio;
        const ctx = canvas.getContext('2d');
        ctx.scale(ratio, ratio);
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#1E1529';
    }, []);

    const point = (e) => {
        const rect = canvasRef.current.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const start = (e) => {
        e.preventDefault();
        canvasRef.current.setPointerCapture(e.pointerId);
        drawing.current = true;
        const ctx = canvasRef.current.getContext('2d');
        const p = point(e);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
    };
    const move = (e) => {
        if (!drawing.current) return;
        const ctx = canvasRef.current.getContext('2d');
        const p = point(e);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        if (empty) setEmpty(false);
    };
    const end = () => {
        if (!drawing.current) return;
        drawing.current = false;
        if (!empty) onChange(canvasRef.current.toDataURL('image/png'));
    };
    const clear = () => {
        const c = canvasRef.current;
        c.getContext('2d').clearRect(0, 0, c.width, c.height);
        setEmpty(true);
        onChange(null);
    };

    return (
        <div className="relative overflow-hidden rounded-2xl bg-white ring-1 ring-[#E6DAEE]">
            <canvas
                ref={canvasRef}
                onPointerDown={start}
                onPointerMove={move}
                onPointerUp={end}
                onPointerLeave={end}
                className="block aspect-[4/3] w-full touch-none"
            />
            {empty && <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-[14.5px] text-[#A79BB2]">Ask the customer to sign here</p>}
            <div className="pointer-events-none absolute inset-x-6 bottom-10 border-b border-dashed border-[#D9C4E6]" />
            {!empty && (
                <button type="button" onClick={clear} className="absolute right-2 top-2 flex items-center gap-1 rounded-lg bg-[#F5EEF9] px-2.5 py-1.5 text-[13.5px] font-semibold text-[#6A2A8C]">
                    <Eraser size={14} /> Clear
                </button>
            )}
        </div>
    );
};

/** Label / value row used on details & success screens */
export const InfoRow = ({ icon: Icon, label, value, valueClass = '' }) => (
    <div className="flex items-center gap-3 py-2.5">
        {Icon && <Icon size={17} className="shrink-0 text-[#6A2A8C]" />}
        <span className="flex-1 text-[14.5px] text-[#4B3A57]">{label}</span>
        <span className={`text-right text-[15px] font-bold ${valueClass}`}>{value}</span>
    </div>
);
