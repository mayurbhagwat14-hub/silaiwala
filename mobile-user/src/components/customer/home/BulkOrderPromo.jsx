// Port of modules/customer/components/home/BulkOrderPromo.jsx
import React from 'react';
import { ArrowRight } from 'lucide-react-native';
import { useNavigate } from '../../../lib/nav';
import { Box, Txt, Btn, Img, I } from '../../ui/primitives';

/** Promo strip for group / event stitching: photo on the left, serif headline, "Learn More" pill. */
const BulkOrderPromo = () => {
  const navigate = useNavigate();
  return (
    <Box className="mt-5 px-4">
      <Btn
        onPress={() => navigate('/user/bulk-order')}
        accessibilityLabel="Bulk orders for a wedding or event"
        className="relative flex h-[96px] w-full flex-row items-center overflow-hidden rounded-[18px] bg-gradient-to-r from-[#5A1A78] via-[#6A2385] to-[#4A1560]"
      >
        <Box className="absolute bottom-0 left-0 top-0 w-[34%]">
          <Img src="/images/home/measure-tape.jpg" alt="" className="h-[96px] w-full object-cover" />
          <Box className="absolute bottom-0 right-0 top-0 w-[55%] bg-gradient-to-r from-[#5E1D7B00] to-[#5E1D7B]" pointerEvents="none" />
        </Box>
        <Box className="relative ml-[28%] min-w-0 flex-1 flex flex-col items-center">
          <Txt className="text-center text-[15.5px] leading-tight text-white" style={{ fontFamily: 'PlayfairDisplay_500Medium_Italic' }}>{'Wedding or Event?\nStitch for the Whole Group'}</Txt>
          <Txt className="mt-1 text-center text-[10px] font-medium text-white/85">Bulk Orders • Matching Outfits • Best Price</Txt>
        </Box>
        <Box className="relative mr-2.5 ml-1 flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1.5">
          <Txt className="text-[11.5px] font-semibold text-[#1A1523]">Learn More</Txt>
          <I icon={ArrowRight} size={12} color="#1A1523" />
        </Box>
      </Btn>
    </Box>
  );
};

export default BulkOrderPromo;
