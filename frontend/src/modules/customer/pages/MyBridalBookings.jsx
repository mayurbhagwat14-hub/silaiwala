import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Crown, Loader2, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../utils/api';
import { getImageUrl } from '../../../utils/imageUrl';
import { BRIDAL_STATUS, TONE_CLASSES, apiError, formatDate, formatINR, isCancelError } from '../utils/bridal';
import { safeBack } from '../../../utils/navigation';

const PLACEHOLDER = 'https://placehold.co/120x150/f3e9f9/6a2a8c?text=Bridal';

const MyBridalBookings = () => {
    const navigate = useNavigate();
    const [bookings, setBookings] = useState([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        (async () => {
            try {
                const res = await api.get('/bridal/bookings/me');
                setBookings(res.data?.data || []);
            } catch (e) {
                if (!isCancelError(e)) toast.error(apiError(e, 'Could not load bookings'));
            } finally {
                setIsLoading(false);
            }
        })();
    }, []);

    return (
        <div className="min-h-screen bg-[#FBF9FC] pb-24 font-sans text-[#1E1529]">
            <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-[#F3ECF7] bg-white/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur">
                <button type="button" onClick={() => safeBack(navigate, '/user/profile')} aria-label="Go back" className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#F5EEF9]"><ArrowLeft size={21} /></button>
                <h1 className="flex-1 text-[18.5px] font-bold">My Bridal Bookings</h1>
                <button type="button" onClick={() => navigate('/user/bridal')} className="flex items-center gap-1 text-[14px] font-semibold text-[#6A2A8C]"><Plus size={15} /> New</button>
            </header>

            <div className="mx-auto max-w-xl space-y-3 px-4 pt-4">
                {isLoading ? (
                    <div className="flex justify-center py-16"><Loader2 className="animate-spin text-[#6A2A8C]" size={26} /></div>
                ) : bookings.length === 0 ? (
                    <div className="rounded-2xl bg-white p-8 text-center ring-1 ring-[#F0E6F6]">
                        <Crown className="mx-auto text-[#C9A8DB]" size={36} />
                        <p className="mt-3 text-[16px] font-bold">No bridal bookings yet</p>
                        <p className="mt-1 text-[13.5px] text-gray-500">Book all your wedding outfits in one request.</p>
                        <button type="button" onClick={() => navigate('/user/bridal')} className="mt-4 rounded-xl bg-[#6A2A8C] px-5 py-3 text-[15px] font-semibold text-white">Book Bridal Stitching</button>
                    </div>
                ) : (
                    bookings.map((b) => {
                        const st = BRIDAL_STATUS[b.status] || BRIDAL_STATUS.pending_review;
                        const count = b.items?.reduce((s, i) => s + (i.quantity || 1), 0) || 0;
                        return (
                            <button key={b._id} type="button" onClick={() => navigate(`/user/bridal/bookings/${b._id}`)} className="flex w-full gap-3 rounded-2xl bg-white p-3.5 text-left ring-1 ring-[#F0E6F6]">
                                <img src={getImageUrl(b.items?.[0]?.outfitImage) || PLACEHOLDER} alt="" className="h-20 w-16 shrink-0 rounded-xl object-cover" />
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="truncate text-[15px] font-bold">{b.bookingId}</p>
                                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-bold ring-1 ${TONE_CLASSES[st.tone]}`}>{st.label}</span>
                                    </div>
                                    <p className="mt-0.5 truncate text-[13.5px] text-gray-600">{b.items?.map((i) => i.outfitName).join(', ')}</p>
                                    <p className="mt-1 text-[12.5px] text-gray-400">{count} outfit{count > 1 ? 's' : ''} · Delivery {formatDate(b.confirmedDeliveryDate || b.requestedDeliveryDate)}</p>
                                    <p className="mt-1 text-[14.5px] font-bold">{formatINR(b.pricing?.totalAmount)}</p>
                                </div>
                                <ChevronRight size={18} className="mt-1 shrink-0 text-gray-400" />
                            </button>
                        );
                    })
                )}
            </div>
        </div>
    );
};

export default MyBridalBookings;
