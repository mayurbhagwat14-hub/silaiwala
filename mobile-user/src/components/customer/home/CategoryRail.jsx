// Port of modules/customer/components/home/CategoryRail.jsx
import React from 'react';
import { PenTool } from 'lucide-react-native';
import { useNavigate } from '../../../lib/nav';
import { DressFormIcon, AlterationIcon, LehengaIcon, FlowerIcon } from './ServiceIcons';
import { Box, Txt, Btn, Scroll } from '../../ui/primitives';

const CustomIcon = ({ size }) => <PenTool size={size} strokeWidth={1.4} color="#6A2385" />;

/** Quick shortcuts under the hero — horizontal slider, ~4.5 visible on a phone. */
const ITEMS = [
  { label: 'Stitching', icon: DressFormIcon, to: '/user/services' },
  { label: 'Alteration', icon: AlterationIcon, to: '/user/alteration' },
  { label: 'Bridal Wear', icon: LehengaIcon, to: '/user/bridal' },
  { label: 'Embroidery', icon: FlowerIcon, to: '/user/embroidery' },
  { label: 'Custom', icon: CustomIcon, to: '/user/custom-design' },
];

const CategoryRail = () => {
  const navigate = useNavigate();
  return (
    <Box className="mt-5">
      <Scroll horizontal contentClassName="flex gap-1 px-4 pb-2 pt-2">
        {ITEMS.map(({ label, icon: ItemIcon, to }) => (
          <Btn key={label} onPress={() => navigate(to)} accessibilityLabel={label} className="flex w-[82px] flex-col items-center gap-2">
            <Box className="flex h-[58px] w-[58px] items-center justify-center rounded-full bg-white shadow-[0_8px_18px_-8px_rgba(90,31,110,0.35)] ring-1 ring-[#F3ECF7]">
              <ItemIcon size={30} />
            </Box>
            <Txt className="text-center text-[12.5px] font-semibold leading-tight text-[#1A1523]" numberOfLines={1}>{label}</Txt>
          </Btn>
        ))}
      </Scroll>
    </Box>
  );
};

export default CategoryRail;
