// Card for alteration / custom-design requests — same look as OrderCard (image, status badge,
// title, id, date, price, "View Details", progress stepper). Extra content (quote + pay) goes in children.
import React from 'react';
import {
    ChevronRight, ArrowRight, Calendar, Store, Send, ReceiptText, Wallet, Scissors, Clock, Check, XCircle,
} from 'lucide-react';
import { getImageUrl } from '../../../../utils/imageUrl';
import OrderStepper from './OrderStepper';

const STEPS = [
    { label: 'Requested', icon: Send },
    { label: 'Quote', icon: ReceiptText },
    { label: 'Payment', icon: Wallet },
    { label: 'Order', icon: Scissors },
];

/**
 * Status of a quote request → badge + stepper position.
 * @param {string} quotationStatus pending | quoted | accepted | rejected
 * @param {boolean} paid           advance / full payment done
 */
export const requestState = (quotationStatus, paid) => {
    const s = String(quotationStatus || 'pending').toLowerCase();
    if (s === 'rejected') return { label: 'Declined by tailor', icon: XCircle, cls: 'bg-red-50 text-red-600', current: 1, declined: true };
    if (paid) return { label: 'Confirmed', icon: Check, cls: 'bg-emerald-50 text-emerald-700', current: 3 };
    if (s === 'accepted') return { label: 'Payment pending', icon: Wallet, cls: 'bg-amber-50 text-amber-700', current: 2 };
    if (s === 'quoted') return { label: 'Quote received', icon: ReceiptText, cls: 'bg-sky-50 text-sky-700', current: 2 };
    return { label: 'Awaiting quote', icon: Clock, cls: 'bg-amber-50 text-amber-700', current: 1 };
};

const PLACEHOLDER = 'https://placehold.co/400x500/f3e9f9/6a2385?text=Design';

const RequestCard = ({ image, title, displayId, createdAt, tailorName, price, state, note, onOpen, children }) => {
    const BadgeIcon = state.icon;
    const date = createdAt
        ? new Date(createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
        : 'Date unknown';

    return (
        <div className="group rounded-[18px] bg-white p-3 shadow-[0_6px_20px_-14px_rgba(42,15,56,0.35)] ring-1 ring-[#EFE8F4] transition-shadow hover:shadow-[0_10px_26px_-14px_rgba(42,15,56,0.45)]">
            <div
                role="button"
                tabIndex={0}
                onClick={onOpen}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
                className="flex cursor-pointer gap-3"
            >
                {/* Image */}
                <div className="relative h-[96px] w-[84px] shrink-0 overflow-hidden rounded-[14px] bg-[#F6EEFA]">
                    <img
                        src={(image && getImageUrl(image)) || PLACEHOLDER}
                        alt={title}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        onError={(e) => { e.target.onerror = null; e.target.src = PLACEHOLDER; }}
                    />
                </div>

                {/* Details */}
                <div className="flex min-w-0 flex-1 flex-col">
                    <span className={`inline-flex w-fit max-w-full items-center gap-1 truncate rounded-md px-2 py-[3px] text-[10.5px] font-semibold ${state.cls}`}>
                        <BadgeIcon size={11} className="shrink-0" /> {state.label}
                    </span>
                    <div className="mt-1.5 flex items-start justify-between gap-2">
                        <h3 className="line-clamp-2 text-[15px] font-bold leading-tight text-[#1A1523]">{title}</h3>
                        {price ? (
                            <span className="shrink-0 text-[16px] font-bold text-[#1A1523]">₹{Number(price).toLocaleString('en-IN')}</span>
                        ) : (
                            <ChevronRight size={17} className="shrink-0 text-gray-300 transition-colors group-hover:text-[#6A2385]" />
                        )}
                    </div>
                    <p className="mt-0.5 truncate text-[11.5px] text-gray-400">#{displayId}</p>
                    <p className="mt-1 flex items-center gap-1 text-[11.5px] text-[#4B4453]"><Calendar size={12} className="shrink-0 text-[#6A2385]" />{date}</p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1 text-[11.5px] text-[#4B4453]">
                            <Store size={12} className="shrink-0 text-[#6A2385]" /><span className="truncate">{tailorName || 'Tailor'}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-[#7B2D93] to-[#5A1A78] py-1.5 pl-3 pr-2.5 text-[11.5px] font-semibold text-white shadow-[0_6px_14px_-8px_rgba(90,26,120,0.8)]">
                            View Details <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
                        </span>
                    </div>
                </div>
            </div>

            {/* Note + progress */}
            <div className="mt-3 flex items-center gap-2">
                <span className="line-clamp-2 w-[84px] shrink-0 text-[11px] leading-snug text-[#2A1F33]" title={note}>{note || '—'}</span>
                {state.declined ? (
                    <span className="flex flex-1 items-center gap-1.5 rounded-lg bg-red-50 px-3 py-1.5 text-[11.5px] font-medium text-red-600">
                        <XCircle size={13} /> The tailor declined this request
                    </span>
                ) : (
                    <OrderStepper steps={STEPS} current={state.current} />
                )}
            </div>

            {children}
        </div>
    );
};

export default RequestCard;
