import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import PullToRefresh from 'react-simple-pull-to-refresh';
import { toast } from 'react-hot-toast';
import {
    Bell, ShieldAlert, IndianRupee, Package, CheckCircle2, ChevronRight, Navigation, MapPin, Clock,
    RectangleEllipsis, Bike, Headset, CalendarClock, Wallet, TrendingUp, Gift,
} from 'lucide-react';
import useAuthStore from '../../../../store/authStore';
import useSocketStore from '../../../../store/socketStore';
import useBrandingStore from '../../../../store/brandingStore';
import deliveryService from '../../services/deliveryService';
import { isPendingAcceptanceTask, isAcceptedActiveTask } from '../../utils/taskStatus';
import { getTaskStops } from '../../utils/taskStops';
import { money, shortOrderId, area } from '../../utils/format';
import { Card, Loading, Toggle } from '../../components/ui';
import BridalJobsCard from '../../../../shared/components/BridalJobsCard';

const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Good Morning';
    if (h < 17) return 'Good Afternoon';
    return 'Good Evening';
};

/** Small stylised route thumbnail used on the active delivery card */
const RouteThumb = () => (
    <svg viewBox="0 0 96 64" className="h-16 w-24 shrink-0 rounded-xl bg-[#F1EAF6]" aria-hidden="true">
        <path d="M0 18h96M0 44h96M30 0v64M70 0v64" stroke="#fff" strokeWidth="5" />
        <path d="M16 50 C 34 50, 34 26, 52 26 S 74 14, 80 14" fill="none" stroke="#6A2A8C" strokeWidth="3" strokeLinecap="round" />
        <circle cx="16" cy="50" r="4.5" fill="#6A2A8C" />
        <circle cx="80" cy="14" r="5" fill="#E5243B" stroke="#fff" strokeWidth="2" />
    </svg>
);

// eslint-disable-next-line no-unused-vars
const StatCard = ({ icon: Icon, value, label, tint, onClick }) => (
    <button type="button" onClick={onClick} className={`flex items-center gap-2 rounded-2xl p-2.5 text-left ring-1 ${tint}`}>
        <Icon size={22} strokeWidth={1.9} className="shrink-0" />
        <span className="min-w-0">
            <span className="block text-[18.5px] font-bold leading-tight">{value}</span>
            <span className="block text-[12px] leading-tight opacity-75">{label}</span>
        </span>
    </button>
);

// eslint-disable-next-line no-unused-vars
const QuickAction = ({ icon: Icon, label, onClick }) => (
    <button
        type="button"
        onClick={onClick}
        className="flex flex-col items-center gap-1.5 rounded-2xl bg-white px-1 py-3.5 shadow-[0_6px_24px_-14px_rgba(74,26,99,0.35)] ring-1 ring-[#F0E6F6] active:scale-[0.97]"
    >
        <Icon size={25} strokeWidth={1.7} className="text-[#6A2A8C]" />
        <span className="text-center text-[12.5px] font-semibold leading-tight text-[#1E1529]">{label}</span>
    </button>
);

const ProgressDonut = ({ percent }) => {
    const r = 34;
    const c = 2 * Math.PI * r;
    return (
        <div className="relative h-[88px] w-[88px] shrink-0">
            <svg viewBox="0 0 88 88" className="h-full w-full -rotate-90">
                <circle cx="44" cy="44" r={r} fill="none" stroke="#EEE2F6" strokeWidth="9" />
                <circle cx="44" cy="44" r={r} fill="none" stroke="#6A2A8C" strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - percent / 100)} />
            </svg>
            <span className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[19.5px] font-bold leading-none">{percent}%</span>
                <span className="mt-0.5 text-[11px] text-gray-500">Completion</span>
            </span>
        </div>
    );
};

