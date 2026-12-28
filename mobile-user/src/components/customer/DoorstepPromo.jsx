// Port of DoorstepPromo in the web's modules/customer/components/home/HomeBottomSections.jsx.
// The app has no "Call a Measurement Expert" screen yet, so this opens the services list,
// where a home measurement visit is chosen while booking.
import React from 'react';
import { ArrowRight, Home } from 'lucide-react-native';
import { useNavigate } from '../../lib/nav';
import { Box, Txt, Btn, Img, I } from '../ui/primitives';

const DoorstepPromo = () => {
  const navigate = useNavigate();
  return (
    <Box className="px-4 mb-4">
      <Btn onPress={() => navigate('/user/services')} className="w-full">
        <Box className="w-full flex flex-row items-stretch rounded-2xl overflow-hidden border border-purple-100 bg-[#F4EAF9]">
          <Box className="w-[36%] relative">
            <Img src="/images/home/banner-perfect-fit.jpg" alt="" className="absolute inset-0 w-full h-full object-cover" />
          </Box>
          <Box className="flex-1 p-3">
            <Box className="flex flex-row items-center gap-1.5">
              <I icon={Home} size={16} color="#5A1A78" />
              <Txt className="text-[15px] font-bold text-[#5A1A78]">Doorstep Tailoring</Txt>
            </Box>
            <Txt className="mt-1 text-[11px] leading-snug text-gray-600">Expert visits you for measurements, with fabric pickup and delivery at home</Txt>
            <Box className="mt-2 self-start flex flex-row items-center gap-1 rounded-full bg-[#6A2385] px-3 py-1.5">
              <Txt className="text-[11px] font-semibold text-white">Book Home Visit</Txt>
              <I icon={ArrowRight} size={12} color="#fff" />
            </Box>
          </Box>
        </Box>
      </Btn>
    </Box>
  );
};

export default DoorstepPromo;
