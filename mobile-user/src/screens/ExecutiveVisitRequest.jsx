// Port of modules/customer/pages/ExecutiveVisitRequest.jsx
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from '../lib/nav';
import { Check, ChevronRight, Home, MapPin, Plus, Ruler, ShieldCheck, Truck } from "lucide-react-native";
import toast from '../lib/toast';
import api from "../lib/api";
import useUserStore from "../store/userStore";
import useAuthStore from "../store/authStore";
import AddressForm from "../components/customer/checkout/AddressForm";
import { apiError, dateFromToday, formatDate, formatINR, isCancelError, TONE_CLASSES } from "../utils/bridal";
import { VISIT_STATUS, VISIT_TIME_SLOTS } from "../shared/utils/executiveVisit";
import { Page, TopBar } from "../components/shared/PartnerUI";
import { safeBack } from "../utils/navigation";
import { payVisitCharge } from "../utils/visitPayment";
import { Box, Txt, Btn, I, Input, Scroll } from '../components/ui/primitives';
import Spin from '../components/ui/Spin';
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
const inputCls = 'h-[50px] w-full rounded-2xl bg-white px-4 text-[16px] font-medium text-[#1E1529] ring-1 ring-[#F0E6F6] outline-none placeholder:font-normal placeholder:text-[#A79BB2] focus:ring-2 focus:ring-[#6A2A8C]';
const titleCase = s => String(s).toLowerCase().replace(/(^|[\s/&(-])([a-z])/g, (m, p, c) => p + c.toUpperCase());
export const VisitStatusPill = ({
  status
}) => {
  const st = VISIT_STATUS[status] || VISIT_STATUS.pending;
  return <Txt className={`inline-block rounded-full px-2.5 py-0.5 text-[12px] font-semibold ring-1 ${TONE_CLASSES[st.tone]}`}>{st.label}</Txt>;
};
const ExecutiveVisitRequest = () => {
  const navigate = useNavigate();
  const {
    addresses,
    fetchAddresses
  } = useUserStore();
  const authUser = useAuthStore(s => s.user);
  const [config, setConfig] = useState({
    visitCharge: 0
  });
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
    notes: ''
  });
  const set = (k, v) => setForm(f => ({
    ...f,
    [k]: v
  }));
  useEffect(() => {
    fetchAddresses();
    (async () => {
      const [c, cat, mine] = await Promise.allSettled([api.get('/executive-visits/config'), api.get('/products/categories', {
        params: {
          type: 'service'
        }
      }), api.get('/executive-visits/me')]);
      if (c.status === 'fulfilled' && c.value.data?.data) setConfig(c.value.data.data);
      if (cat.status === 'fulfilled') setCategories((cat.value.data?.data || []).filter(x => x?.name && x.isActive !== false));
      if (mine.status === 'fulfilled') setMyVisits(mine.value.data?.data || []);else if (!isCancelError(mine.reason)) toast.error(apiError(mine.reason, 'Could not load your visits'));
      setIsLoading(false);
    })();
  }, [fetchAddresses]);

  // Default to the default address once addresses arrive
  useEffect(() => {
    if (addresses?.length && !addresses.some(a => a._id === form.addressId)) {
      set('addressId', (addresses.find(a => a.isDefault) || addresses[0])._id);
    }
  }, [addresses, form.addressId]);
  const interestOptions = useMemo(() => {
    const names = categories.map(c => titleCase(c.name.trim()));
    if (!names.some(n => /bridal/i.test(n))) names.push('Bridal Wear');
    return [...new Set(names)].slice(0, 16);
  }, [categories]);
  const dates = useMemo(() => Array.from({
    length: 10
  }, (_, i) => dateFromToday(i)), []);
  const selectedAddress = addresses?.find(a => a._id === form.addressId);
  const addressPinned = selectedAddress?.location?.coordinates?.length === 2;
  const openVisits = myVisits.filter(v => ['awaiting_payment', 'pending', 'assigned', 'on_the_way', 'arrived'].includes(v.status));
  const toggleInterest = name => set('interests', form.interests.includes(name) ? form.interests.filter(n => n !== name) : [...form.interests, name]);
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
          paid = await payVisitCharge(visit, {
            name: form.contactName,
            phone: form.contactPhone
          });
        } catch (payErr) {
          toast.error(apiError(payErr, payErr?.message || 'Payment could not be completed'));
        }
        if (paid) toast.success('Payment received! Admin will assign an executive.');else toast('Request saved. Pay the visit charge within 30 minutes to confirm it.', {
          icon: '⏳'
        });
      } else {
        toast.success('Request sent! Admin will assign an executive.');
      }
      navigate(`/user/executive-visit/${visit._id}`, {
        replace: true
      });
    } catch (e) {
      toast.error(apiError(e, 'Could not send the request'));
    } finally {
      setIsSubmitting(false);
    }
  };
  const header = <TopBar title="Call a Measurement Expert" onBack={() => safeBack(navigate, '/user')} />;
  const footer = <Box className="border-t border-[#F3ECF7] bg-white px-4 py-3">
                    <Btn disabled={isSubmitting || isLoading} onPress={submit} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6A2A8C] py-3.5 text-[16px] font-semibold text-white disabled:opacity-60">
                        {isSubmitting && <Spin size={18} color="#fff" />}
                        <Txt>{config.visitCharge > 0 ? `Pay ${formatINR(config.visitCharge)} & Request Visit` : 'Request Visit'}</Txt>
                    </Btn>
                </Box>;
  return <Page header={header} footer={footer} bg="bg-[#FBF9FC]" contentClassName="space-y-6 px-4 pb-8 pt-4">
                <Box className="rounded-3xl bg-gradient-to-br from-[#6A2A8C] to-[#8E44AD] p-5 text-white shadow-[0_14px_30px_-16px_rgba(106,42,140,0.9)]">
                    <Box className="flex items-center gap-3">
                        <Box className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15"><I icon={Ruler} size={24} /></Box>
                        <Box>
                            <Txt className="text-[17px] font-bold">Expert at your doorstep</Txt>
                            <Txt className="text-[13.5px] text-white/80">Measurements + order booking at home</Txt>
                        </Box>
                    </Box>
                    <Box className="mt-4 space-y-1.5 text-[13.5px] text-white/90">
                        <Box className="flex items-center gap-2"><I icon={Check} size={14} /> Our executive takes accurate measurements</Box>
                        <Box className="flex items-center gap-2"><I icon={Check} size={14} /> Helps you pick stitching, bridal & more</Box>
                        <Box className="flex items-center gap-2"><I icon={Truck} size={14} /> Track them live when they start</Box>
                    </Box>
                    <Txt className="mt-4 inline-block rounded-full bg-white/15 px-3 py-1 text-[13px] font-semibold">
                        Visit charge: {config.visitCharge > 0 ? `${formatINR(config.visitCharge)} (pay online to book)` : 'Free'}
                    </Txt>
                </Box>

                {openVisits.length > 0 && <Section title="Your active requests">
                        <Box className="space-y-2">
                            {openVisits.map(v => <Btn key={v._id} onPress={() => navigate(`/user/executive-visit/${v._id}`)} className="flex w-full items-center gap-3 rounded-2xl bg-white p-3.5 text-left ring-1 ring-[#F0E6F6]">
                                    <Box className="min-w-0 flex-1">
                                        <Txt className="block text-[14.5px] font-semibold">{v.requestId}</Txt>
                                        <Txt className="block text-[13px] text-gray-500">{formatDate(v.preferredDate)} · {v.preferredTimeSlot}</Txt>
                                    </Box>
                                    <VisitStatusPill status={v.status} />
                                    <I icon={ChevronRight} size={18} className="text-gray-400" />
                                </Btn>)}
                        </Box>
                    </Section>}

                <Section title="Your details">
                    <Box className="space-y-2.5">
                        <Input className={inputCls} placeholder="Full name" value={form.contactName} maxLength={80} onChangeText={e => set('contactName', e)} />
                        <Input className={inputCls} placeholder="10-digit mobile number" inputMode="numeric" value={form.contactPhone} onChangeText={e => set('contactPhone', e.replace(/\D/g, '').slice(0, 10))} />
                    </Box>
                </Section>

                <Section title="Visit address" right={!isAddingAddress && <Btn onPress={() => setIsAddingAddress(true)} className="flex items-center gap-1 text-[14px] font-semibold text-[#6A2A8C]"><I icon={Plus} size={14} /> Add New</Btn>}>
                    {isAddingAddress ? <AddressForm onCancel={() => setIsAddingAddress(false)} onSuccess={() => {
          setIsAddingAddress(false);
          fetchAddresses();
        }} /> : !addresses?.length ? <Btn onPress={() => setIsAddingAddress(true)} className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#E3D0F0] py-6 text-[14.5px] font-semibold text-[#6A2A8C]"><I icon={Home} size={17} /> Add your address</Btn> : <Box className="space-y-2.5">
                            {addresses.map(a => {
            const on = form.addressId === a._id;
            const pinned = a.location?.coordinates?.length === 2;
            return <Btn key={a._id} onPress={() => set('addressId', a._id)} className={`flex w-full gap-3 rounded-2xl p-3.5 text-left ${on ? 'bg-[#FBF7FD] ring-2 ring-[#6A2A8C]' : 'bg-white ring-1 ring-[#F0E6F6]'}`}>
                                        <I icon={MapPin} size={18} className={`mt-0.5 shrink-0 ${on ? 'text-[#6A2A8C]' : 'text-gray-400'}`} />
                                        <Box className="min-w-0 flex-1">
                                            <Txt className="block text-[15px] font-semibold">{a.receiverName} <Txt className="ml-1 rounded bg-[#F3E9F9] px-1.5 py-0.5 text-[11.5px] font-semibold uppercase text-[#6A2A8C]">{a.type}</Txt></Txt>
                                            <Txt className="mt-0.5 block text-[13.5px] leading-snug text-gray-500">{a.street}, {a.city}, {a.state} - {a.zipCode}</Txt>
                                            {!pinned && <Txt className="mt-1 block text-[12.5px] font-semibold text-rose-500">Not pinned on map — edit in Saved Addresses</Txt>}
                                        </Box>
                                    </Btn>;
          })}
                            <Input className={inputCls} placeholder="Landmark / flat, floor (optional)" value={form.landmark} maxLength={120} onChangeText={e => set('landmark', e)} />
                        </Box>}
                </Section>

                <Section title="When should we come?">
                    <Scroll contentClassName="flex gap-2 px-4 pb-1" className="no-scrollbar -mx-4" horizontal>
                        {dates.map((d, i) => {
            const on = form.preferredDate === d;
            const dt = new Date(`${d}T00:00:00`);
            return <Btn key={d} onPress={() => set('preferredDate', d)} className={`flex w-[64px] shrink-0 flex-col items-center rounded-2xl py-2.5 ${on ? 'bg-[#6A2A8C] text-white' : 'bg-white ring-1 ring-[#F0E6F6]'}`}>
                                    <Txt className={`text-[11.5px] font-semibold uppercase ${on ? 'text-white/80' : 'text-gray-400'}`}>{i === 0 ? 'Today' : dt.toLocaleDateString('en-IN', {
                  weekday: 'short'
                })}</Txt>
                                    <Txt className="text-[19px] font-bold">{dt.getDate()}</Txt>
                                    <Txt className={`text-[11.5px] ${on ? 'text-white/80' : 'text-gray-500'}`}>{dt.toLocaleDateString('en-IN', {
                  month: 'short'
                })}</Txt>
                                </Btn>;
          })}
                    </Scroll>
                    <Box className="mt-3 grid grid-cols-3 gap-2">
                        {VISIT_TIME_SLOTS.map(s => <Btn key={s} onPress={() => set('preferredTimeSlot', s)} className={`rounded-xl py-2.5 text-[14px] font-semibold ${form.preferredTimeSlot === s ? 'bg-[#6A2A8C] text-white' : 'bg-white ring-1 ring-[#F0E6F6]'}`}>{s}</Btn>)}
                    </Box>
                </Section>

                <Section title="What are you interested in?">
                    <Txt className="-mt-1 mb-2.5 text-[13px] text-gray-500">Optional — helps the executive come prepared</Txt>
                    <Box className="flex flex-wrap gap-2">
                        {interestOptions.map(n => {
            const on = form.interests.includes(n);
            return <Btn key={n} onPress={() => toggleInterest(n)} className={`flex flex-row items-center gap-1 rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold ${on ? 'bg-[#6A2A8C] text-white' : 'bg-white text-[#4B3A57] ring-1 ring-[#E8DCEF]'}`}>
                                    {on && <I icon={Check} size={12} />}<Txt>{n}</Txt>
                                </Btn>;
          })}
                    </Box>
                    <Input rows={3} maxLength={1000} value={form.notes} onChangeText={e => set('notes', e)} placeholder="Anything else? e.g. 3 blouses and a lehenga for a wedding on 20 Jan" className="mt-3 w-full resize-none rounded-2xl bg-white px-4 py-3 text-[15px] ring-1 ring-[#F0E6F6] outline-none focus:ring-2 focus:ring-[#6A2A8C]" multiline />
                </Section>

                <Box className="flex items-start gap-2 rounded-2xl bg-[#F5EEF9] p-3.5 text-[13px] text-[#4B3A57]">
                    <I icon={ShieldCheck} size={16} className="mt-0.5 shrink-0 text-[#6A2A8C]" />
                    <Txt className="flex-1">You'll get a 4-digit visit OTP. Share it only when the executive reaches your door.</Txt>
                </Box>
        </Page>;
};
export default ExecutiveVisitRequest;
