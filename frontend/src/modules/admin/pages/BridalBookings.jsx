import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
    CalendarDays, CheckCircle2, Clock, Crown, Home, Loader2, MapPin, Package, Phone, RefreshCw, Ruler, Search, User, X,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import api from '../../../utils/api';
import { getImageUrl } from '../../../utils/imageUrl';
import { isHeadingField } from '../../../utils/measurementFields';
import {
    BRIDAL_STATUS, TONE_CLASSES, apiError, dateFromToday, formatDate, formatINR, isCancelError,
} from '../../customer/utils/bridal';

const TABS = [
    { id: 'new', label: 'New Requests', statuses: ['pending_review'] },
    { id: 'awaiting', label: 'Awaiting Customer', statuses: ['date_proposed', 'awaiting_payment'] },
    { id: 'assign', label: 'To Assign', statuses: ['confirmed'] },
    { id: 'active', label: 'In Progress', statuses: ['team_assigned', 'in_progress', 'fitting', 'ready', 'out_for_delivery'] },
    { id: 'completed', label: 'Completed', statuses: ['delivered'] },
    { id: 'closed', label: 'Rejected / Cancelled', statuses: ['rejected', 'cancelled'] },
];

const PLACEHOLDER = 'https://placehold.co/120x150/f3e9f9/6a2a8c?text=Bridal';
const inputCls = 'w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold text-gray-900 outline-none focus:border-primary';

