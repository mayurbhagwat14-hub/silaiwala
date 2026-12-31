// Port of modules/customer/pages/TailorListing.jsx
import React, { useState, useEffect } from 'react';
import { ArrowLeft, Search, SlidersHorizontal, Star, MapPin, MapPinned, BadgeCheck, ArrowRight, ArrowDown, ArrowUp, Sparkles, X, Store, Heart } from 'lucide-react-native';
import { useNavigate, useLocation } from '../lib/nav';
import api from '../lib/api';
import useLocationStore from '../store/locationStore';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { DEFAULT_TAILOR_FILTERS, tailorFiltersFromQuery } from '../utils/tailorFilters';
import { safeBack } from '../utils/navigation';
import Screen from '../components/common/Screen';
import SafeImage from '../components/common/SafeImage';
import TailorFilterDrawer from '../components/customer/TailorFilterDrawer';
import LocationModal from '../components/customer/LocationModal';
import BottomNav from '../components/customer/BottomNav';
import PopularServices from '../components/customer/home/PopularServices';
import { Box, Txt, Btn, I, Input, Scroll } from '../components/ui/primitives';

// Quick sort chips under the search bar; they set the same `sortBy` the filter drawer uses.
const SORT_CHIPS = [
  { value: 'priority', label: 'Recommended' },
  { value: 'rating', label: 'Top Rated', icon: Star },
  { value: 'distance', label: 'Nearby', icon: MapPin },
  { value: 'price_low', label: 'Price: Low', icon: ArrowDown },
  { value: 'price_high', label: 'Price: High', icon: ArrowUp },
];

