import React from 'react';
import { X, Star, MapPin, Award, CheckCircle2, ChevronRight, Scissors, Phone, Clock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import SafeImage from '../../../../../components/Common/SafeImage';

const AboutShopModal = ({ isOpen, onClose, tailor, tailorId }) => {
    const navigate = useNavigate();

    if (!isOpen) return null;

    const resolvedId = tailor?._id || tailor?.id || tailor?.user?._id || tailorId;
    const shopName = tailor?.shopName || 'Expert Tailor Shop';
    const profileImage = tailor?.user?.profileImage || tailor?.profileImage;
    const rating = tailor?.rating || 4.8;
    const totalReviews = tailor?.totalReviews || 320;
    const experience = tailor?.experienceInYears ? `${tailor.experienceInYears}+ Years Exp.` : '8+ Years Exp.';
    const bio = tailor?.bio || 'Dedicated to crafting high-quality bespoke garments, custom bridal fits, and fine alterations with master level precision.';
    const specializations = tailor?.specializations && tailor.specializations.length > 0 
        ? tailor.specializations 
        : ['Custom Fit', 'Bridal Suits', 'Designer Stitching', 'Express Alterations'];
    
    const address = tailor?.location?.address || tailor?.location?.city 
        ? `${tailor?.location?.address || ''} ${tailor?.location?.city || ''}`.trim()
        : 'Available in Your Area';

    return (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[1000] flex items-end sm:items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
            <div
                className="relative w-full max-w-md overflow-hidden rounded-[26px] bg-white shadow-2xl animate-in slide-in-from-bottom-4 duration-200"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="px-5 pb-5 pt-4">
                    {/* Top bar */}
                    <div className="mb-4 flex items-center justify-between">
                        <span className="rounded-full bg-[#F6EEFA] px-2.5 py-1 text-[11.5px] font-bold uppercase tracking-widest text-[#6A2385]">
                            Shop Profile
                        </span>
                        <button
                            onClick={onClose}
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-gray-600 transition-colors hover:bg-gray-200"
                            aria-label="Close"
                        >
                            <X size={16} />
                        </button>
                    </div>

                    {/* Avatar & name */}
                    <div className="flex items-center gap-3.5">
                        <div className="relative shrink-0">
                            <SafeImage
                                src={profileImage}
                                alt={shopName}
                                className="h-16 w-16 rounded-2xl bg-[#F6EEFA] object-cover ring-1 ring-[#EFE8F4]"
                            />
                            <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-green-500 text-white ring-2 ring-white">
                                <CheckCircle2 size={11} />
                            </span>
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                                <h3 className="truncate text-[18.5px] font-bold leading-tight text-[#1A1523]">{shopName}</h3>
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F6EEFA] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#6A2385]">
                                    <CheckCircle2 size={10} className="fill-[#6A2385] text-white" />
                                    Verified
                                </span>
                            </div>
                            <p className="mt-0.5 flex items-center gap-1 truncate text-[13.5px] text-gray-500">
                                <Scissors size={12} className="shrink-0 text-[#6A2385]" /> {shopName}
                            </p>
                        </div>
                    </div>

                    {/* Stats */}
                    <div className="mt-4 flex items-center gap-4 border-y border-[#F1E8F6] py-3">
                        <div className="flex flex-1 items-center gap-2">
                            <Star size={16} className="shrink-0 fill-amber-400 text-amber-400" />
                            <div>
                                <p className="text-[14.5px] font-bold text-[#1A1523]">{rating} <span className="text-[12.5px] font-normal text-gray-400">({totalReviews})</span></p>
                                <p className="text-[11.5px] text-gray-400">Rating</p>
                            </div>
                        </div>
                        <span className="h-8 w-px bg-[#F1E8F6]" />
                        <div className="flex flex-1 items-center gap-2">
                            <Award size={16} className="shrink-0 text-[#6A2385]" />
                            <div>
                                <p className="text-[14.5px] font-bold text-[#1A1523]">{experience}</p>
                                <p className="text-[11.5px] text-gray-400">Experience</p>
                            </div>
                        </div>
                    </div>

                    {/* About */}
                    <div className="mt-4">
                        <h4 className="text-[13.5px] font-bold text-[#1A1523]">About Shop</h4>
                        <p className="mt-1 text-[14px] leading-relaxed text-gray-600">{bio}</p>
                    </div>

                    {/* Specializations */}
                    <div className="mt-4">
                        <h4 className="text-[13.5px] font-bold text-[#1A1523]">Specializations</h4>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {specializations.map((spec, i) => (
                                <span
                                    key={i}
                                    className="rounded-full bg-[#F6EEFA] px-2.5 py-1 text-[12.5px] font-semibold text-[#6A2385]"
                                >
                                    ✨ {spec}
                                </span>
                            ))}
                        </div>
                    </div>

                    {/* Location */}
                    {address && (
                        <div className="mt-4 flex items-start gap-2 text-[13.5px] text-gray-500">
                            <MapPin size={14} className="mt-0.5 shrink-0 text-[#6A2385]" />
                            <span className="leading-relaxed">{address}</span>
                        </div>
                    )}

                    {/* Actions */}
                    <div className="mt-5 flex gap-2">
                        {resolvedId && (
                            <button
                                onClick={() => {
                                    onClose();
                                    navigate(`/user/tailor/${resolvedId}`);
                                }}
                                className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#8A3FA6] to-[#5A1A78] py-3 text-[14.5px] font-bold text-white shadow-[0_12px_24px_-12px_rgba(90,26,120,0.9)] transition-all active:scale-[0.98]"
                            >
                                Visit Full Shop Profile <ChevronRight size={15} />
                            </button>
                        )}
                        <button
                            onClick={onClose}
                            className="rounded-full bg-gray-100 px-5 py-3 text-[14.5px] font-semibold text-gray-700 transition-all hover:bg-gray-200"
                        >
                            Close
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AboutShopModal;
