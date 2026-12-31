// Port of modules/customer/components/home/PopularServices.jsx
import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react-native';
import { useNavigate } from '../../../lib/nav';
import api from '../../../lib/api';
import { getImageUrl } from '../../../utils/imageUrl';
import { isBridalCategory } from '../../../utils/bridal';
import SafeImg from '../../common/SafeImg';
import { Box, Txt, Btn, I, Scroll } from '../../ui/primitives';

// Admin names arrive as "blouse" or "SUIT WITH SALWAR" — show them in Title Case.
export const titleCase = (str) => String(str).trim().toLowerCase().replace(/(^|[\s/&(-])([a-z])/g, (m, p, c) => p + c.toUpperCase());

/** Section title from the home design: bold title, optional subtitle and "View All →". */
export const SectionHeader = ({ title, to, subtitle }) => {
  const navigate = useNavigate();
  return (
    <Box className="mb-3 flex items-start justify-between gap-3 px-4">
      <Box className="min-w-0 flex-1">
        <Txt className="font-jakarta text-[19.5px] font-bold leading-tight text-[#1A1523]">{title}</Txt>
        {subtitle ? <Txt className="mt-0.5 text-[13px] text-gray-500" numberOfLines={1}>{subtitle}</Txt> : null}
      </Box>
      {to ? (
        <Btn onPress={() => navigate(to)} accessibilityLabel={`View all ${title}`} hitSlop={8} className="mt-1 flex flex-row items-center gap-1">
          <Txt className="text-[14.5px] font-semibold text-[#6A2385]">View All</Txt>
          <I icon={ArrowRight} size={14} color="#6A2385" />
        </Btn>
      ) : null}
    </Box>
  );
};

/** Purple tile with the name's first letter, used when there is no photo. */
export const LetterTile = ({ name, className = '' }) => (
  <Box className={`flex items-center justify-center bg-gradient-to-br from-[#843D9B] to-[#4A1560] ${className}`}>
    <Txt className="text-4xl font-semibold text-white/30">{String(name || '').charAt(0)}</Txt>
  </Box>
);

/**
 * "Popular Services": one photo card per active service category from Admin → Services.
 * Only admin data is shown. Hidden when the admin has no active categories.
 */
const PopularServices = ({ title = 'Popular Services', className = 'mt-6' }) => {
  const navigate = useNavigate();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api.get('/products/categories', { params: { type: 'service' } })
      .then((res) => {
        const list = (res.data?.data || []).filter((c) => c?.name && c.isActive !== false);
        if (active) setCategories(list);
      })
      .catch(() => {})
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  if (loading) {
    return (
      <Box className={className}>
        <SectionHeader title={title} />
        <Box className="flex gap-2.5 overflow-hidden px-4 pb-2">
          {[0, 1, 2, 3].map((i) => <Box key={i} className="h-[150px] w-[104px] shrink-0 rounded-[14px] bg-[#EFE6F4]" />)}
        </Box>
      </Box>
    );
  }
  if (!categories.length) return null;

  return (
    <Box className={className}>
      <SectionHeader title={title} to="/user/services" />
      <Scroll horizontal contentClassName="flex gap-2.5 px-4 pb-3 pt-0.5">
        {categories.map((c) => {
          const name = titleCase(c.name);
          return (
            <Btn
              key={c._id}
              onPress={() => navigate(isBridalCategory(c.name) ? '/user/bridal' : `/user/services/category/${c._id}`)}
              accessibilityLabel={name}
              className="flex w-[104px] flex-col rounded-[14px] bg-white shadow-[0_8px_20px_-14px_rgba(42,15,56,0.6)] ring-1 ring-[#EFE8F4]"
            >
              <Box className="h-[116px] w-full overflow-hidden rounded-t-[14px]">
                <SafeImg
                  src={c.image ? getImageUrl(c.image) : ''}
                  resolve={false}
                  alt={name}
                  className="h-[116px] w-full object-cover"
                  fallback={<LetterTile name={name} className="h-[116px] w-full" />}
                />
              </Box>
              <Txt className="w-full px-1.5 py-2 text-center text-[13.5px] font-semibold text-[#1A1523]" numberOfLines={1}>{name}</Txt>
            </Btn>
          );
        })}
      </Scroll>
    </Box>
  );
};

export default PopularServices;
