import React, { useEffect, useState } from 'react';
import PullToRefresh from 'react-simple-pull-to-refresh';
import toast from 'react-hot-toast';
import { Bell, BellRing } from 'lucide-react';
import api from '../../../shared/utils/api';
import { PageHeader, Screen, Card, Loading, EmptyState } from '../components/ui';

const timeAgo = (value) => {
    const diff = (Date.now() - new Date(value).getTime()) / 1000;
    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
    return new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
};

const Notifications = () => {
    const [list, setList] = useState(null);

    const load = async () => {
        try {
            const res = await api.get('/notifications');
            setList(res.data?.data || []);
        } catch {
            setList([]);
        }
    };

    useEffect(() => { load(); }, []);

    const sendTest = async () => {
        try {
            const { testPushToThisDevice } = await import('../../../hooks/usePushNotifications');
            await testPushToThisDevice();
            toast.success('Test notification sent to this device');
        } catch (err) {
            toast.error(`Test failed: ${err.response?.data?.message || err.message}`);
        }
    };

    return (
        <PullToRefresh onRefresh={load}>
            <Screen>
                <PageHeader title="Notifications" />
                <div className="space-y-2.5 px-4">
                    {!list ? (
                        <Loading label="Loading notifications…" />
                    ) : list.length === 0 ? (
                        <EmptyState icon={Bell} title="No notifications" subtitle="You're all caught up!" />
                    ) : (
                        list.map((n) => (
                            <Card key={n._id} className={`flex gap-3 p-3.5 ${n.isRead ? '' : 'bg-[#FBF7FD] ring-[#E3D0F0]'}`}>
                                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${n.isRead ? 'bg-gray-100 text-gray-500' : 'bg-[#6A2A8C] text-white'}`}>
                                    <Bell size={16} />
                                </span>
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-start justify-between gap-2">
                                        <p className="text-[13.5px] font-semibold">{n.title}</p>
                                        <span className="shrink-0 text-[10.5px] text-gray-400">{timeAgo(n.createdAt)}</span>
                                    </div>
                                    <p className="mt-0.5 text-[12.5px] leading-snug text-gray-600">{n.message}</p>
                                </div>
                            </Card>
                        ))
                    )}

                    <button type="button" onClick={sendTest} className="mx-auto flex items-center gap-1.5 pt-3 text-[12px] font-semibold text-[#6A2A8C]">
                        <BellRing size={14} /> Send a test notification to this device
                    </button>
                </div>
            </Screen>
        </PullToRefresh>
    );
};

export default Notifications;