const DeliveryDashboard = () => {
    const navigate = useNavigate();
    const { socket } = useSocketStore();
    const { user } = useAuthStore();
    const appName = useBrandingStore((s) => s.appName) || 'Sewzella';
    const { isOnline, toggleAvailability, unreadCount = 0, openSOS } = useOutletContext() || {};

    const [loading, setLoading] = useState(true);
    const [stats, setStats] = useState({});
    const [orders, setOrders] = useState([]);
    const [available, setAvailable] = useState([]);

    const load = useCallback(async () => {
        try {
            const [s, o, a] = await Promise.allSettled([
                deliveryService.getStats(),
                deliveryService.getAssignedOrders(),
                deliveryService.getAvailableOrders(),
            ]);
            if (s.status === 'fulfilled' && s.value?.success) setStats(s.value.data || {});
            if (o.status === 'fulfilled' && o.value?.success) setOrders(o.value.data || []);
            if (a.status === 'fulfilled' && a.value?.success) setAvailable(a.value.data || []);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
        if (!socket) return undefined;
        const refresh = () => load();
        ['new_task', 'new_order', 'receive_new_order', 'new_notification', 'task_claimed'].forEach((e) => socket.on(e, refresh));
        return () => ['new_task', 'new_order', 'receive_new_order', 'new_notification', 'task_claimed'].forEach((e) => socket.off(e, refresh));
    }, [socket, load]);

    const active = useMemo(() => orders.filter((t) => isAcceptedActiveTask(t, user)), [orders, user]);
    const pending = useMemo(
        () => orders.filter((t) => isPendingAcceptanceTask(t, user)).length + available.length,
        [orders, available, user]
    );

    if (loading) return <Loading label="Loading dashboard…" />;

    const current = active[0] || null;
    const stops = current ? getTaskStops(current) : null;
    const completedToday = stats.todayCount || 0;
    const assigned = active.length + pending;
    const percent = completedToday + active.length > 0 ? Math.round((completedToday / (completedToday + active.length)) * 100) : 0;
    const km = Number(current?.deliveryDistance) || null;
    const name = user?.name || 'Partner';

    const openActive = (suffix = '') => {
        if (!current) {
            toast('No active delivery right now', { icon: '📦' });
            navigate('/delivery/tasks');
            return;
        }
        navigate(`/delivery/orders/${current.orderId || current._id}${suffix}`);
    };

    return (
        <PullToRefresh onRefresh={load}>
            <div className="min-h-[100dvh] bg-white px-4 pb-28 pt-4">
                {/* App bar */}
                <div className="flex items-center justify-between">
                    <div>
                        <p className="text-[18.5px] font-bold leading-tight text-[#6A2A8C]">{appName}</p>
                        <p className="text-[13px] text-gray-500">Delivery Partner</p>
                    </div>
                    <div className="flex items-center gap-1">
                        <button type="button" onClick={openSOS} aria-label="Emergency SOS" className="flex h-10 w-10 items-center justify-center rounded-full text-rose-500 hover:bg-rose-50">
                            <ShieldAlert size={21} />
                        </button>
                        <button type="button" onClick={() => navigate('/delivery/notifications')} aria-label="Notifications" className="relative flex h-10 w-10 items-center justify-center rounded-full text-[#6A2A8C] hover:bg-[#F5EEF9]">
                            <Bell size={22} />
                            {unreadCount > 0 && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full border-2 border-white bg-rose-500" />}
                        </button>
                    </div>
                </div>

                {/* Greeting */}
                <Card className="mt-3 flex items-center gap-3 p-3.5">
                    {user?.profileImage ? (
                        <img src={user.profileImage} alt={name} className="h-12 w-12 shrink-0 rounded-full object-cover" />
                    ) : (
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#6A2A8C] text-lg font-bold text-white">{name.charAt(0).toUpperCase()}</span>
                    )}
                    <div className="min-w-0 flex-1">
                        <p className="text-[13.5px] text-gray-500">{greeting()},</p>
                        <p className="truncate text-[17.5px] font-bold">{name} 👋</p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                        <Toggle checked={Boolean(isOnline)} onChange={() => toggleAvailability?.()} label="Online status" />
                        <span className={`text-[12.5px] font-semibold ${isOnline ? 'text-emerald-600' : 'text-gray-400'}`}>{isOnline ? 'Online' : 'Offline'}</span>
                    </div>
                </Card>

                <BridalJobsCard
                    className="mt-3"
                    endpoint="/bridal/partner/delivery/jobs"
                    isActive={(j) => j.status !== 'delivered'}
                    to="/delivery/bridal"
                    label="Bridal pickups & deliveries"
                />

                {/* Stats */}
                <div className="mt-3 grid grid-cols-3 gap-2">
                    <StatCard icon={IndianRupee} value={money(stats.todayEarnings)} label="Today's Earnings" tint="bg-[#F5EEF9] text-[#6A2A8C] ring-[#EADCF3]" onClick={() => navigate('/delivery/earnings')} />
                    <StatCard icon={Package} value={assigned} label="Assigned Tasks" tint="bg-[#EAF8EF] text-emerald-700 ring-[#D3F0DD]" onClick={() => navigate('/delivery/tasks')} />
                    <StatCard icon={CheckCircle2} value={completedToday} label="Completed" tint="bg-[#FFF4E5] text-[#C26A06] ring-[#FBE6C7]" onClick={() => navigate('/delivery/tasks?tab=completed')} />
                </div>

                {/* Active delivery */}
                <button type="button" onClick={() => navigate('/delivery/tasks')} className="mt-5 flex w-full items-center justify-between">
                    <h2 className="text-[16.5px] font-bold">Active Delivery</h2>
                    <ChevronRight size={18} className="text-gray-400" />
                </button>
                {current ? (
                    <Card className="mt-2 p-3.5">
                        <div className="flex items-center justify-between">
                            <p className="flex items-center gap-1.5 text-[15.5px] font-bold text-[#6A2A8C]"><Package size={16} /> #{shortOrderId(current)}</p>
                            <span className="rounded-full bg-[#EEE2F6] px-2.5 py-1 text-[12.5px] font-semibold text-[#6A2A8C]">In Progress</span>
                        </div>
                        <div className="mt-3 flex gap-3">
                            <div className="min-w-0 flex-1 space-y-2.5">
                                <div className="flex gap-2">
                                    <MapPin size={16} className="mt-0.5 shrink-0 text-[#6A2A8C]" />
                                    <div className="min-w-0">
                                        <p className="truncate text-[14px]"><b>Pickup:</b> {stops?.pickup?.name}</p>
                                        <p className="truncate text-[13px] text-gray-500">{area(stops?.pickup?.address)}</p>
                                    </div>
                                </div>
                                <div className="flex gap-2">
                                    <MapPin size={16} className="mt-0.5 shrink-0 text-rose-500" />
                                    <div className="min-w-0">
                                        <p className="truncate text-[14px]"><b>Deliver to:</b> {stops?.dropoff?.name}</p>
                                        <p className="truncate text-[13px] text-gray-500">{area(stops?.dropoff?.address)}</p>
                                    </div>
                                </div>
                            </div>
                            <RouteThumb />
                        </div>
                        {km && (
                            <div className="mt-3 flex items-center gap-4 border-t border-[#F3ECF7] pt-2.5 text-[14px] text-[#4B3A57]">
                                <span className="flex items-center gap-1.5"><Navigation size={14} className="text-[#6A2A8C]" /> {km.toFixed(1)} km</span>
                                <span className="flex items-center gap-1.5"><Clock size={14} className="text-[#6A2A8C]" /> ~{Math.round(km * 3) + 2} mins</span>
                            </div>
                        )}
                        <button
                            type="button"
                            onClick={() => openActive('/tracking')}
                            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#6A2A8C] py-3 text-[15.5px] font-semibold text-white hover:bg-[#55206F]"
                        >
                            <Navigation size={16} fill="currentColor" /> Navigate
                        </button>
                        <button type="button" onClick={() => openActive()} className="mt-1.5 w-full py-1.5 text-[14px] font-semibold text-[#6A2A8C]">
                            View order details
                        </button>
                    </Card>
                ) : (
                    <Card className="mt-2 flex flex-col items-center px-6 py-7 text-center">
                        <span className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-[#F5EEF9] text-[#6A2A8C]"><Package size={22} /></span>
                        <p className="text-[15.5px] font-semibold">{pending > 0 ? `${pending} new request${pending > 1 ? 's' : ''} waiting` : 'No active delivery'}</p>
                        <p className="mt-0.5 text-[13.5px] text-gray-500">
                            {pending > 0 ? 'Open Tasks to accept one.' : isOnline ? 'New requests will pop up here.' : 'Go online to receive requests.'}
                        </p>
                        {pending > 0 && (
                            <button type="button" onClick={() => navigate('/delivery/tasks?tab=pending')} className="mt-3 rounded-xl bg-[#6A2A8C] px-5 py-2.5 text-[14.5px] font-semibold text-white">
                                View requests
                            </button>
                        )}
                    </Card>
                )}

                {/* Quick actions */}
                <h2 className="mt-5 text-[16.5px] font-bold">Quick Actions</h2>
                <div className="mt-2 grid grid-cols-3 gap-2.5">
                    <QuickAction icon={RectangleEllipsis} label="Enter OTP" onClick={() => openActive()} />
                    <QuickAction icon={Bike} label="My Routes" onClick={() => navigate('/delivery/routes')} />
                    <QuickAction icon={Headset} label="Help & Support" onClick={() => navigate('/delivery/support')} />
                    <QuickAction icon={CalendarClock} label="Shift & Availability" onClick={() => navigate('/delivery/shift')} />
                    <QuickAction icon={Wallet} label="Earnings" onClick={() => navigate('/delivery/earnings')} />
                    <QuickAction icon={TrendingUp} label="Performance" onClick={() => navigate('/delivery/performance')} />
                </div>

                {/* Today's progress */}
                <h2 className="mt-5 text-[16.5px] font-bold">Today's Progress</h2>
                <Card className="mt-2 flex items-center gap-4 p-4">
                    <ProgressDonut percent={percent} />
                    <div className="flex-1 space-y-2 text-[14.5px]">
                        {[
                            ['Assigned', assigned, 'bg-[#6A2A8C]'],
                            ['Completed', completedToday, 'bg-emerald-500'],
                            ['Pending', pending, 'bg-amber-400'],
                        ].map(([label, value, dot]) => (
                            <div key={label} className="flex items-center justify-between">
                                <span className="flex items-center gap-2 text-[#4B3A57]"><span className={`h-2.5 w-2.5 rounded-full ${dot}`} />{label}</span>
                                <span className="font-bold">{value}</span>
                            </div>
                        ))}
                    </div>
                </Card>

                <button
                    type="button"
                    onClick={() => navigate('/delivery/performance')}
                    className="mt-4 flex w-full items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-[#7B35A0] to-[#5A1F78] px-4 py-3.5 text-left text-white"
                >
                    <span>
                        <span className="block text-[15.5px] font-bold">Complete More Deliveries</span>
                        <span className="block text-[13.5px] text-white/80">Earn higher rewards &amp; better ratings</span>
                    </span>
                    <Gift size={30} strokeWidth={1.6} className="shrink-0 text-amber-300" />
                </button>
            </div>
        </PullToRefresh>
    );
};

export default DeliveryDashboard;
