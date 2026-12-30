// Port of modules/customer/pages/TailorProfile.jsx (converted with scripts/web2rn.js, then reviewed)
import React, { useEffect, useRef, useState } from "react";
import { Linking, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Screen from '../components/common/Screen';
import { storage } from '../lib/storage';
import { shareLink, webUrl } from '../lib/share';
import { useParams, useNavigate } from '../lib/nav';
import { ArrowLeft, Star, MapPin, Heart, Share2, BadgeCheck, Navigation, CalendarDays, MessageCircle, Phone, LayoutGrid, Scissors, Image as ImageIcon, MessageSquareText, Info, Store, ShieldCheck, Truck, RefreshCw, Lock, ArrowRight, Users, Briefcase, Gem, Wand2, Layers, XCircle } from "lucide-react-native";
import { safeBack } from "../utils/navigation";
import useCheckoutStore from "../store/checkoutStore";
import useBrandingStore from "../store/brandingStore";
import useLocationStore from "../store/locationStore";
import api from "../lib/api";
import { getImageUrl } from "../utils/imageUrl";
import SafeImg from "../components/common/SafeImg";
import toast from '../lib/toast';
import { Box, Txt, Img, I, Btn, Scroll } from '../components/ui/primitives';
const FAV_KEY = 'favouriteTailors'; // shared with the home "Featured Tailors" hearts

const readFavourites = () => {
  try {
    return new Set(JSON.parse(storage.getItem(FAV_KEY) || '[]'));
  } catch {
    return new Set();
  }
};

// Tailor-entered tags arrive as "kurta" or "SUITS" — show them consistently.
const titleCase = str => String(str).trim().toLowerCase().replace(/(^|[\s/&(-])([a-z])/g, (m, p, c) => p + c.toUpperCase());
const kmBetween = (a, b) => {
  const R = 6371;
  const t = Math.PI / 180;
  const dLat = (b.lat - a.lat) * t;
  const dLng = (b.lng - a.lng) * t;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const timeAgo = date => {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return '1 day ago';
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months > 1 ? 's' : ''} ago`;
  return `${Math.floor(months / 12)} year${months >= 24 ? 's' : ''} ago`;
};
const realImage = src => src && src !== 'no-photo.jpg' ? getImageUrl(src) : '';

/** The tailor's / customer's own photo, or their initial on brand purple — never a stock photo. */
const Photo = ({
  src,
  name,
  className = '',
  initialClass = 'text-3xl'
}) => {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <Box className={`flex items-center justify-center bg-gradient-to-br from-[#843D9B] to-[#4A1560] ${className}`}>
                <Txt className={`font-semibold text-white ${initialClass}`}>{(name || 'T').trim().charAt(0).toUpperCase()}</Txt>
            </Box>;
  }
  return <Img src={src} alt={name || ''} onError={() => setFailed(true)} className={`object-cover ${className}`} />;
};
const Stars = ({
  value,
  size = 12
}) => <Box className="flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map(i => <I icon={Star} key={i} size={size} className={i <= Math.round(value) ? 'fill-[#F5A623] text-[#F5A623]' : 'fill-gray-200 text-gray-200'} />)}
    </Box>;

/** Section heading from the reference: purple outline icon, bold title, optional "View all →" action. */
const SectionHead = ({
  icon: Icon,
  title,
  action,
  onAction
}) => <Box className="mb-3 flex items-center gap-2.5">
        <I icon={Icon} size={22} strokeWidth={1.7} className="shrink-0 text-[#6A2385]" />
        <Txt className="min-w-0 flex-1 truncate text-[18.5px] font-bold text-[#1A1523]">{title}</Txt>
        {action && <Btn onPress={onAction} className="flex shrink-0 items-center gap-1 text-[14px] font-semibold text-[#6A2385]">
                {action} <I icon={ArrowRight} size={14} />
            </Btn>}
    </Box>;
const TABS = [{
  id: 'overview',
  label: 'Overview',
  icon: LayoutGrid
}, {
  id: 'services',
  label: 'Services',
  icon: Scissors
}, {
  id: 'portfolio',
  label: 'Portfolio',
  icon: ImageIcon
}, {
  id: 'reviews',
  label: 'Reviews',
  icon: MessageSquareText
}, {
  id: 'about',
  label: 'About',
  icon: Info
}];
const TailorProfile = () => {
  const insets = useSafeAreaInsets();
  // section offsets for the tab bar
  const scrollRef = useRef(null);
  const sectionY = useRef({});
  const tabsH = useRef(64);
  const mark = key => e => { sectionY.current[key] = e.nativeEvent.layout.y; };
  const {
    id
  } = useParams();
  const navigate = useNavigate();
  const setTailorInStore = useCheckoutStore(state => state.setTailor);
  const appName = useBrandingStore(s => s.appName) || 'Sewzella';
  const userCoords = useLocationStore(s => s.coordinates);
  const [tailor, setTailor] = useState(null);
  const [fabrics, setFabrics] = useState([]);
  const [samples, setSamples] = useState([]);
  const [services, setServices] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isFavorite, setIsFavorite] = useState(() => readFavourites().has(id));
  const [bioOpen, setBioOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [showAllServices, setShowAllServices] = useState(false);
  const [showAllReviews, setShowAllReviews] = useState(false);
  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      try {
        const [tailorRes, fabricsRes, samplesRes, servicesRes] = await Promise.all([api.get(`/tailors/${id}`), api.get(`/tailors/${id}/fabrics`), api.get(`/tailors/${id}/work-samples`), api.get(`/tailors/${id}/services`)]);
        const t = tailorRes.data.data;
        setTailor(t);
        setFabrics(fabricsRes.data.data || []);
        setSamples(samplesRes.data.data || []);
        setServices(servicesRes.data.data || []);
        setIsLoading(false);

        // Reviews can point at the tailor profile or the tailor's user id — load both, newest first
        const ids = [...new Set([t?._id, t?.user?._id || t?.user].filter(Boolean).map(String))];
        const lists = await Promise.all(ids.map(rid => api.get(`/reviews/Tailor/${rid}`).then(r => r.data.data || []).catch(() => [])));
        const seen = new Set();
        setReviews(lists.flat().filter(r => seen.has(r._id) ? false : seen.add(r._id)).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
      } catch (error) {
        if (error?.name === 'CanceledError' || error?.message === 'canceled' || error?.message?.includes('Cancelled')) {
          return;
        }
        console.error('Failed to fetch tailor data:', error);
        setIsLoading(false);
      }
    };
    fetchData();
  }, [id]);
  if (isLoading) {
    return <Screen className="bg-white" top={false}>
                <Box className="h-[190px] animate-pulse bg-[#EADCF2]" />
                <Box className="-mt-10 px-3">
                    <Box className="space-y-4 rounded-[22px] bg-white p-4 ring-1 ring-[#F1ECF4]">
                        <Box className="flex gap-4">
                            <Box className="h-24 w-24 animate-pulse rounded-full bg-[#F3EEF6]" />
                            <Box className="flex-1 space-y-2 pt-2">
                                <Box className="block h-5 w-2/3 animate-pulse rounded-full bg-[#F3EEF6]" />
                                <Box className="block h-3 w-1/2 animate-pulse rounded-full bg-[#F3EEF6]" />
                            </Box>
                        </Box>
                        <Box className="block h-12 animate-pulse rounded-2xl bg-[#F3EEF6]" />
                    </Box>
                </Box>
            </Screen>;
  }
  if (!tailor) {
    return <Screen className="bg-white"><Box className="flex flex-1 flex-col items-center justify-center p-6">
                <Txt className="text-lg font-semibold text-[#1A1523]">Tailor not found</Txt>
                <Btn onPress={() => safeBack(navigate, '/user/tailors')} className="mt-4 rounded-full bg-[#5A1A78] px-5 py-2 text-[14.5px] font-semibold text-white">Go back</Btn>
            </Box></Screen>;
  }
  const name = tailor.shopName || tailor.user?.name || 'Tailor Partner';
  const photo = realImage(tailor.user?.profileImage);
  const handleShare = () => shareLink({ title: name, text: `Check out ${name} on ${appName}!`, url: webUrl(`/user/tailor/${id}`) });
  const toggleFavourite = () => {
    const favs = readFavourites();
    if (favs.has(id)) favs.delete(id);else favs.add(id);
    try {
      storage.setItem(FAV_KEY, JSON.stringify([...favs]));
    } catch {
      /* storage unavailable — keep in memory only */
    }
    setIsFavorite(favs.has(id));
  };

  // ── Only real data below; anything the tailor hasn't filled in is simply not shown ──
  const isVerified = tailor.registrationStatus === 'verified' || tailor.isApproved === true;
  const reviewCount = reviews.length || Number(tailor.totalReviews) || 0;
  const rating = reviews.length ? reviews.reduce((s, r) => s + (Number(r.rating) || 0), 0) / reviews.length : Number(tailor.rating) || 0;
  const hasReviews = rating > 0 && reviewCount > 0;
  const experience = Number(tailor.experienceInYears) || 0;
  const ordersDone = Number(tailor.ordersCompleted) || 0;
  const specialities = (tailor.specializations || []).map(s => titleCase(s)).filter(Boolean);
  const bio = (tailor.bio || '').trim();
  const city = tailor.location?.city ? titleCase(tailor.location.city) : '';
  const address = tailor.location?.address || tailor.address || [tailor.location?.city, tailor.location?.state].filter(Boolean).join(', ');
  const pincode = tailor.location?.pincode || '';
  const phone = String(tailor.user?.phoneNumber || '').replace(/[^\d+]/g, '');
  const waNumber = phone.replace(/^\+/, '').length === 10 ? `91${phone.replace(/^\+/, '')}` : phone.replace(/^\+/, '');
  const [lng, lat] = Array.isArray(tailor.location?.coordinates) ? tailor.location.coordinates : [];
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
  const distanceKm = hasCoords && userCoords?.lat && userCoords?.lng ? kmBetween(userCoords, {
    lat,
    lng
  }) : null;
  const distanceText = distanceKm != null ? `${distanceKm < 10 ? distanceKm.toFixed(1) : Math.round(distanceKm)} km` : '';
  const mapQuery = hasCoords ? `${lat},${lng}` : encodeURIComponent(`${name} ${address}`);
  const directionsUrl = hasCoords ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}` : `https://www.google.com/maps/search/?api=1&query=${mapQuery}`;
  const portfolio = samples.map(s => ({
    id: s._id,
    title: s.title,
    image: realImage(s.image || s.images?.[0])
  })).filter(s => s.image);
  const bannerImage = portfolio[0]?.image || realImage(services.find(s => realImage(s.image))?.image) || '';
  const prices = services.map(s => Number(s.basePrice) || 0).filter(p => p > 0);
  const startsFrom = prices.length ? Math.min(...prices) : 0;
  const visibleServices = showAllServices ? services : services.slice(0, 5);
  const distribution = [5, 4, 3, 2, 1].map(star => {
    const count = reviews.filter(r => Math.round(Number(r.rating)) === star).length;
    return {
      star,
      pct: reviews.length ? Math.round(count / reviews.length * 100) : 0
    };
  });
  const visibleReviews = showAllReviews ? reviews : reviews.slice(0, 2);
  const aboutText = bio || [`${name} is a tailoring partner${city ? ` in ${city}` : ''} on ${appName}`, specialities.length ? `, specialising in ${specialities.slice(0, 4).join(', ')}` : '', '.'].join('');
  const scrollTo = tab => {
    setActiveTab(tab);
    const y = tab === 'overview' ? 0 : (sectionY.current.body || 0) + (sectionY.current[tab] || 0) - tabsH.current;
    scrollRef.current?.scrollTo({ y: Math.max(0, y), animated: true });
  };
  const openLink = url => Linking.openURL(url).catch(() => toast.error('Could not open the link'));
  const goServices = () => {
    setTailorInStore(tailor._id, name);
    navigate('/user/services', {
      state: {
        tailorId: tailor._id,
        tailorName: name
      }
    });
  };
  const bookService = service => {
    setTailorInStore(tailor._id, name);
    navigate(`/user/services/${service._id}`, {
      state: {
        tailorId: tailor._id
      }
    });
  };
  const goCustom = () => {
    setTailorInStore(tailor._id, name);
    navigate('/user/custom-design', {
      state: {
        tailorId: tailor._id,
        tailorName: name
      }
    });
  };
  const openWhatsApp = () => {
    if (!waNumber) {
      toast.error('Contact number not available');
      return;
    }
    openLink(`https://wa.me/${waNumber}?text=${encodeURIComponent(`Hi ${name}, I found you on ${appName}.`)}`);
  };
  const callShop = () => {
    if (!phone) {
      toast.error('Contact number not available');
      return;
    }
    openLink(`tel:${phone}`);
  };
  const badges = [isVerified && {
    icon: ShieldCheck,
    label: 'Verified Partner'
  }, {
    icon: Gem,
    label: 'Custom Fit'
  }, {
    icon: Truck,
    label: 'Pickup & Delivery'
  }, {
    icon: RefreshCw,
    label: 'Free Alteration'
  }].filter(Boolean);
  const policies = [{
    icon: Wand2,
    label: 'Customization Available'
  }, {
    icon: Truck,
    label: 'Pickup & Delivery'
  }, {
    icon: RefreshCw,
    label: 'Free Alteration (7 days)'
  }, {
    icon: Lock,
    label: 'Secure Payment'
  }, {
    icon: XCircle,
    label: 'Free Cancellation*'
  }];
  return <Screen className="bg-white" top={false} bottom={false} statusBar="light">
