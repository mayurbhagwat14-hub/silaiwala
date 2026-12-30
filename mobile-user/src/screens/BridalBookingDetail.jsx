// Port of modules/customer/pages/BridalBookingDetail.jsx
import React, { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from '../lib/nav';
import { CalendarDays, Check, CheckCircle2, MapPin, Phone, Ruler, Scissors, Shirt, Truck } from "lucide-react-native";
import toast from '../lib/toast';
import api from "../lib/api";
import SafeImg from "../components/common/SafeImg";
import Razorpay from "../lib/razorpay";
import { confirm } from "../lib/alert";
import { prompt } from "../lib/prompt";
import { Page, TopBar, Loading } from "../components/shared/PartnerUI";
import { Linking } from 'react-native';
import useOnlinePayment from "../shared/hooks/useOnlinePayment";
import { BRIDAL_PROGRESS, BRIDAL_STATUS, TONE_CLASSES, apiError, formatDate, formatINR, isCancelError, progressIndex } from "../utils/bridal";
import { Txt, Box, Btn, I } from '../components/ui/primitives';
import Spin from '../components/ui/Spin';
const Row = ({
  label,
  children
}) => <Box className="flex justify-between gap-3 text-[14px]">{typeof label === 'string' ? <Txt className="text-gray-500">{label}</Txt> : <Box className="shrink-0 text-gray-500">{label}</Box>}<Txt className="flex-1 text-right font-semibold">{children}</Txt></Box>;
const Panel = ({
  title,
  children
}) => <Box className="rounded-2xl bg-white p-3.5 ring-1 ring-[#F0E6F6]">
        {title && <Txt className="mb-2.5 text-[15.5px] font-bold">{title}</Txt>}
        {children}
    </Box>;
const BridalBookingDetail = () => {
  const {
    id
  } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [booking, setBooking] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const onlinePayment = useOnlinePayment();
  const load = useCallback(async () => {
    try {
      const res = await api.get(`/bridal/bookings/${id}`);
      setBooking(res.data?.data || null);
    } catch (e) {
      if (!isCancelError(e)) toast.error(apiError(e, 'Could not load booking'));
    } finally {
      setIsLoading(false);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  const cancel = async () => {
    const reason = await prompt('Why are you cancelling? (optional)');
    if (reason === null) return;
    setBusy(true);
    try {
      const res = await api.patch(`/bridal/bookings/${id}/cancel`, {
        reason
      });
      setBooking(b => ({
        ...b,
        ...res.data.data,
        customer: b.customer
      }));
      toast.success('Booking cancelled');
    } catch (e) {
      if (!isCancelError(e)) toast.error(apiError(e, 'Could not cancel'));
    } finally {
      setBusy(false);
    }
  };
  const respond = async accept => {
    if (!accept && !(await confirm('Decline the new date? This will cancel your booking.'))) return;
    setBusy(true);
    try {
      const res = await api.patch(`/bridal/bookings/${id}/respond-proposal`, {
        accept
      });
      setBooking(b => ({
        ...b,
        ...res.data.data,
        customer: b.customer
      }));
      toast.success(accept ? 'Date accepted — pay the advance to confirm' : 'Booking cancelled');
    } catch (e) {
      if (!isCancelError(e)) toast.error(apiError(e, 'Could not send your response'));
    } finally {
      setBusy(false);
    }
  };
  const payAdvance = async () => {
    setBusy(true);
    try {
      const {
        data
      } = await api.post(`/bridal/bookings/${id}/advance/razorpay`);
      const order = data.data;
      const rzp = new Razorpay({
        key: order.key,
        amount: order.amount,
        currency: order.currency || 'INR',
        order_id: order.id,
        name: 'Bridal Booking',
        description: `Advance for ${booking.bookingId}`,
        prefill: {
          name: booking.customer?.name,
          email: booking.customer?.email,
          contact: booking.customer?.phone
        },
        theme: {
          color: '#6A2A8C'
        },
        handler: async resp => {
          const t = toast.loading('Confirming payment…');
          try {
            const v = await api.post(`/bridal/bookings/${id}/advance/verify`, resp);
            setBooking(b => ({
              ...b,
              ...v.data.data,
              customer: b.customer
            }));
            toast.success('Advance paid! Your booking is confirmed.', {
              id: t
            });
          } catch (e) {
            toast.error(apiError(e, 'Payment received but confirmation failed. Please contact support.'), {
              id: t
            });
            load();
          } finally {
            setBusy(false);
          }
        }
      });
      // The native sheet is closed in both cases: payment failed or customer closed it
      rzp.on('payment.failed', r => {
        toast.error(`Payment failed: ${r.error?.description || 'Cancelled'}`);
        setBusy(false);
      });
      rzp.open();
    } catch (e) {
      if (!isCancelError(e)) toast.error(apiError(e, e?.message || 'Could not start payment'));
      setBusy(false);
    }
  };
  const header = <TopBar title="Your Booking" subtitle={booking ? `${booking.bookingId} · ${booking.items.length} outfit${booking.items.length > 1 ? 's' : ''}` : ''} onBack={() => navigate('/user/bridal/bookings', { replace: true })} />;
  if (isLoading) return <Page header={header}><Loading label="" /></Page>;
  if (!booking) {
    return <Page header={header} contentClassName="flex flex-col items-center px-6 py-24 text-center">
                <Txt className="text-[16px] font-bold">Booking not found</Txt>
                <Btn onPress={() => navigate('/user/bridal/bookings')} className="mt-4 rounded-xl bg-[#6A2A8C] px-5 py-3 font-semibold text-white">My Bookings</Btn>
            </Page>;
  }
  const st = BRIDAL_STATUS[booking.status] || BRIDAL_STATUS.pending_review;
  const pIdx = progressIndex(booking.status);
  const isClosed = ['rejected', 'cancelled'].includes(booking.status);
  const canCancel = ['pending_review', 'date_proposed', 'awaiting_payment'].includes(booking.status);
  const p = booking.pricing || {};

  // Assigned people, one row each (a tailor may own several outfits)
  const team = [];
  const seenTailors = new Set();
  for (const it of booking.items) {
    const t = it.tailor;
    if (!t?._id || seenTailors.has(t._id)) continue;
    seenTailors.add(t._id);
    const outfits = booking.items.filter(x => x.tailor?._id === t._id).map(x => x.outfitName).join(', ');
    team.push({
      role: 'Your Tailor',
      person: t,
      sub: outfits,
      icon: Scissors
    });
  }
  if (booking.executive?._id) {
    team.push({
      role: 'Measurement Executive',
      person: booking.executive,
      sub: `Home visit · ${formatDate(booking.homeVisit?.date)}, ${booking.homeVisit?.timeSlot}`,
      icon: Ruler
    });
  }
  if (booking.deliveryPartner?._id) {
    team.push({
      role: 'Delivery Partner',
      person: booking.deliveryPartner,
      sub: 'Pickup & delivery',
      icon: Truck
    });
  }
  const footer = booking.status === 'awaiting_payment' ? <Box className="border-t border-[#F0E6F6] bg-white text-[#1E1529]">
                    <Box className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
                        <Box className="shrink-0">
                            <Txt className="text-[12px] text-gray-500">Advance ({p.advancePercentage}%)</Txt>
                            <Txt className="text-[17px] font-bold">{formatINR(p.advanceAmount)}</Txt>
                        </Box>
                        {onlinePayment && <Btn onPress={payAdvance} disabled={busy} className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#6A2A8C] text-[16px] font-semibold text-white disabled:opacity-50">
                            {busy ? <Spin size={18} className="animate-spin" /> : 'Pay Advance'}
                        </Btn>}
                    </Box>
                </Box> : null;
  return <Page header={header} footer={footer} bg="bg-[#FBF9FC]" contentClassName="space-y-3.5 px-4 pb-10 pt-4">
                {location.state?.justCreated && booking.status === 'pending_review' && <Box className="flex flex-col items-center rounded-2xl bg-white p-5 text-center ring-1 ring-[#F0E6F6]">
                        <I icon={CheckCircle2} className="mx-auto text-emerald-500" size={44} />
                        <Txt className="mt-2 text-[18px] font-bold">Booking Request Submitted!</Txt>
                        <Txt className="mt-1 text-[13.5px] text-gray-500">Your request has been sent to admin. You'll be notified once it's reviewed.</Txt>
                        <Txt className="mx-auto mt-3 inline-block rounded-xl bg-[#F3E9F9] px-4 py-2 text-[15px] font-bold text-[#6A2A8C]">Request ID: {booking.bookingId}</Txt>
                    </Box>}

                <Panel>
                    <Box className="flex items-center justify-between gap-2">
                        <Txt className={`rounded-full px-2.5 py-1 text-[12.5px] font-bold ring-1 ${TONE_CLASSES[st.tone]}`}>{st.label}</Txt>
                        <Txt className="text-[12.5px] text-gray-400">{formatDate(booking.createdAt)}</Txt>
                    </Box>
                    <Txt className="mt-2 text-[14px] text-gray-600">{st.hint}</Txt>
                    {booking.status === 'rejected' && booking.rejectionReason && <Txt className="mt-2 rounded-xl bg-rose-50 p-3 text-[13.5px] text-rose-700">Reason: {booking.rejectionReason}</Txt>}
                    {booking.adminNote && !isClosed && <Txt className="mt-2 rounded-xl bg-[#F6F2F9] p-3 text-[13.5px] text-[#4B3A57]">Note from admin: {booking.adminNote}</Txt>}

                    {!isClosed && <Box className="mt-4 flex items-start">
                            {BRIDAL_PROGRESS.map((s, i) => <React.Fragment key={s.key}>
                                    <Box className="flex w-14 shrink-0 flex-col items-center">
                                        <Box className={`flex h-7 w-7 items-center justify-center rounded-full ${i <= pIdx ? 'bg-[#6A2A8C] text-white' : 'bg-[#F3E9F9] text-[#C9A8DB]'}`}>
                                            {i < pIdx || i === pIdx && booking.status === 'delivered' ? <I icon={Check} size={14} strokeWidth={3} /> : <Box className={`h-2 w-2 rounded-full ${i <= pIdx ? 'bg-white' : 'bg-[#C9A8DB]'}`} />}
                                        </Box>
                                        <Txt className={`mt-1 text-center text-[11px] font-semibold leading-tight ${i <= pIdx ? 'text-[#6A2A8C]' : 'text-gray-400'}`}>{s.label}</Txt>
                                    </Box>
                                    {i < BRIDAL_PROGRESS.length - 1 && <Box className={`mt-3.5 h-0.5 flex-1 ${i < pIdx ? 'bg-[#6A2A8C]' : 'bg-[#F3E9F9]'}`} />}
                                </React.Fragment>)}
                        </Box>}
                </Panel>

                {team.length > 0 && !isClosed && <Panel title="Your Team">
                        <Box className="space-y-2.5">
                            {team.map(m => <Box key={`${m.role}-${m.person._id}`} className="flex items-center gap-3">
                                    <Box className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#F3E9F9] text-[#6A2A8C]">
                                        {m.person.profileImage && !m.person.profileImage.includes('default') ? <SafeImg src={m.person.profileImage} fallbackText={m.person.name} alt="" className="h-full w-full object-cover" /> : <I icon={m.icon} size={18} />}
                                    </Box>
                                    <Box className="min-w-0 flex-1">
                                        <Txt className="text-[12px] font-semibold text-gray-400">{m.role}</Txt>
                                        <Txt className="truncate text-[15px] font-bold">{m.person.shopName || m.person.name}</Txt>
                                        {m.sub && <Txt className="truncate text-[12.5px] text-gray-500">{m.sub}</Txt>}
                                    </Box>
                                    {m.person.phone && <Btn onPress={() => Linking.openURL(`tel:${m.person.phone}`)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F3E9F9] text-[#6A2A8C]"><I icon={Phone} size={17} /></Btn>}
                                </Box>)}
                        </Box>
                    </Panel>}

                {booking.status === 'date_proposed' && booking.adminProposal?.deliveryDate && <Box className="rounded-2xl bg-[#FBF7FD] p-4 ring-2 ring-[#6A2A8C]">
                        <Txt className="text-[15.5px] font-bold">Your date isn't available</Txt>
                        <Txt className="mt-1 text-[14px] text-gray-600">
                            You asked for <Txt>{formatDate(booking.requestedDeliveryDate)}</Txt>. We can deliver by{' '}
                            <Txt className="text-[#6A2A8C]">{formatDate(booking.adminProposal.deliveryDate)}</Txt>.
                        </Txt>
                        {booking.adminProposal.message && <Txt className="mt-2 rounded-xl bg-white p-3 text-[13.5px] text-[#4B3A57]">"{booking.adminProposal.message}"</Txt>}
                        <Txt className="mt-2 text-[13.5px] text-gray-600">Total {formatINR(p.totalAmount)} · Advance {formatINR(p.advanceAmount)}</Txt>
                        <Box className="mt-3 grid grid-cols-2 gap-2">
                            <Btn onPress={() => respond(false)} disabled={busy} className="rounded-xl bg-white py-3 text-[15px] font-semibold text-rose-500 ring-1 ring-rose-200 disabled:opacity-50">Decline</Btn>
                            <Btn onPress={() => respond(true)} disabled={busy} className="rounded-xl bg-[#6A2A8C] py-3 text-[15px] font-semibold text-white disabled:opacity-50">Accept Date</Btn>
                        </Box>
                    </Box>}

                <Panel title="Outfits">
                    <Box>
                        {booking.items.map((it, i) => <Box key={it._id} className={`flex gap-3 ${i ? 'border-t border-[#F3ECF7] pt-2.5' : ''} ${i < booking.items.length - 1 ? 'pb-2.5' : ''}`}>
                                <SafeImg src={it.outfitImage} alt="" className="h-16 w-[52px] shrink-0 rounded-lg object-cover" />
                                <Box className="min-w-0 flex-1">
                                    <Txt className="truncate text-[14.5px] font-bold">{it.outfitName} <Txt className="font-medium text-gray-400">× {it.quantity}</Txt></Txt>
                                    <Txt className="truncate text-[12.5px] text-gray-500">{it.fabricSource === 'tailor' ? `Fabric: ${it.fabricName}` : 'Own fabric (pickup)'}</Txt>
                                    {booking.trialSchedule === 'separate' && it.trialDate && <Txt className="text-[12.5px] text-gray-500">Trial: {formatDate(it.trialDate)}, {it.trialTimeSlot}</Txt>}
                                    {it.tailor && <Txt className="text-[12.5px] font-semibold text-[#6A2A8C]">Tailor: {it.tailor.shopName || it.tailor.name}</Txt>}
                                    {it.progress && it.progress !== 'pending' && <Txt className="text-[12.5px] font-semibold text-emerald-600">{{
                  in_progress: 'Stitching in progress',
                  fitting: 'Ready for fitting',
                  ready: 'Ready'
                }[it.progress]}</Txt>}
                                </Box>
                                <Txt className="text-[14px] font-semibold">{formatINR((it.unitPrice + (it.fabricSource === 'tailor' ? it.fabricPrice : 0)) * it.quantity)}</Txt>
                            </Box>)}
                    </Box>
                </Panel>

                <Panel title="Schedule">
                    <Box className="space-y-2">
                        <Row label={<Box className="flex items-center gap-1.5"><I icon={Ruler} size={14} /> Measurement</Box>}>
                            {booking.measurementMode === 'home_visit' ? `Home visit · ${formatDate(booking.homeVisit?.date)}, ${booking.homeVisit?.timeSlot}` : 'Entered by you'}
                        </Row>
                        {booking.trialSchedule === 'common' && <Row label={<Box className="flex items-center gap-1.5"><I icon={Shirt} size={14} /> Trial</Box>}>{formatDate(booking.trialDate)}, {booking.trialTimeSlot}</Row>}
                        <Row label={<Box className="flex items-center gap-1.5"><I icon={CalendarDays} size={14} /> Delivery</Box>}>
                            {booking.confirmedDeliveryDate ? formatDate(booking.confirmedDeliveryDate) : `${formatDate(booking.requestedDeliveryDate)} (requested)`}
                        </Row>
                        <Row label={<Box className="flex items-center gap-1.5"><I icon={MapPin} size={14} /> Address</Box>}>{booking.address?.street}, {booking.address?.city}</Row>
                    </Box>
                </Panel>

                <Panel title="Payment">
                    <Box className="space-y-2">
                        <Row label="Stitching">{formatINR(p.stitchingTotal)}</Row>
                        {p.fabricTotal > 0 && <Row label="Tailor fabric">{formatINR(p.fabricTotal)}</Row>}
                        {p.platformFee > 0 && <Row label="Platform fee">{formatINR(p.platformFee)}</Row>}
                        {booking.measurementMode === 'home_visit' && <Row label="Home visit charge">{booking.status === 'pending_review' ? <Txt className="text-[#6A2A8C]">Set by admin</Txt> : formatINR(p.visitCharge)}</Row>}
                        {p.adjustment ? <Row label="Adjustment">{p.adjustment > 0 ? '+' : '−'}{formatINR(Math.abs(p.adjustment))}</Row> : null}
                        <Box className="border-t border-dashed border-[#E6DAEE] pt-2">
                            <Row label={<Txt className="font-bold text-[#1E1529]">Total</Txt>}><Txt className="text-[16px]">{formatINR(p.totalAmount)}</Txt></Row>
                        </Box>
                        <Row label={`Advance (${p.advancePercentage}%)`}>
                            {formatINR(p.advanceAmount)} {booking.advancePayment?.status === 'paid' && <Txt className="ml-1 text-emerald-600">· Paid</Txt>}
                        </Row>
                        <Row label="Pay at delivery">{formatINR(p.remainingAmount)}</Row>
                    </Box>
                </Panel>

                {booking.timeline?.length > 0 && <Panel title="Updates">
                        <Box className="space-y-3">
                            {[...booking.timeline].reverse().map((t, i) => <Box key={t._id || i} className="flex gap-3">
                                    <Box className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${i === 0 ? 'bg-[#6A2A8C]' : 'bg-[#D9C4E6]'}`} />
                                    <Box>
                                        <Txt className="text-[14px] font-semibold">{t.message}</Txt>
                                        <Txt className="text-[12px] text-gray-400">{new Date(t.at).toLocaleString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  hour: 'numeric',
                  minute: '2-digit'
                })}</Txt>
                                    </Box>
                                </Box>)}
                        </Box>
                    </Panel>}

                {canCancel && <Btn onPress={cancel} disabled={busy} className="w-full py-2 text-[14.5px] font-semibold text-rose-500 disabled:opacity-50">
                        Cancel Booking
                    </Btn>}
        </Page>;
};
export default BridalBookingDetail;
