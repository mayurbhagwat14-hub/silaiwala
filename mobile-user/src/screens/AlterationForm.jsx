// Port of modules/customer/pages/AlterationForm.jsx (converted with scripts/web2rn.js, then reviewed)
import React, { useState, useEffect } from "react";
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Screen from '../components/common/Screen';
import { pickImage } from '../lib/files';
import { useNavigate } from '../lib/nav';
import { ArrowLeft, ArrowRight, UploadCloud, X, Loader2, MapPin, Star, Check, BadgeCheck, Crown, Sparkles, Camera, PencilLine, Send, Scissors, MoveVertical, Shirt, Smile, ClipboardList, Copy, Clock, Bell, Users, FileText, Mail, CheckCircle2, Truck, Home, Plus, Info } from "lucide-react-native";
import { safeBack } from "../utils/navigation";
import api from "../lib/api";
import toast from '../lib/toast';
import SafeImg from "../components/common/SafeImg";
import SafeImage from "../components/common/SafeImage";
import useAddressStore from "../store/userStore";
import { Box, Txt, I, Btn, Input, Img, Scroll } from '../components/ui/primitives';
import Spin from '../components/ui/Spin';
const MAX_IMAGES = 5;
const MAX_IMAGE_MB = 5;
const MAX_DESC = 300;

// Quick-select chips: tapping one adds its text to the description.
const QUICK_ALTERATIONS = [{
  label: 'Take In / Let Out',
  icon: Shirt,
  text: 'Take in / let out at the waist'
}, {
  label: 'Shorten / Lengthen',
  icon: MoveVertical,
  text: 'Shorten / lengthen the length'
}, {
  label: 'Sleeve Adjustment',
  icon: Scissors,
  text: 'Adjust the sleeves'
}, {
  label: 'Neckline Fix',
  icon: Smile,
  text: 'Fix the neckline'
}];
const tailorKey = t => t.user?._id || t.user?.id || t._id;

