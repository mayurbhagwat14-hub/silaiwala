import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
    ArrowLeft, UploadCloud, X, Loader2, Star, Plus, Trash2, Camera, ChevronRight, Check, Shirt, Scissors,
    Ruler, NotebookPen, MapPin, ImagePlus, Sparkles,
} from 'lucide-react';
import { safeBack } from '../../../utils/navigation';
import api from '../../../utils/api';
import toast from 'react-hot-toast';
import SafeImage from '../../../components/Common/SafeImage';
import useUserStore from '../../../store/userStore';
import AddressForm from '../components/checkout/address/AddressForm';
import { getImageUrl } from '../../../utils/imageUrl';
import { Sheet } from '../../../shared/components/PartnerUI';

const DRAFT_KEY = 'custom-design-draft';
const MAX_IMAGES = 10;
const MAX_FILE_MB = 5;

/** Quick picks shown in the "Customization Options" rows (sent to the tailor as text) */
const OPTIONS = {
    neck: { label: 'Neck Design', icon: Shirt, choices: ['Round Neck', 'V Neck', 'Boat Neck', 'Sweetheart', 'Square Neck', 'High Collar', 'Keyhole', 'Same as design'] },
    sleeve: { label: 'Sleeve Style', icon: Scissors, choices: ['Full Sleeves', '3/4 Sleeves', 'Half Sleeves', 'Cap Sleeves', 'Sleeveless', 'Puff Sleeves', 'Bell Sleeves', 'Same as design'] },
    fit: { label: 'Fit Type', icon: Ruler, choices: ['Slim', 'Regular', 'Loose'] },
};

const loadDraft = () => {
    try {
        const raw = localStorage.getItem(DRAFT_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        return null;
    }
};

const clearDraft = () => {
    try {
        localStorage.removeItem(DRAFT_KEY);
    } catch {
        /* ignore */
    }
};

const saveDraft = (draft) => {
    try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch (err) {
        console.warn('Failed to save custom design draft:', err);
        toast.error('Could not save draft locally (storage full). Photos may be lost on refresh.');
    }
};

const extractUploadUrl = (res) => {
    const d = res?.data?.data ?? res?.data?.imageUrl ?? res?.data?.url;
    if (typeof d === 'string' && d.trim()) return d.trim();
    if (Array.isArray(d) && typeof d[0] === 'string') return d[0].trim();
    if (d && typeof d === 'object') {
        const nested = d.url || d.secure_url || d.imageUrl || d.path;
        if (typeof nested === 'string' && nested.trim()) return nested.trim();
    }
    return null;
};

const readAsDataUrl = (file) => new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.readAsDataURL(file);
});

/** Text the tailor receives: chosen options + free notes */
const buildDescription = (choices, notes) => {
    const lines = Object.entries(OPTIONS)
        .filter(([key]) => choices[key])
        .map(([key, o]) => `${o.label}: ${choices[key]}`);
    if (notes.trim()) lines.push(lines.length ? `Notes: ${notes.trim()}` : notes.trim());
    return lines.join('\n');
};

const SectionTitle = ({ children, right }) => (
    <div className="mb-2.5 flex items-center justify-between">
        <h2 className="text-[16.5px] font-bold text-[#1E1529]">{children}</h2>
        {right}
    </div>
);

