// Port of modules/customer/pages/Notifications.jsx
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from '../lib/nav';
import { Bell, Settings, Package, Wallet, AlertCircle, CalendarCheck, ChevronRight } from "lucide-react-native";
import { PageHeader, Page, EmptyState, Loading } from "../components/shared/PartnerUI";
import { useNotifications } from "../context/NotificationContext";
import { Btn, I, Box, Txt } from '../components/ui/primitives';
const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const dayLabel = value => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Earlier';
  const diff = Math.round((startOfDay(new Date()) - startOfDay(d)) / 86400000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return 'This week';
  return 'Earlier';
};
const timeLabel = value => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit'
  });
  return dayLabel(value) === 'Today' ? time : `${d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short'
  })}, ${time}`;
};

/** Icon + tint by notification type/title */
const iconFor = n => {
  const key = `${n.type || ''} ${n.title || ''}`.toLowerCase();
  if (/payment|wallet|refund|paid|advance/.test(key)) return {
    Icon: Wallet,
    tone: 'bg-emerald-50 text-emerald-600'
  };
  if (/issue|cancel|reject|fail/.test(key)) return {
    Icon: AlertCircle,
    tone: 'bg-red-50 text-red-600'
  };
  if (/visit|bridal|booking|schedule/.test(key)) return {
    Icon: CalendarCheck,
    tone: 'bg-sky-50 text-sky-600'
  };
  if (/order|deliver|tailor/.test(key)) return {
    Icon: Package,
    tone: 'bg-[#F3E9F9] text-[#6A2A8C]'
  };
  return {
    Icon: Bell,
    tone: 'bg-[#F3E9F9] text-[#6A2A8C]'
  };
};

/** Where tapping a notification goes (customer routes only) */
const targetFor = n => {
  const url = n.data?.targetUrl;
  if (typeof url === 'string' && url.startsWith('/user')) return url;
  if (n.data?.orderId) return `/user/orders/${n.data.orderId}/track`;
  return null;
};
const ORDER = ['Today', 'Yesterday', 'This week', 'Earlier'];
const NotificationsPage = () => {
  const navigate = useNavigate();
  const {
    notifications = [],
    unreadCount = 0,
    loading,
    fetchNotifications,
    markAllRead
  } = useNotifications();
  // Unread ids seen when the page opened, so they stay highlighted after "mark all read" runs
  const [freshIds, setFreshIds] = useState(() => new Set());
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try { await fetchNotifications?.(); } finally { setRefreshing(false); }
  };
  useEffect(() => {
    let alive = true;
    Promise.resolve(fetchNotifications?.()).finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const unread = notifications.filter(n => !n.isRead).map(n => n._id);
    if (unread.length) setFreshIds(prev => new Set([...prev, ...unread]));
  }, [notifications]);

  // Opening the inbox clears the bell badge (new ones stay highlighted via freshIds)
  useEffect(() => {
    if (loaded && unreadCount > 0) markAllRead?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, unreadCount]);
  const groups = useMemo(() => {
    const map = {};
    notifications.forEach(n => {
      const label = dayLabel(n.createdAt);
      (map[label] = map[label] || []).push(n);
    });
    return ORDER.filter(k => map[k]?.length).map(k => [k, map[k]]);
  }, [notifications]);
  const open = n => {
    const to = targetFor(n);
    if (to) navigate(to);
  };
  const header = <PageHeader title="Notifications" right={<Btn onPress={() => navigate('/user/notifications')} className="flex h-9 w-9 items-center justify-center rounded-full text-[#1E1529] hover:bg-[#F5EEF9]">
                    <I icon={Settings} size={19} />
                </Btn>} />;
  if (!loaded && loading && notifications.length === 0) {
    return <Page header={header}><Loading label="Loading notifications…" /></Page>;
  }
  return <Page header={header} onRefresh={refresh} refreshing={refreshing} contentClassName="px-4 pb-10 pt-4">
                    {notifications.length === 0 ? <EmptyState icon={Bell} title="No notifications yet" subtitle="Order updates, payments and offers will show up here." /> : <Box className="space-y-5">
                            {groups.map(([label, items]) => <Box key={label}>
                                    <Txt className="mb-2 ml-1 text-[12.5px] font-bold uppercase tracking-widest text-gray-400">{label}</Txt>
                                    <Box className="space-y-2">
                                        {items.map(n => {
                const {
                  Icon,
                  tone
                } = iconFor(n);
                const unread = freshIds.has(n._id);
                const to = targetFor(n);
                return <Btn key={n._id} onPress={() => open(n)} className={`flex w-full items-start gap-3 rounded-2xl p-3.5 text-left ring-1 transition-colors ${unread ? 'bg-[#FBF7FD] ring-[#E9DDF1]' : 'bg-white ring-[#F0E6F6]'}`}>
                                                    <Box className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${tone}`}>
                                                        <I icon={Icon} size={18} />
                                                    </Box>
                                                    <Box className="min-w-0 flex-1">
                                                        <Box className="flex items-start justify-between gap-2">
                                                            <Txt className="text-[14.5px] font-bold leading-snug text-[#1E1529]">{n.title}</Txt>
                                                            {unread && <Box className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#843D9B]" />}
                                                        </Box>
                                                        <Txt className="mt-0.5 block text-[13.5px] leading-snug text-gray-500">{n.message}</Txt>
                                                        <Box className="mt-1.5 flex items-center justify-between">
                                                            <Txt className="text-[12px] font-medium text-gray-400">{timeLabel(n.createdAt)}</Txt>
                                                            {to && <I icon={ChevronRight} size={16} className="text-gray-300" />}
                                                        </Box>
                                                    </Box>
                                                </Btn>;
              })}
                                    </Box>
                                </Box>)}
                        </Box>}
        </Page>;
};
export default NotificationsPage;