const StatusPill = ({ status }) => {
    const st = BRIDAL_STATUS[status] || BRIDAL_STATUS.pending_review;
    return <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide ring-1 ${TONE_CLASSES[st.tone]}`}>{st.label}</span>;
};

const InfoRow = ({ icon: Icon, label, children }) => (
    <div className="flex items-start gap-2.5 text-sm">
        <Icon size={15} className="mt-0.5 shrink-0 text-gray-400" />
        <span className="w-28 shrink-0 text-gray-500 font-medium">{label}</span>
        <span className="min-w-0 flex-1 font-semibold text-gray-900">{children}</span>
    </div>
);

const Panel = ({ title, children, className = '' }) => (
    <div className={`rounded-2xl border border-gray-100 bg-white p-4 ${className}`}>
        {title && <h3 className="mb-3 text-xs font-black uppercase tracking-widest text-gray-500">{title}</h3>}
        {children}
    </div>
);

// ── Review actions for a new request ──
const ReviewActions = ({ booking, onDone }) => {
    const isVisit = booking.measurementMode === 'home_visit';
    const [mode, setMode] = useState(null); // 'accept' | 'propose' | 'reject'
    const [visitCharge, setVisitCharge] = useState('');
    const [adjustment, setAdjustment] = useState('');
    const [adminNote, setAdminNote] = useState('');
    const [proposedDate, setProposedDate] = useState('');
    const [message, setMessage] = useState('');
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);

    const p = booking.pricing || {};
    const base = (p.stitchingTotal || 0) + (p.fabricTotal || 0) + (p.platformFee || 0);
    const previewTotal = Math.max(0, Math.round(base + (isVisit ? Number(visitCharge) || 0 : 0) + (Number(adjustment) || 0)));
    const previewAdvance = Math.round((previewTotal * (p.advancePercentage || 0)) / 100);

    const run = async (path, body, okMsg) => {
        setSaving(true);
        try {
            await api.patch(`/bridal/admin/bookings/${booking._id}/${path}`, body);
            toast.success(okMsg);
            onDone();
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Action failed'));
        } finally {
            setSaving(false);
        }
    };

    const pricingBody = { visitCharge: isVisit ? visitCharge : undefined, adjustment: adjustment || 0, adminNote };

    const pricingFields = (
        <div className="grid grid-cols-2 gap-3">
            {isVisit && (
                <label className="block">
                    <span className="mb-1 block text-xs font-bold text-gray-700">Home visit charge (₹) *</span>
                    <input type="number" min={0} value={visitCharge} onChange={(e) => setVisitCharge(e.target.value)} placeholder="e.g. 300" className={inputCls} />
                </label>
            )}
            <label className={`block ${isVisit ? '' : 'col-span-2'}`}>
                <span className="mb-1 block text-xs font-bold text-gray-700">Price adjustment (₹)</span>
                <input type="number" value={adjustment} onChange={(e) => setAdjustment(e.target.value)} placeholder="+ extra / − discount" className={inputCls} />
            </label>
            <label className="col-span-2 block">
                <span className="mb-1 block text-xs font-bold text-gray-700">Note to customer</span>
                <input value={adminNote} onChange={(e) => setAdminNote(e.target.value)} placeholder="Optional" className={inputCls} />
            </label>
            <div className="col-span-2 flex justify-between rounded-xl bg-primary/5 px-3.5 py-2.5 text-sm">
                <span className="font-bold text-gray-700">Customer pays</span>
                <span className="font-black text-gray-900">{formatINR(previewTotal)} <span className="font-semibold text-gray-500">· advance {formatINR(previewAdvance)}</span></span>
            </div>
        </div>
    );

    if (!mode) {
        return (
            <div className="grid grid-cols-3 gap-2">
                <button onClick={() => setMode('accept')} className="rounded-xl bg-emerald-600 py-3 text-xs font-black uppercase tracking-widest text-white">Accept</button>
                <button onClick={() => setMode('propose')} className="rounded-xl bg-primary py-3 text-xs font-black uppercase tracking-widest text-white">Propose Date</button>
                <button onClick={() => setMode('reject')} className="rounded-xl bg-white py-3 text-xs font-black uppercase tracking-widest text-rose-600 ring-1 ring-rose-200">Reject</button>
            </div>
        );
    }

    return (
        <div className="space-y-3">
            {mode === 'accept' && (
                <>
                    <p className="text-sm font-semibold text-gray-700">Accept for the customer's date <b>{formatDate(booking.requestedDeliveryDate)}</b>.</p>
                    {pricingFields}
                </>
            )}
            {mode === 'propose' && (
                <>
                    <p className="text-sm font-semibold text-gray-700">Customer asked for <b>{formatDate(booking.requestedDeliveryDate)}</b>. Propose the date you can deliver by — the customer must accept it.</p>
                    <div className="grid grid-cols-2 gap-3">
                        <label className="block">
                            <span className="mb-1 block text-xs font-bold text-gray-700">Deliver by *</span>
                            <input type="date" min={dateFromToday(1)} value={proposedDate} onChange={(e) => setProposedDate(e.target.value)} className={inputCls} />
                        </label>
                        <label className="block">
                            <span className="mb-1 block text-xs font-bold text-gray-700">Message</span>
                            <input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Heavy work needs more time" className={inputCls} />
                        </label>
                    </div>
                    {pricingFields}
                </>
            )}
            {mode === 'reject' && (
                <label className="block">
                    <span className="mb-1 block text-xs font-bold text-gray-700">Reason (sent to customer) *</span>
                    <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} placeholder="e.g. We can't take bridal orders for this date range" />
                </label>
            )}
            <div className="flex justify-end gap-2">
                <button onClick={() => setMode(null)} disabled={saving} className="rounded-xl bg-white px-5 py-2.5 text-xs font-black uppercase tracking-widest text-gray-600 ring-1 ring-gray-200">Back</button>
                <button
                    disabled={saving}
                    onClick={() => {
                        if (mode === 'accept') run('accept', pricingBody, 'Request accepted — customer will pay the advance');
                        if (mode === 'propose') {
                            if (!proposedDate) return toast.error('Choose the delivery date');
                            run('propose-date', { ...pricingBody, deliveryDate: proposedDate, message }, 'New date sent to customer');
                        }
                        if (mode === 'reject') {
                            if (!reason.trim()) return toast.error('Give a reason');
                            run('reject', { reason }, 'Request rejected');
                        }
                    }}
                    className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-black uppercase tracking-widest text-white disabled:opacity-60 ${mode === 'reject' ? 'bg-rose-600' : mode === 'accept' ? 'bg-emerald-600' : 'bg-primary'}`}
                >
                    {saving && <Loader2 size={14} className="animate-spin" />}
                    {mode === 'accept' ? 'Confirm Accept' : mode === 'propose' ? 'Send Proposal' : 'Confirm Reject'}
                </button>
            </div>
        </div>
    );
};

// ── Team assignment ──
const optionLabel = (o, extra) => [o.name, o.rating ? `★ ${Number(o.rating).toFixed(1)}` : null, extra].filter(Boolean).join(' · ');

