/**
 * Measurement Executive UI kit — matches the "Measurement Executive App – Complete UI Flow" mockup.
 * Purple primary, lavender surfaces, rounded white cards.
 */
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation } from 'react-router-dom';
// eslint-disable-next-line no-unused-vars
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { ArrowLeft, User, Loader2, X } from 'lucide-react';
import { safeBack } from '../../utils/navigation';

// eslint-disable-next-line react-refresh/only-export-components
export const ME_COLORS = {
    primary: '#6A2A8C',
    primaryDark: '#55206F',
    lavender: '#F5EEF9',
    chip: '#EEE2F6',
    ink: '#1E1529',
};

/** Top bar: back arrow + title (+ optional right slot) */
export const PageHeader = ({ title, onBack, right = null, backTo }) => {
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const isDelivery = pathname.startsWith('/delivery');
    const handleBack = onBack || (() => (backTo ? navigate(backTo) : safeBack(navigate)));
    return (
        <header className={`sticky top-0 z-30 mb-3 flex items-center gap-3 bg-white/95 px-4 ${isDelivery ? 'py-3.5' : 'pt-app-navbar pb-4'} backdrop-blur md:static md:mb-4 md:bg-transparent md:px-0`}>
            <button
                type="button"
                onClick={handleBack}
                aria-label="Go back"
                className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-full text-[#1E1529] transition-colors hover:bg-[#F5EEF9]"
            >
                <ArrowLeft size={21} strokeWidth={2.2} />
            </button>
            <h1 className="min-w-0 flex-1 truncate text-[18.5px] font-bold tracking-tight text-[#1E1529]">{title}</h1>
            {right}
        </header>
    );
};

/** Phone-width page column with the lavender wash used in the mockup */
export const Screen = ({ children, className = '' }) => (
    <div className={`mx-auto min-h-full w-full max-w-md bg-white pb-28 md:max-w-2xl md:pb-10 ${className}`}>
        {children}
    </div>
);

// eslint-disable-next-line no-unused-vars
export const Card = ({ children, className = '', onClick, as: Tag = 'div' }) => (
    <Tag
        onClick={onClick}
        className={`rounded-2xl bg-white shadow-[0_6px_24px_-14px_rgba(74,26,99,0.35)] ring-1 ring-[#F0E6F6] ${onClick ? 'cursor-pointer transition-transform active:scale-[0.99]' : ''} ${className}`}
    >
        {children}
    </Tag>
);

/** Lavender circle with a person silhouette (or photo / initial) */
export const Avatar = ({ src, name, size = 40, className = '' }) => {
    const style = { width: size, height: size };
    if (src && src !== 'default_profile.png') {
        return <img src={src} alt={name || ''} style={style} className={`shrink-0 rounded-full object-cover ${className}`} />;
    }
    return (
        <span style={style} className={`flex shrink-0 items-center justify-center rounded-full bg-[#EEE2F6] text-[#6A2A8C] ${className}`}>
            <User size={Math.round(size * 0.5)} strokeWidth={2} fill="currentColor" fillOpacity={0.25} />
        </span>
    );
};

export const Pill = ({ children, tone = 'purple', className = '' }) => {
    const tones = {
        purple: 'bg-[#EEE2F6] text-[#6A2A8C]',
        green: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100',
        amber: 'bg-amber-50 text-amber-700 ring-1 ring-amber-100',
        red: 'bg-rose-50 text-rose-600 ring-1 ring-rose-100',
        gray: 'bg-gray-100 text-gray-600',
    };
    return (
        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12.5px] font-semibold ${tones[tone] || tones.purple} ${className}`}>
            {children}
        </span>
    );
};

export const PrimaryButton = ({ children, loading = false, className = '', icon: Icon, ...props }) => (
    <button
        type="button"
        {...props}
        disabled={props.disabled || loading}
        className={`flex w-full items-center justify-center gap-2 rounded-xl bg-[#6A2A8C] px-5 py-3.5 text-[15.5px] font-semibold text-white shadow-[0_10px_20px_-10px_rgba(106,42,140,0.7)] transition-all hover:bg-[#55206F] active:scale-[0.99] disabled:opacity-50 disabled:shadow-none ${className}`}
    >
        {loading ? <Loader2 size={17} className="animate-spin" /> : Icon ? <Icon size={17} strokeWidth={2.2} /> : null}
        {children}
    </button>
);

export const OutlineButton = ({ children, loading = false, className = '', icon: Icon, ...props }) => (
    <button
        type="button"
        {...props}
        disabled={props.disabled || loading}
        className={`flex w-full items-center justify-center gap-2 rounded-xl border border-[#D9C4E6] bg-white px-5 py-3 text-[15.5px] font-semibold text-[#6A2A8C] transition-all hover:bg-[#F5EEF9] active:scale-[0.99] disabled:opacity-50 ${className}`}
    >
        {loading ? <Loader2 size={17} className="animate-spin" /> : Icon ? <Icon size={17} strokeWidth={2.2} /> : null}
        {children}
    </button>
);

/** Segmented tabs (Standard / Custom / Notes, Today / Upcoming / Completed) */
export const SegmentTabs = ({ tabs, value, onChange, className = '' }) => (
    <div className={`flex gap-1.5 rounded-xl bg-[#F5EEF9] p-1 ${className}`}>
        {tabs.map((t) => {
            const active = t.id === value;
            return (
                <button
                    key={t.id}
                    type="button"
                    onClick={() => onChange(t.id)}
                    className={`flex-1 whitespace-nowrap rounded-lg px-2 py-2 text-[14px] font-semibold transition-all ${active ? 'bg-[#6A2A8C] text-white shadow-sm' : 'text-[#4B3A57] hover:bg-white/70'}`}
                >
                    {t.label}
                </button>
            );
        })}
    </div>
);

export const Loading = ({ label = 'Loading…' }) => (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-gray-500">
        <Loader2 className="h-8 w-8 animate-spin text-[#6A2A8C]" />
        <p className="text-sm font-medium">{label}</p>
    </div>
);

export const EmptyState = ({ icon: Icon, title, subtitle }) => (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-[#E3D3EE] bg-white px-6 py-12 text-center">
        {Icon && (
            <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#F5EEF9] text-[#6A2A8C]">
                <Icon size={22} />
            </span>
        )}
        <p className="text-sm font-semibold text-[#1E1529]">{title}</p>
        {subtitle && <p className="mt-1 text-xs text-gray-500">{subtitle}</p>}
    </div>
);

/**
 * App-style bottom sheet (centered dialog on tablets/desktop):
 * slides up, drag handle, swipe down / backdrop / Esc to close, locks page scroll,
 * sticky footer above the home indicator.
 *
 * @param {string}    title
 * @param {string}    [subtitle]  one line under the title
 * @param {Component} [icon]      lucide icon shown in a tinted circle next to the title
 * @param {ReactNode} [footer]    sticky action area (primary button)
 */
/**
 * Bottom sheet. With `fullScreen` it opens as a full page instead (slides in from the
 * right with a back-arrow header) — use that for forms like profile or bank details.
 */
export const Sheet = ({ open, onClose, title, subtitle, icon: Icon, children, footer, fullScreen = false }) => {
    const dragControls = useDragControls();

    useEffect(() => {
        if (!open) return undefined;
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
        window.addEventListener('keydown', onKey);
        return () => {
            document.body.style.overflow = prev;
            window.removeEventListener('keydown', onKey);
        };
    }, [open, onClose]);

    if (fullScreen) {
        return createPortal(
            <AnimatePresence>
                {open && (
                    <motion.div
                        role="dialog"
                        aria-modal="true"
                        aria-label={title}
                        initial={{ x: '100%' }}
                        animate={{ x: 0 }}
                        exit={{ x: '100%' }}
                        transition={{ type: 'tween', ease: 'easeOut', duration: 0.25 }}
                        className="fixed inset-0 z-[300] flex flex-col bg-white"
                    >
                        <header className="flex shrink-0 items-center gap-3 border-b border-[#F3ECF7] bg-white px-4 pb-3.5 pt-[max(env(safe-area-inset-top),14px)]">
                            <button
                                type="button"
                                onClick={onClose}
                                aria-label="Go back"
                                className="-ml-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#1E1529] transition-colors hover:bg-[#F5EEF9]"
                            >
                                <ArrowLeft size={21} strokeWidth={2.2} />
                            </button>
                            <div className="min-w-0 flex-1">
                                <h1 className="truncate text-[18.5px] font-bold leading-tight tracking-tight text-[#1E1529]">{title}</h1>
                                {subtitle && <p className="mt-0.5 truncate text-[13.5px] text-gray-500">{subtitle}</p>}
                            </div>
                        </header>

                        <div className="flex-1 overflow-y-auto overscroll-contain">
                            <div className="mx-auto w-full max-w-md px-5 pb-6 pt-5 md:max-w-2xl">{children}</div>
                        </div>

                        {footer && (
                            <div className="shrink-0 border-t border-[#F3ECF7] bg-white pt-3 pb-[max(env(safe-area-inset-bottom),16px)]">
                                <div className="mx-auto w-full max-w-md px-5 md:max-w-2xl">{footer}</div>
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>,
            document.body
        );
    }

    return createPortal(
        <AnimatePresence>
            {open && (
                <div className="fixed inset-0 z-[300] flex items-end justify-center sm:items-center sm:p-6">
                    <motion.div
                        className="absolute inset-0 bg-[#1E1529]/55 backdrop-blur-[3px]"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        onClick={onClose}
                    />
                    <motion.div
                        role="dialog"
                        aria-modal="true"
                        aria-label={title}
                        initial={{ y: '100%' }}
                        animate={{ y: 0 }}
                        exit={{ y: '100%' }}
                        transition={{ type: 'spring', damping: 32, stiffness: 340 }}
                        drag="y"
                        dragControls={dragControls}
                        dragListener={false}
                        dragConstraints={{ top: 0, bottom: 0 }}
                        dragElastic={{ top: 0, bottom: 0.6 }}
                        onDragEnd={(_, info) => {
                            if (info.offset.y > 110 || info.velocity.y > 600) onClose?.();
                        }}
                        className="relative flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] bg-white shadow-[0_-12px_40px_-12px_rgba(30,21,41,0.35)] sm:rounded-[28px]"
                    >
                        {/* Drag handle + header (drag area) */}
                        <div
                            onPointerDown={(e) => dragControls.start(e)}
                            className="shrink-0 cursor-grab touch-none select-none px-5 pb-3 pt-2.5 active:cursor-grabbing"
                        >
                            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#E3D6EC] sm:hidden" />
                            <div className="flex items-center gap-3">
                                {Icon && (
                                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#F3E9F9] text-[#6A2A8C]">
                                        <Icon size={20} strokeWidth={2} />
                                    </span>
                                )}
                                <div className="min-w-0 flex-1">
                                    <h3 className="truncate text-[18.5px] font-bold leading-tight text-[#1E1529]">{title}</h3>
                                    {subtitle && <p className="mt-0.5 text-[14px] leading-snug text-gray-500">{subtitle}</p>}
                                </div>
                                <button
                                    type="button"
                                    onClick={onClose}
                                    onPointerDown={(e) => e.stopPropagation()}
                                    aria-label="Close"
                                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F5F1F8] text-[#4B3A57] transition-colors hover:bg-[#EEE2F6]"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-5 pt-1">{children}</div>

                        {footer && (
                            <div className="shrink-0 border-t border-[#F3ECF7] bg-white px-5 pt-3 pb-[max(env(safe-area-inset-bottom),16px)]">
                                {footer}
                            </div>
                        )}
                    </motion.div>
                </div>
            )}
        </AnimatePresence>,
        document.body
    );
};

/** Form row: label, control, then hint or error underneath */
export const Field = ({ label, error, hint, optional = false, children }) => (
    <label className="block">
        <span className="mb-1.5 flex items-baseline gap-1.5 text-[14.5px] font-semibold text-[#2E2238]">
            {label}
            {optional && <span className="text-[13px] font-normal text-gray-400">Optional</span>}
        </span>
        {children}
        {error ? (
            <span className="mt-1.5 block text-[13px] font-medium text-rose-500">{error}</span>
        ) : hint ? (
            <span className="mt-1.5 block text-[13px] text-gray-400">{hint}</span>
        ) : null}
    </label>
);

/** Filled, app-style text field */
export const inputClass =
    'h-[50px] w-full rounded-2xl border border-transparent bg-[#F6F2F9] px-4 text-[16.5px] font-medium text-[#1E1529] placeholder:font-normal placeholder:text-[#A79BB2] outline-none transition-all focus:border-[#6A2A8C] focus:bg-white focus:ring-4 focus:ring-[#6A2A8C]/10';

/** Same look as inputClass for multi-line fields */
export const textareaClass =
    'w-full resize-none rounded-2xl border border-transparent bg-[#F6F2F9] px-4 py-3 text-[16.5px] font-medium text-[#1E1529] placeholder:font-normal placeholder:text-[#A79BB2] outline-none transition-all focus:border-[#6A2A8C] focus:bg-white focus:ring-4 focus:ring-[#6A2A8C]/10';

/** iOS-style on/off switch */
export const Toggle = ({ checked, onChange, disabled = false, label }) => (
    <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${checked ? 'bg-[#22A55A]' : 'bg-gray-300'}`}
    >
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-6' : 'left-1'}`} />
    </button>
);

/** Settings-style row: icon, title + subtitle, optional right content, chevron */
export const MenuRow = ({ icon: Icon, title, subtitle, right, onClick, danger = false, chevron = true }) => (
    <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#FBF7FD]"
    >
        {Icon && (
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center ${danger ? 'text-rose-500' : 'text-[#6A2A8C]'}`}>
                <Icon size={21} strokeWidth={1.8} />
            </span>
        )}
        <span className="min-w-0 flex-1">
            <span className={`block text-[15.5px] font-semibold ${danger ? 'text-rose-600' : 'text-[#1E1529]'}`}>{title}</span>
            {subtitle && <span className="block truncate text-[13.5px] text-gray-500">{subtitle}</span>}
        </span>
        {right}
        {chevron && (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-gray-400" aria-hidden="true">
                <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
        )}
    </button>
);
