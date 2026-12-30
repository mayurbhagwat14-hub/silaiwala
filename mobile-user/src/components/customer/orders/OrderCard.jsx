// Port of modules/customer/components/orders/OrderCard.jsx (converted with scripts/web2rn.js, then reviewed)
import { useNavigate } from '../../../lib/nav';
import React, { useState } from "react";
import { ChevronRight, ArrowRight, Calendar, Layers, Gem, Zap, Sparkles, Check, Clock, Truck, Scissors, ShieldCheck, PackageCheck, XCircle, Ruler, ShoppingBag, Loader, Package } from "lucide-react-native";
import SafeImg from "../../common/SafeImg";
import ReviewModal from "./ReviewModal";
import OrderStepper from "./OrderStepper";
import { formatOrderItemsTitle, getItemImage, getItemLabel, getOrderItemCount } from "../../../utils/orderItems";
import { Box, Btn, Txt, I, Scroll } from '../../ui/primitives';
const DONE = ['delivered', 'product-delivered', 'order-completed'];

/** Badge (label, icon, colours) for an order status. */
const statusBadge = raw => {
  const s = String(raw || 'pending').toLowerCase();
  const pretty = s.replace(/-/g, ' ').replace(/^\w/, c => c.toUpperCase());
  if (DONE.includes(s)) return {
    label: 'Delivered',
    icon: PackageCheck,
    cls: 'bg-emerald-50 text-emerald-700'
  };
  if (s === 'cancelled' || s === 'failed-delivery') return {
    label: pretty,
    icon: XCircle,
    cls: 'bg-red-50 text-red-600'
  };
  if (s === 'out-for-delivery') return {
    label: 'Out for Delivery',
    icon: Truck,
    cls: 'bg-sky-50 text-sky-700'
  };
  if (['completed', 'ready', 'ready-for-pickup', 'ready-for-delivery'].includes(s)) return {
    label: pretty,
    icon: PackageCheck,
    cls: 'bg-emerald-50 text-emerald-700'
  };
  if (s === 'quality-check') return {
    label: 'Quality Check',
    icon: ShieldCheck,
    cls: 'bg-[#F3E9F8] text-[#6A2385]'
  };
  if (['stitching', 'cutting', 'finishing', 'pattern-making'].includes(s)) return {
    label: pretty,
    icon: Scissors,
    cls: 'bg-[#F3E9F8] text-[#6A2385]'
  };
  if (s === 'fabric-picked-up') return {
    label: 'Fabric Picked Up',
    icon: Truck,
    cls: 'bg-[#F3E9F8] text-[#6A2385]'
  };
  if (s.startsWith('fabric-')) return {
    label: pretty,
    icon: Truck,
    cls: 'bg-[#F3E9F8] text-[#6A2385]'
  };
  if (s.startsWith('measurement')) return {
    label: pretty,
    icon: Ruler,
    cls: 'bg-[#F3E9F8] text-[#6A2385]'
  };
  if (s === 'in-progress') return {
    label: 'In Progress',
    icon: Loader,
    cls: 'bg-amber-50 text-amber-700'
  };
  if (s === 'accepted') return {
    label: 'Accepted',
    icon: Check,
    cls: 'bg-emerald-50 text-emerald-700'
  };
  return {
    label: pretty,
    icon: Clock,
    cls: 'bg-amber-50 text-amber-700'
  };
};
const DELIVERY = {
  standard: {
    label: 'Standard',
    icon: Layers
  },
  express: {
    label: 'Express',
    icon: Zap
  },
  premium: {
    label: 'Premium',
    icon: Gem
  }
};

// Stitching orders: Placed -> Fabric -> Stitching -> Delivery. Fabric-store orders: Placed -> Confirmed -> Shipped -> Delivered.
const STITCH_STEPS = [{
  label: 'Order Placed',
  icon: ShoppingBag
}, {
  label: 'Fabric',
  icon: Package
}, {
  label: 'Stitching',
  icon: Scissors
}, {
  label: 'Delivery',
  icon: Truck
}];
const PRODUCT_STEPS = [{
  label: 'Order Placed',
  icon: ShoppingBag
}, {
  label: 'Confirmed',
  icon: Check
}, {
  label: 'Shipped',
  icon: Truck
}, {
  label: 'Delivered',
  icon: PackageCheck
}];

