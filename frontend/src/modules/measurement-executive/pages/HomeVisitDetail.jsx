import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
    CalendarDays, Check, CheckCircle2, ChevronLeft, Crown, ExternalLink, KeyRound, MapPin, Minus, Navigation, Package, Phone, Plus, Scissors, Wallet,
} from 'lucide-react';
import api from '../../../utils/api';
import { getImageUrl } from '../../../utils/imageUrl';
import { isHeadingField } from '../../../utils/measurementFields';
import {
    Card, EmptyState, Loading, OutlineButton, PageHeader, Pill, PrimaryButton, Screen, Sheet, inputClass, textareaClass,
} from '../components/ui';
import { apiError, dateFromToday, formatDate, formatINR, isCancelError } from '../../customer/utils/bridal';
import {
    VISIT_STATUS, VISIT_TIME_SLOTS, addressLine, mapsDirectionsUrl, useVisitSocket,
} from '../../../shared/utils/executiveVisit';
import VisitLiveMap from '../../../shared/components/VisitLiveMap';

const TONE = { amber: 'amber', violet: 'purple', blue: 'purple', green: 'green', red: 'red', gray: 'gray' };
const LOCATION_PING_MS = 8000;
const PLACEHOLDER = 'https://placehold.co/120x150/f3e9f9/6a2a8c?text=Outfit';

// Used when the service category has no admin-defined measurement form
const FALLBACK_FIELDS = [
    { type: 'field', key: 'chest', label: 'Chest / Bust (in)', isRequired: false },
    { type: 'field', key: 'waist', label: 'Waist (in)', isRequired: false },
    { type: 'field', key: 'hip', label: 'Hip (in)', isRequired: false },
    { type: 'field', key: 'shoulder', label: 'Shoulder (in)', isRequired: false },
    { type: 'field', key: 'length', label: 'Length (in)', isRequired: false },
    { type: 'field', key: 'sleeveLength', label: 'Sleeve Length (in)', isRequired: false },
    { type: 'field', key: 'armhole', label: 'Armhole (in)', isRequired: false },
    { type: 'field', key: 'neck', label: 'Neck (in)', isRequired: false },
];

