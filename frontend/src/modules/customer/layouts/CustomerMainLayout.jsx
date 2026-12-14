import React from 'react';
import { Link, useLocation, Outlet } from 'react-router-dom';
import { Shirt, ShoppingBag, ClipboardList, User, Search, MapPin, ChevronDown } from 'lucide-react';
import useCartStore from '../../../store/cartStore';
import useAuthStore from '../../../store/authStore';
import useLocationStore from '../../../store/locationStore';
import useBrandingStore from '../../../store/brandingStore';
import { useApplyPartnerTheme } from '../../../shared/utils/partnerTheme';
import '../../../shared/styles/customerDark.css';

const CustomerMainLayout = () => {
    const location = useLocation();
    const cartCount = useCartStore(state => state.getTotalItems());
    const user = useAuthStore(state => state.user);
    const { address: deliveryAddress } = useLocationStore();
    const { appName, logos } = useBrandingStore();
    useApplyPartnerTheme('customer', 'customer-dark'); // Profile → Appearance

    const navItems = [
        { to: '/user', icon: Shirt, label: 'Services' },
        { to: '/user/store', icon: ShoppingBag, label: 'Store' },
        { to: '/user/orders', icon: ClipboardList, label: 'Orders' },
        { to: '/user/profile', icon: User, label: 'Profile' },
    ];

    React.useEffect(() => {
        if (typeof window !== 'undefined') {
            window.scrollTo(0, 0);
        }
    }, [location.pathname]);

    return (
        <div className="min-h-screen bg-white flex flex-col font-sans">
            {/* Desktop Navbar - Only visible on md and up */}
            <header className="hidden md:block sticky top-0 z-[110] bg-white/80 backdrop-blur-2xl border-b border-gray-100/50 shadow-sm transition-all duration-300">
                <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between">
                    {/* Brand */}
                    <Link to="/user" className="flex items-center gap-3 group min-w-0">
                        <div className="w-11 h-11 bg-white rounded-2xl flex items-center justify-center shadow-sm overflow-hidden border border-primary/10 ring-1 ring-black/[0.03] group-hover:shadow-md transition-all shrink-0">
                            <img
                                src={logos.customer}
                                alt={appName}
                                className="w-[88%] h-[88%] object-contain"
                                onError={(e) => {
                                    e.currentTarget.src = '/sewzella_logo-removebg-preview.png';
                                }}
                            />
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-xl lg:text-2xl font-black text-primary leading-none tracking-tight truncate">
                                {appName}
                            </h1>
                            <p className="text-[11.5px] text-slate-500 font-semibold tracking-tight mt-1 truncate">
                                The Future of Tailoring
                            </p>
                        </div>
                    </Link>

                    {/* Location Selector - Desktop */}
                    <div className="hidden lg:flex items-center gap-3 px-4 py-2 bg-gray-50/50 rounded-2xl border border-gray-100/50 cursor-pointer hover:bg-white hover:shadow-sm transition-all group ml-4">
                        <div className="w-8 h-8 rounded-xl bg-white flex items-center justify-center text-[#843D9B] shadow-sm border border-gray-50 group-hover:scale-110 transition-transform">
                            <MapPin size={16} />
                        </div>
                        <div className="flex flex-col">
                            <span className="text-[10.5px] font-black text-gray-400 uppercase tracking-widest leading-none mb-0.5">Delivering To</span>
                            <div className="flex items-center gap-1">
                                <span className="text-xs font-bold text-gray-900 truncate max-w-[120px]">{deliveryAddress || 'Select Area'}</span>
                                <ChevronDown size={12} className="text-[#843D9B]" />
                            </div>
                        </div>
                    </div>

                    {/* Navigation Links */}
                    <nav className="hidden lg:flex items-center gap-1 ml-auto">
                        {navItems.map((item) => {
                            const isActive = item.to === '/user' ? location.pathname === '/user' : location.pathname.startsWith(item.to);
                            return (
                                <Link
                                    key={item.to}
                                    to={item.to}
                                    className={`px-5 py-2 rounded-full text-sm font-black uppercase tracking-widest transition-all ${
                                        isActive 
                                            ? 'bg-[#843D9B] text-white shadow-lg shadow-[#843D9B]/20' 
                                            : 'text-gray-500 hover:text-[#843D9B] hover:bg-indigo-50'
                                    }`}
                                >
                                    {item.label}
                                </Link>
                            );
                        })}
                    </nav>

                    {/* Right Actions */}
                    <div className="flex items-center gap-4">
                        <button className="p-2.5 bg-gray-50 rounded-2xl text-gray-400 border border-gray-100 hover:bg-[#843D9B]/10 hover:text-[#843D9B] transition-all relative">
                            <Search size={20} />
                        </button>
                        <Link to="/user/cart" className="p-2.5 bg-gray-50 rounded-2xl text-gray-400 border border-gray-100 hover:bg-[#843D9B]/10 hover:text-[#843D9B] transition-all relative">
                            <ShoppingBag size={20} />
                            {cartCount > 0 && (
                                <span className="absolute -top-1 -right-1 h-5 w-5 bg-[#843D9B] text-white text-[11.5px] font-black flex items-center justify-center rounded-full border-2 border-white shadow-md">
                                    {cartCount}
                                </span>
                            )}
                        </Link>
                        <Link to="/user/profile" className="flex items-center gap-3 pl-2 border-l border-gray-100 ml-2">
                            <div className="w-10 h-10 rounded-xl border-2 border-[#843D9B]/10 p-0.5 overflow-hidden shadow-sm hover:border-[#843D9B]/30 transition-all">
                                <img
                                    src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.name || 'User'}`}
                                    className="w-full h-full object-cover bg-gray-100 rounded-lg"
                                    alt="User"
                                />
                            </div>
                            <div className="hidden lg:block">
                                <p className="text-xs font-black text-gray-900 leading-none">{user?.name || 'Guest'}</p>
                                <p className="text-[11.5px] text-gray-400 font-bold mt-1 uppercase">Account</p>
                            </div>
                        </Link>
                    </div>
                </div>
            </header>

            {/* Main Content Area - Responsive Container */}
            <main className="flex-1 w-full max-w-[1400px] mx-auto md:px-6 lg:px-8">
                <Outlet />
            </main>
        </div>
    );
};

export default CustomerMainLayout;
