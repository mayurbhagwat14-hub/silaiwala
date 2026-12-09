import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Check, CheckCircle2, Loader2, MapPin, Phone, Ruler, Scissors, Shirt, Truck } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../utils/api';
import { getImageUrl } from '../../../utils/imageUrl';
import { createRazorpayInstance, resolveRazorpayKey } from '../../../utils/razorpay';
import useOnlinePayment from '../../../shared/hooks/useOnlinePayment';
import {
    BRIDAL_PROGRESS, BRIDAL_STATUS, TONE_CLASSES, apiError, formatDate, formatINR, isCancelError, progressIndex,
} from '../utils/bridal';

const PLACEHOLDER = 'https://placehold.co/120x150/f3e9f9/6a2a8c?text=Bridal';

const Row = ({ label, children }) => (
    <p className="flex justify-between gap-3 text-[14px]"><span className="text-gray-500">{label}</span><span className="text-right font-semibold">{children}</span></p>
);

const Box = ({ title, children }) => (
    <section className="rounded-2xl bg-white p-3.5 ring-1 ring-[#F0E6F6]">
        {title && <h2 className="mb-2.5 text-[15.5px] font-bold">{title}</h2>}
        {children}
    </section>
);

const BridalBookingDetail = () => {
    const { id } = useParams();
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

    useEffect(() => { load(); }, [load]);

    const cancel = async () => {
        const reason = window.prompt('Why are you cancelling? (optional)') ?? null;
        if (reason === null) return;
        setBusy(true);
        try {
            const res = await api.patch(`/bridal/bookings/${id}/cancel`, { reason });
            setBooking((b) => ({ ...b, ...res.data.data, customer: b.customer }));
            toast.success('Booking cancelled');
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Could not cancel'));
        } finally {
            setBusy(false);
        }
    };

    const respond = async (accept) => {
        if (!accept && !window.confirm('Decline the new date? This will cancel your booking.')) return;
        setBusy(true);
        try {
            const res = await api.patch(`/bridal/bookings/${id}/respond-proposal`, { accept });
            setBooking((b) => ({ ...b, ...res.data.data, customer: b.customer }));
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
            const { data } = await api.post(`/bridal/bookings/${id}/advance/razorpay`);
            const order = data.data;
            const rzp = await createRazorpayInstance({
                key: resolveRazorpayKey(order),
                amount: order.amount,
                currency: order.currency || 'INR',
                order_id: order.id,
                name: 'Bridal Booking',
                description: `Advance for ${booking.bookingId}`,
                prefill: { name: booking.customer?.name, email: booking.customer?.email, contact: booking.customer?.phone },
                theme: { color: '#6A2A8C' },
                handler: async (resp) => {
                    const t = toast.loading('Confirming payment…');
                    try {
                        const v = await api.post(`/bridal/bookings/${id}/advance/verify`, resp);
                        setBooking((b) => ({ ...b, ...v.data.data, customer: b.customer }));
                        toast.success('Advance paid! Your booking is confirmed.', { id: t });
                    } catch (e) {
                        toast.error(apiError(e, 'Payment received but confirmation failed. Please contact support.'), { id: t });
                        load();
                    } finally {
                        setBusy(false);
                    }
                },
                modal: { ondismiss: () => setBusy(false) },
            });
            rzp.on('payment.failed', (r) => toast.error(`Payment failed: ${r.error?.description || 'Cancelled'}`));
            rzp.open();
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, e?.message || 'Could not start payment'));
            setBusy(false);
        }
    };

    if (isLoading) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="animate-spin text-[#6A2A8C]" size={28} /></div>;
    if (!booking) {
        return (
            <div className="flex min-h-screen flex-col items-center justify-center p-6 text-center">
                <p className="text-[16px] font-bold">Booking not found</p>
                <button type="button" onClick={() => navigate('/user/bridal/bookings')} className="mt-4 rounded-xl bg-[#6A2A8C] px-5 py-3 font-semibold text-white">My Bookings</button>
            </div>
        );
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
        const outfits = booking.items.filter((x) => x.tailor?._id === t._id).map((x) => x.outfitName).join(', ');
        team.push({ role: 'Your Tailor', person: t, sub: outfits, icon: Scissors });
    }
    if (booking.executive?._id) {
        team.push({ role: 'Measurement Executive', person: booking.executive, sub: `Home visit · ${formatDate(booking.homeVisit?.date)}, ${booking.homeVisit?.timeSlot}`, icon: Ruler });
    }
    if (booking.deliveryPartner?._id) {
        team.push({ role: 'Delivery Partner', person: booking.deliveryPartner, sub: 'Pickup & delivery', icon: Truck });
    }

    return (
        <div className="min-h-screen bg-[#FBF9FC] pb-28 font-sans text-[#1E1529]">
            <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-[#F3ECF7] bg-white/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur">
                <button type="button" onClick={() => navigate('/user/bridal/bookings')} aria-label="Go back" className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#F5EEF9]"><ArrowLeft size={21} /></button>
                <div className="min-w-0 flex-1">
                    <h1 className="truncate text-[18px] font-bold leading-tight">Your Booking</h1>
                    <p className="truncate text-[13px] text-gray-500">{booking.bookingId} · {booking.items.length} outfit{booking.items.length > 1 ? 's' : ''}</p>
                </div>
            </header>

            <div className="mx-auto max-w-xl space-y-3.5 px-4 pt-4">
                {location.state?.justCreated && booking.status === 'pending_review' && (
                    <div className="rounded-2xl bg-white p-5 text-center ring-1 ring-[#F0E6F6]">
                        <CheckCircle2 className="mx-auto text-emerald-500" size={44} />
                        <p className="mt-2 text-[18px] font-bold">Booking Request Submitted!</p>
                        <p className="mt-1 text-[13.5px] text-gray-500">Your request has been sent to admin. You'll be notified once it's reviewed.</p>
                        <p className="mx-auto mt-3 inline-block rounded-xl bg-[#F3E9F9] px-4 py-2 text-[15px] font-bold text-[#6A2A8C]">Request ID: {booking.bookingId}</p>
                    </div>
                )}

                <Box>
                    <div className="flex items-center justify-between gap-2">
                        <span className={`rounded-full px-2.5 py-1 text-[12.5px] font-bold ring-1 ${TONE_CLASSES[st.tone]}`}>{st.label}</span>
                        <span className="text-[12.5px] text-gray-400">{formatDate(booking.createdAt)}</span>
                    </div>
                    <p className="mt-2 text-[14px] text-gray-600">{st.hint}</p>
                    {booking.status === 'rejected' && booking.rejectionReason && (
                        <p className="mt-2 rounded-xl bg-rose-50 p-3 text-[13.5px] text-rose-700">Reason: {booking.rejectionReason}</p>
                    )}
                    {booking.adminNote && !isClosed && (
                        <p className="mt-2 rounded-xl bg-[#F6F2F9] p-3 text-[13.5px] text-[#4B3A57]">Note from admin: {booking.adminNote}</p>
                    )}

                    {!isClosed && (
                        <div className="mt-4 flex items-start">
                            {BRIDAL_PROGRESS.map((s, i) => (
                                <React.Fragment key={s.key}>
                                    <div className="flex w-14 shrink-0 flex-col items-center">
                                        <span className={`flex h-7 w-7 items-center justify-center rounded-full ${i <= pIdx ? 'bg-[#6A2A8C] text-white' : 'bg-[#F3E9F9] text-[#C9A8DB]'}`}>
                                            {i < pIdx || (i === pIdx && booking.status === 'delivered') ? <Check size={14} strokeWidth={3} /> : <span className="h-2 w-2 rounded-full bg-current" />}
                                        </span>
                                        <span className={`mt-1 text-center text-[11px] font-semibold leading-tight ${i <= pIdx ? 'text-[#6A2A8C]' : 'text-gray-400'}`}>{s.label}</span>
                                    </div>
                                    {i < BRIDAL_PROGRESS.length - 1 && <span className={`mt-3.5 h-0.5 flex-1 ${i < pIdx ? 'bg-[#6A2A8C]' : 'bg-[#F3E9F9]'}`} />}
                                </React.Fragment>
                            ))}
                        </div>
                    )}
                </Box>

                {team.length > 0 && !isClosed && (
                    <Box title="Your Team">
                        <div className="space-y-2.5">
                            {team.map((m) => (
                                <div key={`${m.role}-${m.person._id}`} className="flex items-center gap-3">
                                    <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#F3E9F9] text-[#6A2A8C]">
                                        {m.person.profileImage && !m.person.profileImage.includes('default')
                                            ? <img src={getImageUrl(m.person.profileImage)} alt="" className="h-full w-full object-cover" />
                                            : <m.icon size={18} />}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-[12px] font-semibold text-gray-400">{m.role}</p>
                                        <p className="truncate text-[15px] font-bold">{m.person.shopName || m.person.name}</p>
                                        {m.sub && <p className="truncate text-[12.5px] text-gray-500">{m.sub}</p>}
                                    </div>
                                    {m.person.phone && (
                                        <a href={`tel:${m.person.phone}`} aria-label={`Call ${m.role}`} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F3E9F9] text-[#6A2A8C]"><Phone size={17} /></a>
                                    )}
                                </div>
                            ))}
                        </div>
                    </Box>
                )}

                {booking.status === 'date_proposed' && booking.adminProposal?.deliveryDate && (
                    <section className="rounded-2xl bg-[#FBF7FD] p-4 ring-2 ring-[#6A2A8C]">
                        <p className="text-[15.5px] font-bold">Your date isn't available</p>
                        <p className="mt-1 text-[14px] text-gray-600">
                            You asked for <b>{formatDate(booking.requestedDeliveryDate)}</b>. We can deliver by{' '}
                            <b className="text-[#6A2A8C]">{formatDate(booking.adminProposal.deliveryDate)}</b>.
                        </p>
                        {booking.adminProposal.message && <p className="mt-2 rounded-xl bg-white p-3 text-[13.5px] text-[#4B3A57]">"{booking.adminProposal.message}"</p>}
                        <p className="mt-2 text-[13.5px] text-gray-600">Total {formatINR(p.totalAmount)} · Advance {formatINR(p.advanceAmount)}</p>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                            <button type="button" onClick={() => respond(false)} disabled={busy} className="rounded-xl bg-white py-3 text-[15px] font-semibold text-rose-500 ring-1 ring-rose-200 disabled:opacity-50">Decline</button>
                            <button type="button" onClick={() => respond(true)} disabled={busy} className="rounded-xl bg-[#6A2A8C] py-3 text-[15px] font-semibold text-white disabled:opacity-50">Accept Date</button>
                        </div>
                    </section>
                )}

                <Box title="Outfits">
                    <div className="divide-y divide-[#F3ECF7]">
                        {booking.items.map((it) => (
                            <div key={it._id} className="flex gap-3 py-2.5 first:pt-0 last:pb-0">
                                <img src={getImageUrl(it.outfitImage) || PLACEHOLDER} alt="" className="h-16 w-[52px] shrink-0 rounded-lg object-cover" />
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-[14.5px] font-bold">{it.outfitName} <span className="font-medium text-gray-400">× {it.quantity}</span></p>
                                    <p className="truncate text-[12.5px] text-gray-500">{it.fabricSource === 'tailor' ? `Fabric: ${it.fabricName}` : 'Own fabric (pickup)'}</p>
                                    {booking.trialSchedule === 'separate' && it.trialDate && (
                                        <p className="text-[12.5px] text-gray-500">Trial: {formatDate(it.trialDate)}, {it.trialTimeSlot}</p>
                                    )}
                                    {it.tailor && <p className="text-[12.5px] font-semibold text-[#6A2A8C]">Tailor: {it.tailor.shopName || it.tailor.name}</p>}
                                    {it.progress && it.progress !== 'pending' && (
                                        <p className="text-[12.5px] font-semibold text-emerald-600">{{ in_progress: 'Stitching in progress', fitting: 'Ready for fitting', ready: 'Ready' }[it.progress]}</p>
                                    )}
                                </div>
                                <p className="text-[14px] font-semibold">{formatINR((it.unitPrice + (it.fabricSource === 'tailor' ? it.fabricPrice : 0)) * it.quantity)}</p>
                            </div>
                        ))}
                    </div>
                </Box>

                <Box title="Schedule">
                    <div className="space-y-2">
                        <Row label={<span className="flex items-center gap-1.5"><Ruler size={14} /> Measurement</span>}>
                            {booking.measurementMode === 'home_visit' ? `Home visit · ${formatDate(booking.homeVisit?.date)}, ${booking.homeVisit?.timeSlot}` : 'Entered by you'}
                        </Row>
                        {booking.trialSchedule === 'common' && (
                            <Row label={<span className="flex items-center gap-1.5"><Shirt size={14} /> Trial</span>}>{formatDate(booking.trialDate)}, {booking.trialTimeSlot}</Row>
                        )}
                        <Row label={<span className="flex items-center gap-1.5"><CalendarDays size={14} /> Delivery</span>}>
                            {booking.confirmedDeliveryDate ? formatDate(booking.confirmedDeliveryDate) : `${formatDate(booking.requestedDeliveryDate)} (requested)`}
                        </Row>
                        <Row label={<span className="flex items-center gap-1.5"><MapPin size={14} /> Address</span>}>{booking.address?.street}, {booking.address?.city}</Row>
                    </div>
                </Box>

                <Box title="Payment">
                    <div className="space-y-2">
                        <Row label="Stitching">{formatINR(p.stitchingTotal)}</Row>
                        {p.fabricTotal > 0 && <Row label="Tailor fabric">{formatINR(p.fabricTotal)}</Row>}
                        {p.platformFee > 0 && <Row label="Platform fee">{formatINR(p.platformFee)}</Row>}
                        {booking.measurementMode === 'home_visit' && (
                            <Row label="Home visit charge">{booking.status === 'pending_review' ? <span className="text-[#6A2A8C]">Set by admin</span> : formatINR(p.visitCharge)}</Row>
                        )}
                        {p.adjustment ? <Row label="Adjustment">{p.adjustment > 0 ? '+' : '−'}{formatINR(Math.abs(p.adjustment))}</Row> : null}
                        <div className="border-t border-dashed border-[#E6DAEE] pt-2">
                            <Row label={<span className="font-bold text-[#1E1529]">Total</span>}><span className="text-[16px]">{formatINR(p.totalAmount)}</span></Row>
                        </div>
                        <Row label={`Advance (${p.advancePercentage}%)`}>
                            {formatINR(p.advanceAmount)} {booking.advancePayment?.status === 'paid' && <span className="ml-1 text-emerald-600">· Paid</span>}
                        </Row>
                        <Row label="Pay at delivery">{formatINR(p.remainingAmount)}</Row>
                    </div>
                </Box>

                {booking.timeline?.length > 0 && (
                    <Box title="Updates">
                        <ol className="space-y-3">
                            {[...booking.timeline].reverse().map((t, i) => (
                                <li key={t._id || i} className="flex gap-3">
                                    <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${i === 0 ? 'bg-[#6A2A8C]' : 'bg-[#D9C4E6]'}`} />
                                    <div>
                                        <p className="text-[14px] font-semibold">{t.message}</p>
                                        <p className="text-[12px] text-gray-400">{new Date(t.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>
                                    </div>
                                </li>
                            ))}
                        </ol>
                    </Box>
                )}

                {canCancel && (
                    <button type="button" onClick={cancel} disabled={busy} className="w-full py-2 text-[14.5px] font-semibold text-rose-500 disabled:opacity-50">
                        Cancel Booking
                    </button>
                )}
            </div>

            {booking.status === 'awaiting_payment' && (
                <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#F0E6F6] bg-white/95 backdrop-blur">
                    <div className="mx-auto flex max-w-xl items-center gap-3 px-4 pb-[max(env(safe-area-inset-bottom),14px)] pt-3">
                        <div className="shrink-0">
                            <p className="text-[12px] text-gray-500">Advance ({p.advancePercentage}%)</p>
                            <p className="text-[17px] font-bold">{formatINR(p.advanceAmount)}</p>
                        </div>
                        {onlinePayment && <button type="button" onClick={payAdvance} disabled={busy} className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#6A2A8C] text-[16px] font-semibold text-white disabled:opacity-50">
                            {busy ? <Loader2 size={18} className="animate-spin" /> : 'Pay Advance'}
                        </button>}
                    </div>
                </div>
            )}
        </div>
    );
};

export default BridalBookingDetail;
