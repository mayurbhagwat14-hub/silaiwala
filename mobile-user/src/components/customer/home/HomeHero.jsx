// Port of modules/customer/components/home/HomeHero.jsx
import React, { useEffect, useRef, useState } from 'react';
import { PanResponder } from 'react-native';
import { ArrowRight, ShieldCheck, Truck, Award } from 'lucide-react-native';
import { useNavigate } from '../../../lib/nav';
import api from '../../../lib/api';
import { BANNER_LOCATIONS, resolveBannerImageUrl } from '../../../utils/bannerImage';
import { getImageUrl } from '../../../utils/imageUrl';
import SafeImg from '../../common/SafeImg';
import FadeSwap from '../../ui/FadeSwap';
import { Box, Txt, Btn, I } from '../../ui/primitives';

// Shown until (or if) the admin has no active home banners.
// Banner fields: badge → italic line, title → bold line, subtitle → small service line.
const FALLBACK = [
  {
    _id: 'fallback',
    badge: 'Your Perfect Fit',
    title: 'Just a Tap Away',
    subtitle: 'Online Stitching • Bridal Wear • Embroidery & More',
    image: '/images/home/banner-perfect-fit.jpg',
    local: true, // bundled with the app, not from the API
  },
];

const FEATURES = [
  { icon: ShieldCheck, label: 'Verified\nTailors' },
  { icon: Truck, label: 'Doorstep\nPickup & Delivery' },
  { icon: Award, label: 'Premium\nQuality' },
];

const bannerImage = ({ image, local }) => {
  if (!image) return '';
  if (local) return image;
  return /^(https?:|data:image\/)/.test(image) ? resolveBannerImageUrl(image) : getImageUrl(image);
};

/** Banner card: copy, CTA and trust features on the left over a soft fade, photo filling the right. */
const HomeHero = () => {
  const navigate = useNavigate();
  const [slides, setSlides] = useState(FALLBACK);
  const [index, setIndex] = useState(0);
  const count = useRef(1);
  count.current = slides.length;

  useEffect(() => {
    let active = true;
    api.get('/cms/banners/active', { params: { location: BANNER_LOCATIONS.HOME } })
      .then((res) => {
        const list = (res.data?.data || []).filter((b) => b?.image && b?.title);
        if (active && list.length) {
          setSlides(list);
          setIndex(0);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (slides.length < 2) return undefined;
    const t = setInterval(() => setIndex((i) => (i + 1) % slides.length), 5500);
    return () => clearInterval(t);
  }, [index, slides.length]);

  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => count.current > 1 && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderRelease: (_, g) => {
      if (Math.abs(g.dx) < 50) return;
      const step = g.dx < 0 ? 1 : -1;
      setIndex((i) => (i + step + count.current) % count.current);
    },
  })).current;

  const slide = slides[index % slides.length];

  return (
    <Box className="px-4 pt-1">
      <Box
        className="relative h-[238px] overflow-hidden rounded-[22px] bg-gradient-to-br from-[#F8EEFC] via-[#EEDDF7] to-[#E2C9F0]"
        {...pan.panHandlers}
      >
        <FadeSwap swapKey={slide._id} dx={40} duration={450} style={{ height: 238 }}>
          <Box className="relative w-full" style={{ height: 238 }}>
            {/* Photo fills the right side and fades into the lavender on the left */}
            <Box className="absolute bottom-0 right-0 top-0 w-[62%]">
              <SafeImg src={bannerImage(slide)} resolve={!slide.local} hideOnError className="h-[238px] w-full object-cover" contentPosition={{ left: '50%', top: '18%' }} />
              <Box className="absolute bottom-0 left-0 top-0 w-[50%] bg-gradient-to-r from-[#F1E3F9] to-[#F1E3F900]" pointerEvents="none" />
            </Box>

            <Box className="relative flex h-[238px] w-[62%] flex-col justify-center pl-4 pr-1">
              {slide.badge ? (
                <Txt className="text-[22px] leading-tight text-[#1A1523]" style={{ fontFamily: 'PlayfairDisplay_500Medium_Italic' }} numberOfLines={1}>{slide.badge}</Txt>
              ) : null}
              <Txt className="text-[22px] font-extrabold italic text-[#1A1523]" numberOfLines={2}>{slide.title}</Txt>
              {slide.subtitle ? (
                <Txt className="mt-1.5 text-[11.5px] font-semibold leading-snug text-[#2A1F33]" numberOfLines={2}>{slide.subtitle}</Txt>
              ) : null}

              <Btn
                onPress={() => navigate('/user/services')}
                className="mt-3 flex flex-row items-center gap-1.5 self-start rounded-full bg-gradient-to-r from-[#7B2D93] to-[#5A1A78] px-4 py-2"
              >
                <Txt className="text-[14px] font-semibold text-white">Book a Service</Txt>
                <I icon={ArrowRight} size={15} color="#fff" />
              </Btn>

              <Box className="mt-3.5 flex items-start">
                {FEATURES.map(({ icon, label }, i) => (
                  <Box key={label} className={`flex flex-col items-center ${i > 0 ? 'border-l border-[#D3BDE0] px-1.5' : 'pr-1.5'}`}>
                    <I icon={icon} size={16} strokeWidth={1.8} color="#5A1A78" />
                    <Txt className="mt-1 text-center text-[8.5px] font-semibold leading-tight text-[#2A1F33]">{label}</Txt>
                  </Box>
                ))}
              </Box>
            </Box>
          </Box>
        </FadeSwap>

        {slides.length > 1 && (
          <Box className="absolute bottom-3 right-4 z-10 flex gap-1.5">
            {slides.map((s, i) => (
              <Btn key={s._id} onPress={() => setIndex(i)} accessibilityLabel={`Go to banner ${i + 1}`} hitSlop={6}
                className={`h-1.5 rounded-full ${i === index ? 'w-4 bg-white' : 'w-1.5 bg-white/60'}`} />
            ))}
          </Box>
        )}
      </Box>
    </Box>
  );
};

export default HomeHero;
