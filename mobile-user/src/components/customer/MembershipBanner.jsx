// Port of modules/customer/components/MembershipBanner.jsx
import React from 'react';
import { ChevronRight, Crown } from 'lucide-react-native';
import { useNavigate } from '../../lib/nav';
import { Box, Txt, Btn, I } from '../ui/primitives';

/** VIP club card (Home and Profile). Active members see their plan and days left, others an invite to join. */
const MembershipBanner = ({ membership, className = '' }) => {
  const navigate = useNavigate();
  const plan = membership?.isActive ? membership.plan : null;
  const days = membership?.daysRemaining ?? 0;
  return (
    <Btn onPress={() => navigate('/user/membership')} className={`w-full text-left ${className}`}>
      <Box className="w-full rounded-2xl overflow-hidden bg-gradient-to-r from-[#200c3b] via-[#3d115e] to-[#7B1FA2] p-4">
        <Box className="flex flex-row items-center gap-3">
          <Box className="w-12 h-12 shrink-0 rounded-2xl bg-white/10 flex items-center justify-center">
            <I icon={Crown} size={26} strokeWidth={1.7} color="#FFB800" />
          </Box>
          <Box className="flex-1 min-w-0">
            <Txt className="text-[17px] font-bold leading-tight text-white" numberOfLines={1}>{plan ? plan.name : 'Sewzella Club'}</Txt>
            <Txt className="mt-1 text-[13px] leading-snug text-white/80">
              {plan ? 'Free delivery, special discounts & priority support' : 'Get free pickup, stitching discounts & VIP priority'}
            </Txt>
          </Box>
        </Box>
        <Box className="mt-3 pt-3 border-t border-white/15 flex flex-row items-center justify-between gap-3">
          <Txt className={`text-[13px] font-semibold ${plan ? 'text-emerald-300' : 'text-amber-300'}`}>
            {plan ? `Active · ${days} ${days === 1 ? 'day' : 'days'} left` : 'VIP membership'}
          </Txt>
          <Box className="shrink-0 flex flex-row items-center gap-1 rounded-full bg-white px-3.5 py-1.5">
            <Txt className="text-[13px] font-semibold text-[#3d115e]">{plan ? 'Manage VIP' : 'Explore Club'}</Txt>
            <I icon={ChevronRight} size={14} color="#3d115e" />
          </Box>
        </Box>
      </Box>
    </Btn>
  );
};

export default MembershipBanner;
