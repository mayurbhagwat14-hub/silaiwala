// Port of modules/customer/pages/ExecutiveVisitDetail.jsx
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from '../lib/nav';
import { CalendarDays, ChevronRight, Crown, KeyRound, MapPin, Package, Phone, RefreshCw, User } from "lucide-react-native";
import toast from '../lib/toast';
import api from "../lib/api";
import { Linking } from 'react-native';
import { confirm } from "../lib/alert";
import { Page, TopBar, Loading } from "../components/shared/PartnerUI";
import SafeImg from "../components/common/SafeImg";
import { apiError, formatDate, formatINR, isCancelError } from "../utils/bridal";
import { VISIT_STATUS, VISIT_STEPS, addressLine, useVisitSocket, visitStepIndex } from "../shared/utils/executiveVisit";
import VisitLiveMap from "../components/shared/VisitLiveMap";
import { VisitStatusPill } from "./ExecutiveVisitRequest";
import { payVisitCharge } from "../utils/visitPayment";
import { Box, Txt, Btn, I } from '../components/ui/primitives';
import Spin from '../components/ui/Spin';
const Card = ({
  className = '',
  children
}) => <Box className={`rounded-2xl bg-white p-4 ring-1 ring-[#F0E6F6] ${className}`}>{children}</Box>;
const ExecutiveVisitDetail = () => {
  const {
    id
  } = useParams();
  const navigate = useNavigate();
  const [visit, setVisit] = useState(null);
  const [liveLocation, setLiveLocation] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isPaying, setIsPaying] = useState(false);
  const load = useCallback(async () => {
    try {
      const res = await api.get(`/executive-visits/${id}`);
      setVisit(res.data.data);
      if (res.data.data?.executiveLocation?.latitude) setLiveLocation(res.data.data.executiveLocation);
    } catch (e) {
      if (!isCancelError(e)) toast.error(apiError(e, 'Could not load the visit'));
    } finally {
      setIsLoading(false);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  useVisitSocket(id, {
    onUpdate: () => load(),
    onLocation: d => setLiveLocation({
      latitude: d.latitude,
      longitude: d.longitude,
      updatedAt: d.updatedAt
    })
  });
  const pay = async () => {
    setIsPaying(true);
    try {
      const paid = await payVisitCharge(visit);
      if (paid) {
        setVisit(v => ({
          ...v,
          ...paid
        }));
        toast.success('Payment received! Admin will assign an executive.');
      }
    } catch (e) {
      if (!isCancelError(e)) toast.error(apiError(e, e?.message || 'Payment could not be completed'));
      load();
    } finally {
      setIsPaying(false);
    }
  };
  const cancel = async () => {
    const paidOnline = visit?.visitChargePayment?.method === 'online' && visit?.visitChargePayment?.status === 'paid';
    if (!(await confirm(paidOnline ? `Cancel this visit request? ${formatINR(visit.visitCharge)} will be refunded to your wallet.` : 'Cancel this visit request?'))) return;
    setIsCancelling(true);
    try {
      const res = await api.patch(`/executive-visits/${id}/cancel`, {});
      setVisit(v => ({
        ...v,
        ...res.data.data
      }));
      toast.success(res.data.refunded ? `Visit cancelled · ${formatINR(res.data.refunded)} refunded to wallet` : 'Visit cancelled');
    } catch (e) {
      toast.error(apiError(e, 'Could not cancel'));
    } finally {
      setIsCancelling(false);
    }
  };
  const header = <TopBar title="Executive Visit" subtitle={visit?.requestId || ''} onBack={() => navigate('/user/executive-visit', { replace: true })} right={<Btn onPress={load} accessibilityLabel="Refresh" className="flex h-9 w-9 items-center justify-center rounded-full"><I icon={RefreshCw} size={17} color="#1E1529" /></Btn>} />;
  if (isLoading) return <Page header={header}><Loading label="" /></Page>;
  if (!visit) {
    return <Page header={header} contentClassName="flex flex-col items-center gap-3 px-6 py-24 text-center">
                <Txt className="text-gray-500">Visit not found</Txt>
                <Btn onPress={() => navigate('/user/executive-visit')} className="font-semibold text-[#6A2A8C]">Back</Btn>
            </Page>;
  }
  const st = VISIT_STATUS[visit.status] || VISIT_STATUS.pending;
  const stepIdx = visitStepIndex(visit.status);
  const closed = ['rejected', 'cancelled'].includes(visit.status);
  const showMap = ['on_the_way', 'arrived'].includes(visit.status);
  const exec = visit.executive;
  return <Page header={header} bg="bg-[#FBF9FC]" contentClassName="space-y-4 px-4 pb-10 pt-4">
                <Card>
                    <Box className="flex items-center justify-between gap-3">
                        <VisitStatusPill status={visit.status} />
                        <Txt className="text-[13px] text-gray-500">{formatDate(visit.preferredDate)} · {visit.preferredTimeSlot}</Txt>
                    </Box>
                    <Txt className="mt-2 text-[14px] text-gray-600">{visit.status === 'rejected' ? visit.rejectionReason : st.hint}</Txt>
                    {!closed && <Box className="mt-4 flex items-center">
                            {VISIT_STEPS.map((s, i) => <React.Fragment key={s.key}>
                                    <Box className="flex flex-col items-center">
                                        <Box className={`h-3 w-3 rounded-full ${i <= stepIdx ? 'bg-[#6A2A8C]' : 'bg-[#E8DCEF]'}`} />
                                        <Txt className={`mt-1.5 w-14 text-center text-[11px] leading-tight ${i <= stepIdx ? 'font-semibold text-[#6A2A8C]' : 'text-gray-400'}`}>{s.label}</Txt>
                                    </Box>
                                    {i < VISIT_STEPS.length - 1 && <Box className={`mb-5 h-0.5 flex-1 ${i < stepIdx ? 'bg-[#6A2A8C]' : 'bg-[#E8DCEF]'}`} />}
                                </React.Fragment>)}
                        </Box>}
                </Card>

                {visit.status === 'awaiting_payment' && <Card className="ring-amber-200">
                        <Txt className="text-[15.5px] font-bold">Pay {formatINR(visit.visitCharge)} to confirm your visit</Txt>
                        <Txt className="mt-1 text-[13.5px] text-gray-600">Your request goes to our team only after the visit charge is paid. Unpaid requests are cancelled after 30 minutes. If we can't take the visit, the money comes back to your wallet.</Txt>
                        <Btn disabled={isPaying} onPress={pay} className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6A2A8C] py-3 text-[15px] font-semibold text-white disabled:opacity-60">
                            {isPaying && <Spin size={17} className="animate-spin" />}
                            Pay {formatINR(visit.visitCharge)}
                        </Btn>
                    </Card>}

                {visit.visitOtp && <Box className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-[#6A2A8C] to-[#8E44AD] p-4 text-white">
                        <Box className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15"><I icon={KeyRound} size={21} /></Box>
                        <Box className="flex-1">
                            <Txt className="text-[13px] text-white/80">Visit OTP — share only at your door</Txt>
                            <Txt className="text-[26px] font-bold tracking-[0.35em]">{visit.visitOtp}</Txt>
                        </Box>
                    </Box>}

                {showMap && <VisitLiveMap address={visit.address} location={liveLocation} />}

                {exec && !closed && <Card className="flex items-center gap-3">
                        <Box className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#F3E9F9] text-[#6A2A8C]">
                            <SafeImg src={exec.profileImage} alt="" className="h-full w-full object-cover" fallback={<I icon={User} size={22} />} />
                        </Box>
                        <Box className="min-w-0 flex-1">
                            <Txt className="truncate text-[15.5px] font-semibold">{exec.name}</Txt>
                            <Txt className="text-[13px] text-gray-500">Your measurement executive</Txt>
                        </Box>
                        {exec.phone && visit.status !== 'completed' && <Btn onPress={() => Linking.openURL(`tel:${exec.phone}`)} className="flex items-center gap-1.5 rounded-xl bg-[#6A2A8C] px-3.5 py-2.5 text-[13.5px] font-semibold text-white"><I icon={Phone} size={14} /> Call</Btn>}
                    </Card>}

                {visit.placedOrders?.length > 0 && <Card>
                        <Txt className="mb-2.5 text-[15.5px] font-bold">Orders placed for you</Txt>
                        <Box className="space-y-2">
                            {visit.placedOrders.map(o => <Btn key={o._id || o.reference} onPress={() => navigate(o.kind === 'bridal' ? `/user/bridal/bookings/${o.bridalBooking}` : `/user/orders/${o.order}/track`)} className="flex w-full items-center gap-3 rounded-xl bg-[#FBF7FD] p-3 text-left">
                                    <Box className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-[#6A2A8C]">{o.kind === 'bridal' ? <I icon={Crown} size={17} /> : <I icon={Package} size={17} />}</Box>
                                    <Box className="min-w-0 flex-1">
                                        <Txt className="block truncate text-[14.5px] font-semibold">{o.title}</Txt>
                                        <Txt className="block text-[12.5px] text-gray-500">{o.reference}{o.amount ? ` · ${formatINR(o.amount)}` : ''}</Txt>
                                    </Box>
                                    <I icon={ChevronRight} size={17} className="text-gray-400" />
                                </Btn>)}
                        </Box>
                        <Txt className="mt-2.5 text-[12.5px] text-gray-500">Open each order to review and pay. Stitching orders are paid after the tailor accepts; bridal bookings after admin accepts.</Txt>
                    </Card>}

                <Card className="space-y-2.5 text-[14px]">
                    <Box className="flex gap-2.5"><I icon={User} size={16} className="mt-0.5 shrink-0 text-gray-400" /><Txt className="flex-1">{visit.contactName} · {visit.contactPhone}</Txt></Box>
                    <Box className="flex gap-2.5"><I icon={MapPin} size={16} className="mt-0.5 shrink-0 text-gray-400" /><Txt className="flex-1">{addressLine(visit.address)}</Txt></Box>
                    <Box className="flex gap-2.5"><I icon={CalendarDays} size={16} className="mt-0.5 shrink-0 text-gray-400" /><Txt className="flex-1">{formatDate(visit.preferredDate)}, {visit.preferredTimeSlot}</Txt></Box>
                    {visit.interests?.length > 0 && <Box className="flex flex-wrap gap-1.5 pt-1">
                            {visit.interests.map(i => <Txt key={i} className="rounded-full bg-[#F3E9F9] px-2.5 py-0.5 text-[12.5px] font-semibold text-[#6A2A8C]">{i}</Txt>)}
                        </Box>}
                    {visit.notes && <Txt className="rounded-xl bg-gray-50 p-3 text-[13.5px] text-gray-600">{visit.notes}</Txt>}
                    <Txt className="border-t border-gray-100 pt-2.5 text-[13.5px]">
                        Visit charge: <Txt>{visit.visitCharge > 0 ? formatINR(visit.visitCharge) : 'Free'}</Txt>
                        {visit.visitChargePayment?.status === 'refunded' ? <Txt className="text-sky-600"> · refunded to wallet</Txt> : visit.visitChargePayment?.method === 'online' && visit.visitChargePayment?.status === 'paid' ? <Txt className="text-emerald-600"> · paid online</Txt> : ['cash', 'upi'].includes(visit.visitChargePayment?.method) ? <Txt className="text-emerald-600"> · paid by {visit.visitChargePayment.method.toUpperCase()}</Txt> : visit.status === 'awaiting_payment' ? <Txt className="text-amber-600"> · not paid yet</Txt> : null}
                    </Txt>
                </Card>

                {visit.timeline?.length > 0 && <Card>
                        <Txt className="mb-2.5 text-[15.5px] font-bold">Updates</Txt>
                        <Box className="space-y-2.5">
                            {[...visit.timeline].reverse().map((t, i) => <Box key={t._id || i} className="flex gap-2.5 text-[13.5px]">
                                    <Box className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i === 0 ? 'bg-[#6A2A8C]' : 'bg-gray-300'}`} />
                                    <Box className="min-w-0 flex-1">
                                        <Txt>{t.message}</Txt>
                                        <Txt className="block text-[12px] text-gray-400">{new Date(t.at).toLocaleString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  hour: 'numeric',
                  minute: '2-digit'
                })}</Txt>
                                    </Box>
                                </Box>)}
                        </Box>
                    </Card>}

                {['awaiting_payment', 'pending', 'assigned', 'on_the_way'].includes(visit.status) && <Btn disabled={isCancelling} onPress={cancel} className="w-full rounded-2xl py-3 text-[14.5px] font-semibold text-rose-600 ring-1 ring-rose-200 disabled:opacity-60">
                        {isCancelling ? 'Cancelling…' : 'Cancel request'}
                    </Btn>}
        </Page>;
};
export default ExecutiveVisitDetail;
