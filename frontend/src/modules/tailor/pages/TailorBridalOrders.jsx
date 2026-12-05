import React, { useCallback, useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, ChevronDown, Clock, Crown, Loader2, MapPin, Package, RefreshCw, Ruler } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../utils/api';
import { getImageUrl } from '../../../utils/imageUrl';
import { isHeadingField } from '../../../utils/measurementFields';
import { apiError, formatDate, isCancelError } from '../../customer/utils/bridal';

const STAGES = ['pending', 'in_progress', 'fitting', 'ready'];
const STAGE_LABEL = { pending: 'Not started', in_progress: 'In Progress', fitting: 'Fitting', ready: 'Ready' };
const NEXT_ACTION = { pending: 'Start Stitching', in_progress: 'Mark Fitting', fitting: 'Mark Ready' };
const PLACEHOLDER = 'https://placehold.co/120x150/f5edfa/843d9b?text=Bridal';

const FABRIC_TEXT = {
    pending: 'Customer fabric — waiting for pickup',
    picked_up: 'Customer fabric — on the way to you',
    delivered_to_tailor: 'Customer fabric delivered to you',
};

const StageBar = ({ progress }) => {
    const idx = STAGES.indexOf(progress);
    return (
        <div className="flex items-center gap-1">
            {STAGES.slice(1).map((s, i) => (
                <div key={s} className="flex-1">
                    <div className={`h-1.5 rounded-full ${i < idx ? 'bg-[#843D9B]' : 'bg-[#F0E4F6]'}`} />
                    <p className={`mt-1 text-[11px] font-semibold ${i < idx ? 'text-[#843D9B]' : 'text-gray-400'}`}>{STAGE_LABEL[s]}</p>
                </div>
            ))}
        </div>
    );
};

const ItemCard = ({ job, item, onUpdated }) => {
    const [showM, setShowM] = useState(false);
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const next = STAGES[STAGES.indexOf(item.progress) + 1];
    const fabricBlocked = item.fabricSource === 'customer' && job.fabricPickupStatus !== 'delivered_to_tailor';
    const blocked = item.progress === 'pending' && (!job.measurementsReady || fabricBlocked);
    const delivered = ['out_for_delivery', 'delivered'].includes(job.status);

    const request = async () => {
        setBusy(true);
        try {
            const res = await api.post(`/bridal/partner/tailor/jobs/${job._id}/items/${item._id}/progress`, { status: next, note: note.trim() || undefined });
            onUpdated(job._id, res.data.data);
            setNote('');
            toast.success('Sent to admin for verification');
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Could not update'));
        } finally {
            setBusy(false);
        }
    };

    const fields = item.measurementFields || [];
    const hasMeasurements = item.measurements && Object.keys(item.measurements).length > 0;

    return (
        <div className="rounded-2xl border border-[#F0E4F6] bg-white p-3.5">
            <div className="flex gap-3">
                <img src={getImageUrl(item.outfitImage) || PLACEHOLDER} alt="" className="h-20 w-16 shrink-0 rounded-xl object-cover" />
                <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-bold text-gray-900">{item.outfitName} <span className="font-medium text-gray-400">× {item.quantity}</span></p>
                    <p className="text-[12.5px] text-gray-500">{item.fabricSource === 'tailor' ? `Your fabric: ${item.fabricName}` : FABRIC_TEXT[job.fabricPickupStatus || 'pending']}</p>
                    {(job.trialSchedule === 'separate' ? item.trialDate : job.trialDate) && (
                        <p className="text-[12.5px] text-gray-500">Trial: {formatDate(job.trialSchedule === 'separate' ? item.trialDate : job.trialDate)}, {job.trialSchedule === 'separate' ? item.trialTimeSlot : job.trialTimeSlot}</p>
                    )}
                    {item.notes && <p className="text-[12.5px] text-gray-500">Note: {item.notes}</p>}
                </div>
            </div>

            <div className="mt-3"><StageBar progress={item.progress} /></div>

            <button type="button" onClick={() => setShowM((s) => !s)} className="mt-3 flex w-full items-center justify-between rounded-xl bg-[#FAF5FC] px-3 py-2 text-[13px] font-bold text-[#843D9B]">
                <span className="flex items-center gap-1.5"><Ruler size={14} /> Measurements {hasMeasurements ? '' : '(pending)'}</span>
                <ChevronDown size={16} className={showM ? 'rotate-180' : ''} />
            </button>
            {showM && (
                hasMeasurements ? (
                    <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 rounded-xl bg-gray-50 p-3 text-[12.5px]">
                        {fields.map((f) => (isHeadingField(f) ? (
                            <p key={f.key} className="col-span-2 pt-1 font-bold uppercase tracking-wide text-[#843D9B]">{f.label}</p>
                        ) : (
                            <p key={f.key} className="flex justify-between gap-2"><span className="text-gray-500">{f.label}</span><span className="font-bold text-gray-900">{item.measurements?.[f.key] || '—'}</span></p>
                        )))}
                    </div>
                ) : (
                    <p className="mt-2 text-[12.5px] text-gray-500">The measurement executive hasn't submitted measurements yet.</p>
                )
            )}

            {item.lastRejection && !item.pendingProgress && item.progress !== 'ready' && (
                <p className="mt-3 rounded-xl bg-rose-50 p-2.5 text-[12.5px] text-rose-700">
                    Admin didn't approve "{STAGE_LABEL[item.lastRejection.status]}": {item.lastRejection.adminNote}
                </p>
            )}

            {item.pendingProgress ? (
                <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-amber-50 p-2.5 text-[13px] font-semibold text-amber-800">
                    <Clock size={14} /> "{STAGE_LABEL[item.pendingProgress.status]}" waiting for admin approval
                </p>
            ) : item.progress === 'ready' ? (
                <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-emerald-50 p-2.5 text-[13px] font-semibold text-emerald-700">
                    <CheckCircle2 size={14} /> Ready {delivered ? '— handed over for delivery' : '— delivery partner will collect it'}
                </p>
            ) : next && !delivered && (
                <div className="mt-3 space-y-2">
                    {blocked ? (
                        <p className="rounded-xl bg-gray-50 p-2.5 text-[12.5px] text-gray-500">
                            {!job.measurementsReady ? 'Waiting for home-visit measurements.' : 'Waiting for the customer fabric to reach you.'}
                        </p>
                    ) : (
                        <>
                            <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} placeholder="Note for admin (optional)" className="h-10 w-full rounded-xl bg-[#FAF5FC] px-3 text-[13.5px] outline-none focus:ring-2 focus:ring-[#843D9B]" />
                            <button type="button" onClick={request} disabled={busy} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#843D9B] text-[14.5px] font-semibold text-white disabled:opacity-50">
                                {busy ? <Loader2 size={16} className="animate-spin" /> : NEXT_ACTION[item.progress]}
                            </button>
                        </>
                    )}
                </div>
            )}
        </div>
    );
};

