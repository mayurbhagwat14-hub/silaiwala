import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
    CalendarDays, ChevronRight, Clock, Crown, ExternalLink, Loader2, MapPin, Package, Phone, RefreshCw, Ruler, Search, Star, User, X,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import api from '../../../utils/api';
import { TONE_CLASSES, apiError, formatDate, formatINR, isCancelError } from '../../customer/utils/bridal';
import { VISIT_STATUS, addressLine, mapsDirectionsUrl, useVisitSocket } from '../../../shared/utils/executiveVisit';
import VisitLiveMap from '../../../shared/components/VisitLiveMap';

const TABS = [
    { id: 'new', label: 'New Requests', statuses: ['pending'] },
    { id: 'active', label: 'Assigned / Live', statuses: ['assigned', 'on_the_way', 'arrived'] },
    { id: 'completed', label: 'Completed', statuses: ['completed'] },
    { id: 'closed', label: 'Rejected / Cancelled', statuses: ['rejected', 'cancelled'] },
];

const inputCls = 'w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold text-gray-900 outline-none focus:border-primary';

const StatusPill = ({ status }) => {
    const st = VISIT_STATUS[status] || VISIT_STATUS.pending;
    return <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide ring-1 ${TONE_CLASSES[st.tone]}`}>{st.label}</span>;
};

const Panel = ({ title, children, className = '' }) => (
    <div className={`rounded-2xl border border-gray-100 bg-white p-4 ${className}`}>
        {title && <h3 className="mb-3 text-xs font-black uppercase tracking-widest text-gray-500">{title}</h3>}
        {children}
    </div>
);

// ── Pick an executive (sorted by distance from the customer) ──
const AssignExecutive = ({ visit, onDone }) => {
    const [options, setOptions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [selected, setSelected] = useState('');
    const [note, setNote] = useState('');
    const [saving, setSaving] = useState(false);
    const current = visit.executive?._id;

    useEffect(() => {
        api.get(`/executive-visits/admin/${visit._id}/executives`)
            .then((res) => setOptions(res.data?.data || []))
            .catch((e) => { if (!isCancelError(e)) toast.error(apiError(e, 'Could not load executives')); })
            .finally(() => setLoading(false));
    }, [visit._id]);

    const assign = async () => {
        if (!selected) return toast.error('Choose an executive');
        setSaving(true);
        try {
            await api.patch(`/executive-visits/admin/${visit._id}/assign`, { executiveId: selected, note });
            toast.success(current ? 'Executive reassigned' : 'Executive assigned');
            onDone();
        } catch (e) {
            toast.error(apiError(e, 'Could not assign'));
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <div className="flex justify-center py-6"><Loader2 className="animate-spin text-primary" size={22} /></div>;
    if (!options.length) return <p className="text-sm text-gray-500">No verified measurement executives yet.</p>;

    return (
        <div className="space-y-3">
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {options.map((o) => {
                    const on = selected === String(o.userId);
                    const isCurrent = String(o.userId) === String(current);
                    return (
                        <button
                            key={o.userId}
                            type="button"
                            disabled={isCurrent}
                            onClick={() => setSelected(String(o.userId))}
                            className={`flex w-full items-center gap-3 rounded-xl p-3 text-left ring-1 disabled:opacity-50 ${on ? 'bg-primary/5 ring-2 ring-primary' : 'bg-white ring-gray-200'}`}
                        >
                            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 text-gray-500"><User size={16} /></span>
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-bold text-gray-900">{o.name}{isCurrent && ' (current)'}</span>
                                <span className="block text-xs font-medium text-gray-500">
                                    {o.phone} · {o.city || '—'} · {o.availabilityStatus || 'unknown'}
                                </span>
                            </span>
                            <span className="text-right text-xs font-bold text-gray-600">
                                {o.distanceKm != null ? `${o.distanceKm} km` : 'No GPS'}
                                <span className="block font-medium text-gray-400">{o.activeVisits} active · <Star size={10} className="-mt-0.5 inline" /> {Number(o.rating || 0).toFixed(1)}</span>
                            </span>
                        </button>
                    );
                })}
            </div>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Note for the executive (optional)" className={inputCls} />
            <button disabled={saving || !selected} onClick={assign} className="w-full rounded-xl bg-primary py-3 text-xs font-black uppercase tracking-widest text-white disabled:opacity-50">
                {saving ? 'Saving…' : current ? 'Reassign Executive' : 'Assign Executive'}
            </button>
        </div>
    );
};

const VisitDrawer = ({ visitId, onClose, onChanged }) => {
    const [visit, setVisit] = useState(null);
    const [loading, setLoading] = useState(true);
    const [liveLocation, setLiveLocation] = useState(null);

    const load = useCallback(async () => {
        try {
            const res = await api.get(`/executive-visits/${visitId}`);
            setVisit(res.data.data);
            setLiveLocation(res.data.data?.executiveLocation?.latitude ? res.data.data.executiveLocation : null);
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Could not load visit'));
        } finally {
            setLoading(false);
        }
    }, [visitId]);

    useEffect(() => { load(); }, [load]);

    useVisitSocket(visitId, {
        onUpdate: () => { load(); onChanged(); },
        onLocation: (d) => setLiveLocation({ latitude: d.latitude, longitude: d.longitude, updatedAt: d.updatedAt }),
    });

    const reject = async () => {
        const reason = window.prompt('Reason for the customer (required):');
        if (!reason || reason.trim().length < 3) return;
        try {
            await api.patch(`/executive-visits/admin/${visitId}/reject`, { reason: reason.trim() });
            toast.success('Request rejected');
            load();
            onChanged();
        } catch (e) {
            toast.error(apiError(e, 'Could not reject'));
        }
    };

    const canAssign = visit && ['pending', 'assigned', 'on_the_way'].includes(visit.status);

    return (
        <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/40" onClick={onClose} />
            <motion.div initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'tween', duration: 0.25 }} className="relative flex h-full w-full max-w-2xl flex-col bg-gray-50 shadow-2xl">
                <div className="flex items-center justify-between border-b border-gray-100 bg-white p-5">
                    <div>
                        <h2 className="text-lg font-black text-gray-900">{visit?.requestId || 'Visit'}</h2>
                        {visit && <div className="mt-1 flex items-center gap-2"><StatusPill status={visit.status} /><span className="text-xs text-gray-400">{new Date(visit.createdAt).toLocaleString('en-IN')}</span></div>}
                    </div>
                    <button onClick={onClose} className="rounded-lg p-2 hover:bg-gray-50"><X size={18} /></button>
                </div>

                {loading || !visit ? (
                    <div className="flex flex-1 items-center justify-center"><Loader2 className="animate-spin text-primary" size={26} /></div>
                ) : (
                    <div className="flex-1 space-y-4 overflow-y-auto p-5">
                        {canAssign && (
                            <Panel title={visit.executive ? 'Reassign Executive' : 'Assign Executive'} className={visit.status === 'pending' ? 'border-primary/30 ring-2 ring-primary/10' : ''}>
                                <AssignExecutive visit={visit} onDone={() => { load(); onChanged(); }} />
                                <button onClick={reject} className="mt-3 text-xs font-black uppercase tracking-widest text-rose-600">Reject request</button>
                            </Panel>
                        )}

                        {['on_the_way', 'arrived'].includes(visit.status) && (
                            <Panel title="Live Location">
                                <VisitLiveMap address={visit.address} location={liveLocation} height="260px" />
                            </Panel>
                        )}

                        <Panel title="Customer">
                            <div className="space-y-2 text-sm font-medium text-gray-700">
                                <p className="flex gap-2"><User size={15} className="mt-0.5 shrink-0 text-gray-400" /> {visit.contactName} {visit.customer?.name && visit.customer.name !== visit.contactName && <span className="text-gray-400">(account: {visit.customer.name})</span>}</p>
                                <p className="flex gap-2"><Phone size={15} className="mt-0.5 shrink-0 text-gray-400" /> <a href={`tel:${visit.contactPhone}`} className="text-primary">{visit.contactPhone}</a></p>
                                <p className="flex gap-2"><MapPin size={15} className="mt-0.5 shrink-0 text-gray-400" /> {addressLine(visit.address)}</p>
                                <a href={mapsDirectionsUrl(visit.address)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-black uppercase tracking-widest text-primary">Open in Maps <ExternalLink size={12} /></a>
                                <p className="flex gap-2"><CalendarDays size={15} className="mt-0.5 shrink-0 text-gray-400" /> {formatDate(visit.preferredDate)}, {visit.preferredTimeSlot}</p>
                                {visit.interests?.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5">{visit.interests.map((i) => <span key={i} className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary">{i}</span>)}</div>
                                )}
                                {visit.notes && <p className="rounded-xl bg-gray-50 p-3 text-gray-600">{visit.notes}</p>}
                                <p>Visit charge: <b>{visit.visitCharge > 0 ? formatINR(visit.visitCharge) : 'Free'}</b>{visit.visitChargePayment?.status === 'refunded' ? (
                                    <span className="text-sky-600"> · paid online, refunded to wallet</span>
                                ) : visit.visitChargePayment?.method === 'online' ? (
                                    <span className="text-emerald-600"> · paid online</span>
                                ) : ['cash', 'upi'].includes(visit.visitChargePayment?.method) ? (
                                    <span className="text-emerald-600"> · collected by {visit.visitChargePayment.method.toUpperCase()}</span>
                                ) : null}</p>
                            </div>
                        </Panel>

                        {visit.executive && (
                            <Panel title="Executive">
                                <div className="flex items-center gap-3 text-sm">
                                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-100 text-gray-500"><Ruler size={17} /></span>
                                    <div className="flex-1">
                                        <p className="font-bold text-gray-900">{visit.executive.name}</p>
                                        <p className="text-xs font-medium text-gray-500">{visit.executive.phone}</p>
                                    </div>
                                    {visit.adminNote && <p className="max-w-[50%] text-xs text-gray-500">Note: {visit.adminNote}</p>}
                                </div>
                            </Panel>
                        )}

                        <Panel title={`Orders placed (${visit.placedOrders?.length || 0})`}>
                            {visit.placedOrders?.length ? (
                                <div className="space-y-2">
                                    {visit.placedOrders.map((o) => (
                                        <Link
                                            key={o._id || o.reference}
                                            to={o.kind === 'bridal' ? '/admin/bridal-bookings' : '/admin/orders'}
                                            className="flex items-center gap-3 rounded-xl bg-gray-50 p-3"
                                        >
                                            <span className="text-primary">{o.kind === 'bridal' ? <Crown size={16} /> : <Package size={16} />}</span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate text-sm font-bold text-gray-900">{o.title}</span>
                                                <span className="block text-xs font-medium text-gray-500">{o.reference}{o.amount ? ` · ${formatINR(o.amount)}` : ''}</span>
                                            </span>
                                            <ChevronRight size={16} className="text-gray-400" />
                                        </Link>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-sm text-gray-500">No orders yet. The executive places them during the visit.</p>
                            )}
                            {visit.executiveNote && <p className="mt-3 rounded-xl bg-gray-50 p-3 text-sm text-gray-600">Executive note: {visit.executiveNote}</p>}
                        </Panel>

                        <Panel title="Timeline">
                            <ol className="space-y-2">
                                {[...(visit.timeline || [])].reverse().map((t, i) => (
                                    <li key={t._id || i} className="flex gap-2 text-sm">
                                        <Clock size={13} className="mt-1 shrink-0 text-gray-400" />
                                        <span className="flex-1 text-gray-700">{t.message} <span className="text-xs text-gray-400">· {t.by} · {new Date(t.at).toLocaleString('en-IN')}</span></span>
                                    </li>
                                ))}
                            </ol>
                            {visit.rejectionReason && <p className="mt-2 text-sm text-rose-600">Rejected: {visit.rejectionReason}</p>}
                            {visit.cancellationReason && <p className="mt-2 text-sm text-gray-600">Cancelled: {visit.cancellationReason}</p>}
                        </Panel>
                    </div>
                )}
            </motion.div>
        </div>
    );
};

const AdminExecutiveVisits = () => {
    const [visits, setVisits] = useState([]);
    const [counts, setCounts] = useState({});
    const [isLoading, setIsLoading] = useState(true);
    const [tab, setTab] = useState('new');
    const [search, setSearch] = useState('');
    const [openId, setOpenId] = useState(null);

    const fetchVisits = useCallback(async () => {
        try {
            const res = await api.get('/executive-visits/admin/list');
            setVisits(res.data?.data || []);
            setCounts(res.data?.counts || {});
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Failed to load visit requests'));
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => { fetchVisits(); }, [fetchVisits]);

    const tabCount = (t) => t.statuses.reduce((s, st) => s + (counts[st] || 0), 0);
    const activeTab = TABS.find((t) => t.id === tab);

    const visible = useMemo(() => {
        const q = search.trim().toLowerCase();
        return visits.filter((v) => activeTab.statuses.includes(v.status) && (!q
            || v.requestId?.toLowerCase().includes(q)
            || v.contactName?.toLowerCase().includes(q)
            || v.contactPhone?.includes(q)
            || v.address?.city?.toLowerCase().includes(q)));
    }, [visits, activeTab, search]);

    return (
        <div className="space-y-6">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                    <h1 className="flex items-center gap-2 text-2xl font-black text-gray-900"><Ruler className="text-primary" size={24} /> Measurement Executive Requests</h1>
                    <p className="mt-1 text-sm font-medium text-gray-500">Customers asking for a home visit. Assign an executive and follow the visit live.</p>
                </div>
                <button onClick={() => { setIsLoading(true); fetchVisits(); }} className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-black uppercase tracking-widest text-gray-700 ring-1 ring-gray-200"><RefreshCw size={14} /> Refresh</button>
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
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search ID, name, phone, city…" className={`${inputCls} bg-white pl-11`} />
            </div>

            {isLoading ? (
                <div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary" size={28} /></div>
            ) : visible.length === 0 ? (
                <div className="rounded-2xl border border-gray-100 bg-white py-16 text-center">
                    <Ruler className="mx-auto text-gray-300" size={36} />
                    <p className="mt-3 font-bold text-gray-700">No requests here</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {visible.map((v) => (
                        <div key={v._id} className="flex flex-col gap-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm md:flex-row md:items-center">
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <p className="font-black text-gray-900">{v.requestId}</p>
                                    <StatusPill status={v.status} />
                                    {v.placedOrders?.length > 0 && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">{v.placedOrders.length} order(s)</span>}
                                </div>
                                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs font-medium text-gray-500">
                                    <span className="flex items-center gap-1"><User size={12} /> {v.contactName} · {v.contactPhone}</span>
                                    <span className="flex items-center gap-1"><MapPin size={12} /> {v.address?.city}</span>
                                    <span className="flex items-center gap-1"><CalendarDays size={12} /> {formatDate(v.preferredDate)} {v.preferredTimeSlot}</span>
                                    {v.executive && <span className="flex items-center gap-1"><Ruler size={12} /> {v.executive.name}</span>}
                                </div>
                                {v.interests?.length > 0 && <p className="mt-1 truncate text-xs font-semibold text-primary">{v.interests.join(' · ')}</p>}
                            </div>
                            <button onClick={() => setOpenId(v._id)} className="rounded-xl bg-primary/10 px-4 py-2 text-xs font-black uppercase tracking-widest text-primary">
                                {v.status === 'pending' ? 'Assign' : 'View Details'}
                            </button>
                        </div>
                    ))}
                </div>
            )}

            <AnimatePresence>
                {openId && <VisitDrawer key={openId} visitId={openId} onClose={() => setOpenId(null)} onChanged={fetchVisits} />}
            </AnimatePresence>
        </div>
    );
};

export default AdminExecutiveVisits;
