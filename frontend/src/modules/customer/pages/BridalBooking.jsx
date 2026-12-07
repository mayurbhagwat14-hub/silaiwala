import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ArrowLeft, Check, ChevronDown, Crown, Home, Loader2, MapPin, Minus, Plus, Ruler, Scissors, Shirt, Trash2, CalendarDays,
} from 'lucide-react';
import { safeBack } from '../../../utils/navigation';
import toast from 'react-hot-toast';
import api from '../../../utils/api';
import { getImageUrl } from '../../../utils/imageUrl';
import { isHeadingField } from '../../../utils/measurementFields';
import useUserStore from '../../../store/userStore';
import AddressForm from '../components/checkout/address/AddressForm';
import { Sheet } from '../../../shared/components/PartnerUI';
import {
    BRIDAL_TIME_SLOTS, apiError, dateFromToday, formatDate, formatINR, isCancelError,
} from '../utils/bridal';

const DRAFT_KEY = 'bridal-booking-draft';
const STEPS = ['Outfits', 'Measurements', 'Trial & Delivery', 'Review'];
const PLACEHOLDER = 'https://placehold.co/300x380/f3e9f9/6a2a8c?text=Bridal';

const loadDraft = () => {
    try {
        const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
        return d && typeof d === 'object' ? d : null;
    } catch {
        return null;
    }
};

const Section = ({ title, right, children }) => (
    <section>
        <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-[16.5px] font-bold text-[#1E1529]">{title}</h2>
            {right}
        </div>
        {children}
    </section>
);

const Card = ({ className = '', children, ...rest }) => (
    <div className={`rounded-2xl bg-white ring-1 ring-[#F0E6F6] ${className}`} {...rest}>{children}</div>
);

const ChoiceCard = ({ on, onClick, icon: Icon, title, subtitle }) => (
    <button
        type="button"
        onClick={onClick}
        className={`flex w-full items-start gap-3 rounded-2xl p-3.5 text-left transition-all ${on ? 'bg-[#FBF7FD] ring-2 ring-[#6A2A8C]' : 'bg-white ring-1 ring-[#F0E6F6]'}`}
    >
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${on ? 'bg-[#6A2A8C] text-white' : 'bg-[#F3E9F9] text-[#6A2A8C]'}`}><Icon size={19} /></span>
        <span className="min-w-0 flex-1">
            <span className="block text-[15.5px] font-bold">{title}</span>
            {subtitle && <span className="mt-0.5 block text-[13px] leading-snug text-gray-500">{subtitle}</span>}
        </span>
        <span className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${on ? 'bg-[#6A2A8C] text-white' : 'ring-2 ring-[#D9C4E6]'}`}>
            {on && <Check size={12} strokeWidth={3} />}
        </span>
    </button>
);

const DateSlotPicker = ({ label, date, slot, onDate, onSlot, min, max }) => (
    <div className="space-y-2.5">
        <label className="block">
            <span className="mb-1 block text-[13.5px] font-semibold text-gray-600">{label}</span>
            <div className="relative">
                <CalendarDays size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6A2A8C]" />
                <input
                    type="date"
                    value={date || ''}
                    min={min}
                    max={max}
                    onChange={(e) => onDate(e.target.value)}
                    className="h-12 w-full rounded-xl bg-[#F6F2F9] pl-10 pr-3 text-[15px] font-semibold outline-none focus:ring-2 focus:ring-[#6A2A8C]"
                />
            </div>
        </label>
        <div className="grid grid-cols-3 gap-2">
            {BRIDAL_TIME_SLOTS.map((s) => (
                <button
                    key={s}
                    type="button"
                    onClick={() => onSlot(s)}
                    className={`rounded-xl py-2.5 text-[14px] font-semibold ${slot === s ? 'bg-[#6A2A8C] text-white' : 'bg-[#F6F2F9] text-[#4B3A57]'}`}
                >
                    {s}
                </button>
            ))}
        </div>
    </div>
);

