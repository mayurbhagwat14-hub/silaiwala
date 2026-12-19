import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, ChevronRight, Home, Loader2, MapPin, Plus, Ruler, ShieldCheck, Truck } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../utils/api';
import useUserStore from '../../../store/userStore';
import useAuthStore from '../../../store/authStore';
import AddressForm from '../components/checkout/address/AddressForm';
import { apiError, dateFromToday, formatDate, formatINR, isCancelError, TONE_CLASSES } from '../utils/bridal';
import { VISIT_STATUS, VISIT_TIME_SLOTS } from '../../../shared/utils/executiveVisit';
import { safeBack } from '../../../utils/navigation';
import { payVisitCharge } from '../utils/visitPayment';

const Section = ({ title, right, children }) => (
    <section>
        <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-[16.5px] font-bold text-[#1E1529]">{title}</h2>
            {right}
        </div>
        {children}
    </section>
);

const inputCls =
    'h-[50px] w-full rounded-2xl bg-white px-4 text-[16px] font-medium text-[#1E1529] ring-1 ring-[#F0E6F6] outline-none placeholder:font-normal placeholder:text-[#A79BB2] focus:ring-2 focus:ring-[#6A2A8C]';

const titleCase = (s) => String(s).toLowerCase().replace(/(^|[\s/&(-])([a-z])/g, (m, p, c) => p + c.toUpperCase());

export const VisitStatusPill = ({ status }) => {
    const st = VISIT_STATUS[status] || VISIT_STATUS.pending;
    return <span className={`inline-block rounded-full px-2.5 py-0.5 text-[12px] font-semibold ring-1 ${TONE_CLASSES[st.tone]}`}>{st.label}</span>;
};

const ExecutiveVisitRequest = () => {
    const navigate = useNavigate();
    const { addresses, fetchAddresses } = useUserStore();
    const authUser = useAuthStore((s) => s.user);

    const [config, setConfig] = useState({ visitCharge: 0 });
    const [categories, setCategories] = useState([]);
    const [myVisits, setMyVisits] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isAddingAddress, setIsAddingAddress] = useState(false);

    const [form, setForm] = useState({
        contactName: authUser?.name || '',
        contactPhone: String(authUser?.phoneNumber || authUser?.phone || '').replace(/\D/g, '').slice(-10),
        addressId: '',
        landmark: '',
        preferredDate: '',
        preferredTimeSlot: '',
        interests: [],
        notes: '',
    });
    const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

    useEffect(() => {
        fetchAddresses();
        (async () => {
            const [c, cat, mine] = await Promise.allSettled([
                api.get('/executive-visits/config'),
                api.get('/products/categories', { params: { type: 'service' } }),
                api.get('/executive-visits/me'),
            ]);
            if (c.status === 'fulfilled' && c.value.data?.data) setConfig(c.value.data.data);
            if (cat.status === 'fulfilled') setCategories((cat.value.data?.data || []).filter((x) => x?.name && x.isActive !== false));
            if (mine.status === 'fulfilled') setMyVisits(mine.value.data?.data || []);
            else if (!isCancelError(mine.reason)) toast.error(apiError(mine.reason, 'Could not load your visits'));
            setIsLoading(false);
        })();
    }, [fetchAddresses]);

    // Default to the default address once addresses arrive
    useEffect(() => {
        if (addresses?.length && !addresses.some((a) => a._id === form.addressId)) {
            set('addressId', (addresses.find((a) => a.isDefault) || addresses[0])._id);
        }
    }, [addresses, form.addressId]);

    const interestOptions = useMemo(() => {
        const names = categories.map((c) => titleCase(c.name.trim()));
        if (!names.some((n) => /bridal/i.test(n))) names.push('Bridal Wear');
        return [...new Set(names)].slice(0, 16);
    }, [categories]);

    const dates = useMemo(() => Array.from({ length: 10 }, (_, i) => dateFromToday(i)), []);
    const selectedAddress = addresses?.find((a) => a._id === form.addressId);
    const addressPinned = selectedAddress?.location?.coordinates?.length === 2;
    const openVisits = myVisits.filter((v) => ['awaiting_payment', 'pending', 'assigned', 'on_the_way', 'arrived'].includes(v.status));

    const toggleInterest = (name) =>
        set('interests', form.interests.includes(name) ? form.interests.filter((n) => n !== name) : [...form.interests, name]);

    const validate = () => {
        if (form.contactName.trim().length < 2) return 'Enter your name';
        if (!/^[6-9]\d{9}$/.test(form.contactPhone)) return 'Enter a valid 10-digit mobile number';
        if (!selectedAddress) return 'Add and select your address';
        if (!addressPinned) return 'Pin this address on the map (edit it in Saved Addresses)';
        if (!form.preferredDate) return 'Choose a visit date';
        if (!form.preferredTimeSlot) return 'Choose a time slot';
        return null;
    };

    const submit = async () => {
        const err = validate();
        if (err) return toast.error(err);
        setIsSubmitting(true);
        try {
            const res = await api.post('/executive-visits', form);
            const visit = res.data.data;
            if (res.data.paymentRequired) {
                // Visit charge is paid now; the request reaches admin only after payment
                let paid = null;
                try {
                    paid = await payVisitCharge(visit, { name: form.contactName, phone: form.contactPhone });
                } catch (payErr) {
                    toast.error(apiError(payErr, payErr?.message || 'Payment could not be completed'));
                }
                if (paid) toast.success('Payment received! Admin will assign an executive.');
                else toast('Request saved. Pay the visit charge within 30 minutes to confirm it.', { icon: '⏳' });
            } else {
                toast.success('Request sent! Admin will assign an executive.');
            }
            navigate(`/user/executive-visit/${visit._id}`, { replace: true });
        } catch (e) {
            toast.error(apiError(e, 'Could not send the request'));
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#FBF9FC] pb-32 font-sans text-[#1E1529]">
            <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-[#F3ECF7] bg-white/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur">
                <button type="button" onClick={() => safeBack(navigate, '/user')} aria-label="Go back" className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#F5EEF9]"><ArrowLeft size={21} /></button>
                <h1 className="flex-1 text-[18.5px] font-bold">Call a Measurement Expert</h1>
            </header>

            <div className="mx-auto max-w-xl space-y-6 px-4 pt-4">
                <div className="rounded-3xl bg-gradient-to-br from-[#6A2A8C] to-[#8E44AD] p-5 text-white shadow-[0_14px_30px_-16px_rgba(106,42,140,0.9)]">
                    <div className="flex items-center gap-3">
                        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15"><Ruler size={24} /></span>
                        <div>
                            <p className="text-[17px] font-bold">Expert at your doorstep</p>
                            <p className="text-[13.5px] text-white/80">Measurements + order booking at home</p>
                        </div>
                    </div>
                    <ul className="mt-4 space-y-1.5 text-[13.5px] text-white/90">
                        <li className="flex items-center gap-2"><Check size={14} /> Our executive takes accurate measurements</li>
                        <li className="flex items-center gap-2"><Check size={14} /> Helps you pick stitching, bridal & more</li>
                        <li className="flex items-center gap-2"><Truck size={14} /> Track them live when they start</li>
                    </ul>
                    <p className="mt-4 inline-block rounded-full bg-white/15 px-3 py-1 text-[13px] font-semibold">
                        Visit charge: {config.visitCharge > 0 ? `${formatINR(config.visitCharge)} (pay online to book)` : 'Free'}
                    </p>
                </div>

                {openVisits.length > 0 && (
                    <Section title="Your active requests">
                        <div className="space-y-2">
                            {openVisits.map((v) => (
                                <button key={v._id} type="button" onClick={() => navigate(`/user/executive-visit/${v._id}`)} className="flex w-full items-center gap-3 rounded-2xl bg-white p-3.5 text-left ring-1 ring-[#F0E6F6]">
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[14.5px] font-semibold">{v.requestId}</span>
                                        <span className="block text-[13px] text-gray-500">{formatDate(v.preferredDate)} · {v.preferredTimeSlot}</span>
                                    </span>
                                    <VisitStatusPill status={v.status} />
                                    <ChevronRight size={18} className="text-gray-400" />
                                </button>
                            ))}
                        </div>
                    </Section>
                )}

                <Section title="Your details">
                    <div className="space-y-2.5">
                        <input className={inputCls} placeholder="Full name" value={form.contactName} maxLength={80} onChange={(e) => set('contactName', e.target.value)} />
                        <input className={inputCls} placeholder="10-digit mobile number" inputMode="numeric" value={form.contactPhone} onChange={(e) => set('contactPhone', e.target.value.replace(/\D/g, '').slice(0, 10))} />
                    </div>
                </Section>

                <Section
                    title="Visit address"
                    right={!isAddingAddress && (
                        <button type="button" onClick={() => setIsAddingAddress(true)} className="flex items-center gap-1 text-[14px] font-semibold text-[#6A2A8C]"><Plus size={14} /> Add New</button>
                    )}
                >
                    {isAddingAddress ? (
                        <AddressForm onCancel={() => setIsAddingAddress(false)} onSuccess={() => { setIsAddingAddress(false); fetchAddresses(); }} />
                    ) : !addresses?.length ? (
                        <button type="button" onClick={() => setIsAddingAddress(true)} className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#E3D0F0] py-6 text-[14.5px] font-semibold text-[#6A2A8C]"><Home size={17} /> Add your address</button>
                    ) : (
                        <div className="space-y-2.5">
                            {addresses.map((a) => {
                                const on = form.addressId === a._id;
                                const pinned = a.location?.coordinates?.length === 2;
                                return (
                                    <button key={a._id} type="button" onClick={() => set('addressId', a._id)} className={`flex w-full gap-3 rounded-2xl p-3.5 text-left ${on ? 'bg-[#FBF7FD] ring-2 ring-[#6A2A8C]' : 'bg-white ring-1 ring-[#F0E6F6]'}`}>
                                        <MapPin size={18} className={`mt-0.5 shrink-0 ${on ? 'text-[#6A2A8C]' : 'text-gray-400'}`} />
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-[15px] font-semibold">{a.receiverName} <span className="ml-1 rounded bg-[#F3E9F9] px-1.5 py-0.5 text-[11.5px] font-semibold uppercase text-[#6A2A8C]">{a.type}</span></span>
                                            <span className="mt-0.5 block text-[13.5px] leading-snug text-gray-500">{a.street}, {a.city}, {a.state} - {a.zipCode}</span>
                                            {!pinned && <span className="mt-1 block text-[12.5px] font-semibold text-rose-500">Not pinned on map — edit in Saved Addresses</span>}
                                        </span>
                                    </button>
                                );
                            })}
                            <input className={inputCls} placeholder="Landmark / flat, floor (optional)" value={form.landmark} maxLength={120} onChange={(e) => set('landmark', e.target.value)} />
                        </div>
                    )}
                </Section>

                <Section title="When should we come?">
                    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
                        {dates.map((d, i) => {
                            const on = form.preferredDate === d;
                            const dt = new Date(`${d}T00:00:00`);
                            return (
                                <button key={d} type="button" onClick={() => set('preferredDate', d)} className={`flex w-[64px] shrink-0 flex-col items-center rounded-2xl py-2.5 ${on ? 'bg-[#6A2A8C] text-white' : 'bg-white ring-1 ring-[#F0E6F6]'}`}>
                                    <span className={`text-[11.5px] font-semibold uppercase ${on ? 'text-white/80' : 'text-gray-400'}`}>{i === 0 ? 'Today' : dt.toLocaleDateString('en-IN', { weekday: 'short' })}</span>
                                    <span className="text-[19px] font-bold">{dt.getDate()}</span>
                                    <span className={`text-[11.5px] ${on ? 'text-white/80' : 'text-gray-500'}`}>{dt.toLocaleDateString('en-IN', { month: 'short' })}</span>
                                </button>
                            );
                        })}
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2">
                        {VISIT_TIME_SLOTS.map((s) => (
                            <button key={s} type="button" onClick={() => set('preferredTimeSlot', s)} className={`rounded-xl py-2.5 text-[14px] font-semibold ${form.preferredTimeSlot === s ? 'bg-[#6A2A8C] text-white' : 'bg-white ring-1 ring-[#F0E6F6]'}`}>{s}</button>
                        ))}
                    </div>
                </Section>

                <Section title="What are you interested in?">
                    <p className="-mt-1 mb-2.5 text-[13px] text-gray-500">Optional — helps the executive come prepared</p>
                    <div className="flex flex-wrap gap-2">
                        {interestOptions.map((n) => {
                            const on = form.interests.includes(n);
                            return (
                                <button key={n} type="button" onClick={() => toggleInterest(n)} className={`rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold ${on ? 'bg-[#6A2A8C] text-white' : 'bg-white text-[#4B3A57] ring-1 ring-[#E8DCEF]'}`}>
                                    {on && <Check size={12} className="-mt-0.5 mr-1 inline" />}{n}
                                </button>
                            );
                        })}
                    </div>
                    <textarea
                        rows={3}
                        maxLength={1000}
                        value={form.notes}
                        onChange={(e) => set('notes', e.target.value)}
                        placeholder="Anything else? e.g. 3 blouses and a lehenga for a wedding on 20 Jan"
                        className="mt-3 w-full resize-none rounded-2xl bg-white px-4 py-3 text-[15px] ring-1 ring-[#F0E6F6] outline-none focus:ring-2 focus:ring-[#6A2A8C]"
                    />
                </Section>

                <p className="flex items-start gap-2 rounded-2xl bg-[#F5EEF9] p-3.5 text-[13px] text-[#4B3A57]">
                    <ShieldCheck size={16} className="mt-0.5 shrink-0 text-[#6A2A8C]" />
                    You'll get a 4-digit visit OTP. Share it only when the executive reaches your door.
                </p>
            </div>

            <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#F3ECF7] bg-white/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
                <div className="mx-auto max-w-xl">
                    <button type="button" disabled={isSubmitting || isLoading} onClick={submit} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6A2A8C] py-3.5 text-[16px] font-semibold text-white disabled:opacity-60">
                        {isSubmitting && <Loader2 size={18} className="animate-spin" />}
                        {config.visitCharge > 0 ? `Pay ${formatINR(config.visitCharge)} & Request Visit` : 'Request Visit'}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ExecutiveVisitRequest;