/** 1 Select Tailor -> 2 Add Details -> 3 Request / Get Quotes. `current` is the active step (4 = all done). */
const Stepper = ({
  current,
  lastLabel
}) => {
  const steps = ['Select Tailor', 'Add Details', lastLabel];
  return <Box className="rounded-[20px] bg-white px-4 py-3.5 shadow-[0_8px_24px_-18px_rgba(42,15,56,0.45)] ring-1 ring-[#EFE8F4]">
            <Box className="flex items-start">
                {steps.map((label, i) => {
        const n = i + 1;
        const done = n < current;
        const active = n === current;
        return <React.Fragment key={label}>
                            {i > 0 && <Box className={`mt-[15px] h-[2px] flex-1 rounded-full ${n <= current ? 'bg-[#6A2385]' : 'bg-[#E4D6EC]'}`} />}
                            <Box className="flex w-[92px] shrink-0 flex-col items-center">
                                <Box className={`flex h-8 w-8 items-center justify-center rounded-full text-[14.5px] font-bold ${done || active ? 'bg-gradient-to-br from-[#8A3FA6] to-[#5A1A78] text-white shadow-[0_6px_14px_-8px_rgba(90,26,120,0.9)]' : 'bg-white text-[#6A2385] ring-2 ring-[#D9C2E6]'}`}>
                                    {done ? <I icon={Check} size={15} strokeWidth={3} /> : n}
                                </Box>
                                <Txt className={`mt-1.5 whitespace-nowrap text-[13.5px] ${active || done ? 'font-semibold text-[#1A1523]' : 'font-medium text-[#6A2385]'}`}>{label}</Txt>
                            </Box>
                        </React.Fragment>;
      })}
            </Box>
        </Box>;
};
const SectionTitle = ({
  n,
  title,
  subtitle,
  action
}) => <Box className="mb-4 flex items-start gap-3">
        {n ? <Txt className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#8A3FA6] to-[#5A1A78] text-[17.5px] font-bold text-white shadow-[0_6px_14px_-8px_rgba(90,26,120,0.9)]">{n}</Txt> : null}
        <Box className="min-w-0 flex-1">
            <Txt className="text-[18.5px] font-bold leading-tight text-[#1A1523]" >{title}</Txt>
            {subtitle && <Txt className="mt-0.5 text-[14px] text-gray-500">{subtitle}</Txt>}
        </Box>
        {action}
    </Box>;
const Card = ({
  children,
  className = ''
}) => <Box className={`rounded-[22px] bg-white p-4 shadow-[0_8px_24px_-18px_rgba(42,15,56,0.45)] ring-1 ring-[#EFE8F4] sm:p-5 ${className}`}>{children}</Box>;
const Header = ({
  onBack
}) => <Box className="relative overflow-hidden bg-white px-4 pb-5 pt-4">
        <Box className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full bg-[#F3E9F8]" />
        <Box className="pointer-events-none absolute right-16 top-20 h-16 w-16 rounded-full bg-[#F8F1FB]" />
        <Box className="relative mx-auto flex max-w-2xl items-start gap-3">
            <Box className="min-w-0 flex-1">
                <Btn onPress={onBack} className="-ml-1.5 mb-2 flex h-9 w-9 items-center justify-center text-[#6A2385] active:scale-95">
                    <I icon={ArrowLeft} size={24} strokeWidth={2.2} />
                </Btn>
                <Txt className="text-[26px] font-bold leading-tight text-[#1A1523]" >Request Alteration</Txt>
                <Txt className="mt-1 max-w-[260px] text-[14.5px] leading-snug text-gray-500">Get quick quotes from verified tailors for your alteration needs</Txt>
            </Box>
            <Box className="relative mt-3 flex h-[92px] w-[92px] shrink-0 items-center justify-center rounded-[28px] bg-gradient-to-br from-[#8A3FA6] to-[#5A1A78] text-white shadow-[0_16px_30px_-16px_rgba(90,26,120,0.9)]">
                <I icon={Scissors} size={40} strokeWidth={1.6} />
                <Box className="absolute -bottom-2 -left-2 flex h-9 w-9 items-center justify-center rounded-2xl bg-white text-[#6A2385] shadow-md ring-1 ring-[#EFE8F4]">
                    <I icon={Shirt} size={18} />
                </Box>
            </Box>
        </Box>
    </Box>;
const AlterationForm = () => {
  const insets = useSafeAreaInsets();
  const navigate = useNavigate();
  const [description, setDescription] = useState('');
  const [images, setImages] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showAllTailors, setShowAllTailors] = useState(false);
  const [submitted, setSubmitted] = useState(null); // { id, tailor, description, chips, images }

  const [tailors, setTailors] = useState([]);
  const [selectedTailorId, setSelectedTailorId] = useState(null);
  const [isLoadingTailors, setIsLoadingTailors] = useState(true);
  const addresses = useAddressStore(state => state.addresses);
  const fetchAddresses = useAddressStore(state => state.fetchAddresses);
  const [selectedAddressId, setSelectedAddressId] = useState(null);
  useEffect(() => {
    if (addresses.length === 0) {
      fetchAddresses();
    }
  }, [addresses.length, fetchAddresses]);
  useEffect(() => {
    const fetchTailors = async () => {
      try {
        const response = await api.get('/customers/tailors');
        if (response.data.success) {
          setTailors(response.data.data);
        }
      } catch (error) {
        if (error.name !== 'CanceledError' && error.code !== 'ERR_CANCELED') {
          console.error('Error fetching tailors:', error);
        }
      } finally {
        setIsLoadingTailors(false);
      }
    };
    fetchTailors();
  }, []);
  const handleImageUpload = async () => {
    const picked = await pickImage({ multiple: true, limit: Math.max(1, MAX_IMAGES - images.length) });
    if (picked.length === 0) return;
    const files = picked.filter(f => f.size <= MAX_IMAGE_MB * 1024 * 1024);
    if (files.length < picked.length) toast.error(`Each photo must be under ${MAX_IMAGE_MB} MB.`);
    if (images.length + files.length > MAX_IMAGES) {
      toast.error(`You can upload a maximum of ${MAX_IMAGES} images.`);
      return;
    }
    const newImages = files.map(file => ({
      file,
      preview: file.uri
    }));
    setImages(prev => [...prev, ...newImages]);
  };
  const removeImage = indexToRemove => {
    setImages(images.filter((_, index) => index !== indexToRemove));
  };
  const usedChips = QUICK_ALTERATIONS.filter(c => description.includes(c.text));
  const toggleChip = chip => {
    if (description.includes(chip.text)) {
      setDescription(description.replace(chip.text, '').replace(/,\s*,/g, ',').replace(/^[,\s]+|[,\s]+$/g, ''));
      return;
    }
    const next = description.trim() ? `${description.trim().replace(/[.,]$/, '')}, ${chip.text}` : chip.text;
    if (next.length > MAX_DESC) {
      toast.error(`Description can be at most ${MAX_DESC} characters.`);
      return;
    }
    setDescription(next);
  };
  const selectedTailor = tailors.find(t => tailorKey(t) === selectedTailorId) || null;
  const selectedAddress = addresses.find(a => a._id === selectedAddressId) || addresses[0];
  const detailsDone = Boolean(description.trim()) && images.length > 0 && Boolean(selectedAddress);
  const currentStep = !selectedTailorId ? 1 : !detailsDone ? 2 : 3;
  const visibleTailors = showAllTailors ? tailors : tailors.slice(0, 6);
  const handleSubmitRequest = async () => {
    if (!selectedTailorId) {
      toast.error("Please select a tailor.");
      return;
    }
    if (images.length === 0) {
      toast.error("Please upload at least one image of the garment.");
      return;
    }
    if (!description.trim()) {
      toast.error("Please provide a description of the alteration.");
      return;
    }
    const addressToUse = selectedAddress;
    if (!addressToUse) {
      toast.error("Please select or add a pickup address.");
      return;
    }
    setIsSubmitting(true);
    try {
      // Upload images first
      const uploadPromises = images.map(async img => {
        const formData = new FormData();
        formData.append('image', img.file);
        formData.append('file', img.file);
        try {
          const res = await api.post('/upload', formData, {
            headers: {
              'Content-Type': 'multipart/form-data'
            }
          });
          return res.data?.data || res.data?.imageUrl || res.data;
        } catch (error) {
          console.error('Protected Upload error, trying public:', error);
          try {
            const pubRes = await api.post('/upload/public', formData, {
              headers: {
                'Content-Type': 'multipart/form-data'
              }
            });
            return pubRes.data?.data || pubRes.data?.imageUrl || pubRes.data;
          } catch (pubErr) {
            console.error('Public upload error, using preview fallback:', pubErr);
            return img.preview;
          }
        }
      });
      const uploadedUrls = await Promise.all(uploadPromises);
      const validUrls = uploadedUrls.filter(url => url !== null);
      if (validUrls.length === 0) {
        toast.error("Failed to upload images. Please try again.");
        setIsSubmitting(false);
        return;
      }
      const response = await api.post('/alterations/request', {
        tailorId: selectedTailorId,
        description: description,
        images: validUrls,
        deliveryAddress: {
          street: addressToUse.street,
          city: addressToUse.city,
          state: addressToUse.state || '',
          zipCode: addressToUse.zipCode,
          location: addressToUse.location
        }
      });
      if (response.data.success) {
        const createdAlt = response.data.data;
        toast.success("Alteration request sent to Tailor successfully!");
        setSubmitted({
          id: createdAlt?.alterationId || 'ALT-REQ',
          tailor: selectedTailor,
          description: description.trim(),
          chips: usedChips,
          images: images.map(i => i.preview)
        });
      }
    } catch (error) {
      console.error('Error submitting request:', error);
      toast.error(error.response?.data?.message || "Failed to submit request.");
    } finally {
      setIsSubmitting(false);
    }
  };
  if (submitted) {
    return <RequestSubmitted data={submitted} onBack={() => safeBack(navigate, '/user')} navigate={navigate} />;
  }
  const canSubmit = !isSubmitting && selectedTailorId && description.trim() && images.length > 0 && addresses.length > 0;
  return <Screen className="bg-white"><Scroll className="flex-1" contentClassName="pb-32" keyboardShouldPersistTaps="handled">
            <Header onBack={() => safeBack(navigate, '/user')} />

            <Box className="mx-auto max-w-2xl space-y-4 px-4">
                <Stepper current={currentStep} lastLabel="Request" />

                {/* 1. Tailor */}
                <Card>
                    <SectionTitle n={1} title="Select a Tailor" subtitle="Choose a trusted tailor for your alteration" action={tailors.length > 6 && <Btn onPress={() => setShowAllTailors(v => !v)} className="flex shrink-0 items-center gap-1 pt-1 text-[14px] font-semibold text-[#6A2385]">
                                {showAllTailors ? 'Show Less' : 'View All Tailors'} <I icon={ArrowRight} size={14} />
                            </Btn>} />

                    {isLoadingTailors ? <Box className="flex justify-center p-6">
                            <Spin size={24} className="animate-spin text-[#843D9B]" />
                        </Box> : tailors.length === 0 ? <Txt className="rounded-2xl bg-[#FBF7FD] p-4 text-center text-[14px] text-gray-500">No tailors available near you right now.</Txt> : <Scroll key={showAllTailors ? 'grid' : 'row'} horizontal={!showAllTailors} className={showAllTailors ? '' : '-mx-4'} contentClassName={showAllTailors ? 'grid grid-cols-2 gap-3 p-0.5' : 'flex gap-3 px-4 py-1'}>
                            {visibleTailors.map((tailor, index) => {
            const key = tailorKey(tailor);
            const selected = selectedTailorId === key;
            const rating = Number(tailor.rating) || 0;
            const reviews = Number(tailor.totalReviews) || 0;
            const tag = index === 0 ? {
              icon: Crown,
              label: 'Recommended'
            } : tailor.distance ? {
              icon: MapPin,
              label: String(tailor.distance).replace(/\s*away/i, '')
            } : tailor.specializations?.[0] ? {
              icon: Scissors,
              label: String(tailor.specializations[0]).replace(/^\w/, c => c.toUpperCase())
            } : null;
            const TagIcon = tag?.icon;
            return <Btn key={key} onPress={() => setSelectedTailorId(key)} className={`relative flex shrink-0 flex-col items-center rounded-[18px] bg-white px-3 pb-3 pt-4 text-center transition-all ${showAllTailors ? '' : 'w-[150px]'} ${selected ? 'ring-2 ring-[#6A2385] shadow-[0_10px_24px_-16px_rgba(90,26,120,0.9)]' : 'ring-1 ring-[#EFE8F4] hover:ring-[#D9C2E6]'}`}>
                                        {selected && <Box className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#6A2385] text-white">
                                                <I icon={Check} size={14} strokeWidth={3} />
                                            </Box>}
                                        <Box className="h-16 w-16 overflow-hidden rounded-full bg-[#F6EEFA] ring-2 ring-white shadow">
                                            <SafeImage src={tailor.user?.profileImage} alt={tailor.shopName} className="h-full w-full object-cover" />
                                        </Box>
                                        <Box className="mt-2 flex w-full items-center justify-center gap-1">
                                            <Txt className="truncate text-[15px] font-bold text-[#1A1523]">{tailor.shopName || 'Tailor Partner'}</Txt>
                                            <I icon={BadgeCheck} size={15} className="shrink-0 fill-[#6A2385] text-white" />
                                        </Box>
                                        <Box className="mt-0.5 flex items-center gap-1 text-[13.5px] text-gray-600">
                                            {rating > 0 && reviews > 0 ? <><I icon={Star} size={12} className="fill-[#F5A623] text-[#F5A623]" /> {rating.toFixed(1)} <Txt className="text-gray-400">({reviews})</Txt></> : <><I icon={Sparkles} size={12} className="text-[#6A2385]" /> New</>}
                                        </Box>
                                        {tag && <Box className="mt-2 flex max-w-full items-center gap-1 rounded-full bg-[#F3E9F8] px-2 py-1 text-[12.5px] font-semibold text-[#6A2385]">
                                                <I icon={TagIcon} size={12} className="shrink-0" />
                                                <Txt className="shrink" numberOfLines={1}>{tag.label}</Txt>
                                            </Box>}
                                    </Btn>;
          })}
                        </Scroll>}
                </Card>

                {/* 2. Photos */}
                <Card>
                    <SectionTitle n={2} title="Upload Images" subtitle="Upload clear images of the garment and the area to be altered" action={<Btn onPress={() => setShowGuide(v => !v)} className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#F6EEFA] px-3 py-1.5 text-[13.5px] font-semibold text-[#6A2385] ring-1 ring-[#E4D6EC]">
                                <I icon={Camera} size={14} /> Image Guide
                            </Btn>} />

                    {showGuide && <Box className="mb-3 flex gap-2.5 rounded-2xl bg-[#FBF7FD] p-3 text-[13.5px] leading-relaxed text-[#4B4453] ring-1 ring-[#EFE8F4]">
                            <I icon={Info} size={16} className="mt-0.5 shrink-0 text-[#6A2385]" />
                            <Txt>Add a full front view, a back view and close-ups of the area to change (sleeve, waist, neckline). Use daylight and lay the garment flat.</Txt>
                        </Box>}

                    <Box className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                        {images.length < MAX_IMAGES && <Btn onPress={handleImageUpload} className="relative flex aspect-square cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#D9C2E6] bg-[#FDFBFE] text-center text-[#6A2385] transition-colors hover:bg-[#F8F1FB]">
                                <I icon={UploadCloud} size={26} />
                                <Txt className="mt-1 text-[13.5px] font-bold">Upload Photos</Txt>
                                <Txt className="text-[11.5px] text-gray-500">JPG, PNG (Max {MAX_IMAGE_MB}{'\u00A0'}MB)</Txt>
                                </Btn>}
                        {images.map((img, idx) => <Box key={img.preview} className="relative aspect-square overflow-hidden rounded-2xl ring-1 ring-[#EFE8F4]">
                                <Img src={img.preview} alt={`Garment photo ${idx + 1}`} className="h-full w-full object-cover" />
                                <Txt className="absolute inset-x-0 bottom-0 bg-[#5A1A78]/90 py-1 text-center text-[12px] font-semibold text-white">Photo {idx + 1}</Txt>
                                <Btn onPress={() => removeImage(idx)} className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#1A1523] shadow">
                                    <I icon={X} size={13} strokeWidth={2.5} />
                                </Btn>
                            </Box>)}
                    </Box>
                    <Txt className="mt-2 text-right text-[12.5px] text-gray-400">{images.length}/{MAX_IMAGES} photos</Txt>
                </Card>

                {/* 3. Details */}
                <Card>
                    <SectionTitle n={3} title="Alteration Details" subtitle="Tell us what changes you need" />
                    <Box className="rounded-2xl bg-white p-3 ring-1 ring-[#E4D6EC] focus-within:ring-2 focus-within:ring-[#B98FCF]">
                        <Box className="flex gap-2.5">
                            <I icon={PencilLine} size={18} className="mt-0.5 shrink-0 text-[#6A2385]" />
                            <Input value={description} maxLength={MAX_DESC} onChangeText={e => setDescription(e)} placeholder="E.g., Take in the waist by 2 inches, shorten the sleeves, or fix the neckline." className="min-h-[84px] w-full resize-none bg-transparent text-[14.5px] text-[#1A1523] outline-none placeholder:text-gray-400" multiline />
                        </Box>
                        <Txt className="text-right text-[12.5px] text-gray-400">{description.length}/{MAX_DESC}</Txt>
                    </Box>

                    <Txt className="mb-2 mt-4 text-[14px] font-bold text-[#1A1523]">Common Alterations (Quick Select)</Txt>
                    <Box className="flex flex-wrap gap-2">
                        {QUICK_ALTERATIONS.map(chip => {
            const Icon = chip.icon;
            const active = description.includes(chip.text);
            return <Btn key={chip.label} onPress={() => toggleChip(chip)} className={`flex items-center gap-1.5 rounded-full px-3 py-2 text-[13.5px] font-semibold transition-colors ${active ? 'bg-[#6A2385] text-white' : 'bg-white text-[#6A2385] ring-1 ring-[#E4D6EC] hover:ring-[#B98FCF]'}`}>
                                    <I icon={Icon} size={14} /> {chip.label}
                                </Btn>;
          })}
                    </Box>
                </Card>

                {/* 4. Pickup address */}
                <Card>
                    <SectionTitle n={4} title="Pickup Address" subtitle="We'll pick up the garment from here" action={addresses.length > 0 && <Btn onPress={() => navigate('/user/profile/addresses')} className="flex shrink-0 items-center gap-1 pt-1 text-[14px] font-semibold text-[#6A2385]">
                                <I icon={Plus} size={14} /> Add New
                            </Btn>} />
                    {addresses.length === 0 ? <Box className="rounded-2xl bg-[#FBF7FD] p-4 text-center ring-1 ring-[#EFE8F4]">
                            <I icon={MapPin} size={24} className="mx-auto mb-2 text-[#B98FCF]" />
                            <Txt className="mb-3 text-[14px] text-gray-500">No addresses found.</Txt>
                            <Btn onPress={() => navigate('/user/profile/addresses')} className="rounded-full bg-[#6A2385] px-4 py-2 text-[13.5px] font-semibold text-white">
                                Add New Address
                            </Btn>
                        </Box> : <Box className="space-y-2.5">
                            {addresses.map(addr => {
            const isSelected = addr._id === selectedAddress?._id;
            return <Btn key={addr._id} onPress={() => setSelectedAddressId(addr._id)} className={`flex w-full items-start gap-3 rounded-2xl p-3 text-left transition-all ${isSelected ? 'bg-[#FBF7FD] ring-2 ring-[#6A2385]' : 'ring-1 ring-[#EFE8F4] hover:ring-[#D9C2E6]'}`}>
                                        <Box className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${isSelected ? 'bg-[#6A2385] text-white' : 'bg-[#F3E9F8] text-[#6A2385]'}`}>
                                            <I icon={MapPin} size={15} />
                                        </Box>
                                        <Box className="min-w-0 flex-1">
                                            <Box className="flex items-center gap-2 text-[14.5px] font-bold text-[#1A1523]">
                                                <Txt className="truncate">{addr.receiverName}</Txt>
                                                {addr.type && <Txt className="rounded-md bg-[#F3E9F8] px-2 py-0.5 text-[11.5px] font-semibold uppercase text-[#6A2385]">{addr.type}</Txt>}
                                            </Box>
                                            <Txt className="mt-0.5 block text-[13.5px] leading-snug text-gray-500">{[addr.street, addr.city, addr.state].filter(Boolean).join(', ')}{addr.zipCode ? ` - ${addr.zipCode}` : ''}</Txt>
                                        </Box>
                                        {isSelected && <I icon={Check} size={18} className="mt-1 shrink-0 text-[#6A2385]" strokeWidth={3} />}
                                    </Btn>;
          })}
                        </Box>}
                </Card>
            </Box>

            {/* Bottom action */}
            </Scroll>
            <Box className="absolute inset-x-0 bottom-0 z-40 bg-white px-4 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
                <Box className="mx-auto max-w-2xl">
                    <Btn onPress={handleSubmitRequest} disabled={!canSubmit} className="flex h-14 w-full items-center justify-center gap-2.5 rounded-full bg-gradient-to-r from-[#8A3FA6] to-[#5A1A78] text-[16.5px] font-bold text-white shadow-[0_14px_28px_-14px_rgba(90,26,120,0.9)] transition-all active:scale-[0.98] disabled:opacity-50">
                        {isSubmitting ? <><Spin size={19} className="animate-spin" /> Sending Request...</> : <><I icon={Send} size={18} /> Proceed to Request Quote <I icon={ArrowRight} size={18} /></>}
                    </Btn>
                </Box>
            </Box>
        </Screen>;
};
const NEXT_STEPS = [{
  label: 'Request Sent',
  icon: Send
}, {
  label: 'Tailor Sends Quote',
  icon: Mail
}, {
  label: 'Accept & Pay',
  icon: CheckCircle2
}, {
  label: 'Alteration & Delivery',
  icon: Truck
}];

/** Shown after the request is created: confirmation, request id, summary, tailor and what happens next. */
const RequestSubmitted = ({
  data,
  onBack,
  navigate
}) => {
  const {
    id,
    tailor,
    description,
    chips,
    images
  } = data;
  const rating = Number(tailor?.rating) || 0;
  const reviews = Number(tailor?.totalReviews) || 0;
  const insets = useSafeAreaInsets();
  const extra = Math.max(0, images.length - 3);
  const copyId = async () => {
    try {
      await Clipboard.setStringAsync(id);
      toast.success('Request ID copied');
    } catch {
      toast.error('Could not copy');
    }
  };
  return <Screen className="bg-white"><Scroll className="flex-1" contentClassName="pb-32">
            <Header onBack={onBack} />

            <Box className="mx-auto max-w-2xl space-y-4 px-4">
                <Stepper current={4} lastLabel="Get Quotes" />

                {/* Confirmation */}
                <Box className="flex flex-col gap-3 rounded-[22px] bg-gradient-to-r from-[#F8F1FB] to-[#F1E4F7] p-4 ring-1 ring-[#EADCF1] sm:flex-row sm:items-center">
                    <Box className="flex min-w-0 flex-1 items-center gap-3">
                        <Box className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#8A3FA6] to-[#5A1A78] text-white shadow-[0_8px_18px_-10px_rgba(90,26,120,0.9)]">
                            <I icon={Check} size={24} strokeWidth={3} />
                        </Box>
                        <Box className="min-w-0">
                            <Txt className="text-[18.5px] font-bold leading-tight text-[#5A1A78]" >Alteration Request Submitted!</Txt>
                            <Txt className="mt-0.5 text-[14px] leading-snug text-gray-600">Your request has been sent to the selected tailor. You'll receive a quote soon.</Txt>
                        </Box>
                    </Box>
                    <Box className="flex shrink-0 items-center gap-2.5 rounded-2xl bg-white px-3.5 py-2.5 shadow-sm ring-1 ring-[#EFE8F4]">
                        <I icon={ClipboardList} size={22} className="text-[#6A2385]" />
                        <Box>
                            <Txt className="text-[12px] text-gray-500">Request ID</Txt>
                            <Txt className="text-[15.5px] font-bold text-[#1A1523]">{id}</Txt>
                        </Box>
                        <Btn onPress={copyId} className="ml-1 text-[#6A2385]">
                            <I icon={Copy} size={16} />
                        </Btn>
                    </Box>
                </Box>

                {/* Notify */}
                <Box className="flex items-center gap-3 rounded-[22px] bg-[#FBF7FD] p-4 ring-1 ring-[#EFE8F4]">
                    <Box className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F1E4F7] text-[#6A2385]">
                        <I icon={Clock} size={22} />
                    </Box>
                    <Box className="min-w-0 flex-1">
                        <Txt className="text-[15.5px] font-bold text-[#1A1523]">The tailor will review your request</Txt>
                        <Txt className="text-[13.5px] text-gray-500">We'll notify you as soon as they send a quote.</Txt>
                    </Box>
                    <Box className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#6A2385] ring-1 ring-[#EFE8F4]">
                        <I icon={Bell} size={18} />
                        <Box className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-white ring-2 ring-white">
                            <I icon={Check} size={10} strokeWidth={3} />
                        </Box>
                    </Box>
                </Box>

                {/* Summary */}
                <Card>
                    <Box className="mb-3 flex items-center gap-2">
                        <I icon={FileText} size={19} className="text-[#6A2385]" />
                        <Txt className="text-[17px] font-bold text-[#1A1523]" >Request Summary</Txt>
                    </Box>
                    <Box className="flex gap-3">
                        {images[0] && <SafeImg src={images[0]} alt="Garment" className="h-20 w-20 shrink-0 rounded-2xl object-cover ring-1 ring-[#EFE8F4]" />}
                        <Box className="min-w-0 flex-1">
                            <Txt className="text-[15.5px] font-bold text-[#1A1523]">Alteration Request</Txt>
                            <Txt className="mt-0.5 line-clamp-2 text-[13.5px] text-gray-500">{description}</Txt>
                            {chips.length > 0 && <Box className="mt-2 flex flex-wrap gap-1.5">
                                    {chips.map(c => {
                const Icon = c.icon;
                return <Box key={c.label} className="flex items-center gap-1 rounded-full bg-[#F3E9F8] px-2 py-0.5 text-[12px] font-semibold text-[#6A2385]">
                                                <I icon={Icon} size={11} /> {c.label}
                                            </Box>;
              })}
                                </Box>}
                        </Box>
                    </Box>
                    {images.length > 1 && <Box className="mt-3 flex gap-2">
                            {images.slice(1, 4).map((src, i) => <Box key={src} className="relative h-14 w-14 overflow-hidden rounded-xl ring-1 ring-[#EFE8F4]">
                                    <SafeImg src={src} alt={`Garment ${i + 2}`} className="h-full w-full object-cover" />
                                    {i === 2 && extra > 0 && <Txt className="absolute inset-0 flex items-center justify-center bg-black/50 text-[14.5px] font-bold text-white">+{extra}</Txt>}
                                </Box>)}
                        </Box>}
                </Card>

                {/* Tailor */}
                {tailor && <Card>
                        <Box className="mb-3 flex items-center gap-2">
                            <I icon={Users} size={19} className="text-[#6A2385]" />
                            <Txt className="text-[17px] font-bold text-[#1A1523]" >Selected Tailor</Txt>
                        </Box>
                        <Box className="flex items-center gap-3 rounded-2xl p-3 ring-1 ring-[#EFE8F4]">
                            <Box className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-[#F6EEFA]">
                                <SafeImage src={tailor.user?.profileImage} alt={tailor.shopName} className="h-full w-full object-cover" />
                            </Box>
                            <Box className="min-w-0 flex-1">
                                <Box className="flex items-center gap-1 text-[15.5px] font-bold text-[#1A1523]">
                                    <Txt className="truncate">{tailor.shopName || 'Tailor Partner'}</Txt>
                                    <I icon={BadgeCheck} size={15} className="shrink-0 fill-[#6A2385] text-white" />
                                </Box>
                                <Box className="flex items-center gap-1 text-[13.5px] text-gray-600">
                                    {rating > 0 && reviews > 0 ? <><I icon={Star} size={12} className="fill-[#F5A623] text-[#F5A623]" /> {rating.toFixed(1)} <Txt className="text-gray-400">({reviews})</Txt></> : <><I icon={Sparkles} size={12} className="text-[#6A2385]" /> New</>}
                                </Box>
                            </Box>
                            <Box className="flex shrink-0 items-center gap-1 rounded-full bg-[#F3E9F8] px-3 py-1.5 text-[13px] font-semibold text-[#6A2385]">
                                <I icon={Check} size={13} strokeWidth={3} /> Selected
                            </Box>
                        </Box>
                    </Card>}

                {/* Next */}
                <Card>
                    <Box className="mb-4 flex items-center gap-2">
                        <I icon={Mail} size={19} className="text-[#6A2385]" />
                        <Txt className="text-[17px] font-bold text-[#1A1523]" >What Happens Next?</Txt>
                    </Box>
                    <Box className="flex items-start">
                        {NEXT_STEPS.map((s, i) => {
            const Icon = s.icon;
            const first = i === 0;
            return <React.Fragment key={s.label}>
                                    {i > 0 && <Box className="mt-[22px] flex-1 border-t-2 border-dashed border-[#E4D6EC]" />}
                                    <Box className="flex w-[70px] shrink-0 flex-col items-center text-center">
                                        <Box className={`flex h-11 w-11 items-center justify-center rounded-full ${first ? 'bg-gradient-to-br from-[#8A3FA6] to-[#5A1A78] text-white shadow-[0_8px_18px_-10px_rgba(90,26,120,0.9)]' : 'bg-white text-gray-400 ring-1 ring-[#E4D6EC]'}`}>
                                            <I icon={Icon} size={19} />
                                        </Box>
                                        <Txt className={`mt-1.5 text-[12.5px] leading-tight ${first ? 'font-bold text-[#1A1523]' : 'text-gray-500'}`}>{s.label}</Txt>
                                    </Box>
                                </React.Fragment>;
          })}
                    </Box>
                </Card>
            </Box>

            </Scroll>
            <Box className="absolute inset-x-0 bottom-0 z-40 bg-white px-4 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
                <Box className="mx-auto flex max-w-2xl gap-3">
                    <Btn onPress={() => navigate('/user', {
          replace: true
        })} className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white py-3.5 text-[15.5px] font-bold text-[#6A2385] ring-1 ring-[#D9C2E6]">
                        <I icon={Home} size={17} /> Back to Home
                    </Btn>
                    <Btn onPress={() => navigate('/user/orders', {
          replace: true,
          state: {
            activeTab: 'alterations'
          }
        })} className="flex flex-[1.2] items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#8A3FA6] to-[#5A1A78] py-3.5 text-[15.5px] font-bold text-white shadow-[0_14px_28px_-14px_rgba(90,26,120,0.9)]">
                        <I icon={FileText} size={17} /> View Request <I icon={ArrowRight} size={16} />
                    </Btn>
                </Box>
            </Box>
        </Screen>;
};
export default AlterationForm;