const AssignTeam = ({ booking, onDone }) => {
    const isVisit = booking.measurementMode === 'home_visit';
    const [options, setOptions] = useState(null);
    const [tailorByItem, setTailorByItem] = useState({});
    const [executiveId, setExecutiveId] = useState(booking.executive?._id || '');
    const [deliveryId, setDeliveryId] = useState(booking.deliveryPartner?._id || '');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        (async () => {
            try {
                const res = await api.get('/bridal/admin/team-options');
                const opts = res.data?.data || { tailors: [], executives: [], deliveryPartners: [] };
                setOptions(opts);
                // Pre-select: already assigned tailor, else owner of the chosen tailor fabric
                const userByTailorDoc = new Map(opts.tailors.map((t) => [String(t.tailorId), String(t.userId)]));
                const init = {};
                for (const it of booking.items) {
                    init[it._id] = String(it.tailor?._id || it.tailor || '') || userByTailorDoc.get(String(it.fabricTailor?._id || it.fabricTailor || '')) || '';
                }
                setTailorByItem(init);
            } catch (e) {
                if (!isCancelError(e)) toast.error(apiError(e, 'Could not load partners'));
            }
        })();
    }, [booking]);

    if (!options) return <div className="flex justify-center py-6"><Loader2 className="animate-spin text-primary" size={22} /></div>;

    const setAll = (userId) => setTailorByItem(Object.fromEntries(booking.items.map((it) => [it._id, userId])));
    const allSame = booking.items.length > 1 && new Set(Object.values(tailorByItem)).size === 1 ? Object.values(tailorByItem)[0] : '';

    const save = async () => {
        const missing = booking.items.find((it) => !tailorByItem[it._id]);
        if (missing) return toast.error(`Select a tailor for ${missing.outfitName}`);
        if (isVisit && !executiveId) return toast.error('Select a measurement executive');
        if (!deliveryId) return toast.error('Select a delivery partner');
        setSaving(true);
        try {
            await api.patch(`/bridal/admin/bookings/${booking._id}/assign`, {
                items: booking.items.map((it) => ({ itemId: it._id, tailorUserId: tailorByItem[it._id] })),
                executiveId: isVisit ? executiveId : undefined,
                deliveryPartnerId: deliveryId,
            });
            toast.success('Team assigned — everyone has been notified');
            onDone();
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Could not assign team'));
        } finally {
            setSaving(false);
        }
    };

    const selectCls = `${inputCls} appearance-auto`;

    return (
        <div className="space-y-4">
            <div>
                <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-black uppercase tracking-widest text-gray-500">Tailor *</p>
                    {booking.items.length > 1 && (
                        <select value={allSame} onChange={(e) => e.target.value && setAll(e.target.value)} className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs font-bold text-primary">
                            <option value="">Same tailor for all…</option>
                            {options.tailors.map((t) => <option key={t.userId} value={t.userId}>{t.name}</option>)}
                        </select>
                    )}
                </div>
                <div className="space-y-2">
                    {booking.items.map((it) => (
                        <div key={it._id} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_1.4fr]">
                            <p className="truncate text-sm font-bold text-gray-800">
                                {it.outfitName} ×{it.quantity}
                                {it.fabricSource === 'tailor' && <span className="block text-[11px] font-semibold text-gray-400">Fabric: {it.fabricTailor?.shopName || 'tailor'}</span>}
                            </p>
                            <select value={tailorByItem[it._id] || ''} onChange={(e) => setTailorByItem((m) => ({ ...m, [it._id]: e.target.value }))} className={selectCls}>
                                <option value="">Select tailor</option>
                                {options.tailors.map((t) => <option key={t.userId} value={t.userId}>{optionLabel(t)}</option>)}
                            </select>
                        </div>
                    ))}
                </div>
                {options.tailors.length === 0 && <p className="mt-1 text-xs font-semibold text-rose-600">No verified tailors found.</p>}
            </div>

            {isVisit && (
                <label className="block">
                    <span className="mb-1.5 block text-xs font-black uppercase tracking-widest text-gray-500">Measurement Executive *</span>
                    <select value={executiveId} onChange={(e) => setExecutiveId(e.target.value)} className={selectCls}>
                        <option value="">Select executive</option>
                        {options.executives.map((x) => <option key={x.userId} value={x.userId}>{optionLabel(x, x.online ? 'Online' : 'Offline')}</option>)}
                    </select>
                    <span className="mt-1 block text-xs text-gray-400">Visit: {formatDate(booking.homeVisit?.date)}, {booking.homeVisit?.timeSlot}</span>
                </label>
            )}

            <label className="block">
                <span className="mb-1.5 block text-xs font-black uppercase tracking-widest text-gray-500">Delivery Partner *</span>
                <select value={deliveryId} onChange={(e) => setDeliveryId(e.target.value)} className={selectCls}>
                    <option value="">Select delivery partner</option>
                    {options.deliveryPartners.map((d) => <option key={d.userId} value={d.userId}>{optionLabel(d, [d.vehicleType, d.available ? null : 'Busy'].filter(Boolean).join(', '))}</option>)}
                </select>
                <span className="mt-1 block text-xs text-gray-400">
                    {booking.items.some((i) => i.fabricSource === 'customer') ? 'Picks up customer fabric and delivers the final outfits.' : 'Delivers the final outfits.'}
                </span>
            </label>

            <div className="flex justify-end">
                <button onClick={save} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-black uppercase tracking-widest text-white disabled:opacity-60">
                    {saving && <Loader2 size={14} className="animate-spin" />} {booking.status === 'confirmed' ? 'Assign & Confirm' : 'Save Team'}
                </button>
            </div>
        </div>
    );
};

