import React, { useEffect, useState } from 'react';
import {
    ShoppingBag, MapPin, Ruler, LogOut, Wallet, Star,
    Settings, ChevronRight, Share2, MessageSquare, FileText, Shield, Ticket, Bell, Globe, Package, Trash2, AlertTriangle, Crown, Map, Moon
} from 'lucide-react';
import { useNavigate, Link } from 'react-router-dom';
import { Sheet } from '../../../shared/components/PartnerUI';
import { toast } from 'react-hot-toast';
import useAuthStore from '../../../store/authStore';
import BottomNav from '../components/BottomNav';
import ProfileHeader from '../components/profile/ProfileHeader';
import MenuOption from '../components/profile/MenuOption';
import useUserStore from '../../../store/userStore';
import api from '../../../utils/api';
import useBrandingStore from '../../../store/brandingStore';
import { formatOrderItemsTitle, getItemImage } from '../../../utils/orderItems';
import { getImageUrl } from '../../../utils/imageUrl';
import SafeImg from '../../../components/Common/SafeImg';
import PartnerThemePicker from '../../../shared/components/PartnerThemePicker';
import { THEME_OPTIONS, usePartnerTheme } from '../../../shared/utils/partnerTheme';

const LegalLinks = () => {
    const [docs, setDocs] = useState([]);
    useEffect(() => {
        const fetchDocs = async () => {
            try {
                const res = await api.get('/cms/content?type=legal');
                if (res.data.success) setDocs(res.data.data);
            } catch (err) {
                if (err?.name !== 'CanceledError' && err?.code !== 'ERR_CANCELED') {
                    console.error(err);
                }
            }
        };
        fetchDocs();
    }, []);

    if (docs.length === 0) return null;

    return (
        <div className="mb-6">
            <h3 className="text-[12.5px] font-bold text-gray-400 uppercase tracking-widest mb-3 ml-1">Legal & Policies</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {docs.map((doc) => (
                    <MenuOption
                        key={doc._id}
                        icon={Shield}
                        label={doc.title}
                        subLabel={`Official ${doc.title} document`}
                        to={`/user/legal/${doc.slug}`}
                    />
                ))}
            </div>
        </div>
    );
};

const FINISHED_STATUSES = ['delivered', 'product-delivered', 'order-completed', 'cancelled', 'failed-delivery', 'returned'];

