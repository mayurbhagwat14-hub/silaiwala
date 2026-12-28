import React from 'react';
import { resolveRazorpayKey, createRazorpayInstance } from '../../../../utils/razorpay';
import useOnlinePayment from '../../../../shared/hooks/useOnlinePayment';
import { useNavigate } from 'react-router-dom';
import api from '../../../../utils/api';
import toast from 'react-hot-toast';
import RequestDetailsSheet from './RequestDetailsSheet';
import RequestCard, { requestState } from './RequestCard';

const AlterationCard = ({ alteration, onPaymentSuccess }) => {
    const navigate = useNavigate();
    const [showDetails, setShowDetails] = React.useState(false);

    const onlinePayment = useOnlinePayment();
    const [deliveryRates, setDeliveryRates] = React.useState({ baseFee: 49, perKmRate: 10 });
    const [platformFeePercentage, setPlatformFeePercentage] = React.useState(5);
    const [gstPercentage, setGstPercentage] = React.useState(18);
    const [distanceKm, setDistanceKm] = React.useState(null);

    React.useEffect(() => {
        const fetchDistancesAndSettings = async () => {
            if (alteration.quotationStatus !== 'quoted') return;
            try {
                const res = await api.get('/cms/settings');
                if (res.data.success) {
                    if (res.data.data?.walletConfig?.platformFeePercentage != null) setPlatformFeePercentage(res.data.data.walletConfig.platformFeePercentage);
                    if (res.data.data?.deliveryRates) setDeliveryRates(res.data.data.deliveryRates);
                    if (res.data.data?.pricing?.gstPercentage !== undefined) setGstPercentage(res.data.data.pricing.gstPercentage);
                }
            } catch (err) { console.error("Failed to fetch settings:", err); }

            if (alteration.pickupAddress?.location?.coordinates && alteration.tailor?.location?.coordinates) {
                try {
                    const [uLng, uLat] = alteration.pickupAddress.location.coordinates;
                    const [tLng, tLat] = alteration.tailor.location.coordinates;
                    const distRes = await api.post('/distance/calculate', { origin: [tLat, tLng], destination: [uLat, uLng] });
                    if (distRes.data.success) setDistanceKm(distRes.data.data.distance);
                } catch (err) { console.error("Distance API calculation failed", err); }
            }
        };
        fetchDistancesAndSettings();
    }, [alteration.quotationStatus, alteration.pickupAddress, alteration.tailor]);

    let deliveryFee = deliveryRates?.baseFee || 49;
    if (distanceKm !== null && distanceKm > 0 && deliveryRates) deliveryFee = Math.round(deliveryRates.baseFee + (distanceKm * deliveryRates.perKmRate));

    const baseAmount = alteration.quoteAmount || 0;
    const platformFee = Math.round(baseAmount * (platformFeePercentage / 100));
    const taxableAmount = baseAmount + platformFee;
    const taxes = Math.round(taxableAmount * (gstPercentage / 100));
    const finalTotal = baseAmount + deliveryFee + platformFee + taxes;

    const handleAcceptAndPay = async (e) => {
        e.preventDefault();
        try {
            const rzpOrderRes = await api.post(`/alterations/${alteration._id}/razorpay`, { finalTotal });
            if (!rzpOrderRes.data.success) throw new Error('Razorpay order creation failed');
            const rzpOrder = rzpOrderRes.data.data;

            const options = {
                key: resolveRazorpayKey(rzpOrder),
                amount: rzpOrder.amount,
                currency: rzpOrder.currency,
                name: "SilaiWala",
                description: "Alteration Payment",
                order_id: rzpOrder.id,
                handler: async function (response) {
                    try {
                        const verifyRes = await api.post(`/alterations/${alteration._id}/verify`, {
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
    const isPaid = alteration.quotationStatus === 'accepted' && alteration.paymentStatus === 'paid';
    const hasTracker = isPaid && alteration.linkedOrderId;

    const navigateToTrack = () => {
        const linkedId = alteration.linkedOrderId?._id || alteration.linkedOrderId;
        if (hasTracker && linkedId) navigate(`/user/orders/${linkedId}/track`);
        else setShowDetails(true);
    };

    return (
        <RequestCard
            image={alteration.images?.[0]}
            title="Garment Alteration"
            displayId={alteration.alterationId}
            createdAt={alteration.createdAt}
            tailorName={alteration.tailor?.shopName}
            price={alteration.quoteAmount}
            state={requestState(alteration.quotationStatus, isPaid)}
            note={alteration.quotationStatus === 'rejected' && alteration.rejectionReason ? `Declined: ${alteration.rejectionReason}` : alteration.description}
            onOpen={navigateToTrack}
        >
            {/* Payment Summary Box (Only if quoted) */}
            {alteration.quotationStatus === 'quoted' && (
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
                            <span className="text-[12.5px] font-black text-gray-900">Final Total</span>
                            <span className="text-[13.5px] font-black text-[#843D9B]">₹{finalTotal}</span>
                        </div>
                    </div>
                    {onlinePayment && <button 
                        onClick={handleAcceptAndPay}
                        className="w-full bg-[#843D9B] text-white py-2.5 rounded-[10px] text-[12.5px] font-black uppercase tracking-wider hover:bg-[#6b2a80] transition-colors shadow-sm"
                    >
                        Accept & Pay ₹{finalTotal}
                    </button>}
                </div>
            )}
            <RequestDetailsSheet
                open={showDetails}
                onClose={() => setShowDetails(false)}
                title="Garment Alteration"
                requestId={alteration.alterationId}
                request={alteration}
                paymentStatus={alteration.paymentStatus}
            />
        </RequestCard>
    );
};

export default AlterationCard;
