// Port of modules/customer/components/HomeHeader.jsx
import React, { useState } from 'react';
import { Bell, MapPin, ChevronDown, SlidersHorizontal, User } from 'lucide-react-native';
import { useNavigate } from '../../lib/nav';
import useLocationStore from '../../store/locationStore';
import useAuthStore from '../../store/authStore';
import { getImageUrl } from '../../utils/imageUrl';
import { DEFAULT_TAILOR_FILTERS, tailorFiltersToQuery } from '../../utils/tailorFilters';
import { useNotifications } from '../../context/NotificationContext';
import SafeImg from '../common/SafeImg';
import LocationModal from './LocationModal';
import AnimatedSearchBar from './AnimatedSearchBar';
import TailorFilterDrawer from './TailorFilterDrawer';
import { Box, Txt, Btn, I } from '../ui/primitives';

/** "Lal Chowk, Srinagar, Jammu and Kashmir 190001, India" → ["Lal Chowk", "Srinagar, J&K"] (no pincode/country). */
const splitLocation = (address) => {
  const parts = String(address || '')
    .split(',')
    .map((p) => p.replace(/[-\s]*\d{5,6}\b/g, '').trim())
    .filter((p) => p && !/^india$/i.test(p))
    .map((p) => p.replace(/^Jammu\s*(and|&)\s*Kashmir$/i, 'J&K'));
  if (!parts.length) return ['Select location', ''];
  return [parts[0], parts.slice(1, 3).join(', ')];
};

const ROUND = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white ring-1 ring-[#EFE6F4]';

/** Location, notification bell (unread count) and profile. Scrolls away with the page. */
export const HomeTopRow = () => {
  const navigate = useNavigate();
  const { unreadCount } = useNotifications();
  const [showLocationModal, setShowLocationModal] = useState(false);
  const { address: location } = useLocationStore();
  const user = useAuthStore((s) => s.user);
  const avatar = user?.profileImage && !String(user.profileImage).includes('default') ? getImageUrl(user.profileImage) : '';
  const [area, rest] = splitLocation(location);

  return (
    <Box className="bg-white px-4 pb-3 pt-3">
      <Box className="flex items-center justify-between gap-3">
        <Btn onPress={() => setShowLocationModal(true)} accessibilityLabel={`Location: ${location || 'Select location'}`} className="flex min-w-0 flex-1 flex-row items-center gap-2 text-left">
          <Box className={ROUND}><I icon={MapPin} size={19} color="#5A1A78" /></Box>
          <Box className="min-w-0 flex-1">
            <Box className="flex items-center gap-0.5">
              <Txt className="shrink text-[16.5px] font-bold leading-tight text-[#1A1523]" numberOfLines={1}>{area}</Txt>
              <I icon={ChevronDown} size={16} color="#5A1A78" />
            </Box>
            {rest ? <Txt className="text-[13px] text-gray-500" numberOfLines={1}>{rest}</Txt> : null}
          </Box>
        </Btn>

        <Box className="flex shrink-0 items-center gap-2">
          <Btn onPress={() => navigate('/user/inbox')} accessibilityLabel={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'} className={`relative ${ROUND}`}>
            <I icon={Bell} size={18} color="#5A1A78" />
            {unreadCount > 0 && (
              <Box className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-white bg-[#E5243B] px-0.5">
                <Txt className="text-[9.5px] font-bold text-white">{unreadCount > 9 ? '9+' : String(unreadCount)}</Txt>
              </Box>
            )}
          </Btn>
          <Btn onPress={() => navigate('/user/profile')} accessibilityLabel="Profile" className={`overflow-hidden ${ROUND}`}>
            <SafeImg src={avatar} resolve={false} className="h-10 w-10 rounded-full object-cover" fallback={<I icon={User} size={19} color="#5A1A78" />} />
          </Btn>
        </Box>
      </Box>
      <LocationModal isOpen={showLocationModal} onClose={() => setShowLocationModal(false)} />
    </Box>
  );
};

/** Search with the tailor filter button. Stays pinned while the page scrolls. */
export const HomeSearchRow = () => {
  const navigate = useNavigate();
  const [showFilters, setShowFilters] = useState(false);
  // Apply in the drawer → open the tailor list with those filters in the URL.
  const applyFilters = (filters) => {
    const query = tailorFiltersToQuery(filters);
    navigate(`/user/tailors${query ? `?${query}` : ''}`);
  };
  return (
    <Box className="z-30 bg-white px-4 pb-3 pt-1">
      <Box className="flex h-[54px] items-center rounded-full bg-white pr-2 shadow-[0_10px_24px_-16px_rgba(74,21,96,0.5)] ring-1 ring-[#EEE4F3]">
        <Box className="h-full min-w-0 flex-1"><AnimatedSearchBar className="h-full w-full" hideBackground /></Box>
        <Box className="mx-1 h-6 w-px bg-[#EEE4F3]" />
        <Btn onPress={() => setShowFilters(true)} accessibilityLabel="Filters" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full">
          <I icon={SlidersHorizontal} size={20} color="#7B2D93" />
        </Btn>
      </Box>
      <TailorFilterDrawer isOpen={showFilters} onClose={() => setShowFilters(false)} filters={DEFAULT_TAILOR_FILTERS} setFilters={applyFilters} />
    </Box>
  );
};