const ProfilePage = () => {
    const navigate = useNavigate();
    const logout = useAuthStore(state => state.logout);
    const authUser = useAuthStore(state => state.user);
    const profile = useUserStore(state => state.profile);
    const fetchProfile = useUserStore(state => state.fetchProfile);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [deleteConfirmText, setDeleteConfirmText] = useState('');
    const [isDeleting, setIsDeleting] = useState(false);
    const [showTheme, setShowTheme] = useState(false);
    const theme = usePartnerTheme('customer');
    const themeLabel = THEME_OPTIONS.find((o) => o.value === theme)?.label || 'Light';
    const appName = useBrandingStore(state => state.appName);
    
    const [activeOrder, setActiveOrder] = useState(null);
    const [savedProfiles, setSavedProfiles] = useState([]);

    useEffect(() => {
        const token = localStorage.getItem('token');
        if (!token && !authUser) return;

        fetchProfile();
        
        let isMounted = true;

        // Fetch active order
        const fetchActiveOrder = async () => {
            try {
                const res = await api.get('/orders/my-orders');
                if (isMounted && res.data?.success && res.data?.data) {
                    const active = res.data.data.find(o => !FINISHED_STATUSES.includes(String(o.status || '').toLowerCase()));
                    setActiveOrder(active || null);
                }
            } catch (e) {
                // Ignore silent failure
            }
        };
        
        // Fetch saved measurements
        const fetchMeasurements = async () => {
            try {
                const res = await api.get('/measurements');
                if (isMounted && res.data?.success && res.data?.data) {
                    setSavedProfiles(res.data.data.slice(0, 5)); // show up to 5
                }
            } catch (e) {
                // Ignore silent failure
            }
        };
        
        fetchActiveOrder();
        fetchMeasurements();

        return () => {
            isMounted = false;
        };
    }, [fetchProfile, authUser]);

    const handleLogout = async () => {
        if (window.confirm("Are you sure you want to logout?")) {
            await logout();
            window.location.href = '/user/login';
        }
    };

    const handleDeleteAccount = async () => {
        if (deleteConfirmText !== 'DELETE') return;
        setIsDeleting(true);
        try {
            await api.delete('/auth/delete-account');
            await logout();
            navigate('/user/login');
        } catch (err) {
            alert(err.response?.data?.message || 'Failed to delete account');
        } finally {
            setIsDeleting(false);
            setShowDeleteModal(false);
            setDeleteConfirmText('');
        }
    };

    const storedUser = React.useMemo(() => {
        try {
            const stored = localStorage.getItem('user');
            return stored ? JSON.parse(stored) : null;
        } catch {
            return null;
        }
    }, []);

    const displayUser = React.useMemo(() => {
        const merged = {
            ...(storedUser || {}),
            ...(authUser || {}),
            ...(profile || {})
        };
        const rawImg = merged.profileImage || merged.user?.profileImage || merged.profile?.profileImage || authUser?.profileImage || authUser?.user?.profileImage || storedUser?.profileImage || null;
        return {
            ...merged,
            name: merged.name || merged.user?.name || 'Customer',
            email: merged.email || merged.user?.email || '',
            phone: merged.phone || merged.phoneNumber || merged.user?.phoneNumber || '',
            profileImage: typeof rawImg === 'string' ? rawImg : null
        };
    }, [profile, authUser, storedUser]);

    return (
        <div className="min-h-screen bg-white pb-24 font-sans text-gray-900 w-full flex flex-col items-center overflow-x-hidden">
            {/* 1. Header & Stats */}
            <ProfileHeader user={displayUser} stats={profile?.stats} />

            <div className="w-full max-w-[412px] px-4 pt-12 animate-in fade-in slide-in-from-bottom-4 duration-500">

                {/* Current Order (Conditionally Rendered if active) */}
                {activeOrder && (
                    <div className="mb-6 bg-white rounded-2xl p-4 shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-gray-100 flex items-center justify-between gap-3 relative overflow-hidden">
                        <div className="w-14 h-14 bg-gray-100 rounded-xl shrink-0 overflow-hidden relative">
                            <SafeImg
                                src={getImageUrl(getItemImage(activeOrder.items?.[0]))}
                                resolve={false}
                                alt="Order"
                                className="w-full h-full object-cover"
                                fallback={
                                    <div className="w-full h-full flex items-center justify-center text-gray-300">
                                        <Package size={24} />
                                    </div>
                                }
                            />
                            {(activeOrder.items?.length || 0) > 1 && (
                                <span className="absolute bottom-0 right-0 bg-primary text-white text-[9.5px] font-black px-1 rounded-tl">
                                    {activeOrder.items.length}
                                </span>
                            )}
                        </div>
                        <div className="flex-1 min-w-0">
                            <span className="text-[10.5px] text-gray-400 font-bold uppercase tracking-wider mb-0.5 block">Current Order</span>
                            <h4 className="text-[14.5px] font-bold text-gray-900 truncate mb-1">
                                {formatOrderItemsTitle(activeOrder.items, {
                                    fallback: `Order #${activeOrder.orderId?.slice(-6) || ''}`,
                                })}
                            </h4>
                            <div className="flex items-center gap-1.5">
                                <div className="w-4 h-4 bg-primary/10 rounded flex items-center justify-center">
                                    <div className="w-1.5 h-1.5 bg-primary rounded-full animate-pulse" />
                                </div>
                                <span className="text-[11.5px] font-bold text-primary">{String(activeOrder.status || 'processing').replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase())}</span>
                            </div>
                        </div>
                        <div className="shrink-0 flex flex-col items-end">
                            {activeOrder.expectedDeliveryDate && (
                                <>
                                    <span className="text-[9.5px] text-gray-400 font-bold mb-1 uppercase tracking-wider">ETA</span>
                                    <span className="text-[11.5px] font-bold text-gray-700 mb-2">
                                        {new Date(activeOrder.expectedDeliveryDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                                    </span>
                                </>
                            )}
                            <Link to={`/user/orders/${activeOrder._id}/track`} className="bg-primary hover:bg-primary-dark text-white px-3 py-1.5 rounded-lg text-[11.5px] font-bold flex items-center gap-1 transition-colors">
                                <MapPin size={10} /> Track Order
                            </Link>
                        </div>
                    </div>
                )}

                {/* Account Management */}
                <div className="mb-6">
                    <h3 className="text-[12.5px] font-bold text-gray-400 uppercase tracking-widest mb-3 ml-1">Account Management</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <MenuOption
                            icon={ShoppingBag}
                            label="My Orders"
                            subLabel="Track, cancel, reorder"
                            to="/user/orders"
                        />
                        <MenuOption
                            icon={MapPin}
                            label="Saved Addresses"
                            subLabel="Manage delivery"
                            to="/user/profile/addresses"
                        />
                        <MenuOption
                            icon={Ruler}
                            label="My Measurements"
                            subLabel="Saved body profiles"
                            to="/user/profile/measurements"
                        />
                        <MenuOption
                            icon={Crown}
                            label="Bridal Bookings"
                            subLabel="Wedding outfit requests"
                            to="/user/bridal/bookings"
                        />
                        <MenuOption
                            icon={Ruler}
                            label="Executive Home Visits"
                            subLabel="Call a measurement expert home"
                            to="/user/executive-visit"
                        />
                        <MenuOption
                            icon={Package}
                            label="Bulk Inquiries"
                            subLabel="Wholesale & corporate"
                            to="/user/bulk-orders"
                        />
                    </div>
                </div>



                {/* Rewards & Benefits Section (Horizontal Scroll) */}
                <div className="mb-6">
                    <h3 className="text-[12.5px] font-bold text-gray-400 uppercase tracking-widest mb-3 ml-1">Rewards & Benefits</h3>
                    <div className="flex overflow-x-auto gap-3 pb-2 -mx-4 px-4 custom-scrollbar hide-scroll-indicator scroll-smooth">
                        <MenuOption
                            layout="vertical"
                            icon={Star}
                            color="text-[#843D9B]"
                            label="Loyalty Points"
                            subLabel={`${displayUser.loyaltyPoints || 0} Points`}
                            to="/user/loyalty"
                        />
                        {profile?.customerMembershipEnabled !== false && (
                            <MenuOption
                                layout="vertical"
                                icon={Crown}
                                color="text-orange-500"
                                label="Membership"
                                subLabel={profile?.membership?.isActive ? profile.membership.plan?.name : "VIP Club"}
                                to="/user/membership"
                            />
                        )}
                        <MenuOption
                            layout="vertical"
                            icon={Wallet}
                            color="text-indigo-600"
                            label="Wallet"
                            subLabel={`₹${profile?.walletBalance || '0.00'}`}
                            to="/user/wallet"
                        />
                        <MenuOption
                            layout="vertical"
                            icon={Ticket}
                            color="text-[#843D9B]"
                            label="Coupons"
                            subLabel="5 Available"
                            to="/user/coupons"
                        />
                        <MenuOption
                            layout="vertical"
                            icon={Share2}
                            color="text-pink-500"
                            label="Refer & Earn"
                            subLabel="Earn Rewards"
                            extra={<span className="absolute -top-2 -right-2 bg-pink-500 text-[9.5px] font-black px-2 py-0.5 rounded-full text-white shadow-sm transform rotate-12 animate-pulse">NEW</span>}
                            to="/user/refer"
                        />
                    </div>
                </div>

                {/* Membership Banner (Only if enabled by Admin) */}
                {profile?.customerMembershipEnabled !== false && (() => {
                    const activeMembership = profile?.membership;
                    const hasActive = activeMembership?.isActive && activeMembership?.plan;
                    const planName = hasActive ? activeMembership.plan.name : 'Sewzella Club';
                    const daysRemaining = activeMembership?.daysRemaining ?? 0;

                    return (
                        <div
                            className={`mb-6 rounded-2xl p-4 text-white shadow-xl flex items-center justify-between group cursor-pointer relative overflow-hidden transition-all ${
                                hasActive
                                    ? 'bg-gradient-to-r from-[#200c3b] via-[#3d115e] to-[#7B1FA2] border border-purple-400/30'
                                    : 'bg-[#25103E]'
                            }`}
                            onClick={() => navigate('/user/membership')}
                        >
                            {/* Background glow */}
                            <div className="absolute right-0 top-0 w-32 h-32 bg-purple-500/20 blur-[50px] rounded-full pointer-events-none"></div>
                            <div className="flex items-start gap-4 relative z-10">
                                <div className="w-12 h-12 flex items-center justify-center shrink-0 text-[#FFB800]">
                                    <Crown size={32} strokeWidth={1.5} />
                                </div>
                                <div>
                                    <div className="flex items-center gap-2 mb-0.5">
                                        <h4 className="text-sm font-bold tracking-tight">{planName}</h4>
                                        {hasActive ? (
                                            <span className="text-[9.5px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-emerald-400/20 text-emerald-300 border border-emerald-400/30">
                                                Active · {daysRemaining}d
                                            </span>
                                        ) : (
                                            <span className="text-[9.5px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30">
                                                VIP Club
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-[10.5px] text-gray-300 font-medium leading-relaxed max-w-[200px]">
                                        {hasActive
                                            ? 'Enjoying FREE Delivery, Special Discounts & Priority Support'
                                            : 'Get FREE Pickup, Stitching Discounts & VIP Priority matching'}
                                    </p>
                                </div>
                            </div>
                            <button className="shrink-0 bg-white text-[#25103E] px-3 py-1.5 rounded-lg text-[11.5px] font-bold flex items-center gap-1 group-hover:bg-gray-100 transition-colors z-10">
                                {hasActive ? 'Manage VIP' : 'Explore Club'} <ChevronRight size={12} />
                            </button>
                        </div>
                    );
                })()}

                {/* Settings Section */}
                <div className="mb-6">
                    <h3 className="text-[12.5px] font-bold text-gray-400 uppercase tracking-widest mb-3 ml-1">Settings & Support</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <MenuOption
                            icon={Globe}
                            label="Language"
                            subLabel="English"
                            to="/user/language"
                        />
                        <MenuOption
                            icon={Moon}
                            label="Appearance"
                            subLabel={`${themeLabel} mode`.replace('System default mode', 'System default')}
                            onClick={() => setShowTheme(true)}
                        />
                        <MenuOption
                            icon={Bell}
                            label="Notifications"
                            subLabel="Manage preferences"
                            to="/user/notifications"
                        />
                        <MenuOption
                            icon={Wallet}
                            label="Payment Methods"
                            subLabel="UPI, Cards, Wallets"
                            to="/user/payments"
                        />
                        <MenuOption
                            icon={MessageSquare}
                            label="Support"
                            subLabel="Help center & chat"
                            to="/user/support"
                        />
                        <MenuOption
                            icon={Map} // Placeholder for FAQ icon
                            label="Help & FAQs"
                            subLabel="Find answers quickly"
                            to="/user/faq"
                        />
                    </div>
                </div>

                <LegalLinks />

                {/* Test Push & Logout */}
                <div className="mt-8 mb-4 space-y-2">
                    <button
                        onClick={async () => {
                            try {
                                const { testPushToThisDevice } = await import('../../../hooks/usePushNotifications');
                                const res = await testPushToThisDevice();
                                toast.success(res?.message || 'Test push notification sent!', { position: 'bottom-center' });
                            } catch (err) {
                                toast.error('Failed to send test push: ' + (err.response?.data?.message || err.message), { position: 'bottom-center' });
                            }
                        }}
                        className="w-full flex items-center justify-between p-3.5 bg-indigo-50/50 rounded-2xl border border-indigo-100 hover:bg-indigo-50 transition-all group"
                    >
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 transition-transform group-hover:scale-105">
                                <Bell size={18} />
                            </div>
                            <div className="text-left">
                                <h4 className="text-xs font-bold text-indigo-900">Test Push Notification</h4>
                                <p className="text-[11.5px] text-indigo-500 mt-0.5">Send a test alert to this device</p>
                            </div>
                        </div>
                        <ChevronRight size={16} className="text-indigo-300" />
                    </button>
                    <button
                        onClick={handleLogout}
                        className="w-full flex items-center justify-between p-3.5 bg-red-50/50 rounded-2xl border border-red-100 hover:bg-red-50 transition-all group"
                    >
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center text-red-600 transition-transform group-hover:scale-105">
                                <LogOut size={18} />
                            </div>
                            <div className="text-left">
                                <h4 className="text-xs font-bold text-red-700">Logout Account</h4>
                                <p className="text-[11.5px] text-red-500 mt-0.5">Sign out from this device</p>
                            </div>
                        </div>
                        <ChevronRight size={16} className="text-red-300" />
                    </button>
                </div>

                <div className="mt-2 mb-8">
                    <button
                        onClick={() => setShowDeleteModal(true)}
                        className="w-full py-3 rounded-2xl border border-red-100 text-red-500 text-xs font-bold hover:bg-red-50 transition-colors"
                    >
                        Delete Account
                    </button>
                </div>

                <p className="text-center text-[10.5px] font-bold text-gray-400 pb-6 uppercase tracking-widest opacity-60">
                    {appName} • Version 1.0.0
                </p>

            {/* Appearance */}
            <Sheet open={showTheme} onClose={() => setShowTheme(false)} icon={Moon} title="Appearance" subtitle="Choose how the app looks">
                <PartnerThemePicker app="customer" />
            </Sheet>

            {/* Delete Account */}
            <Sheet
                open={showDeleteModal}
                onClose={() => { setShowDeleteModal(false); setDeleteConfirmText(''); }}
                icon={AlertTriangle}
                title="Delete Account?"
                subtitle="This cannot be undone"
                footer={
                    <div className="flex gap-3">
                        <button
                            onClick={() => { setShowDeleteModal(false); setDeleteConfirmText(''); }}
                            className="h-[52px] flex-1 rounded-2xl bg-[#F5F1F8] text-[16px] font-semibold text-[#4B3A57]"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={handleDeleteAccount}
                            disabled={deleteConfirmText !== 'DELETE' || isDeleting}
                            className="h-[52px] flex-1 rounded-2xl bg-red-600 text-[16px] font-semibold text-white disabled:opacity-40"
                        >
                            {isDeleting ? 'Deleting...' : 'Delete'}
                        </button>
                    </div>
                }
            >
                <p className="text-sm leading-relaxed text-gray-500">This action is <span className="font-bold text-red-600">permanent</span>. All your data, orders, and measurements will be lost forever.</p>
                <label className="mb-1.5 mt-5 block text-[13px] font-semibold text-gray-600">Type DELETE to confirm</label>
                <input
                    type="text"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder="DELETE"
                    className="w-full rounded-2xl border border-gray-200 px-4 py-3.5 text-center text-sm font-bold tracking-widest focus:border-red-400 focus:outline-none focus:ring-2 focus:ring-red-100"
                />
            </Sheet>
            </div>

            <BottomNav />
        </div>
    );
};

export default ProfilePage;
