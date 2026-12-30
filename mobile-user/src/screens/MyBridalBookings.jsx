// Port of modules/customer/pages/MyBridalBookings.jsx
import React, { useEffect, useState } from "react";
import { useNavigate } from '../lib/nav';
import { ChevronRight, Crown, Plus } from "lucide-react-native";
import toast from '../lib/toast';
import api from "../lib/api";
import SafeImg from "../components/common/SafeImg";
import { BRIDAL_STATUS, TONE_CLASSES, apiError, formatDate, formatINR, isCancelError } from "../utils/bridal";
import { Page, TopBar, Loading } from "../components/shared/PartnerUI";
import { safeBack } from "../utils/navigation";
import { Box, Btn, I, Txt } from '../components/ui/primitives';
const MyBridalBookings = () => {
  const navigate = useNavigate();
  const [bookings, setBookings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  useEffect(() => {
    (async () => {
      try {
        const res = await api.get('/bridal/bookings/me');
        setBookings(res.data?.data || []);
      } catch (e) {
        if (!isCancelError(e)) toast.error(apiError(e, 'Could not load bookings'));
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);
  const header = <TopBar title="My Bridal Bookings" onBack={() => safeBack(navigate, '/user/profile')} right={<Btn onPress={() => navigate('/user/bridal')} hitSlop={8} className="flex items-center gap-1 text-[14px] font-semibold text-[#6A2A8C]"><I icon={Plus} size={15} /> New</Btn>} />;
  return <Page header={header} bg="bg-[#FBF9FC]" contentClassName="space-y-3 px-4 pb-10 pt-4">
                {isLoading ? <Loading label="" /> : bookings.length === 0 ? <Box className="flex flex-col items-center rounded-2xl bg-white p-8 text-center ring-1 ring-[#F0E6F6]">
                        <I icon={Crown} className="mx-auto text-[#C9A8DB]" size={36} />
                        <Txt className="mt-3 text-[16px] font-bold">No bridal bookings yet</Txt>
                        <Txt className="mt-1 text-[13.5px] text-gray-500">Book all your wedding outfits in one request.</Txt>
                        <Btn onPress={() => navigate('/user/bridal')} className="mt-4 rounded-xl bg-[#6A2A8C] px-5 py-3 text-[15px] font-semibold text-white">Book Bridal Stitching</Btn>
                    </Box> : bookings.map(b => {
        const st = BRIDAL_STATUS[b.status] || BRIDAL_STATUS.pending_review;
        const count = b.items?.reduce((s, i) => s + (i.quantity || 1), 0) || 0;
        return <Btn key={b._id} onPress={() => navigate(`/user/bridal/bookings/${b._id}`)} className="flex w-full gap-3 rounded-2xl bg-white p-3.5 text-left ring-1 ring-[#F0E6F6]">
                                <SafeImg src={b.items?.[0]?.outfitImage} alt="" className="h-20 w-16 shrink-0 rounded-xl object-cover" />
                                <Box className="min-w-0 flex-1">
                                    <Box className="flex items-center justify-between gap-2">
                                        <Txt className="truncate text-[15px] font-bold">{b.bookingId}</Txt>
                                        <Txt className={`shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-bold ring-1 ${TONE_CLASSES[st.tone]}`}>{st.label}</Txt>
                                    </Box>
                                    <Txt className="mt-0.5 truncate text-[13.5px] text-gray-600">{b.items?.map(i => i.outfitName).join(', ')}</Txt>
                                    <Txt className="mt-1 text-[12.5px] text-gray-400">{count} outfit{count > 1 ? 's' : ''} · Delivery {formatDate(b.confirmedDeliveryDate || b.requestedDeliveryDate)}</Txt>
                                    <Txt className="mt-1 text-[14.5px] font-bold">{formatINR(b.pricing?.totalAmount)}</Txt>
                                </Box>
                                <I icon={ChevronRight} size={18} className="mt-1 shrink-0 text-gray-400" />
                            </Btn>;
      })}
        </Page>;
};
export default MyBridalBookings;