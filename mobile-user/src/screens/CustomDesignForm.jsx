// Port of modules/customer/pages/CustomDesignForm.jsx (converted with scripts/web2rn.js, then reviewed)
import React, { useState, useEffect, useRef } from "react";
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import storage from '../lib/storage';
import { confirm } from '../lib/alert';
import { pickImage, readAsDataUrl } from '../lib/files';
import Screen from '../components/common/Screen';
import { useNavigate, useLocation } from '../lib/nav';
import { ArrowLeft, UploadCloud, X, Loader2, Star, Plus, Trash2, Camera, ChevronRight, Check, Shirt, Scissors, Ruler, NotebookPen, MapPin, ImagePlus, Sparkles } from "lucide-react-native";
import { safeBack } from "../utils/navigation";
import api from "../lib/api";
import toast from '../lib/toast';
import SafeImage from "../components/common/SafeImage";
import useUserStore from "../store/userStore";
import AddressForm from "../components/customer/checkout/AddressForm";
import { getImageUrl } from "../utils/imageUrl";
import { Sheet } from "../components/shared/PartnerUI";
import { Box, Txt, I, Input, Btn, Img, Scroll } from '../components/ui/primitives';
import Spin from '../components/ui/Spin';
const DRAFT_KEY = 'custom-design-draft';
const MAX_IMAGES = 10;
const MAX_FILE_MB = 5;