const Person = ({ role, p, sub }) => (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-gray-50 px-3 py-2.5">
        <div className="min-w-0">
            <p className="text-[11px] font-black uppercase tracking-widest text-gray-400">{role}</p>
            <p className="truncate text-sm font-bold text-gray-900">{p.shopName || p.name}</p>
            {sub && <p className="truncate text-xs text-gray-500">{sub}</p>}
        </div>
        {p.phone && <a href={`tel:${p.phone}`} className="flex items-center gap-1 text-xs font-bold text-primary"><Phone size={13} /> {p.phone}</a>}
    </div>
);

const TeamSummary = ({ booking }) => {
    const tailors = [];
    const seen = new Set();
    for (const it of booking.items) {
        const id = it.tailor?._id;
        if (!id || seen.has(id)) continue;
        seen.add(id);
        tailors.push({ ...it.tailor, outfits: booking.items.filter((x) => x.tailor?._id === id).map((x) => x.outfitName) });
    }
    return (
        <div className="space-y-2">
            {tailors.map((t) => <Person key={t._id} role="Tailor" p={t} sub={t.outfits.join(', ')} />)}
            {booking.executive && <Person role="Measurement Executive" p={booking.executive} />}
            {booking.deliveryPartner && <Person role="Delivery Partner" p={booking.deliveryPartner} />}
        </div>
    );
};

// ── Tailor progress verification ──
const STAGE_LABEL = { pending: 'Not started', in_progress: 'In Progress', fitting: 'Fitting', ready: 'Ready' };
const STAGE_TONE = { pending: 'gray', in_progress: 'blue', fitting: 'violet', ready: 'green' };