/** Which step the order is on; `done` = every step finished. */
const stepOf = (raw, productOnly) => {
  const s = String(raw || 'pending').toLowerCase();
  if (DONE.includes(s)) return {
    current: 4
  };
  if (productOnly) {
    if (s === 'out-for-delivery') return {
      current: 2
    };
    if (s === 'pending') return {
      current: 0
    };
    return {
      current: 1
    };
  }
  if (s === 'out-for-delivery') return {
    current: 3
  };
  if (['pattern-making', 'in-progress', 'cutting', 'stitching', 'finishing', 'quality-check', 'completed', 'ready', 'ready-for-pickup', 'ready-for-delivery', 'measurement-verification'].includes(s)) return {
    current: 2
  };
  if (['fabric-picked-up', 'fabric-delivered', 'fabric-received'].includes(s)) return {
    current: 1
  };
  return {
    current: 0
  };
};
const Stepper = OrderStepper;
const OrderCard = ({
  order
}) => {
  const navigate = useNavigate();
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);
  const items = order.items || [];
  const serviceTitle = formatOrderItemsTitle(items, {
    fallback: 'Custom Stitching Order'
  });
  const displayId = order.orderId || 'ORD-0000';
  const itemCount = getOrderItemCount(items);
  const statusKey = String(order.status || 'pending').toLowerCase();
  const productOnlyItems = items.length > 0 && items.every(i => i.product && !i.service);
  // Store orders stay "pending" until paid; tell the customer payment is what's missing
  const awaitingPayment = productOnlyItems && statusKey === 'pending' && order.paymentStatus !== 'paid' && !order.createdByAdmin;
  const badge = awaitingPayment ? {
    label: 'Payment pending',
    icon: Clock,
    cls: 'bg-rose-50 text-rose-600'
  } : statusBadge(statusKey);
  const BadgeIcon = badge.icon;
  const delivery = DELIVERY[String(items[0]?.deliveryType || 'standard').toLowerCase()] || DELIVERY.standard;
  const DeliveryIcon = delivery.icon;
  const productOnly = productOnlyItems;
  const cancelled = statusKey === 'cancelled' || statusKey === 'failed-delivery';
  const {
    current
  } = stepOf(statusKey, productOnly);
  const trackUrl = `/user/orders/${order._id || order.orderId}/track`;
  const formattedDate = order.createdAt ? new Date(order.createdAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }) : 'Date Unknown';
  const mainImage = getItemImage(items[0]);
  return <Box className="group rounded-[18px] bg-white p-3 shadow-[0_6px_20px_-14px_rgba(42,15,56,0.35)] ring-1 ring-[#EFE8F4] transition-shadow hover:shadow-[0_10px_26px_-14px_rgba(42,15,56,0.45)]">
            <Btn onPress={() => navigate(trackUrl)} className="flex gap-3 text-left">
                {/* Image */}
                <Box className="relative h-[96px] w-[84px] shrink-0 overflow-hidden rounded-[14px] bg-[#F6EEFA]">
                    <SafeImg src={mainImage} fallbackText={serviceTitle} alt={serviceTitle} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                    {items.length > 1 && <Txt className="absolute bottom-1 right-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[10.5px] font-semibold text-white">
                            {items.length} items
                        </Txt>}
                </Box>

                {/* Details */}
                <Box className="flex min-w-0 flex-1 flex-col">
                    <Box className={`flex self-start max-w-full items-center gap-1 rounded-md px-1.5 py-[3px] text-[11px] font-semibold ${badge.cls}`}>
                        <I icon={BadgeIcon} size={11} className="shrink-0" /><Txt className="shrink" numberOfLines={1}>{badge.label}</Txt>
                    </Box>
                    <Txt className="mt-1.5 line-clamp-1 text-[16.5px] font-bold capitalize leading-tight text-[#1A1523]">
                        {serviceTitle.toLowerCase()}
                    </Txt>
                    <Box className="mt-0.5 flex items-center text-[13px] text-gray-400">
                        <Txt className="shrink" numberOfLines={1}>#{displayId}</Txt>
                        {order.createdByAdmin && <Box className="ml-1.5 inline-flex items-center gap-0.5 text-amber-600"><I icon={Sparkles} size={10} /> Admin assisted</Box>}
                    </Box>
                    <Box className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-1.5 text-[13px] text-[#4B4453]">
                        <Box className="flex shrink-0 items-center gap-1"><I icon={Calendar} size={12} className="text-[#6A2385]" />{formattedDate}</Box>
                        <Box className="flex min-w-0 items-center gap-1"><I icon={DeliveryIcon} size={12} className="shrink-0 text-[#6A2385]" /><Txt className="truncate">{delivery.label}</Txt></Box>
                    </Box>
                </Box>

                {/* Price + action */}
                <Box className="flex shrink-0 flex-col items-end">
                    <Txt className="text-[17.5px] font-bold text-[#1A1523]">₹{Number(order.totalAmount || 0).toLocaleString('en-IN')}</Txt>
                    <I icon={ChevronRight} size={17} className="mt-1 text-gray-300 transition-colors group-hover:text-[#6A2385]" />
                    <Box className="mt-auto flex items-center gap-1 rounded-full bg-gradient-to-r from-[#7B2D93] to-[#5A1A78] py-1.5 pl-2.5 pr-2 text-[12px] font-semibold text-white shadow-[0_6px_14px_-8px_rgba(90,26,120,0.8)]">
                        {awaitingPayment ? 'Pay Now' : 'View Details'} <I icon={ArrowRight} size={13} className="transition-transform group-hover:translate-x-0.5" />
                    </Box>
                </Box>
            </Btn>

            {/* Items + progress */}
            <Box className="mt-3 flex items-center gap-2">
                <Txt className="w-[84px] shrink-0 truncate text-[13px] text-[#2A1F33]">
                    {items.length > 1 ? `${items.length} items · ${itemCount} pcs` : `${getItemLabel(items[0])} × ${items[0]?.quantity || 1}`}
                </Txt>
                {cancelled ? <Box className="flex flex-1 items-center gap-1.5 rounded-lg bg-red-50 px-3 py-1.5 text-[13px] font-medium text-red-600">
                        <I icon={XCircle} size={13} className="shrink-0" /><Txt className="flex-1">{statusKey !== 'cancelled' ? 'Delivery attempt failed' : order.refund?.status === 'done' && order.refund.amount > 0 ? `Cancelled · ₹${order.refund.amount} refunded to wallet` : order.refund?.status === 'awaiting_admin' ? 'Cancelled · refund under review' : 'This order was cancelled'}</Txt>
                    </Box> : <Stepper steps={productOnly ? PRODUCT_STEPS : STITCH_STEPS} current={current} />}
            </Box>

            {/* Leave review (only when delivered) */}
            {DONE.includes(statusKey) && !order.isReviewed && <Btn onPress={e => {
      setIsReviewModalOpen(true);
    }} className="mt-3 w-full rounded-xl bg-amber-50 py-2 text-[13.5px] font-semibold text-amber-700 ring-1 ring-amber-200 transition-colors hover:bg-amber-100">
                    Rate Order &amp; Tailor
                </Btn>}

            <ReviewModal isOpen={isReviewModalOpen} onClose={() => setIsReviewModalOpen(false)} orderId={order._id || order.orderId} tailorId={order.tailor?._id || order.tailor} deliveryPartnerId={order.deliveryPartner?._id || order.deliveryPartner} onSuccess={() => setIsReviewModalOpen(false)} />
        </Box>;
};
export default OrderCard;