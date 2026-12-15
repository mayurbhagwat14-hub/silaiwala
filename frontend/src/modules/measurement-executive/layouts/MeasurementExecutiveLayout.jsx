import React, { useEffect, useRef } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { Home, CalendarDays, Ruler, Wallet, User, LogOut } from 'lucide-react';
import { MeasurementAuthProvider } from '../context/MeasurementAuthContext';
import { removeToken } from '../../../utils/auth';
import NewMeasurementRequestAlert from '../components/NewMeasurementRequestAlert';
import { useApplyPartnerTheme } from '../../../shared/utils/partnerTheme';

const NAVIGATION = [
    { name: 'Home', href: '/executive/dashboard', icon: Home },
    { name: 'Jobs', href: '/executive/requests', icon: CalendarDays },
    { name: 'Measurement', href: '/executive/history', icon: Ruler },
    { name: 'Wallet', href: '/executive/wallet', icon: Wallet },
    { name: 'Profile', href: '/executive/profile', icon: User },
];

// Bottom nav only on the five main tabs — inner screens have their own back arrow
const TAB_PATHS = NAVIGATION.map((n) => n.href);

const LayoutContent = () => {
    const location = useLocation();
    const navigate = useNavigate();
    useApplyPartnerTheme('executive');
    const mainRef = useRef(null);

    // <main> is the scroll container: open every screen at its top, not at the previous screen's scroll position
    useEffect(() => {
        mainRef.current?.scrollTo(0, 0);
    }, [location.pathname]);

    const isTab = TAB_PATHS.includes(location.pathname.replace(/\/$/, ''));
    const isActive = (href) =>
        location.pathname === href || (href !== '/executive/dashboard' && location.pathname.startsWith(`${href}/`));

    const handleLogout = async () => {
        try {
            const { removeDeviceTokenOnLogout } = await import('../../../hooks/usePushNotifications');
            await removeDeviceTokenOnLogout();
        } catch (_) { /* no push token */ }
        removeToken();
        localStorage.removeItem('user');
        navigate('/executive/login');
    };

    return (
        <div className="flex h-screen overflow-hidden bg-white font-sans text-[#1E1529]">
            {/* Desktop sidebar */}
            <aside className="hidden w-64 shrink-0 flex-col border-r border-[#F0E6F6] bg-white md:flex">
                <div className="px-6 pb-4 pt-7">
                    <p className="text-lg font-bold leading-none text-[#1E1529]">Measurement</p>
                    <p className="mt-1 text-xs font-semibold text-[#6A2A8C]">Executive App</p>
                </div>
                <nav className="flex-1 space-y-1 px-3">
                    {NAVIGATION.map((item) => {
                        const active = isActive(item.href);
                        return (
                            <Link
                                key={item.name}
                                to={item.href}
                                className={`flex items-center gap-3 rounded-xl px-3.5 py-3 text-[15px] font-semibold transition-colors ${active ? 'bg-[#6A2A8C] text-white' : 'text-[#4B3A57] hover:bg-[#F5EEF9]'}`}
                            >
                                <item.icon size={18} strokeWidth={active ? 2.4 : 2} />
                                {item.name}
                            </Link>
                        );
                    })}
                </nav>
                <button
                    type="button"
                    onClick={handleLogout}
                    className="m-3 flex items-center gap-3 rounded-xl px-3.5 py-3 text-[15px] font-semibold text-rose-600 hover:bg-rose-50"
                >
                    <LogOut size={18} /> Logout
                </button>
            </aside>

            {/* Main */}
            <div className="relative flex w-0 flex-1 flex-col overflow-hidden">
                <NewMeasurementRequestAlert />

                <main ref={mainRef} className="relative flex-1 overflow-y-auto md:px-8 md:py-6">
                    <Outlet />
                </main>

                {/* Mobile bottom navigation */}
                {isTab && (
                    <nav className="absolute inset-x-0 bottom-0 z-50 flex items-stretch justify-around border-t border-[#F0E6F6] bg-white px-1 pb-[max(env(safe-area-inset-bottom),6px)] pt-1.5 shadow-[0_-8px_24px_-16px_rgba(74,26,99,0.35)] md:hidden">
                        {NAVIGATION.map((item) => {
                            const active = isActive(item.href);
                            return (
                                <Link key={item.name} to={item.href} className="flex min-w-[58px] flex-col items-center gap-0.5 py-0.5">
                                    <span className={`flex h-8 w-10 items-center justify-center rounded-xl transition-colors ${active ? 'bg-[#6A2A8C] text-white' : 'text-gray-500'}`}>
                                        <item.icon size={19} strokeWidth={active ? 2.3 : 1.9} />
                                    </span>
                                    <span className={`text-[12px] font-semibold ${active ? 'text-[#6A2A8C]' : 'text-gray-500'}`}>{item.name}</span>
                                </Link>
                            );
                        })}
                    </nav>
                )}
            </div>
        </div>
    );
};

const MeasurementExecutiveLayout = () => (
    <MeasurementAuthProvider>
        <LayoutContent />
    </MeasurementAuthProvider>
);

export default MeasurementExecutiveLayout;
