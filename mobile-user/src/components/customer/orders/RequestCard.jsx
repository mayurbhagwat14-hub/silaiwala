// Port of modules\customer\components\orders\RequestCard.jsx (converted with scripts/web2rn.js, then reviewed)
// Card for alteration / custom-design requests — same look as OrderCard (image, status badge,
// title, id, date, price, "View Details", progress stepper). Extra content (quote + pay) goes in children.
import React from "react";
import { ChevronRight, ArrowRight, Calendar, Store, Send, ReceiptText, Wallet, Scissors, Clock, Check, XCircle } from "lucide-react-native";
import SafeImg from "../../common/SafeImg";
import OrderStepper from "./OrderStepper";
import { Box, Btn, Txt, I, Scroll } from '../../ui/primitives';
const STEPS = [{
  label: 'Requested',
  icon: Send
}, {
  label: 'Quote',
  icon: ReceiptText
}, {
  label: 'Payment',
  icon: Wallet
}, {
  label: 'Order',
  icon: Scissors
}];

/**
 * Status of a quote request → badge + stepper position.
 * @param {string} quotationStatus pending | quoted | accepted | rejected
 * @param {boolean} paid           advance / full payment done
 */
export const requestState = (quotationStatus, paid) => {
  const s = String(quotationStatus || 'pending').toLowerCase();
  if (s === 'rejected') return {
    label: 'Declined by tailor',
    icon: XCircle,
    cls: 'bg-red-50 text-red-600',
    current: 1,
    declined: true
  };
  if (paid) return {
    label: 'Confirmed',
    icon: Check,
    cls: 'bg-emerald-50 text-emerald-700',
    current: 3
  };
  if (s === 'accepted') return {
    label: 'Payment pending',
    icon: Wallet,
    cls: 'bg-amber-50 text-amber-700',
    current: 2
  };
  if (s === 'quoted') return {
    label: 'Quote received',
    icon: ReceiptText,
    cls: 'bg-sky-50 text-sky-700',
    current: 2
  };
  return {
    label: 'Awaiting quote',
    icon: Clock,
    cls: 'bg-amber-50 text-amber-700',
    current: 1
  };
};
const RequestCard = ({
  image,
  title,
  displayId,
  createdAt,
  tailorName,
  price,
  state,
  note,
  onOpen,
  children
}) => {
  const BadgeIcon = state.icon;
  const date = createdAt ? new Date(createdAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }) : 'Date unknown';
  return <Box className="group rounded-[18px] bg-white p-3 shadow-[0_6px_20px_-14px_rgba(42,15,56,0.35)] ring-1 ring-[#EFE8F4] transition-shadow hover:shadow-[0_10px_26px_-14px_rgba(42,15,56,0.45)]">
            <Btn onPress={onOpen} className="flex gap-3 text-left">
                {/* Image */}
                <Box className="relative h-[96px] w-[84px] shrink-0 overflow-hidden rounded-[14px] bg-[#F6EEFA]">
                    <SafeImg src={image} fallbackText={title} alt={title} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                </Box>

                {/* Details */}
                <Box className="flex min-w-0 flex-1 flex-col">
                    <Box className={`flex self-start max-w-full items-center gap-1 rounded-md px-1.5 py-[3px] text-[11px] font-semibold ${state.cls}`}>
                        <I icon={BadgeIcon} size={11} className="shrink-0" /><Txt className="shrink" numberOfLines={1}>{state.label}</Txt>
                    </Box>
                    <Box className="mt-1.5 flex items-start justify-between gap-2">
                        <Txt className="line-clamp-2 text-[16.5px] font-bold leading-tight text-[#1A1523]">{title}</Txt>
                        {price ? <Txt className="shrink-0 text-[17.5px] font-bold text-[#1A1523]">₹{Number(price).toLocaleString('en-IN')}</Txt> : <I icon={ChevronRight} size={17} className="shrink-0 text-gray-300 transition-colors group-hover:text-[#6A2385]" />}
                    </Box>
                    <Txt className="mt-0.5 truncate text-[13px] text-gray-400">#{displayId}</Txt>
                    <Box className="mt-1 flex items-center gap-1 text-[13px] text-[#4B4453]"><I icon={Calendar} size={12} className="shrink-0 text-[#6A2385]" />{date}</Box>
                    <Box className="mt-1 flex items-center justify-between gap-2">
                        <Box className="flex min-w-0 items-center gap-1 text-[13px] text-[#4B4453]">
                            <I icon={Store} size={12} className="shrink-0 text-[#6A2385]" /><Txt className="truncate">{tailorName || 'Tailor'}</Txt>
                        </Box>
                        <Box className="flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-[#7B2D93] to-[#5A1A78] py-1.5 pl-3 pr-2.5 text-[13px] font-semibold text-white shadow-[0_6px_14px_-8px_rgba(90,26,120,0.8)]">
                            View Details <I icon={ArrowRight} size={13} className="transition-transform group-hover:translate-x-0.5" />
                        </Box>
                    </Box>
                </Box>
            </Btn>

            {/* Note + progress */}
            <Box className="mt-3 flex items-center gap-2">
                <Txt className="line-clamp-2 w-[84px] shrink-0 text-[12.5px] leading-snug text-[#2A1F33]">{note || '—'}</Txt>
                {state.declined ? <Box className="flex flex-1 items-center gap-1.5 rounded-lg bg-red-50 px-3 py-1.5 text-[13px] font-medium text-red-600">
                        <I icon={XCircle} size={13} /> The tailor declined this request
                    </Box> : <OrderStepper steps={STEPS} current={state.current} />}
            </Box>

            {children}
        </Box>;
};
export default RequestCard;