<Scroll ref={scrollRef} className="flex-1" contentClassName="pb-32" stickyHeaderIndices={[2]}>
            {/* 1. Hero banner: the tailor's own work photo (softened so any text in it doesn't compete), or a brand gradient */}
            <Box className="relative w-full overflow-hidden bg-gradient-to-br from-[#7B2D93] via-[#5A1A78] to-[#3E0F52]" style={{ height: 170 + insets.top }}>
                {bannerImage && <Img src={bannerImage} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover" blurRadius={6} />}
                <Box className="absolute inset-0 bg-gradient-to-b from-[#2A0A3A]/75 via-[#4A1265]/70 to-[#4A1265]/80" />
                <Box className="absolute inset-0 flex flex-col items-center justify-center px-16 pb-8 text-center text-white" style={{ paddingTop: insets.top }}>
                    <Img src="/brand/sewzella-mark.png" alt="" contentFit="contain" tintColor="#fff" style={{ width: 48, height: 32 }} />
                    <Txt className="mt-1.5 line-clamp-1 text-[24px] font-semibold leading-tight" numberOfLines={1}>{name}</Txt>
                </Box>

                <Box className="absolute inset-x-0 top-0 z-20 flex items-center justify-between p-3" style={{ paddingTop: insets.top + 12 }}>
                    <Btn onPress={() => safeBack(navigate, '/user/tailors')} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/20 text-white backdrop-blur-sm active:scale-90">
                        <I icon={ArrowLeft} size={22} />
                    </Btn>
                    <Box className="flex gap-2">
                        <Btn onPress={toggleFavourite} accessibilityLabel="Favourite" className={`flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-md active:scale-90 ${isFavorite ? 'text-rose-500' : 'text-[#5A1A78]'}`}>
                            <I icon={Heart} size={19} fill={isFavorite ? '#f43f5e' : 'none'} />
                        </Btn>
                        <Btn onPress={handleShare} className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#5A1A78] shadow-md active:scale-90">
                            <I icon={Share2} size={18} />
                        </Btn>
                    </Box>
                </Box>
            </Box>

            <Box className="relative z-10 mx-auto -mt-7 max-w-3xl rounded-t-[26px] bg-white px-4 pt-4">
                {/* 2. Boutique info */}
                <Box className="rounded-[20px] bg-white p-4 shadow-[0_8px_24px_-18px_rgba(42,15,56,0.45)] ring-1 ring-[#EFE8F4]">
                    <Box className="flex items-center gap-3.5">
                        <Photo src={photo} name={name} className="h-[76px] w-[76px] shrink-0 rounded-full ring-4 ring-[#F3E9F8]" initialClass="text-2xl" />
                        <Box className="min-w-0 flex-1">
                            <Box className="flex min-w-0 items-center gap-1.5 text-[21px] font-bold leading-tight text-[#1A1523]">
                                <Txt className="truncate">{name}</Txt>
                                {isVerified && <I icon={BadgeCheck} size={19} className="shrink-0 fill-[#6A2385] text-white" />}
                            </Box>
                            <Box className={`mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12.5px] font-semibold ${tailor.isAvailable ? 'bg-emerald-50 text-emerald-600' : 'bg-gray-100 text-gray-500'}`}>
                                <Box className={`h-1.5 w-1.5 rounded-full ${tailor.isAvailable ? 'bg-emerald-500' : 'bg-gray-400'}`} />
                                {tailor.isAvailable ? 'Accepting Orders' : 'Currently Busy'}
                            </Box>
                            {specialities.length > 0 && <Txt className="mt-1.5 line-clamp-1 text-[14px] text-[#4B4453]">{specialities.slice(0, 3).join(' · ')}</Txt>}
                        </Box>
                    </Box>

                    {(city || address) && <Box className="mt-3 flex items-center gap-2 rounded-xl bg-[#FBF7FD] px-3 py-2">
                            <I icon={MapPin} size={15} className="shrink-0 text-[#6A2385]" />
                            <Txt className="min-w-0 flex-1 truncate text-[14px] text-[#4B4453]">
                                {address || city}
                                {distanceText && <Txt className="text-gray-400"> · {distanceText}</Txt>}
                            </Txt>
                            <Btn onPress={() => openLink(directionsUrl)} className="shrink-0 text-[13.5px] font-semibold text-[#6A2385]">View on Map</Btn>
                        </Box>}

                    {/* Stats: value on top, label below — nothing gets cut off */}
                    <Box className="mt-3 grid grid-cols-3">
                        <Box className="flex flex-col items-center px-1 text-center">
                            <Box className="flex items-center gap-1 text-[16.5px] font-bold text-[#1A1523]">
                                <I icon={Star} size={15} className={hasReviews ? 'fill-[#F5A623] text-[#F5A623]' : 'text-gray-300'} />
                                {hasReviews ? rating.toFixed(1) : 'New'}
                            </Box>
                            <Txt className="mt-0.5 text-[12.5px] text-gray-500">{reviewCount} review{reviewCount === 1 ? '' : 's'}</Txt>
                        </Box>
                        <Box className="flex flex-col items-center border-x border-[#EFE8F4] px-1 text-center">
                            <Box className="flex items-center gap-1 text-[16.5px] font-bold text-[#1A1523]">
                                <I icon={Briefcase} size={15} className="text-[#6A2385]" />
                                {experience > 0 ? `${experience}+` : 'New'}
                            </Box>
                            <Txt className="mt-0.5 text-[12.5px] text-gray-500">{experience > 0 ? 'Years exp.' : 'Partner'}</Txt>
                        </Box>
                        <Box className="flex flex-col items-center px-1 text-center">
                            <Box className="flex items-center gap-1 text-[16.5px] font-bold text-[#1A1523]">
                                <I icon={Users} size={15} className="text-[#6A2385]" />
                                {ordersDone.toLocaleString('en-IN')}
                            </Box>
                            <Txt className="mt-0.5 text-[12.5px] text-gray-500">Orders</Txt>
                        </Box>
                    </Box>
                </Box>

                {/* 3. Actions: one main button, three quick actions */}
                <Btn onPress={goServices} className="mt-3.5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#7B2D93] to-[#5A1A78] text-[16px] font-semibold text-white shadow-[0_10px_20px_-10px_rgba(90,26,120,0.9)] active:scale-[0.98]">
                    <I icon={CalendarDays} size={18} /> Book Service
                </Btn>
                <Box className="mt-2.5 grid grid-cols-3 gap-2.5 pb-1">
                    <Btn onPress={openWhatsApp} className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-white text-[14.5px] font-semibold text-[#1A1523] ring-1 ring-[#E4D6EC] active:scale-95">
                        <I icon={MessageCircle} size={16} className="text-[#6A2385]" /> Chat
                    </Btn>
                    <Btn onPress={callShop} className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-white text-[14.5px] font-semibold text-[#1A1523] ring-1 ring-[#E4D6EC] active:scale-95">
                        <I icon={Phone} size={16} className="text-[#6A2385]" /> Call
                    </Btn>
                    <Btn onPress={() => openLink(directionsUrl)} className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-white text-[14.5px] font-semibold text-[#1A1523] ring-1 ring-[#E4D6EC] active:scale-95">
                        <I icon={Navigation} size={16} className="text-[#6A2385]" /> Directions
                    </Btn>
                </Box>

            </Box>

                {/* 4. Tabs */}
                <View collapsable={false} onLayout={e => { tabsH.current = e.nativeEvent.layout.height; }} style={{ backgroundColor: '#fff', paddingTop: insets.top }}><Box className="grid grid-cols-5 border-b border-[#EFE8F4] bg-white px-4">
                    {TABS.map(({
          id: tab,
          label,
          icon: Icon
        }) => {
          const active = activeTab === tab;
          return <Btn key={tab} onPress={() => scrollTo(tab)} className={`flex flex-col items-center gap-1 border-b-2 pb-2 pt-2.5 text-[13.5px] font-semibold transition-colors ${active ? 'border-[#6A2385] text-[#6A2385]' : 'border-transparent text-[#4B4453]'}`}>
                                <I icon={Icon} size={19} strokeWidth={1.7} /> {label}
                            </Btn>;
        })}
                </Box></View>

                <Box onLayout={mark('body')} className="space-y-7 px-4 pt-5">
                    {/* 5. About */}
                    <Box onLayout={mark('about')} className="relative overflow-hidden rounded-[20px] bg-gradient-to-br from-[#FBF7FD] to-[#F4EAF9] p-4">
                        <Img src="/brand/sewzella-mark.png" alt="" contentFit="contain" style={{ position: 'absolute', right: -8, top: 12, width: 110, height: 80, opacity: 0.25 }} />
                        <Box className="relative">
                            <SectionHead icon={Store} title={`About ${tailor.shopName ? 'the Boutique' : 'the Tailor'}`} />
                            <Txt className={`pr-16 text-[14px] leading-relaxed text-[#4B4453] ${bioOpen ? '' : 'line-clamp-3'}`}>{aboutText}</Txt>
                            {aboutText.length > 170 && <Btn onPress={() => setBioOpen(v => !v)} className="mt-1 text-[13.5px] font-semibold text-[#6A2385]">
                                    {bioOpen ? 'Show less' : 'Read more'}
                                </Btn>}
                            <Scroll contentClassName="flex gap-2 px-4" className="no-scrollbar -mx-4 mt-3" horizontal>
                                {badges.map(({
                icon: Icon,
                label
              }) => <Box key={label} className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[13px] font-semibold text-[#2A1F33] ring-1 ring-[#E4D6EC]">
                                        <I icon={Icon} size={14} className="text-[#6A2385]" /> {label}
                                    </Box>)}
                            </Scroll>
                        </Box>
                    </Box>

                    {/* 6. Services & pricing */}
                    <Box onLayout={mark('services')}>
                        <SectionHead icon={CalendarDays} title="Services & Pricing" action={services.length > 5 ? showAllServices ? 'Show Less' : 'View All Services' : null} onAction={() => setShowAllServices(v => !v)} />
                        <Box className="space-y-3">
                            {visibleServices.map(service => {
              const price = Number(service.basePrice) || 0;
              const desc = (service.description || '').trim();
              const sub = desc ? desc.charAt(0).toUpperCase() + desc.slice(1) : service.category?.name || 'Custom stitching';
              return <Box key={service._id} className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-[0_6px_18px_-14px_rgba(42,15,56,0.45)] ring-1 ring-[#EFE8F4]">
                                        <Photo src={realImage(service.image)} name={service.title} className="h-[68px] w-[68px] shrink-0 rounded-xl" initialClass="text-lg" />
                                        <Box className="min-w-0 flex-1">
                                            <Txt className="line-clamp-2 text-[15.5px] font-bold leading-snug text-[#1A1523]">{titleCase(service.title)}</Txt>
                                            <Txt className="mt-0.5 line-clamp-1 text-[13.5px] text-[#4B4453]">{sub}</Txt>
                                        </Box>
                                        <Box className="flex shrink-0 flex-col items-end gap-1.5">
                                            {price > 0 && <Box className="items-end leading-tight">
                                                    <Txt className="block text-[11.5px] text-gray-500">Starts from</Txt>
                                                    <Txt className="text-[17.5px] font-bold text-[#5A1A78]">₹{price.toLocaleString('en-IN')}</Txt>
                                                </Box>}
                                            <Btn onPress={() => bookService(service)} className="rounded-full bg-gradient-to-r from-[#7B2D93] to-[#5A1A78] px-4 py-1.5 text-[13.5px] font-semibold text-white active:scale-95">
                                                Book Now
                                            </Btn>
                                        </Box>
                                    </Box>;
            })}
                            {/* Custom design — book anything from a photo */}
                            <Box className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-[#D9C2E6] bg-[#FBF7FD] p-2.5">
                                <Box className="flex h-[54px] w-[64px] shrink-0 items-center justify-center rounded-xl bg-white text-[#6A2385] ring-1 ring-[#EFE8F4]">
                                    <I icon={Wand2} size={22} />
                                </Box>
                                <Box className="min-w-0 flex-1">
                                    <Txt className="truncate text-[15.5px] font-bold text-[#1A1523]">Custom Design</Txt>
                                    <Txt className="truncate text-[13px] text-[#4B4453]">Upload your design, get a quote</Txt>
                                </Box>
                                <Btn onPress={goCustom} className="shrink-0 rounded-full bg-white px-3.5 py-2 text-[13.5px] font-semibold text-[#6A2385] ring-1 ring-[#6A2385] active:scale-95">
                                    Get Quote
                                </Btn>
                            </Box>
                        </Box>
                    </Box>

                    {/* 7. Portfolio */}
                    <Box onLayout={mark('portfolio')}>
                        <SectionHead icon={ImageIcon} title="Portfolio" />
                        {portfolio.length > 0 ? <Scroll contentClassName="flex gap-3 px-4 pb-1" className="no-scrollbar -mx-4" horizontal>
                                {portfolio.map(p => <Btn key={p.id} onPress={() => openLink(p.image)} className="w-[104px] shrink-0 overflow-hidden rounded-xl ring-1 ring-[#EFE8F4]">
                                        <SafeImg src={p.image} resolve={false} alt={p.title || 'Work sample'} fallbackText={p.title || 'W'} className="aspect-[4/5] w-full object-cover" />
                                    </Btn>)}
                            </Scroll> : <Box className="w-full rounded-2xl bg-[#FBF7FD] p-4"><Txt className="text-center text-[14px] text-gray-500">No portfolio photos yet.</Txt></Box>}
                    </Box>

                    {/* Fabrics (only when the tailor sells fabric) */}
                    {fabrics.length > 0 && <Box>
                            <SectionHead icon={Layers} title="Fabric Collection" />
                            <Scroll contentClassName="flex gap-3 px-4 pb-1" className="no-scrollbar -mx-4" horizontal>
                                {fabrics.map(fabric => <Btn key={fabric._id} onPress={() => {
              setTailorInStore(tailor._id, name);
              navigate(`/user/fabric/${fabric._id}`);
            }} className="w-[120px] shrink-0 overflow-hidden rounded-xl bg-white text-left ring-1 ring-[#EFE8F4]">
                                        <Photo src={realImage(fabric.images?.[0] || fabric.image)} name={fabric.name} className="aspect-square w-full" initialClass="text-xl" />
                                        <Box className="p-2">
                                            <Txt className="truncate text-[13.5px] font-semibold text-[#1A1523]">{fabric.name}</Txt>
                                            <Txt className="text-[13.5px] font-bold text-[#5A1A78]">₹{Number(fabric.price || 0).toLocaleString('en-IN')}</Txt>
                                        </Box>
                                    </Btn>)}
                            </Scroll>
                        </Box>}

                    {/* 8. Reviews */}
                    <Box onLayout={mark('reviews')}>
                        <SectionHead icon={Star} title={`Reviews (${reviewCount})`} action={reviews.length > 2 ? showAllReviews ? 'Show Less' : 'View All Reviews' : null} onAction={() => setShowAllReviews(v => !v)} />
                        {hasReviews ? <>
                                <Box className="flex items-center gap-4 rounded-2xl bg-white p-3 ring-1 ring-[#EFE8F4]">
                                    <Box className="w-[118px] shrink-0 items-center rounded-xl bg-[#F6EEFA] py-3">
                                        <Txt className="text-[28px] font-bold leading-none text-[#1A1523]">{rating.toFixed(1)}<Txt className="text-[15.5px] font-semibold text-gray-500"> / 5</Txt></Txt>
                                        <Box className="mt-1.5 flex justify-center"><Stars value={rating} size={13} /></Box>
                                        <Txt className="mt-1 text-[12px] text-gray-500">{reviewCount} Verified Reviews</Txt>
                                    </Box>
                                    <Box className="min-w-0 flex-1 space-y-1">
                                        {distribution.map(({
                  star,
                  pct
                }) => <Box key={star} className="flex items-center gap-1.5 text-[12.5px] text-[#4B4453]">
                                                <Txt className="w-2.5 text-right">{star}</Txt>
                                                <I icon={Star} size={10} className="fill-[#F5A623] text-[#F5A623]" />
                                                <Box className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EFE8F4]"><Box className="h-full rounded-full bg-[#6A2385]" style={{ width: `${pct}%` }} /></Box>
                                                <Txt className="w-8 text-right">{pct}%</Txt>
                                            </Box>)}
                                    </Box>
                                </Box>
                                {visibleReviews.length > 0 && <Box className="mt-2.5 grid grid-cols-2 gap-2.5">
                                        {visibleReviews.map(r => <Box key={r._id} className="rounded-2xl bg-white p-3 ring-1 ring-[#EFE8F4]">
                                                <Box className="flex items-center gap-2.5">
                                                    <Photo src={realImage(r.user?.profileImage)} name={r.name || r.user?.name} className="h-9 w-9 shrink-0 rounded-full" initialClass="text-sm" />
                                                    <Box className="min-w-0 flex-1">
                                                        <Txt className="truncate text-[14.5px] font-bold text-[#1A1523]">{r.name || r.user?.name || 'Customer'}</Txt>
                                                        <Box className="flex items-center gap-2"><Stars value={r.rating} size={11} /><Txt className="text-[12px] text-gray-400">{timeAgo(r.createdAt)}</Txt></Box>
                                                    </Box>
                                                </Box>
                                                <Txt className="mt-2 line-clamp-3 text-[13.5px] leading-snug text-[#4B4453]">“{r.comment}”</Txt>
                                            </Box>)}
                                    </Box>}
                            </> : <Txt className="rounded-2xl bg-[#FBF7FD] p-4 text-center text-[14px] text-gray-500">No reviews yet — be the first to order and review.</Txt>}
                    </Box>

                    {/* 9. Location & contact */}
                    {(hasCoords || address) && <Box>
                            <SectionHead icon={MapPin} title="Location & Contact" />
                            <Box className="flex gap-3 rounded-2xl bg-white p-2.5 ring-1 ring-[#EFE8F4]">
                                <Btn onPress={() => openLink(directionsUrl)} className="relative block h-[96px] w-[44%] shrink-0 overflow-hidden rounded-xl bg-[#F6EEFA]">
                                    <View pointerEvents="none" style={{ flex: 1, overflow: 'hidden' }}>
                                        <WebView style={{ flex: 1, opacity: 0.99, backgroundColor: '#F6EEFA' }} scrollEnabled={false} originWhitelist={['*']} source={{ html: `<body style="margin:0"><iframe src="https://maps.google.com/maps?q=${mapQuery}&z=15&output=embed" style="border:0;width:100vw;height:100vh"></iframe></body>` }} />
                                    </View>
                                </Btn>
                                <Box className="flex min-w-0 flex-1 flex-col">
                                    <Box className="flex items-start gap-1.5 text-[14px] font-semibold text-[#1A1523]">
                                        <I icon={MapPin} size={14} className="mt-0.5 shrink-0 text-[#6A2385]" />
                                        <Txt className="line-clamp-2">{[address || city, pincode].filter(Boolean).join(' – ')}</Txt>
                                    </Box>
                                    {distanceText && <Txt className="mt-0.5 pl-5 text-[13px] text-gray-500">{distanceText} from your location</Txt>}
                                    <Box className="mt-auto flex items-center gap-2 pt-2">
                                        <Btn onPress={() => openLink(directionsUrl)} className="flex flex-1 items-center justify-center gap-1 rounded-full bg-[#F6EEFA] py-2 text-[13.5px] font-semibold text-[#6A2385] ring-1 ring-[#E4D6EC]">
                                            Get Directions <I icon={ArrowRight} size={13} />
                                        </Btn>
                                        <Btn onPress={callShop} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#6A2385] ring-1 ring-[#E4D6EC]">
                                            <I icon={Phone} size={16} />
                                        </Btn>
                                        <Btn onPress={openWhatsApp} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#6A2385] ring-1 ring-[#E4D6EC]">
                                            <I icon={MessageCircle} size={16} />
                                        </Btn>
                                    </Box>
                                </Box>
                            </Box>
                        </Box>}

                    {/* 10. Shop policies (platform policies that apply to every order) */}
                    <Box>
                        <SectionHead icon={ShieldCheck} title="Shop Policies" />
                        <Box className="grid grid-cols-5 rounded-2xl bg-white py-3 ring-1 ring-[#EFE8F4]">
                            {policies.map(({ icon: Icon, label }, i) => <Box key={label} className={`flex flex-col items-center px-1 text-center ${i > 0 ? 'border-l border-[#EFE8F4]' : ''}`}>
                                    <I icon={Icon} size={20} strokeWidth={1.7} className="text-[#6A2385]" />
                                    <Txt className="mt-1.5 text-center text-[11px] font-semibold leading-tight text-[#2A1F33]">{label}</Txt>
                                </Box>)}
                        </Box>
                        <Txt className="mt-1.5 px-1 text-[12px] text-gray-400">*Before the fabric is picked up.</Txt>
                    </Box>
                </Box>

            </Scroll>
            {/* 11. Fixed booking bar */}
            <Box className="absolute inset-x-0 bottom-0 z-[40] border-t border-[#EFE6F4] bg-white px-3 pt-2.5 shadow-[0_-8px_24px_-14px_rgba(42,15,56,0.35)]" style={{ elevation: 16, paddingBottom: insets.bottom + 10 }}>
                <Box className="mx-auto flex max-w-3xl items-center gap-3 px-1">
                    {startsFrom > 0 && <Box className="shrink-0 pr-1 sm:border-r sm:border-[#EFE8F4] sm:pr-3">
                            <Txt className="text-[12.5px] text-gray-500">Starts from</Txt>
                            <Txt className="text-[22px] font-bold leading-tight text-[#5A1A78]">₹{startsFrom.toLocaleString('en-IN')}</Txt>
                        </Box>}
                                        <Btn onPress={goServices} className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#7B2D93] to-[#5A1A78] px-5 py-3 text-[15.5px] font-bold text-white shadow-[0_10px_20px_-10px_rgba(90,26,120,0.9)] active:scale-95 sm:flex-none">
                        Book Your Service <I icon={ArrowRight} size={16} />
                    </Btn>
                </Box>
            </Box>
        </Screen>;
};
export default TailorProfile;

