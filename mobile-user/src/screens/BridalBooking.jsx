// Port of modules/customer/pages/BridalBooking.jsx
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from '../lib/nav';
import { ArrowLeft, Check, ChevronDown, Crown, Home, MapPin, Minus, Plus, Ruler, Scissors, Shirt, Trash2, CalendarDays } from "lucide-react-native";
import { safeBack } from "../utils/navigation";
import toast from '../lib/toast';
import storage from '../lib/storage';
import DateField from '../components/ui/DateField';
import api from "../lib/api";
import SafeImg from "../components/common/SafeImg";
import { isHeadingField } from "../utils/measurementFields";
import useUserStore from "../store/userStore";
import AddressForm from "../components/customer/checkout/AddressForm";
import { Page, Loading, Sheet } from "../components/shared/PartnerUI";
import { BRIDAL_TIME_SLOTS, apiError, dateFromToday, formatDate, formatINR, isCancelError } from "../utils/bridal";
import { Box, Txt, Btn, I, Input } from '../components/ui/primitives';
import Spin from '../components/ui/Spin';
const DRAFT_KEY = 'bridal-booking-draft';
const STEPS = ['Outfits', 'Measurements', 'Trial & Delivery', 'Review'];
const loadDraft = () => {
  try {
    const d = JSON.parse(storage.getItem(DRAFT_KEY) || 'null');
    return d && typeof d === 'object' ? d : null;
  } catch {
    return null;
  }
};
const Section = ({
  title,
  right,
  children
}) => <Box>
        <Box className="mb-2.5 flex items-center justify-between">
            <Txt className="text-[16.5px] font-bold text-[#1E1529]">{title}</Txt>
            {right}
        </Box>
        {children}
    </Box>;
const Card = ({
  className = '',
  children,
  ...rest
}) => <Box className={`rounded-2xl bg-white ring-1 ring-[#F0E6F6] ${className}`} {...rest}>{children}</Box>;
const ChoiceCard = ({
  on,
  onPress,
  icon,
  title,
  subtitle
}) => <Btn onPress={onPress} className={`flex w-full items-start gap-3 rounded-2xl p-3.5 text-left transition-all ${on ? 'bg-[#FBF7FD] ring-2 ring-[#6A2A8C]' : 'bg-white ring-1 ring-[#F0E6F6]'}`}>
        <Box className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${on ? 'bg-[#6A2A8C] text-white' : 'bg-[#F3E9F9] text-[#6A2A8C]'}`}><I icon={icon} size={19} /></Box>
        <Box className="min-w-0 flex-1">
            <Txt className="block text-[15.5px] font-bold">{title}</Txt>
            {subtitle && <Txt className="mt-0.5 block text-[13px] leading-snug text-gray-500">{subtitle}</Txt>}
        </Box>
        <Box className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${on ? 'bg-[#6A2A8C] text-white' : 'ring-2 ring-[#D9C4E6]'}`}>
            {on && <I icon={Check} size={12} strokeWidth={3} />}
        </Box>
    </Btn>;
const DateSlotPicker = ({
  label,
  date,
  slot,
  onDate,
  onSlot,
  min,
  max
}) => <Box className="space-y-2.5">
        <Box className="block">
            <Txt className="mb-1 block text-[13.5px] font-semibold text-gray-600">{label}</Txt>
            <Box className="relative">
                <DateField value={date || ''} onChange={onDate} min={min} max={max} className="h-12 w-full rounded-xl bg-[#F6F2F9] pl-10 pr-3" textClassName="text-[15px] font-semibold" />
                <Box pointerEvents="none" className="absolute bottom-0 left-3.5 top-0 flex items-center"><I icon={CalendarDays} size={17} className="text-[#6A2A8C]" /></Box>
            </Box>
        </Box>
        <Box className="grid grid-cols-3 gap-2">
            {BRIDAL_TIME_SLOTS.map(s => <Btn key={s} onPress={() => onSlot(s)} className={`rounded-xl py-2.5 text-[14px] font-semibold ${slot === s ? 'bg-[#6A2A8C] text-white' : 'bg-[#F6F2F9] text-[#4B3A57]'}`}>
                    {s}
                </Btn>)}
        </Box>
    </Box>;
