// Port of modules/customer/components/BottomNav.jsx
import { useNavigate, TAB_ROOTS } from '../../lib/nav';
import React, { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Home, Store, CalendarDays, ShoppingBag, User } from 'lucide-react-native';
import { Box, Txt, Btn, I, useTyping } from '../ui/primitives';

const isActiveFor = (to, path) => {
  if (to === '/user') {
    return path === '/user' || path === '/user/';
  }
  if (to === '/user/tailors') {
    return ['/user/tailor', '/user/checkout', '/user/services', '/user/what-we-offer', '/user/embellishments', '/user/embroidery'].some((p) => path.startsWith(p));
  }
  if (to === '/user/store') return path.startsWith('/user/store') || path.startsWith('/user/fabric');
  if (to === '/user/orders') {
    return path.startsWith('/user/orders') || path.startsWith('/user/alteration') || path.startsWith('/user/custom-design') || path.startsWith('/user/bulk-order');
  }
  if (to === '/user/profile') {
    return ['/user/profile', '/user/wallet', '/user/refer', '/user/coupons', '/user/language', '/user/notifications', '/user/payments', '/user/faq',
      '/user/support', '/user/activity', '/user/wishlist', '/user/reviews', '/user/membership', '/user/loyalty', '/user/legal'].some((p) => path.startsWith(p));
  }
  return path === to || path.startsWith(`${to}/`);
};

const NavItem = ({ to, icon, label }) => {
  const navigate = useNavigate();
  const path = usePathname();
  const router = useRouter();
  const isActive = isActiveFor(to, path);

  return (
    <Btn
      onPress={() => {
        if (path === to) return;
        if (!TAB_ROOTS.includes(to)) { navigate(to); return; } // Book Service is a normal screen, not a tab
        // On a tab root: switch tabs (screens stay mounted). Deeper in the stack: pop back to the tabs
        // instead of pushing another copy of the tab screen.
        if (TAB_ROOTS.includes(path) || !router.canDismiss()) router.navigate(to);
        else router.dismissTo(to);
      }}
      accessibilityLabel={label}
      className="relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 pb-1"
    >
      <I icon={icon} size={22} strokeWidth={isActive ? 2 : 1.6} color={isActive ? '#5A1A78' : '#2A1F33'} fill={isActive ? 'rgba(90,26,120,0.15)' : undefined} />
      <Txt className={`text-[11px] ${isActive ? 'font-semibold text-[#5A1A78]' : 'font-medium text-[#2A1F33]'}`} numberOfLines={1}>{label}</Txt>
      {isActive && <Box className="absolute bottom-0 h-[3px] w-7 rounded-full bg-[#5A1A78]" />}
    </Btn>
  );
};

// True while the on-screen keyboard is open.
const useKeyboardOpen = () => {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return open;
};

const BottomNav = () => {
  const insets = useSafeAreaInsets();
  // The footer stays pinned to the bottom of the screen: while typing it steps aside
  // instead of riding up on top of the keyboard.
  const keyboardOpen = useKeyboardOpen();
  const typing = useTyping(); // true the moment a field is focused, before the keyboard has finished opening
  if (keyboardOpen || typing) return null;
  return (
    <Box
      className="absolute bottom-0 left-0 right-0 z-50 rounded-t-[22px] border-t border-[#EFE6F4] bg-white px-1 shadow-[0_-6px_20px_-12px_rgba(42,15,56,0.3)]"
      style={{ paddingBottom: insets.bottom, elevation: 12 }}
    >
      <Box className="flex h-[62px] w-full items-stretch">
        <NavItem to="/user" icon={Home} label="Home" />
        <NavItem to="/user/store" icon={Store} label="Store" />
        <NavItem to="/user/tailors" icon={CalendarDays} label="Book Service" />
        <NavItem to="/user/orders" icon={ShoppingBag} label="Orders" />
        <NavItem to="/user/profile" icon={User} label="Profile" />
      </Box>
    </Box>
  );
};

export default BottomNav;
