import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import PullToRefresh from 'react-simple-pull-to-refresh';
import { toast } from 'react-hot-toast';
import { Bell, Package, IndianRupee, Gift, CheckCheck } from 'lucide-react';
import deliveryService from '../services/deliveryService';
import { PageHeader, Card, Loading, EmptyState } from '../components/ui';

const categoryOf = (n) => {
    const t = `${n.type || ''} ${n.title || ''}`.toUpperCase();
    if (/PAY|WALLET|WITHDRAW|CREDIT|EARN|DEPOSIT|CASH/.test(t)) return 'payments';
    if (/OFFER|PROMO|INCENTIVE|BONUS|REWARD/.test(t)) return 'offers';
    if (n.data?.orderId || /ORDER|TASK|DELIVERY|PICKUP|PARTNER/.test(t)) return 'orders';
    return 'other';
};

const ICONS = {
    orders: { icon: Package, cls: 'bg-[#EEE2F6] text-[#6A2A8C]' },
    payments: { icon: IndianRupee, cls: 'bg-emerald-50 text-emerald-600' },
    offers: { icon: Gift, cls: 'bg-amber-50 text-amber-600' },
    other: { icon: Bell, cls: 'bg-gray-100 text-gray-500' },
};

const timeAgo = (value) => {
    const diff = (Date.now() - new Date(value).getTime()) / 1000;
    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
    if (diff < 172800) return 'Yesterday';
    return new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
};

const Notifications = () => {
    const navigate = useNavigate();
    const { setUnreadCount } = useOutletContext() || {};
    const [list, setList] = useState(null);
    const [tab, setTab] = useState('all');

    const load = useCallback(async () => {
        try {
            const res = await deliveryService.getNotifications();
            setList(res.data || []);
        } catch {
            setList([]);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const shown = useMemo(() => (list || []).filter((n) => tab === 'all' || categoryOf(n) === tab), [list, tab]);
    const unread = (list || []).filter((n) => !n.isRead).length;

    const open = async (n) => {
        if (!n.isRead) {
            try {
                await deliveryService.markNotificationAsRead(n._id);
                setList((l) => l.map((x) => (x._id === n._id ? { ...x, isRead: true } : x)));
                setUnreadCount?.((c) => Math.max(0, c - 1));
            } catch { /* still open it */ }
        }
        const orderId = n.data?.orderId;
        if (orderId) navigate(`/delivery/orders/${orderId}`);
    };

    const markAll = async () => {
        try {
            await deliveryService.markAllNotificationsRead();
            setList((l) => l.map((x) => ({ ...x, isRead: true })));
            setUnreadCount?.(0);
        } catch {
            toast.error('Failed to mark as read');
        }
    };

    const tabs = [
        { id: 'all', label: 'All' },
        { id: 'orders', label: 'Orders' },
        { id: 'payments', label: 'Payments' },
        { id: 'offers', label: 'Offers' },
    ];

    return (
        <PullToRefresh onRefresh={load}>
            <div className="min-h-[100dvh] bg-gradient-to-b from-[#FBF7FD] to-white pb-10">
                <PageHeader
                    title="Notifications"
                    right={unread > 0 && (
                        <button type="button" onClick={markAll} className="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[12px] font-semibold text-[#6A2A8C] hover:bg-[#F5EEF9]">
                            <CheckCheck size={15} /> Read all
                        </button>
                    )}
                />
                <div className="px-4">
                    <div className="no-scrollbar flex gap-2 overflow-x-auto">
                        {tabs.map((t) => (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => setTab(t.id)}
                                className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[12.5px] font-semibold ${tab === t.id ? 'bg-[#6A2A8C] text-white' : 'bg-white text-[#4B3A57] ring-1 ring-[#E6DAEE]'}`}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>
                    <div className="mt-4 space-y-2.5">
                        {!list ? (
                            <Loading label="Loading notifications…" />
                        ) : shown.length === 0 ? (
                            <EmptyState icon={Bell} title="No notifications" subtitle="You're all caught up!" />
                        ) : (
                            shown.map((n) => {
                                const { icon: Icon, cls } = ICONS[categoryOf(n)];
                                return (
                                    <Card key={n._id} className={`flex gap-3 p-3.5 ${n.isRead ? '' : 'bg-[#FBF7FD] ring-[#E3D0F0]'}`} onClick={() => open(n)}>
                                        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${cls}`}><Icon size={19} /></span>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-start justify-between gap-2">
                                                <p className="text-[13.5px] font-semibold leading-snug">{n.title}</p>
                                                <span className="shrink-0 text-[10.5px] text-gray-400">{timeAgo(n.createdAt)}</span>
                                            </div>
                                            <p className="mt-0.5 text-[12.5px] leading-snug text-gray-600">{n.message}</p>
                                        </div>
                                        {!n.isRead && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-rose-500" />}
                                    </Card>
                                );
                            })
                        )}
                    </div>
                </div>
            </div>
        </PullToRefresh>
    );
};

export default Notifications;
