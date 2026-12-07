// Delivery partner: one task from offer → pickup → delivery → done.
// Screens follow the "Pickup & Delivery Flow" mockup; every backend call and rule is the same
// as before (arrival generates the OTP, photo + OTP to pick up, OTP + photo (+ payment for COD) to deliver).
import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useOutletContext } from 'react-router-dom';
import { useJsApiLoader } from '@react-google-maps/api';
import toast from 'react-hot-toast';
import {
  Phone, MapPin, Package, CreditCard, Route, Clock, Navigation, RectangleEllipsis, RotateCw, X,
  IndianRupee, Wallet, QrCode, Banknote, AlertTriangle,
} from 'lucide-react';
import { safeBack } from '../../../utils/navigation';
import CancellationModal from '../components/CancellationModal';
import { googleNavUrl } from '../utils/taskStops';
import { formatPrice } from '../../../shared/utils/helpers';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import { useDeliveryTracking } from '../../../shared/hooks/useDeliveryTracking';
import useSocketStore from '../../../store/socketStore';
import useAuthStore from '../../../store/authStore';
import { pickPhotoFromInput, ensurePhotoDataUrl } from '../utils/pickDeliveryPhoto';
import { GOOGLE_MAPS_LIBRARIES, GOOGLE_MAPS_API_KEY } from '../../../config/maps';
import { PageHeader, Card, Pill, PrimaryButton, OutlineButton, Loading, SegmentTabs, Sheet, textareaClass } from '../components/ui';
import {
  ShopIllustration, PhoneShieldIllustration, SuccessBadge, OtpBoxes, PhotoCapture, SignaturePad, InfoRow,
} from '../components/flow/FlowParts';
import { shortOrderId, packageLabel, paymentLabel, money, earningOf } from '../utils/format';
import { isPendingAcceptanceTask } from '../utils/taskStatus';

const apiErr = (err, fallback = 'Something went wrong') =>
  err?.response?.data?.message ||
  err?.response?.data?.error ||
  (Array.isArray(err?.response?.data?.errors) ? err.response.data.errors.join(', ') : null) ||
  err?.message ||
  fallback;

const isValidMapCoord = (lat, lng) => {
  const la = Number(lat);
  const ln = Number(lng);
  return Number.isFinite(la) && Number.isFinite(ln) && la !== 0 && ln !== 0 && Math.abs(la) <= 90 && Math.abs(ln) <= 180;
};

const PICKUP_STATUSES = ['pending', 'ready_for_pickup', 'ready-for-pickup', 'ready-for-delivery', 'fabric-ready-for-pickup', 'assigned', 'accepted'];
const DELIVERY_STATUSES = ['picked-up', 'picked_up', 'picked-up-from-tailor', 'fabric-picked-up', 'out-for-delivery', 'out_for_delivery', 'shipped'];

const formatDeliveryAddress = (addr) => {
  if (!addr) return 'Address not provided';
  if (typeof addr === 'string') return addr;
  if (typeof addr.address === 'string' && addr.address) return addr.address;
  const parts = [addr.street, addr.city, addr.state, addr.zipCode].filter(Boolean);
  if (parts.length > 0) return parts.join(', ');
  if (addr.receiverName || addr.name) return `${addr.receiverName || addr.name}${addr.phone ? ` (${addr.phone})` : ''}`;
  return 'Address not provided';
};

/** Pickup / delivery party card from the "Order Details" mockup */
const StopCard = ({ title, name, address, phone, tone = 'purple', done = false }) => (
  <Card className={`p-3.5 ${done ? 'opacity-60' : ''}`}>
    <div className="flex items-start gap-3">
      <MapPin size={20} className={`mt-0.5 shrink-0 ${tone === 'red' ? 'text-rose-500' : 'text-[#6A2A8C]'}`} fill="currentColor" fillOpacity={0.15} />
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-semibold text-gray-500">{title}{done && <span className="ml-1.5 text-emerald-600">· Done</span>}</p>
        <p className="truncate text-[16.5px] font-bold">{name || '—'}</p>
        <p className="mt-0.5 text-[14px] leading-snug text-[#4B3A57]">{address}</p>
      </div>
      {phone ? (
        <a href={`tel:${phone}`} aria-label={`Call ${name}`} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#6A2A8C] ring-1 ring-[#E3D0F0] hover:bg-[#F5EEF9]">
          <Phone size={17} />
        </a>
      ) : null}
    </div>
  </Card>
);

const CenterScreen = ({ children }) => <div className="px-5 pb-36 pt-2 text-center">{children}</div>;

/** Bottom action bar that stays above the phone's home indicator */
const ActionBar = ({ children }) => (
  <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#F0E6F6] bg-white/95 backdrop-blur">
    <div className="mx-auto max-w-md space-y-2 px-4 pb-[max(env(safe-area-inset-bottom),14px)] pt-3 md:max-w-2xl">{children}</div>
  </div>
);

const DeliveryOrderDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { socket } = useSocketStore();
  const outletCtx = useOutletContext();
  const { layoutLocationCoords } = outletCtx || {};

  const { isLoaded: localIsLoaded } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: GOOGLE_MAPS_API_KEY,
    libraries: GOOGLE_MAPS_LIBRARIES,
  });
  const isLoaded = outletCtx?.isLoaded !== undefined ? outletCtx.isLoaded : localIsLoaded;

  const {
    fetchOrderById, resendDeliveryOtp, isLoadingOrder, isUpdatingOrderStatus, updateOrderStatus,
    completeDeliveryFlow, cancelOrder, rejectOrder, deliveryBoy,
  } = useDeliveryAuthStore();

  const [order, setOrder] = useState(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [otpValue, setOtpValue] = useState('');
  const [deliveryPhoto, setDeliveryPhoto] = useState(null);
  const [pickupPhoto, setPickupPhoto] = useState(null);
  const [signature, setSignature] = useState(null);
  const [deliveryNote, setDeliveryNote] = useState('');
  const [proofTab, setProofTab] = useState('photo');
  const [eta, setEta] = useState(null);
  const [distanceRemaining, setDistanceRemaining] = useState(null);
  const [hasArrived, setHasArrived] = useState(false);
  const [paymentSelection, setPaymentSelection] = useState(null);
  const [currentLocation, setCurrentLocation] = useState(layoutLocationCoords || null);
  const [showSuccess, setShowSuccess] = useState(false);
  const [justPickedUp, setJustPickedUp] = useState(false);
  const [view, setView] = useState('verify'); // sub-step after arrival: verify | otp | proof
  const [isResending, setIsResending] = useState(false);
  const [showQRModal, setShowQRModal] = useState(false);
  const [showCashModal, setShowCashModal] = useState(false);
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [isCancellationModalOpen, setIsCancellationModalOpen] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [totalTripDistanceKm, setTotalTripDistanceKm] = useState(null);
  const [photoProcessing, setPhotoProcessing] = useState(false);

  const cameraRef = useRef(null);
  const galleryRef = useRef(null);

  // ── Phase & stops (same rules as before) ──
  const getPhase = () => {
    if (!order) return null;
    const s = String(order.status || '').toLowerCase();
    const rawS = String(order.rawStatus || order.status || '').toLowerCase();
    if (PICKUP_STATUSES.includes(s) || PICKUP_STATUSES.includes(rawS)) return 'pickup';
    if (DELIVERY_STATUSES.includes(s) || DELIVERY_STATUSES.includes(rawS)) return 'delivery';
    return 'pickup';
  };
  const currentPhase = getPhase();
  const isFabricPickup = order?.taskType === 'fabric-pickup';

  const tailorLat = order?.vendorLatitude || order?.tailor?.location?.coordinates?.[1];
  const tailorLng = order?.vendorLongitude || order?.tailor?.location?.coordinates?.[0];
  const customerLat = order?.latitude || order?.deliveryAddress?.location?.coordinates?.[1];
  const customerLng = order?.longitude || order?.deliveryAddress?.location?.coordinates?.[0];
  const tailorAddress = order?.vendorAddress || order?.tailor?.location?.address;
  const customerAddress = formatDeliveryAddress(order?.address || order?.deliveryAddress);
  const tailorPhone = order?.vendorPhone || order?.tailor?.phone;
  const customerPhone = order?.phone || order?.customerPhone;

  const pickupName = isFabricPickup ? (order?.customerName || order?.customer) : (order?.vendorName || order?.tailor?.shopName);
  const pickupAddress = isFabricPickup ? customerAddress : tailorAddress;
  const pickupLatRaw = isFabricPickup ? customerLat : tailorLat;
  const pickupLngRaw = isFabricPickup ? customerLng : tailorLng;
  const pickupLat = isValidMapCoord(pickupLatRaw, pickupLngRaw) ? pickupLatRaw : null;
  const pickupLng = isValidMapCoord(pickupLatRaw, pickupLngRaw) ? pickupLngRaw : null;
  const pickupPhone = isFabricPickup ? customerPhone : tailorPhone;

  const dropoffName = isFabricPickup ? (order?.vendorName || order?.tailor?.shopName) : (order?.customerName || order?.customer);
  const dropoffAddress = isFabricPickup ? tailorAddress : customerAddress;
  const dropoffLatRaw = isFabricPickup ? tailorLat : customerLat;
  const dropoffLngRaw = isFabricPickup ? tailorLng : customerLng;
  const dropoffLat = isValidMapCoord(dropoffLatRaw, dropoffLngRaw) ? dropoffLatRaw : null;
  const dropoffLng = isValidMapCoord(dropoffLatRaw, dropoffLngRaw) ? dropoffLngRaw : null;
  const dropoffPhone = isFabricPickup ? tailorPhone : customerPhone;

  const { user } = useAuthStore();
  const dBoyId = user?.id || user?._id || deliveryBoy?.id || deliveryBoy?._id;
  const liveLocation = useDeliveryTracking(dBoyId, order ? [order] : []);
  const sameId = (v) => v && String(v?._id || v) === String(dBoyId);
  const isAssignedToMe = Boolean(order && dBoyId && (
    sameId(order.deliveryPartner) || sameId(order.pickupPartner) || sameId(order.dropoffPartner) || sameId(order.deliveryBoyId)
  ));
  const isOpenPoolTask = order && !order.deliveryPartner && !order.pickupPartner && !order.deliveryBoyId
    && (order.rawStatus === 'ready_for_pickup' || order.status === 'pending' || order.rawStatus === 'searching-delivery-partner');
  // A request sent to me (broadcast candidate / pre-assigned) that I haven't accepted yet → show Accept / Skip
  const isMyPendingRequest = Boolean(order && dBoyId && isPendingAcceptanceTask(order, { _id: dBoyId }));
  const isAvailableTask = Boolean(isOpenPoolTask || isMyPendingRequest);

  // useDeliveryTracking returns a new object every render — depend on the numbers only and skip
  // identical values, otherwise this effect re-renders forever (that froze navigation away from here).
  const liveLat = liveLocation?.lat;
  const liveLng = liveLocation?.lng;
  useEffect(() => {
    if (liveLat && liveLng) {
      setCurrentLocation((prev) => (prev?.lat === liveLat && prev?.lng === liveLng ? prev : { lat: liveLat, lng: liveLng }));
    } else if (layoutLocationCoords?.lat) {
      setCurrentLocation((prev) => (prev?.lat ? prev : layoutLocationCoords));
    }
  }, [liveLat, liveLng, layoutLocationCoords?.lat, layoutLocationCoords?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  // Trip distance (for accept) + distance / ETA from the rider to the current stop
  useEffect(() => {
    const hasPickup = (pickupLat && pickupLng) || pickupAddress;
    const hasDropoff = (dropoffLat && dropoffLng) || dropoffAddress;
    if (!hasPickup || !hasDropoff || !isLoaded || !window.google) return;
    const service = new window.google.maps.DirectionsService();
    const pickupLoc = pickupLat && pickupLng ? { lat: Number(pickupLat), lng: Number(pickupLng) } : pickupAddress;
    const dropoffLoc = dropoffLat && dropoffLng ? { lat: Number(dropoffLat), lng: Number(dropoffLng) } : dropoffAddress;
    const hasCurrent = currentLocation?.lat && currentLocation?.lng;
    const route = (req, onOk) => {
      const modes = [window.google.maps.TravelMode.DRIVING, window.google.maps.TravelMode.TWO_WHEELER].filter(Boolean);
      const tryMode = (i) => {
        if (i >= modes.length) return;
        service.route({ ...req, travelMode: modes[i] }, (result, status) => {
          if (status === window.google.maps.DirectionsStatus.OK) onOk(result.routes[0].legs[0]);
          else tryMode(i + 1);
        });
      };
      tryMode(0);
    };
    route({ origin: pickupLoc, destination: dropoffLoc }, (leg) => {
      setTotalTripDistanceKm(leg.distance.value / 1000);
      if (!hasCurrent) {
        setDistanceRemaining(leg.distance.value);
        setEta(leg.duration.text);
      }
    });
    if (hasCurrent) {
      route(
        { origin: { lat: Number(currentLocation.lat), lng: Number(currentLocation.lng) }, destination: currentPhase === 'pickup' ? pickupLoc : dropoffLoc },
        (leg) => {
          setDistanceRemaining(leg.distance.value);
          setEta(leg.duration.text);
        }
      );
    }
  }, [pickupLat, pickupLng, dropoffLat, dropoffLng, pickupAddress, dropoffAddress, currentLocation?.lat, currentLocation?.lng, isLoaded, currentPhase]);

  const loadOrder = useCallback(async () => {
    try {
      const response = await fetchOrderById(id);
      setOrder(response || null);
      const s = String(response?.status || '').toLowerCase();
      const rawS = String(response?.rawStatus || response?.status || '').toLowerCase();
      const isDeliveryPhase = DELIVERY_STATUSES.includes(s) || DELIVERY_STATUSES.includes(rawS);
      // Fabric C→T drop-off keeps its stage on pickupDeliveryStatus (same partner)
      const arrived = isDeliveryPhase
        ? [response?.deliveryStatus, response?.dropoffDeliveryStatus, response?.pickupDeliveryStatus].includes('reached-dropoff')
        : [response?.deliveryStatus, response?.pickupDeliveryStatus].includes('reached-pickup');
      setHasArrived(Boolean(arrived || (!isDeliveryPhase && (response?.arrivedAt || response?.deliveryFlow?.arrivedAt))));
      setIsInitialLoading(false);
    } catch (err) {
      if (err?.name === 'CanceledError' || err?.message === 'Cancelled by a new request') return;
      setOrder(null);
      setIsInitialLoading(false);
    }
  }, [id, fetchOrderById]);

  useEffect(() => {
    loadOrder();
    if (!socket) return undefined;
    const handleUpdate = () => loadOrder();
    const handleTaken = (data) => {
      if (data.id === id || data.orderId === id) {
        toast.error('This task was taken by another partner');
        navigate('/delivery/dashboard');
      }
    };
    socket.on('order_status_updated', handleUpdate);
    socket.on('order_taken', handleTaken);
    if (id) socket.emit('join', `order_${id}`);
    return () => {
      socket.off('order_status_updated', handleUpdate);
      socket.off('order_taken', handleTaken);
    };
  }, [id, loadOrder, navigate, socket]);

  // New phase / new arrival → start that phase's sub-steps from the top
  useEffect(() => { setView('verify'); setOtpValue(''); }, [currentPhase, hasArrived]);

  // ── Actions ──
  const handleAcceptMission = async () => {
    try {
      await useDeliveryAuthStore.getState().acceptOrder(id, { calculatedDistance: totalTripDistanceKm });
      await loadOrder();
      toast.success('Task accepted — head to pickup');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to accept task');
      navigate('/delivery/dashboard');
    }
  };

  const handleDecline = async () => {
    if (!window.confirm('Decline this task? It will be offered to someone else.')) return;
    try {
      await rejectOrder(id);
      toast.success('Task declined');
      navigate('/delivery/dashboard');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to decline task');
    }
  };

  const orderBackendStatus = order?.rawStatus || order?.status;
  const isFabricDropToTailor = orderBackendStatus === 'fabric-picked-up';

  const handleArrivalUpdate = async () => {
    if (!id) return;
    try {
      const status = currentPhase === 'pickup' ? 'reached-pickup' : 'reached-dropoff';
      await updateOrderStatus(id, status);
      await loadOrder();
      setHasArrived(true);
      setOtpValue('');
      if (status === 'reached-dropoff' && isFabricDropToTailor) toast.success('OTP sent to the tailor');
      else toast.success('OTP sent to the customer');
    } catch (err) {
      toast.error(apiErr(err, 'Failed to mark arrival'));
    }
  };

  const handleOtpResend = async () => {
    if (isResending || !id) return;
    try {
      setIsResending(true);
      const res = await resendDeliveryOtp(id);
      setOtpValue('');
      if (isFabricDropToTailor) toast.success('OTP sent to the tailor');
      else toast.success(res?.message || 'OTP sent to the customer');
    } catch (err) {
      toast.error(apiErr(err, 'Failed to resend OTP'));
    } finally {
      setIsResending(false);
    }
  };

  const handleConfirmPickup = async () => {
    if (!/^\d{6}$/.test(otpValue.trim())) return toast.error('Enter the 6-digit OTP');
    if (!pickupPhoto) return toast.error('Add a photo of the parcel');
    const status = order.taskType === 'fabric-pickup' || order.status === 'fabric-ready-for-pickup' ? 'fabric-picked-up' : 'picked-up-from-tailor';
    const proof = await ensurePhotoDataUrl(pickupPhoto);
    if (!proof) return toast.error('Photo still processing — wait a moment');
    try {
      await updateOrderStatus(id, status, { proof, otp: otpValue.trim() });
      setOtpValue('');
      setPickupPhoto(null);
      setJustPickedUp(true);
      await loadOrder();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Pickup verification failed');
    }
  };

  const isFinalDelivery = order?.taskType === 'order-delivery' || ['out-for-delivery', 'ready-for-delivery', 'ready-for-pickup', 'ready'].includes(order?.status);
  const amountDue = order?.paymentStatus === 'paid'
    ? 0
    : (order?.remainingPaymentAmount > 0 && order?.remainingPaymentStatus !== 'paid')
      ? order.remainingPaymentAmount
      : order?.totalAmount || order?.total || 0;
  const isCod = order?.paymentStatus !== 'paid' && (
    (Number(order?.remainingPaymentAmount || 0) > 0 && order?.remainingPaymentStatus !== 'paid')
    || order?.paymentMethod === 'cod' || order?.paymentMethod === 'cash'
  );
  const needsPayment = isCod && currentPhase === 'delivery' && isFinalDelivery;

  const confirmCancellation = async (reason) => {
    setIsCancelling(true);
    try {
      await cancelOrder(id, reason);
      toast.success('Trip cancelled');
      setIsCancellationModalOpen(false);
      navigate('/delivery/dashboard');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Cancellation failed');
    } finally {
      setIsCancelling(false);
    }
  };

  const handleFinalize = async () => {
    if (!/^\d{6}$/.test(otpValue.trim())) return toast.error('Enter the 6-digit OTP');
    if (needsPayment && (!paymentSelection || !paymentConfirmed)) return toast.error('Confirm the full payment was received');
    if (!deliveryPhoto) return toast.error('Delivery photo is required');

    const isFabricJourney = orderBackendStatus === 'fabric-picked-up';
    // Final T→C uses the drop-off stage — never the leftover fabric pickupDeliveryStatus
    const partnerStage = isFabricJourney
      ? (order?.pickupDeliveryStatus || order?.deliveryStatus)
      : (order?.dropoffDeliveryStatus || order?.deliveryStatus);
    const alreadyAtDropoff = hasArrived || partnerStage === 'reached-dropoff' || order?.dropoffDeliveryStatus === 'reached-dropoff'
      || (isFabricJourney && order?.pickupDeliveryStatus === 'reached-dropoff');

    if (currentPhase === 'delivery' && !alreadyAtDropoff && ['fabric-picked-up', 'out-for-delivery'].includes(orderBackendStatus)) {
      try {
        await updateOrderStatus(id, 'reached-dropoff');
        await loadOrder();
        setHasArrived(true);
        setOtpValue('');
        toast.success(isFabricJourney ? 'OTP sent to the tailor — enter it to complete' : 'OTP sent to the customer — enter it to complete');
      } catch (e) {
        toast.error(apiErr(e, 'Mark arrival at drop-off first'));
      }
      return;
    }

    try {
      const proof = await ensurePhotoDataUrl(deliveryPhoto);
      if (!proof) return toast.error('Photo still processing — wait a moment');
      const updated = await completeDeliveryFlow(id, {
        otp: otpValue.trim(),
        deliveryProofPhoto: proof,
        paymentMethod: paymentSelection,
        signature: signature || undefined,
        note: deliveryNote.trim() || undefined,
      });
      setOrder(updated);
      setShowSuccess(true);
    } catch (err) {
      toast.error(apiErr(err, 'Delivery failed'));
      // Wrong / expired OTP → let them re-enter it
      if (/otp/i.test(apiErr(err, ''))) setView('otp');
    }
  };

  const pickPhoto = (e, fromCamera) => {
    const input = e?.target;
    if (!input) return;
    const setter = currentPhase === 'pickup' ? setPickupPhoto : setDeliveryPhoto;
    try {
      pickPhotoFromInput(input, (url) => { setter(url); }, { fromCamera, onProcessing: setPhotoProcessing });
    } catch (err) {
      toast.error(err?.message || 'Could not process photo');
      input.value = '';
    }
  };

  // Picking a method only opens its sheet — payment counts only after the
  // partner confirms the full amount was received in that sheet.
  const openPayment = (method) => {
    if (method === 'qr') setShowQRModal(true);
    else setShowCashModal(true);
  };

  const confirmPaymentReceived = (method) => {
    setPaymentSelection(method);
    setPaymentConfirmed(true);
    setShowQRModal(false);
    setShowCashModal(false);
  };

  // ── Render ──
  if (isInitialLoading || isLoadingOrder || !isLoaded) return <Loading label="Loading task…" />;

  if (!order) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-white p-6 text-center">
        <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[#F5EEF9] text-[#6A2A8C]"><AlertTriangle size={26} /></span>
        <h2 className="text-lg font-bold">Task not found</h2>
        <p className="mb-6 mt-1 max-w-[260px] text-[14.5px] text-gray-500">It may have been reassigned or cancelled.</p>
        <PrimaryButton className="max-w-[240px]" onClick={() => navigate('/delivery/dashboard')}>Back to Home</PrimaryButton>
      </div>
    );
  }

  const orderNo = shortOrderId(order);
  const earning = earningOf(order);
  const kmText = distanceRemaining > 0 ? `${(distanceRemaining / 1000).toFixed(1)} km` : order.deliveryDistance ? `${Number(order.deliveryDistance).toFixed(1)} km` : '—';
  const hiddenInputs = (
    <>
      <input type="file" accept="image/*" capture="environment" ref={cameraRef} onChange={(e) => pickPhoto(e, true)} className="hidden" />
      <input type="file" accept="image/*" ref={galleryRef} onChange={(e) => pickPhoto(e, false)} className="hidden" />
    </>
  );

  // 1. Delivered
  const isDone = showSuccess || ['delivered', 'fabric-received', 'fabric-delivered'].includes(order.status);
  if (isDone) {
    const assignedAt = (order.trackingHistory || []).find((t) => t.status === 'delivery-partner-assigned')?.timestamp;
    const mins = assignedAt ? Math.max(1, Math.round((Date.now() - new Date(assignedAt).getTime()) / 60000)) : null;
    return (
      <div className="min-h-[100dvh] bg-white">
        <CenterScreen>
          <div className="pt-10" />
          <SuccessBadge />
          <h1 className="mt-4 text-[24px] font-bold">{isFabricPickup ? 'Fabric Delivered!' : 'Delivery Completed!'}</h1>
          <p className="mt-1 text-[15.5px] font-semibold text-[#6A2A8C]">Order #{orderNo}</p>
          <p className="mt-1 text-[14.5px] text-gray-500">Package delivered successfully to {dropoffName || 'the receiver'}.</p>
          <Card className="mt-5 divide-y divide-[#F3ECF7] px-4 text-left">
            <InfoRow icon={IndianRupee} label="Earnings" value={`+${money(earning)}`} valueClass="text-emerald-600" />
            <InfoRow icon={Route} label="Distance" value={totalTripDistanceKm ? `${totalTripDistanceKm.toFixed(1)} km` : kmText} />
            {showSuccess && mins && <InfoRow icon={Clock} label="Time" value={`${mins} mins`} />}
          </Card>
        </CenterScreen>
        <ActionBar>
          <PrimaryButton onClick={() => navigate('/delivery/tasks?tab=completed')}>View Details</PrimaryButton>
          <OutlineButton onClick={() => navigate('/delivery/tasks')}>Back to Tasks</OutlineButton>
        </ActionBar>
      </div>
    );
  }

  // 2. Pickup just confirmed
  if (justPickedUp && currentPhase === 'delivery') {
    return (
      <div className="min-h-[100dvh] bg-white">
        <PageHeader title="Pickup Confirmed" onBack={() => setJustPickedUp(false)} />
        <CenterScreen>
          <SuccessBadge />
          <h1 className="mt-3 text-[23px] font-bold">Pickup Successful!</h1>
          <p className="mt-1 text-[15.5px] font-semibold text-[#6A2A8C]">Order #{orderNo}</p>
          <p className="mt-1 text-[14.5px] text-gray-500">Collected from</p>
          <p className="text-[16.5px] font-bold">{pickupName}</p>
          <Card className="mt-5 flex items-center gap-3 p-3.5 text-left">
            <Package size={20} className="text-[#6A2A8C]" />
            <span className="flex-1 text-[15px]">{packageLabel(order)}</span>
          </Card>
        </CenterScreen>
        <ActionBar>
          <PrimaryButton icon={Navigation} onClick={() => { setJustPickedUp(false); navigate(`/delivery/orders/${id}/tracking`); }}>Proceed to Delivery</PrimaryButton>
        </ActionBar>
      </div>
    );
  }

  // 3. At the stop: verification sub-steps
  if (isAssignedToMe && hasArrived && !isAvailableTask) {
    const isPickup = currentPhase === 'pickup';
    // Backend sends the pickup OTP and the final drop-off OTP to the customer; only the fabric drop-off OTP goes to the tailor
    const otpFrom = isFabricDropToTailor ? 'tailor' : 'customer';
    const back = () => (view === 'proof' ? setView('otp') : view === 'otp' ? setView('verify') : safeBack(navigate, '/delivery/tasks'));

    if (view === 'verify') {
      return (
        <div className="min-h-[100dvh] bg-white">
          <PageHeader title={isPickup ? 'Pickup Verification' : 'Delivery Verification'} onBack={back} />
          <CenterScreen>
            {isPickup && !isFabricPickup ? <ShopIllustration /> : <PhoneShieldIllustration />}
            <h1 className="mt-3 text-[22px] font-bold">{isPickup ? 'Verify Pickup' : 'Verify Delivery'}</h1>
            <p className="mx-auto mt-1 max-w-[280px] text-[14.5px] text-gray-500">
              {isPickup ? `Confirm with the ${otpFrom} using the OTP sent to them.` : `Confirm delivery with the ${otpFrom} using the OTP sent to them.`}
            </p>
            <button
              type="button"
              onClick={() => setView('otp')}
              className="mx-auto mt-6 flex w-40 flex-col items-center gap-2 rounded-2xl bg-white py-5 shadow-[0_6px_24px_-14px_rgba(74,26,99,0.35)] ring-1 ring-[#E3D0F0]"
            >
              <RectangleEllipsis size={28} className="text-[#6A2A8C]" />
              <span className="text-[15px] font-semibold">Enter OTP</span>
            </button>
          </CenterScreen>
          <ActionBar>
            <OutlineButton onClick={() => navigate(`/delivery/orders/${id}/tracking`)}>Back to Navigation</OutlineButton>
            {isPickup && (
              <button type="button" onClick={() => setIsCancellationModalOpen(true)} className="w-full py-1.5 text-[14px] font-semibold text-rose-500">Cancel Trip</button>
            )}
          </ActionBar>
          <CancellationModal isOpen={isCancellationModalOpen} onClose={() => setIsCancellationModalOpen(false)} onConfirm={confirmCancellation} isSubmitting={isCancelling} />
        </div>
      );
    }

    if (view === 'otp') {
      return (
        <div className="min-h-[100dvh] bg-white">
          <PageHeader title={isPickup ? 'Enter Pickup OTP' : 'Enter Delivery OTP'} onBack={back} />
          <CenterScreen>
            <PhoneShieldIllustration />
            <h1 className="mt-2 text-[21px] font-bold">{isPickup ? 'Enter Pickup OTP' : 'Enter Delivery OTP'}</h1>
            <p className="mx-auto mb-5 mt-1 max-w-[290px] text-[14.5px] text-gray-500">Ask the {otpFrom} for the 6-digit OTP to verify {isPickup ? 'the pickup' : 'the delivery'}.</p>
            <OtpBoxes value={otpValue} onChange={setOtpValue} />
            <button type="button" onClick={handleOtpResend} disabled={isResending} className="mt-3 inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#6A2A8C] disabled:opacity-50">
              <RotateCw size={13} className={isResending ? 'animate-spin' : ''} /> Resend OTP
            </button>

            {isPickup && (
              <div className="mt-5 text-left">
                <p className="mb-2 text-[14.5px] font-semibold">Parcel photo</p>
                <PhotoCapture
                  photo={pickupPhoto}
                  processing={photoProcessing}
                  onCamera={() => cameraRef.current?.click()}
                  onGallery={() => galleryRef.current?.click()}
                  onRemove={() => setPickupPhoto(null)}
                  label="Parcel"
                />
              </div>
            )}

            {!isPickup && needsPayment && (
              <Card className="mt-5 p-4 text-left">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[13.5px] text-gray-500">Collect from customer</p>
                    <p className="text-[24px] font-bold">{formatPrice(amountDue)}</p>
                  </div>
                  <Wallet size={24} className="text-[#6A2A8C]" />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {[
                    { id: 'cash', label: 'Cash', icon: Banknote },
                    { id: 'qr', label: 'UPI QR', icon: QrCode },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => openPayment(m.id)}
                      className={`flex items-center justify-center gap-2 rounded-xl py-3 text-[14.5px] font-semibold ${paymentConfirmed && paymentSelection === m.id ? 'bg-[#6A2A8C] text-white' : 'bg-[#F6F2F9] text-[#4B3A57]'}`}
                    >
                      <m.icon size={17} /> {m.label}
                    </button>
                  ))}
                </div>
                <p className={`mt-3 text-center text-[13px] font-medium ${paymentConfirmed ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {paymentConfirmed
                    ? `✓ ${formatPrice(amountDue)} received via ${paymentSelection === 'qr' ? 'UPI' : 'Cash'}`
                    : 'Collect the full amount and confirm to continue'}
                </p>
              </Card>
            )}
          </CenterScreen>
          <ActionBar>
            {isPickup ? (
              <PrimaryButton onClick={handleConfirmPickup} loading={isUpdatingOrderStatus} disabled={otpValue.length < 6 || !pickupPhoto || photoProcessing}>
                Verify &amp; Continue
              </PrimaryButton>
            ) : (
              <PrimaryButton onClick={() => setView('proof')} disabled={otpValue.length < 6 || (needsPayment && (!paymentSelection || !paymentConfirmed))}>
                Continue
              </PrimaryButton>
            )}
          </ActionBar>
          {hiddenInputs}
          <Sheet open={showQRModal} onClose={() => setShowQRModal(false)} icon={QrCode} title="UPI Payment" subtitle={`Ask the customer to pay ${formatPrice(amountDue)}`}>
            <div className="mx-auto aspect-square w-full max-w-[260px] rounded-2xl bg-white p-3 ring-1 ring-[#E6DAEE]">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(`upi://pay?pa=${import.meta.env.VITE_ADMIN_UPI_ID || 'silaiwala@razorpay'}&pn=Silaiwala&am=${amountDue}&cu=INR`)}`}
                alt="UPI payment QR"
                className="h-full w-full"
              />
            </div>
            <p className="mt-3 text-center text-[13.5px] text-gray-500">Scan with any UPI app. Continue once the payment shows as received.</p>
            <PrimaryButton className="mt-4" onClick={() => confirmPaymentReceived('qr')}>Payment Received</PrimaryButton>
          </Sheet>
          <Sheet open={showCashModal} onClose={() => setShowCashModal(false)} icon={Banknote} title="Cash Payment" subtitle={`Collect ${formatPrice(amountDue)} in cash from the customer`}>
            <p className="text-center text-[24px] font-bold">{formatPrice(amountDue)}</p>
            <p className="mt-2 text-center text-[13.5px] text-gray-500">Count the cash and confirm only after the full amount is received.</p>
            <PrimaryButton className="mt-4" onClick={() => confirmPaymentReceived('cash')}>Full Cash Received</PrimaryButton>
          </Sheet>
        </div>
      );
    }

    // Delivery proof (photo / signature + note)
    return (
      <div className="min-h-[100dvh] bg-white">
        <PageHeader title="Delivery Proof" onBack={back} />
        <div className="space-y-4 px-4 pb-36">
          <SegmentTabs tabs={[{ id: 'photo', label: 'Photo' }, { id: 'signature', label: 'Signature' }]} value={proofTab} onChange={setProofTab} />
          {proofTab === 'photo' ? (
            <PhotoCapture
              photo={deliveryPhoto}
              processing={photoProcessing}
              onCamera={() => cameraRef.current?.click()}
              onGallery={() => galleryRef.current?.click()}
              onRemove={() => setDeliveryPhoto(null)}
              label="Delivered package"
            />
          ) : (
            <>
              <SignaturePad onChange={setSignature} />
              <p className="text-center text-[13px] text-gray-400">Optional — a photo is still required.</p>
            </>
          )}
          <div className="flex gap-2 text-[13.5px]">
            <Pill tone={deliveryPhoto ? 'green' : 'gray'}>{deliveryPhoto ? '✓ Photo added' : 'Photo required'}</Pill>
            {signature && <Pill tone="green">✓ Signed</Pill>}
          </div>
          <label className="block text-left">
            <span className="mb-1.5 flex items-baseline gap-1.5 text-[14.5px] font-semibold">Add delivery note <span className="text-[13px] font-normal text-gray-400">Optional</span></span>
            <textarea rows={3} maxLength={300} value={deliveryNote} onChange={(e) => setDeliveryNote(e.target.value)} placeholder="e.g. Delivered to customer at the gate" className={textareaClass} />
          </label>
        </div>
        <ActionBar>
          <PrimaryButton onClick={handleFinalize} loading={isUpdatingOrderStatus} disabled={!deliveryPhoto || photoProcessing}>Complete Delivery</PrimaryButton>
        </ActionBar>
        {hiddenInputs}
      </div>
    );
  }

  // 4. Order details (offer / heading to pickup / heading to drop-off)
  const statusPill = isAvailableTask
    ? { text: 'New Request', tone: 'amber' }
    : currentPhase === 'pickup' ? { text: 'To Pickup', tone: 'purple' } : { text: 'In Progress', tone: 'purple' };

  return (
    <div className="min-h-[100dvh] bg-white">
      <PageHeader title="Order Details" />
      <div className="space-y-3 px-4 pb-44">
        <div className="flex items-center justify-between">
          <p className="text-[16.5px] font-bold text-[#6A2A8C]">#{orderNo}</p>
          <Pill tone={statusPill.tone}>{statusPill.text}</Pill>
        </div>

        <StopCard title="Pickup Details" name={pickupName} address={pickupAddress} phone={isAvailableTask ? null : pickupPhone} done={currentPhase === 'delivery'} />
        <StopCard title="Delivery Details" name={dropoffName} address={dropoffAddress} phone={isAvailableTask ? null : dropoffPhone} tone="red" />

        <Card className="divide-y divide-[#F3ECF7] px-4">
          <InfoRow icon={Package} label="Package" value={packageLabel(order)} />
          <InfoRow icon={CreditCard} label="Payment" value={paymentLabel(order)} />
          <InfoRow icon={Route} label={currentLocation?.lat ? 'Distance from you' : 'Distance'} value={kmText} />
          <InfoRow icon={Clock} label="Est. Time" value={eta || '—'} />
          <InfoRow icon={IndianRupee} label="Your earning" value={money(earning)} valueClass="text-emerald-600" />
        </Card>

        {!isAvailableTask && !isAssignedToMe && (
          <div className="rounded-2xl bg-rose-50 px-4 py-3 text-center text-[14.5px] font-medium text-rose-600">This task is assigned to another partner.</div>
        )}
      </div>

      <ActionBar>
        {isAvailableTask ? (
          <div className="flex gap-2">
            <OutlineButton className="flex-1" onClick={handleDecline} disabled={isUpdatingOrderStatus}><X size={16} /> Skip</OutlineButton>
            <PrimaryButton className="flex-[2]" onClick={handleAcceptMission} loading={isUpdatingOrderStatus}>Accept Task</PrimaryButton>
          </div>
        ) : isAssignedToMe ? (
          <>
            <div className="flex gap-2">
              <a
                href={googleNavUrl({
                  coords: currentPhase === 'pickup'
                    ? (pickupLat && pickupLng ? { lat: Number(pickupLat), lng: Number(pickupLng) } : null)
                    : (dropoffLat && dropoffLng ? { lat: Number(dropoffLat), lng: Number(dropoffLng) } : null),
                  address: currentPhase === 'pickup' ? pickupAddress : dropoffAddress,
                }) || undefined}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open in Google Maps"
                className="flex h-[50px] w-[54px] shrink-0 items-center justify-center rounded-xl border border-[#D9C4E6] text-[#6A2A8C]"
              >
                <Navigation size={19} />
              </a>
              <PrimaryButton icon={Navigation} onClick={() => navigate(`/delivery/orders/${id}/tracking`)}>
                {currentPhase === 'pickup' ? 'Start Pickup' : 'Navigate to Drop'}
              </PrimaryButton>
            </div>
            <OutlineButton icon={MapPin} onClick={handleArrivalUpdate} loading={isUpdatingOrderStatus}>
              {currentPhase === 'pickup' ? "I've Arrived at Pickup" : "I've Arrived at Drop"}
            </OutlineButton>
            {currentPhase === 'pickup' && (
              <button type="button" onClick={() => setIsCancellationModalOpen(true)} className="w-full py-1 text-[14px] font-semibold text-rose-500">Cancel Trip</button>
            )}
          </>
        ) : (
          <OutlineButton onClick={() => navigate('/delivery/dashboard')}>Back to Home</OutlineButton>
        )}
      </ActionBar>

      <CancellationModal isOpen={isCancellationModalOpen} onClose={() => setIsCancellationModalOpen(false)} onConfirm={confirmCancellation} isSubmitting={isCancelling} />
    </div>
  );
};

export default DeliveryOrderDetail;
