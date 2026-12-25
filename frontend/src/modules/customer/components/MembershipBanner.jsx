import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Crown } from 'lucide-react';

/** VIP club card (Home and Profile). Active members see their plan and days left, others an invite to join. */
const MembershipBanner = ({ membership, className = '' }) => {
    const plan = membership?.isActive ? membership.plan : null;
    const days = membership?.daysRemaining ?? 0;

    return (
        <Link
            to="/user/membership"
            className={`relative block overflow-hidden rounded-[18px] bg-gradient-to-r from-[#200c3b] via-[#3d115e] to-[#7B1FA2] p-4 text-white shadow-[0_14px_28px_-18px_rgba(74,21,96,0.9)] ${className}`}
        >
            <span className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-purple-400/25 blur-[40px]" />
            <span className="relative flex items-center gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-[#FFB800]">
                    <Crown size={26} strokeWidth={1.7} />
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-[17px] font-bold leading-tight">{plan ? plan.name : 'Sewzella Club'}</span>
                    <span className="mt-1 block text-[13px] leading-snug text-white/80">
                        {plan ? 'Free delivery, special discounts & priority support' : 'Get free pickup, stitching discounts & VIP priority'}
                    </span>
                </span>
            </span>
            <span className="relative mt-3 flex items-center justify-between gap-3 border-t border-white/15 pt-3">
                <span className={`min-w-0 truncate text-[13px] font-semibold ${plan ? 'text-emerald-300' : 'text-amber-300'}`}>
                    {plan ? `Active · ${days} ${days === 1 ? 'day' : 'days'} left` : 'VIP membership'}
                </span>
                <span className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-white px-3.5 py-1.5 text-[13px] font-semibold text-[#3d115e]">
                    {plan ? 'Manage VIP' : 'Explore Club'} <ChevronRight size={14} />
                </span>
            </span>
        </Link>
    );
};

export default MembershipBanner;
