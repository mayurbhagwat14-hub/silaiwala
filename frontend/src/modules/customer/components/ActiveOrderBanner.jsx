// Floating "order in progress" card on the home screen (Zomato style): sits just above the bottom
// tab bar, shows the latest running order and opens its live tracking page.
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronRight, Package, X } from 'lucide-react';
import useOrderStore from '../../../store/orderStore';
import useAuthStore from '../../../store/authStore';
import { formatOrderItemsTitle, getItemImage } from '../../../utils/orderItems';
import { getImageUrl } from '../../../utils/imageUrl';

const FINISHED = ['delivered', 'product-delivered', 'order-completed', 'cancelled', 'failed-delivery', 'returned'];
const DISMISS_KEY = 'home-active-order-dismissed';
const REFRESH_MS = 60000;

/** Short, friendly line for the order's current stage. */
const stageText = (raw) => {
    const s = String(raw || 'pending').toLowerCase();
    if (s === 'pending') return 'Waiting for tailor to accept';
    if (s === 'accepted') return 'Tailor accepted your order';
    if (s.startsWith('measurement')) return 'Measurement in progress';
    if (s === 'fabric-picked-up') return 'Fabric picked up';
    if (s.startsWith('fabric')) return 'Fabric on the way to tailor';
    if (['pattern-making', 'cutting', 'in-progress'].includes(s)) return 'Cutting & pattern making';
    if (['stitching', 'finishing'].includes(s)) return 'Your outfit is being stitched';
    if (s === 'quality-check') return 'Quality check in progress';
    if (['completed', 'ready', 'ready-for-pickup', 'ready-for-delivery'].includes(s)) return 'Ready — delivery partner coming soon';
    if (s === 'out-for-delivery') return 'Out for delivery';
    return s.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
};

const ActiveOrderBanner = () => {
    const navigate = useNavigate();
    const user = useAuthStore((s) => s.user);
    const orders = useOrderStore((s) => s.orders);
    const fetchOrders = useOrderStore((s) => s.fetchOrders);
    const [dismissed, setDismissed] = useState(() => sessionStorage.getItem(DISMISS_KEY) || '');

    // Load on open, when the tab comes back into view, and once a minute.
    useEffect(() => {
        if (!user) return undefined;
        fetchOrders();
        const onVisible = () => { if (document.visibilityState === 'visible') fetchOrders(); };
        document.addEventListener('visibilitychange', onVisible);
        const timer = setInterval(onVisible, REFRESH_MS);
        return () => {
            document.removeEventListener('visibilitychange', onVisible);
            clearInterval(timer);
        };
    }, [user, fetchOrders]);

    const active = useMemo(
        () => (user && Array.isArray(orders) ? orders.filter((o) => !FINISHED.includes(String(o.status || '').toLowerCase())) : []),
        [orders, user],
    );
    const order = active[0];
    // Dismissing hides the card until this order moves to a new stage.
    const key = order ? `${order._id}:${order.status}` : '';
    if (!order || dismissed === key) return null;

    const items = order.items || [];
    const title = formatOrderItemsTitle(items, { fallback: 'Custom stitching order' });
    const rawImg = getItemImage(items[0]);
    const image = rawImg ? getImageUrl(rawImg) : '';
    const outForDelivery = String(order.status).toLowerCase() === 'out-for-delivery';

    const dismiss = (e) => {
        e.stopPropagation();
        sessionStorage.setItem(DISMISS_KEY, key);
        setDismissed(key);
    };

    return (
        <>
            {/* keeps the last section of the page from hiding behind the card */}
            <div aria-hidden className="h-20 md:h-16" />
            <AnimatePresence>
                <motion.div
                    key={key}
                    initial={{ y: 40, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: 40, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                    className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+72px)] z-40 mx-auto max-w-md md:bottom-6"
                >
                    <div
                        role="button"
                        tabIndex={0}
                        onClick={() => navigate(`/user/orders/${order._id}/track`)}
                        onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/user/orders/${order._id}/track`); }}
                        className="flex cursor-pointer items-center gap-3 rounded-2xl bg-white p-2.5 pr-2 shadow-[0_12px_30px_-10px_rgba(42,15,56,0.45)] ring-1 ring-[#EFE6F4]"
                    >
                        <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F6EEFA] text-[#6A2385]">
                            {image ? <img src={image} alt="" className="h-full w-full object-cover" /> : <Package size={22} />}
                            {items.length > 1 && (
                                <span className="absolute bottom-0 right-0 rounded-tl-md bg-black/70 px-1 text-[10.5px] font-bold text-white">{items.length}</span>
                            )}
                        </span>

                        <div className="min-w-0 flex-1">
                            <p className={`flex items-center gap-1.5 text-[13px] font-semibold ${outForDelivery ? 'text-emerald-600' : 'text-[#6A2385]'}`}>
                                <span className="relative flex h-2 w-2 shrink-0">
                                    <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${outForDelivery ? 'bg-emerald-500' : 'bg-[#8E44AD]'}`} />
                                    <span className={`relative inline-flex h-2 w-2 rounded-full ${outForDelivery ? 'bg-emerald-500' : 'bg-[#6A2385]'}`} />
                                </span>
                                <span className="truncate">{stageText(order.status)}</span>
                            </p>
                            <p className="mt-0.5 truncate text-[15px] font-bold capitalize text-[#1A1523]">{title.toLowerCase()}</p>
                            <p className="truncate text-[12.5px] text-gray-400">
                                #{order.orderId || String(order._id).slice(-6)}
                                {active.length > 1 && (
                                    <button
                                        type="button"
                                        onClick={(e) => { e.stopPropagation(); navigate('/user/orders'); }}
                                        className="ml-1.5 font-semibold text-[#6A2385]"
                                    >
                                        · +{active.length - 1} more
                                    </button>
                                )}
                            </p>
                        </div>

                        <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-gradient-to-r from-[#7B2D93] to-[#5A1A78] py-2 pl-3 pr-2 text-[13.5px] font-semibold text-white">
                            Track <ChevronRight size={15} />
                        </span>
                        <button
                            type="button"
                            onClick={dismiss}
                            aria-label="Hide"
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100"
                        >
                            <X size={15} />
                        </button>
                    </div>
                </motion.div>
            </AnimatePresence>
        </>
    );
};

export default ActiveOrderBanner;
