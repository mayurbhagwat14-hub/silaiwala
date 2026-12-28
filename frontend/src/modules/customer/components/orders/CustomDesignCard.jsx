import React from 'react';
import { resolveRazorpayKey, createRazorpayInstance } from '../../../../utils/razorpay';
import useOnlinePayment from '../../../../shared/hooks/useOnlinePayment';
import { useNavigate } from 'react-router-dom';
import api from '../../../../utils/api';
import toast from 'react-hot-toast';
import RequestDetailsSheet from './RequestDetailsSheet';
import RequestCard, { requestState } from './RequestCard';

const CustomDesignCard = ({ design, onPaymentSuccess }) => {
    const navigate = useNavigate();
    const [showDetails, setShowDetails] = React.useState(false);

    const onlinePayment = useOnlinePayment();
    const [deliveryRates, setDeliveryRates] = React.useState({ baseFee: 49, perKmRate: 10 });
    const [platformFeePercentage, setPlatformFeePercentage] = React.useState(5);
    const [gstPercentage, setGstPercentage] = React.useState(18);
    const [advancePercentage, setAdvancePercentage] = React.useState(50);
    const [distanceKm, setDistanceKm] = React.useState(null);

    React.useEffect(() => {
        const fetchDistancesAndSettings = async () => {
            if (design.quotationStatus !== 'quoted') return;
            try {
                const res = await api.get('/cms/settings');
                if (res.data.success) {
                    if (res.data.data?.walletConfig?.platformFeePercentage != null) setPlatformFeePercentage(res.data.data.walletConfig.platformFeePercentage);
                    if (res.data.data?.walletConfig?.advancePercentage) setAdvancePercentage(res.data.data.walletConfig.advancePercentage);
                    if (res.data.data?.deliveryRates) setDeliveryRates(res.data.data.deliveryRates);
                    if (res.data.data?.pricing?.gstPercentage !== undefined) setGstPercentage(res.data.data.pricing.gstPercentage);
                }
            } catch (err) { console.error("Failed to fetch settings:", err); }

            if (design.pickupAddress?.location?.coordinates && design.tailor?.location?.coordinates) {
                try {
                    const [uLng, uLat] = design.pickupAddress.location.coordinates;
                    const [tLng, tLat] = design.tailor.location.coordinates;
                    const distRes = await api.post('/distance/calculate', { origin: [tLat, tLng], destination: [uLat, uLng] });
                    if (distRes.data.success) setDistanceKm(distRes.data.data.distance);
                } catch (err) { console.error("Distance API calculation failed", err); }
            }
        };
        fetchDistancesAndSettings();
    }, [design.quotationStatus, design.pickupAddress, design.tailor]);

    let deliveryFee = deliveryRates?.baseFee || 49;
    if (distanceKm !== null && distanceKm > 0 && deliveryRates) deliveryFee = Math.round(deliveryRates.baseFee + (distanceKm * deliveryRates.perKmRate));

    const baseAmount = design.quoteAmount || 0;
    const platformFee = Math.round(baseAmount * (platformFeePercentage / 100));
    const taxableAmount = baseAmount + platformFee;
    const taxes = Math.round(taxableAmount * (gstPercentage / 100));
    const finalTotal = baseAmount + deliveryFee + platformFee + taxes;
    
    const advancePaymentAmount = Math.round(finalTotal * (advancePercentage / 100));
    const remainingPaymentAmount = finalTotal - advancePaymentAmount;

    const handleAcceptAndPay = async (e) => {
        e.preventDefault();
        try {
            const rzpOrderRes = await api.post(`/custom-designs/${design._id}/razorpay`, { finalTotal });
            if (!rzpOrderRes.data.success) throw new Error('Razorpay order creation failed');
            const rzpOrder = rzpOrderRes.data.data;

            const options = {
                key: resolveRazorpayKey(rzpOrder),
                amount: rzpOrder.amount,
                currency: rzpOrder.currency,
                name: "SilaiWala",
                description: "Custom Design Payment",
                order_id: rzpOrder.id,
                handler: async function (response) {
                    try {
                        const verifyRes = await api.post(`/custom-designs/${design._id}/verify`, {
                            razorpay_order_id: response.razorpay_order_id,
                            razorpay_payment_id: response.razorpay_payment_id,
                            razorpay_signature: response.razorpay_signature,
                            finalTotal, deliveryFee, platformFee, taxes
                        });
                        if (verifyRes.data.success) {
                            toast.success("Payment successful! Order created.");
                            if (onPaymentSuccess) onPaymentSuccess();
                        }
                    } catch (err) {
                        toast.error('Payment verification failed.');
                    }
                },
                theme: { color: "#843D9B" }
            };

            const rzp = await createRazorpayInstance(options);
            rzp.on('payment.failed', function (response) { toast.error('Payment failed: ' + response.error.description); });
            rzp.open();
        } catch (err) { toast.error('Failed to initialize payment.'); }
    };



    
    // Action Logic
    // The request stores paymentStatus 'paid' once the advance is paid (advancePaymentStatus lives on the order)
    const isPaid = design.quotationStatus === 'accepted' && (design.paymentStatus === 'paid' || design.advancePaymentStatus === 'paid');
    const hasTracker = isPaid && design.linkedOrderId;

    const navigateToTrack = () => {
        const linkedId = design.linkedOrderId?._id || design.linkedOrderId;
        if (hasTracker && linkedId) navigate(`/user/orders/${linkedId}/track`);
        else setShowDetails(true);
    };

    return (
        <RequestCard
            image={design.images?.[0]}
            title="Custom Design"
            displayId={design.customDesignId}
            createdAt={design.createdAt}
            tailorName={design.tailor?.shopName}
            price={design.quoteAmount}
            state={requestState(design.quotationStatus, isPaid)}
            note={design.quotationStatus === 'rejected' && design.rejectionReason ? `Declined: ${design.rejectionReason}` : design.description}
            onOpen={navigateToTrack}
        >
            {/* Payment Summary Box (Only if quoted) */}
            {design.quotationStatus === 'quoted' && (
                <div className="mt-3 border-t border-[#F3ECF7] pt-3">
                    <div className="bg-gray-50/80 rounded-xl p-3 border border-gray-100 mb-2">
                        <div className="flex justify-between items-center mb-1">
                            <span className="text-[11.5px] font-semibold text-gray-500">Service Quote</span>
                            <span className="text-[11.5px] font-bold text-gray-900">₹{baseAmount}</span>
                        </div>
                        <div className="flex justify-between items-center mb-1">
                            <span className="text-[11.5px] font-semibold text-gray-500">Delivery & Pickup {distanceKm >= 0.1 && `(${distanceKm.toFixed(1)} km)`}</span>
                            <span className="text-[11.5px] font-bold text-gray-900">₹{deliveryFee}</span>
                        </div>
                        <div className="flex justify-between items-center mb-1">
                            <span className="text-[11.5px] font-semibold text-gray-500">Platform Fee</span>
                            <span className="text-[11.5px] font-bold text-gray-900">₹{platformFee}</span>
                        </div>
                        <div className="flex justify-between items-center mb-1">
                            <span className="text-[11.5px] font-semibold text-gray-500">Taxes ({gstPercentage}%)</span>
                            <span className="text-[11.5px] font-bold text-gray-900">₹{taxes}</span>
                        </div>
                        <div className="flex justify-between items-center mt-2 pt-2 border-t border-gray-200">
                            <span className="text-[11.5px] font-black text-gray-900 uppercase">Project Total</span>
                            <span className="text-[11.5px] font-black text-gray-900">₹{finalTotal}</span>
                        </div>
                        <div className="flex justify-between items-center mt-1">
                            <span className="text-[12.5px] font-black text-[#843D9B]">Advance to Pay ({advancePercentage}%)</span>
                            <span className="text-[13.5px] font-black text-[#843D9B]">₹{advancePaymentAmount}</span>
                        </div>
                        <div className="flex justify-between items-center mt-0.5">
                            <span className="text-[10.5px] text-gray-500 font-medium">Pay on Delivery</span>
                            <span className="text-[10.5px] text-gray-500 font-bold">₹{remainingPaymentAmount}</span>
                        </div>
                    </div>
                    {onlinePayment && <button 
                        onClick={handleAcceptAndPay}
                        className="w-full bg-[#843D9B] text-white py-2.5 rounded-[10px] text-[12.5px] font-black uppercase tracking-wider hover:bg-[#6b2a80] transition-colors shadow-sm"
                    >
                        Pay Advance ₹{advancePaymentAmount}
                    </button>}
                </div>
            )}
            <RequestDetailsSheet
                open={showDetails}
                onClose={() => setShowDetails(false)}
                title="Custom Design"
                requestId={design.customDesignId}
                request={design}
                paymentStatus={design.advancePaymentStatus}
            />
        </RequestCard>
    );
};

export default CustomDesignCard;