const CustomDesignForm = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const preselectedTailorId = location.state?.tailorId || null;
    const draft = useRef(loadDraft()).current;

    const [description, setDescription] = useState(draft?.description || ''); // free notes
    const [choices, setChoices] = useState(draft?.choices || { neck: '', sleeve: '', fit: '' });
    const [images, setImages] = useState(
        Array.isArray(draft?.images)
            ? draft.images.filter((img) => img?.url).map((img) => ({ url: img.url, preview: img.preview || img.url }))
            : []
    );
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

    const cameraInputRef = useRef(null);
    const galleryInputRef = useRef(null);

    const { fetchProfile, addresses, fetchAddresses, removeAddress } = useUserStore();

    const isMatchingTailor = (tailor, id) => {
        if (!id || !tailor) return false;
        const targetId = String(id).toLowerCase();
        const tailorDocId = String(tailor._id || '').toLowerCase();
        const userId = String(tailor.user?._id || tailor.user?.id || '').toLowerCase();
        return tailorDocId === targetId || userId === targetId;
    };

    useEffect(() => { setDraftReady(true); }, []);

    // Persist draft whenever form fields change (after hydrate)
    useEffect(() => {
        if (!draftReady) return;
        saveDraft({
            description,
            choices,
            selectedTailorId,
            selectedAddressId,
            images: images.map((img) => ({ url: img.url, preview: img.url || img.preview })),
            updatedAt: Date.now(),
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
                        const matched = fetchedTailors.find((t) => isMatchingTailor(t, wanted));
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
            const defaultAddr = addresses.find((a) => a.isDefault) || addresses[0];
            setSelectedAddressId(defaultAddr._id);
        }
    }, [addresses, selectedAddressId]);

    const uploadFile = async (file) => {
        const formData = new FormData();
        formData.append('image', file);
        formData.append('file', file);
        formData.append('folder', 'custom_designs');
        let res;
        try {
            res = await api.post('/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
        } catch (err) {
            console.warn('Protected /upload failed, trying /upload/public:', err);
            try {
                res = await api.post('/upload/public', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
            } catch (pubErr) {
                console.warn('Public upload failed, using base64 fallback:', pubErr);
                return readAsDataUrl(file);
            }
        }
        return extractUploadUrl(res) || readAsDataUrl(file);
    };

    const handleImageUpload = async (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = ''; // allow re-selecting the same file
        if (files.length === 0) return;
        if (images.length + files.length > MAX_IMAGES) {
            toast.error(`You can upload a maximum of ${MAX_IMAGES} images.`);
            return;
        }
        const accepted = files.filter((file) => {
            if (!file.type?.startsWith('image/')) { toast.error(`${file.name || 'File'} is not an image.`); return false; }
            if (file.size > MAX_FILE_MB * 1024 * 1024) { toast.error(`${file.name || 'Image'} exceeds ${MAX_FILE_MB}MB limit.`); return false; }
            return true;
        });
        if (accepted.length === 0) return;

        setIsUploading(true);
        try {
            const uploaded = [];
            for (const file of accepted) {
                try {
                    const url = await uploadFile(file);
                    uploaded.push({ url, preview: getImageUrl(url) || url });
                } catch (err) {
                    console.error('Upload error:', err);
                    toast.error(err.response?.data?.message || `Failed to upload ${file.name || 'image'}`);
                }
            }
            if (uploaded.length > 0) {
                setImages((prev) => {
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

    const removeImage = (indexToRemove) => {
        setImages((prev) => prev.filter((_, index) => index !== indexToRemove));
        setActiveImage((cur) => Math.max(0, cur >= indexToRemove ? cur - 1 : cur));
    };

    const finalDescription = buildDescription(choices, description);

    const handleSendRequest = async () => {
        if (!selectedTailorId) return toast.error('Please select a tailor.');
        if (images.length === 0) return toast.error('Please upload at least one design image.');
        if (!finalDescription.trim()) return toast.error('Pick a customization option or add a note for the tailor.');
        const deliveryAddress = addresses?.find((a) => a._id === selectedAddressId);
        if (!deliveryAddress) return toast.error('Please add and select a delivery address.');
        const validUrls = images.map((img) => img.url).filter(Boolean);
        if (validUrls.length === 0) return toast.error('Please upload at least one design image.');

        setIsSubmitting(true);
        try {
            const selectedTailorObj = tailors.find((t) => isMatchingTailor(t, selectedTailorId));
            const finalTailorIdToSend = selectedTailorObj?.user?._id || selectedTailorObj?._id || selectedTailorId;
            const res = await api.post('/custom-designs/request', {
                tailorId: finalTailorIdToSend,
                description: finalDescription,
                images: validUrls,
                deliveryAddress,
            });
            const createdDesign = res.data?.data;
            clearDraft();
            setDescription('');
            setChoices({ neck: '', sleeve: '', fit: '' });
            setImages([]);
            toast.success('Custom Design requested successfully!');
            navigate('/user/checkout/success', {
                state: {
                    orderId: createdDesign?._id,
                    orderNumber: createdDesign?.customDesignId || 'DES-REQ',
                    pendingAcceptance: true,
                    isCustomDesign: true,
                    isNewOrder: true,
                },
            });
        } catch (error) {
            console.error('Error sending request:', error);
            toast.error(error.response?.data?.message || 'Failed to send request.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const currentSelectedTailor = tailors.find((t) => isMatchingTailor(t, selectedTailorId));
    const hero = images[activeImage] || images[0];
    const canSend = !isSubmitting && !isUploading && selectedTailorId && images.length > 0 && finalDescription.trim();

    const uploadButtons = (
        <div className="flex gap-2">
            <label className="relative flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#6A2A8C] px-3 py-2.5 text-[14.5px] font-semibold text-white">
                {isUploading ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />} Camera
                <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onClick={(e) => { e.target.value = null; }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    onChange={handleImageUpload}
                    disabled={isUploading || isSubmitting || images.length >= MAX_IMAGES}
                />
            </label>
            <label className="relative flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2.5 text-[14.5px] font-semibold text-[#6A2A8C] ring-1 ring-[#D9C4E6]">
                {isUploading ? <Loader2 size={16} className="animate-spin" /> : <UploadCloud size={16} />} Gallery
                <input
                    ref={galleryInputRef}
                    type="file"
                    multiple
                    accept="image/*"
                    onClick={(e) => { e.target.value = null; }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    onChange={handleImageUpload}
                    disabled={isUploading || isSubmitting || images.length >= MAX_IMAGES}
                />
            </label>
        </div>
    );

    return (
        <div className="min-h-screen bg-white pb-28 font-sans text-[#1E1529]">
            {/* Header */}
            <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-[#F3ECF7] bg-white/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur">
                <button type="button" onClick={() => safeBack(navigate, '/user')} aria-label="Go back" className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#F5EEF9]">
                    <ArrowLeft size={21} />
                </button>
                <div className="min-w-0 flex-1">
                    <h1 className="truncate text-[18.5px] font-bold leading-tight">Customize Your Outfit</h1>
                    <p className="truncate text-[13px] text-gray-500">
                        Share your design, get a quote from the tailor{images.length > 0 || description ? ' · Draft saved' : ''}
                    </p>
                </div>
            </header>

            <div className="mx-auto max-w-xl space-y-5 px-4 pt-4">
                {/* Design hero */}
                <section className="rounded-2xl bg-white p-3.5 shadow-[0_6px_24px_-14px_rgba(74,26,99,0.35)] ring-1 ring-[#F0E6F6]">
                    <div className="flex gap-3.5">
                        <div className="relative h-[150px] w-[118px] shrink-0 overflow-hidden rounded-xl bg-[#F6F2F9]">
                            {hero ? (
                                <>
                                    <img
                                        src={getImageUrl(hero.preview || hero.url)}
                                        alt="Your design"
                                        className="h-full w-full object-cover"
                                        onError={(e) => { e.currentTarget.src = 'https://placehold.co/240x300/f3e9f9/6a2a8c?text=Design'; }}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => removeImage(activeImage)}
                                        aria-label="Remove photo"
                                        className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white"
                                    >
                                        <X size={14} />
                                    </button>
                                </>
                            ) : (
                                <div className="flex h-full flex-col items-center justify-center gap-1.5 px-2 text-center text-[#A77BBE]">
                                    <ImagePlus size={30} strokeWidth={1.6} />
                                    <span className="text-[12.5px] font-medium">Add your design photo</span>
                                </div>
                            )}
                        </div>
                        <div className="flex min-w-0 flex-1 flex-col">
                            <p className="text-[17.5px] font-bold leading-tight">Custom Outfit</p>
                            <p className="mt-0.5 flex items-center gap-1 text-[14px] font-semibold text-[#6A2A8C]">
                                <Sparkles size={13} /> Price: quote from tailor
                            </p>
                            <p className="mt-1.5 text-[13px] leading-snug text-gray-500">
                                Upload clear photos (front, back, details). Up to {MAX_IMAGES} images, {MAX_FILE_MB}MB each.
                            </p>
                            <div className="mt-auto pt-2">{uploadButtons}</div>
                        </div>
                    </div>

                    {images.length > 1 && (
                        <div className="no-scrollbar -mx-1 mt-3 flex gap-2 overflow-x-auto px-1">
                            {images.map((img, idx) => (
                                <button
                                    key={`${img.url}-${idx}`}
                                    type="button"
                                    onClick={() => setActiveImage(idx)}
                                    className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg ${idx === activeImage ? 'ring-2 ring-[#6A2A8C]' : 'ring-1 ring-[#E6DAEE]'}`}
                                >
                                    <img src={getImageUrl(img.preview || img.url)} alt={`Design ${idx + 1}`} className="h-full w-full object-cover" />
                                </button>
                            ))}
                        </div>
                    )}
                    {isUploading && (
                        <p className="mt-2 flex items-center gap-1.5 text-[13px] font-semibold text-[#6A2A8C]">
                            <Loader2 size={12} className="animate-spin" /> Uploading photo…
                        </p>
                    )}
                </section>

                {/* Tailor */}
                <section>
                    <SectionTitle
                        right={
                            <button type="button" onClick={() => navigate('/user/tailors')} className="flex items-center gap-0.5 text-[14px] font-semibold text-[#6A2A8C]">
                                {currentSelectedTailor ? 'Change' : 'All Tailors'} <ChevronRight size={14} />
                            </button>
                        }
                    >
                        Tailor
                    </SectionTitle>
                    {isLoadingTailors ? (
                        <div className="flex justify-center rounded-2xl p-4 ring-1 ring-[#F0E6F6]"><Loader2 size={22} className="animate-spin text-[#6A2A8C]" /></div>
                    ) : currentSelectedTailor ? (
                        <div className="flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-[#E3D0F0]">
                            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full ring-1 ring-[#F0E6F6]">
                                <SafeImage src={currentSelectedTailor.user?.profileImage} className="h-full w-full object-cover" />
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-[15.5px] font-bold">{currentSelectedTailor.shopName || 'Tailor Partner'}</p>
                                <p className="flex items-center gap-1 text-[13.5px] text-gray-500">
                                    <Star size={12} className="fill-amber-400 text-amber-400" /> {currentSelectedTailor.rating || 'New'}
                                </p>
                            </div>
                            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#6A2A8C] text-white"><Check size={14} strokeWidth={3} /></span>
                        </div>
                    ) : (
                        <button type="button" onClick={() => navigate('/user/tailors')} className="w-full rounded-2xl border border-dashed border-[#D9C4E6] p-4 text-[14.5px] font-semibold text-[#6A2A8C]">
                            Choose a tailor
                        </button>
                    )}
                </section>

                {/* Customization options */}
                <section>
                    <SectionTitle>Customization Options</SectionTitle>
                    <div className="divide-y divide-[#F3ECF7] overflow-hidden rounded-2xl bg-white ring-1 ring-[#F0E6F6]">
                        {Object.entries(OPTIONS).map(([key, opt]) => (
                            <button
                                key={key}
                                type="button"
                                onClick={() => setOptionSheet(key)}
                                className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-[#FBF7FD]"
                            >
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3E9F9] text-[#6A2A8C]"><opt.icon size={18} /></span>
                                <span className="flex-1 text-[15.5px] font-semibold">{opt.label}</span>
                                <span className={`text-[14.5px] ${choices[key] ? 'font-semibold text-[#6A2A8C]' : 'text-gray-400'}`}>{choices[key] || 'Select'}</span>
                                <ChevronRight size={17} className="text-gray-400" />
                            </button>
                        ))}
                        <div className="px-4 py-3.5">
                            <div className="mb-2 flex items-center gap-3">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3E9F9] text-[#6A2A8C]"><NotebookPen size={18} /></span>
                                <span className="text-[15.5px] font-semibold">Add Notes</span>
                            </div>
                            <textarea
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                rows={3}
                                placeholder="e.g. Add lining, keep loose fit, fabric should be silk…"
                                className="w-full resize-none rounded-2xl border border-transparent bg-[#F6F2F9] px-4 py-3 text-[15.5px] outline-none placeholder:text-[#A79BB2] focus:border-[#6A2A8C] focus:bg-white focus:ring-4 focus:ring-[#6A2A8C]/10"
                            />
                        </div>
                    </div>
                </section>

                {/* Address */}
                <section>
                    <SectionTitle
                        right={!isAddingAddress && (
                            <button type="button" onClick={() => setIsAddingAddress(true)} className="flex items-center gap-1 text-[14px] font-semibold text-[#6A2A8C]">
                                <Plus size={14} /> Add New
                            </button>
                        )}
                    >
                        Pickup &amp; Delivery Address
                    </SectionTitle>
                    {isAddingAddress ? (
                        <AddressForm
                            onCancel={() => setIsAddingAddress(false)}
                            onSuccess={() => { setIsAddingAddress(false); fetchAddresses(); }}
                        />
                    ) : (
                        <div className="space-y-2.5">
                            {addresses?.map((addr) => {
                                const on = selectedAddressId === addr._id;
                                return (
                                    <div
                                        key={addr._id}
                                        role="button"
                                        tabIndex={0}
                                        onClick={() => setSelectedAddressId(addr._id)}
                                        onKeyDown={(e) => { if (e.key === 'Enter') setSelectedAddressId(addr._id); }}
                                        className={`relative flex cursor-pointer gap-3 rounded-2xl p-3.5 transition-all ${on ? 'bg-[#FBF7FD] ring-2 ring-[#6A2A8C]' : 'bg-white ring-1 ring-[#F0E6F6]'}`}
                                    >
                                        <MapPin size={18} className={`mt-0.5 shrink-0 ${on ? 'text-[#6A2A8C]' : 'text-gray-400'}`} />
                                        <div className="min-w-0 flex-1 pr-7">
                                            <p className="text-[15px] font-semibold">
                                                {addr.receiverName}
                                                <span className="ml-2 rounded bg-[#F3E9F9] px-1.5 py-0.5 text-[11.5px] font-semibold uppercase text-[#6A2A8C]">{addr.type}</span>
                                            </p>
                                            <p className="mt-0.5 text-[13.5px] leading-snug text-gray-500">{addr.street}, {addr.city}, {addr.state} - {addr.zipCode}</p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={async (e) => {
                                                e.stopPropagation();
                                                if (!window.confirm('Delete this address?')) return;
                                                try {
                                                    await removeAddress(addr._id);
                                                    toast.success('Address deleted');
                                                    if (on) setSelectedAddressId(null);
                                                } catch {
                                                    toast.error('Failed to delete address');
                                                }
                                            }}
                                            className="absolute right-3 top-3 rounded-md p-1 text-gray-400 hover:text-red-500"
                                            title="Delete address"
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                );
                            })}
                            {(!addresses || addresses.length === 0) && (
                                <button type="button" onClick={() => setIsAddingAddress(true)} className="w-full rounded-2xl border border-dashed border-[#D9C4E6] p-4 text-[14.5px] font-semibold text-[#6A2A8C]">
                                    Add a delivery address
                                </button>
                            )}
                        </div>
                    )}
                </section>
            </div>

            {/* Bottom action */}
            <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#F0E6F6] bg-white/95 backdrop-blur">
                <div className="mx-auto max-w-xl px-4 pb-[max(env(safe-area-inset-bottom),14px)] pt-3">
                    <button
                        type="button"
                        onClick={handleSendRequest}
                        disabled={!canSend}
                        className="flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#6A2A8C] text-[16.5px] font-semibold text-white shadow-[0_10px_20px_-10px_rgba(106,42,140,0.7)] transition-all active:scale-[0.99] disabled:opacity-45 disabled:shadow-none"
                    >
                        {isSubmitting ? <Loader2 size={18} className="animate-spin" /> : 'Send Request'}
                    </button>
                    {!canSend && !isSubmitting && (
                        <p className="mt-1.5 text-center text-[12.5px] text-gray-400">
                            {images.length === 0 ? 'Add a design photo' : !finalDescription.trim() ? 'Pick an option or add a note' : !selectedTailorId ? 'Choose a tailor' : ''}
                        </p>
                    )}
                </div>
            </div>

            {/* Option picker */}
            <Sheet
                open={Boolean(optionSheet)}
                onClose={() => setOptionSheet(null)}
                icon={optionSheet ? OPTIONS[optionSheet].icon : undefined}
                title={optionSheet ? OPTIONS[optionSheet].label : ''}
                subtitle="Choose what you'd like — the tailor will confirm"
            >
                {optionSheet && (
                    <div className="grid grid-cols-2 gap-2">
                        {OPTIONS[optionSheet].choices.map((c) => {
                            const on = choices[optionSheet] === c;
                            return (
                                <button
                                    key={c}
                                    type="button"
                                    onClick={() => { setChoices((s) => ({ ...s, [optionSheet]: on ? '' : c })); setOptionSheet(null); }}
                                    className={`flex items-center justify-between rounded-2xl px-3.5 py-3 text-left text-[15px] font-semibold ${on ? 'bg-[#F3E9F9] text-[#6A2A8C] ring-2 ring-[#6A2A8C]' : 'bg-[#F6F2F9] text-[#2E2238]'}`}
                                >
                                    {c}
                                    {on && <Check size={16} />}
                                </button>
                            );
                        })}
                    </div>
                )}
            </Sheet>
        </div>
    );
};

export default CustomDesignForm;
