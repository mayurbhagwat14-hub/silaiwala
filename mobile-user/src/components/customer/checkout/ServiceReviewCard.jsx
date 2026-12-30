// Port of modules/customer/components/checkout/summary/ServiceReviewCard.jsx (converted with scripts/web2rn.js, then reviewed)
import { Linking } from 'react-native';
import React, { useState, useEffect } from "react";
import { useNavigate } from '../../../lib/nav';
import { Shirt, Scissors, Pencil, Search, Trash2, SlidersHorizontal, Layers, ArrowLeftRight, Ruler, CheckCircle2, Eye, EyeOff, PersonStanding, Sparkles, MoveVertical, Star, BadgeCheck, ChevronRight, Home } from "lucide-react-native";
import { safeBack } from "../../../utils/navigation";
import api from "../../../lib/api";
import SafeImage from "../../common/SafeImage";
import SafeImg from "../../common/SafeImg";
import { getImageUrl } from "../../../utils/imageUrl";
import AboutShopModal from "./AboutShopModal";
import { NecklineIcon, SleeveIcon, BottomIcon, EmbroideryIcon, LaceIcon, LiningIcon } from "../service-detail/CustomizationSelector";
import { I, Box, Txt, Btn, Scroll } from '../../ui/primitives';
const openImage = src => { const u = getImageUrl(src); if (/^https?:/.test(u)) Linking.openURL(u); };
const SLOTS = {
  neck: {
    label: 'Neck Design',
    Icon: NecklineIcon
  },
  sleeve: {
    label: 'Sleeve Style',
    Icon: SleeveIcon
  },
  bottom: {
    label: 'Bottom Style',
    Icon: BottomIcon
  },
  length: {
    label: 'Length',
    Icon: ({
      className
    }) => <I icon={MoveVertical} className={className} strokeWidth={1.8} />
  },
  embroidery: {
    label: 'Embroidery Work',
    Icon: EmbroideryIcon
  },
  lacePiping: {
    label: 'Lace / Piping',
    Icon: LaceIcon
  },
  lining: {
    label: 'Inner Lining',
    Icon: LiningIcon
  },
  other: {
    label: 'Customization',
    Icon: ({
      className
    }) => <I icon={Scissors} className={className} strokeWidth={1.8} />
  }
};
const NON_MEASURE_KEYS = ['type', 'notes', 'slipImage', 'image', 'url', 'slipUrl', 'file', 'isConfirmed', 'saveProfile', 'sampleGarment', 'slipAttached', 'data', 'option', 'categoryId', 'garmentType'];
const DELIVERY_DAYS = {
  express: 10,
  premium: 7,
  standard: 15
};