const ProgressVerify = ({ booking, item, onDone }) => {
    const [busy, setBusy] = useState(false);
    const pending = item.pendingProgress?.status;

    const verify = async (approve) => {
        let note = '';
        if (!approve) {
            note = window.prompt('Why is this update rejected? (sent to the tailor)') || '';
            if (!note.trim()) return;
        }
        setBusy(true);
        try {
            await api.patch(`/bridal/admin/bookings/${booking._id}/items/${item._id}/verify`, { approve, note });
            toast.success(approve ? 'Update approved — customer notified' : 'Update rejected');
            onDone();
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Could not verify'));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-gray-100 pt-3">
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide ring-1 ${TONE_CLASSES[STAGE_TONE[item.progress || 'pending']]}`}>
                {STAGE_LABEL[item.progress || 'pending']}
            </span>
            {pending && (
                <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                    <span className="text-xs font-bold text-amber-700">
                        Tailor marked "{STAGE_LABEL[pending]}"{item.pendingProgress.note ? ` — ${item.pendingProgress.note}` : ''}
                    </span>
                    <button onClick={() => verify(false)} disabled={busy} className="rounded-lg px-3 py-1.5 text-xs font-black uppercase tracking-wider text-rose-600 ring-1 ring-rose-200 disabled:opacity-50">Reject</button>
                    <button onClick={() => verify(true)} disabled={busy} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-black uppercase tracking-wider text-white disabled:opacity-50">Approve</button>
                </div>
            )}
        </div>
    );
};

// ── Detail drawer ──
const BookingDrawer = ({ bookingId, onClose, onChanged }) => {
    const [booking, setBooking] = useState(null);
    const [loading, setLoading] = useState(true);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await api.get(`/bridal/bookings/${bookingId}`);
            setBooking(res.data?.data || null);
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Could not load booking'));
        } finally {
            setLoading(false);
        }
    }, [bookingId]);

    useEffect(() => { load(); }, [load]);

    const rejectLater = async () => {
        const reason = window.prompt('Reason for rejecting (sent to customer):');
        if (!reason?.trim()) return;
        try {
            await api.patch(`/bridal/admin/bookings/${bookingId}/reject`, { reason });
            toast.success('Booking rejected');
            load();
            onChanged();
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Could not reject'));
        }
    };

    const p = booking?.pricing || {};

    return (
        <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/40" onClick={onClose} />
            <motion.div initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'tween', duration: 0.25 }} className="relative flex h-full w-full max-w-2xl flex-col bg-gray-50 shadow-2xl">
                <div className="flex items-center justify-between border-b border-gray-100 bg-white p-5">
                    <div>
                        <h2 className="text-lg font-black text-gray-900">{booking?.bookingId || 'Booking'}</h2>
                        {booking && <div className="mt-1 flex items-center gap-2"><StatusPill status={booking.status} /><span className="text-xs text-gray-400">{new Date(booking.createdAt).toLocaleString('en-IN')}</span></div>}
                    </div>
                    <button onClick={onClose} className="rounded-lg p-2 hover:bg-gray-50"><X size={18} /></button>
                </div>

                {loading || !booking ? (
                    <div className="flex flex-1 items-center justify-center"><Loader2 className="animate-spin text-primary" size={26} /></div>
                ) : (
                    <div className="flex-1 space-y-4 overflow-y-auto p-5">
                        {booking.status === 'pending_review' && (
                            <Panel title="Review Request" className="border-primary/30 ring-2 ring-primary/10">
                                <ReviewActions booking={booking} onDone={() => { load(); onChanged(); }} />
                            </Panel>
                        )}
                        {booking.status === 'date_proposed' && (
                            <Panel title="Waiting for Customer">
                                <p className="text-sm text-gray-700">Proposed delivery by <b>{formatDate(booking.adminProposal?.deliveryDate)}</b> (customer asked {formatDate(booking.requestedDeliveryDate)}). Waiting for the customer to accept.</p>
                                <button onClick={rejectLater} className="mt-3 text-xs font-black uppercase tracking-widest text-rose-600">Reject booking</button>
                            </Panel>
                        )}
                        {booking.status === 'awaiting_payment' && (
                            <Panel title="Waiting for Advance">
                                <p className="text-sm text-gray-700">Accepted for <b>{formatDate(booking.confirmedDeliveryDate)}</b>. Customer needs to pay {formatINR(p.advanceAmount)} advance.</p>
                                <button onClick={rejectLater} className="mt-3 text-xs font-black uppercase tracking-widest text-rose-600">Reject booking</button>
                            </Panel>
                        )}
                        {booking.status === 'confirmed' && (
                            <Panel title="Assign Team" className="border-primary/30 ring-2 ring-primary/10">
                                <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-emerald-700"><CheckCircle2 size={16} /> Advance paid — assign the team to start work.</p>
                                <AssignTeam booking={booking} onDone={() => { load(); onChanged(); }} />
                            </Panel>
                        )}
                        {['team_assigned', 'in_progress', 'fitting', 'ready', 'out_for_delivery', 'delivered'].includes(booking.status) && (
                            <Panel title="Team">
                                <TeamSummary booking={booking} />
                                {booking.status !== 'out_for_delivery' && booking.status !== 'delivered' && (
                                    <details className="mt-3">
                                        <summary className="cursor-pointer text-xs font-black uppercase tracking-widest text-primary">Change team</summary>
                                        <div className="mt-3"><AssignTeam booking={booking} onDone={() => { load(); onChanged(); }} /></div>
                                    </details>
                                )}
                            </Panel>
                        )}
                        {['rejected', 'cancelled'].includes(booking.status) && (
                            <Panel title={booking.status === 'rejected' ? 'Rejected' : 'Cancelled'}>
                                <p className="text-sm text-gray-700">{booking.rejectionReason || booking.cancellationReason || '—'}</p>
                            </Panel>
                        )}

                        <Panel title="Customer">
                            <div className="space-y-2">
                                <InfoRow icon={User} label="Name">{booking.customer?.name || booking.address?.receiverName}</InfoRow>
                                <InfoRow icon={Phone} label="Phone">{booking.customer?.phone || booking.address?.phone || '—'}</InfoRow>
                                <InfoRow icon={MapPin} label="Address">{[booking.address?.street, booking.address?.city, booking.address?.state, booking.address?.zipCode].filter(Boolean).join(', ')}</InfoRow>
                            </div>
                        </Panel>

                        <Panel title="Schedule">
                            <div className="space-y-2">
                                <InfoRow icon={CalendarDays} label="Delivery">
                                    {formatDate(booking.requestedDeliveryDate)} <span className="font-medium text-gray-400">(requested)</span>
                                    {booking.confirmedDeliveryDate && booking.confirmedDeliveryDate !== booking.requestedDeliveryDate && <> → {formatDate(booking.confirmedDeliveryDate)}</>}
                                </InfoRow>
                                <InfoRow icon={booking.measurementMode === 'home_visit' ? Home : Ruler} label="Measurement">
                                    {booking.measurementMode === 'home_visit' ? `Home visit · ${formatDate(booking.homeVisit?.date)}, ${booking.homeVisit?.timeSlot}` : 'Entered by customer'}
                                </InfoRow>
                                <InfoRow icon={Clock} label="Trial">
                                    {booking.trialSchedule === 'common' ? `${formatDate(booking.trialDate)}, ${booking.trialTimeSlot}` : 'Separate per outfit (see below)'}
                                </InfoRow>
                                {booking.measurementMode === 'home_visit' && booking.executive && (
                                    <InfoRow icon={Ruler} label="Visit status">
                                        {booking.homeVisit?.status === 'completed' ? `Measurements taken ${new Date(booking.homeVisit.completedAt).toLocaleString('en-IN')}` : 'Waiting for executive'}
                                    </InfoRow>
                                )}
                                {booking.items.some((i) => i.fabricSource === 'customer') && booking.deliveryPartner && (
                                    <InfoRow icon={Package} label="Fabric pickup">
                                        {{ pending: 'Not picked up yet', picked_up: 'Picked up — on the way to tailor', delivered_to_tailor: 'Delivered to tailor' }[booking.fabricPickup?.status || 'pending']}
                                    </InfoRow>
                                )}
                            </div>
                            {booking.notes && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Customer note: {booking.notes}</p>}
                        </Panel>

                        <Panel title={`Outfits (${booking.items.length})`}>
                            <div className="space-y-3">
                                {booking.items.map((it) => {
                                    const fields = it.measurementFields || [];
                                    const hasM = it.measurements && Object.keys(it.measurements).length > 0;
                                    return (
                                        <div key={it._id} className="rounded-xl border border-gray-100 p-3">
                                            <div className="flex gap-3">
                                                <img src={getImageUrl(it.outfitImage) || PLACEHOLDER} alt="" className="h-16 w-12 rounded-lg object-cover" />
                                                <div className="min-w-0 flex-1">
                                                    <p className="font-black text-gray-900">{it.outfitName} <span className="font-semibold text-gray-400">× {it.quantity}</span></p>
                                                    <p className="text-xs font-semibold text-gray-500">
                                                        {it.fabricSource === 'tailor' ? `Tailor fabric: ${it.fabricName} (${it.fabricTailor?.shopName || 'tailor'}) +${formatINR(it.fabricPrice)}` : 'Customer fabric — pickup needed'}
                                                    </p>
                                                    {booking.trialSchedule === 'separate' && <p className="text-xs font-semibold text-gray-500">Trial: {formatDate(it.trialDate)}, {it.trialTimeSlot}</p>}
                                                </div>
                                                <p className="font-black text-gray-900">{formatINR((it.unitPrice + (it.fabricSource === 'tailor' ? it.fabricPrice : 0)) * it.quantity)}</p>
                                            </div>
                                            {hasM && (
                                                <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg bg-gray-50 p-3 text-xs sm:grid-cols-3">
                                                    {fields.map((f) => (isHeadingField(f) ? (
                                                        <p key={f.key} className="col-span-full pt-1 font-black uppercase tracking-wide text-primary">{f.label}</p>
                                                    ) : (
                                                        <p key={f.key} className="flex justify-between gap-2"><span className="text-gray-500">{f.label}</span><span className="font-bold text-gray-900">{it.measurements?.[f.key] || '—'}</span></p>
                                                    )))}
                                                </div>
                                            )}
                                            {['team_assigned', 'in_progress', 'fitting', 'ready', 'out_for_delivery', 'delivered'].includes(booking.status) && (
                                                <ProgressVerify booking={booking} item={it} onDone={() => { load(); onChanged(); }} />
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </Panel>

                        <Panel title="Pricing">
                            <div className="space-y-1.5 text-sm">
                                <p className="flex justify-between"><span className="text-gray-500">Stitching</span><span className="font-bold">{formatINR(p.stitchingTotal)}</span></p>
                                {p.fabricTotal > 0 && <p className="flex justify-between"><span className="text-gray-500">Tailor fabric</span><span className="font-bold">{formatINR(p.fabricTotal)}</span></p>}
                                {p.platformFee > 0 && <p className="flex justify-between"><span className="text-gray-500">Platform fee</span><span className="font-bold">{formatINR(p.platformFee)}</span></p>}
                                {booking.measurementMode === 'home_visit' && <p className="flex justify-between"><span className="text-gray-500">Visit charge</span><span className="font-bold">{booking.status === 'pending_review' ? 'Not set' : formatINR(p.visitCharge)}</span></p>}
                                {p.adjustment ? <p className="flex justify-between"><span className="text-gray-500">Adjustment</span><span className="font-bold">{formatINR(p.adjustment)}</span></p> : null}
                                <p className="flex justify-between border-t border-dashed border-gray-200 pt-1.5 text-base"><span className="font-black">Total</span><span className="font-black">{formatINR(p.totalAmount)}</span></p>
                                <p className="flex justify-between"><span className="text-gray-500">Advance ({p.advancePercentage}%)</span><span className="font-bold">{formatINR(p.advanceAmount)} {booking.advancePayment?.status === 'paid' ? <span className="text-emerald-600">· Paid</span> : <span className="text-amber-600">· Pending</span>}</span></p>
                                {booking.advancePayment?.paymentId && <p className="flex justify-between text-xs"><span className="text-gray-400">Payment ID</span><span className="font-mono text-gray-500">{booking.advancePayment.paymentId}</span></p>}
                                <p className="flex justify-between"><span className="text-gray-500">At delivery</span><span className="font-bold">{formatINR(p.remainingAmount)}</span></p>
                            </div>
                        </Panel>

                        <Panel title="Timeline">
                            <ol className="space-y-2.5">
                                {[...(booking.timeline || [])].reverse().map((t, i) => (
                                    <li key={t._id || i} className="flex gap-3 text-sm">
                                        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i === 0 ? 'bg-primary' : 'bg-gray-300'}`} />
                                        <div>
                                            <p className="font-semibold text-gray-800">{t.message}</p>
                                            <p className="text-xs text-gray-400">{t.by} · {new Date(t.at).toLocaleString('en-IN')}</p>
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        </Panel>
                    </div>
                )}
            </motion.div>
        </div>
    );
};

