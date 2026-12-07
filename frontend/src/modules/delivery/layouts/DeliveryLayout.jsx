import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Home, ClipboardList, Map, Wallet, User, ShieldAlert, Phone } from 'lucide-react';
import { useJsApiLoader } from '@react-google-maps/api';
import { toast } from 'react-hot-toast';
import NewTaskAlert from '../components/NewTaskAlert';
import deliveryService from '../services/deliveryService';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import useAuthStore from '../../../store/authStore';
import api from '../../../utils/api';
import { playNotificationSound } from '../../../utils/audio';
import useUnifiedLocation from '../../../shared/hooks/useUnifiedLocation';
import useSocketStore from '../../../store/socketStore';
import { GOOGLE_MAPS_LIBRARIES, GOOGLE_MAPS_API_KEY } from '../../../config/maps';
import { Sheet } from '../components/ui';
import { useApplyPartnerTheme } from '../../../shared/utils/partnerTheme';

const NAV_ITEMS = [
    { name: 'Home', icon: Home, path: '/delivery/dashboard' },
    { name: 'Tasks', icon: ClipboardList, path: '/delivery/tasks' },
    { name: 'Map', icon: Map, path: '/delivery/routes' },
    { name: 'Wallet', icon: Wallet, path: '/delivery/wallet' },
    { name: 'Profile', icon: User, path: '/delivery/profile' },
];
const TAB_PATHS = NAV_ITEMS.map((n) => n.path);

const syncStoreAvailability = (online) => {
    try {
        const store = useDeliveryAuthStore.getState();
        if (store.deliveryBoy) {
            store.deliveryBoy.isAvailable = online;
            store.deliveryBoy.status = online ? 'available' : 'offline';
        }
    } catch { /* store not ready */ }
};

const SosItem = ({ href, label, value, tone = 'gray' }) => (
    <a
        href={href}
        className={`flex items-center justify-between rounded-2xl px-4 py-3.5 ${tone === 'red' ? 'bg-rose-50 text-rose-700' : 'bg-[#F6F2F9] text-[#1E1529]'}`}
    >
        <span>
            <span className="block text-[13.5px] font-medium opacity-70">{label}</span>
            <span className="block text-[18.5px] font-bold">{value}</span>
        </span>
        <span className={`flex h-10 w-10 items-center justify-center rounded-full ${tone === 'red' ? 'bg-rose-600 text-white' : 'bg-white text-[#6A2A8C]'}`}>
            <Phone size={18} />
        </span>
    </a>
);

const SosSheet = ({ open, onClose, emergencyContact, supportPhone }) => (
    <Sheet open={open} onClose={onClose} icon={ShieldAlert} title="Emergency SOS" subtitle="Tap a number to call right away">
        <div className="space-y-2.5">
            {emergencyContact && <SosItem href={`tel:${emergencyContact}`} label="Personal contact" value={emergencyContact} />}
            {supportPhone && <SosItem href={`tel:${supportPhone}`} label="Platform support" value={supportPhone} />}
            <SosItem href="tel:112" label="National emergency" value="112" tone="red" />
        </div>
    </Sheet>
);

