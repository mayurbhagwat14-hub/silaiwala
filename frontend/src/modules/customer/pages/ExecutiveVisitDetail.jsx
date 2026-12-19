import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, ChevronRight, Crown, KeyRound, Loader2, MapPin, Package, Phone, RefreshCw, User } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../utils/api';
import { getImageUrl } from '../../../utils/imageUrl';
import { apiError, formatDate, formatINR, isCancelError } from '../utils/bridal';
import {
    VISIT_STATUS, VISIT_STEPS, addressLine, useVisitSocket, visitStepIndex,
} from '../../../shared/utils/executiveVisit';
import VisitLiveMap from '../../../shared/components/VisitLiveMap';
import { VisitStatusPill } from './ExecutiveVisitRequest';
import { payVisitCharge } from '../utils/visitPayment';

const Card = ({ className = '', children }) => <div className={`rounded-2xl bg-white p-4 ring-1 ring-[#F0E6F6] ${className}`}>{children}</div>;

const ExecutiveVisitDetail = () => {
    const { id } = useParams();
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

    useEffect(() => { load(); }, [load]);

    useVisitSocket(id, {
        onUpdate: () => load(),
        onLocation: (d) => setLiveLocation({ latitude: d.latitude, longitude: d.longitude, updatedAt: d.updatedAt }),
    });

    const pay = async () => {
        setIsPaying(true);
        try {
            const paid = await payVisitCharge(visit);
            if (paid) {
                setVisit((v) => ({ ...v, ...paid }));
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
        if (!window.confirm(paidOnline ? `Cancel this visit request? ${formatINR(visit.visitCharge)} will be refunded to your wallet.` : 'Cancel this visit request?')) return;
        setIsCancelling(true);
        try {
            const res = await api.patch(`/executive-visits/${id}/cancel`, {});
            setVisit((v) => ({ ...v, ...res.data.data }));
            toast.success(res.data.refunded ? `Visit cancelled · ${formatINR(res.data.refunded)} refunded to wallet` : 'Visit cancelled');
        } catch (e) {
            toast.error(apiError(e, 'Could not cancel'));
        } finally {
            setIsCancelling(false);
        }
    };

    if (isLoading) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="animate-spin text-[#6A2A8C]" size={28} /></div>;
    if (!visit) {
        return (
            <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
                <p className="text-gray-500">Visit not found</p>
                <button type="button" onClick={() => navigate('/user/executive-visit')} className="font-semibold text-[#6A2A8C]">Back</button>
            </div>
        );
    }

    const st = VISIT_STATUS[visit.status] || VISIT_STATUS.pending;
    const stepIdx = visitStepIndex(visit.status);
    const closed = ['rejected', 'cancelled'].includes(visit.status);
    const showMap = ['on_the_way', 'arrived'].includes(visit.status);
    const exec = visit.executive;

    return (
        <div className="min-h-screen bg-[#FBF9FC] pb-24 font-sans text-[#1E1529]">
            <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-[#F3ECF7] bg-white/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur">
                <button type="button" onClick={() => navigate('/user/executive-visit', { replace: true })} aria-label="Go back" className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#F5EEF9]"><ArrowLeft size={21} /></button>
                <div className="min-w-0 flex-1">
                    <h1 className="text-[17.5px] font-bold leading-tight">Executive Visit</h1>
                    <p className="text-[12.5px] text-gray-500">{visit.requestId}</p>
                </div>
                <button type="button" onClick={load} aria-label="Refresh" className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#F5EEF9]"><RefreshCw size={17} /></button>
            </header>

            <div className="mx-auto max-w-xl space-y-4 px-4 pt-4">
                <Card>
                    <div className="flex items-center justify-between gap-3">
                        <VisitStatusPill status={visit.status} />
                        <span className="text-[13px] text-gray-500">{formatDate(visit.preferredDate)} · {visit.preferredTimeSlot}</span>
                    </div>
                    <p className="mt-2 text-[14px] text-gray-600">{visit.status === 'rejected' ? visit.rejectionReason : st.hint}</p>
                    {!closed && (
                        <div className="mt-4 flex items-center">
                            {VISIT_STEPS.map((s, i) => (
                                <React.Fragment key={s.key}>
                                    <div className="flex flex-col items-center">
                                        <span className={`h-3 w-3 rounded-full ${i <= stepIdx ? 'bg-[#6A2A8C]' : 'bg-[#E8DCEF]'}`} />
                                        <span className={`mt-1.5 w-14 text-center text-[11px] leading-tight ${i <= stepIdx ? 'font-semibold text-[#6A2A8C]' : 'text-gray-400'}`}>{s.label}</span>
                                    </div>
                                    {i < VISIT_STEPS.length - 1 && <span className={`mb-5 h-0.5 flex-1 ${i < stepIdx ? 'bg-[#6A2A8C]' : 'bg-[#E8DCEF]'}`} />}
                                </React.Fragment>
                            ))}
                        </div>
                    )}
                </Card>

                {visit.status === 'awaiting_payment' && (
                    <Card className="ring-amber-200">
                        <p className="text-[15.5px] font-bold">Pay {formatINR(visit.visitCharge)} to confirm your visit</p>
                        <p className="mt-1 text-[13.5px] text-gray-600">Your request goes to our team only after the visit charge is paid. Unpaid requests are cancelled after 30 minutes. If we can't take the visit, the money comes back to your wallet.</p>
                        <button type="button" disabled={isPaying} onClick={pay} className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6A2A8C] py-3 text-[15px] font-semibold text-white disabled:opacity-60">
                            {isPaying && <Loader2 size={17} className="animate-spin" />}
                            Pay {formatINR(visit.visitCharge)}
                        </button>
                    </Card>
                )}

                {visit.visitOtp && (
                    <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-[#6A2A8C] to-[#8E44AD] p-4 text-white">
                        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15"><KeyRound size={21} /></span>
                        <div className="flex-1">
                            <p className="text-[13px] text-white/80">Visit OTP — share only at your door</p>
                            <p className="text-[26px] font-bold tracking-[0.35em]">{visit.visitOtp}</p>
                        </div>
                    </div>
                )}

                {showMap && <VisitLiveMap address={visit.address} location={liveLocation} />}

                {exec && !closed && (
                    <Card className="flex items-center gap-3">
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#F3E9F9] text-[#6A2A8C]">
                            {exec.profileImage ? <img src={getImageUrl(exec.profileImage)} alt="" className="h-full w-full object-cover" /> : <User size={22} />}
                        </span>
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-[15.5px] font-semibold">{exec.name}</p>
                            <p className="text-[13px] text-gray-500">Your measurement executive</p>
                        </div>
                        {exec.phone && visit.status !== 'completed' && (
                            <a href={`tel:${exec.phone}`} className="flex items-center gap-1.5 rounded-xl bg-[#6A2A8C] px-3.5 py-2.5 text-[13.5px] font-semibold text-white"><Phone size={14} /> Call</a>
                        )}
                    </Card>
                )}

                {visit.placedOrders?.length > 0 && (
                    <Card>
                        <h2 className="mb-2.5 text-[15.5px] font-bold">Orders placed for you</h2>
                        <div className="space-y-2">
                            {visit.placedOrders.map((o) => (
                                <button
                                    key={o._id || o.reference}
                                    type="button"
                                    onClick={() => navigate(o.kind === 'bridal' ? `/user/bridal/bookings/${o.bridalBooking}` : `/user/orders/${o.order}/track`)}
                                    className="flex w-full items-center gap-3 rounded-xl bg-[#FBF7FD] p-3 text-left"
                                >
                                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-[#6A2A8C]">{o.kind === 'bridal' ? <Crown size={17} /> : <Package size={17} />}</span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-[14.5px] font-semibold">{o.title}</span>
                                        <span className="block text-[12.5px] text-gray-500">{o.reference}{o.amount ? ` · ${formatINR(o.amount)}` : ''}</span>
                                    </span>
                                    <ChevronRight size={17} className="text-gray-400" />
                                </button>
                            ))}
                        </div>
                        <p className="mt-2.5 text-[12.5px] text-gray-500">Open each order to review and pay. Stitching orders are paid after the tailor accepts; bridal bookings after admin accepts.</p>
                    </Card>
                )}

                <Card className="space-y-2.5 text-[14px]">
                    <p className="flex gap-2.5"><User size={16} className="mt-0.5 shrink-0 text-gray-400" /> {visit.contactName} · {visit.contactPhone}</p>
                    <p className="flex gap-2.5"><MapPin size={16} className="mt-0.5 shrink-0 text-gray-400" /> {addressLine(visit.address)}</p>
                    <p className="flex gap-2.5"><CalendarDays size={16} className="mt-0.5 shrink-0 text-gray-400" /> {formatDate(visit.preferredDate)}, {visit.preferredTimeSlot}</p>
                    {visit.interests?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                            {visit.interests.map((i) => <span key={i} className="rounded-full bg-[#F3E9F9] px-2.5 py-0.5 text-[12.5px] font-semibold text-[#6A2A8C]">{i}</span>)}
                        </div>
                    )}
                    {visit.notes && <p className="rounded-xl bg-gray-50 p-3 text-[13.5px] text-gray-600">{visit.notes}</p>}
                    <p className="border-t border-gray-100 pt-2.5 text-[13.5px]">
                        Visit charge: <strong>{visit.visitCharge > 0 ? formatINR(visit.visitCharge) : 'Free'}</strong>
                        {visit.visitChargePayment?.status === 'refunded' ? (
                            <span className="text-sky-600"> · refunded to wallet</span>
                        ) : visit.visitChargePayment?.method === 'online' && visit.visitChargePayment?.status === 'paid' ? (
                            <span className="text-emerald-600"> · paid online</span>
                        ) : ['cash', 'upi'].includes(visit.visitChargePayment?.method) ? (
                            <span className="text-emerald-600"> · paid by {visit.visitChargePayment.method.toUpperCase()}</span>
                        ) : visit.status === 'awaiting_payment' ? (
                            <span className="text-amber-600"> · not paid yet</span>
                        ) : null}
                    </p>
                </Card>

                {visit.timeline?.length > 0 && (
                    <Card>
                        <h2 className="mb-2.5 text-[15.5px] font-bold">Updates</h2>
                        <ol className="space-y-2.5">
                            {[...visit.timeline].reverse().map((t, i) => (
                                <li key={t._id || i} className="flex gap-2.5 text-[13.5px]">
                                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i === 0 ? 'bg-[#6A2A8C]' : 'bg-gray-300'}`} />
                                    <span className="flex-1">
                                        {t.message}
                                        <span className="block text-[12px] text-gray-400">{new Date(t.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
                                    </span>
                                </li>
                            ))}
                        </ol>
                    </Card>
                )}

                {['awaiting_payment', 'pending', 'assigned', 'on_the_way'].includes(visit.status) && (
                    <button type="button" disabled={isCancelling} onClick={cancel} className="w-full rounded-2xl py-3 text-[14.5px] font-semibold text-rose-600 ring-1 ring-rose-200 disabled:opacity-60">
                        {isCancelling ? 'Cancelling…' : 'Cancel request'}
                    </button>
                )}
            </div>
        </div>
    );
};

export default ExecutiveVisitDetail;
