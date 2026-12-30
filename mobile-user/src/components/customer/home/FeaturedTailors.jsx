// Port of modules/customer/components/home/FeaturedTailors.jsx
import React, { useEffect, useState } from 'react';
import { Heart, MapPin, Star, Store } from 'lucide-react-native';
import { useNavigate } from '../../../lib/nav';
import storage from '../../../lib/storage';
import useTailorStore from '../../../store/tailorStore';
import useLocationStore from '../../../store/locationStore';
import { useRequireAuth } from '../../../hooks/useRequireAuth';
import { getImageUrl } from '../../../utils/imageUrl';
import SafeImg from '../../common/SafeImg';
import { SectionHeader } from './PopularServices';
import { Box, Txt, Btn, I, Scroll } from '../../ui/primitives';

const FAV_KEY = 'favouriteTailors';
const NEARBY_KM = 25;

// Favourites are a per-device convenience, kept in local storage.
const readFavourites = () => {
  try {
    return new Set(JSON.parse(storage.getItem(FAV_KEY) || '[]'));
  } catch {
    return new Set();
  }
};

const TailorCard = ({ tailor, favourite, onToggleFavourite, onBook }) => {
  const name = tailor.shopName || tailor.user?.name || 'Tailor';
  const rating = Number(tailor.rating) || 0;
  const reviews = Number(tailor.totalReviews) || 0;
  const km = Number(tailor.distanceKm);
  const place = tailor.distance && Number.isFinite(km)
    ? (km < 1 ? 'Under 1 km' : `${km < 10 ? km.toFixed(1) : Math.round(km)} km away`)
    : tailor.location?.city || tailor.location?.address?.split(',')[0]?.trim() || 'Near you';
  const photo = tailor.user?.profileImage ? getImageUrl(tailor.user.profileImage) : '';

  return (
    <Box className="relative flex w-[128px] flex-col items-center rounded-[18px] bg-white px-2.5 pb-2.5 pt-3 shadow-[0_10px_26px_-18px_rgba(42,15,56,0.55)] ring-1 ring-[#F1ECF4]">
      <Box className="h-[62px] w-[62px] overflow-hidden rounded-full border-2 border-[#F3E9F8]">
        <SafeImg
          src={photo}
          resolve={false}
          className="h-[58px] w-[58px] object-cover"
          fallback={(
            <Box className="flex h-[58px] w-[58px] items-center justify-center bg-gradient-to-br from-[#843D9B] to-[#4A1560]">
              <Txt className="text-3xl font-semibold text-white">{name.trim().charAt(0).toUpperCase()}</Txt>
            </Box>
          )}
        />
      </Box>
      <Txt className="mt-2 w-full text-center text-[15px] font-semibold text-[#1A1523]" numberOfLines={1}>{name}</Txt>
      <Box className="mt-1 flex items-center gap-1">
        {reviews > 0 && rating > 0 ? (
          <>
            <I icon={Star} size={15} color="#F5A623" fill="#F5A623" />
            <Txt className="text-[14.5px] font-medium text-[#C77F00]">{rating.toFixed(1)}</Txt>
            <Txt className="text-[14.5px] text-gray-500">({reviews})</Txt>
          </>
        ) : (
          <Txt className="text-[14.5px] font-medium text-[#7B2D93]">New</Txt>
        )}
      </Box>
      <Box className="mt-0.5 flex w-full items-center justify-center gap-1">
        <I icon={MapPin} size={13} color="#374151" />
        <Txt className="text-[13px] text-gray-600" numberOfLines={1}>{place}</Txt>
      </Box>
      <Btn onPress={() => onBook(tailor._id)} accessibilityLabel={`Book ${name}`} className="mt-2 w-full rounded-full bg-gradient-to-r from-[#7B2D93] to-[#5A1A78] py-1.5">
        <Txt className="text-[14px] font-semibold text-white">Book Now</Txt>
      </Btn>
      <Btn
        onPress={() => onToggleFavourite(tailor._id)}
        accessibilityLabel={favourite ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
        hitSlop={8}
        className="absolute right-2.5 top-2.5 z-10"
      >
        <I icon={Heart} size={20} color="#7B2D93" fill={favourite ? '#7B2D93' : undefined} />
      </Btn>
    </Box>
  );
};

/** "Featured Tailors Near You": tailors around the selected location, best rated first. */
const FeaturedTailors = () => {
  const { tailors, fetchTailors, isLoading } = useTailorStore();
  const { coordinates } = useLocationStore();
  const { requireAuth } = useRequireAuth();
  const navigate = useNavigate();
  const [favourites, setFavourites] = useState(readFavourites);
  const lat = coordinates?.lat;
  const lng = coordinates?.lng;

  useEffect(() => {
    // Only tailors around the selected location (admin radius, else NEARBY_KM)
    const params = { strictRadius: true, nearbyKm: NEARBY_KM };
    if (lat && lng) {
      params.lat = lat;
      params.lng = lng;
    }
    fetchTailors(params);
  }, [fetchTailors, lat, lng]);

  const toggleFavourite = (id) => {
    setFavourites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      storage.setItem(FAV_KEY, JSON.stringify([...next]));
      return next;
    });
  };

  const book = (id) => {
    if (!requireAuth('Please login to book a tailor')) return;
    navigate(`/user/tailor/${id}`);
  };

  const list = (Array.isArray(tailors) ? tailors : [])
    .slice()
    .sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0) || (Number(b.totalReviews) || 0) - (Number(a.totalReviews) || 0))
    .slice(0, 10);
  const loading = isLoading && list.length === 0;

  return (
    <Box className="mt-6">
      <SectionHeader title="Featured Tailors Near You" to="/user/tailors" />
      {loading ? (
        <Box className="flex gap-3 overflow-hidden px-4 pb-2">
          {[0, 1, 2].map((i) => <Box key={i} className="h-[200px] w-[128px] shrink-0 rounded-[18px] bg-[#F3EEF6]" />)}
        </Box>
      ) : list.length === 0 ? (
        <Box className="mx-4 flex flex-col items-center rounded-[18px] bg-white px-6 py-7 ring-1 ring-[#F1ECF4]">
          <Box className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3E9F8]"><I icon={Store} size={22} color="#7B2D93" /></Box>
          <Txt className="mt-3 text-center text-[15.5px] font-semibold text-[#1A1523]">No tailors in this area yet</Txt>
          <Txt className="mt-1 text-center text-[13.5px] text-gray-500">Try changing your location, or browse all tailors.</Txt>
          <Btn onPress={() => navigate('/user/tailors')} className="mt-4 rounded-full bg-[#7B2D93] px-5 py-2">
            <Txt className="text-[13.5px] font-bold text-white">Browse tailors</Txt>
          </Btn>
        </Box>
      ) : (
        <Scroll horizontal contentClassName="flex gap-3 px-4 pb-4 pt-1">
          {list.map((t) => (
            <TailorCard key={t._id} tailor={t} favourite={favourites.has(t._id)} onToggleFavourite={toggleFavourite} onBook={book} />
          ))}
        </Scroll>
      )}
    </Box>
  );
};

export default FeaturedTailors;