const TailorBridalOrders = () => {
    const [jobs, setJobs] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [tab, setTab] = useState('active');

    const load = useCallback(async () => {
        setIsLoading(true);
        try {
            const res = await api.get('/bridal/partner/tailor/jobs');
            setJobs(res.data?.data || []);
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Could not load bridal orders'));
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const onUpdated = (jobId, item) => setJobs((prev) => prev.map((j) => (j._id === jobId ? { ...j, items: j.items.map((i) => (i._id === item._id ? item : i)) } : j)));

    const isDone = (j) => ['out_for_delivery', 'delivered'].includes(j.status);
    const visible = jobs.filter((j) => (tab === 'active' ? !isDone(j) : isDone(j)));

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="flex items-center gap-2 text-[20px] font-bold text-gray-900"><Crown size={20} className="text-[#843D9B]" /> Bridal Orders</h1>
                    <p className="text-[13px] text-gray-500">Mark progress — admin verifies before the customer sees it.</p>
                </div>
                <button type="button" onClick={load} className="rounded-full p-2 text-[#843D9B] hover:bg-[#F5EDFA]" aria-label="Refresh"><RefreshCw size={18} /></button>
            </div>

            <div className="flex gap-2">
                {[{ id: 'active', label: 'Active' }, { id: 'done', label: 'Completed' }].map((t) => (
                    <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`rounded-full px-4 py-2 text-xs font-semibold ${tab === t.id ? 'bg-[#843D9B] text-white' : 'bg-[#F5EDFA] text-[#843D9B]'}`}>
                        {t.label} ({jobs.filter((j) => (t.id === 'active' ? !isDone(j) : isDone(j))).length})
                    </button>
                ))}
            </div>

            {isLoading ? (
                <div className="flex justify-center py-16"><Loader2 className="animate-spin text-[#843D9B]" size={26} /></div>
            ) : visible.length === 0 ? (
                <div className="rounded-2xl border border-[#F0E4F6] bg-white py-14 text-center">
                    <Package className="mx-auto text-[#D9BFE6]" size={34} />
                    <p className="mt-2 font-bold text-gray-700">No bridal orders {tab === 'active' ? 'right now' : 'completed yet'}</p>
                </div>
            ) : (
                visible.map((job) => (
                    <section key={job._id} className="space-y-3 rounded-3xl bg-[#FAF5FC] p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                            <div>
                                <p className="text-[15.5px] font-bold text-gray-900">{job.bookingId}</p>
                                <p className="flex flex-wrap items-center gap-x-3 text-[12.5px] text-gray-500">
                                    <span>{job.customerName}</span>
                                    <span className="flex items-center gap-1"><MapPin size={12} /> {job.city}</span>
                                </p>
                            </div>
                            <span className="flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[12.5px] font-bold text-[#843D9B]"><CalendarDays size={13} /> Deliver by {formatDate(job.deliveryDate)}</span>
                        </div>
                        {job.notes && <p className="rounded-xl bg-white p-2.5 text-[12.5px] text-gray-600">Customer note: {job.notes}</p>}
                        {job.items.map((item) => <ItemCard key={item._id} job={job} item={item} onUpdated={onUpdated} />)}
                    </section>
                ))
            )}
        </div>
    );
};

export default TailorBridalOrders;
