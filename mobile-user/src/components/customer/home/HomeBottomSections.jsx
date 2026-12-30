// Port of modules/customer/components/home/HomeBottomSections.jsx
import React, { useEffect, useState } from 'react';
import {
  ArrowRight, ShieldCheck, Lock, Truck, Award, Home as HomeIcon, Star, Heart, MapPin, Send, Scissors,
} from 'lucide-react-native';
import { useNavigate } from '../../../lib/nav';
import toast from '../../../lib/toast';
import api from '../../../lib/api';
import { getImageUrl } from '../../../utils/imageUrl';
import useAuthStore from '../../../store/authStore';
import SafeImg from '../../common/SafeImg';
import HomeMembership from '../HomeMembership';
import Spin from '../../ui/Spin';
import { Sheet } from '../../shared/PartnerUI';
import { Box, Txt, Btn, Img, I, Input, Scroll } from '../../ui/primitives';

const CARD = 'rounded-[18px] bg-white shadow-[0_8px_22px_-16px_rgba(42,15,56,0.45)] ring-1 ring-[#EFE8F4]';
const realImage = (src) => (src && src !== 'no-photo.jpg' ? getImageUrl(src) : '');

const timeAgo = (date) => {
  const days = Math.floor((Date.now() - new Date(date).getTime()) / 86400000);
  if (!Number.isFinite(days)) return '';
  if (days <= 0) return 'Today';
  if (days === 1) return '1 day ago';
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  return months < 12 ? `${months} mo ago` : `${Math.floor(months / 12)} yr ago`;
};

const HeadTitle = ({ children }) => <Txt className="font-jakarta text-[18.5px] font-bold text-[#1A1523]">{children}</Txt>;

/** 1. Trust strip — why customers can book with confidence. */
const TRUST = [
  { icon: ShieldCheck, title: 'Verified Tailors', sub: 'Trusted & Reviewed' },
  { icon: Lock, title: 'Secure Payments', sub: 'Safe & Hassle-Free' },
  { icon: Truck, title: 'Doorstep Pickup & Delivery', sub: 'Convenient & On-Time' },
  { icon: Award, title: 'Quality Promised', sub: 'Perfect Fit, Every Time' },
];
const TrustStrip = () => (
  <Box className="px-4">
    <Box className={`flex bg-gradient-to-r from-[#FBF7FD] to-[#F4EAF9] px-1 py-3.5 ${CARD}`}>
      {TRUST.map(({ icon, title, sub }, i) => (
        <Box key={title} className={`flex min-w-0 flex-1 flex-col items-center px-1 ${i > 0 ? 'border-l border-[#E2D0EC]' : ''}`}>
          <I icon={icon} size={25} strokeWidth={1.6} color="#6A2385" />
          <Txt className="mt-1.5 text-center text-[11.5px] font-bold leading-tight text-[#1A1523]">{title}</Txt>
          <Txt className="mt-0.5 text-center text-[10px] leading-tight text-[#4B4453]">{sub}</Txt>
        </Box>
      ))}
    </Box>
  </Box>
);

/** 2. Doorstep tailoring promo — opens "Call a Measurement Expert" (executive visits and books orders at home). */
const DoorstepPromo = () => {
  const navigate = useNavigate();
  return (
    <Box className="px-4">
      <Btn onPress={() => navigate('/user/executive-visit')} accessibilityLabel="Doorstep Tailoring, call an expert home" className={`relative flex min-h-[116px] w-full flex-row items-center overflow-hidden bg-gradient-to-r from-[#F8F1FB] to-[#EFE2F7] text-left ${CARD}`}>
        <Box className="absolute bottom-0 left-0 top-0 w-[40%]">
          <Img src="/images/home/banner-perfect-fit.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
          <Box className="absolute bottom-0 right-0 top-0 w-[45%] bg-gradient-to-r from-[#F4EAF900] to-[#F4EAF9]" pointerEvents="none" />
        </Box>
        <Box className="ml-[39%] min-w-0 flex-1 py-3 pr-3">
          <Box className="flex items-center gap-1.5">
            <I icon={HomeIcon} size={17} color="#5A1A78" />
            <Txt className="font-jakarta text-[17px] font-bold text-[#5A1A78]">Doorstep Tailoring</Txt>
          </Box>
          <Txt className="mt-0.5 text-[12px] leading-snug text-[#4B4453]">Expert visits you • Measurements • Stitching &amp; Bridal orders booked at home</Txt>
          <Box className="mt-2 flex items-center gap-1 self-start rounded-full bg-gradient-to-r from-[#7B2D93] to-[#5A1A78] px-3.5 py-1.5">
            <Txt className="text-[13px] font-semibold text-white">Call Expert Home</Txt>
            <I icon={ArrowRight} size={13} color="#fff" />
          </Box>
        </Box>
      </Btn>
    </Box>
  );
};