const num = (v) => v.replace(/[^0-9.]/g, '').slice(0, 6);
const titleCase = (s) => String(s).toLowerCase().replace(/(^|[\s/&(-])([a-z])/g, (m, p, c) => p + c.toUpperCase());

/** Grid of measurement inputs for a list of admin fields (headings render as section titles) */
const MeasurementInputs = ({ fields, values, onChange }) => (
    <div className="grid grid-cols-2 gap-2.5">
        {fields.map((f) => (isHeadingField(f) ? (
            <p key={f.key} className="col-span-2 pt-1 text-[13px] font-bold uppercase tracking-wide text-[#6A2A8C]">{f.label}</p>
        ) : (
            <label key={f.key} className="block">
                <span className="mb-1 block truncate text-[13px] font-medium text-gray-600">{f.label}{f.isRequired !== false && <span className="text-rose-500"> *</span>}</span>
                <input inputMode="decimal" value={values?.[f.key] || ''} placeholder={f.placeholder || ''} onChange={(e) => onChange(f.key, num(e.target.value))} className={`${inputClass} h-[44px] text-[15px]`} />
            </label>
        )))}
    </div>
);

// ─── Stitching service order ────────────────────────────────────────────────
const ServiceOrderSheet = ({ open, onClose, visitId, onPlaced }) => {
    const [categories, setCategories] = useState([]);
    const [category, setCategory] = useState(null);
    const [services, setServices] = useState([]);
    const [loadingServices, setLoadingServices] = useState(false);
    const [service, setService] = useState(null);
    const [quantity, setQuantity] = useState(1);
    const [values, setValues] = useState({});
    const [notes, setNotes] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open || categories.length) return;
        api.get('/products/categories', { params: { type: 'service' } })
            .then((res) => setCategories((res.data?.data || []).filter((c) => c?.name && c.isActive !== false && !/bridal/i.test(c.name))))
            .catch((e) => { if (!isCancelError(e)) toast.error('Could not load services'); });
    }, [open, categories.length]);

    const pickCategory = async (c) => {
        setCategory(c);
        setService(null);
        setLoadingServices(true);
        try {
            const res = await api.get('/services', { params: { category: c._id } });
            setServices(res.data?.data || []);
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Could not load services'));
        } finally {
            setLoadingServices(false);
        }
    };

    const fields = useMemo(() => {
        const f = service?.category?.measurementFields;
        return Array.isArray(f) && f.length ? f : FALLBACK_FIELDS;
    }, [service]);

    const reset = () => {
        setCategory(null); setServices([]); setService(null); setQuantity(1); setValues({}); setNotes('');
    };

    const place = async () => {
        const inputs = fields.filter((f) => !isHeadingField(f));
        const miss = inputs.find((f) => f.isRequired !== false && !String(values[f.key] || '').trim());
        if (miss) return toast.error(`Enter ${miss.label}`);
        if (!inputs.some((f) => String(values[f.key] || '').trim())) return toast.error('Enter the measurements you took');
        setSaving(true);
        try {
            const res = await api.post(`/executive-visits/partner/${visitId}/orders`, {
                kind: 'service',
                serviceId: service._id,
                quantity,
                fabricSource: 'customer',
                measurementFields: fields,
                measurements: values,
                notes,
                categoryId: service.category?._id || category?._id,
                garmentType: titleCase(service.category?.name || category?.name || service.title),
            });
            toast.success(`Order ${res.data?.placed?.reference || ''} placed`);
            reset();
            onPlaced(res.data.data);
        } catch (e) {
            toast.error(apiError(e, 'Could not place the order'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Sheet
            open={open}
            onClose={onClose}
            title="Stitching order"
            subtitle={service ? service.title : category ? titleCase(category.name) : 'Choose a service'}
            icon={Scissors}
            footer={service ? <PrimaryButton loading={saving} onClick={place}>Place order for customer</PrimaryButton> : null}
        >
            {!category ? (
                <div className="grid grid-cols-2 gap-2.5">
                    {categories.map((c) => (
                        <button key={c._id} type="button" onClick={() => pickCategory(c)} className="flex items-center gap-2.5 rounded-xl bg-[#F6F2F9] p-3 text-left">
                            {c.image ? <img src={getImageUrl(c.image)} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white text-[#6A2A8C]"><Scissors size={17} /></span>}
                            <span className="text-[14px] font-semibold leading-tight">{titleCase(c.name)}</span>
                        </button>
                    ))}
                    {!categories.length && <p className="col-span-2 py-6 text-center text-sm text-gray-500">Loading services…</p>}
                </div>
            ) : !service ? (
                <div className="space-y-2.5">
                    <button type="button" onClick={() => setCategory(null)} className="flex items-center gap-1 text-[14px] font-semibold text-[#6A2A8C]"><ChevronLeft size={16} /> All categories</button>
                    {loadingServices ? <Loading label="Loading services…" /> : services.length === 0 ? (
                        <EmptyState icon={Scissors} title="No services in this category" />
                    ) : services.map((s) => (
                        <button key={s._id} type="button" onClick={() => { setService(s); setValues({}); }} className="flex w-full items-center gap-3 rounded-xl bg-white p-3 text-left ring-1 ring-[#F0E6F6]">
                            <img src={getImageUrl(s.images?.[0] || s.image) || PLACEHOLDER} alt="" className="h-14 w-12 rounded-lg object-cover" />
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-[15px] font-semibold">{s.title}</span>
                                <span className="block truncate text-[13px] text-gray-500">{s.tailor?.shopName || 'Sewzella partner'}{s.tailor?.rating ? ` · ★ ${Number(s.tailor.rating).toFixed(1)}` : ''}</span>
                            </span>
                            <span className="text-[15px] font-bold text-[#6A2A8C]">{formatINR(s.basePrice)}</span>
                        </button>
                    ))}
                </div>
            ) : (
                <div className="space-y-4">
                    <button type="button" onClick={() => setService(null)} className="flex items-center gap-1 text-[14px] font-semibold text-[#6A2A8C]"><ChevronLeft size={16} /> Change service</button>
                    <div className="flex items-center justify-between rounded-xl bg-[#F6F2F9] p-3">
                        <span className="min-w-0">
                            <span className="block truncate text-[15px] font-semibold">{service.title}</span>
                            <span className="block text-[13px] text-gray-500">{service.tailor?.shopName} · {formatINR(service.basePrice)} each</span>
                        </span>
                        <span className="flex items-center gap-2">
                            <button type="button" aria-label="Less" onClick={() => setQuantity((q) => Math.max(1, q - 1))} className="flex h-8 w-8 items-center justify-center rounded-lg bg-white"><Minus size={14} /></button>
                            <span className="w-5 text-center font-bold">{quantity}</span>
                            <button type="button" aria-label="More" onClick={() => setQuantity((q) => Math.min(20, q + 1))} className="flex h-8 w-8 items-center justify-center rounded-lg bg-white"><Plus size={14} /></button>
                        </span>
                    </div>
                    <MeasurementInputs fields={fields} values={values} onChange={(k, v) => setValues((s) => ({ ...s, [k]: v }))} />
                    <textarea rows={2} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Style notes for the tailor (optional)" className={textareaClass} />
                    <p className="text-[12.5px] text-gray-500">Customer's own fabric. Final price (incl. fees) is calculated by the system; the customer pays in their app after the tailor accepts.</p>
                </div>
            )}
        </Sheet>
    );
};

// ─── Bridal booking ─────────────────────────────────────────────────────────
const BridalOrderSheet = ({ open, onClose, visitId, onPlaced }) => {
    const [outfits, setOutfits] = useState([]);
    const [fabrics, setFabrics] = useState([]);
    const [cart, setCart] = useState({}); // outfitId -> { quantity, fabricSource, fabricId, measurements }
    const [step, setStep] = useState('pick');
    const [trial, setTrial] = useState({ date: '', timeSlot: '' });
    const [deliveryDate, setDeliveryDate] = useState('');
    const [notes, setNotes] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open || outfits.length) return;
        Promise.allSettled([api.get('/bridal/outfits'), api.get('/bridal/fabrics')]).then(([o, f]) => {
            if (o.status === 'fulfilled') setOutfits(o.value.data?.data || []);
            else toast.error('Could not load bridal outfits');
            if (f.status === 'fulfilled') setFabrics(f.value.data?.data || []);
        });
    }, [open, outfits.length]);

    const selected = outfits.filter((o) => cart[o._id]);
    const update = (id, patch) => setCart((c) => ({ ...c, [id]: { ...c[id], ...patch } }));
    const toggle = (o) => setCart((c) => {
        const next = { ...c };
        if (next[o._id]) delete next[o._id];
        else next[o._id] = { quantity: 1, fabricSource: 'customer', fabricId: '', measurements: {} };
        return next;
    });

    const reset = () => {
        setCart({}); setStep('pick'); setTrial({ date: '', timeSlot: '' }); setDeliveryDate(''); setNotes('');
    };

    const validate = () => {
        for (const o of selected) {
            const it = cart[o._id];
            if (it.fabricSource === 'tailor' && !it.fabricId) return `${o.name}: choose a fabric`;
            const miss = (o.measurementFields || []).find((f) => !isHeadingField(f) && f.isRequired !== false && !String(it.measurements?.[f.key] || '').trim());
            if (miss) return `${o.name}: enter ${miss.label}`;
        }
        if (!deliveryDate) return 'Choose the delivery date';
        if (!trial.date || !trial.timeSlot) return 'Choose the trial date and time';
        if (trial.date > deliveryDate) return 'Trial must be on or before the delivery date';
        return null;
    };

    const place = async () => {
        const err = validate();
        if (err) return toast.error(err);
        setSaving(true);
        try {
            const res = await api.post(`/executive-visits/partner/${visitId}/orders`, {
                kind: 'bridal',
                items: selected.map((o) => ({
                    outfitId: o._id,
                    quantity: cart[o._id].quantity,
                    fabricSource: cart[o._id].fabricSource,
                    fabricId: cart[o._id].fabricSource === 'tailor' ? cart[o._id].fabricId : undefined,
                    measurements: cart[o._id].measurements,
                })),
                trialDate: trial.date,
                trialTimeSlot: trial.timeSlot,
                requestedDeliveryDate: deliveryDate,
                notes,
            });
            toast.success(`Bridal booking ${res.data?.placed?.reference || ''} placed`);
            reset();
            onPlaced(res.data.data);
        } catch (e) {
            toast.error(apiError(e, 'Could not place the booking'));
        } finally {
            setSaving(false);
        }
    };

    const footer = step === 'pick'
        ? <PrimaryButton disabled={!selected.length} onClick={() => setStep('details')}>Continue with {selected.length || 0} outfit{selected.length === 1 ? '' : 's'}</PrimaryButton>
        : <PrimaryButton loading={saving} onClick={place}>Send bridal request</PrimaryButton>;

    return (
        <Sheet open={open} onClose={onClose} title="Bridal booking" subtitle={step === 'pick' ? 'Select outfits' : 'Measurements, fabric & dates'} icon={Crown} footer={footer}>
            {step === 'pick' ? (
                <div className="grid grid-cols-2 gap-2.5">
                    {outfits.map((o) => {
                        const on = !!cart[o._id];
                        return (
                            <button key={o._id} type="button" onClick={() => toggle(o)} className={`overflow-hidden rounded-xl text-left ${on ? 'ring-2 ring-[#6A2A8C]' : 'ring-1 ring-[#F0E6F6]'}`}>
                                <span className="relative block h-32 bg-[#F6F2F9]">
                                    <img src={getImageUrl(o.images?.[0]) || PLACEHOLDER} alt="" className="h-full w-full object-cover" />
                                    {on && <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#6A2A8C] text-white"><Check size={14} /></span>}
                                </span>
                                <span className="block p-2">
                                    <span className="block truncate text-[14px] font-semibold">{o.name}</span>
                                    <span className="text-[13px] font-bold text-[#6A2A8C]">{formatINR(o.price)}</span>
                                </span>
                            </button>
                        );
                    })}
                    {!outfits.length && <p className="col-span-2 py-6 text-center text-sm text-gray-500">Loading outfits…</p>}
                </div>
            ) : (
                <div className="space-y-5">
                    <button type="button" onClick={() => setStep('pick')} className="flex items-center gap-1 text-[14px] font-semibold text-[#6A2A8C]"><ChevronLeft size={16} /> Change outfits</button>
                    {selected.map((o) => {
                        const it = cart[o._id];
                        return (
                            <div key={o._id} className="space-y-3 rounded-2xl bg-[#FBF7FD] p-3.5 ring-1 ring-[#F0E6F6]">
                                <div className="flex items-center justify-between gap-2">
                                    <p className="min-w-0 truncate text-[15px] font-bold">{o.name}</p>
                                    <span className="flex items-center gap-2">
                                        <button type="button" aria-label="Less" onClick={() => update(o._id, { quantity: Math.max(1, it.quantity - 1) })} className="flex h-7 w-7 items-center justify-center rounded-lg bg-white"><Minus size={13} /></button>
                                        <span className="w-4 text-center text-sm font-bold">{it.quantity}</span>
                                        <button type="button" aria-label="More" onClick={() => update(o._id, { quantity: Math.min(20, it.quantity + 1) })} className="flex h-7 w-7 items-center justify-center rounded-lg bg-white"><Plus size={13} /></button>
                                    </span>
                                </div>
                                <div className="flex gap-2">
                                    {[{ id: 'customer', label: "Customer's fabric" }, { id: 'tailor', label: 'Tailor fabric' }].map((opt) => (
                                        <button key={opt.id} type="button" onClick={() => update(o._id, { fabricSource: opt.id })} className={`flex-1 rounded-lg py-2 text-[13px] font-semibold ${it.fabricSource === opt.id ? 'bg-[#6A2A8C] text-white' : 'bg-white ring-1 ring-[#E8DCEF]'}`}>{opt.label}</button>
                                    ))}
                                </div>
                                {it.fabricSource === 'tailor' && (
                                    <select value={it.fabricId} onChange={(e) => update(o._id, { fabricId: e.target.value })} className={`${inputClass} h-[44px] text-[15px]`}>
                                        <option value="">Choose fabric</option>
                                        {fabrics.map((f) => (
                                            <option key={f._id} value={f._id}>{f.title || f.name} — {formatINR(f.discountPrice > 0 ? f.discountPrice : f.price)}{f.tailor?.shopName ? ` (${f.tailor.shopName})` : ''}</option>
                                        ))}
                                    </select>
                                )}
                                <MeasurementInputs
                                    fields={o.measurementFields || []}
                                    values={it.measurements}
                                    onChange={(k, v) => update(o._id, { measurements: { ...it.measurements, [k]: v } })}
                                />
                            </div>
                        );
                    })}

                    <div className="space-y-2.5">
                        <p className="text-[14.5px] font-semibold">Delivery needed by</p>
                        <input type="date" min={dateFromToday(1)} value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} className={inputClass} />
                        <p className="pt-1 text-[14.5px] font-semibold">Trial / fitting</p>
                        <input type="date" min={dateFromToday(1)} max={deliveryDate || undefined} value={trial.date} onChange={(e) => setTrial((t) => ({ ...t, date: e.target.value }))} className={inputClass} />
                        <div className="grid grid-cols-3 gap-2">
                            {VISIT_TIME_SLOTS.map((s) => (
                                <button key={s} type="button" onClick={() => setTrial((t) => ({ ...t, timeSlot: s }))} className={`rounded-lg py-2 text-[13px] font-semibold ${trial.timeSlot === s ? 'bg-[#6A2A8C] text-white' : 'bg-white ring-1 ring-[#E8DCEF]'}`}>{s}</button>
                            ))}
                        </div>
                        <textarea rows={2} maxLength={800} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Design notes (optional)" className={textareaClass} />
                        <p className="text-[12.5px] text-gray-500">Goes to admin for review like any bridal request. The customer pays the advance in their app after admin accepts.</p>
                    </div>
                </div>
            )}
        </Sheet>
    );
};

// ─── Finish visit (visit charge must be confirmed) ──────────────────────────
const CompleteSheet = ({ open, onClose, visit, onDone }) => {
    const [method, setMethod] = useState('');
    const [confirmed, setConfirmed] = useState(false);
    const [note, setNote] = useState('');
    const [saving, setSaving] = useState(false);
    // Charge already paid by the customer in the app → nothing to collect
    const paidOnline = visit?.visitChargePayment?.method === 'online' && visit?.visitChargePayment?.status === 'paid';
    const charge = paidOnline ? 0 : visit?.visitCharge || 0;
    const canSubmit = charge === 0 || (method && confirmed);

    const submit = async () => {
        setSaving(true);
        try {
            const res = await api.patch(`/executive-visits/partner/${visit._id}/complete`, {
                paymentMethod: charge > 0 ? method : undefined,
                paymentConfirmed: charge > 0 ? confirmed : undefined,
                note,
            });
            toast.success('Visit completed');
            onDone(res.data.data);
        } catch (e) {
            toast.error(apiError(e, 'Could not complete the visit'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Sheet open={open} onClose={onClose} title="Complete visit" icon={CheckCircle2} footer={<PrimaryButton disabled={!canSubmit} loading={saving} onClick={submit}>Complete visit</PrimaryButton>}>
            <div className="space-y-4">
                <p className="text-[14px] text-gray-600">{visit?.placedOrders?.length || 0} order(s) placed in this visit.</p>
                {charge > 0 ? (
                    <div className="space-y-3 rounded-2xl bg-[#FBF7FD] p-4 ring-1 ring-[#F0E6F6]">
                        <p className="flex items-center gap-2 text-[15px] font-bold"><Wallet size={17} className="text-[#6A2A8C]" /> Collect visit charge {formatINR(charge)}</p>
                        <div className="flex gap-2">
                            {['cash', 'upi'].map((m) => (
                                <button key={m} type="button" onClick={() => { setMethod(m); setConfirmed(false); }} className={`flex-1 rounded-xl py-2.5 text-[14px] font-semibold uppercase ${method === m ? 'bg-[#6A2A8C] text-white' : 'bg-white ring-1 ring-[#E8DCEF]'}`}>{m}</button>
                            ))}
                        </div>
                        {method && (
                            <label className="flex items-start gap-2.5 text-[14px]">
                                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[#6A2A8C]" />
                                I have received {formatINR(charge)} by {method.toUpperCase()}
                            </label>
                        )}
                    </div>
                ) : paidOnline ? (
                    <p className="rounded-xl bg-emerald-50 p-3 text-[14px] text-emerald-700">Customer already paid {formatINR(visit.visitCharge)} online. Don't collect any money — it will be added to your wallet when you complete the visit.</p>
                ) : (
                    <p className="rounded-xl bg-emerald-50 p-3 text-[14px] text-emerald-700">No visit charge for this visit.</p>
                )}
                <textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Visit notes for admin (optional)" className={textareaClass} />
            </div>
        </Sheet>
    );
};

// ─── Page ───────────────────────────────────────────────────────────────────
const HomeVisitDetail = () => {
    const { id } = useParams();
    const [visit, setVisit] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [otp, setOtp] = useState('');
    const [myLocation, setMyLocation] = useState(null);
    const [gpsError, setGpsError] = useState('');
    const [sheet, setSheet] = useState(null); // 'service' | 'bridal' | 'complete'
    const lastPing = useRef(0);

    const load = useCallback(async () => {
        try {
            const res = await api.get(`/executive-visits/${id}`);
            setVisit(res.data.data);
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Could not load the visit'));
        } finally {
            setIsLoading(false);
        }
    }, [id]);

    useEffect(() => { load(); }, [load]);
    useVisitSocket(id, { onUpdate: (d) => { if (d.status !== visit?.status) load(); } });

    // Share live location while travelling to the customer
    const sharing = visit?.status === 'on_the_way';
    useEffect(() => {
        if (!sharing) return undefined;
        if (!navigator.geolocation) {
            setGpsError('Location is not supported on this device');
            return undefined;
        }
        const watchId = navigator.geolocation.watchPosition(
            (pos) => {
                const loc = { latitude: pos.coords.latitude, longitude: pos.coords.longitude, updatedAt: new Date().toISOString() };
                setMyLocation(loc);
                setGpsError('');
                if (Date.now() - lastPing.current >= LOCATION_PING_MS) {
                    lastPing.current = Date.now();
                    api.post(`/executive-visits/partner/${id}/location`, { latitude: loc.latitude, longitude: loc.longitude }).catch(() => {});
                }
            },
            (err) => setGpsError(err.code === 1 ? 'Allow location access so the customer can track you' : 'Waiting for GPS…'),
            { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
        );
        return () => navigator.geolocation.clearWatch(watchId);
    }, [sharing, id]);

    const act = async (fn, success) => {
        setBusy(true);
        try {
            const res = await fn();
            setVisit(res.data.data);
            if (success) toast.success(success);
        } catch (e) {
            toast.error(apiError(e, 'Something went wrong'));
        } finally {
            setBusy(false);
        }
    };

    if (isLoading) return <Screen><PageHeader title="Home Visit" backTo="/executive/requests" /><Loading /></Screen>;
    if (!visit) return <Screen><PageHeader title="Home Visit" backTo="/executive/requests" /><EmptyState title="Visit not found" /></Screen>;

    const st = VISIT_STATUS[visit.status] || VISIT_STATUS.pending;
    const closed = ['completed', 'rejected', 'cancelled'].includes(visit.status);

    return (
        <Screen>
            <PageHeader title="Home Visit" backTo="/executive/requests" right={<Pill tone={TONE[st.tone]}>{st.label}</Pill>} />
            <div className="space-y-3 px-4 pb-10 md:px-0">
                <Card className="space-y-2.5 p-4 text-[14px]">
                    <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                            <p className="truncate text-[16px] font-bold">{visit.contactName}</p>
                            <p className="text-[13px] text-gray-500">Request #{visit.requestId}</p>
                        </div>
                        {!closed && <a href={`tel:${visit.contactPhone}`} className="flex items-center gap-1.5 rounded-xl bg-[#6A2A8C] px-3 py-2 text-[13px] font-semibold text-white"><Phone size={14} /> Call</a>}
                    </div>
                    <p className="flex gap-2 text-gray-600"><MapPin size={16} className="mt-0.5 shrink-0 text-gray-400" /> {addressLine(visit.address)}</p>
                    <p className="flex gap-2 text-gray-600"><CalendarDays size={16} className="mt-0.5 shrink-0 text-gray-400" /> {formatDate(visit.preferredDate)}, {visit.preferredTimeSlot}</p>
                    {visit.interests?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">{visit.interests.map((i) => <Pill key={i}>{i}</Pill>)}</div>
                    )}
                    {visit.notes && <p className="rounded-xl bg-gray-50 p-3 text-gray-600">{visit.notes}</p>}
                    {visit.adminNote && <p className="rounded-xl bg-amber-50 p-3 text-amber-800">Admin: {visit.adminNote}</p>}
                    <p className="text-gray-600">Visit charge: <b>{visit.visitCharge > 0 ? formatINR(visit.visitCharge) : 'Free'}</b>{visit.visitChargePayment?.method === 'online' && visit.visitChargePayment?.status === 'paid' && <span className="font-semibold text-emerald-600"> · paid online, don't collect</span>}</p>
                    {!closed && (
                        <a href={mapsDirectionsUrl(visit.address)} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 font-semibold text-[#6A2A8C]"><Navigation size={15} /> Directions <ExternalLink size={12} /></a>
                    )}
                </Card>

                {visit.status === 'assigned' && (
                    <PrimaryButton icon={Navigation} loading={busy} onClick={() => act(() => api.patch(`/executive-visits/partner/${id}/start`), 'Trip started — sharing live location')}>
                        Start trip to customer
                    </PrimaryButton>
                )}

                {visit.status === 'on_the_way' && (
                    <>
                        <VisitLiveMap address={visit.address} location={myLocation} height="240px" />
                        {gpsError && <p className="rounded-xl bg-amber-50 p-3 text-[13.5px] text-amber-800">{gpsError}</p>}
                        <Card className="space-y-3 p-4">
                            <p className="flex items-center gap-2 text-[15px] font-bold"><KeyRound size={17} className="text-[#6A2A8C]" /> Reached? Enter the customer's visit OTP</p>
                            <input inputMode="numeric" maxLength={4} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="4-digit OTP" className={`${inputClass} text-center text-[22px] tracking-[0.4em]`} />
                            <PrimaryButton disabled={otp.length !== 4} loading={busy} onClick={() => act(() => api.patch(`/executive-visits/partner/${id}/arrive`, { otp }), 'Verified — start the visit')}>
                                I've arrived
                            </PrimaryButton>
                        </Card>
                    </>
                )}

                {visit.status === 'arrived' && (
                    <Card className="space-y-3 p-4">
                        <p className="text-[15.5px] font-bold">Place orders for the customer</p>
                        <p className="text-[13px] text-gray-500">Take measurements, then book what the customer wants. Each order goes to the customer's app for payment.</p>
                        <div className="grid grid-cols-2 gap-2.5">
                            <button type="button" onClick={() => setSheet('service')} className="flex flex-col items-center gap-1.5 rounded-xl bg-[#F6F2F9] p-4 text-[14px] font-semibold text-[#6A2A8C]"><Scissors size={22} /> Stitching</button>
                            <button type="button" onClick={() => setSheet('bridal')} className="flex flex-col items-center gap-1.5 rounded-xl bg-[#F6F2F9] p-4 text-[14px] font-semibold text-[#6A2A8C]"><Crown size={22} /> Bridal</button>
                        </div>
                    </Card>
                )}

                {visit.placedOrders?.length > 0 && (
                    <Card className="space-y-2 p-4">
                        <p className="text-[15px] font-bold">Orders placed ({visit.placedOrders.length})</p>
                        {visit.placedOrders.map((o) => (
                            <div key={o._id || o.reference} className="flex items-center gap-3 rounded-xl bg-[#FBF7FD] p-3">
                                <span className="text-[#6A2A8C]">{o.kind === 'bridal' ? <Crown size={17} /> : <Package size={17} />}</span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[14px] font-semibold">{o.title}</span>
                                    <span className="block text-[12.5px] text-gray-500">{o.reference}{o.amount ? ` · ${formatINR(o.amount)}` : ''}</span>
                                </span>
                                <CheckCircle2 size={17} className="text-emerald-500" />
                            </div>
                        ))}
                    </Card>
                )}

                {visit.status === 'arrived' && (
                    <OutlineButton icon={CheckCircle2} onClick={() => setSheet('complete')}>Finish visit</OutlineButton>
                )}

                {visit.status === 'completed' && (
                    <p className="rounded-xl bg-emerald-50 p-3 text-center text-[14px] font-semibold text-emerald-700">
                        Visit completed{visit.visitChargePayment?.method === 'online' ? ` · ${formatINR(visit.visitCharge)} paid online (added to your wallet)` : visit.visitChargePayment?.method && visit.visitChargePayment.method !== 'waived' ? ` · ${formatINR(visit.visitCharge)} by ${visit.visitChargePayment.method.toUpperCase()}` : ''}
                    </p>
                )}
                {['rejected', 'cancelled'].includes(visit.status) && (
                    <p className="rounded-xl bg-gray-100 p-3 text-center text-[14px] text-gray-600">This visit was {visit.status}.</p>
                )}
            </div>

            <ServiceOrderSheet open={sheet === 'service'} onClose={() => setSheet(null)} visitId={id} onPlaced={(v) => { setVisit(v); setSheet(null); }} />
            <BridalOrderSheet open={sheet === 'bridal'} onClose={() => setSheet(null)} visitId={id} onPlaced={(v) => { setVisit(v); setSheet(null); }} />
            <CompleteSheet open={sheet === 'complete'} onClose={() => setSheet(null)} visit={visit} onDone={(v) => { setVisit(v); setSheet(null); }} />
        </Screen>
    );
};

export default HomeVisitDetail;
