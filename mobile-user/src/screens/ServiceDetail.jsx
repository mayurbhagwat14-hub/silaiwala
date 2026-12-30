// Port of modules/customer/pages/ServiceDetail.jsx — logic copied from the web file (see scripts in MEMORY), JSX re-built natively.
import React, { useState, useEffect, useRef } from 'react';
import { Linking } from 'react-native';
import { ArrowLeft, ChevronDown, ChevronUp, ChevronRight, Clock, ShoppingBag, CheckCircle2, Scissors, X, Upload, Shirt, SlidersHorizontal, Eye, Pencil, Maximize2, ClipboardList } from 'lucide-react-native';
import { useParams, useNavigate, useLocation } from '../lib/nav';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireAuth } from '../hooks/useRequireAuth';
import toast from '../lib/toast';
import api from '../lib/api';
import { sessionStore } from '../lib/storage';
import { pickImage, fileToDataUrl } from '../lib/files';
import useCheckoutStore from '../store/checkoutStore';
import useCartStore from '../store/cartStore';
import useMeasurementStore from '../store/measurementStore';
import useLocationStore from '../store/locationStore';
import useAddressStore from '../store/userStore';
import { calculateDistance } from '../utils/distance';
import { getImageUrl } from '../utils/imageUrl';
import { sanitizeMeasurementFields } from '../utils/measurementFields';
import Screen from '../components/common/Screen';
import OrderFlowStepper from '../components/customer/OrderFlowStepper';
import SafeImg from '../components/common/SafeImg';
import { cn } from '../lib/cn';
import { safeBack } from '../utils/navigation';
import { getPendingEmbroidery, clearPendingEmbroidery } from '../utils/pendingEmbroidery';
import DeliverySelector from '../components/customer/service-detail/DeliverySelector';
import MeasurementSelector from '../components/customer/service-detail/MeasurementSelector';
import MeasurementSchedulePicker, { formatYYYYMMDD } from '../components/customer/checkout/MeasurementSchedulePicker';
import FabricSelector from '../components/customer/service-detail/FabricSelector';
import CustomizationSelector from '../components/customer/service-detail/CustomizationSelector';
import StyleAddonModal from '../components/customer/service-detail/StyleAddonModal';
import Spin from '../components/ui/Spin';
import { Box, Txt, Btn, Img, I, Scroll } from '../components/ui/primitives';

const IMG_FALLBACK = 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?w=800';

