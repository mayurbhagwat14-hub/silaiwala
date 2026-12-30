// Port of modules/customer/components/ActiveOrderBanner.jsx
// Floating "order in progress" card on the home screen: sits just above the bottom tab bar,
// shows the latest running order and opens its live tracking page.
import React, { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight, Package, X } from 'lucide-react-native';
import { useNavigate } from '../../lib/nav';
import { sessionStore } from '../../lib/storage';
import useOrderStore from '../../store/orderStore';
import useAuthStore from '../../store/authStore';
import { formatOrderItemsTitle, getItemImage } from '../../utils/orderItems';
import SafeImg from '../common/SafeImg';
import { Box, Txt, Btn, I } from '../ui/primitives';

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

/** The latest running order, unless the customer hid it at its current stage. */
export const useActiveOrder = () => {
  const user = useAuthStore((s) => s.user);
  const orders = useOrderStore((s) => s.orders);
  const fetchOrders = useOrderStore((s) => s.fetchOrders);
  const [dismissed, setDismissed] = useState(() => sessionStore.getItem(DISMISS_KEY) || '');

  // Load on open, when the app comes back to the front, and once a minute.
  useEffect(() => {
    if (!user) return undefined;
    fetchOrders();
    const refresh = () => { if (AppState.currentState === 'active') fetchOrders(); };
    const sub = AppState.addEventListener('change', refresh);
    const timer = setInterval(refresh, REFRESH_MS);
    return () => { sub.remove(); clearInterval(timer); };
  }, [user, fetchOrders]);

  const active = useMemo(
    () => (user && Array.isArray(orders) ? orders.filter((o) => !FINISHED.includes(String(o.status || '').toLowerCase())) : []),
    [orders, user],
  );
  const order = active[0];
  const key = order ? `${order._id}:${order.status}` : '';
  const dismiss = () => { sessionStore.setItem(DISMISS_KEY, key); setDismissed(key); };
  return { order: order && dismissed !== key ? order : null, count: active.length, dismiss };
};

const ActiveOrderBanner = ({ order, count, dismiss }) => {
  const navigate = useNavigate();
  const insets = useSafeAreaInsets();
  if (!order) return null;
  const items = order.items || [];
  const title = formatOrderItemsTitle(items, { fallback: 'Custom stitching order' });
  const outForDelivery = String(order.status).toLowerCase() === 'out-for-delivery';

  return (
    <Box className="absolute left-3 right-3 z-40" style={{ bottom: insets.bottom + 72 }}>
      <Btn
        onPress={() => navigate(`/user/orders/${order._id}/track`)}
        accessibilityLabel={`Track order: ${stageText(order.status)}`}
        className="flex w-full flex-row items-center gap-3 rounded-2xl bg-white p-2.5 pr-2 text-left shadow-[0_12px_30px_-10px_rgba(42,15,56,0.45)] ring-1 ring-[#EFE6F4]"
        style={{ elevation: 10 }}
      >
        <Box className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F6EEFA]">
          <SafeImg src={getItemImage(items[0])} className="h-12 w-12 object-cover" fallback={<I icon={Package} size={22} color="#6A2385" />} />
          {items.length > 1 && (
            <Box className="absolute bottom-0 right-0 rounded-tl-md bg-black/70 px-1"><Txt className="text-[10.5px] font-bold text-white">{items.length}</Txt></Box>
          )}
        </Box>
        <Box className="min-w-0 flex-1">
          <Box className="flex items-center gap-1.5">
            <Box className={`h-2 w-2 shrink-0 rounded-full ${outForDelivery ? 'bg-emerald-500' : 'bg-[#6A2385]'}`} />
            <Txt className={`text-[13px] font-semibold ${outForDelivery ? 'text-emerald-600' : 'text-[#6A2385]'}`} numberOfLines={1}>{stageText(order.status)}</Txt>
          </Box>
          <Txt className="mt-0.5 text-[15px] font-bold capitalize text-[#1A1523]" numberOfLines={1}>{title.toLowerCase()}</Txt>
          <Txt className="text-[12.5px] text-gray-400" numberOfLines={1}>
            #{order.orderId || String(order._id).slice(-6)}
            {count > 1 ? <Txt onPress={() => navigate('/user/orders')} className="font-semibold text-[#6A2385]">{`  · +${count - 1} more`}</Txt> : null}
          </Txt>
        </Box>
        <Box className="flex shrink-0 items-center gap-0.5 rounded-full bg-gradient-to-r from-[#7B2D93] to-[#5A1A78] py-2 pl-3 pr-2">
          <Txt className="text-[13.5px] font-semibold text-white">Track</Txt>
          <I icon={ChevronRight} size={15} color="#fff" />
        </Box>
        <Btn onPress={dismiss} accessibilityLabel="Hide" hitSlop={8} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full">
          <I icon={X} size={15} color="#9ca3af" />
        </Btn>
      </Btn>
    </Box>
  );
};

export default ActiveOrderBanner;
