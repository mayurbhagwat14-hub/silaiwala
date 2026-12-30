import React from "react";
import Razorpay from "../../../lib/razorpay";
import useOnlinePayment from "../../../shared/hooks/useOnlinePayment";
import { useNavigate } from '../../../lib/nav';
import api from "../../../lib/api";
import toast from '../../../lib/toast';
import RequestDetailsSheet from "./RequestDetailsSheet";
import RequestCard, { requestState } from "./RequestCard";
import { Box, Txt, Btn, Scroll } from '../../ui/primitives';
const CustomDesignCard = ({
  design,
  onPaymentSuccess
}) => {
  const navigate = useNavigate();
  const [showDetails, setShowDetails] = React.useState(false);
  const onlinePayment = useOnlinePayment();
  const [deliveryRates, setDeliveryRates] = React.useState({
    baseFee: 49,
    perKmRate: 10
  });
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
      } catch (err) {
        console.error("Failed to fetch settings:", err);
      }
      if (design.pickupAddress?.location?.coordinates && design.tailor?.location?.coordinates) {
        try {
          const [uLng, uLat] = design.pickupAddress.location.coordinates;
          const [tLng, tLat] = design.tailor.location.coordinates;
          const distRes = await api.post('/distance/calculate', {
            origin: [tLat, tLng],
            destination: [uLat, uLng]
          });
          if (distRes.data.success) setDistanceKm(distRes.data.data.distance);
        } catch (err) {
          console.error("Distance API calculation failed", err);
        }
      }
    };
    fetchDistancesAndSettings();
  }, [design.quotationStatus, design.pickupAddress, design.tailor]);
  let deliveryFee = deliveryRates?.baseFee || 49;
  if (distanceKm !== null && distanceKm > 0 && deliveryRates) deliveryFee = Math.round(deliveryRates.baseFee + distanceKm * deliveryRates.perKmRate);
  const baseAmount = design.quoteAmount || 0;
  const platformFee = Math.round(baseAmount * (platformFeePercentage / 100));
  const taxableAmount = baseAmount + platformFee;
  const taxes = Math.round(taxableAmount * (gstPercentage / 100));
  const finalTotal = baseAmount + deliveryFee + platformFee + taxes;
  const advancePaymentAmount = Math.round(finalTotal * (advancePercentage / 100));
  const remainingPaymentAmount = finalTotal - advancePaymentAmount;
  const handleAcceptAndPay = async e => {
    try {
      const rzpOrderRes = await api.post(`/custom-designs/${design._id}/razorpay`, {
        finalTotal
      });
      if (!rzpOrderRes.data.success) throw new Error('Razorpay order creation failed');
      const rzpOrder = rzpOrderRes.data.data;
      const options = {
        key: rzpOrder.key,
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
              finalTotal,
              deliveryFee,
              platformFee,
              taxes
            });
            if (verifyRes.data.success) {
              toast.success("Payment successful! Order created.");
              if (onPaymentSuccess) onPaymentSuccess();
            }
          } catch (err) {
            toast.error('Payment verification failed.');
          }
        },
        theme: {
          color: "#843D9B"
        }
      };
      const rzp = new Razorpay(options);
      rzp.on('payment.failed', function (response) {
        toast.error('Payment failed: ' + response.error.description);
      });
      rzp.open();
    } catch (err) {
      toast.error('Failed to initialize payment.');
    }
  };

  // Action Logic
  // The request stores paymentStatus 'paid' once the advance is paid (advancePaymentStatus lives on the order)
  const isPaid = design.quotationStatus === 'accepted' && (design.paymentStatus === 'paid' || design.advancePaymentStatus === 'paid');
  const hasTracker = isPaid && design.linkedOrderId;
  const navigateToTrack = () => {
    const linkedId = design.linkedOrderId?._id || design.linkedOrderId;
    if (hasTracker && linkedId) navigate(`/user/orders/${linkedId}/track`);else setShowDetails(true);
  };
  return <RequestCard image={design.images?.[0]} title="Custom Design" displayId={design.customDesignId} createdAt={design.createdAt} tailorName={design.tailor?.shopName} price={design.quoteAmount} state={requestState(design.quotationStatus, isPaid)} note={design.quotationStatus === 'rejected' && design.rejectionReason ? `Declined: ${design.rejectionReason}` : design.description} onOpen={navigateToTrack}>
            {/* Payment Summary Box (Only if quoted) */}
            {design.quotationStatus === 'quoted' && <Box className="mt-3 border-t border-[#F3ECF7] pt-3">
                    <Box className="bg-gray-50/80 rounded-xl p-3 border border-gray-100 mb-2">
                        <Box className="flex justify-between items-center mb-1">
                            <Txt className="text-[11.5px] font-semibold text-gray-500">Service Quote</Txt>
                            <Txt className="text-[11.5px] font-bold text-gray-900">₹{baseAmount}</Txt>
                        </Box>
                        <Box className="flex justify-between items-center mb-1">
                            <Txt className="text-[11.5px] font-semibold text-gray-500">Delivery & Pickup {distanceKm >= 0.1 && `(${distanceKm.toFixed(1)} km)`}</Txt>
                            <Txt className="text-[11.5px] font-bold text-gray-900">₹{deliveryFee}</Txt>
                        </Box>
                        <Box className="flex justify-between items-center mb-1">
                            <Txt className="text-[11.5px] font-semibold text-gray-500">Platform Fee</Txt>
                            <Txt className="text-[11.5px] font-bold text-gray-900">₹{platformFee}</Txt>
                        </Box>
                        <Box className="flex justify-between items-center mb-1">
                            <Txt className="text-[11.5px] font-semibold text-gray-500">Taxes ({gstPercentage}%)</Txt>
                            <Txt className="text-[11.5px] font-bold text-gray-900">₹{taxes}</Txt>
                        </Box>
                        <Box className="flex justify-between items-center mt-2 pt-2 border-t border-gray-200">
                            <Txt className="text-[11.5px] font-black text-gray-900 uppercase">Project Total</Txt>
                            <Txt className="text-[11.5px] font-black text-gray-900">₹{finalTotal}</Txt>
                        </Box>
                        <Box className="flex justify-between items-center mt-1">
                            <Txt className="text-[12.5px] font-black text-[#843D9B]">Advance to Pay ({advancePercentage}%)</Txt>
                            <Txt className="text-[13.5px] font-black text-[#843D9B]">₹{advancePaymentAmount}</Txt>
                        </Box>
                        <Box className="flex justify-between items-center mt-0.5">
                            <Txt className="text-[10.5px] text-gray-500 font-medium">Pay on Delivery</Txt>
                            <Txt className="text-[10.5px] text-gray-500 font-bold">₹{remainingPaymentAmount}</Txt>
                        </Box>
                    </Box>
                    {onlinePayment && <Btn onPress={handleAcceptAndPay} className="w-full bg-[#843D9B] text-white py-2.5 rounded-[10px] text-[12.5px] font-black uppercase tracking-wider hover:bg-[#6b2a80] transition-colors shadow-sm">
                        Pay Advance ₹{advancePaymentAmount}
                    </Btn>}
                </Box>}
            <RequestDetailsSheet open={showDetails} onClose={() => setShowDetails(false)} title="Custom Design" requestId={design.customDesignId} request={design} paymentStatus={design.advancePaymentStatus} />
        </RequestCard>;
};
export default CustomDesignCard;