// Tailor-entered tags arrive as "kurta" or "SUITS" — show them consistently.
const titleCase = (str) => String(str).trim().toLowerCase().replace(/(^|[\s/&(-])([a-z])/g, (m, p, c) => p + c.toUpperCase());

const CARD = 'flex w-full flex-row gap-3 rounded-[18px] bg-white p-2.5 shadow-[0_6px_20px_-14px_rgba(42,15,56,0.35)] ring-1 ring-[#EFE8F4]';

const CardSkeleton = () => (
  <Box className={CARD}>
    <Box className="h-[104px] w-[112px] shrink-0 rounded-[14px] bg-[#F3EEF6]" />
    <Box className="flex-1 space-y-2 py-1.5">
      <Box className="h-4 w-2/3 rounded-full bg-[#F3EEF6]" />
      <Box className="h-3 w-1/2 rounded-full bg-[#F3EEF6]" />
      <Box className="h-3 w-3/4 rounded-full bg-[#F3EEF6]" />
      <Box className="h-6 w-full rounded-full bg-[#F3EEF6]" />
    </Box>
  </Box>
);

/** One tailor, list style: shop photo with rating on it, name + verified, distance / city / availability,
 *  a one-line about, speciality tags and a "View Shop" button. All values come from the tailor's profile. */
const TailorCard = ({ tailor, onOpen }) => {
  const name = tailor.shopName || tailor.user?.name || 'Tailor Partner';
  const rating = Number(tailor.rating) || 0;
  const reviews = Number(tailor.totalReviews) || 0;
  const hasReviews = rating > 0 && reviews > 0;
  const tags = (tailor.specializations || []).map((s) => String(s).trim()).filter(Boolean).slice(0, 3);
  const distance = tailor.distance ? String(tailor.distance).replace(/\s*away/i, '') : '';
  const city = tailor.location?.city ? titleCase(tailor.location.city) : '';
  const about = String(tailor.bio || '').trim() || 'Custom stitching & alterations';

  return (
    <Btn onPress={() => onOpen(tailor._id)} accessibilityLabel={name} className={`${CARD} text-left`}>
      <Box className="relative h-[108px] w-[112px] shrink-0 overflow-hidden rounded-[14px] bg-[#F6EEFA]">
        <SafeImage src={tailor.user?.profileImage} alt={name} className="h-full w-full object-cover" />
        <Box className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-full bg-white/95 px-2 py-[3px]">
          <I icon={hasReviews ? Star : Sparkles} size={10} color={hasReviews ? '#F5A623' : '#6A2385'} fill={hasReviews ? '#F5A623' : undefined} />
          <Txt className="text-[12px] font-bold text-[#1A1523]">{hasReviews ? rating.toFixed(1) : 'New'}</Txt>
          {hasReviews && <Txt className="text-[12px] font-medium text-gray-500">({reviews})</Txt>}
        </Box>
      </Box>

      <Box className="flex min-w-0 flex-1 flex-col py-0.5 pr-0.5">
        <Box className="flex min-w-0 items-center gap-1">
          <Txt className="shrink font-jakarta text-[16.5px] font-bold leading-tight text-[#1A1523]" numberOfLines={1}>{name}</Txt>
          <I icon={BadgeCheck} size={16} color="#fff" fill="#6A2385" />
        </Box>
        <Box className="mt-1 flex min-w-0 items-center gap-1">
          <I icon={MapPin} size={11.5} color="#6b7280" />
          <Txt className="shrink text-[13px] text-gray-500" numberOfLines={1}>{[distance || 'Near you', city].filter(Boolean).join(' · ')}</Txt>
          {tailor.isAvailable && <Txt className="shrink-0 text-[13px] text-gray-300">|</Txt>}
          {tailor.isAvailable && <Txt className="shrink-0 text-[13px] font-semibold text-emerald-600">Available</Txt>}
        </Box>
        <Txt className="mt-1 text-[13.5px] text-[#4B4453]" numberOfLines={1}>{about}</Txt>
        <Box className="mt-auto flex items-end justify-between gap-2 pt-2">
          <Box className="flex min-w-0 flex-1 flex-wrap gap-1 overflow-hidden" style={{ maxHeight: 25 }}>
            {tags.map((tag) => (
              <Txt key={tag} className="rounded-full bg-[#F3E9F8] px-2 py-[3px] text-[12px] font-semibold text-[#5A1A78]" numberOfLines={1}>{titleCase(tag)}</Txt>
            ))}
          </Box>
          <Box className="flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-[#7B2D93] to-[#5A1A78] py-1.5 pl-3 pr-2.5">
            <Txt className="text-[13px] font-semibold text-white">View Shop</Txt>
            <I icon={ArrowRight} size={13} color="#fff" />
          </Box>
        </Box>
      </Box>
    </Btn>
  );
};

const TailorListing = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { requireAuth } = useRequireAuth();
  const openTailor = (tailorId) => {
    if (!requireAuth('Please login to view tailor shop details')) return;
    navigate(`/user/tailor/${tailorId}`);
  };

  const [search, setSearch] = useState(() => {
    const params = new URLSearchParams(location.search);
    return params.get('search') || params.get('service') || '';
  });
  // The home-screen filter button opens this page with the filters in the URL.
  const [filters, setFilters] = useState(() => tailorFiltersFromQuery(location.search));
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [tailors, setTailors] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const { coordinates } = useLocationStore();

  useEffect(() => {
    let alive = true; // only the newest location/filter answer is shown
    const fetchTailors = async () => {
      setIsLoading(true);
      try {
        const response = await api.get('/customers/tailors', {
          params: {
            lat: coordinates?.lat,
            lng: coordinates?.lng,
            sortBy: filters.sortBy,
            rating: filters.rating,
            maxPrice: filters.maxPrice,
          },
        });
        if (alive && response.data.success) setTailors(response.data.data);
      } catch (error) {
        console.error('Error fetching tailors:', error);
      } finally {
        if (alive) setIsLoading(false);
      }
    };
    fetchTailors();
    return () => { alive = false; };
  }, [coordinates, filters]);

  const searchTerm = search.trim().toLowerCase();
  const matchingTailors = tailors.filter((t) =>
    (t.shopName || '').toLowerCase().includes(searchTerm)
    || (t.specializations || []).some((s) => s.toLowerCase().includes(searchTerm)));
  // "Nearby": nearest first (also done by the server; repeated here so it works with an older API).
  const kmOf = (t) => (Number.isFinite(Number(t.distanceKm)) && t.distanceKm !== null ? Number(t.distanceKm) : Number.MAX_VALUE);
  const filteredTailors = filters.sortBy === 'distance' ? [...matchingTailors].sort((a, b) => kmOf(a) - kmOf(b)) : matchingTailors;
  const hasExtraFilters = Boolean(filters.rating) || Number(filters.maxPrice) < DEFAULT_TAILOR_FILTERS.maxPrice;
  const showSkeleton = isLoading && tailors.length === 0;

  return (
    <Screen className="bg-white" bottom={false}>
      <TailorFilterDrawer isOpen={isFilterOpen} onClose={() => setIsFilterOpen(false)} filters={filters} setFilters={setFilters} />

      <Box className="bg-white px-4 pb-1.5 pt-4">
        <Box className="flex items-center gap-2">
          <Btn onPress={() => safeBack(navigate, '/user')} accessibilityLabel="Back" className="-ml-1.5 flex h-10 w-9 shrink-0 items-center justify-center">
            <I icon={ArrowLeft} size={23} strokeWidth={2.2} color="#1A1523" />
          </Btn>
          <Box className="min-w-0 flex-1">
            <Txt className="font-jakarta text-[23px] font-bold leading-tight text-[#1A1523]">Find Tailors</Txt>
            <Txt className="text-[13px] text-gray-500" numberOfLines={1}>Discover verified tailors &amp; boutiques near you</Txt>
          </Box>
          <Btn onPress={() => navigate('/user/wishlist')} accessibilityLabel="Wishlist" className="flex h-10 w-9 shrink-0 items-center justify-center">
            <I icon={Heart} size={22} color="#1A1523" />
          </Btn>
          <Btn onPress={() => setShowLocationModal(true)} accessibilityLabel="Change location" className="flex h-10 w-9 shrink-0 items-center justify-center">
            <I icon={MapPinned} size={22} color="#1A1523" />
          </Btn>
          <Box className="relative ml-0.5">
            <Btn onPress={() => setIsFilterOpen(true)} accessibilityLabel="Filters" className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-gradient-to-br from-[#8A3FA6] to-[#5A1A78]">
              <I icon={SlidersHorizontal} size={19} color="#fff" />
            </Btn>
            {(hasExtraFilters || filters.sortBy !== 'priority') && (
              <Box pointerEvents="none" className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-white bg-[#E5243B]" />
            )}
          </Box>
        </Box>

        <Box className="mt-3 flex h-12 items-center gap-2.5 rounded-2xl bg-white px-4 ring-1 ring-[#E4D6EC]">
          <I icon={Search} size={18} color="#6A2385" />
          <Input
            placeholder="Search by shop name, specialty, or service…"
            value={search}
            onChangeText={setSearch}
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-[#1A1523] placeholder:text-gray-500"
          />
          {search ? (
            <Btn onPress={() => setSearch('')} accessibilityLabel="Clear search" hitSlop={8}><I icon={X} size={16} color="#9ca3af" /></Btn>
          ) : null}
        </Box>

        <Scroll horizontal keyboardShouldPersistTaps="handled" className="-mx-4 mt-2" contentClassName="flex gap-2 px-4 py-1.5">
          {SORT_CHIPS.map((chip) => {
            const active = filters.sortBy === chip.value;
            return (
              <Btn
                key={chip.value}
                onPress={() => setFilters({ ...filters, sortBy: chip.value })}
                className={`flex h-9 shrink-0 flex-row items-center gap-1.5 rounded-full border px-3.5 ${active ? 'border-transparent bg-gradient-to-r from-[#7B2D93] to-[#5A1A78]' : 'border-[#E4D6EC] bg-white'}`}
              >
                {chip.icon && <I icon={chip.icon} size={14} color={active ? '#fff' : '#6A2385'} />}
                <Txt className={`text-[13.5px] font-semibold ${active ? 'text-white' : 'text-[#2A1F33]'}`}>{chip.label}</Txt>
              </Btn>
            );
          })}
        </Scroll>
      </Box>

      <LocationModal isOpen={showLocationModal} onClose={() => setShowLocationModal(false)} />

      <Scroll className="flex-1 bg-white" contentClassName="px-4 pb-28">
        {/* Services first: this is the "Book Service" tab. Hidden (not unmounted) while searching tailors. */}
        <Box className="-mx-4" style={{ display: searchTerm ? 'none' : 'flex' }}>
          <PopularServices title="Book a Service" className="mt-2" />
        </Box>
        <Txt className="mb-3 mt-2 text-[14px] text-gray-500">
          {showSkeleton ? 'Finding tailors near you…' : (
            <>
              <Txt className="font-semibold text-[#1A1523]">{String(filteredTailors.length)}</Txt>
              {` tailor${filteredTailors.length === 1 ? '' : 's'} found${searchTerm ? ` for "${search.trim()}"` : ''}`}
            </>
          )}
        </Txt>

        {showSkeleton ? (
          <Box className="space-y-3">{[0, 1, 2, 3].map((i) => <CardSkeleton key={i} />)}</Box>
        ) : filteredTailors.length > 0 ? (
          <Box className="space-y-3">{filteredTailors.map((tailor) => <TailorCard key={tailor._id} tailor={tailor} onOpen={openTailor} />)}</Box>
        ) : (
          <Box className="flex flex-col items-center rounded-[20px] bg-white px-6 py-10 ring-1 ring-[#F1ECF4]">
            <Box className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F3E9F8]">
              <I icon={searchTerm ? Search : Store} size={24} color="#6A2385" />
            </Box>
            <Txt className="mt-3 text-[16.5px] font-semibold text-[#1A1523]">No tailors found</Txt>
            <Txt className="mt-1 max-w-xs text-center text-[14px] leading-relaxed text-gray-500">
              {searchTerm
                ? `Nothing matches "${search.trim()}". Try "Bridal", "Suits" or "Blouse".`
                : 'Try removing a filter or changing your location.'}
            </Txt>
            {(searchTerm || hasExtraFilters) ? (
              <Btn
                onPress={() => { setSearch(''); setFilters({ ...filters, rating: '', maxPrice: DEFAULT_TAILOR_FILTERS.maxPrice }); }}
                className="mt-4 rounded-full bg-[#5A1A78] px-5 py-2"
              >
                <Txt className="text-[14px] font-semibold text-white">Clear search &amp; filters</Txt>
              </Btn>
            ) : null}
          </Box>
        )}
      </Scroll>

      {/* "Book Service" tab lives here, so keep the tab bar visible */}
      <BottomNav />
    </Screen>
  );
};

export default TailorListing;