const BridalBooking = () => {
    const navigate = useNavigate();
    const draft = useRef(loadDraft()).current;
    const { addresses, fetchAddresses } = useUserStore();

    const [outfits, setOutfits] = useState([]);
    const [fabrics, setFabrics] = useState([]);
    const [config, setConfig] = useState({ advancePercentage: 30, platformFee: 0 });
    const [savedProfiles, setSavedProfiles] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const [step, setStep] = useState(0);
    const [cart, setCart] = useState(Array.isArray(draft?.cart) ? draft.cart : []);
    const [measurementMode, setMeasurementMode] = useState(draft?.measurementMode || 'self');
    const [homeVisit, setHomeVisit] = useState(draft?.homeVisit || { date: '', timeSlot: '' });
    const [saveMeasurements, setSaveMeasurements] = useState(draft?.saveMeasurements ?? true);
    const [trialSchedule, setTrialSchedule] = useState(draft?.trialSchedule || 'common');
    const [trial, setTrial] = useState(draft?.trial || { date: '', timeSlot: '' });
    const [deliveryDate, setDeliveryDate] = useState(draft?.deliveryDate || '');
    const [addressId, setAddressId] = useState(draft?.addressId || null);
    const [notes, setNotes] = useState(draft?.notes || '');
    const [isAddingAddress, setIsAddingAddress] = useState(false);
    const [fabricSheetFor, setFabricSheetFor] = useState(null); // cart index
    const [openMeasure, setOpenMeasure] = useState(0);

    useEffect(() => {
        fetchAddresses();
        (async () => {
            try {
                const [o, f, c, m] = await Promise.allSettled([
                    api.get('/bridal/outfits'),
                    api.get('/bridal/fabrics'),
                    api.get('/bridal/config'),
                    api.get('/measurements'),
                ]);
                if (o.status === 'fulfilled') setOutfits(o.value.data?.data || []);
                else if (!isCancelError(o.reason)) toast.error('Could not load bridal outfits');
                if (f.status === 'fulfilled') setFabrics(f.value.data?.data || []);
                if (c.status === 'fulfilled' && c.value.data?.data) setConfig(c.value.data.data);
                if (m.status === 'fulfilled') setSavedProfiles(m.value.data?.data || []);
            } finally {
                setIsLoading(false);
            }
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Drop draft items whose outfit was removed by admin — keeps cart index === lines index
    useEffect(() => {
        if (!outfits.length) return;
        setCart((prev) => {
            const next = prev.filter((c) => outfits.some((o) => o._id === c.outfitId));
            return next.length === prev.length ? prev : next;
        });
    }, [outfits]);

    useEffect(() => {
        if (addresses?.length && !addresses.some((a) => a._id === addressId)) {
            setAddressId((addresses.find((a) => a.isDefault) || addresses[0])._id);
        }
    }, [addresses, addressId]);

    useEffect(() => {
        try {
            localStorage.setItem(DRAFT_KEY, JSON.stringify({
                cart, measurementMode, homeVisit, saveMeasurements, trialSchedule, trial, deliveryDate, addressId, notes,
            }));
        } catch { /* storage full — draft is optional */ }
    }, [cart, measurementMode, homeVisit, saveMeasurements, trialSchedule, trial, deliveryDate, addressId, notes]);

    const outfitById = useMemo(() => new Map(outfits.map((o) => [o._id, o])), [outfits]);
    const fabricById = useMemo(() => new Map(fabrics.map((f) => [f._id, f])), [fabrics]);

    const lines = useMemo(() => cart.map((c) => {
        const outfit = outfitById.get(c.outfitId);
        const fabric = c.fabricSource === 'tailor' ? fabricById.get(c.fabricId) : null;
        const unit = (outfit?.price || 0) + (fabric?.price || 0);
        return { ...c, outfit, fabric, lineTotal: unit * c.quantity };
    }).filter((l) => l.outfit), [cart, outfitById, fabricById]);

    const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
    const total = subtotal + (Number(config.platformFee) || 0);
    const advance = Math.round((total * (Number(config.advancePercentage) || 0)) / 100);

    const inCart = (outfitId) => cart.findIndex((c) => c.outfitId === outfitId);
    const patchCart = (idx, patch) => setCart((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
    const addOutfit = (outfit) => setCart((prev) => [...prev, { outfitId: outfit._id, quantity: 1, fabricSource: 'customer', fabricId: null, measurements: {}, trialDate: '', trialTimeSlot: '' }]);
    const removeAt = (idx) => setCart((prev) => prev.filter((_, i) => i !== idx));

    const minDate = dateFromToday(1);

    // ── Validation per step ──
    const stepError = (s) => {
        if (s === 0) {
            if (!lines.length) return 'Select at least one outfit';
            const noFabric = lines.find((l) => l.fabricSource === 'tailor' && !l.fabric);
            if (noFabric) return `Choose a fabric for ${noFabric.outfit.name}`;
        }
        if (s === 1) {
            if (measurementMode === 'home_visit') {
                if (!homeVisit.date || homeVisit.date < minDate) return 'Pick a home visit date';
                if (!homeVisit.timeSlot) return 'Pick a home visit time';
            } else {
                for (const l of lines) {
                    const missing = (l.outfit.measurementFields || []).find((f) => !isHeadingField(f) && f.isRequired !== false && !String(l.measurements?.[f.key] ?? '').trim());
                    if (missing) return `${l.outfit.name}: enter ${missing.label}`;
                }
            }
        }
        if (s === 2) {
            if (!deliveryDate || deliveryDate < minDate) return 'Choose when you need the outfits';
            const checkTrial = (d, slot, name) => {
                if (!d || d < minDate) return `Pick a trial date${name ? ` for ${name}` : ''}`;
                if (!slot) return `Pick a trial time${name ? ` for ${name}` : ''}`;
                if (d > deliveryDate) return `Trial${name ? ` for ${name}` : ''} must be on or before the delivery date`;
                return null;
            };
            if (trialSchedule === 'common') {
                const e = checkTrial(trial.date, trial.timeSlot);
                if (e) return e;
            } else {
                for (const l of lines) {
                    const e = checkTrial(l.trialDate, l.trialTimeSlot, l.outfit.name);
                    if (e) return e;
                }
            }
            if (measurementMode === 'home_visit' && homeVisit.date > deliveryDate) return 'Home visit must be before the delivery date';
            if (!addresses?.some((a) => a._id === addressId)) return 'Add and select an address';
        }
        return null;
    };

    const next = () => {
        const err = stepError(step);
        if (err) return toast.error(err);
        setStep((s) => Math.min(s + 1, STEPS.length - 1));
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const back = () => {
        if (step === 0) safeBack(navigate, '/user');
        else setStep((s) => s - 1);
    };

    const fillFromSaved = (idx, profile) => {
        patchCart(idx, { measurements: { ...(profile?.measurements || {}) } });
        toast.success('Measurements filled');
    };

    const submit = async () => {
        for (let s = 0; s < 3; s += 1) {
            const err = stepError(s);
            if (err) { setStep(s); return toast.error(err); }
        }
        setIsSubmitting(true);
        try {
            const res = await api.post('/bridal/bookings', {
                items: lines.map((l) => ({
                    outfitId: l.outfitId,
                    quantity: l.quantity,
                    fabricSource: l.fabricSource,
                    fabricId: l.fabricSource === 'tailor' ? l.fabricId : undefined,
                    measurements: measurementMode === 'self' ? l.measurements : undefined,
                    trialDate: trialSchedule === 'separate' ? l.trialDate : undefined,
                    trialTimeSlot: trialSchedule === 'separate' ? l.trialTimeSlot : undefined,
                })),
                measurementMode,
                homeVisit: measurementMode === 'home_visit' ? homeVisit : undefined,
                saveMeasurements: measurementMode === 'self' && saveMeasurements,
                trialSchedule,
                trialDate: trialSchedule === 'common' ? trial.date : undefined,
                trialTimeSlot: trialSchedule === 'common' ? trial.timeSlot : undefined,
                requestedDeliveryDate: deliveryDate,
                addressId,
                notes: notes.trim() || undefined,
            });
            try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
            toast.success('Booking request submitted!');
            navigate(`/user/bridal/bookings/${res.data.data._id}`, { replace: true, state: { justCreated: true } });
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Could not submit your request'));
        } finally {
            setIsSubmitting(false);
        }
    };

    // ── Steps ──
    const renderOutfits = () => (
        <div className="space-y-5">
            {lines.length > 0 && (
                <Section title={`Your Outfits (${lines.length})`}>
                    <div className="space-y-2.5">
                        {lines.map((l, idx) => {
                            return (
                                <Card key={`${l.outfitId}-${idx}`} className="p-3">
                                    <div className="flex gap-3">
                                        <img src={getImageUrl(l.outfit.images?.[0]) || PLACEHOLDER} alt={l.outfit.name} className="h-20 w-16 shrink-0 rounded-xl object-cover" />
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-start justify-between gap-2">
                                                <p className="truncate text-[15.5px] font-bold">{l.outfit.name}</p>
                                                <button type="button" onClick={() => removeAt(idx)} className="p-1 text-gray-400 hover:text-rose-500" aria-label="Remove"><Trash2 size={15} /></button>
                                            </div>
                                            <p className="text-[13.5px] font-semibold text-[#6A2A8C]">{formatINR(l.lineTotal)}</p>
                                            <div className="mt-1.5 flex items-center gap-2">
                                                <button type="button" onClick={() => patchCart(idx, { quantity: Math.max(1, l.quantity - 1) })} className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F6F2F9]"><Minus size={14} /></button>
                                                <span className="w-6 text-center text-[15px] font-bold">{l.quantity}</span>
                                                <button type="button" onClick={() => patchCart(idx, { quantity: Math.min(20, l.quantity + 1) })} className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F6F2F9]"><Plus size={14} /></button>
                                                <span className="text-[12.5px] text-gray-400">Qty</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="mt-3 grid grid-cols-2 gap-2">
                                        <button type="button" onClick={() => patchCart(idx, { fabricSource: 'customer', fabricId: null })} className={`rounded-xl px-2 py-2 text-[13px] font-semibold ${l.fabricSource === 'customer' ? 'bg-[#6A2A8C] text-white' : 'bg-[#F6F2F9] text-[#4B3A57]'}`}>
                                            I'll give my fabric
                                        </button>
                                        <button type="button" onClick={() => { patchCart(idx, { fabricSource: 'tailor' }); setFabricSheetFor(idx); }} className={`rounded-xl px-2 py-2 text-[13px] font-semibold ${l.fabricSource === 'tailor' ? 'bg-[#6A2A8C] text-white' : 'bg-[#F6F2F9] text-[#4B3A57]'}`}>
                                            Tailor's fabric
                                        </button>
                                    </div>
                                    {l.fabricSource === 'customer' && (
                                        <p className="mt-2 text-[12.5px] text-gray-500">A delivery partner will pick up your fabric.</p>
                                    )}
                                    {l.fabricSource === 'tailor' && (
                                        <button type="button" onClick={() => setFabricSheetFor(idx)} className="mt-2 flex w-full items-center gap-2.5 rounded-xl bg-[#FBF7FD] p-2 text-left ring-1 ring-[#E3D0F0]">
                                            {l.fabric ? (
                                                <>
                                                    <img src={getImageUrl(l.fabric.image) || PLACEHOLDER} alt="" className="h-10 w-10 rounded-lg object-cover" />
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate text-[13.5px] font-bold">{l.fabric.name}</span>
                                                        <span className="block truncate text-[12px] text-gray-500">{l.fabric.tailor?.shopName} · +{formatINR(l.fabric.price)} each</span>
                                                    </span>
                                                    <span className="text-[12.5px] font-semibold text-[#6A2A8C]">Change</span>
                                                </>
                                            ) : (
                                                <span className="flex-1 py-1.5 text-center text-[13.5px] font-semibold text-[#6A2A8C]">Choose a fabric</span>
                                            )}
                                        </button>
                                    )}
                                </Card>
                            );
                        })}
                    </div>
                </Section>
            )}

            <Section title={lines.length ? 'Add More Outfits' : 'Choose Your Outfits'}>
                {outfits.length === 0 ? (
                    <Card className="p-6 text-center text-[14px] text-gray-500">No bridal outfits available right now.</Card>
                ) : (
                    <div className="grid grid-cols-2 gap-3">
                        {outfits.map((o) => {
                            const selected = inCart(o._id) >= 0;
                            return (
                                <Card key={o._id} className={`overflow-hidden ${selected ? 'ring-2 ring-[#6A2A8C]' : ''}`}>
                                    <div className="relative aspect-[3/4] bg-[#F6F2F9]">
                                        <img src={getImageUrl(o.images?.[0]) || PLACEHOLDER} alt={o.name} className="h-full w-full object-cover" onError={(e) => { e.currentTarget.src = PLACEHOLDER; }} />
                                        {selected && <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#6A2A8C] text-white"><Check size={14} strokeWidth={3} /></span>}
                                    </div>
                                    <div className="p-2.5">
                                        <p className="truncate text-[14.5px] font-bold">{o.name}</p>
                                        <p className="text-[13.5px] font-semibold text-[#6A2A8C]">{formatINR(o.price)}</p>
                                        {o.deliveryTime && <p className="truncate text-[12px] text-gray-400">{o.deliveryTime}</p>}
                                        <button
                                            type="button"
                                            onClick={() => (selected ? patchCart(inCart(o._id), { quantity: Math.min(20, cart[inCart(o._id)].quantity + 1) }) : addOutfit(o))}
                                            className={`mt-2 flex w-full items-center justify-center gap-1 rounded-lg py-2 text-[13.5px] font-semibold ${selected ? 'bg-[#F3E9F9] text-[#6A2A8C]' : 'bg-[#6A2A8C] text-white'}`}
                                        >
                                            <Plus size={14} /> {selected ? 'Add one more' : 'Add'}
                                        </button>
                                    </div>
                                </Card>
                            );
                        })}
                    </div>
                )}
            </Section>
        </div>
    );

    const renderMeasurements = () => (
        <div className="space-y-5">
            <Section title="How should we take measurements?">
                <div className="space-y-2.5">
                    <ChoiceCard
                        on={measurementMode === 'self'}
                        onClick={() => setMeasurementMode('self')}
                        icon={Ruler}
                        title="Enter measurements myself"
                        subtitle="Fill each outfit's form, or use your saved measurements."
                    />
                    <ChoiceCard
                        on={measurementMode === 'home_visit'}
                        onClick={() => setMeasurementMode('home_visit')}
                        icon={Home}
                        title="Book a home visit"
                        subtitle="A measurement executive visits you. Visit charge is decided by admin based on distance."
                    />
                </div>
            </Section>

            {measurementMode === 'home_visit' ? (
                <Section title="Home Visit">
                    <Card className="p-3.5">
                        <DateSlotPicker
                            label="Visit date"
                            date={homeVisit.date}
                            slot={homeVisit.timeSlot}
                            min={minDate}
                            max={deliveryDate || undefined}
                            onDate={(d) => setHomeVisit((v) => ({ ...v, date: d }))}
                            onSlot={(s) => setHomeVisit((v) => ({ ...v, timeSlot: s }))}
                        />
                    </Card>
                </Section>
            ) : (
                <Section title="Measurements">
                    <div className="space-y-2.5">
                        {lines.map((l, idx) => {
                            const fields = l.outfit.measurementFields || [];
                            const inputs = fields.filter((f) => !isHeadingField(f));
                            const filled = inputs.filter((f) => String(l.measurements?.[f.key] ?? '').trim()).length;
                            const saved = savedProfiles.filter((p) => p.garmentType === l.outfit.name);
                            const open = openMeasure === idx;
                            return (
                                <Card key={`${l.outfitId}-${idx}`} className="overflow-hidden">
                                    <button type="button" onClick={() => setOpenMeasure(open ? -1 : idx)} className="flex w-full items-center gap-3 p-3.5 text-left">
                                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3E9F9] text-[#6A2A8C]"><Shirt size={18} /></span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-[15px] font-bold">{l.outfit.name}{l.quantity > 1 ? ` × ${l.quantity}` : ''}</span>
                                            <span className={`block text-[12.5px] font-semibold ${filled === inputs.length ? 'text-emerald-600' : 'text-gray-400'}`}>{filled}/{inputs.length} filled</span>
                                        </span>
                                        <ChevronDown size={18} className={`text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
                                    </button>
                                    {open && (
                                        <div className="border-t border-[#F3ECF7] p-3.5">
                                            {saved.length > 0 && (
                                                <div className="mb-3 flex flex-wrap gap-2">
                                                    {saved.map((p) => (
                                                        <button key={p._id} type="button" onClick={() => fillFromSaved(idx, p)} className="rounded-full bg-[#F3E9F9] px-3 py-1.5 text-[12.5px] font-semibold text-[#6A2A8C]">
                                                            Use saved: {p.profileName}
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                            <div className="grid grid-cols-2 gap-2.5">
                                                {fields.map((f) => (isHeadingField(f) ? (
                                                    <p key={f.key} className="col-span-2 pt-1 text-[13px] font-bold uppercase tracking-wide text-[#6A2A8C]">{f.label}</p>
                                                ) : (
                                                    <label key={f.key} className="block">
                                                        <span className="mb-1 block truncate text-[12.5px] font-semibold text-gray-600">{f.label}{f.isRequired !== false && <span className="text-rose-500"> *</span>}</span>
                                                        <input
                                                            inputMode="decimal"
                                                            value={l.measurements?.[f.key] ?? ''}
                                                            placeholder={f.placeholder ? `${f.placeholder}"` : 'inches'}
                                                            onChange={(e) => patchCart(idx, { measurements: { ...l.measurements, [f.key]: e.target.value.replace(/[^0-9.]/g, '').slice(0, 6) } })}
                                                            className="h-11 w-full rounded-xl bg-[#F6F2F9] px-3 text-[15px] font-semibold outline-none focus:ring-2 focus:ring-[#6A2A8C]"
                                                        />
                                                    </label>
                                                )))}
                                            </div>
                                        </div>
                                    )}
                                </Card>
                            );
                        })}
                    </div>
                    <label className="mt-3 flex items-center gap-2 text-[14px] font-medium text-gray-600">
                        <input type="checkbox" checked={saveMeasurements} onChange={(e) => setSaveMeasurements(e.target.checked)} className="h-4 w-4 accent-[#6A2A8C]" />
                        Save these measurements for next time
                    </label>
                    <p className="mt-1 text-[12.5px] text-gray-400">All measurements in inches.</p>
                </Section>
            )}
        </div>
    );

    const renderTrial = () => (
        <div className="space-y-5">
            <Section title="When do you need it?">
                <Card className="p-3.5">
                    <label className="block">
                        <span className="mb-1 block text-[13.5px] font-semibold text-gray-600">Delivery date</span>
                        <div className="relative">
                            <CalendarDays size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6A2A8C]" />
                            <input type="date" value={deliveryDate} min={minDate} onChange={(e) => setDeliveryDate(e.target.value)} className="h-12 w-full rounded-xl bg-[#F6F2F9] pl-10 pr-3 text-[15px] font-semibold outline-none focus:ring-2 focus:ring-[#6A2A8C]" />
                        </div>
                    </label>
                    <p className="mt-2 text-[12.5px] text-gray-500">Admin will confirm this date or suggest the earliest possible one.</p>
                </Card>
            </Section>

            <Section title="Trial & Fitting">
                <div className="mb-3 grid grid-cols-2 gap-2 rounded-xl bg-[#F6F2F9] p-1">
                    {[{ id: 'common', label: 'Same day for all' }, { id: 'separate', label: 'Separate per outfit' }].map((t) => (
                        <button key={t.id} type="button" onClick={() => setTrialSchedule(t.id)} className={`rounded-lg py-2 text-[13.5px] font-semibold ${trialSchedule === t.id ? 'bg-[#6A2A8C] text-white' : 'text-[#4B3A57]'}`}>{t.label}</button>
                    ))}
                </div>
                {trialSchedule === 'common' ? (
                    <Card className="p-3.5">
                        <DateSlotPicker label="Trial date (all outfits)" date={trial.date} slot={trial.timeSlot} min={minDate} max={deliveryDate || undefined}
                            onDate={(d) => setTrial((t) => ({ ...t, date: d }))} onSlot={(s) => setTrial((t) => ({ ...t, timeSlot: s }))} />
                    </Card>
                ) : (
                    <div className="space-y-2.5">
                        {lines.map((l, idx) => (
                            <Card key={`${l.outfitId}-${idx}`} className="p-3.5">
                                <p className="mb-2 text-[15px] font-bold">{l.outfit.name}</p>
                                <DateSlotPicker label="Trial date" date={l.trialDate} slot={l.trialTimeSlot} min={minDate} max={deliveryDate || undefined}
                                    onDate={(d) => patchCart(idx, { trialDate: d })} onSlot={(s) => patchCart(idx, { trialTimeSlot: s })} />
                            </Card>
                        ))}
                    </div>
                )}
            </Section>

            <Section
                title="Address"
                right={!isAddingAddress && (
                    <button type="button" onClick={() => setIsAddingAddress(true)} className="flex items-center gap-1 text-[14px] font-semibold text-[#6A2A8C]"><Plus size={14} /> Add New</button>
                )}
            >
                {isAddingAddress ? (
                    <AddressForm onCancel={() => setIsAddingAddress(false)} onSuccess={() => { setIsAddingAddress(false); fetchAddresses(); }} />
                ) : (
                    <div className="space-y-2.5">
                        {addresses?.map((a) => {
                            const on = addressId === a._id;
                            return (
                                <button key={a._id} type="button" onClick={() => setAddressId(a._id)} className={`flex w-full gap-3 rounded-2xl p-3.5 text-left ${on ? 'bg-[#FBF7FD] ring-2 ring-[#6A2A8C]' : 'bg-white ring-1 ring-[#F0E6F6]'}`}>
                                    <MapPin size={18} className={`mt-0.5 shrink-0 ${on ? 'text-[#6A2A8C]' : 'text-gray-400'}`} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[15px] font-semibold">{a.receiverName} <span className="ml-1 rounded bg-[#F3E9F9] px-1.5 py-0.5 text-[11.5px] font-semibold uppercase text-[#6A2A8C]">{a.type}</span></span>
                                        <span className="mt-0.5 block text-[13.5px] leading-snug text-gray-500">{a.street}, {a.city}, {a.state} - {a.zipCode}</span>
                                    </span>
                                </button>
                            );
                        })}
                        {!addresses?.length && (
                            <button type="button" onClick={() => setIsAddingAddress(true)} className="w-full rounded-2xl border border-dashed border-[#D9C4E6] p-4 text-[14.5px] font-semibold text-[#6A2A8C]">Add an address</button>
                        )}
                    </div>
                )}
            </Section>

            <Section title="Notes for admin (optional)">
                <textarea value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 1000))} rows={3} placeholder="Colour preferences, work details, function dates…" className="w-full resize-none rounded-2xl bg-[#F6F2F9] px-4 py-3 text-[15px] outline-none focus:ring-2 focus:ring-[#6A2A8C]" />
            </Section>
        </div>
    );

    const address = addresses?.find((a) => a._id === addressId);
    const renderReview = () => (
        <div className="space-y-5">
            <Section title={`Outfits (${lines.length})`}>
                <Card className="divide-y divide-[#F3ECF7]">
                    {lines.map((l, idx) => (
                        <div key={`${l.outfitId}-${idx}`} className="flex items-center gap-3 p-3">
                            <img src={getImageUrl(l.outfit.images?.[0]) || PLACEHOLDER} alt="" className="h-12 w-10 rounded-lg object-cover" />
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-[14.5px] font-bold">{l.outfit.name} <span className="font-medium text-gray-400">× {l.quantity}</span></p>
                                <p className="truncate text-[12.5px] text-gray-500">{l.fabricSource === 'tailor' ? `Fabric: ${l.fabric?.name}` : 'Own fabric (pickup)'}</p>
                            </div>
                            <p className="text-[14.5px] font-semibold">{formatINR(l.lineTotal)}</p>
                        </div>
                    ))}
                </Card>
            </Section>

            <Section title="Schedule">
                <Card className="space-y-2 p-3.5 text-[14px]">
                    <p className="flex justify-between gap-3"><span className="text-gray-500">Measurement</span><span className="text-right font-semibold">{measurementMode === 'home_visit' ? `Home visit · ${formatDate(homeVisit.date)}, ${homeVisit.timeSlot}` : 'Entered by you'}</span></p>
                    <p className="flex justify-between gap-3"><span className="text-gray-500">Trial</span><span className="text-right font-semibold">{trialSchedule === 'common' ? `${formatDate(trial.date)}, ${trial.timeSlot}` : 'Separate per outfit'}</span></p>
                    <p className="flex justify-between gap-3"><span className="text-gray-500">Delivery by</span><span className="text-right font-semibold">{formatDate(deliveryDate)}</span></p>
                    {address && <p className="flex justify-between gap-3"><span className="text-gray-500">Address</span><span className="text-right font-semibold">{address.street}, {address.city}</span></p>}
                </Card>
            </Section>

            <Section title="Price Estimate">
                <Card className="space-y-2 p-3.5 text-[14px]">
                    <p className="flex justify-between"><span className="text-gray-500">Subtotal</span><span className="font-semibold">{formatINR(subtotal)}</span></p>
                    {Number(config.platformFee) > 0 && <p className="flex justify-between"><span className="text-gray-500">Platform fee</span><span className="font-semibold">{formatINR(config.platformFee)}</span></p>}
                    {measurementMode === 'home_visit' && <p className="flex justify-between"><span className="text-gray-500">Home visit charge</span><span className="font-semibold text-[#6A2A8C]">Set by admin</span></p>}
                    <p className="flex justify-between border-t border-dashed border-[#E6DAEE] pt-2 text-[16px]"><span className="font-bold">Estimated total</span><span className="font-bold">{formatINR(total)}</span></p>
                    <p className="flex justify-between text-[13.5px]"><span className="text-gray-500">Advance ({config.advancePercentage}%) after admin accepts</span><span className="font-semibold">~{formatINR(advance)}</span></p>
                </Card>
                <p className="mt-2 rounded-xl bg-amber-50 p-3 text-[13px] leading-snug text-amber-800">
                    No payment now. Admin reviews your request and confirms the date{measurementMode === 'home_visit' ? ' and visit charge' : ''}. Then you pay the advance; the rest is paid at delivery (cash or UPI).
                </p>
            </Section>
        </div>
    );

    const fabricSheetLine = fabricSheetFor !== null ? lines[fabricSheetFor] : null;

    if (isLoading) {
        return <div className="flex min-h-screen items-center justify-center"><Loader2 className="animate-spin text-[#6A2A8C]" size={28} /></div>;
    }

    return (
        <div className="min-h-screen bg-white pb-32 font-sans text-[#1E1529]">
            <header className="sticky top-0 z-40 border-b border-[#F3ECF7] bg-white/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur">
                <div className="flex items-center gap-3">
                    <button type="button" onClick={back} aria-label="Go back" className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#F5EEF9]"><ArrowLeft size={21} /></button>
                    <div className="min-w-0 flex-1">
                        <h1 className="flex items-center gap-1.5 truncate text-[18.5px] font-bold leading-tight"><Crown size={18} className="text-[#6A2A8C]" /> Book Bridal Stitching</h1>
                        <p className="truncate text-[13px] text-gray-500">Step {step + 1} of {STEPS.length} · {STEPS[step]}</p>
                    </div>
                    <button type="button" onClick={() => navigate('/user/bridal/bookings')} className="text-[13.5px] font-semibold text-[#6A2A8C]">My Bookings</button>
                </div>
                <div className="mx-auto mt-3 flex max-w-xl items-center">
                    {STEPS.map((s, i) => (
                        <React.Fragment key={s}>
                            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${i < step ? 'bg-[#6A2A8C] text-white' : i === step ? 'bg-[#6A2A8C] text-white ring-4 ring-[#6A2A8C]/15' : 'bg-[#F3E9F9] text-[#A77BBE]'}`}>
                                {i < step ? <Check size={13} strokeWidth={3} /> : i + 1}
                            </span>
                            {i < STEPS.length - 1 && <span className={`h-0.5 flex-1 ${i < step ? 'bg-[#6A2A8C]' : 'bg-[#F3E9F9]'}`} />}
                        </React.Fragment>
                    ))}
                </div>
            </header>

            <div className="mx-auto max-w-xl px-4 pt-4">
                {step === 0 && renderOutfits()}
                {step === 1 && renderMeasurements()}
                {step === 2 && renderTrial()}
                {step === 3 && renderReview()}
            </div>

            <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#F0E6F6] bg-white/95 backdrop-blur">
                <div className="mx-auto flex max-w-xl items-center gap-3 px-4 pb-[max(env(safe-area-inset-bottom),14px)] pt-3">
                    {lines.length > 0 && (
                        <div className="shrink-0">
                            <p className="text-[12px] text-gray-500">{lines.length} outfit{lines.length > 1 ? 's' : ''}</p>
                            <p className="text-[17px] font-bold">{formatINR(total)}</p>
                        </div>
                    )}
                    <button
                        type="button"
                        onClick={step === STEPS.length - 1 ? submit : next}
                        disabled={isSubmitting}
                        className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#6A2A8C] text-[16px] font-semibold text-white shadow-[0_10px_20px_-10px_rgba(106,42,140,0.7)] disabled:opacity-50"
                    >
                        {isSubmitting ? <Loader2 size={18} className="animate-spin" /> : step === STEPS.length - 1 ? 'Submit Booking Request' : `Next: ${STEPS[step + 1]}`}
                    </button>
                </div>
            </div>

            <Sheet open={fabricSheetFor !== null} onClose={() => setFabricSheetFor(null)} icon={Scissors} title="Choose Fabric" subtitle={fabricSheetLine ? `For ${fabricSheetLine.outfit.name}` : ''}>
                {fabrics.length === 0 ? (
                    <p className="py-6 text-center text-[14px] text-gray-500">No tailor fabrics available yet. You can give your own fabric.</p>
                ) : (
                    <div className="grid max-h-[60vh] grid-cols-2 gap-2.5 overflow-y-auto pb-2">
                        {fabrics.map((f) => {
                            const on = fabricSheetLine?.fabricId === f._id;
                            return (
                                <button key={f._id} type="button" onClick={() => { patchCart(fabricSheetFor, { fabricSource: 'tailor', fabricId: f._id }); setFabricSheetFor(null); }}
                                    className={`overflow-hidden rounded-2xl text-left ${on ? 'ring-2 ring-[#6A2A8C]' : 'ring-1 ring-[#F0E6F6]'}`}>
                                    <img src={getImageUrl(f.image) || PLACEHOLDER} alt={f.name} className="aspect-square w-full object-cover" />
                                    <span className="block p-2">
                                        <span className="block truncate text-[13.5px] font-bold">{f.name}</span>
                                        <span className="block truncate text-[12px] text-gray-500">{f.tailor?.shopName}</span>
                                        <span className="block text-[13px] font-semibold text-[#6A2A8C]">+{formatINR(f.price)}</span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                )}
            </Sheet>
        </div>
    );
};

export default BridalBooking;