const ServiceDetail = () => {
    // section offsets for scrollIntoView equivalents
    const scrollRef = useRef(null);
    const sectionY = useRef({});
    const scrollToSection = (name) => {
        const y = sectionY.current[name];
        if (scrollRef.current && y != null) scrollRef.current.scrollTo({ y: Math.max(0, y - 12), animated: true });
    };
    const onSectionLayout = (name) => (e) => { sectionY.current[name] = e.nativeEvent.layout.y; };

    const bottomInset = useSafeAreaInsets().bottom;
    const { id } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { 
        initializeCheckout, 
        addServiceItem,
        selectServiceIntoBasket,
        serviceItems,
        removeServiceItem,
        updateServiceItem,
        setBuyNowMode,
        serviceDetails: storedDetails 
    } = useCheckoutStore(state => state);
    const cartItems = useCartStore(state => state.items);
    const addMeasurement = useMeasurementStore(state => state.addMeasurement);
    const { requireAuth } = useRequireAuth();

    const [isLoading, setIsLoading] = useState(true);
    const [serviceData, setServiceData] = useState(null);
    const [preSelectedTailor, setPreSelectedTailor] = useState(null);
    const [storeHydrated, setStoreHydrated] = useState(
        () => useCheckoutStore.persist?.hasHydrated?.() ?? true
    );
    const [activeBasketIndex, setActiveBasketIndex] = useState(
        typeof location.state?.editBasketIndex === 'number' ? location.state.editBasketIndex : null
    );

    // Only restore draft if explicitly editing a basket item or navigating back with restoredState
    const isExplicitBasketRestore = Boolean(
        location.state?.restoreBasketItem ||
        typeof location.state?.editBasketIndex === 'number' ||
        location.state?.restoredState
    );
    const getSavedDraft = () => {
        if (!id || !isExplicitBasketRestore) return {};
        try {
            const saved = sessionStore.getItem(`service_draft_${id}`);
            return saved ? JSON.parse(saved) : {};
        } catch (e) {
            return {};
        }
    };
    const savedDraft = getSavedDraft();
    const restored = location.state?.restoredState || (Object.keys(savedDraft).length > 0 ? savedDraft : {});
    const editBasketIndex =
        activeBasketIndex != null
            ? activeBasketIndex
            : (typeof location.state?.editBasketIndex === 'number' ? location.state.editBasketIndex : null);
    const restoreBasketItem = location.state?.restoreBasketItem || null;

    // Wait for zustand persist so basket items don't "disappear" on first paint
    useEffect(() => {
        const persistApi = useCheckoutStore.persist;
        if (!persistApi?.onFinishHydration) {
            setStoreHydrated(true);
            return undefined;
        }
        if (persistApi.hasHydrated?.()) {
            setStoreHydrated(true);
            return undefined;
        }
        const unsub = persistApi.onFinishHydration(() => setStoreHydrated(true));
        return unsub;
    }, []);

    // Arriving to edit a specific item from basket
    useEffect(() => {
        if (typeof location.state?.editBasketIndex === 'number') {
            setActiveBasketIndex(location.state.editBasketIndex);
        }
    }, [location.state?.editBasketIndex]);

    // Clean up any stale unconfirmed pending items or duplicate items from previous visits
    useEffect(() => {
        if (!storeHydrated) return;
        const currentItems = useCheckoutStore.getState().serviceItems;
        const seen = new Set();
        const deduplicated = [];
        let hadDuplicates = false;
        for (const it of currentItems) {
            const sid = String(it.serviceDetails?._id || it.serviceDetails?.id || '');
            if (it.configuration?.pending) {
                hadDuplicates = true;
                continue;
            }
            if (sid && seen.has(sid)) {
                hadDuplicates = true;
                continue; // Deduplicate accidental double adds
            }
            if (sid) seen.add(sid);
            deduplicated.push(it);
        }
        if (hadDuplicates) {
            useCheckoutStore.setState({ serviceItems: deduplicated });
        }
    }, [storeHydrated]);

    const [currentStep, setCurrentStep] = useState(restored.currentStep || 'fabric'); // fabric -> details -> review

    const [deliveryType, setDeliveryType] = useState(
        restoreBasketItem?.configuration?.deliveryType || restored.deliveryType || 'standard'
    );
    const [measurementType, setMeasurementType] = useState(
        restoreBasketItem?.configuration?.measurements?.type || restored.measurementType || null
    );
    const [selectedStyle, setSelectedStyle] = useState(
        restoreBasketItem?.configuration?.selectedStyle || restored.selectedStyle || null
    );
    const [isTailorAtHome, setIsTailorAtHome] = useState(
        restoreBasketItem?.configuration?.isTailorAtHome || restored.isTailorAtHome || false
    );
    const [measurementSchedule, setMeasurementSchedule] = useState(() => ({
        scheduledDate: restoreBasketItem?.configuration?.scheduledDate || restored.measurementSchedule?.scheduledDate || restored.scheduledDate || '',
        scheduledTimeSlot: restoreBasketItem?.configuration?.scheduledTimeSlot || restored.measurementSchedule?.scheduledTimeSlot || restored.scheduledTimeSlot || 'ASAP',
        scheduledTime: restoreBasketItem?.configuration?.scheduledTime || restored.measurementSchedule?.scheduledTime || restored.scheduledTime || null,
        isAsap: restoreBasketItem?.configuration?.isAsap ?? (restored.measurementSchedule?.isAsap ?? (restored.isAsap ?? true)),
    }));
    const [selectedAddons, setSelectedAddons] = useState(
        restoreBasketItem?.configuration?.addons || restored.selectedAddons || []
    );
    const [selectedCustomizations, setSelectedCustomizations] = useState(
        restoreBasketItem?.configuration?.customizations || restored.selectedCustomizations || {}
    );
    const [catalogCustomizations, setCatalogCustomizations] = useState([]);
    const [isUploadingCustomStyle, setIsUploadingCustomStyle] = useState(false);

    const handleCustomStyleUpload = async () => {
        if (isUploadingCustomStyle) return;
        const file = await pickImage({ base64: true });
        if (!file) return;

        setIsUploadingCustomStyle(true);
        try {
            const formData = new FormData();
            formData.append('file', file);
            formData.append('image', file);

            let imageUrl = null;

            // 1. Try protected /upload endpoint
            try {
                const res = await api.post('/upload', formData, {
                    headers: { 'Content-Type': 'multipart/form-data' }
                });
                if (res.data?.success && res.data?.data) {
                    imageUrl = res.data.data;
                }
            } catch (authErr) {
                console.warn('Protected /upload failed, attempting public upload:', authErr);
                // 2. Try public upload endpoint as fallback
                try {
                    const pubRes = await api.post('/upload/public', formData, {
                        headers: { 'Content-Type': 'multipart/form-data' }
                    });
                    if (pubRes.data?.success && pubRes.data?.data) {
                        imageUrl = pubRes.data.data;
                    }
                } catch (pubErr) {
                    console.warn('Public upload endpoint failed:', pubErr);
                }
            }

            // 3. Ultimate Fallback: Base64 FileReader Data URL
            if (!imageUrl) {
                imageUrl = fileToDataUrl(file);
            }

            if (imageUrl) {
                setSelectedStyle({
                    name: 'Custom Reference Design',
                    image: imageUrl,
                    isCustom: true,
                    description: 'Customer uploaded reference design photo'
                });
                Promise.resolve({ toast }).then(({ toast }) => {
                    toast.success('Style reference photo uploaded!');
                });
            } else {
                Promise.resolve({ toast }).then(({ toast }) => {
                    toast.error('Failed to upload style photo.');
                });
            }
        } catch (err) {
            console.error('Failed to upload custom style image:', err);
            Promise.resolve({ toast }).then(({ toast }) => {
                toast.error('Upload failed. Please try again.');
            });
        } finally {
            setIsUploadingCustomStyle(false);
        }
    };
    const [isAddonModalOpen, setIsAddonModalOpen] = useState(false);
    const [fabricSource, setFabricSource] = useState(
        restoreBasketItem?.configuration?.fabricSource || restored.fabricSource || location.state?.fabricSource || 'customer'
    );
    const [selectedFabric, setSelectedFabric] = useState(
        restoreBasketItem?.configuration?.selectedFabric || restored.selectedFabric || location.state?.selectedFabric || null
    );
    const [selectedSavedProfile, setSelectedSavedProfile] = useState(restored.selectedSavedProfile || null);
    const [measurements, setMeasurements] = useState(
        restoreBasketItem?.configuration?.measurements || restored.measurements || null
    );
    const [visitSettings, setVisitSettings] = useState({ baseFee: 150, perKmFee: 20, freeKm: 3 });
    const [gstPercentage, setGstPercentage] = useState(5);
    const [platformFeePercentage, setPlatformFeePercentage] = useState(5);
    const { addresses, selectedAddressId } = useAddressStore(state => state);
    const selectedAddress = addresses.find(a => a._id === selectedAddressId);
    const storeCoords = useLocationStore(state => state.coordinates);
    const userCoords = selectedAddress?.location?.coordinates ? 
        { lat: selectedAddress.location.coordinates[1], lng: selectedAddress.location.coordinates[0] } : 
        storeCoords;
    const [roadDistanceKm, setRoadDistanceKm] = useState(null);
    const [isCalculatingDistance, setIsCalculatingDistance] = useState(false);

    const [showPriceBreakdown, setShowPriceBreakdown] = useState(false);
    const [formEpoch, setFormEpoch] = useState(0);

    /** Restore fabric/style/measurements UI from a basket row (1st vs 2nd garment). */
    const applyBasketItemToForm = (item) => {
        if (!item?.configuration) return;
        const cfg = item.configuration;
        const m = cfg.measurements || {};

        setDeliveryType(cfg.deliveryType || 'standard');
        setFabricSource(cfg.fabricSource || 'customer');
        setSelectedFabric(cfg.selectedFabric || null);
        setSelectedStyle(cfg.selectedStyle || null);
        setSelectedAddons(Array.isArray(cfg.addons) ? cfg.addons : []);
        setSelectedCustomizations(cfg.customizations || {});
        setIsTailorAtHome(!!cfg.isTailorAtHome || m?.type === 'home');
        if (cfg.scheduledDate || cfg.scheduledTimeSlot || cfg.measurementSchedule) {
            setMeasurementSchedule({
                scheduledDate: cfg.scheduledDate || cfg.measurementSchedule?.scheduledDate || '',
                scheduledTimeSlot: cfg.scheduledTimeSlot || cfg.measurementSchedule?.scheduledTimeSlot || 'ASAP',
                scheduledTime: cfg.scheduledTime || cfg.measurementSchedule?.scheduledTime || null,
                isAsap: cfg.isAsap ?? (cfg.measurementSchedule?.isAsap ?? true),
            });
        }
        setSelectedSavedProfile(null);

        if (!m || Object.keys(m).length === 0 || cfg.pending) {
            setMeasurementType(null);
            setMeasurements(null);
            setFormEpoch((e) => e + 1);
            return;
        }

        if (m.type === 'home') {
            setMeasurementType('home');
            setMeasurements({ type: 'home' });
        } else if (m.type === 'sample') {
            setMeasurementType('sample');
            setMeasurements({ ...m, type: 'sample' });
        } else if (m.type === 'slip' || m.slipImage || m.image) {
            setMeasurementType('upload');
            setMeasurements({
                type: 'slip',
                slipImage: m.slipImage || m.image || m.url || m.slipUrl || '',
                notes: m.notes || '',
                ...(m.sampleGarment ? { sampleGarment: true } : {}),
            });
        } else if (m.type === 'saved') {
            setMeasurementType('saved');
            setMeasurements({ ...m, type: 'saved' });
        } else {
            const { type, notes, sampleGarment, slipImage, isConfirmed, data, ...dims } = m;
            const dimSource = data && typeof data === 'object' ? data : dims;
            // Open self form so saved chest/waist/etc. are visible for this basket item
            setMeasurementType('new');
            setMeasurements({
                type: 'self',
                isConfirmed: true,
                data: { ...dimSource, notes: notes || dimSource.notes || '' },
                notes: notes || dimSource.notes || '',
                ...(sampleGarment ? { sampleGarment: true } : {}),
                ...(slipImage ? { slipImage } : {}),
            });
        }
        setFormEpoch((e) => e + 1);
    };

    // Basket item click / navigation → show that garment's saved measurements
    useEffect(() => {
        const item = location.state?.restoreBasketItem;
        const idx = location.state?.editBasketIndex;
        if (!item || typeof idx !== 'number') return;
        setActiveBasketIndex(idx);
        applyBasketItemToForm(item);
        requestAnimationFrame(() => {
            scrollToSection('measurement-section');
        });
    }, [id, location.state?.editBasketIndex, location.state?.restoreBasketItem?.basketId]);

    // Save draft state to sessionStore so page refresh retains all inputs & confirmations
    useEffect(() => {
        if (!id) return;
        try {
            const draft = {
                deliveryType,
                measurementType,
                selectedStyle,
                isTailorAtHome,
                measurementSchedule,
                selectedAddons,
                selectedCustomizations,
                fabricSource,
                selectedFabric,
                selectedSavedProfile,
                measurements,
                currentStep
            };
            sessionStore.setItem(`service_draft_${id}`, JSON.stringify(draft));
        } catch (e) {
            console.error("Failed to save service draft:", e);
        }
    }, [id, deliveryType, measurementType, selectedStyle, isTailorAtHome, measurementSchedule, selectedAddons, selectedCustomizations, fabricSource, selectedFabric, selectedSavedProfile, measurements, currentStep]);

    // Sticky booking bar is always visible (was previously scroll-to-bottom only,
    // which hid "Add Another" / "Book Now" for most users).
    const showFooter = true;

    useEffect(() => {
        let isMounted = true;
        
        const fetchData = async () => {
            setIsLoading(true);
            try {
                const targetTailorId = location.state?.tailorId || null;
                const results = await Promise.allSettled([
                    api.get(`/services/${id}`),
                    targetTailorId ? api.get(`/tailors/${targetTailorId}`) : Promise.resolve(null)
                ]);

                if (!isMounted) return;

                if (results[0].status === 'fulfilled') {
                    const service = results[0].value?.data?.data;
                    if (service) {
                        setServiceData(service);
                        // Default to the service's own tailor
                        if (service.tailor) {
                            setPreSelectedTailor(service.tailor);
                        }
                    }
                }
                if (results[1]?.status === 'fulfilled' && results[1].value?.data?.data) {
                    setPreSelectedTailor(results[1].value.data.data);
                }
                
                if (location.state?.selectedFabric) {
                    setFabricSource('platform');
                    setSelectedFabric(location.state.selectedFabric);
                }

                // Fetch global settings and customization catalog
                const [settingsRes, addonsRes] = await Promise.all([
                    api.get('/cms/settings'),
                    api.get('/style-addons?isActive=true')
                ]);
                
                if (!isMounted) return;

                if (addonsRes.data?.success) {
                    setCatalogCustomizations(addonsRes.data.data || []);
                }
                
                if (settingsRes.data?.success) {
                    if (settingsRes.data.data?.visitFee) {
                        setVisitSettings(settingsRes.data.data.visitFee);
                    }
                    if (settingsRes.data.data?.pricing?.gstPercentage !== undefined) {
                        setGstPercentage(settingsRes.data.data.pricing.gstPercentage);
                    }
                    if (settingsRes.data.data?.walletConfig?.platformFeePercentage !== undefined) {
                        setPlatformFeePercentage(settingsRes.data.data.walletConfig.platformFeePercentage);
                    }
                }

                // Also fetch addresses so we can resolve selectedAddressId
                useAddressStore.getState().fetchAddresses();
            } catch (error) {
                if (isMounted) console.error('Failed to fetch service/tailor detail:', error);
            } finally {
                if (isMounted) setIsLoading(false);
            }
        };
        fetchData();
        
        return () => {
            isMounted = false;
        };
    }, [id, location.state]);

    // Lock tailor as soon as we know it while basket is active
    useEffect(() => {
        if (!serviceItems.length) return;
        useCheckoutStore.getState().ensureLockedTailor({
            tailorId:
                preSelectedTailor?._id ||
                preSelectedTailor?.id ||
                serviceItems[0]?.serviceDetails?.tailorId ||
                (typeof serviceData?.tailor === 'object'
                    ? serviceData.tailor?._id || serviceData.tailor?.id
                    : serviceData?.tailor),
            tailorName:
                preSelectedTailor?.shopName ||
                serviceItems[0]?.serviceDetails?.tailorName ||
                serviceData?.tailor?.shopName ||
                'Tailor Partner',
        });
    }, [serviceItems.length, preSelectedTailor, serviceData]);

    const isAlteration = serviceData?.category?.name?.toLowerCase().includes('alteration') || serviceData?.tags?.some(t => t.toLowerCase().includes('alteration'));

    useEffect(() => {
        if (isAlteration) {
            setFabricSource('customer');
            setMeasurementType('sample');
            setMeasurements({ type: 'sample', notes: 'Partner will pickup garment for alteration' });
        }
    }, [isAlteration]);

    // Live bill from the SAME backend calculation the payment page uses (/orders/price-summary),
    // so the amount shown here always equals what checkout charges (delivery & visit fee depend on
    // the address distance, which only the server knows). Local maths is only a fallback.
    // Designs picked on the Embroidery Hub: add them to this (new) service once
    useEffect(() => {
        if (!serviceData || restoreBasketItem || typeof editBasketIndex === 'number') return;
        const pending = getPendingEmbroidery();
        if (!pending.length) return;
        clearPendingEmbroidery();
        setSelectedAddons(prev => [...prev, ...pending.filter(p => !prev.some(a => (a._id || a.id) === p._id))]);
        toast.success(`${pending.length} embroidery design${pending.length > 1 ? 's' : ''} added to this outfit`);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [serviceData]);
    const [serverPricing, setServerPricing] = useState(null);
    useEffect(() => {
        if (!serviceData) return undefined;
        let alive = true;
        const timer = setTimeout(async () => {
            const sid = String(serviceData._id || serviceData.id || id);
            const idx = editBasketIndex != null && editBasketIndex >= 0
                ? editBasketIndex
                : serviceItems.findIndex((row) => String(row.serviceDetails?._id || row.serviceDetails?.id || '') === sid);
            const others = idx >= 0 ? serviceItems.filter((_, i) => i !== idx) : serviceItems;
            const tailorRef = preSelectedTailor?._id || preSelectedTailor?.id ||
                (typeof serviceData.tailor === 'object' ? serviceData.tailor?._id : serviceData.tailor) || null;
            const current = {
                serviceDetails: {
                    _id: sid,
                    id: sid,
                    tailorId: tailorRef,
                    tailorCoordinates: preSelectedTailor?.location?.coordinates || serviceData?.tailor?.location?.coordinates || null,
                },
                configuration: {
                    deliveryType,
                    fabricSource,
                    selectedFabric: fabricSource === 'platform' && selectedFabric
                        ? { _id: selectedFabric._id || selectedFabric.id, price: selectedFabric.price || 0 }
                        : null,
                    isTailorAtHome,
                    addons: (selectedAddons || []).map((a) => ({ _id: a._id || a.id, price: Number(a.price) || 0 })),
                    customizations: selectedCustomizations,
                },
                pricing: {},
            };
            try {
                const res = await api.post('/orders/price-summary', {
                    items: [...others, current],
                    deliveryAddress: selectedAddress,
                    isCartCheckout: false,
                });
                if (alive && res.data?.success) setServerPricing(res.data.data);
            } catch (_) {
                if (alive) setServerPricing(null); // guest / offline -> local estimate
            }
        }, 400);
        return () => {
            alive = false;
            clearTimeout(timer);
        };
    }, [serviceData, deliveryType, fabricSource, selectedFabric, selectedAddons, selectedCustomizations, isTailorAtHome, serviceItems, editBasketIndex, selectedAddress, preSelectedTailor, id]);

    useEffect(() => {
        let isMounted = true;
        
        const fetchRoadDistance = async () => {
            if (!preSelectedTailor || !userCoords || !isTailorAtHome) return;
            
            try {
                setIsCalculatingDistance(true);
                const [tLng, tLat] = preSelectedTailor.location.coordinates;
                let finalULat = userCoords.lat;
                let finalULng = userCoords.lng;

                // If an address is selected but it had no saved coordinates, let's geocode it on the fly via backend
                if (selectedAddress && (!selectedAddress.location?.coordinates || selectedAddress.location.coordinates.length < 2)) {
                    const addressString = `${selectedAddress.street || ''}, ${selectedAddress.city || ''}, ${selectedAddress.state || ''}, ${selectedAddress.zipCode || ''}`;
                    try {
                        const geoRes = await api.get('/distance/forward-geocode', { params: { address: addressString } });
                        if (geoRes.data?.success && geoRes.data?.data) {
                            finalULat = geoRes.data.data.lat;
                            finalULng = geoRes.data.data.lng;
                        }
                    } catch (geoErr) {
                        console.error("Backend forward geocoding failed", geoErr);
                    }
                }
                
                const res = await api.post('/distance/calculate', {
                    origin: [tLat, tLng],
                    destination: [finalULat, finalULng]
                });
                
                if (res.data?.success && isMounted) {
                    setRoadDistanceKm(res.data.data.distance);
                }
            } catch (err) {
                console.error("Failed to fetch road distance:", err);
            } finally {
                if (isMounted) setIsCalculatingDistance(false);
            }
        };

        fetchRoadDistance();
        
        return () => { isMounted = false; };
    }, [preSelectedTailor, userCoords?.lat, userCoords?.lng, selectedAddress?._id, isTailorAtHome]);

    if (isLoading) {
        return (
            <Screen className="bg-white">
                <Box className="z-50 bg-white/80 px-5 py-3 border-b border-gray-100 flex items-center justify-between">
                    <Box className="flex items-center gap-3">
                        <Box className="w-8 h-8 bg-gray-200 rounded-full" />
                        <Box>
                            <Box className="w-32 h-4 bg-gray-200 rounded mb-1" />
                            <Box className="w-20 h-2 bg-gray-200 rounded" />
                        </Box>
                    </Box>
                </Box>
                <Box className="px-4 mt-6 space-y-6">
                    <Box className="flex justify-between px-4 mb-8">
                        {[1, 2, 3].map((i) => (
                            <Box key={i} className="flex flex-col items-center gap-2">
                                <Box className="w-8 h-8 bg-gray-200 rounded-full" />
                                <Box className="w-12 h-2 bg-gray-200 rounded" />
                            </Box>
                        ))}
                    </Box>
                    {[1, 2].map((i) => (
                        <Box key={i} className="bg-white p-4 rounded-2xl border border-gray-100 flex gap-4">
                            <Box className="w-16 h-16 bg-gray-200 rounded-xl shrink-0" />
                            <Box className="flex-1 space-y-2 py-1">
                                <Box className="w-3/4 h-4 bg-gray-200 rounded" />
                                <Box className="w-1/2 h-3 bg-gray-200 rounded" />
                                <Box className="w-1/4 h-3 bg-gray-200 rounded mt-2" />
                            </Box>
                        </Box>
                    ))}
                    <Box className="bg-white p-5 rounded-2xl border border-gray-100 mt-6">
                        <Box className="w-1/3 h-4 bg-gray-200 rounded mb-4" />
                        <Box className="space-y-3">
                            <Box className="w-full h-12 bg-gray-100 rounded-xl" />
                            <Box className="w-full h-12 bg-gray-100 rounded-xl" />
                            <Box className="w-full h-12 bg-gray-100 rounded-xl" />
                        </Box>
                    </Box>
                </Box>
            </Screen>
        );
    }

    if (!serviceData) {
        return (
            <Screen className="bg-white">
                <Box className="flex-1 flex flex-col items-center justify-center p-6 text-center">
                    <Txt className="text-xl font-bold text-gray-900">Service Not Found</Txt>
                    <Btn onPress={() => navigate(-1)} className="mt-4 text-primary font-bold underline">Go Back</Btn>
                </Box>
            </Screen>
        );
    }

    // Pricing Logic
    const basePrice = serviceData.basePrice || 0;
    
    const deliveryPrice = deliveryType === 'express' ? 150 : (deliveryType === 'premium' ? 350 : 0);
    const fabricPrice = (fabricSource === 'platform' && selectedFabric) ? selectedFabric.price : 0;
    const addonsPrice = selectedAddons.reduce((sum, a) => sum + a.price, 0);
    const customizationsPrice = Object.values(selectedCustomizations || {}).reduce((sum, item) => {
        if (item && item.enabled && item.price) {
            return sum + (Number(item.price) || 0);
        }
        return sum;
    }, 0);
    
    const calculateVisitPrice = () => {
        if (!isTailorAtHome) return 0;
        if (!preSelectedTailor || !userCoords) return visitSettings.baseFee;

        // Use road distance if available, else fallback to Haversine
        let distance = roadDistanceKm;
        
        if (distance === null) {
            try {
                const [tLng, tLat] = preSelectedTailor.location.coordinates;
                distance = calculateDistance(userCoords.lat, userCoords.lng, tLat, tLng);
            } catch (err) {
                return visitSettings.baseFee;
            }
        }
        
        if (distance <= visitSettings.freeKm) return visitSettings.baseFee || 99;
        
        const calculated = Math.round((visitSettings.baseFee || 99) + (distance - visitSettings.freeKm) * (visitSettings.perKmFee || 8));
        const maxFee = visitSettings.maxFee || 299;
        return Math.min(calculated, maxFee);
    };

    const tailorAtHomePrice = calculateVisitPrice();

    // Check if this service is already present in the basket
    const existingIndex = serviceItems.findIndex((row) => {
        const sid = String(row.serviceDetails?._id || row.serviceDetails?.id || '');
        return sid === String(serviceData?._id || id);
    });

    // Active item index in basket
    const activeIndex = editBasketIndex != null && editBasketIndex >= 0
        ? editBasketIndex
        : existingIndex;

    // Other items in basket (excluding current item being edited/viewed)
    const otherBasketItems = activeIndex >= 0
        ? serviceItems.filter((_, idx) => idx !== activeIndex)
        : serviceItems;

    // Check if another basket item already covers the Home Visit fee for this order
    const isVisitCoveredInOrder = otherBasketItems.some(
        i => i.configuration?.isTailorAtHome || i.isTailorAtHome || (Number(i.pricing?.tailorAtHome) > 0)
    );
    const activeItemVisitFee = (isTailorAtHome && !isVisitCoveredInOrder) ? tailorAtHomePrice : 0;
    
    // Match backend calculation: Platform fee on base + addons + customizations
    const platformFee = Math.round((basePrice + addonsPrice + customizationsPrice) * (platformFeePercentage / 100));
    const taxableAmount = basePrice + addonsPrice + customizationsPrice + fabricPrice + activeItemVisitFee + platformFee;
    const taxes = Math.round(taxableAmount * (gstPercentage / 100));
    
    // Delivery fee is outside GST calculation on backend
    // Current Total for active service configuration
    const currentTotal = taxableAmount + taxes + deliveryPrice;

    // Accurately compute order totals matching backend checkoutPricing.js exactly:
    const otherBase = otherBasketItems.reduce((sum, item) => sum + (Number(item.pricing?.base) || 0), 0);
    const otherAddons = otherBasketItems.reduce((sum, item) => sum + (Number(item.pricing?.addons) || 0), 0);
    const otherCustomizations = otherBasketItems.reduce((sum, item) => sum + (Number(item.pricing?.customizations) || 0), 0);
    const otherFabric = otherBasketItems.reduce((sum, item) => sum + (Number(item.pricing?.fabric) || 0), 0);
    const otherBasketTotal = otherBasketItems.reduce((sum, item) => {
        const itemTotal = Number(item.pricing?.total) || Number(item.totalPrice) || 
            ((Number(item.pricing?.base) || 0) + (Number(item.pricing?.addons) || 0) + (Number(item.pricing?.customizations) || 0) + (Number(item.pricing?.fabric) || 0));
        return sum + itemTotal;
    }, 0);

    const totalOrderBase = otherBase + basePrice;
    const totalOrderAddons = otherAddons + addonsPrice;
    const totalOrderCusts = otherCustomizations + customizationsPrice;
    const totalOrderFabric = otherFabric + fabricPrice;

    // Visit fee is charged once if any item in basket (or current form) has tailor at home
    const hasOrderHomeVisit = isTailorAtHome || otherBasketItems.some(i => i.configuration?.isTailorAtHome || i.isTailorAtHome || (Number(i.pricing?.tailorAtHome) > 0));
    const effectiveVisitFee = hasOrderHomeVisit ? tailorAtHomePrice : 0;

    // Delivery fee is charged once if any item needs delivery
    const hasOrderDelivery = (deliveryPrice > 0) || otherBasketItems.some(i => i.configuration?.deliveryType && i.configuration.deliveryType !== 'self');
    const effectiveDeliveryFee = hasOrderDelivery ? deliveryPrice : 0;

    const totalOrderPlatformFee = Math.round((totalOrderBase + totalOrderAddons + totalOrderCusts) * (platformFeePercentage / 100));
    const totalOrderTaxable = totalOrderBase + totalOrderAddons + totalOrderCusts + totalOrderFabric + effectiveVisitFee + totalOrderPlatformFee;
    const totalOrderTaxes = Math.round(totalOrderTaxable * (gstPercentage / 100));

    // Grand Total (Accurate across all basket items without double-counting shared fees)
    const localGrandTotal = Math.round(totalOrderTaxable + totalOrderTaxes + effectiveDeliveryFee);
    const grandTotal = serverPricing ? Math.round(Number(serverPricing.total) || 0) : localGrandTotal;
    const bill = serverPricing
        ? {
            base: Number(serverPricing.base) || 0,
            fabric: Number(serverPricing.fabric) || 0,
            addons: Number(serverPricing.addons) || 0,
            visit: Number(serverPricing.tailorAtHome) || 0,
            delivery: Number(serverPricing.delivery) || 0,
            platformFee: Number(serverPricing.platformFee) || 0,
            taxes: Number(serverPricing.taxes) || 0,
            gst: serverPricing.gstPercentage ?? gstPercentage,
            discount: Number(serverPricing.membershipDiscount) || 0,
        }
        : null;

    const getDeliveryDays = () => {
        if (deliveryType === 'express') return 10;
        if (deliveryType === 'premium') return 7;
        return 15;
    };

    const resetDraftForm = () => {
        setMeasurementType(null);
        setMeasurements(null);
        setSelectedStyle(null);
        setSelectedAddons([]);
        setSelectedCustomizations({});
        setSelectedSavedProfile(null);
        setIsTailorAtHome(false);
        setFabricSource('customer');
        setSelectedFabric(null);
        setDeliveryType('standard');
        setMeasurementSchedule({
            scheduledDate: '',
            scheduledTimeSlot: 'ASAP',
            scheduledTime: null,
            isAsap: true,
        });
        try {
            sessionStore.removeItem(`service_draft_${id}`);
        } catch (e) {}
    };

    const handleRemoveBasketItem = (index) => {
        removeServiceItem(index);
        Promise.resolve({ toast }).then(({ toast }) => {
            toast.success('Removed from basket');
        });
    };

    const prepareDraftItem = async () => {
        let finalMeasurements = measurements;
        const measurementLayout = sanitizeMeasurementFields(
            serviceData?.category?.measurementFields || []
        );

        // If user requested to save this measurement profile
        if (measurements?.saveProfile) {
            try {
                const { notes, ...pureMeasurements } = measurements.data;
                await addMeasurement({
                    profileName: measurements.saveProfile.name,
                    garmentType: serviceData.category?.name || "Other",
                    categoryId: serviceData.category?._id || serviceData.category || null,
                    measurements: pureMeasurements,
                    notes: notes
                });
                finalMeasurements = {
                    ...measurements.data,
                    type: 'self',
                    notes: notes || measurements.data?.notes,
                    ...(measurementLayout.length ? { measurementLayout } : {}),
                };
            } catch (err) {
                console.error("Failed to save measurement profile:", err);
            }
        } else if (measurements?.type === 'self' || measurements?.isConfirmed) {
            finalMeasurements = {
                ...(measurements.data || {}),
                type: 'self',
                notes: measurements.data?.notes || measurements.notes || '',
                ...(measurements.sampleGarment ? { sampleGarment: true } : {}),
                ...(measurements.slipAttached || measurements.slipImage || measurements.image
                    ? {
                        slipImage:
                            measurements.slipImage ||
                            measurements.image ||
                            measurements.url ||
                            measurements.slipUrl,
                    }
                    : {}),
                ...(measurementLayout.length ? { measurementLayout } : {}),
            };
        } else if (measurements?.type === 'slip') {
            finalMeasurements = {
                type: 'slip',
                slipImage:
                    measurements.slipImage ||
                    measurements.image ||
                    measurements.url ||
                    measurements.slipUrl ||
                    '',
                notes: measurements.notes || '',
                ...(measurements.sampleGarment ? { sampleGarment: true } : {}),
            };
        } else if (measurements?.type === 'saved') {
            finalMeasurements = {
                ...(measurements.measurements || measurements),
                type: 'saved',
                ...(measurementLayout.length ? { measurementLayout } : {}),
            };
        } else if (measurements?.type === 'sample') {
            finalMeasurements = {
                type: 'sample',
                notes: measurements.notes || 'Partner will pickup sample garment with fabric',
                sampleGarment: true,
            };
        } else if (finalMeasurements && typeof finalMeasurements === 'object' && measurementLayout.length) {
            finalMeasurements = { ...finalMeasurements, measurementLayout };
        }

        return {
            serviceDetails: {
                _id: serviceData._id || serviceData.id,
                id: serviceData._id || serviceData.id,
                title: serviceData.title,
                image: serviceData.image || serviceData.images?.[0] || null,
                basePrice: serviceData.basePrice || 0,
                tags: serviceData.tags || [],
                category: serviceData.category
                    ? {
                        _id: serviceData.category._id,
                        name: serviceData.category.name,
                        measurementFields: serviceData.category.measurementFields || [],
                    }
                    : null,
                tailorId:
                    preSelectedTailor?._id ||
                    preSelectedTailor?.id ||
                    (typeof serviceData?.tailor === 'object'
                        ? (serviceData.tailor?._id || serviceData.tailor?.id || serviceData.tailor?.user?._id)
                        : serviceData?.tailor) ||
                    null,
                tailorName: preSelectedTailor?.shopName || serviceData?.tailor?.shopName || 'Tailor Partner',
                tailorCoordinates: preSelectedTailor?.location?.coordinates || serviceData?.tailor?.location?.coordinates || null
            },
            configuration: { 
                deliveryType, 
                fabricSource, 
                selectedFabric: (fabricSource === 'platform' && selectedFabric)
                    ? {
                        _id: selectedFabric._id || selectedFabric.id,
                        id: selectedFabric._id || selectedFabric.id,
                        name: selectedFabric.name,
                        price: selectedFabric.price || 0,
                        image: selectedFabric.image || selectedFabric.images?.[0] || null,
                    }
                    : null,
                measurements: finalMeasurements,
                isTailorAtHome,
                scheduledDate: isTailorAtHome ? (measurementSchedule.scheduledDate || formatYYYYMMDD(new Date())) : null,
                scheduledTimeSlot: isTailorAtHome ? (measurementSchedule.isAsap ? 'ASAP' : (measurementSchedule.scheduledTimeSlot || 'ASAP')) : null,
                scheduledTime: isTailorAtHome ? (measurementSchedule.isAsap ? null : measurementSchedule.scheduledTime) : null,
                isAsap: isTailorAtHome ? !!measurementSchedule.isAsap : true,
                measurementSchedule: isTailorAtHome ? measurementSchedule : null,
                selectedStyle: selectedStyle
                    ? {
                        name: selectedStyle.name,
                        image: selectedStyle.image,
                        description: selectedStyle.description,
                        isCustom: !!selectedStyle.isCustom,
                    }
                    : null,
                addons: (selectedAddons || []).map((a) => ({
                    _id: a._id || a.id,
                    name: a.name || a.title,
                    price: Number(a.price) || 0,
                })),
                customizations: selectedCustomizations,
                pending: false,
            },
            pricing: { 
                base: basePrice, 
                delivery: deliveryPrice, 
                fabric: fabricPrice, 
                addons: addonsPrice,
                customizations: customizationsPrice,
                tailorAtHome: activeItemVisitFee,
                platformFee,
                taxes, 
                gstPercentage,
                platformFeePercentage,
                total: basePrice + addonsPrice + customizationsPrice + fabricPrice, 
                deliveryDays: getDeliveryDays() 
            },
            basketId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        };
    };

    const checkCartConflict = () => {
        const isCurrentAlteration = serviceData?.category?.name?.toLowerCase().includes('alteration') || serviceData?.tags?.some(t => t.toLowerCase().includes('alteration'));

        if (serviceItems && serviceItems.length > 0) {
            const existingItem = serviceItems[0];
            const isExistingAlteration = existingItem.serviceDetails?.category?.name?.toLowerCase().includes('alteration') || existingItem.serviceDetails?.tags?.some(t => t.toLowerCase().includes('alteration'));

            if (isCurrentAlteration !== isExistingAlteration) {
                Promise.resolve({ toast }).then(({ toast }) => {
                    toast.error("This cart already contains a different service type. Please complete this order or clear your cart before adding another service category.");
                });
                return true;
            }
        }
        return false;
    };

    const hasSelfMeasurements = Boolean(
        selectedSavedProfile ||
        measurements?.isConfirmed ||
        measurements?.type === 'self' ||
        (measurements?.data && Object.entries(measurements.data).some(([key, val]) => key !== 'notes' && val !== '' && val != null))
    );

    const isMeasurementValid = Boolean(
        isAlteration ||
        measurementType === 'home' ||
        measurementType === 'sample' ||
        measurements?.sampleGarment ||
        selectedSavedProfile ||
        hasSelfMeasurements ||
        measurements?.isConfirmed ||
        measurements?.type === 'slip' ||
        measurements?.image ||
        measurements?.url ||
        measurements?.slipUrl ||
        measurements?.file
    );



    const getLockedTailor = () => {
        const fromPreselect = preSelectedTailor
            ? {
                id: preSelectedTailor._id || preSelectedTailor.id,
                name: preSelectedTailor.shopName || 'Selected Tailor',
            }
            : null;
        if (fromPreselect?.id) return fromPreselect;

        const fromService = serviceData?.tailor
            ? {
                id: serviceData.tailor._id || serviceData.tailor.id,
                name: serviceData.tailor.shopName || 'Selected Tailor',
            }
            : null;
        if (fromService?.id) return fromService;

        const fromBasket = serviceItems.find((item) => item.serviceDetails?.tailorId);
        if (fromBasket?.serviceDetails?.tailorId) {
            return {
                id: fromBasket.serviceDetails.tailorId,
                name: fromBasket.serviceDetails.tailorName || 'Selected Tailor',
            };
        }
        return null;
    };

    const navigateToAddGarment = () => {
        const locked = getLockedTailor();
        const store = useCheckoutStore.getState();
        const ensured = store.ensureLockedTailor({
            tailorId: store.lockedTailorId || locked?.id,
            tailorName: store.lockedTailorName || locked?.name,
        });
        const tailorId = ensured.tailorId || locked?.id;
        const tailorName = ensured.tailorName || locked?.name;

        if (!tailorId) {
            Promise.resolve({ toast }).then(({ toast }) => {
                toast.error('Please confirm a tailor for this order first');
            });
            return;
        }

        navigate('/user/services', {
            state: {
                tailorId,
                tailorName: tailorName || 'Selected Tailor',
                fromMultiItemBasket: true,
            },
        });
    };

    /** Save current garment into basket, then open catalog for next item */
    const handleSaveAndAddAnother = async () => {
        if (!isMeasurementValid) {
            Promise.resolve({ toast }).then(({ toast }) => {
                toast.error('Please complete measurements for this service before adding another');
            });
            scrollToSection('measurement-section');
            return;
        }
        if (checkCartConflict()) return;
        const item = await prepareDraftItem();
        const idx = editBasketIndex != null && editBasketIndex >= 0 ? editBasketIndex : -1;

        if (idx >= 0 && idx < serviceItems.length) {
            updateServiceItem(idx, item);
        } else {
            addServiceItem(item);
        }
        setBuyNowMode(false, null);
        setActiveBasketIndex(null);
        resetDraftForm();
        Promise.resolve({ toast }).then(({ toast }) => {
            toast.success('Saved — choose another service');
        });
        navigateToAddGarment();
    };

    const goToCheckoutAfterItemsReady = () => {
        const store = useCheckoutStore.getState();
        const targetTailor =
            preSelectedTailor ||
            serviceData?.tailor ||
            store.lockedTailorId ||
            serviceItems[0]?.serviceDetails?.tailorId;
        if (!targetTailor) {
            navigate('/user/checkout/tailor');
        } else {
            navigate('/user/checkout/address');
        }
    };

    const handleAddMore = async () => {
        if (!isMeasurementValid) {
            Promise.resolve({ toast }).then(({ toast }) => {
                toast.error('Please complete measurements for this garment first');
            });
            scrollToSection('measurement-section');
            return;
        }
        if (checkCartConflict()) return;
        const item = await prepareDraftItem();

        const existingIdx = serviceItems.findIndex((row) => {
            const sid = String(row.serviceDetails?._id || row.serviceDetails?.id || '');
            return sid === String(serviceData?._id || id);
        });
        const idx = editBasketIndex != null && editBasketIndex >= 0 ? editBasketIndex : existingIdx;

        if (idx >= 0 && idx < serviceItems.length) {
            updateServiceItem(idx, item);
            setBuyNowMode(false, null);
            setActiveBasketIndex(null);
            resetDraftForm();
            Promise.resolve({ toast }).then(({ toast }) => {
                toast.success(`Saved in basket (${useCheckoutStore.getState().serviceItems.length} items)`);
            });
            requestAnimationFrame(() => {
                scrollToSection('order-basket');
            });
            return;
        }

        addServiceItem(item);
        setBuyNowMode(false, null);
        setActiveBasketIndex(null);
        resetDraftForm();
        Promise.resolve({ toast }).then(({ toast }) => {
            toast.success(`Added to basket (${useCheckoutStore.getState().serviceItems.length} items)`, {
                duration: 3500,
            });
        });
        requestAnimationFrame(() => {
            scrollToSection('order-basket');
        });
    };

    const handleCheckoutBasket = () => {
        if (!serviceItems.length) return;
        if (!requireAuth('Please login to book these services')) return;
        setBuyNowMode(false, null);
        goToCheckoutAfterItemsReady();
    };

    const handleBuyNow = async () => {
        if (!isMeasurementValid) {
            Promise.resolve({ toast }).then(({ toast }) => {
                toast.error('Please complete measurements or select "Tailor at Home" to proceed');
            });
            scrollToSection('measurement-section');
            return;
        }
        if (!requireAuth('Please login to book this service')) return;
        if (checkCartConflict()) return;
        const item = await prepareDraftItem();

        const existingIdx = serviceItems.findIndex((row) => {
            const sid = String(row.serviceDetails?._id || row.serviceDetails?.id || '');
            return sid === String(serviceData?._id || id);
        });
        const idx = editBasketIndex != null && editBasketIndex >= 0 ? editBasketIndex : existingIdx;

        if (idx >= 0 && idx < serviceItems.length) {
            updateServiceItem(idx, item);
            setBuyNowMode(false, null);
        } else if (serviceItems.length > 0) {
            addServiceItem(item);
            setBuyNowMode(false, null);
        } else {
            // Direct single service checkout: use buyNowMode so if user presses Back, basket remains clean!
            setBuyNowMode(true, item);
        }
        goToCheckoutAfterItemsReady();
    };

    const openBasketItem = (item, idx) => {
        const sid = item.serviceDetails?._id || item.serviceDetails?.id;
        if (!sid) return;

        // Always use latest row from store (measurements included)
        const fresh = useCheckoutStore.getState().serviceItems[idx] || item;

        // Same service page → just restore form (no navigation)
        if (String(sid) === String(id)) {
            setActiveBasketIndex(idx);
            applyBasketItemToForm(fresh);
            requestAnimationFrame(() => {
                scrollToSection('measurement-section');
            });
            Promise.resolve({ toast }).then(({ toast }) => {
                toast.success(`Showing measurements for: ${fresh.serviceDetails?.title || 'item'}`);
            });
            return;
        }

        const onServiceDetail = /\/user\/services\/[^/]+$/.test(location.pathname);
        navigate(`/user/services/${sid}`, {
            replace: onServiceDetail,
            state: {
                tailorId: fresh.serviceDetails?.tailorId || useCheckoutStore.getState().lockedTailorId || undefined,
                tailorName: fresh.serviceDetails?.tailorName || useCheckoutStore.getState().lockedTailorName || undefined,
                editBasketIndex: idx,
                restoreBasketItem: fresh,
                fromBasket: true,
                fromMultiItemBasket: true,
            },
        });
    };

  return <Screen className="bg-white" bottom={false}><Box className="flex-1 bg-white">
            {/* 1. Header: back, title, basket */}
            <Box className="z-40 border-b border-[#F1EAF6] bg-white/95 px-4 py-3">
                <Box className="mx-auto flex max-w-2xl items-center gap-2">
                    <Btn onPress={() => safeBack(navigate, '/user/services')} className="-ml-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#1A1523] active:scale-90">
                        <I icon={ArrowLeft} size={22} />
                    </Btn>
                    <Box className="min-w-0 flex-1">
                        <Txt className="truncate text-[18px] font-extrabold leading-tight tracking-tight text-[#1A1523]" >
                            {isAlteration ? 'Alteration Order' : 'Configure Your Order'}
                        </Txt>
                        <Txt className="truncate text-[12.5px] text-gray-500">Customize your outfit and get it stitched by top tailors</Txt>
                    </Box>
                    {serviceItems.length > 0 && <Btn onPress={() => scrollToSection('order-basket')} className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F6EEFA] text-[#6A2385]">
                            <I icon={ShoppingBag} size={18} />
                            <Txt className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#843D9B] px-1 text-[11px] font-bold text-white">{serviceItems.length}</Txt>
                        </Btn>}
                </Box>
            </Box>

            {/* Current service */}
            <Scroll ref={scrollRef} className="flex-1" contentClassName="space-y-3.5 px-4 pb-56 pt-4">
<Box>
                <Box className="flex items-start gap-3 rounded-2xl bg-white p-3 shadow-[0_8px_24px_-16px_rgba(74,26,99,0.35)] ring-1 ring-[#EFE8F4]">
                    <Box className="h-[72px] w-[64px] shrink-0 overflow-hidden rounded-xl bg-[#F6EEFA]">
                        <Img src={getImageUrl(serviceData.image) || 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?w=800'} alt={serviceData.title} className="h-full w-full object-cover" fallback="https://images.unsplash.com/photo-1595777457583-95e059d581b8?w=800" />
                    </Box>
                    <Box className="min-w-0 flex-1">
                        <Box className="flex items-start justify-between gap-2">
                            <Txt className="min-w-0 truncate text-[16.5px] font-bold capitalize leading-tight text-[#1A1523]">{serviceData.title}</Txt>
                            <Box className="shrink-0 text-right">
                                <Txt className="text-[11px] font-medium leading-none text-gray-500">From</Txt>
                                <Txt className="text-[18px] font-extrabold leading-tight text-[#5A1A78]">₹{(serviceData.basePrice || 0).toLocaleString('en-IN')}</Txt>
                            </Box>
                        </Box>
                        <Box className="flex items-center gap-1 truncate text-[13px] text-gray-500">
                            <I icon={Scissors} size={12} className="shrink-0 text-[#6A2385]" />
                            <Txt className="truncate">{preSelectedTailor?.shopName ? `By ${preSelectedTailor.shopName}` : isAlteration ? 'Alteration Service' : 'Stitching Service'}</Txt>
                        </Box>
                        <Btn onPress={handleSaveAndAddAnother} className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#F6EEFA] px-3 py-1.5 text-[12.5px] font-bold text-[#6A2385]">
                            <I icon={ShoppingBag} size={12} /> Add Another Service
                        </Btn>
                    </Box>
                </Box>
            </Box>

                {!isAlteration && <OrderFlowStepper plain current={isMeasurementValid ? 3 : measurementType ? 2 : 1} />}

                {/* Summary of what's chosen so far */}
                <Box className="flex flex-wrap items-center gap-1.5 px-0.5">
                    <Txt className="rounded-full bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#5A1A78] ring-1 ring-[#EFE8F4]">
                        {fabricSource === 'platform' ? 'Tailor fabric' : 'Your fabric'}
                    </Txt>
                    {selectedStyle?.name && <Txt className="rounded-full bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#5A1A78] ring-1 ring-[#EFE8F4]">
                            {selectedStyle.name}
                        </Txt>}
                    <Txt className={cn('rounded-full px-2.5 py-1 text-[12.5px] font-semibold ring-1', isMeasurementValid ? 'bg-emerald-50 text-emerald-700 ring-emerald-100' : 'bg-amber-50 text-amber-700 ring-amber-100')}>
                        {isMeasurementValid ? 'Measurements added ✓' : 'Measurements required'}
                    </Txt>
                </Box>

                {/* Basket — visible as soon as items exist (incl. auto-pending on open) */}
                {storeHydrated && serviceItems.length > 0 && <Box onLayout={onSectionLayout('order-basket')}>
                        <Box className="rounded-[22px] bg-white p-4 shadow-[0_8px_24px_-18px_rgba(42,15,56,0.45)] ring-1 ring-[#EFE8F4] relative overflow-hidden">
                            <Box className="flex items-center justify-between mb-3 gap-2">
                                <Box className="flex items-center gap-2.5 min-w-0">
                                    <Box className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3E9F8] text-[#6A2385]">
                                        <I icon={ShoppingBag} size={18} />
                                    </Box>
                                    <Txt className="truncate text-[16.5px] font-bold leading-tight text-[#1A1523]">
                                        Your order basket ({serviceItems.length})
                                    </Txt>
                                </Box>
                                <Btn onPress={handleCheckoutBasket} className="shrink-0 text-[12.5px] font-bold bg-gradient-to-r from-[#8A3FA6] to-[#5A1A78] text-white px-3.5 py-1.5 rounded-full shadow-[0_8px_18px_-10px_rgba(90,26,120,0.9)] active:scale-95">
                                    Checkout
                                </Btn>
                            </Box>
                            <Box className="space-y-2.5">
                                <React.Fragment>
                                    {serviceItems.map((item, idx) => {
                const thumbSrc = getImageUrl(item.configuration?.selectedStyle?.image || item.configuration?.selectedFabric?.image || item.configuration?.selectedFabric?.images?.[0] || item.serviceDetails?.image || item.serviceDetails?.images?.[0]);
                const measureType = item.configuration?.pending ? 'Complete details' : item.configuration?.isTailorAtHome ? 'Home visit' : item.configuration?.measurements?.type || 'Custom';
                return <Box key={item.basketId || idx} className={cn("flex items-center justify-between gap-2 p-2.5 rounded-2xl", editBasketIndex === idx ? "bg-[#FBF7FD] ring-[1.5px] ring-[#CBA8DD]" : item.configuration?.pending ? "bg-amber-50/80 ring-1 ring-amber-200" : "bg-white ring-1 ring-[#EFE8F4]")}>
                                            <Btn onPress={() => openBasketItem(item, idx)} className="flex items-center gap-3 min-w-0 flex-1 text-left active:scale-[0.99]">
                                                <Box className="w-14 h-16 bg-[#F6EEFA] rounded-xl flex items-center justify-center text-[#6A2385] overflow-hidden ring-1 ring-[#EFE8F4] shrink-0">
                                                    {thumbSrc ? <Img src={thumbSrc} alt={item.serviceDetails?.title || `Item ${idx + 1}`} className="w-full h-full object-cover" fallback="https://placehold.co/112x128/e6e8f0/843d9b?text=Item" /> : <I icon={Scissors} size={18} />}
                                                </Box>
                                                <Box className="min-w-0">
                                                    <Txt className="text-[14.5px] font-bold text-[#1A1523] truncate">
                                                        {idx + 1}. {item.serviceDetails?.title}
                                                    </Txt>
                                                    <Txt className="text-[12px] text-gray-500 font-semibold capitalize mt-0.5">
                                                        {item.configuration?.pending ? 'Pending · tap to fill measurements' : `₹${Number(item.pricing?.total || 0).toLocaleString()} · ${String(measureType).replace(/-/g, ' ')}`}
                                                    </Txt>
                                                    <Txt className="text-[12px] text-[#6A2385] font-semibold mt-0.5">
                                                        {editBasketIndex === idx ? 'Editing this item · measurements below' : 'Tap to view / edit measurements →'}
                                                    </Txt>
                                                </Box>
                                            </Btn>
                                            <Btn onPress={e => {
                    handleRemoveBasketItem(idx);
                  }} className="px-3 py-1.5 text-[12.5px] font-bold text-red-500 bg-red-50 ring-1 ring-red-100 rounded-full active:scale-95 shrink-0">
                                                Remove
                                            </Btn>
                                        </Box>;
              })}
                                </React.Fragment>
                            </Box>

                            <Box className="mt-4 grid grid-cols-1 gap-2">
                                <Btn onPress={handleSaveAndAddAnother} className="w-full py-3 rounded-full bg-white text-[#6A2385] font-bold text-[14.5px] ring-1 ring-[#D9C2E6] active:scale-[0.98] flex items-center justify-center gap-2">
                                    <I icon={ShoppingBag} size={14} />
                                    + Add another service
                                </Btn>
                            <Txt className="text-[12px] text-gray-400 font-medium text-center leading-relaxed">
                                Only this tailor’s services can be added. Highlighted row = item you’re editing below.
                            </Txt>
                            </Box>
                        </Box>
                    </Box>}

                {/* 2. Fabric Choice - The "Fork" */}
                {!isAlteration && <Box className="animate-in">
                        <FabricSelector selected={fabricSource} onSelect={setFabricSource} selectedFabric={selectedFabric} onSelectFabric={setSelectedFabric} tailor={preSelectedTailor} />
                    </Box>}

                {/* 2.5 Browse styles + upload own design */}
                {!isAlteration && (() => {
        const styleList = serviceData?.selectedStyles && serviceData.selectedStyles.length > 0 ? serviceData.selectedStyles : serviceData?.category?.styles || [];
        return <Box onLayout={onSectionLayout('browse-styles')} className="rounded-[22px] bg-white p-4 shadow-[0_8px_24px_-18px_rgba(42,15,56,0.45)] ring-1 ring-[#EFE8F4]">
                            <Box className="mb-3 flex items-center gap-2.5">
                                <Box className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3E9F8] text-[#6A2385]">
                                    <I icon={Shirt} size={18} />
                                </Box>
                                <Box className="min-w-0">
                                    <Txt className="text-[16.5px] font-bold leading-tight text-[#1A1523]">Browse Styles</Txt>
                                    <Txt className="text-[13px] text-gray-500">Pick a style or upload your own design</Txt>
                                </Box>
                            </Box>

                            {styleList.length > 0 && <Box className="mb-3 grid grid-cols-4 gap-2">
                                    {styleList.map((style, idx) => {
              const styleName = style.name || style;
              const isSelected = selectedStyle?.name === styleName && !selectedStyle?.isCustom;
              return <Btn key={idx} onPress={() => {
                if (isSelected) {
                  setSelectedStyle(null);
                } else {
                  setSelectedStyle({
                    name: styleName,
                    image: style.image,
                    description: style.description,
                    isCustom: false
                  });
                }
              }} className={`relative overflow-hidden rounded-2xl bg-white text-left ${isSelected ? 'ring-[1.5px] ring-[#CBA8DD] shadow-[0_10px_22px_-14px_rgba(90,26,120,0.9)]' : 'ring-1 ring-[#EFE8F4]'}`}>
                                                <Box className="aspect-[3/4] bg-[#F6EEFA]">
                                                    {style.image ? <SafeImg src={style.image} alt={styleName} fallbackText={styleName} className="h-full w-full" /> : <Box className="flex h-full w-full items-center justify-center text-[#C9A8D8]"><I icon={Shirt} size={28} /></Box>}
                                                </Box>
                                                <Txt className={`truncate px-2 py-1.5 text-center text-[13px] font-semibold ${isSelected ? 'text-[#5A1A78]' : 'text-[#1A1523]'}`}>{styleName}</Txt>
                                                {isSelected && <Box className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#6A2385] text-white shadow">
                                                        <I icon={CheckCircle2} size={14} />
                                                    </Box>}
                                            </Btn>;
            })}
                                </Box>}

                            {/* Upload own design */}
                            {selectedStyle?.isCustom && selectedStyle.image ? <Box className="flex items-center gap-3 rounded-2xl bg-[#FBF7FD] p-3 ring-[1.5px] ring-[#CBA8DD]">
                                    <SafeImg src={selectedStyle.image} alt="Your design" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                                    <Box className="min-w-0 flex-1">
                                        <Txt className="text-[14.5px] font-bold text-[#1A1523]">Your Design Uploaded</Txt>
                                        <Txt className="text-[13px] text-gray-500">The tailor will stitch it like this photo</Txt>
                                    </Box>
                                    <Btn onPress={() => setSelectedStyle(null)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-red-500 ring-1 ring-red-100">
                                        <I icon={X} size={15} />
                                    </Btn>
                                </Box> : <Btn onPress={handleCustomStyleUpload} disabled={isUploadingCustomStyle} className="flex w-full items-center gap-3 rounded-2xl border-2 border-dashed border-[#D9C2E6] bg-[#FDFBFE] p-3 text-left">
                                    <Box className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-[#6A2385] shadow-sm ring-1 ring-[#EFE8F4]">
                                        {isUploadingCustomStyle ? <Spin size={20} className="animate-spin" /> : <I icon={Upload} size={20} />}
                                    </Box>
                                    <Box className="min-w-0 flex-1">
                                        <Txt className="block text-[14.5px] font-bold text-[#1A1523]">{isUploadingCustomStyle ? 'Uploading...' : 'Upload Your Design'}</Txt>
                                        <Txt className="block text-[13px] text-gray-500">Have a design? Upload it and get it stitched</Txt>
                                    </Box>
                                    <I icon={ChevronRight} size={18} className="shrink-0 text-[#6A2385]" />
                                    </Btn>}
                        </Box>;
      })()}

                {/* 2.55 Customize your outfit: live preview of the chosen design */}
                {!isAlteration && (() => {
        const styleList = serviceData?.selectedStyles && serviceData.selectedStyles.length > 0 ? serviceData.selectedStyles : serviceData?.category?.styles || [];
        const previewImg = getImageUrl(selectedStyle?.image) || getImageUrl(serviceData.image);
        const thumbs = styleList.filter(st => st.image && (st.name || st) !== selectedStyle?.name).slice(0, 3);
        return <Box className="rounded-[20px] bg-white p-3 shadow-[0_8px_24px_-18px_rgba(42,15,56,0.45)] ring-1 ring-[#EFE8F4]">
                            <Box className="flex gap-3">
                                <Box className="relative h-[112px] w-[88px] shrink-0 overflow-hidden rounded-xl bg-[#F6EEFA] ring-1 ring-[#EFE8F4]">
                                    {previewImg ? <SafeImg src={previewImg} fallbackText={serviceData.title} alt={selectedStyle?.name || serviceData.title} className="h-full w-full object-cover" /> : <Box className="flex h-full items-center justify-center text-[#C9A8D8]"><I icon={Shirt} size={28} /></Box>}
                                </Box>
                                <Box className="flex min-w-0 flex-1 flex-col">
                                    <Box className="flex items-center gap-1.5">
                                        <I icon={SlidersHorizontal} size={14} className="shrink-0 text-[#6A2385]" />
                                        <Txt className="truncate text-[15.5px] font-bold leading-tight text-[#1A1523]">Customize Your Outfit</Txt>
                                    </Box>
                                    <Box className="mt-0.5 flex items-center gap-1 truncate text-[13px] text-gray-500">
                                        <I icon={Eye} size={12} className="shrink-0 text-[#6A2385]" />
                                        {selectedStyle?.name ? <Txt className="truncate font-semibold text-[#5A1A78]">{selectedStyle.name}</Txt> : <Txt className="truncate">Pick a style or upload your design</Txt>}
                                    </Box>
                                    {thumbs.length > 0 && <Box className="mt-1.5 flex gap-1.5">
                                            {thumbs.map(st => <Btn key={st.name || st} onPress={() => setSelectedStyle({
                  name: st.name || st,
                  image: st.image,
                  description: st.description,
                  isCustom: false
                })} className="h-9 w-9 shrink-0 overflow-hidden rounded-lg ring-1 ring-[#EFE8F4]">
                                                    <SafeImg src={st.image} fallbackText={st.name} alt={st.name || st} className="h-full w-full object-cover" />
                                                </Btn>)}
                                        </Box>}
                                    <Box className="mt-auto flex gap-1.5 pt-2">
                                        <Btn onPress={() => scrollToSection('browse-styles')} className="flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-full bg-[#F3E9F8] px-2 py-1.5 text-[12.5px] font-semibold text-[#6A2385]">
                                            <I icon={Pencil} size={12} /> Change
                                        </Btn>
                                        <Btn onPress={() => previewImg && Linking.openURL(previewImg).catch(() => toast.error('Could not open the photo'))} disabled={!previewImg} className="flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-full bg-white px-2 py-1.5 text-[12.5px] font-semibold text-[#6A2385] ring-1 ring-[#D9C2E6] disabled:opacity-50">
                                            <I icon={Maximize2} size={12} /> Full View
                                        </Btn>
                                    </Box>
                                </Box>
                            </Box>
                        </Box>;
      })()}

                {/* 2.6 Garment Customizations Section */}
                {!isAlteration && <Box className="animate-in">
                        <CustomizationSelector categoryName={serviceData?.category?.name || serviceData?.title} catalogAddons={catalogCustomizations} selectedCustomizations={selectedCustomizations} onChange={setSelectedCustomizations} />
                    </Box>}

                {/* 2.7 Fit preference (saved with the customizations as "fit") */}
                {!isAlteration && <Box className="rounded-[22px] bg-white p-4 shadow-[0_8px_24px_-18px_rgba(42,15,56,0.45)] ring-1 ring-[#EFE8F4]">
                        <Box className="mb-3 flex items-center gap-2.5">
                            <Box className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3E9F8] text-[#6A2385]">
                                <I icon={Shirt} size={18} />
                            </Box>
                            <Txt className="text-[16.5px] font-bold leading-tight text-[#1A1523]">Fit Preference</Txt>
                        </Box>
                        <Box className="grid grid-cols-3 gap-2">
                            {[{
            name: 'Slim Fit'
          }, {
            name: 'Regular Fit',
            note: 'Most Popular'
          }, {
            name: 'Loose Fit'
          }].map(fit => {
            const active = selectedCustomizations?.fit?.enabled && selectedCustomizations.fit.name === fit.name;
            return <Btn key={fit.name} onPress={() => setSelectedCustomizations(prev => ({
              ...prev,
              fit: active ? {
                name: '',
                price: 0,
                refImage: '',
                enabled: false,
                isCustom: false,
                notes: ''
              } : {
                name: fit.name,
                price: 0,
                refImage: '',
                enabled: true,
                isCustom: false,
                notes: ''
              }
            }))} className={`relative flex items-center gap-2 rounded-2xl px-2.5 py-2.5 text-left ${active ? 'bg-[#FBF7FD] ring-[1.5px] ring-[#CBA8DD]' : 'bg-white ring-1 ring-[#EFE8F4]'}`}>
                                        <Box className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${active ? 'bg-[#6A2385]' : 'ring-2 ring-gray-300'}`}>
                                            {active && <Box className="h-1.5 w-1.5 rounded-full bg-white" />}
                                        </Box>
                                        <Box className="min-w-0">
                                            <Txt className="block text-[13.5px] font-semibold text-[#1A1523]">{fit.name}</Txt>
                                            {fit.note && <Txt className="block text-[11px] text-gray-500">({fit.note})</Txt>}
                                        </Box>
                                    </Btn>;
          })}
                        </Box>
                    </Box>}

                {!isAlteration && <Box onLayout={onSectionLayout('measurement-section')}>
                        {editBasketIndex != null && <Txt className="mb-2 px-1 text-[13px] font-semibold text-[#6A2385]">
                                Editing measurements for {editBasketIndex + 1}. {serviceItems[editBasketIndex]?.serviceDetails?.title || serviceData?.title || 'Item'}
                            </Txt>}
                        <MeasurementSelector key={`measure-${id}-${editBasketIndex ?? 'x'}-${formEpoch}`} selectedType={measurementType} visitPrice={isCalculatingDistance ? '...' : tailorAtHomePrice || visitSettings.baseFee} isDistanceBased={!!preSelectedTailor} measurementFields={serviceData?.category?.measurementFields || []} categoryName={serviceData?.category?.name || serviceData?.title} categoryId={serviceData?.category?._id || serviceData?.category || null} isVisitCoveredInOrder={isVisitCoveredInOrder} onSelectType={type => {
          if (type === 'home') {
            if (hasSelfMeasurements) return;
            setMeasurementType('home');
            setIsTailorAtHome(true);
            setMeasurements({
              type: 'home'
            });
          } else if (type === 'sample') {
            setIsTailorAtHome(false);
            setMeasurementType('sample');
            setMeasurements(prev => {
              if (prev && (prev.isConfirmed || prev.type === 'self' || prev.type === 'slip' || prev.image || prev.url || prev.slipUrl)) {
                return {
                  ...prev,
                  sampleGarment: true
                };
              }
              return {
                type: 'sample',
                notes: 'Partner will pickup sample garment with fabric'
              };
            });
          } else if (type) {
            setIsTailorAtHome(false);
            setMeasurementType(type);
          } else if (measurementType === 'home') {
            setIsTailorAtHome(false);
            setMeasurementType(null);
            setMeasurements(prev => prev?.type === 'home' ? null : prev);
          } else if (measurementType === 'sample') {
            // Tapping "Provide Sample Garment" again removes it
            setMeasurementType(null);
            setMeasurements(prev => {
              if (!prev || prev.type === 'sample') return null;
              const {
                sampleGarment: _sampleGarment,
                ...rest
              } = prev;
              return rest;
            });
          } else {
            // Collapse the open option (Enter Measurements / Upload Slip / saved);
            // entered values stay in `measurements`
            setMeasurementType(null);
          }
          // Collapse after self/slip complete: keep measurements so Book Now stays enabled
        }} onMeasurementComplete={data => {
          if (!data) return;
          setMeasurements(prev => {
            if (prev && (prev.isConfirmed || prev.type === 'self') && data.type === 'slip') {
              return {
                ...prev,
                ...data,
                type: 'self',
                slipAttached: true
              };
            }
            if (prev?.sampleGarment) {
              return {
                ...prev,
                ...data,
                sampleGarment: true
              };
            }
            return data;
          });
        }} selectedSavedProfile={selectedSavedProfile} onSelectSavedProfile={setSelectedSavedProfile} disableHomeVisit={hasSelfMeasurements} completedSelfData={measurements?.type === 'self' || measurements?.isConfirmed ? measurements : null} completedSlipData={measurements?.type === 'slip' || measurements?.slipImage || measurements?.image || measurements?.url ? measurements : null} />

                        {/* Measurement Schedule Picker when Tailor at Home is chosen */}
                        {isTailorAtHome && <Box className="mt-3">
                                <MeasurementSchedulePicker value={measurementSchedule} onChange={setMeasurementSchedule} />
                            </Box>}
                    </Box>}

                {/* 4. Delivery Selection */}
                <Box className="">
                    <DeliverySelector selected={deliveryType} onSelect={setDeliveryType} />
                </Box>

                {/* 5. Order summary for this garment */}
                <Box className="rounded-[22px] bg-white p-4 shadow-[0_8px_24px_-18px_rgba(42,15,56,0.45)] ring-1 ring-[#EFE8F4]">
                    <Box className="mb-3 flex items-center gap-2.5">
                        <Box className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3E9F8] text-[#6A2385]">
                            <I icon={ClipboardList} size={18} />
                        </Box>
                        <Txt className="text-[16.5px] font-bold leading-tight text-[#1A1523]">Order Summary</Txt>
                    </Box>
                    {/* Server bill when available: every row comes from the same price summary as the
                        total, so the rows always add up to it (fees, GST, membership discount, delivery) */}
                    {bill ? <Box className="space-y-1.5 text-[14px] text-[#2A1F33]">
                            <Box className="flex justify-between gap-3">
                                <Txt className="truncate">{otherBasketItems.length > 0 ? `Stitching (${otherBasketItems.length + 1} outfits)` : `${serviceData.title} (Stitching)`}</Txt>
                                <Txt className="shrink-0">₹{bill.base.toLocaleString('en-IN')}</Txt>
                            </Box>
                            {bill.addons > 0 && <Box className="flex justify-between gap-3"><Txt>Styles &amp; customizations</Txt><Txt>₹{bill.addons.toLocaleString('en-IN')}</Txt></Box>}
                            {bill.fabric > 0 && <Box className="flex justify-between gap-3"><Txt>Fabric</Txt><Txt>₹{bill.fabric.toLocaleString('en-IN')}</Txt></Box>}
                            {bill.visit > 0 && <Box className="flex justify-between gap-3"><Txt>Home Visit</Txt><Txt>₹{bill.visit.toLocaleString('en-IN')}</Txt></Box>}
                            {bill.platformFee > 0 && <Box className="flex justify-between gap-3 text-gray-600"><Txt>Platform fee</Txt><Txt>₹{bill.platformFee.toLocaleString('en-IN')}</Txt></Box>}
                            {bill.discount > 0 && <Box className="flex justify-between gap-3 text-emerald-700"><Txt>Membership discount</Txt><Txt>-₹{bill.discount.toLocaleString('en-IN')}</Txt></Box>}
                            <Box className="flex justify-between gap-3 text-gray-600"><Txt>GST ({bill.gst}%)</Txt><Txt>₹{bill.taxes.toLocaleString('en-IN')}</Txt></Box>
                            {(bill.delivery > 0 || hasOrderDelivery) && <Box className="flex justify-between gap-3 text-gray-600">
                                    <Txt>Delivery</Txt>
                                    <Txt className={bill.delivery > 0 ? '' : 'font-semibold text-emerald-600'}>{bill.delivery > 0 ? `₹${bill.delivery.toLocaleString('en-IN')}` : 'FREE'}</Txt>
                                </Box>}
                        </Box> : <Box className="space-y-1.5 text-[14px] text-[#2A1F33]">
                        <Box className="flex justify-between gap-3"><Txt className="truncate">{serviceData.title} (Stitching)</Txt><Txt className="shrink-0">₹{basePrice.toLocaleString('en-IN')}</Txt></Box>
                        {Object.entries(selectedCustomizations || {}).filter(([, c]) => c && c.enabled && Number(c.price) > 0).map(([key, c]) => <Box key={key} className="flex justify-between gap-3"><Txt className="truncate">{c.name}</Txt><Txt className="shrink-0">₹{Number(c.price).toLocaleString('en-IN')}</Txt></Box>)}
                        {selectedAddons.filter(a => Number(a.price) > 0).map(a => <Box key={a._id || a.name} className="flex justify-between gap-3"><Txt className="truncate">{a.name}</Txt><Txt className="shrink-0">₹{Number(a.price).toLocaleString('en-IN')}</Txt></Box>)}
                        {fabricPrice > 0 && <Box className="flex justify-between gap-3"><Txt>Fabric</Txt><Txt>₹{fabricPrice.toLocaleString('en-IN')}</Txt></Box>}
                        {deliveryPrice > 0 && <Box className="flex justify-between gap-3"><Txt className="capitalize">{deliveryType} Delivery</Txt><Txt>₹{deliveryPrice.toLocaleString('en-IN')}</Txt></Box>}
                        {isTailorAtHome && !isVisitCoveredInOrder && tailorAtHomePrice > 0 && <Box className="flex justify-between gap-3"><Txt>Home Visit</Txt><Txt>₹{tailorAtHomePrice.toLocaleString('en-IN')}</Txt></Box>}
                        {otherBasketItems.length > 0 && <Box className="flex justify-between gap-3 text-[#6A2385]"><Txt>Other basket items ({otherBasketItems.length})</Txt><Txt>₹{otherBasketTotal.toLocaleString('en-IN')}</Txt></Box>}
                            <Box className="flex justify-between gap-3 text-gray-500"><Txt>Platform fee, GST &amp; delivery</Txt><Txt>Calculating…</Txt></Box>
                        </Box>}
                    <Box className="mt-3 flex items-center justify-between rounded-2xl bg-gradient-to-r from-[#F8F1FB] to-[#F1E4F7] px-3 py-2.5">
                        <Txt className="text-[15.5px] font-bold text-[#5A1A78]">Total Estimated Price</Txt>
                        <Txt className="text-[19.5px] font-bold text-[#5A1A78]">₹{grandTotal.toLocaleString('en-IN')}</Txt>
                    </Box>
                </Box>

                {/* 6. Multiple outfits in one order (same tailor) */}
                {editBasketIndex == null && <Box className="rounded-[22px] border-2 border-dashed border-[#D9C2E6] bg-white p-4">
                        <Box className="flex items-start gap-3">
                            <Box className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#8A3FA6] to-[#5A1A78] text-white">
                                <I icon={ShoppingBag} size={20} />
                            </Box>
                            <Box className="min-w-0 flex-1">
                                <Txt className="text-[16px] font-bold leading-tight text-[#1A1523]">
                                    {serviceItems.length > 0 ? `${serviceItems.length + 1} outfits in this order` : 'Want more than one outfit?'}
                                </Txt>
                                <Txt className="mt-0.5 text-[13px] leading-snug text-gray-500">
                                    Add another service from {preSelectedTailor?.shopName || 'this tailor'} to the same order — one pickup, one delivery, one payment.
                                </Txt>
                            </Box>
                        </Box>
                        <Btn onPress={handleSaveAndAddAnother} className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-white py-3 text-[14.5px] font-bold text-[#6A2385] ring-1 ring-[#D9C2E6] active:scale-[0.98]">
                            + Save this & Add Another Service
                        </Btn>
                        {!isMeasurementValid && <Txt className="mt-2 text-center text-[12.5px] text-gray-400">Add measurements for this outfit first</Txt>}
                    </Box>}
            </Scroll>

            {/* 7. LIVE BILL - Sticky Transparent Footer */}
            <React.Fragment>
                {showFooter && <Box style={{ elevation: 16, paddingBottom: 16 + bottomInset }} className="absolute bottom-0 left-0 right-0 z-50 rounded-t-[24px] bg-white px-4 pt-3.5 shadow-[0_-12px_36px_-12px_rgba(42,15,56,0.22)]">
                        <Box className="mx-auto max-w-2xl">
                            {/* Estimated price + breakdown toggle */}
                            <Box className="mb-2.5 flex items-center justify-between gap-3">
                                <Box className="min-w-0">
                                    <Box className="flex items-center gap-1.5 text-[12.5px] font-semibold text-gray-500">
                                        Estimated Price
                                        <Box className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                        <Box className="flex items-center gap-0.5 text-[#6A2385]"><I icon={Clock} size={10} /> {getDeliveryDays()} days</Box>
                                    </Box>
                                    <Txt className="text-[24px] font-bold leading-tight text-[#1A1523]">
                                        ₹{grandTotal.toLocaleString('en-IN')}
                                        <Txt className="ml-1 text-[11.5px] font-semibold text-gray-400">incl. GST</Txt>
                                    </Txt>
                                </Box>
                                <Btn onPress={() => setShowPriceBreakdown(!showPriceBreakdown)} className="flex shrink-0 items-center gap-1 rounded-full bg-[#F6EEFA] px-3 py-1.5 text-[13.5px] font-semibold text-[#6A2385] ring-1 ring-[#E4D6EC]">
                                    View Breakdown {showPriceBreakdown ? <I icon={ChevronDown} size={14} /> : <I icon={ChevronUp} size={14} />}
                                </Btn>
                            </Box>

                            {/* Action Buttons */}
                            <React.Fragment>
                                {showPriceBreakdown && <Box className="overflow-hidden mb-3">
                                        <Box className="space-y-1.5 rounded-2xl bg-[#FBF7FD] p-3 text-xs text-gray-600 ring-1 ring-[#EFE8F4]">
                                            {bill ? <>
                                                    <Box className="flex justify-between"><Txt>{otherBasketItems.length > 0 ? `Stitching (${otherBasketItems.length + 1} items)` : 'Stitching'}</Txt><Txt>₹{bill.base.toLocaleString()}</Txt></Box>
                                                    {bill.fabric > 0 && <Box className="flex justify-between text-indigo-600"><Txt>Fabric</Txt><Txt>+₹{bill.fabric.toLocaleString()}</Txt></Box>}
                                                    {bill.addons > 0 && <Box className="flex justify-between text-emerald-600"><Txt>Styles & customizations</Txt><Txt>+₹{bill.addons.toLocaleString()}</Txt></Box>}
                                                    {bill.visit > 0 && <Box className="flex justify-between text-sky-600"><Txt>Tailor At Home Visit</Txt><Txt>+₹{bill.visit.toLocaleString()}</Txt></Box>}
                                                    {bill.platformFee > 0 && <Box className="flex justify-between text-gray-500"><Txt>Platform Fee</Txt><Txt>+₹{bill.platformFee.toLocaleString()}</Txt></Box>}
                                                    <Box className="flex justify-between text-gray-400"><Txt>GST ({bill.gst}%)</Txt><Txt>+₹{bill.taxes.toLocaleString()}</Txt></Box>
                                                    {bill.delivery > 0 && <Box className="flex justify-between text-amber-600"><Txt>Delivery</Txt><Txt>+₹{bill.delivery.toLocaleString()}</Txt></Box>}
                                                    {bill.discount > 0 && <Box className="flex justify-between text-emerald-600"><Txt>Membership discount</Txt><Txt>-₹{bill.discount.toLocaleString()}</Txt></Box>}
                                                    <Box className="flex justify-between font-bold text-gray-900 pt-1 border-t border-gray-200"><Txt>Total Amount</Txt><Txt>₹{grandTotal.toLocaleString()}</Txt></Box>
                                                </> : <>
                                            {otherBasketItems.length > 0 && <Box className="flex justify-between font-medium text-primary">
                                                    <Txt>Other Basket Items ({otherBasketItems.length})</Txt>
                                                    <Txt>₹{otherBasketTotal.toLocaleString()}</Txt>
                                                </Box>}
                                            <Box className="flex justify-between">
                                                <Txt>Current Item Base</Txt>
                                                <Txt>₹{basePrice.toLocaleString()}</Txt>
                                            </Box>
                                            {fabricPrice > 0 && <Box className="flex justify-between text-indigo-600">
                                                    <Txt>Fabric</Txt>
                                                    <Txt>+₹{fabricPrice.toLocaleString()}</Txt>
                                                </Box>}
                                            {deliveryPrice > 0 && <Box className="flex justify-between text-amber-600">
                                                    <Txt>{deliveryType} Delivery</Txt>
                                                    <Txt>+₹{deliveryPrice.toLocaleString()}</Txt>
                                                </Box>}
                                            {addonsPrice > 0 && <Box className="flex justify-between text-emerald-600">
                                                    <Txt>Style Addons</Txt>
                                                    <Txt>+₹{addonsPrice.toLocaleString()}</Txt>
                                                </Box>}
                                            {customizationsPrice > 0 && <Box className="flex justify-between text-purple-600">
                                                    <Txt>Customizations</Txt>
                                                    <Txt>+₹{customizationsPrice.toLocaleString()}</Txt>
                                                </Box>}
                                            {isTailorAtHome && <Box className="flex justify-between text-sky-600">
                                                    <Txt>Tailor At Home Visit</Txt>
                                                    <Txt>
                                                        {isVisitCoveredInOrder ? <Txt className="text-emerald-600 font-bold">Covered in Order (₹0)</Txt> : `+₹${tailorAtHomePrice.toLocaleString()}`}
                                                    </Txt>
                                                </Box>}
                                            {platformFee > 0 && <Box className="flex justify-between text-gray-500">
                                                    <Txt>Platform Fee</Txt>
                                                    <Txt>+₹{platformFee.toLocaleString()}</Txt>
                                                </Box>}
                                            <Box className="flex justify-between text-gray-400 pb-1 border-b border-gray-200">
                                                <Txt>GST ({gstPercentage}%)</Txt>
                                                <Txt>+₹{taxes.toLocaleString()}</Txt>
                                            </Box>
                                            <Box className="flex justify-between font-bold text-gray-900 pt-1">
                                                <Txt>Total Amount</Txt>
                                                <Txt>₹{grandTotal.toLocaleString()}</Txt>
                                            </Box>
                                            </>}
                                        </Box>
                                    </Box>}
                            </React.Fragment>

                            <Box>
                                <Btn onPress={handleBuyNow} className={cn("w-full py-3.5 rounded-full font-bold text-[16px] flex items-center justify-center gap-2 min-h-[52px]", isMeasurementValid ? "bg-gradient-to-r from-[#8A3FA6] to-[#5A1A78] text-white shadow-[0_14px_28px_-14px_rgba(90,26,120,0.9)] active:scale-[0.98]" : "bg-gradient-to-r from-[#8A3FA6] to-[#5A1A78] text-white opacity-90 shadow-[0_14px_28px_-14px_rgba(90,26,120,0.9)]")}>
                                    {isMeasurementValid ? editBasketIndex != null ? <><Txt>Save Changes</Txt> <I icon={ChevronRight} size={16} /></> : location.state?.fromMultiItemBasket && serviceItems.length > 0 ? <><Txt>Book All ({serviceItems.length + 1})</Txt> <I icon={ChevronRight} size={16} /></> : <><Txt>Book Now</Txt> <I icon={ChevronRight} size={16} /></> : <><Txt>Continue to Measurements</Txt> <I icon={ChevronRight} size={16} /></>}
                                </Btn>
                            </Box>
                        </Box>
                    </Box>}
            </React.Fragment>

            {/* Modals */}
            <StyleAddonModal isOpen={isAddonModalOpen} onClose={() => setIsAddonModalOpen(false)} selectedAddons={selectedAddons} onUpdate={setSelectedAddons} category={serviceData.category} serviceTitle={serviceData.title} directStyleAddons={serviceData.category?.styleAddons || []} />
        </Box></Screen>;
};
export default ServiceDetail;