/** 3. Trending designs — latest work photos uploaded by tailors. */
const TrendingDesigns = () => {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  useEffect(() => {
    let alive = true;
    api.get('/tailors/work-samples/feed')
      .then((res) => {
        if (!alive) return;
        setItems((res.data?.data || []).map((s) => ({
          id: s._id,
          title: s.title,
          image: realImage(s.image || s.images?.[0]),
          tailorId: s.tailor?._id,
          shop: s.tailor?.shopName,
        })).filter((s) => s.image));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!items.length) return null;
  return (
    <Box>
      <Box className="flex items-center justify-between gap-3 px-4">
        <HeadTitle>Trending Designs</HeadTitle>
        <Btn onPress={() => navigate('/user/tailors')} hitSlop={8} className="flex flex-row items-center gap-1">
          <Txt className="text-[14px] font-semibold text-[#6A2385]">Explore Tailors</Txt>
          <I icon={ArrowRight} size={14} color="#6A2385" />
        </Btn>
      </Box>
      <Txt className="mb-2.5 px-4 text-[13px] text-gray-500">Latest work from tailors on Sewzella</Txt>
      <Scroll horizontal contentClassName="flex gap-2.5 px-4 pb-1">
        {items.slice(0, 12).map((d) => (
          <Btn
            key={d.id}
            onPress={() => navigate(d.tailorId ? `/user/tailor/${d.tailorId}` : '/user/tailors')}
            accessibilityLabel={[d.title, d.shop].filter(Boolean).join(' · ') || 'Design'}
            className="h-[115px] w-[92px] overflow-hidden rounded-xl border border-[#EFE8F4]"
          >
            <SafeImg src={d.image} resolve={false} alt={d.title || 'Design'} fallbackText={d.title || 'D'} className="h-[115px] w-[92px] object-cover" />
          </Btn>
        ))}
      </Scroll>
    </Box>
  );
};

/** 4. Loved by our customers — real recent 4-5 star tailor reviews. */
const CustomerLove = () => {
  const [reviews, setReviews] = useState([]);
  useEffect(() => {
    let alive = true;
    api.get('/reviews/featured', { params: { limit: 8 } })
      .then((res) => { if (alive) setReviews(res.data?.data || []); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!reviews.length) return null;
  return (
    <Box>
      <Box className="mb-2.5 flex items-center gap-1.5 px-4">
        <HeadTitle>Loved by Our Customers</HeadTitle>
        <I icon={Heart} size={16} color="#E64980" fill="#E64980" />
      </Box>
      <Scroll horizontal contentClassName="flex gap-2.5 px-4 pb-2 pt-0.5">
        {reviews.map((r) => (
          <Box key={r._id} className={`w-[230px] p-3 ${CARD}`}>
            <Box className="flex items-center gap-2.5">
              <SafeImg
                src={realImage(r.profileImage)}
                resolve={false}
                className="h-9 w-9 shrink-0 rounded-full object-cover"
                fallback={(
                  <Box className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#843D9B] to-[#4A1560]">
                    <Txt className="text-[14.5px] font-semibold text-white">{String(r.name || 'C').charAt(0).toUpperCase()}</Txt>
                  </Box>
                )}
              />
              <Box className="min-w-0 flex-1">
                <Txt className="text-[14.5px] font-bold text-[#1A1523]" numberOfLines={1}>{r.name}</Txt>
                <Box className="flex items-center gap-1.5">
                  <Box className="flex">
                    {[1, 2, 3, 4, 5].map((i) => {
                      const c = i <= Math.round(r.rating) ? '#F5A623' : '#e5e7eb';
                      return <I key={i} icon={Star} size={11} color={c} fill={c} />;
                    })}
                  </Box>
                  <Txt className="text-[12px] text-gray-400">{timeAgo(r.createdAt)}</Txt>
                </Box>
              </Box>
            </Box>
            <Txt className="mt-2 text-[13.5px] leading-snug text-[#4B4453]" numberOfLines={3}>“{r.comment}”</Txt>
          </Box>
        ))}
      </Scroll>
    </Box>
  );
};

/** 5. Call a tailor home — opens the measurement executive home-visit request. */
const TailorAtHomePromo = () => {
  const navigate = useNavigate();
  return (
    <Box className="px-4">
      <Btn onPress={() => navigate('/user/executive-visit')} accessibilityLabel="Call Tailor at Home, book a visit" className={`flex w-full flex-row items-center gap-3 bg-gradient-to-r from-[#F8F1FB] to-[#F1E4F7] p-3.5 text-left ${CARD}`}>
        <Box className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white">
          <I icon={HomeIcon} size={24} strokeWidth={1.7} color="#6A2385" />
        </Box>
        <Box className="min-w-0 flex-1">
          <Txt className="font-jakarta text-[16px] font-bold text-[#5A1A78]">Call Tailor at Home</Txt>
          <Txt className="text-[12.5px] leading-snug text-[#4B4453]">Our expert visits you, takes measurements and books stitching &amp; bridal orders at home.</Txt>
        </Box>
        <Box className="flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-[#7B2D93] to-[#5A1A78] px-3 py-2">
          <Txt className="text-[13px] font-semibold text-white">Book Visit</Txt>
          <I icon={ArrowRight} size={13} color="#fff" />
        </Box>
      </Btn>
    </Box>
  );
};

/** 6. Suggest a tailor — sends a support ticket the admin sees under Support. */
const INPUT = 'h-[46px] w-full rounded-xl bg-white px-3 text-[14.5px] text-[#1A1523] border border-[#E4D6EC] placeholder:text-gray-400';
const SuggestTailor = () => {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [form, setForm] = useState({ shop: '', area: '', phone: '', note: '', name: '', email: '' });
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const openForm = () => {
    setForm((f) => ({ ...f, name: f.name || user?.name || '', email: f.email || user?.email || '' }));
    setOpen(true);
  };

  const submit = async () => {
    const shop = form.shop.trim();
    const area = form.area.trim();
    const name = form.name.trim();
    const email = form.email.trim();
    if (!shop || !area) { toast.error('Add the tailor/boutique name and area'); return; }
    if (!name || !/^\S+@\S+\.\S+$/.test(email)) { toast.error('Add your name and a valid email'); return; }
    const phone = form.phone.replace(/\D/g, '');
    if (phone && phone.length !== 10) { toast.error('Tailor phone should be 10 digits'); return; }
    setSending(true);
    try {
      await api.post('/support', {
        name,
        email,
        subject: `Tailor suggestion: ${shop}`,
        message: [
          `Tailor / boutique: ${shop}`,
          `Area: ${area}`,
          phone && `Phone: ${phone}`,
          form.note.trim() && `Note: ${form.note.trim()}`,
        ].filter(Boolean).join('\n'),
      });
      setOpen(false);
      toast.success('Thanks! We will reach out to them.');
      setForm((f) => ({ ...f, shop: '', area: '', phone: '', note: '' }));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not send. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Box className="px-4">
      <Box className={`flex items-center gap-3 p-3.5 ${CARD}`}>
        <Box className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#F6EEFA]">
          <I icon={MapPin} size={24} strokeWidth={1.7} color="#6A2385" />
        </Box>
        <Box className="min-w-0 flex-1">
          <Txt className="font-jakarta text-[16px] font-bold text-[#5A1A78]">Suggest a Tailor or Boutique</Txt>
          <Txt className="text-[12.5px] leading-snug text-[#4B4453]">Know a great tailor or boutique? Help us grow the Sewzella network in your area.</Txt>
        </Box>
        <Btn onPress={openForm} accessibilityLabel="Suggest a tailor" className="flex shrink-0 flex-row items-center gap-1 rounded-full border border-[#6A2385] bg-white px-3 py-2">
          <Txt className="text-[13px] font-semibold text-[#6A2385]">Suggest</Txt>
          <I icon={ArrowRight} size={13} color="#6A2385" />
        </Btn>
      </Box>

      <Sheet open={open} onClose={() => setOpen(false)} icon={Scissors} title="Suggest a Tailor">
        <Box className="space-y-2.5">
          <Input className={INPUT} placeholder="Tailor / boutique name *" value={form.shop} onChangeText={set('shop')} maxLength={80} />
          <Input className={INPUT} placeholder="Area / city *" value={form.area} onChangeText={set('area')} maxLength={80} />
          <Input className={INPUT} placeholder="Their phone (optional)" keyboardType="phone-pad" value={form.phone} onChangeText={set('phone')} maxLength={14} />
          <Input className={`${INPUT} h-[72px] py-2.5`} rows={2} placeholder="Why do you recommend them? (optional)" value={form.note} onChangeText={set('note')} maxLength={300} />
          <Box className="flex gap-2.5">
            <Input className={`${INPUT} flex-1`} placeholder="Your name *" value={form.name} onChangeText={set('name')} maxLength={60} />
            <Input className={`${INPUT} flex-1`} placeholder="Your email *" keyboardType="email-address" autoCapitalize="none" value={form.email} onChangeText={set('email')} maxLength={80} />
          </Box>
        </Box>
        <Btn onPress={submit} disabled={sending} className="mt-4 flex h-12 w-full flex-row items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#7B2D93] to-[#5A1A78] disabled:opacity-60">
          {sending ? <Spin size={18} color="#fff" /> : <I icon={Send} size={16} color="#fff" />}
          <Txt className="text-[15.5px] font-bold text-white">Send Suggestion</Txt>
        </Btn>
        {!user && (
          <Btn onPress={() => { setOpen(false); navigate('/user/login'); }} className="mt-3 w-full">
            <Txt className="text-center text-[13px] text-gray-500">Have an account? Log in to fill your details automatically</Txt>
          </Btn>
        )}
      </Sheet>
    </Box>
  );
};

/** Bottom of the customer home page. Sections with no data (designs, reviews) hide themselves. */
const HomeBottomSections = () => (
  <Box className="mt-6 space-y-6">
    <TrustStrip />
    <DoorstepPromo />
    <HomeMembership />
    <TrendingDesigns />
    <CustomerLove />
    <TailorAtHomePromo />
    <SuggestTailor />
  </Box>
);

export default HomeBottomSections;