const AdminBridalBookings = () => {
    const [bookings, setBookings] = useState([]);
    const [counts, setCounts] = useState({});
    const [isLoading, setIsLoading] = useState(true);
    const [tab, setTab] = useState('new');
    const [search, setSearch] = useState('');
    const [openId, setOpenId] = useState(null);

    const fetchBookings = useCallback(async () => {
        setIsLoading(true);
        try {
            const res = await api.get('/bridal/admin/bookings');
            setBookings(res.data?.data || []);
            setCounts(res.data?.counts || {});
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Failed to load bridal bookings'));
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => { fetchBookings(); }, [fetchBookings]);

    const tabCount = (t) => t.statuses.reduce((s, st) => s + (counts[st] || 0), 0);
    const activeTab = TABS.find((t) => t.id === tab);

    const visible = useMemo(() => {
        const q = search.trim().toLowerCase();
        return bookings.filter((b) => activeTab.statuses.includes(b.status) && (!q
            || b.bookingId?.toLowerCase().includes(q)
            || b.customer?.name?.toLowerCase().includes(q)
            || b.customer?.phone?.includes(q)
            || b.address?.city?.toLowerCase().includes(q)));
    }, [bookings, activeTab, search]);

    return (
        <div className="space-y-6">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                    <h1 className="flex items-center gap-2 text-2xl font-black text-gray-900"><Crown className="text-primary" size={24} /> Bridal Bookings</h1>
                    <p className="mt-1 text-sm font-medium text-gray-500">Review bridal requests, confirm dates and track each booking.</p>
                </div>
                <button onClick={fetchBookings} className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-black uppercase tracking-widest text-gray-700 ring-1 ring-gray-200"><RefreshCw size={14} /> Refresh</button>
            </div>

            <div className="flex flex-wrap gap-2">
                {TABS.map((t) => {
                    const c = tabCount(t);
                    return (
                        <button key={t.id} onClick={() => setTab(t.id)} className={`rounded-xl px-4 py-2 text-xs font-black uppercase tracking-wider ${tab === t.id ? 'bg-primary text-white' : 'bg-white text-gray-600 ring-1 ring-gray-200'}`}>
                            {t.label}{c > 0 && <span className={`ml-1.5 rounded-full px-1.5 ${tab === t.id ? 'bg-white/25' : 'bg-gray-100'}`}>{c}</span>}
                        </button>
                    );
                })}
            </div>

            <div className="relative max-w-md">
                <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search ID, customer, phone, city…" className={`${inputCls} bg-white pl-11`} />
            </div>

            {isLoading ? (
                <div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary" size={28} /></div>
            ) : visible.length === 0 ? (
                <div className="rounded-2xl border border-gray-100 bg-white py-16 text-center">
                    <Crown className="mx-auto text-gray-300" size={36} />
                    <p className="mt-3 font-bold text-gray-700">No bookings here</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {visible.map((b) => {
                        const qty = b.items?.reduce((s, i) => s + (i.quantity || 1), 0) || 0;
                        return (
                            <div key={b._id} className="flex flex-col gap-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm md:flex-row md:items-center">
                                <img src={getImageUrl(b.items?.[0]?.outfitImage) || PLACEHOLDER} alt="" className="h-20 w-16 shrink-0 rounded-xl object-cover" />
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <p className="font-black text-gray-900">{b.bookingId}</p>
                                        <StatusPill status={b.status} />
                                        {b.measurementMode === 'home_visit' && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700 ring-1 ring-sky-200">Home visit</span>}
                                        {b.items?.some((i) => i.pendingProgress?.status) && (
                                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-200">
                                                {b.items.filter((i) => i.pendingProgress?.status).length} update(s) to verify
                                            </span>
                                        )}
                                    </div>
                                    <p className="mt-0.5 truncate text-sm font-semibold text-gray-700">{b.items?.map((i) => i.outfitName).join(', ')} · {qty} outfit{qty > 1 ? 's' : ''}</p>
                                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs font-medium text-gray-500">
                                        <span className="flex items-center gap-1"><User size={12} /> {b.customer?.name || b.address?.receiverName}</span>
                                        <span className="flex items-center gap-1"><MapPin size={12} /> {b.address?.city}</span>
                                        <span className="flex items-center gap-1"><CalendarDays size={12} /> Delivery {formatDate(b.confirmedDeliveryDate || b.requestedDeliveryDate)}</span>
                                        <span className="flex items-center gap-1"><Clock size={12} /> {new Date(b.createdAt).toLocaleDateString('en-IN')}</span>
                                    </div>
                                </div>
                                <div className="flex items-center gap-4 md:flex-col md:items-end md:gap-2">
                                    <p className="text-lg font-black text-gray-900">{formatINR(b.pricing?.totalAmount)}</p>
                                    <button onClick={() => setOpenId(b._id)} className="rounded-xl bg-primary/10 px-4 py-2 text-xs font-black uppercase tracking-widest text-primary">View Details</button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            <AnimatePresence>
                {openId && <BookingDrawer key={openId} bookingId={openId} onClose={() => setOpenId(null)} onChanged={fetchBookings} />}
            </AnimatePresence>
        </div>
    );
};

export default AdminBridalBookings;