const BridalBooking = () => {
  const navigate = useNavigate();
  const [draft] = useState(loadDraft);
  const scrollRef = useRef(null);
  const {
    addresses,
    fetchAddresses
  } = useUserStore();
  const [outfits, setOutfits] = useState([]);
  const [fabrics, setFabrics] = useState([]);
  const [config, setConfig] = useState({
    advancePercentage: 30,
    platformFee: 0
  });
  const [savedProfiles, setSavedProfiles] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [step, setStep] = useState(0);
  const [cart, setCart] = useState(Array.isArray(draft?.cart) ? draft.cart : []);
  const [measurementMode, setMeasurementMode] = useState(draft?.measurementMode || 'self');
  const [homeVisit, setHomeVisit] = useState(draft?.homeVisit || {
    date: '',
    timeSlot: ''
  });
  const [saveMeasurements, setSaveMeasurements] = useState(draft?.saveMeasurements ?? true);
  const [trialSchedule, setTrialSchedule] = useState(draft?.trialSchedule || 'common');
  const [trial, setTrial] = useState(draft?.trial || {
    date: '',
    timeSlot: ''
  });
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
        const [o, f, c, m] = await Promise.allSettled([api.get('/bridal/outfits'), api.get('/bridal/fabrics'), api.get('/bridal/config'), api.get('/measurements')]);
        if (o.status === 'fulfilled') setOutfits(o.value.data?.data || []);else if (!isCancelError(o.reason)) toast.error('Could not load bridal outfits');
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
    setCart(prev => {
      const next = prev.filter(c => outfits.some(o => o._id === c.outfitId));
      return next.length === prev.length ? prev : next;
    });
  }, [outfits]);
  useEffect(() => {
    if (addresses?.length && !addresses.some(a => a._id === addressId)) {
      setAddressId((addresses.find(a => a.isDefault) || addresses[0])._id);
    }
  }, [addresses, addressId]);
  useEffect(() => {
    try {
      storage.setItem(DRAFT_KEY, JSON.stringify({
        cart,
        measurementMode,
        homeVisit,
        saveMeasurements,
        trialSchedule,
        trial,
        deliveryDate,
        addressId,
        notes
      }));
    } catch {/* storage full — draft is optional */}
  }, [cart, measurementMode, homeVisit, saveMeasurements, trialSchedule, trial, deliveryDate, addressId, notes]);
  const outfitById = useMemo(() => new Map(outfits.map(o => [o._id, o])), [outfits]);
  const fabricById = useMemo(() => new Map(fabrics.map(f => [f._id, f])), [fabrics]);
  const lines = useMemo(() => cart.map(c => {
    const outfit = outfitById.get(c.outfitId);
    const fabric = c.fabricSource === 'tailor' ? fabricById.get(c.fabricId) : null;
    const unit = (outfit?.price || 0) + (fabric?.price || 0);
    return {
      ...c,
      outfit,
      fabric,
      lineTotal: unit * c.quantity
    };
  }).filter(l => l.outfit), [cart, outfitById, fabricById]);
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const total = subtotal + (Number(config.platformFee) || 0);
  const advance = Math.round(total * (Number(config.advancePercentage) || 0) / 100);
  const inCart = outfitId => cart.findIndex(c => c.outfitId === outfitId);
  const patchCart = (idx, patch) => setCart(prev => prev.map((c, i) => i === idx ? {
    ...c,
    ...patch
  } : c));
  const addOutfit = outfit => setCart(prev => [...prev, {
    outfitId: outfit._id,
    quantity: 1,
    fabricSource: 'customer',
    fabricId: null,
    measurements: {},
    trialDate: '',
    trialTimeSlot: ''
  }]);
  const removeAt = idx => setCart(prev => prev.filter((_, i) => i !== idx));
  const minDate = dateFromToday(1);

  // ── Validation per step ──
  const stepError = s => {
    if (s === 0) {
      if (!lines.length) return 'Select at least one outfit';
      const noFabric = lines.find(l => l.fabricSource === 'tailor' && !l.fabric);
      if (noFabric) return `Choose a fabric for ${noFabric.outfit.name}`;
    }
    if (s === 1) {
      if (measurementMode === 'home_visit') {
        if (!homeVisit.date || homeVisit.date < minDate) return 'Pick a home visit date';
        if (!homeVisit.timeSlot) return 'Pick a home visit time';
      } else {
        for (const l of lines) {
          const missing = (l.outfit.measurementFields || []).find(f => !isHeadingField(f) && f.isRequired !== false && !String(l.measurements?.[f.key] ?? '').trim());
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
      if (!addresses?.some(a => a._id === addressId)) return 'Add and select an address';
    }
    return null;
  };
  const next = () => {
    const err = stepError(step);
    if (err) return toast.error(err);
    setStep(s => Math.min(s + 1, STEPS.length - 1));
    scrollRef.current?.scrollTo?.({ y: 0, animated: true });
  };
  const back = () => {
    if (step === 0) safeBack(navigate, '/user');else setStep(s => s - 1);
  };
  const fillFromSaved = (idx, profile) => {
    patchCart(idx, {
      measurements: {
        ...(profile?.measurements || {})
      }
    });
    toast.success('Measurements filled');
  };
  const submit = async () => {
    for (let s = 0; s < 3; s += 1) {
      const err = stepError(s);
      if (err) {
        setStep(s);
        return toast.error(err);
      }
    }
    setIsSubmitting(true);
    try {
      const res = await api.post('/bridal/bookings', {
        items: lines.map(l => ({
          outfitId: l.outfitId,
          quantity: l.quantity,
          fabricSource: l.fabricSource,
          fabricId: l.fabricSource === 'tailor' ? l.fabricId : undefined,
          measurements: measurementMode === 'self' ? l.measurements : undefined,
          trialDate: trialSchedule === 'separate' ? l.trialDate : undefined,
          trialTimeSlot: trialSchedule === 'separate' ? l.trialTimeSlot : undefined
        })),
        measurementMode,
        homeVisit: measurementMode === 'home_visit' ? homeVisit : undefined,
        saveMeasurements: measurementMode === 'self' && saveMeasurements,
        trialSchedule,
        trialDate: trialSchedule === 'common' ? trial.date : undefined,
        trialTimeSlot: trialSchedule === 'common' ? trial.timeSlot : undefined,
        requestedDeliveryDate: deliveryDate,
        addressId,
        notes: notes.trim() || undefined
      });
      try {
        storage.removeItem(DRAFT_KEY);
      } catch {/* ignore */}
      toast.success('Booking request submitted!');
      navigate(`/user/bridal/bookings/${res.data.data._id}`, {
        replace: true,
        state: {
          justCreated: true
        }
      });
    } catch (e) {
      if (!isCancelError(e)) toast.error(apiError(e, 'Could not submit your request'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Steps ──
  const renderOutfits = () => <Box className="space-y-5">
            {lines.length > 0 && <Section title={`Your Outfits (${lines.length})`}>
                    <Box className="space-y-2.5">
                        {lines.map((l, idx) => {
          return <Card key={`${l.outfitId}-${idx}`} className="p-3">
                                    <Box className="flex gap-3">
                                        <SafeImg src={l.outfit.images?.[0]} alt={l.outfit.name} className="h-20 w-16 shrink-0 rounded-xl object-cover" />
                                        <Box className="min-w-0 flex-1">
                                            <Box className="flex items-start justify-between gap-2">
                                                <Txt className="truncate text-[15.5px] font-bold">{l.outfit.name}</Txt>
                                                <Btn onPress={() => removeAt(idx)} className="p-1 text-gray-400 hover:text-rose-500"><I icon={Trash2} size={15} /></Btn>
                                            </Box>
                                            <Txt className="text-[13.5px] font-semibold text-[#6A2A8C]">{formatINR(l.lineTotal)}</Txt>
                                            <Box className="mt-1.5 flex items-center gap-2">
                                                <Btn onPress={() => patchCart(idx, {
                    quantity: Math.max(1, l.quantity - 1)
                  })} className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F6F2F9]"><I icon={Minus} size={14} /></Btn>
                                                <Txt className="w-6 text-center text-[15px] font-bold">{l.quantity}</Txt>
                                                <Btn onPress={() => patchCart(idx, {
                    quantity: Math.min(20, l.quantity + 1)
                  })} className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F6F2F9]"><I icon={Plus} size={14} /></Btn>
                                                <Txt className="text-[12.5px] text-gray-400">Qty</Txt>
                                            </Box>
                                        </Box>
                                    </Box>
                                    <Box className="mt-3 grid grid-cols-2 gap-2">
                                        <Btn onPress={() => patchCart(idx, {
                fabricSource: 'customer',
                fabricId: null
              })} className={`rounded-xl px-2 py-2 text-[13px] font-semibold ${l.fabricSource === 'customer' ? 'bg-[#6A2A8C] text-white' : 'bg-[#F6F2F9] text-[#4B3A57]'}`}>
                                            I'll give my fabric
                                        </Btn>
                                        <Btn onPress={() => {
                patchCart(idx, {
                  fabricSource: 'tailor'
                });
                setFabricSheetFor(idx);
              }} className={`rounded-xl px-2 py-2 text-[13px] font-semibold ${l.fabricSource === 'tailor' ? 'bg-[#6A2A8C] text-white' : 'bg-[#F6F2F9] text-[#4B3A57]'}`}>
                                            Tailor's fabric
                                        </Btn>
                                    </Box>
                                    {l.fabricSource === 'customer' && <Txt className="mt-2 text-[12.5px] text-gray-500">A delivery partner will pick up your fabric.</Txt>}
                                    {l.fabricSource === 'tailor' && <Btn onPress={() => setFabricSheetFor(idx)} className="mt-2 flex w-full items-center gap-2.5 rounded-xl bg-[#FBF7FD] p-2 text-left ring-1 ring-[#E3D0F0]">
                                            {l.fabric ? <>
                                                    <SafeImg src={l.fabric.image} alt="" className="h-10 w-10 rounded-lg object-cover" />
                                                    <Box className="min-w-0 flex-1">
                                                        <Txt className="block truncate text-[13.5px] font-bold">{l.fabric.name}</Txt>
                                                        <Txt className="block truncate text-[12px] text-gray-500">{l.fabric.tailor?.shopName} · +{formatINR(l.fabric.price)} each</Txt>
                                                    </Box>
                                                    <Txt className="text-[12.5px] font-semibold text-[#6A2A8C]">Change</Txt>
                                                </> : <Txt className="flex-1 py-1.5 text-center text-[13.5px] font-semibold text-[#6A2A8C]">Choose a fabric</Txt>}
                                        </Btn>}
                                </Card>;
        })}
                    </Box>
                </Section>}

            <Section title={lines.length ? 'Add More Outfits' : 'Choose Your Outfits'}>
                {outfits.length === 0 ? <Card className="p-6 text-center text-[14px] text-gray-500">No bridal outfits available right now.</Card> : <Box className="grid grid-cols-2 gap-3">
                        {outfits.map(o => {
          const selected = inCart(o._id) >= 0;
          return <Card key={o._id} className={`overflow-hidden ${selected ? 'ring-2 ring-[#6A2A8C]' : ''}`}>
                                    <Box className="relative aspect-[3/4] bg-[#F6F2F9]">
                                        <SafeImg src={o.images?.[0]} alt={o.name} className="h-full w-full object-cover" />
                                        {selected && <Box className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#6A2A8C] text-white"><I icon={Check} size={14} strokeWidth={3} /></Box>}
                                    </Box>
                                    <Box className="p-2.5">
                                        <Txt className="truncate text-[14.5px] font-bold">{o.name}</Txt>
                                        <Txt className="text-[13.5px] font-semibold text-[#6A2A8C]">{formatINR(o.price)}</Txt>
                                        {o.deliveryTime && <Txt className="truncate text-[12px] text-gray-400">{o.deliveryTime}</Txt>}
                                        <Btn onPress={() => selected ? patchCart(inCart(o._id), {
                quantity: Math.min(20, cart[inCart(o._id)].quantity + 1)
              }) : addOutfit(o)} className={`mt-2 flex w-full items-center justify-center gap-1 rounded-lg py-2 text-[13.5px] font-semibold ${selected ? 'bg-[#F3E9F9] text-[#6A2A8C]' : 'bg-[#6A2A8C] text-white'}`}>
                                            <I icon={Plus} size={14} /> {selected ? 'Add one more' : 'Add'}
                                        </Btn>
                                    </Box>
                                </Card>;
        })}
                    </Box>}
            </Section>
        </Box>;
  const renderMeasurements = () => <Box className="space-y-5">
            <Section title="How should we take measurements?">
                <Box className="space-y-2.5">
                    <ChoiceCard on={measurementMode === 'self'} onPress={() => setMeasurementMode('self')} icon={Ruler} title="Enter measurements myself" subtitle="Fill each outfit's form, or use your saved measurements." />
                    <ChoiceCard on={measurementMode === 'home_visit'} onPress={() => setMeasurementMode('home_visit')} icon={Home} title="Book a home visit" subtitle="A measurement executive visits you. Visit charge is decided by admin based on distance." />
                </Box>
            </Section>

            {measurementMode === 'home_visit' ? <Section title="Home Visit">
                    <Card className="p-3.5">
                        <DateSlotPicker label="Visit date" date={homeVisit.date} slot={homeVisit.timeSlot} min={minDate} max={deliveryDate || undefined} onDate={d => setHomeVisit(v => ({
          ...v,
          date: d
        }))} onSlot={s => setHomeVisit(v => ({
          ...v,
          timeSlot: s
        }))} />
                    </Card>
                </Section> : <Section title="Measurements">
                    <Box className="space-y-2.5">
                        {lines.map((l, idx) => {
          const fields = l.outfit.measurementFields || [];
          const inputs = fields.filter(f => !isHeadingField(f));
          const filled = inputs.filter(f => String(l.measurements?.[f.key] ?? '').trim()).length;
          const saved = savedProfiles.filter(p => p.garmentType === l.outfit.name);
          const open = openMeasure === idx;
          return <Card key={`${l.outfitId}-${idx}`} className="overflow-hidden">
                                    <Btn onPress={() => setOpenMeasure(open ? -1 : idx)} className="flex w-full items-center gap-3 p-3.5 text-left">
                                        <Box className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3E9F9] text-[#6A2A8C]"><I icon={Shirt} size={18} /></Box>
                                        <Box className="min-w-0 flex-1">
                                            <Txt className="block truncate text-[15px] font-bold">{l.outfit.name}{l.quantity > 1 ? ` × ${l.quantity}` : ''}</Txt>
                                            <Txt className={`block text-[12.5px] font-semibold ${filled === inputs.length ? 'text-emerald-600' : 'text-gray-400'}`}>{filled}/{inputs.length} filled</Txt>
                                        </Box>
                                        <I icon={ChevronDown} size={18} className={`text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
                                    </Btn>
                                    {open && <Box className="border-t border-[#F3ECF7] p-3.5">
                                            {saved.length > 0 && <Box className="mb-3 flex flex-wrap gap-2">
                                                    {saved.map(p => <Btn key={p._id} onPress={() => fillFromSaved(idx, p)} className="rounded-full bg-[#F3E9F9] px-3 py-1.5 text-[12.5px] font-semibold text-[#6A2A8C]">
                                                            Use saved: {p.profileName}
                                                        </Btn>)}
                                                </Box>}
                                            <Box className="grid grid-cols-2 gap-2.5">
                                                {fields.map(f => isHeadingField(f) ? <Txt key={f.key} className="col-span-2 pt-1 text-[13px] font-bold uppercase tracking-wide text-[#6A2A8C]">{f.label}</Txt> : <Box key={f.key}>
                                                        <Txt className="mb-1 block truncate text-[12.5px] font-semibold text-gray-600">{f.label}{f.isRequired !== false && <Txt className="text-rose-500"> *</Txt>}</Txt>
                                                        <Input inputMode="decimal" value={l.measurements?.[f.key] ?? ''} placeholder={f.placeholder ? `${f.placeholder}"` : 'inches'} onChangeText={e => patchCart(idx, {
                    measurements: {
                      ...l.measurements,
                      [f.key]: e.replace(/[^0-9.]/g, '').slice(0, 6)
                    }
                  })} className="h-11 w-full rounded-xl bg-[#F6F2F9] px-3 text-[15px] font-semibold outline-none focus:ring-2 focus:ring-[#6A2A8C]" />
                                                    </Box>)}
                                            </Box>
                                        </Box>}
                                </Card>;
        })}
                    </Box>
                    <Btn onPress={() => setSaveMeasurements(v => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: saveMeasurements }} className="mt-3 flex items-center gap-2 text-left">
                        <Box className={`flex h-5 w-5 items-center justify-center rounded ${saveMeasurements ? 'bg-[#6A2A8C]' : 'border border-[#A79BB2] bg-white'}`}>{saveMeasurements && <I icon={Check} size={13} strokeWidth={3} color="#fff" />}</Box>
                        <Txt className="text-[14px] font-medium text-gray-600">Save these measurements for next time</Txt>
                    </Btn>
                    <Txt className="mt-1 text-[12.5px] text-gray-400">All measurements in inches.</Txt>
                </Section>}
        </Box>;
  const renderTrial = () => <Box className="space-y-5">
            <Section title="When do you need it?">
                <Card className="p-3.5">
                    <Box className="block">
                        <Txt className="mb-1 block text-[13.5px] font-semibold text-gray-600">Delivery date</Txt>
                        <Box className="relative">
                            <DateField value={deliveryDate} onChange={setDeliveryDate} min={minDate} className="h-12 w-full rounded-xl bg-[#F6F2F9] pl-10 pr-3" textClassName="text-[15px] font-semibold" />
                            <Box pointerEvents="none" className="absolute bottom-0 left-3.5 top-0 flex items-center"><I icon={CalendarDays} size={17} className="text-[#6A2A8C]" /></Box>
                        </Box>
                    </Box>
                    <Txt className="mt-2 text-[12.5px] text-gray-500">Admin will confirm this date or suggest the earliest possible one.</Txt>
                </Card>
            </Section>

            <Section title="Trial & Fitting">
                <Box className="mb-3 grid grid-cols-2 gap-2 rounded-xl bg-[#F6F2F9] p-1">
                    {[{
          id: 'common',
          label: 'Same day for all'
        }, {
          id: 'separate',
          label: 'Separate per outfit'
        }].map(t => <Btn key={t.id} onPress={() => setTrialSchedule(t.id)} className={`rounded-lg py-2 text-[13.5px] font-semibold ${trialSchedule === t.id ? 'bg-[#6A2A8C] text-white' : 'text-[#4B3A57]'}`}>{t.label}</Btn>)}
                </Box>
                {trialSchedule === 'common' ? <Card className="p-3.5">
                        <DateSlotPicker label="Trial date (all outfits)" date={trial.date} slot={trial.timeSlot} min={minDate} max={deliveryDate || undefined} onDate={d => setTrial(t => ({
          ...t,
          date: d
        }))} onSlot={s => setTrial(t => ({
          ...t,
          timeSlot: s
        }))} />
                    </Card> : <Box className="space-y-2.5">
                        {lines.map((l, idx) => <Card key={`${l.outfitId}-${idx}`} className="p-3.5">
                                <Txt className="mb-2 text-[15px] font-bold">{l.outfit.name}</Txt>
                                <DateSlotPicker label="Trial date" date={l.trialDate} slot={l.trialTimeSlot} min={minDate} max={deliveryDate || undefined} onDate={d => patchCart(idx, {
            trialDate: d
          })} onSlot={s => patchCart(idx, {
            trialTimeSlot: s
          })} />
                            </Card>)}
                    </Box>}
            </Section>

            <Section title="Address" right={!isAddingAddress && <Btn onPress={() => setIsAddingAddress(true)} className="flex items-center gap-1 text-[14px] font-semibold text-[#6A2A8C]"><I icon={Plus} size={14} /> Add New</Btn>}>
                {isAddingAddress ? <AddressForm onCancel={() => setIsAddingAddress(false)} onSuccess={() => {
        setIsAddingAddress(false);
        fetchAddresses();
      }} /> : <Box className="space-y-2.5">
                        {addresses?.map(a => {
          const on = addressId === a._id;
          return <Btn key={a._id} onPress={() => setAddressId(a._id)} className={`flex w-full gap-3 rounded-2xl p-3.5 text-left ${on ? 'bg-[#FBF7FD] ring-2 ring-[#6A2A8C]' : 'bg-white ring-1 ring-[#F0E6F6]'}`}>
                                    <I icon={MapPin} size={18} className={`mt-0.5 shrink-0 ${on ? 'text-[#6A2A8C]' : 'text-gray-400'}`} />
                                    <Box className="min-w-0 flex-1">
                                        <Txt className="block text-[15px] font-semibold">{a.receiverName} <Txt className="ml-1 rounded bg-[#F3E9F9] px-1.5 py-0.5 text-[11.5px] font-semibold uppercase text-[#6A2A8C]">{a.type}</Txt></Txt>
                                        <Txt className="mt-0.5 block text-[13.5px] leading-snug text-gray-500">{a.street}, {a.city}, {a.state} - {a.zipCode}</Txt>
                                    </Box>
                                </Btn>;
        })}
                        {!addresses?.length && <Btn onPress={() => setIsAddingAddress(true)} className="w-full rounded-2xl border border-dashed border-[#D9C4E6] p-4 text-[14.5px] font-semibold text-[#6A2A8C]">Add an address</Btn>}
                    </Box>}
            </Section>

            <Section title="Notes for admin (optional)">
                <Input value={notes} onChangeText={e => setNotes(e.slice(0, 1000))} rows={3} placeholder="Colour preferences, work details, function dates…" className="w-full resize-none rounded-2xl bg-[#F6F2F9] px-4 py-3 text-[15px] outline-none focus:ring-2 focus:ring-[#6A2A8C]" multiline />
            </Section>
        </Box>;
  const address = addresses?.find(a => a._id === addressId);
  const renderReview = () => <Box className="space-y-5">
            <Section title={`Outfits (${lines.length})`}>
                <Card>
                    {lines.map((l, idx) => <Box key={`${l.outfitId}-${idx}`} className={`flex items-center gap-3 p-3 ${idx ? 'border-t border-[#F3ECF7]' : ''}`}>
                            <SafeImg src={l.outfit.images?.[0]} alt="" className="h-12 w-10 rounded-lg object-cover" />
                            <Box className="min-w-0 flex-1">
                                <Txt className="truncate text-[14.5px] font-bold">{l.outfit.name} <Txt className="font-medium text-gray-400">× {l.quantity}</Txt></Txt>
                                <Txt className="truncate text-[12.5px] text-gray-500">{l.fabricSource === 'tailor' ? `Fabric: ${l.fabric?.name}` : 'Own fabric (pickup)'}</Txt>
                            </Box>
                            <Txt className="text-[14.5px] font-semibold">{formatINR(l.lineTotal)}</Txt>
                        </Box>)}
                </Card>
            </Section>

            <Section title="Schedule">
                <Card className="space-y-2 p-3.5 text-[14px]">
                    <Txt className="flex justify-between gap-3"><Txt className="text-gray-500">Measurement</Txt><Txt className="text-right font-semibold">{measurementMode === 'home_visit' ? `Home visit · ${formatDate(homeVisit.date)}, ${homeVisit.timeSlot}` : 'Entered by you'}</Txt></Txt>
                    <Txt className="flex justify-between gap-3"><Txt className="text-gray-500">Trial</Txt><Txt className="text-right font-semibold">{trialSchedule === 'common' ? `${formatDate(trial.date)}, ${trial.timeSlot}` : 'Separate per outfit'}</Txt></Txt>
                    <Txt className="flex justify-between gap-3"><Txt className="text-gray-500">Delivery by</Txt><Txt className="text-right font-semibold">{formatDate(deliveryDate)}</Txt></Txt>
                    {address && <Txt className="flex justify-between gap-3"><Txt className="text-gray-500">Address</Txt><Txt className="text-right font-semibold">{address.street}, {address.city}</Txt></Txt>}
                </Card>
            </Section>

            <Section title="Price Estimate">
                <Card className="space-y-2 p-3.5 text-[14px]">
                    <Txt className="flex justify-between"><Txt className="text-gray-500">Subtotal</Txt><Txt className="font-semibold">{formatINR(subtotal)}</Txt></Txt>
                    {Number(config.platformFee) > 0 && <Txt className="flex justify-between"><Txt className="text-gray-500">Platform fee</Txt><Txt className="font-semibold">{formatINR(config.platformFee)}</Txt></Txt>}
                    {measurementMode === 'home_visit' && <Txt className="flex justify-between"><Txt className="text-gray-500">Home visit charge</Txt><Txt className="font-semibold text-[#6A2A8C]">Set by admin</Txt></Txt>}
                    <Txt className="flex justify-between border-t border-dashed border-[#E6DAEE] pt-2 text-[16px]"><Txt className="font-bold">Estimated total</Txt><Txt className="font-bold">{formatINR(total)}</Txt></Txt>
                    <Txt className="flex justify-between text-[13.5px]"><Txt className="text-gray-500">Advance ({config.advancePercentage}%) after admin accepts</Txt><Txt className="font-semibold">~{formatINR(advance)}</Txt></Txt>
                </Card>
                <Txt className="mt-2 rounded-xl bg-amber-50 p-3 text-[13px] leading-snug text-amber-800">
                    No payment now. Admin reviews your request and confirms the date{measurementMode === 'home_visit' ? ' and visit charge' : ''}. Then you pay the advance; the rest is paid at delivery (cash or UPI).
                </Txt>
            </Section>
        </Box>;
  const fabricSheetLine = fabricSheetFor !== null ? lines[fabricSheetFor] : null;
  if (isLoading) {
    return <Page><Loading label="" /></Page>;
  }
  const header = <Box className="border-b border-[#F3ECF7] bg-white px-4 py-3 text-[#1E1529]">
                <Box className="flex items-center gap-3">
                    <Btn onPress={back} className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#F5EEF9]"><I icon={ArrowLeft} size={21} /></Btn>
                    <Box className="min-w-0 flex-1">
                        <Box className="flex items-center gap-1.5"><I icon={Crown} size={18} className="shrink-0 text-[#6A2A8C]" /><Txt className="shrink text-[17px] font-bold leading-tight" numberOfLines={1}>Book Bridal Stitching</Txt></Box>
                        <Txt className="truncate text-[13px] text-gray-500">Step {step + 1} of {STEPS.length} · {STEPS[step]}</Txt>
                    </Box>
                    <Btn onPress={() => navigate('/user/bridal/bookings')} className="text-[13.5px] font-semibold text-[#6A2A8C]">My Bookings</Btn>
                </Box>
                <Box className="mx-auto mt-3 flex max-w-xl items-center">
                    {STEPS.map((s, i) => <React.Fragment key={s}>
                            <Box className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${i < step ? 'bg-[#6A2A8C] text-white' : i === step ? 'bg-[#6A2A8C] text-white ring-4 ring-[#6A2A8C]/15' : 'bg-[#F3E9F9] text-[#A77BBE]'}`}>
                                {i < step ? <I icon={Check} size={13} strokeWidth={3} /> : i + 1}
                            </Box>
                            {i < STEPS.length - 1 && <Box className={`h-0.5 flex-1 ${i < step ? 'bg-[#6A2A8C]' : 'bg-[#F3E9F9]'}`} />}
                        </React.Fragment>)}
                </Box>
            </Box>;
  const body = <>
                {step === 0 && renderOutfits()}
                {step === 1 && renderMeasurements()}
                {step === 2 && renderTrial()}
                {step === 3 && renderReview()}
            </>;
  const footer = <Box className="border-t border-[#F0E6F6] bg-white text-[#1E1529]">
                <Box className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
                    {lines.length > 0 && <Box className="shrink-0">
                            <Txt className="text-[12px] text-gray-500">{lines.length} outfit{lines.length > 1 ? 's' : ''}</Txt>
                            <Txt className="text-[17px] font-bold">{formatINR(total)}</Txt>
                        </Box>}
                    <Btn onPress={step === STEPS.length - 1 ? submit : next} disabled={isSubmitting} className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#6A2A8C] text-[16px] font-semibold text-white shadow-[0_10px_20px_-10px_rgba(106,42,140,0.7)] disabled:opacity-50">
                        {isSubmitting ? <Spin size={18} className="animate-spin" /> : step === STEPS.length - 1 ? 'Submit Booking Request' : `Next: ${STEPS[step + 1]}`}
                    </Btn>
                </Box>
            </Box>;
  return <Page header={header} footer={footer} scrollRef={scrollRef} contentClassName="px-4 pb-8 pt-4">
            {body}
            <Sheet open={fabricSheetFor !== null} onClose={() => setFabricSheetFor(null)} icon={Scissors} title="Choose Fabric" subtitle={fabricSheetLine ? `For ${fabricSheetLine.outfit.name}` : ''}>
                {fabrics.length === 0 ? <Txt className="py-6 text-center text-[14px] text-gray-500">No tailor fabrics available yet. You can give your own fabric.</Txt> : <Box className="grid grid-cols-2 gap-2.5 pb-2">
                        {fabrics.map(f => {
          const on = fabricSheetLine?.fabricId === f._id;
          return <Btn key={f._id} onPress={() => {
            patchCart(fabricSheetFor, {
              fabricSource: 'tailor',
              fabricId: f._id
            });
            setFabricSheetFor(null);
          }} className={`overflow-hidden rounded-2xl text-left ${on ? 'ring-2 ring-[#6A2A8C]' : 'ring-1 ring-[#F0E6F6]'}`}>
                                    <SafeImg src={f.image} alt={f.name} className="aspect-square w-full object-cover" />
                                    <Box className="block p-2">
                                        <Txt className="block truncate text-[13.5px] font-bold">{f.name}</Txt>
                                        <Txt className="block truncate text-[12px] text-gray-500">{f.tailor?.shopName}</Txt>
                                        <Txt className="block text-[13px] font-semibold text-[#6A2A8C]">+{formatINR(f.price)}</Txt>
                                    </Box>
                                </Btn>;
        })}
                    </Box>}
            </Sheet>
        </Page>;
};
export default BridalBooking;