const DeliveryLayout = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const { user } = useAuthStore();
    const { socket } = useSocketStore();
    useApplyPartnerTheme('delivery');

    const [isOnline, setIsOnline] = useState(false);
    const [platformSettings, setPlatformSettings] = useState(null);
    const [unreadCount, setUnreadCount] = useState(0);
    const [sosOpen, setSosOpen] = useState(false);
    const [emergencyContact, setEmergencyContact] = useState(null);

    const { isLoaded } = useJsApiLoader({
        id: 'google-map-script',
        googleMapsApiKey: GOOGLE_MAPS_API_KEY,
        libraries: GOOGLE_MAPS_LIBRARIES,
    });

    useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);

    // Initial availability + platform settings (SOS number)
    useEffect(() => {
        deliveryService.getProfile()
            .then((res) => {
                if (!res.success || !res.data) return;
                const online = typeof res.data.isAvailable === 'boolean'
                    ? res.data.isAvailable
                    : ['active', 'available'].includes(res.data.status);
                setIsOnline(Boolean(online));
                setEmergencyContact(res.data.emergencyContact || null);
                syncStoreAvailability(Boolean(online));
            })
            .catch(() => {});
        api.get('/cms/settings')
            .then((res) => { if (res.data?.success) setPlatformSettings(res.data.data); })
            .catch(() => {});
    }, []);

    const toggleAvailability = useCallback(async () => {
        const next = !isOnline;
        setIsOnline(next);
        try {
            await deliveryService.updateStatus({ isAvailable: next, status: next ? 'active' : 'inactive' });
            syncStoreAvailability(next);
            toast.success(`You are now ${next ? 'Online' : 'Offline'}`);
        } catch {
            setIsOnline(!next);
            toast.error('Failed to update status');
        }
    }, [isOnline]);

    // Unread badge + sound for live notifications
    const refreshUnread = useCallback(async () => {
        try {
            const res = await deliveryService.getNotifications();
            if (res.success) setUnreadCount(res.unreadCount ?? (res.data || []).filter((n) => !n.isRead).length);
        } catch { /* badge only */ }
    }, []);

    useEffect(() => {
        refreshUnread();
        if (!socket) return undefined;
        const onNotification = (data) => {
            try { playNotificationSound('delivery'); } catch { /* audio blocked */ }
            setUnreadCount((c) => c + 1);
            if (data?.message) toast.success(data.message, { icon: '🔔' });
        };
        const onTask = () => {
            try { playNotificationSound('delivery'); } catch { /* audio blocked */ }
            refreshUnread();
        };
        socket.on('new_notification', onNotification);
        socket.on('new_task', onTask);
        return () => {
            socket.off('new_notification', onNotification);
            socket.off('new_task', onTask);
        };
    }, [socket, refreshUnread]);

    // Live location → header text + backend sync (for nearby task broadcasts)
    const [locationStr, setLocationStr] = useState('Fetching location…');
    const [locationCoords, setLocationCoords] = useState(null);
    const { location: liveLoc, error: locationError, startTracking, stopTracking } = useUnifiedLocation({ fetchAddress: true });
    const lastSynced = useRef({ lat: null, lng: null });

    useEffect(() => {
        startTracking();
        return () => stopTracking();
    }, [startTracking, stopTracking]);

    useEffect(() => {
        if (liveLoc.lat && liveLoc.lng) {
            setLocationCoords({ lat: liveLoc.lat, lng: liveLoc.lng });
            const text = liveLoc.address
                || (liveLoc.isAddressLoading ? 'Resolving address…' : `${liveLoc.lat.toFixed(4)}, ${liveLoc.lng.toFixed(4)}`);
            setLocationStr(text);
            if (!liveLoc.isAddressLoading) {
                const moved = !lastSynced.current.lat
                    || Math.abs(lastSynced.current.lat - liveLoc.lat) > 0.0005
                    || Math.abs(lastSynced.current.lng - liveLoc.lng) > 0.0005;
                if (moved) {
                    lastSynced.current = { lat: liveLoc.lat, lng: liveLoc.lng };
                    deliveryService.updateStatus({
                        address: liveLoc.address || `${liveLoc.lat.toFixed(4)}, ${liveLoc.lng.toFixed(4)}`,
                        lat: liveLoc.lat,
                        lng: liveLoc.lng,
                    }).catch(() => {});
                }
            }
        } else if (locationError) {
            setLocationStr('Location unavailable');
        }
    }, [liveLoc.lat, liveLoc.lng, liveLoc.address, liveLoc.isAddressLoading, locationError]);

    const isTab = TAB_PATHS.includes(location.pathname.replace(/\/$/, ''));

    return (
        <div className="min-h-[100dvh] bg-white font-sans text-[#1E1529]">
            <NewTaskAlert onTaskAccepted={() => {
                if (location.pathname.includes('dashboard') || location.pathname.includes('tasks')) navigate('/delivery/tasks');
            }} />

            <main className="mx-auto w-full max-w-md md:max-w-2xl">
                <Outlet context={{
                    isOnline,
                    setIsOnline,
                    toggleAvailability,
                    isLoaded,
                    layoutLocationStr: locationStr,
                    layoutLocationCoords: locationCoords,
                    unreadCount,
                    setUnreadCount,
                    openSOS: () => setSosOpen(true),
                    platformSettings,
                }} />
            </main>

            {isTab && (
                <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-[#F0E6F6] bg-white shadow-[0_-8px_24px_-16px_rgba(74,26,99,0.35)]">
                    <div className="mx-auto flex max-w-md items-stretch justify-around px-1 pb-[max(env(safe-area-inset-bottom),6px)] pt-1.5 md:max-w-2xl">
                        {NAV_ITEMS.map((item) => {
                            const active = location.pathname === item.path || location.pathname.startsWith(`${item.path}/`);
                            return (
                                <NavLink key={item.path} to={item.path} className="flex min-w-[58px] flex-col items-center gap-0.5 py-0.5">
                                    <span className={`flex h-8 w-10 items-center justify-center rounded-xl transition-colors ${active ? 'bg-[#6A2A8C] text-white' : 'text-gray-500'}`}>
                                        <item.icon size={19} strokeWidth={active ? 2.3 : 1.9} />
                                    </span>
                                    <span className={`text-[12px] font-semibold ${active ? 'text-[#6A2A8C]' : 'text-gray-500'}`}>{item.name}</span>
                                </NavLink>
                            );
                        })}
                    </div>
                </nav>
            )}

            <SosSheet
                open={sosOpen}
                onClose={() => setSosOpen(false)}
                emergencyContact={emergencyContact || user?.emergencyContact}
                supportPhone={platformSettings?.general?.emergencyPhone}
            />
        </div>
    );
};

export default DeliveryLayout;