/** White section card with the reference header: purple icon, title, "Edit" on the right. */
export const ReviewCard = ({
  icon: Icon,
  title,
  optional,
  onEdit,
  extra,
  children,
  id
}) => <Box className="scroll-mt-28 rounded-[22px] bg-white p-4 shadow-[0_8px_24px_-18px_rgba(42,15,56,0.45)] ring-1 ring-[#EFE8F4]">
        <Box className="mb-3 flex items-center gap-2.5">
            <Box className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3E9F8] text-[#6A2385]"><I icon={Icon} size={18} strokeWidth={1.9} /></Box>
            <Txt className="min-w-0 flex-1 text-[16px] font-bold leading-tight text-[#1A1523]">
                {title}
                {optional && <Txt className="ml-1 text-[12.5px] font-medium text-gray-500">(Optional)</Txt>}
            </Txt>
            {extra}
            {onEdit && <Btn onPress={onEdit} className="flex shrink-0 items-center gap-1 rounded-full bg-[#F6EEFA] px-2.5 py-1 text-[13px] font-semibold text-[#6A2385] ring-1 ring-[#E4D6EC] hover:bg-[#EDDDF5] cursor-pointer">
                    <I icon={Pencil} size={12} /> Edit
                </Btn>}
        </Box>
        {children}
    </Box>;

/** One garment on the checkout summary: Order Details, Customization Summary, Fabric Details and Measurements cards. */
const ServiceReviewCard = ({
  service,
  config,
  pricing,
  onRemove
}) => {
  const navigate = useNavigate();
  const [tailorData, setTailorData] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showMeasurements, setShowMeasurements] = useState(false);
  const tailorId = service?.tailorId || (typeof service?.tailor === 'object' ? service?.tailor?._id || service?.tailor?.id : service?.tailor);
  useEffect(() => {
    if (!tailorId) return undefined;
    let isMounted = true;
    api.get(`/tailors/${tailorId}`).then(res => {
      if (res.data.success && isMounted) setTailorData(res.data.data);
    }).catch(err => {
      if (err?.name !== 'CanceledError' && err?.code !== 'ERR_CANCELED') {
        console.log('Tailor info fetch notice:', err?.message || err);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [tailorId]);
  if (!service) return null;

  // Back to this service's configuration page
  const editService = () => {
    const sid = service._id || service.id;
    if (sid) navigate(`/user/services/${sid}`);else safeBack(navigate, '/user/services');
  };
  const shopName = tailorData?.shopName || service.tailorName || 'Tailor Partner';
  const rating = Number(tailorData?.rating) || 0;
  const totalReviews = Number(tailorData?.totalReviews) || 0;
  const isHomeVisitSelected = Boolean(config?.isTailorAtHome || config?.measurements?.option === 'visit' || config?.measurements?.type === 'home' || pricing?.tailorAtHome && pricing.tailorAtHome > 0);
  const garmentPrice = (Number(pricing?.base) || 0) + (Number(pricing?.addons) || 0) + (Number(pricing?.fabric) || 0) + (Number(pricing?.customizations) || 0);
  const basePrice = Math.round(Number(pricing?.base) || garmentPrice || Number(pricing?.total) || 0);
  const custs = Object.entries(config?.customizations || {}).filter(([key, val]) => key !== 'fit' && val && val.enabled !== false && (val.name || val.refImage || Number(val.price) > 0));
  const fitName = config?.customizations?.fit?.enabled ? String(config.customizations.fit.name || '').replace(/\s*fit$/i, '') : '';
  const addonsList = Array.isArray(config?.addons) && config.addons.length > 0 ? config.addons : Array.isArray(config?.styleAddons) ? config.styleAddons : [];
  const hasEmbroidery = custs.some(([key]) => key === 'embroidery');
  const style = config?.selectedStyle;
  const deliveryDays = DELIVERY_DAYS[String(config?.deliveryType || 'standard').toLowerCase()] || DELIVERY_DAYS.standard;
  const fabric = config?.selectedFabric;
  const ownFabric = config?.fabricSource !== 'platform';
  const fabricName = ownFabric ? 'My Own Fabric' : fabric?.name || "Tailor's Fabric";
  const fabricSub = ownFabric ? 'I will provide the fabric' : `Bought from ${shopName}`;
  const fabricImage = !ownFabric ? fabric?.image || fabric?.images?.[0] : null;
  const m = config?.measurements || {};
  const measureSub = isHomeVisitSelected ? 'Our executive will take them at your home' : m.type === 'slip' || m.slipImage ? 'Using uploaded measurement slip' : m.type === 'sample' || m.sampleGarment ? 'Using your sample garment' : m.type === 'saved' ? 'Using your saved measurement profile' : 'Entered by you';
  const measureValues = !isHomeVisitSelected ? Object.entries(m.data && typeof m.data === 'object' ? {
    ...m,
    ...m.data
  } : m).filter(([key, val]) => !NON_MEASURE_KEYS.includes(key) && val !== '' && val != null && typeof val !== 'object') : [];
  return <>
            {/* Order details */}
            <ReviewCard icon={Shirt} title="Order Details" onEdit={editService} extra={onRemove && <Btn onPress={e => {
      onRemove();
    }} className="mr-1 flex shrink-0 items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-[13px] font-semibold text-red-500 ring-1 ring-red-100 hover:bg-red-100 cursor-pointer">
                        <I icon={Trash2} size={13} /> Remove
                    </Btn>}>
                <Box className="flex gap-3.5">
                    <Btn onPress={() => openImage(service.image)} className="relative h-[118px] w-[100px] shrink-0 overflow-hidden rounded-2xl bg-[#F6EEFA] ring-1 ring-[#EFE8F4]">
                        <SafeImg src={service.image} alt={service.title} fallbackText={service.title} className="h-full w-full object-cover" />
                        <Box className="absolute bottom-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#1A1523] shadow">
                            <I icon={Search} size={13} />
                        </Box>
                    </Btn>
                    <Box className="flex min-w-0 flex-1 flex-col">
                        <Box className="flex items-start justify-between gap-2">
                            <Txt className="text-[17.5px] font-bold leading-snug text-[#1A1523]">{service.title}</Txt>
                            <Txt className="shrink-0 text-[19.5px] font-extrabold text-[#5A1A78]">₹{basePrice.toLocaleString('en-IN')}</Txt>
                        </Box>
                        <Box className="mt-1 flex items-center gap-1.5 text-[14.5px] text-[#4B4453]">
                            <I icon={Scissors} size={14} className="text-[#6A2385]" /> Stitching Service
                        </Box>
                        <Box className="mt-2 flex flex-wrap gap-1.5">
                            {style && <Box className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-semibold ${style.isCustom ? 'bg-emerald-50 text-emerald-700' : 'bg-[#F3E9F8] text-[#6A2385]'}`}>
                                    <I icon={Sparkles} size={12} /> {style.isCustom ? 'Custom Design' : style.name}
                                </Box>}
                            {hasEmbroidery && <Box className="flex items-center gap-1 rounded-full bg-[#F3E9F8] px-2.5 py-1 text-[13px] font-semibold text-[#6A2385]">
                                    <EmbroideryIcon size={12} color="#6A2385" /> With Embroidery
                                </Box>}
                        </Box>
                        <Txt className="mt-auto pt-2 text-[13px] leading-relaxed text-[#4B4453]">
                            Qty: 1
                            {fitName && <><Txt className="mx-2 text-gray-300">|</Txt>Fit: {fitName}</>}
                            <Txt className="mx-2 text-gray-300">|</Txt>Est. Delivery: {deliveryDays} Days
                        </Txt>
                    </Box>
                </Box>

                {/* Tailor */}
                <Box className="mt-3 flex items-center gap-2.5 rounded-2xl bg-[#FBF7FD] px-3 py-2.5 ring-1 ring-[#F1E8F6]">
                    <Box className="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-[#F6EEFA] ring-2 ring-white">
                        <SafeImage src={tailorData?.user?.profileImage} alt={shopName} className="h-full w-full object-cover" />
                    </Box>
                    <Box className="flex min-w-0 flex-1 items-center gap-1 text-[14px] text-[#4B4453]">
                        <Txt className="truncate">Tailored by <Txt className="font-semibold text-[#1A1523]">{shopName}</Txt></Txt>
                        <I icon={BadgeCheck} size={14} className="shrink-0 fill-[#6A2385] text-white" />
                        {rating > 0 && totalReviews > 0 && <Box className="flex shrink-0 items-center gap-0.5 text-[13px]"><I icon={Star} size={11} className="fill-[#F5A623] text-[#F5A623]" />{rating.toFixed(1)}</Box>}
                    </Box>
                    <Btn onPress={() => setIsModalOpen(true)} className="flex shrink-0 items-center text-[13.5px] font-semibold text-[#6A2385] cursor-pointer">
                        Profile <I icon={ChevronRight} size={13} />
                    </Btn>
                </Box>
            </ReviewCard>

            {/* Customization summary */}
            <ReviewCard icon={SlidersHorizontal} title="Customization Summary" onEdit={editService}>
                {custs.length > 0 ? <Box className="grid grid-cols-2 gap-2">
                        {custs.map(([key, val]) => {
          const slot = SLOTS[key] || {
            label: key,
            Icon: SLOTS.other.Icon
          };
          const SlotIcon = slot.Icon;
          return <Box key={key} className="flex min-w-0 items-center gap-2 rounded-2xl bg-[#FBF7FD] p-2.5 ring-1 ring-[#F1E8F6]">
                                    <Box className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#6A2385] ring-1 ring-[#EFE8F4]">
                                        <SlotIcon size={20} color="#6A2385" className="h-5 w-5 text-[#6A2385]" strokeWidth={1.5} />
                                    </Box>
                                    <Box className="min-w-0">
                                        <Txt className="truncate text-[13.5px] font-bold text-[#1A1523]">{slot.label}</Txt>
                                        <Txt className="truncate text-[12.5px] capitalize text-[#4B4453]">{val.name || 'Custom spec'}</Txt>
                                    </Box>
                                </Box>;
        })}
                    </Box> : <Txt className="text-[14px] text-gray-500">No customizations selected — standard design.</Txt>}
                {addonsList.length > 0 && <Box className="mt-3 flex flex-wrap gap-1.5">
                        {addonsList.map((addon, i) => <Txt key={addon._id || i} className="rounded-full bg-[#F6EEFA] px-2.5 py-1 text-[13px] font-semibold text-[#6A2385]">
                                + {addon.name || addon.title}
                            </Txt>)}
                    </Box>}
            </ReviewCard>

            {/* Fabric */}
            <ReviewCard icon={Layers} title="Fabric Details" onEdit={editService}>
                <Box className="flex items-center gap-3.5">
                    <SafeImg src={fabricImage} alt={fabricName} className="h-[64px] w-[88px] shrink-0 rounded-2xl object-cover ring-1 ring-[#EFE8F4]" fallback={<Box className="relative h-[64px] w-[88px] shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-[#C27BD8] via-[#8E3FA8] to-[#5A1A78]">
                                <Box className="absolute -left-4 top-2 h-16 w-28 rotate-12 rounded-[50%] bg-white/15" />
                                <Box className="absolute -right-6 bottom-0 h-12 w-24 -rotate-12 rounded-[50%] bg-black/10" />
                            </Box>} />
                    <Box className="min-w-0 flex-1">
                        <Txt className="truncate text-[15.5px] font-bold text-[#1A1523]">{fabricName}</Txt>
                        <Txt className="text-[13.5px] text-[#4B4453]">{fabricSub}</Txt>
                    </Box>
                    <Btn onPress={editService} className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[13.5px] font-semibold text-[#6A2385] ring-1 ring-[#D9C2E6] hover:bg-[#F8F1FB] cursor-pointer">
                        <I icon={ArrowLeftRight} size={14} /> Change
                    </Btn>
                </Box>
            </ReviewCard>

            {/* Measurements */}
            <ReviewCard icon={Ruler} title="Measurements" onEdit={editService}>
                <Box className="rounded-2xl bg-[#FBF7FD] p-3 ring-1 ring-[#F1E8F6]">
                    <Box className="flex items-center gap-3">
                        <Box className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#6A2385] ring-1 ring-[#EFE8F4]">
                            {isHomeVisitSelected ? <I icon={Home} size={20} strokeWidth={1.7} /> : <I icon={PersonStanding} size={22} strokeWidth={1.7} />}
                        </Box>
                        <Box className="min-w-0 flex-1">
                            <Box className="flex items-center gap-1.5 text-[15px] font-bold text-[#1A1523]">
                                <I icon={CheckCircle2} size={16} className="shrink-0 fill-emerald-500 text-white" />
                                {isHomeVisitSelected ? 'Home Visit Booked' : 'Measurements Provided'}
                            </Box>
                            <Txt className="text-[13.5px] text-[#4B4453]">{measureSub}</Txt>
                        </Box>
                        {measureValues.length > 0 && <Btn onPress={() => setShowMeasurements(v => !v)} className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[13.5px] font-semibold text-[#6A2385] ring-1 ring-[#D9C2E6] cursor-pointer">
                                {showMeasurements ? <I icon={EyeOff} size={14} /> : <I icon={Eye} size={14} />} {showMeasurements ? 'Hide' : 'View'}
                            </Btn>}
                    </Box>
                    {showMeasurements && <Box className="mt-3 grid grid-cols-3 gap-1.5 border-t border-[#F3ECF7] pt-3">
                            {measureValues.map(([key, val]) => <Box key={key} className="rounded-xl bg-white px-2 py-1.5 ring-1 ring-[#EFE8F4]">
                                    <Txt className="truncate text-[12px] capitalize text-gray-500">{key.replace(/_/g, ' ')}</Txt>
                                    <Txt className="text-[14px] font-semibold text-[#1A1523]">{String(val)}</Txt>
                                </Box>)}
                        </Box>}
                </Box>
            </ReviewCard>

            <AboutShopModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} tailor={tailorData} tailorId={tailorId} />
        </>;
};
export default ServiceReviewCard;