/** Quick picks shown in the "Customization Options" rows (sent to the tailor as text) */
const OPTIONS = {
  neck: {
    label: 'Neck Design',
    icon: Shirt,
    choices: ['Round Neck', 'V Neck', 'Boat Neck', 'Sweetheart', 'Square Neck', 'High Collar', 'Keyhole', 'Same as design']
  },
  sleeve: {
    label: 'Sleeve Style',
    icon: Scissors,
    choices: ['Full Sleeves', '3/4 Sleeves', 'Half Sleeves', 'Cap Sleeves', 'Sleeveless', 'Puff Sleeves', 'Bell Sleeves', 'Same as design']
  },
  fit: {
    label: 'Fit Type',
    icon: Ruler,
    choices: ['Slim', 'Regular', 'Loose']
  }
};
const loadDraft = () => {
  try {
    const raw = storage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};
const clearDraft = () => {
  try {
    storage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
};
const saveDraft = draft => {
  try {
    storage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch (err) {
    console.warn('Failed to save custom design draft:', err);
    toast.error('Could not save draft locally (storage full). Photos may be lost on refresh.');
  }
};
const extractUploadUrl = res => {
  const d = res?.data?.data ?? res?.data?.imageUrl ?? res?.data?.url;
  if (typeof d === 'string' && d.trim()) return d.trim();
  if (Array.isArray(d) && typeof d[0] === 'string') return d[0].trim();
  if (d && typeof d === 'object') {
    const nested = d.url || d.secure_url || d.imageUrl || d.path;
    if (typeof nested === 'string' && nested.trim()) return nested.trim();
  }
  return null;
};

/** Text the tailor receives: chosen options + free notes */
const buildDescription = (choices, notes) => {
  const lines = Object.entries(OPTIONS).filter(([key]) => choices[key]).map(([key, o]) => `${o.label}: ${choices[key]}`);
  if (notes.trim()) lines.push(lines.length ? `Notes: ${notes.trim()}` : notes.trim());
  return lines.join('\n');
};
const SectionTitle = ({
  children,
  right
}) => <Box className="mb-2.5 flex items-center justify-between">
        <Txt className="text-[16.5px] font-bold text-[#1E1529]">{children}</Txt>
        {right}
    </Box>;
const CustomDesignForm = () => {
  const insets = useSafeAreaInsets();
  const navigate = useNavigate();
  const location = useLocation();
  const preselectedTailorId = location.state?.tailorId || null;
  const draft = useRef(loadDraft()).current;
  const [description, setDescription] = useState(draft?.description || ''); // free notes
  const [choices, setChoices] = useState(draft?.choices || {
    neck: '',
    sleeve: '',
    fit: ''
  });
  const [images, setImages] = useState(Array.isArray(draft?.images) ? draft.images.filter(img => img?.url).map(img => ({
    url: img.url,
    preview: img.preview || img.url
  })) : []);
  const [activeImage, setActiveImage] = useState(0);
  const [optionSheet, setOptionSheet] = useState(null); // 'neck' | 'sleeve' | 'fit'
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [tailors, setTailors] = useState([]);
  const [selectedTailorId, setSelectedTailorId] = useState(preselectedTailorId || draft?.selectedTailorId || null);
  const [selectedAddressId, setSelectedAddressId] = useState(draft?.selectedAddressId || null);
  const [isLoadingTailors, setIsLoadingTailors] = useState(true);
  const [isAddingAddress, setIsAddingAddress] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  const {
    fetchProfile,
    addresses,
    fetchAddresses,
    removeAddress
  } = useUserStore();
  const isMatchingTailor = (tailor, id) => {
    if (!id || !tailor) return false;
    const targetId = String(id).toLowerCase();
    const tailorDocId = String(tailor._id || '').toLowerCase();
    const userId = String(tailor.user?._id || tailor.user?.id || '').toLowerCase();
    return tailorDocId === targetId || userId === targetId;
  };
  useEffect(() => {
    setDraftReady(true);
  }, []);

  // Persist draft whenever form fields change (after hydrate)
  useEffect(() => {
    if (!draftReady) return;
    saveDraft({
      description,
      choices,
      selectedTailorId,
      selectedAddressId,
      images: images.map(img => ({
        url: img.url,
        preview: img.url || img.preview
      })),
      updatedAt: Date.now()
    });
  }, [description, choices, images, selectedTailorId, selectedAddressId, draftReady]);
  useEffect(() => {
    fetchProfile();
    fetchAddresses();
    const fetchTailors = async () => {
      try {
        const response = await api.get('/customers/tailors');
        if (response.data.success) {
          const fetchedTailors = response.data.data || [];
          setTailors(fetchedTailors);
          const wanted = preselectedTailorId || selectedTailorId;
          if (wanted) {
            const matched = fetchedTailors.find(t => isMatchingTailor(t, wanted));
            if (matched) setSelectedTailorId(matched._id);
          } else if (fetchedTailors.length > 0) {
            setSelectedTailorId(fetchedTailors[0]._id);
          }
        }
      } catch (error) {
        console.error('Error fetching tailors:', error);
      } finally {
        setIsLoadingTailors(false);
      }
    };
    fetchTailors();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (addresses?.length > 0 && !selectedAddressId) {
      const defaultAddr = addresses.find(a => a.isDefault) || addresses[0];
      setSelectedAddressId(defaultAddr._id);
    }
  }, [addresses, selectedAddressId]);
  const uploadFile = async file => {
    const formData = new FormData();
    formData.append('image', file);
    formData.append('file', file);
    formData.append('folder', 'custom_designs');
    let res;
    try {
      res = await api.post('/upload', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });
    } catch (err) {
      console.warn('Protected /upload failed, trying /upload/public:', err);
      try {
        res = await api.post('/upload/public', formData, {
          headers: {
            'Content-Type': 'multipart/form-data'
          }
        });
      } catch (pubErr) {
        console.warn('Public upload failed, using base64 fallback:', pubErr);
        return readAsDataUrl(file);
      }
    }
    return extractUploadUrl(res) || readAsDataUrl(file);
  };
  const handleImageUpload = async (camera = false) => {
    const picked = await pickImage({ camera, multiple: !camera, limit: Math.max(1, MAX_IMAGES - images.length) });
    const files = camera ? (picked ? [picked] : []) : picked;
    if (files.length === 0) return;
    if (images.length + files.length > MAX_IMAGES) {
      toast.error(`You can upload a maximum of ${MAX_IMAGES} images.`);
      return;
    }
    const accepted = files.filter(file => {
      if (!file.type?.startsWith('image/')) {
        toast.error(`${file.name || 'File'} is not an image.`);
        return false;
      }
      if (file.size > MAX_FILE_MB * 1024 * 1024) {
        toast.error(`${file.name || 'Image'} exceeds ${MAX_FILE_MB}MB limit.`);
        return false;
      }
      return true;
    });
    if (accepted.length === 0) return;
    setIsUploading(true);
    try {
      const uploaded = [];
      for (const file of accepted) {
        try {
          const url = await uploadFile(file);
          uploaded.push({
            url,
            preview: getImageUrl(url) || url
          });
        } catch (err) {
          console.error('Upload error:', err);
          toast.error(err.response?.data?.message || `Failed to upload ${file.name || 'image'}`);
        }
      }
      if (uploaded.length > 0) {
        setImages(prev => {
          const next = [...prev, ...uploaded].slice(0, MAX_IMAGES);
          setActiveImage(Math.min(prev.length, next.length - 1));
          return next;
        });
        toast.success(uploaded.length === 1 ? 'Photo uploaded' : `${uploaded.length} photos uploaded`);
      }
    } finally {
      setIsUploading(false);
    }
  };
  const removeImage = indexToRemove => {
    setImages(prev => prev.filter((_, index) => index !== indexToRemove));
    setActiveImage(cur => Math.max(0, cur >= indexToRemove ? cur - 1 : cur));
  };
  const finalDescription = buildDescription(choices, description);
  const handleSendRequest = async () => {
    if (!selectedTailorId) return toast.error('Please select a tailor.');
    if (images.length === 0) return toast.error('Please upload at least one design image.');
    if (!finalDescription.trim()) return toast.error('Pick a customization option or add a note for the tailor.');
    const deliveryAddress = addresses?.find(a => a._id === selectedAddressId);
    if (!deliveryAddress) return toast.error('Please add and select a delivery address.');
    const validUrls = images.map(img => img.url).filter(Boolean);
    if (validUrls.length === 0) return toast.error('Please upload at least one design image.');
    setIsSubmitting(true);
    try {
      const selectedTailorObj = tailors.find(t => isMatchingTailor(t, selectedTailorId));
      const finalTailorIdToSend = selectedTailorObj?.user?._id || selectedTailorObj?._id || selectedTailorId;
      const res = await api.post('/custom-designs/request', {
        tailorId: finalTailorIdToSend,
        description: finalDescription,
        images: validUrls,
        deliveryAddress
      });
      const createdDesign = res.data?.data;
      clearDraft();
      setDescription('');
      setChoices({
        neck: '',
        sleeve: '',
        fit: ''
      });
      setImages([]);
      toast.success('Custom Design requested successfully!');
      navigate('/user/checkout/success', {
        state: {
          orderId: createdDesign?._id,
          orderNumber: createdDesign?.customDesignId || 'DES-REQ',
          pendingAcceptance: true,
          isCustomDesign: true,
          isNewOrder: true
        }
      });
    } catch (error) {
      console.error('Error sending request:', error);
      toast.error(error.response?.data?.message || 'Failed to send request.');
    } finally {
      setIsSubmitting(false);
    }
  };
  const currentSelectedTailor = tailors.find(t => isMatchingTailor(t, selectedTailorId));
  const hero = images[activeImage] || images[0];
  const canSend = !isSubmitting && !isUploading && selectedTailorId && images.length > 0 && finalDescription.trim();
  const uploadButtons = <Box className="flex gap-2">
            <Btn onPress={() => handleImageUpload(true)} disabled={isUploading || isSubmitting || images.length >= MAX_IMAGES} className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#6A2A8C] px-3 py-2.5 text-[14.5px] font-semibold text-white disabled:opacity-50">
                {isUploading ? <Spin size={16} className="animate-spin" /> : <I icon={Camera} size={16} />} Camera
                </Btn>
            <Btn onPress={() => handleImageUpload(false)} disabled={isUploading || isSubmitting || images.length >= MAX_IMAGES} className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2.5 text-[14.5px] font-semibold text-[#6A2A8C] ring-1 ring-[#D9C4E6] disabled:opacity-50">
                {isUploading ? <Spin size={16} className="animate-spin" /> : <I icon={UploadCloud} size={16} />} Gallery
                </Btn>
        </Box>;
  return <Screen className="bg-white">
            {/* Header */}
            <Box className="sticky top-0 z-40 flex items-center gap-3 border-b border-[#F3ECF7] bg-white/95 px-4 py-3 backdrop-blur">
                <Btn onPress={() => safeBack(navigate, '/user')} className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#F5EEF9]">
                    <I icon={ArrowLeft} size={21} />
                </Btn>
                <Box className="min-w-0 flex-1">
                    <Txt className="truncate text-[18.5px] font-bold leading-tight">Customize Your Outfit</Txt>
                    <Txt className="truncate text-[13px] text-gray-500">
                        Share your design, get a quote from the tailor{images.length > 0 || description ? ' · Draft saved' : ''}
                    </Txt>
                </Box>
            </Box>

            <Scroll className="flex-1" contentClassName="space-y-5 px-4 pb-36 pt-4" keyboardShouldPersistTaps="handled">
                {/* Design hero */}
                <Box className="rounded-2xl bg-white p-3.5 shadow-[0_6px_24px_-14px_rgba(74,26,99,0.35)] ring-1 ring-[#F0E6F6]">
                    <Box className="flex gap-3.5">
                        <Box className="relative h-[150px] w-[118px] shrink-0 overflow-hidden rounded-xl bg-[#F6F2F9]">
                            {hero ? <>
                                    <Img src={getImageUrl(hero.preview || hero.url)} alt="Your design" className="h-full w-full object-cover" fallback="https://placehold.co/240x300/f3e9f9/6a2a8c?text=Design" />
                                    <Btn onPress={() => removeImage(activeImage)} className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white">
                                        <I icon={X} size={14} />
                                    </Btn>
                                </> : <Box className="flex h-full flex-col items-center justify-center gap-1.5 px-2 text-center text-[#A77BBE]">
                                    <I icon={ImagePlus} size={30} strokeWidth={1.6} />
                                    <Txt className="text-[12.5px] font-medium">Add your design photo</Txt>
                                </Box>}
                        </Box>
                        <Box className="flex min-w-0 flex-1 flex-col">
                            <Txt className="text-[17.5px] font-bold leading-tight">Custom Outfit</Txt>
                            <Box className="mt-0.5 flex items-center gap-1 text-[14px] font-semibold text-[#6A2A8C]">
                                <I icon={Sparkles} size={13} /> Price: quote from tailor
                            </Box>
                            <Txt className="mt-1.5 text-[13px] leading-snug text-gray-500">
                                Upload clear photos (front, back, details). Up to {MAX_IMAGES} images, {MAX_FILE_MB}MB each.
                            </Txt>
                            <Box className="mt-auto pt-2">{uploadButtons}</Box>
                        </Box>
                    </Box>

                    {images.length > 1 && <Scroll contentClassName="flex gap-2 px-1" className="no-scrollbar -mx-1 mt-3" horizontal>
                            {images.map((img, idx) => <Btn key={`${img.url}-${idx}`} onPress={() => setActiveImage(idx)} className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg ${idx === activeImage ? 'ring-2 ring-[#6A2A8C]' : 'ring-1 ring-[#E6DAEE]'}`}>
                                    <Img src={getImageUrl(img.preview || img.url)} alt={`Design ${idx + 1}`} className="h-full w-full object-cover" />
                                </Btn>)}
                        </Scroll>}
                    {isUploading && <Box className="mt-2 flex items-center gap-1.5 text-[13px] font-semibold text-[#6A2A8C]">
                            <Spin size={12} className="animate-spin" /> Uploading photo…
                        </Box>}
                </Box>

                {/* Tailor */}
                <Box>
                    <SectionTitle right={<Btn onPress={() => navigate('/user/tailors')} className="flex items-center gap-0.5 text-[14px] font-semibold text-[#6A2A8C]">
                                {currentSelectedTailor ? 'Change' : 'All Tailors'} <I icon={ChevronRight} size={14} />
                            </Btn>}>
                        Tailor
                    </SectionTitle>
                    {isLoadingTailors ? <Box className="flex justify-center rounded-2xl p-4 ring-1 ring-[#F0E6F6]"><Spin size={22} className="animate-spin text-[#6A2A8C]" /></Box> : currentSelectedTailor ? <Box className="flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-[#E3D0F0]">
                            <Box className="h-11 w-11 shrink-0 overflow-hidden rounded-full ring-1 ring-[#F0E6F6]">
                                <SafeImage src={currentSelectedTailor.user?.profileImage} className="h-full w-full object-cover" />
                            </Box>
                            <Box className="min-w-0 flex-1">
                                <Txt className="truncate text-[15.5px] font-bold">{currentSelectedTailor.shopName || 'Tailor Partner'}</Txt>
                                <Box className="flex items-center gap-1 text-[13.5px] text-gray-500">
                                    <I icon={Star} size={12} className="fill-amber-400 text-amber-400" /> {currentSelectedTailor.rating || 'New'}
                                </Box>
                            </Box>
                            <Box className="flex h-6 w-6 items-center justify-center rounded-full bg-[#6A2A8C] text-white"><I icon={Check} size={14} strokeWidth={3} /></Box>
                        </Box> : <Btn onPress={() => navigate('/user/tailors')} className="w-full rounded-2xl border border-dashed border-[#D9C4E6] p-4 text-[14.5px] font-semibold text-[#6A2A8C]">
                            Choose a tailor
                        </Btn>}
                </Box>

                {/* Customization options */}
                <Box>
                    <SectionTitle>Customization Options</SectionTitle>
                    <Box className="overflow-hidden rounded-2xl bg-white ring-1 ring-[#F0E6F6]">
                        {Object.entries(OPTIONS).map(([key, opt]) => <Btn key={key} onPress={() => setOptionSheet(key)} className="flex w-full items-center gap-3 border-b border-[#F3ECF7] px-4 py-3.5 text-left hover:bg-[#FBF7FD]">
                                <Box className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3E9F9] text-[#6A2A8C]"><I icon={opt.icon} size={18} /></Box>
                                <Txt className="flex-1 text-[15.5px] font-semibold">{opt.label}</Txt>
                                <Txt className={`text-[14.5px] ${choices[key] ? 'font-semibold text-[#6A2A8C]' : 'text-gray-400'}`}>{choices[key] || 'Select'}</Txt>
                                <I icon={ChevronRight} size={17} className="text-gray-400" />
                            </Btn>)}
                        <Box className="px-4 py-3.5">
                            <Box className="mb-2 flex items-center gap-3">
                                <Box className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3E9F9] text-[#6A2A8C]"><I icon={NotebookPen} size={18} /></Box>
                                <Txt className="text-[15.5px] font-semibold">Add Notes</Txt>
                            </Box>
                            <Input value={description} onChangeText={e => setDescription(e)} rows={3} placeholder="e.g. Add lining, keep loose fit, fabric should be silk…" className="w-full resize-none rounded-2xl border border-transparent bg-[#F6F2F9] px-4 py-3 text-[15.5px] outline-none placeholder:text-[#A79BB2] focus:border-[#6A2A8C] focus:bg-white focus:ring-4 focus:ring-[#6A2A8C]/10" multiline />
                        </Box>
                    </Box>
                </Box>

                {/* Address */}
                <Box>
                    <SectionTitle right={!isAddingAddress && <Btn onPress={() => setIsAddingAddress(true)} className="flex items-center gap-1 text-[14px] font-semibold text-[#6A2A8C]">
                                <I icon={Plus} size={14} /> Add New
                            </Btn>}>
                        Pickup & Delivery Address
                    </SectionTitle>
                    {isAddingAddress ? <AddressForm onCancel={() => setIsAddingAddress(false)} onSuccess={() => {
          setIsAddingAddress(false);
          fetchAddresses();
        }} /> : <Box className="space-y-2.5">
                            {addresses?.map(addr => {
            const on = selectedAddressId === addr._id;
            return <Btn key={addr._id} onPress={() => setSelectedAddressId(addr._id)} className={`block ${`relative flex cursor-pointer gap-3 rounded-2xl p-3.5 transition-all ${on ? 'bg-[#FBF7FD] ring-2 ring-[#6A2A8C]' : 'bg-white ring-1 ring-[#F0E6F6]'}`}`}>
                                        <I icon={MapPin} size={18} className={`mt-0.5 shrink-0 ${on ? 'text-[#6A2A8C]' : 'text-gray-400'}`} />
                                        <Box className="min-w-0 flex-1 pr-7">
                                            <Txt className="text-[15px] font-semibold">
                                                {addr.receiverName}
                                                <Txt className="ml-2 rounded bg-[#F3E9F9] px-1.5 py-0.5 text-[11.5px] font-semibold uppercase text-[#6A2A8C]">{addr.type}</Txt>
                                            </Txt>
                                            <Txt className="mt-0.5 text-[13.5px] leading-snug text-gray-500">{addr.street}, {addr.city}, {addr.state} - {addr.zipCode}</Txt>
                                        </Box>
                                        <Btn onPress={async e => {
                if (!await confirm('Delete this address?')) return;
                try {
                  await removeAddress(addr._id);
                  toast.success('Address deleted');
                  if (on) setSelectedAddressId(null);
                } catch {
                  toast.error('Failed to delete address');
                }
              }} className="absolute right-3 top-3 rounded-md p-1 text-gray-400 hover:text-red-500">
                                            <I icon={Trash2} size={15} />
                                        </Btn>
                                    </Btn>;
          })}
                            {(!addresses || addresses.length === 0) && <Btn onPress={() => setIsAddingAddress(true)} className="w-full rounded-2xl border border-dashed border-[#D9C4E6] p-4 text-[14.5px] font-semibold text-[#6A2A8C]">
                                    Add a delivery address
                                </Btn>}
                        </Box>}
                </Box>
            </Scroll>

            {/* Bottom action */}
            <Box className="absolute inset-x-0 bottom-0 z-40 border-t border-[#F0E6F6] bg-white" style={{ paddingBottom: insets.bottom + 10 }}>
                <Box className="mx-auto max-w-xl px-4 pt-3">
                    <Btn onPress={handleSendRequest} disabled={!canSend} className="flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#6A2A8C] text-[16.5px] font-semibold text-white shadow-[0_10px_20px_-10px_rgba(106,42,140,0.7)] transition-all active:scale-[0.99] disabled:opacity-45 disabled:shadow-none">
                        {isSubmitting ? <Spin size={18} className="animate-spin" /> : 'Send Request'}
                    </Btn>
                    {!canSend && !isSubmitting && <Txt className="mt-1.5 text-center text-[12.5px] text-gray-400">
                            {images.length === 0 ? 'Add a design photo' : !finalDescription.trim() ? 'Pick an option or add a note' : !selectedTailorId ? 'Choose a tailor' : ''}
                        </Txt>}
                </Box>
            </Box>

            {/* Option picker */}
            <Sheet open={Boolean(optionSheet)} onClose={() => setOptionSheet(null)} icon={optionSheet ? OPTIONS[optionSheet].icon : undefined} title={optionSheet ? OPTIONS[optionSheet].label : ''} subtitle="Choose what you'd like — the tailor will confirm">
                {optionSheet && <Box className="grid grid-cols-2 gap-2">
                        {OPTIONS[optionSheet].choices.map(c => {
          const on = choices[optionSheet] === c;
          return <Btn key={c} onPress={() => {
            setChoices(s => ({
              ...s,
              [optionSheet]: on ? '' : c
            }));
            setOptionSheet(null);
          }} className={`flex items-center justify-between rounded-2xl px-3.5 py-3 text-left text-[15px] font-semibold ${on ? 'bg-[#F3E9F9] text-[#6A2A8C] ring-2 ring-[#6A2A8C]' : 'bg-[#F6F2F9] text-[#2E2238]'}`}>
                                    {c}
                                    {on && <I icon={Check} size={16} />}
                                </Btn>;
        })}
                    </Box>}
            </Sheet>
        </Screen>;
};
export default CustomDesignForm;
