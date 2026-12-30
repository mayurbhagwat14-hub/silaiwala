// Port of modules/customer/pages/CheckoutSummary.jsx (converted with scripts/web2rn.js, then reviewed)
import React, { useEffect, useState, useRef } from "react";
import Screen from '../components/common/Screen';
import { sessionStore } from '../lib/storage';
import { alert } from '../lib/alert';
import Razorpay from "../lib/razorpay";
import useOnlinePayment from "../shared/hooks/useOnlinePayment";
import { ArrowLeft, ArrowRight, Lock, ShieldCheck, MapPin, Package, Loader2, FileText, ShoppingBag, Truck, Calendar, Home, Headphones, ShoppingCart, ChevronRight, ChevronUp, Gift } from "lucide-react-native";
import OrderFlowStepper from "../components/customer/OrderFlowStepper";
import { useNavigate, useLocation } from '../lib/nav';
import toast from '../lib/toast';
import api from "../lib/api";
import useWalletBalance from "../hooks/useWalletBalance";
import WalletPayToggle from "../components/customer/WalletPayToggle";
import { walletSplit } from "../utils/walletSplit";
import useCheckoutStore from "../store/checkoutStore";
import useAddressStore from "../store/userStore";
import useCartStore from "../store/cartStore";
import BillDetails from "../components/customer/checkout/BillDetails";
import CouponOfferSection from "../components/customer/checkout/CouponOfferSection";
import ServiceReviewCard, { ReviewCard } from "../components/customer/checkout/ServiceReviewCard";
import MeasurementSchedulePicker from "../components/customer/checkout/MeasurementSchedulePicker";
import { formatCheckoutAddress, splitAdvanceRemaining } from "../utils/checkoutBilling";
import SafeImg from "../components/common/SafeImg";
import useOrderStore from "../store/orderStore";
import { safeBack } from "../utils/navigation";
import { Box, Txt, I, Btn, Input, Scroll } from '../components/ui/primitives';
import Spin from '../components/ui/Spin';
const CheckoutSummary = () => {
  const navigate = useNavigate();
  const {
    serviceItems,
    buyNowItem,
    isBuyNowMode,
    clearCheckout,
    removeServiceItem,
    setBuyNowMode,
    addServiceItem,
    checkoutType,
    appliedCoupon,
    setAppliedCoupon,
    clearAppliedCoupon
  } = useCheckoutStore(state => state);
  const {
    items: cartItems,
    getTotalPrice,
    clearCart
  } = useCartStore(state => state);
  const addOrder = useOrderStore(state => state.addOrder);

  // Properly select state to ensure reactivity
  const addresses = useAddressStore(state => state.addresses);
  const selectedAddressId = useAddressStore(state => state.selectedAddressId);
  const fetchAddresses = useAddressStore(state => state.fetchAddresses);

  // Derive selected address
  const selectedAddress = addresses.find(addr => addr._id === selectedAddressId) || addresses[0];

  // Fetch addresses if they are empty (e.g., on page refresh)
  useEffect(() => {
    if (addresses.length === 0) {
      fetchAddresses();
    }
  }, [addresses.length, fetchAddresses]);
  const currentCheckoutItems = React.useMemo(() => {
    if (isBuyNowMode && buyNowItem) return [buyNowItem];
    const valid = serviceItems.filter(item => !item.configuration?.pending);
    const seen = new Set();
    return valid.filter(item => {
      const sid = String(item.serviceDetails?._id || item.serviceDetails?.id || item.basketId || '');
      if (!sid || seen.has(sid)) return false;
      seen.add(sid);
      return true;
    });
  }, [isBuyNowMode, buyNowItem, serviceItems]);
  const isServiceCheckout = checkoutType === 'service' || !checkoutType && currentCheckoutItems.length > 0;
  const isCartCheckout = checkoutType === 'cart' || !checkoutType && cartItems.length > 0 && currentCheckoutItems.length === 0;
  const hasTailorAtHome = React.useMemo(() => {
    return currentCheckoutItems.some(item => item.configuration?.isTailorAtHome || item.configuration?.measurements?.option === 'visit' || item.configuration?.measurements?.type === 'home' || item.pricing?.tailorAtHome && item.pricing.tailorAtHome > 0);
  }, [currentCheckoutItems]);
  const [specialInstructions, setSpecialInstructions] = useState('');
  const instructionsRef = useRef(null);
  const scrollRef = useRef(null);
  const breakdownY = useRef(0);
  // Fabric is collected from the customer when they provide it themselves
  const needsFabricPickup = currentCheckoutItems.some(item => (item.configuration?.fabricSource || 'customer') !== 'platform');
  const visitFee = Math.round(currentCheckoutItems.reduce((sum, item) => sum + (Number(item.pricing?.tailorAtHome) || 0), 0));
  // "Edit" on order-level cards goes back to the first garment's configuration
  const editFirstService = () => {
    const sid = currentCheckoutItems[0]?.serviceDetails?._id || currentCheckoutItems[0]?.serviceDetails?.id;
    if (sid) navigate(`/user/services/${sid}`);else safeBack(navigate, '/user/checkout/address');
  };
  // Same delivery estimate as the service configuration page (express 10, premium 7, standard 15 days)
  const checkoutDeliveryType = String(currentCheckoutItems[0]?.configuration?.deliveryType || 'standard').toLowerCase();
  const checkoutDeliveryDays = checkoutDeliveryType === 'express' ? 10 : checkoutDeliveryType === 'premium' ? 7 : 15;
  const estimatedDeliveryDate = (() => {
    const d = new Date();
    d.setDate(d.getDate() + checkoutDeliveryDays);
    return d.toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    });
  })();
  const existingScheduleItem = currentCheckoutItems.find(item => item.configuration?.scheduledDate || item.configuration?.scheduledTimeSlot || item.configuration?.measurementSchedule);
  const [measurementSchedule, setMeasurementSchedule] = useState(() => ({
    scheduledDate: existingScheduleItem?.configuration?.scheduledDate || existingScheduleItem?.configuration?.measurementSchedule?.scheduledDate || '',
    scheduledTimeSlot: existingScheduleItem?.configuration?.scheduledTimeSlot || existingScheduleItem?.configuration?.measurementSchedule?.scheduledTimeSlot || 'ASAP',
    scheduledTime: existingScheduleItem?.configuration?.scheduledTime || existingScheduleItem?.configuration?.measurementSchedule?.scheduledTime || null,
    isAsap: existingScheduleItem?.configuration?.isAsap ?? existingScheduleItem?.configuration?.measurementSchedule?.isAsap ?? true
  }));
  useEffect(() => {
    const itemWithSchedule = currentCheckoutItems.find(item => item.configuration?.scheduledDate || item.configuration?.scheduledTimeSlot || item.configuration?.measurementSchedule);
    if (itemWithSchedule?.configuration) {
      const cfg = itemWithSchedule.configuration;
      const sched = cfg.measurementSchedule || cfg;
      setMeasurementSchedule(prev => ({
        scheduledDate: prev.scheduledDate || sched.scheduledDate || '',
        scheduledTimeSlot: prev.scheduledTimeSlot && prev.scheduledTimeSlot !== 'ASAP' ? prev.scheduledTimeSlot : sched.scheduledTimeSlot || 'ASAP',
        scheduledTime: prev.scheduledTime || sched.scheduledTime || null,
        isAsap: sched.isAsap ?? prev.isAsap
      }));
    }
  }, [currentCheckoutItems]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [loadingText, setLoadingText] = useState('Initializing...');
  const hasNavigated = useRef(false);
  const [bulkOrder, setBulkOrder] = useState(null);
  const location = useLocation();
  const bulkOrderId = location.state?.bulkOrderId;
  const isBulkBalance = bulkOrder?.money?.dueKind === 'balance';
  const [advancePercentage, setAdvancePercentage] = useState(30);
  const [isCalculatingDistance, setIsCalculatingDistance] = useState(false); // Kept for backwards compatibility in JSX if needed

  // Fetch Admin Settings
  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const res = await api.get('/cms/settings');
        if (res.data.success) {
          if (res.data.data?.walletConfig?.advancePercentage) {
            setAdvancePercentage(res.data.data.walletConfig.advancePercentage);
          }
        }
      } catch (err) {
        if (err?.name !== 'CanceledError' && err?.code !== 'ERR_CANCELED') {
          console.error("Failed to fetch settings:", err);
        }
      }
    };
    fetchSettings();
  }, []);
  const [currentPricing, setCurrentPricing] = useState({
    total: 0,
    base: 0,
    taxes: 0,
    delivery: 0,
    platformFee: 0,
    platformFeePercentage: 0,
    gstPercentage: 0
  });
  const [isLoadingPricing, setIsLoadingPricing] = useState(true);

  // Fetch Bulk Order Details
  useEffect(() => {
    if (!bulkOrderId) return;
    const fetchBulkOrder = async () => {
      try {
        const res = await api.get(`/bulk-orders/${bulkOrderId}`);
        if (res.data.success) {
          setBulkOrder(res.data.data);
        }
      } catch (err) {
        if (err?.name !== 'CanceledError' && err?.code !== 'ERR_CANCELED') {
          console.error("Failed to fetch bulk order:", err);
          toast.error("Failed to load bulk order details");
        }
      }
    };
    fetchBulkOrder();
  }, [bulkOrderId]);

  // Note: Auto-redirect on empty cart removed to prevent hijacking navigation during/after order creation.

  // Fetch Price Summary from Backend API
  useEffect(() => {
    const fetchPricing = async () => {
      if (bulkOrder) {
        setCurrentPricing({
          total: bulkOrder.money?.due ?? bulkOrder.quote?.depositRequired ?? 0,
          base: bulkOrder.money?.due ?? bulkOrder.quote?.depositRequired ?? 0,
          advancePercentage: 100, // all of it is paid now
          taxes: 0,
          delivery: 0,
          platformFee: 0,
          platformFeePercentage: 0,
          gstPercentage: 0
        });
        setIsLoadingPricing(false);
        return;
      }
      if (!isCartCheckout && currentCheckoutItems.length === 0) {
        setIsLoadingPricing(false);
        return;
      }
      setIsLoadingPricing(true);
      try {
        const items = isCartCheckout ? cartItems : currentCheckoutItems;
        const res = await api.post('/orders/price-summary', {
          items,
          deliveryAddress: selectedAddress,
          isCartCheckout
        });
        if (res.data.success) {
          setCurrentPricing(res.data.data);
        }
      } catch (err) {
        console.error("Failed to fetch price summary:", err);
        // Estimate only (no GST / fees) — the server recalculates the real total on order
        toast.error("Couldn't load live pricing. Showing an estimate; final amount is confirmed at payment.");
        const fallbackBase = isCartCheckout ? cartItems.reduce((acc, it) => acc + (Number(it.price) || 0) * (Number(it.quantity) || 1), 0) : currentCheckoutItems.reduce((acc, it) => acc + (Number(it.pricing?.base) || 0), 0);
        const fallbackAddons = !isCartCheckout ? currentCheckoutItems.reduce((acc, it) => acc + (Number(it.pricing?.addons) || 0), 0) : 0;
        const fallbackFabric = !isCartCheckout ? currentCheckoutItems.reduce((acc, it) => acc + (Number(it.pricing?.fabric) || 0), 0) : 0;
        const fallbackTailorAtHome = !isCartCheckout ? currentCheckoutItems.reduce((acc, it) => acc + (Number(it.pricing?.tailorAtHome) || 0), 0) : 0;
        const subtotal = fallbackBase + fallbackAddons + fallbackFabric + fallbackTailorAtHome;
        setCurrentPricing(prev => ({
          ...prev,
          base: fallbackBase,
          addons: fallbackAddons,
          fabric: fallbackFabric,
          tailorAtHome: fallbackTailorAtHome,
          total: subtotal,
          taxes: 0,
          delivery: 0
        }));
      } finally {
        setIsLoadingPricing(false);
      }
    };
    fetchPricing();
  }, [bulkOrder, cartItems, currentCheckoutItems, isCartCheckout, selectedAddress]);
  const isCartAlteration = isCartCheckout && cartItems.length > 0 && cartItems[0].isAlteration;
  const isCartCustomDesign = isCartCheckout && cartItems.length > 0 && cartItems[0].isCustomDesign;
  const isAlterationCheckout = isCartAlteration || isServiceCheckout && currentCheckoutItems.some(item => item.serviceDetails?.category?.name?.toLowerCase().includes('alteration') || item.serviceDetails?.tags?.some(t => t.toLowerCase().includes('alteration')));
  const requireFullPayment = isCartCheckout && !isCartAlteration && !isCartCustomDesign || isServiceCheckout && isAlterationCheckout;
  const baseTotal = Math.round(Number(currentPricing?.total) || 0);
  const couponCheckoutType = isCartCheckout ? 'store' : 'service';

  // Re-validate applied coupon when order total changes (address, cart qty, etc.)
  useEffect(() => {
    if (!appliedCoupon?.code || baseTotal <= 0 || isLoadingPricing) return;
    let cancelled = false;
    const revalidate = async () => {
      try {
        const res = await api.post('/customers/apply-promo', {
          code: appliedCoupon.code,
          orderAmount: baseTotal,
          checkoutType: couponCheckoutType
        });
        if (cancelled) return;
        if (!res.data?.success) {
          clearAppliedCoupon();
          return;
        }
        const data = res.data.data;
        setAppliedCoupon({
          code: data.code,
          discount: Math.round(Number(data.discount) || 0),
          description: data.description || '',
          discountType: data.discountType,
          discountValue: data.discountValue
        });
      } catch {
        if (!cancelled) clearAppliedCoupon();
      }
    };
    revalidate();
    return () => {
      cancelled = true;
    };
  }, [baseTotal, couponCheckoutType, isLoadingPricing]); // eslint-disable-line react-hooks/exhaustive-deps

  // coupons never apply to a bulk deposit (the server charges the quoted deposit in full)
  const discountAmount = appliedCoupon && !bulkOrderId ? Math.round(Number(appliedCoupon.discount) || 0) : 0;
  const displayPricing = React.useMemo(() => {
    if (!appliedCoupon || discountAmount <= 0 || bulkOrderId) {
      return {
        ...currentPricing,
        discountAmount: 0,
        couponCode: ''
      };
    }
    return {
      ...currentPricing,
      discountAmount,
      couponCode: appliedCoupon.code,
      preDiscountTotal: baseTotal,
      total: Math.max(0, baseTotal - discountAmount)
    };
  }, [currentPricing, appliedCoupon, discountAmount, baseTotal, bulkOrderId]);
  const finalTotal = Math.round(Number(displayPricing?.total) || 0);
  // The server tells us the exact advance rule it will charge (same rule as createOrder);
  // the local guess is only used until the price summary arrives.
  const effectiveAdvancePct = Number.isFinite(Number(currentPricing?.advancePercentage)) && currentPricing?.advancePercentage != null ? Number(currentPricing.advancePercentage) : requireFullPayment ? 100 : advancePercentage || 30;
  const {
    advanceAmount
  } = splitAdvanceRemaining(finalTotal, effectiveAdvancePct);
  const onlinePayment = useOnlinePayment();
  // Wallet can pay store / alteration orders at checkout (stitching orders use it when paying the advance)
  const walletEligible = requireFullPayment && !bulkOrderId && finalTotal > 0;
  const {
    balance: walletBalance
  } = useWalletBalance(walletEligible);
  const [useWallet, setUseWallet] = useState(true);
  const walletPay = walletSplit(walletBalance, finalTotal, walletEligible && useWallet);
  // store / alteration orders and bulk deposits are paid at checkout; stitching orders pay after the tailor accepts
  const paymentBlocked = !onlinePayment && finalTotal > 0 && (requireFullPayment || !!bulkOrderId) && !walletPay.coversAll;
  const handlePayment = async () => {
    if (!selectedAddress) {
      toast.error('Please select a delivery address first');
      navigate('/user/checkout/address');
      return;
    }
    setIsProcessing(true);
    try {
      let order;
      let checkoutGroup = null;
      if (!bulkOrderId) {
        // If it's a Custom Alteration from Cart
        if (isCartAlteration) {
          setLoadingText('Submitting alteration request...');
          const altRes = await api.post('/alterations/request', {
            deliveryAddress: {
              street: selectedAddress.street,
              city: selectedAddress.city,
              state: selectedAddress.state || '',
              zipCode: selectedAddress.zipCode,
              location: selectedAddress.location
            }
          });
          if (!altRes.data.success) throw new Error('Alteration request failed');
          const createdAlt = altRes.data.data;
          clearCart();
          hasNavigated.current = true;
          navigate('/user/checkout/success', {
            replace: true,
            state: {
              orderId: createdAlt?._id,
              orderNumber: createdAlt?.alterationId || 'ALT-REQ',
              pendingAcceptance: true,
              isAlteration: true,
              isNewOrder: true
            }
          });
          return;
        }

        // If it's a Custom Design from Cart
        if (isCartCustomDesign) {
          setLoadingText('Submitting custom design request...');
          const customDesignRes = await api.post('/custom-designs/request', {
            tailorId: cartItems[0].tailor || cartItems[0].tailorId,
            notes: cartItems[0].notes || '',
            designType: cartItems[0].designType || 'custom',
            fabricSource: cartItems[0].fabricSource || 'customer',
            referenceImages: cartItems[0].referenceImages || [],
            measurements: cartItems[0].measurements || {},
            deliveryAddress: {
              addressLine1: selectedAddress.addressLine1 || selectedAddress.address,
              city: selectedAddress.city,
              state: selectedAddress.state,
              zipCode: selectedAddress.zipCode,
              location: selectedAddress.location
            }
          });
          if (!customDesignRes.data.success) throw new Error('Custom design request failed');
          const createdDesign = customDesignRes.data.data;
          clearCart();
          hasNavigated.current = true;
          navigate('/user/checkout/success', {
            replace: true,
            state: {
              orderId: createdDesign?._id,
              orderNumber: createdDesign?.designId || 'DES-REQ',
              pendingAcceptance: true,
              isCustomDesign: true,
              isNewOrder: true
            }
          });
          return;
        }
        let payload;
        if (isServiceCheckout) {
          const firstItemTailor = currentCheckoutItems[0]?.serviceDetails?.tailorId || currentCheckoutItems[0]?.serviceDetails?.tailor;
          const resolvedTailorId = (typeof firstItemTailor === 'object' ? firstItemTailor?._id || firstItemTailor?.id : firstItemTailor) || null;
          payload = {
            tailorId: resolvedTailorId,
            isMeasurementHome: currentCheckoutItems.some(item => item.configuration?.isTailorAtHome || item.configuration?.measurements?.type === 'home' || item.configuration?.measurements?.option === 'visit'),
            items: currentCheckoutItems.map(item => {
              const rawId = item.serviceDetails?._id || item.serviceDetails?.id;
              const serviceId = rawId && typeof rawId === 'string' && rawId.length === 24 ? rawId : item.serviceDetails?.id || item.serviceDetails?._id;
              const rawFabric = item.configuration?.selectedFabric?._id || item.configuration?.selectedFabric?.id || item.configuration?.selectedFabric;
              const fabricId = rawFabric && typeof rawFabric === 'string' && rawFabric.length === 24 ? rawFabric : null;
              return {
                service: serviceId,
                fabricSource: item.configuration?.fabricSource || 'customer',
                deliveryType: item.configuration?.deliveryType || 'standard',
                selectedFabric: fabricId,
                quantity: 1,
                price: item.pricing?.base || 0,
                measurements: item.configuration?.isTailorAtHome ? {
                  type: 'home'
                } : item.configuration?.measurements || {},
                isTailorAtHome: !!item.configuration?.isTailorAtHome,
                selectedStyle: item.configuration?.selectedStyle || null,
                addons: item.configuration?.addons || item.configuration?.styleAddons || item.addons || item.styleAddons || [],
                customizations: item.configuration?.customizations || item.customizations || {}
              };
            }),
            totalAmount: finalTotal,
            promoCode: appliedCoupon?.code || undefined,
            specialInstructions: specialInstructions.trim() || undefined,
            deliveryFee: currentPricing.delivery || 0,
            platformFee: currentPricing.platformFee || 0,
            gstAmount: currentPricing.taxes || 0,
            scheduledDate: measurementSchedule.scheduledDate || new Date().toISOString().split('T')[0],
            scheduledTimeSlot: measurementSchedule.isAsap ? 'ASAP' : measurementSchedule.scheduledTimeSlot || 'ASAP',
            scheduledTime: measurementSchedule.isAsap ? null : measurementSchedule.scheduledTime,
            deliveryAddress: {
              street: selectedAddress.street,
              city: selectedAddress.city,
              state: selectedAddress.state || '',
              zipCode: selectedAddress.zipCode,
              location: selectedAddress.location
            }
          };
        } else {
          // Store (ready-made) cart: the server splits it into one order per shop and prices it
          payload = {
            items: cartItems.map(item => {
              const productId = item.productId || item._id || item.id;
              return {
                product: typeof productId === 'object' ? productId?._id : productId,
                quantity: item.quantity || 1,
                selectedSize: item.selectedSize || '',
                selectedColor: item.selectedColor || ''
              };
            }),
            promoCode: appliedCoupon?.code || undefined,
            specialInstructions: specialInstructions.trim() || undefined,
            deliveryAddress: {
              street: selectedAddress.street,
              city: selectedAddress.city,
              state: selectedAddress.state || '',
              zipCode: selectedAddress.zipCode,
              location: selectedAddress.location
            }
          };
        }
        setLoadingText('Submitting order...');
        const endpoint = isCartAlteration ? '/alterations/request' : isServiceCheckout ? '/orders' : '/orders/store-checkout';
        const orderRes = await api.post(endpoint, payload);
        if (!orderRes.data.success) throw new Error(isCartAlteration ? 'Alteration request failed' : 'Order creation failed');
        order = orderRes.data.data;
        checkoutGroup = orderRes.data.checkoutGroup || null;
      }
      const targetOrderId = order?._id || order?.id || order?.orderId;
      const targetOrderNum = order?.orderId || order?.alterationId || targetOrderId;
      if (targetOrderId) {
        try {
          sessionStore.setItem('lastCreatedOrderId', targetOrderId);
          sessionStore.setItem('lastCreatedOrderNum', targetOrderNum);
        } catch (e) {}
      }
      if (!bulkOrderId) {
        if (requireFullPayment && finalTotal > 0) {
          setLoadingText('Connecting to Secure Payment...');
          // Amount is computed by the server from the created order (never from client math)
          // A store checkout may be several orders (one per shop) paid together via checkoutGroup
          const withWallet = walletPay.fromWallet > 0;
          const rzpOrderRes = await api.post('/orders/razorpay/create', checkoutGroup ? {
            checkoutGroup,
            paymentType: 'full',
            useWallet: withWallet
          } : {
            amount: finalTotal,
            orderObjectId: targetOrderId,
            paymentType: 'full',
            useWallet: withWallet
          });
          if (!rzpOrderRes.data.success) throw new Error('Razorpay order creation failed');
          const rzpOrder = rzpOrderRes.data.data;

          // Wallet covers the whole order → pay from wallet, no Razorpay
          if (rzpOrder?.walletCovers) {
            setLoadingText('Paying from wallet...');
            const payRes = checkoutGroup ? await api.post('/orders/pay-group-with-wallet', {
              checkoutGroup
            }) : await api.post(`/orders/${targetOrderId}/pay-with-wallet`, {
              paymentType: 'full'
            });
            if (payRes.data.success) {
              if (isServiceCheckout) clearCheckout();else {
                clearCart();
                clearAppliedCoupon();
              }
              navigate('/user/checkout/success', {
                replace: true,
                state: {
                  orderId: targetOrderId,
                  orderNumber: targetOrderNum,
                  isFullyPaid: true,
                  isNewOrder: true
                }
              });
            }
            setIsProcessing(false);
            setLoadingText('Initializing...');
            return;
          }
          const options = {
            key: rzpOrder.key,
            amount: rzpOrder.amount,
            currency: rzpOrder.currency,
            name: "SilaiWala",
            description: "Full Order Payment",
            order_id: rzpOrder.id,
            handler: async function (response) {
              try {
                const verifyRes = await api.post(`/orders/razorpay/verify`, {
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                  ...(checkoutGroup ? {
                    checkoutGroup
                  } : {
                    orderObjectId: targetOrderId
                  }),
                  paymentType: 'full'
                });
                if (verifyRes.data.success) {
                  if (isServiceCheckout) clearCheckout();else {
                    clearCart();
                    clearAppliedCoupon();
                  }
                  navigate('/user/checkout/success', {
                    replace: true,
                    state: {
                      orderId: targetOrderId,
                      orderNumber: targetOrderNum,
                      isFullyPaid: true,
                      isNewOrder: true
                    }
                  });
                }
              } catch (err) {
                console.error('Verification failed:', err);
                alert(err.response?.data?.message || 'Payment verification failed. Please contact support.');
              } finally {
                setIsProcessing(false);
                setLoadingText('Initializing...');
              }
            },
            prefill: {
              name: selectedAddress?.receiverName || "",
              contact: selectedAddress?.phone || ""
            },
            theme: {
              color: "#843D9B"
            },
            modal: {
              // Closing the Razorpay sheet must not leave the button stuck on "processing"
              ondismiss: () => {
                setIsProcessing(false);
                setLoadingText('Initializing...');
                toast(checkoutGroup ? 'Payment cancelled. Your order is saved — pay from My Orders within 30 minutes or it will be cancelled.' : 'Payment cancelled. Your order is saved — you can pay from My Orders.', {
                  duration: 6000
                });
              }
            }
          };
          const rzp = new Razorpay(options);
          rzp.on('payment.failed', function (response) {
            setIsProcessing(false);
            setLoadingText('Initializing...');
            alert('Payment failed: ' + response.error.description);
          });
          rzp.open();
          return;
        }

        // NORMAL STITCHING ORDER: Send to tailor for acceptance and navigate to success screen
        if (isServiceCheckout) clearCheckout();else {
          clearCart();
          clearAppliedCoupon();
        }
        hasNavigated.current = true;
        navigate('/user/checkout/success', {
          replace: true,
          state: {
            orderId: targetOrderId,
            orderNumber: targetOrderNum,
            pendingAcceptance: true,
            isAlteration: isCartAlteration,
            isNewOrder: true
          }
        });
        return;
      }

      // Only bulk orders (deposit or balance) are paid here
      if (finalTotal <= 0) {
        const verifyRes = await api.post(`/bulk-orders/${bulkOrderId}/accept`);
        if (verifyRes.data.success) {
          navigate('/user/checkout/success', {
            state: {
              orderId: bulkOrderId,
              orderNumber: bulkOrder.orderId,
              isBulk: true,
              isNewOrder: true
            }
          });
        } else {
          toast.error('Failed to update bulk order');
          setIsProcessing(false);
        }
        return;
      }
      setLoadingText('Connecting to Secure Payment...');
      // the server decides the amount; it only refuses if this page shows an older one
      const rzpOrderRes = await api.post(`/bulk-orders/${bulkOrderId}/razorpay/create`, { expectedAmount: finalTotal });
      if (!rzpOrderRes.data.success) throw new Error('Razorpay order creation failed');
      const rzpOrder = rzpOrderRes.data.data;
      const options = {
        key: rzpOrder.key,
        amount: rzpOrder.amount,
        currency: rzpOrder.currency,
        name: "SilaiWala",
        description: isBulkBalance ? "Bulk Order Balance" : "Bulk Order Deposit",
        order_id: rzpOrder.id,
        handler: async function (response) {
          try {
            const verifyRes = await api.post(`/bulk-orders/${bulkOrderId}/razorpay/verify`, {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature
            });
            if (verifyRes.data.success) {
              navigate('/user/checkout/success', {
                state: {
                  orderId: bulkOrderId,
                  orderNumber: bulkOrder.orderId,
                  isBulk: true,
                  isNewOrder: true
                }
              });
            }
          } catch (err) {
            console.error('Verification failed:', err);
            alert(err.response?.data?.message || 'Payment verification failed. Please contact support.');
          } finally {
            setIsProcessing(false);
            setLoadingText('Initializing...');
          }
        },
        prefill: {
          name: selectedAddress?.receiverName || "",
          contact: selectedAddress?.phone || ""
        },
        theme: {
          color: "#843D9B"
        },
        modal: {
          ondismiss: () => {
            setIsProcessing(false);
            setLoadingText('Initializing...');
          }
        }
      };
      const rzp = new Razorpay(options);
      rzp.on('payment.failed', function (response) {
        setIsProcessing(false);
        setLoadingText('Initializing...');
        alert('Payment failed: ' + response.error.description);
      });
      rzp.open();
    } catch (error) {
      console.error('Payment process failed:', error);
      alert(error.response?.data?.message || 'Payment initialization failed. Please try again.');
      setIsProcessing(false);
      setLoadingText('Initializing...');
    }
  };
  if (!bulkOrderId && currentCheckoutItems.length === 0 && cartItems.length === 0 && !isProcessing && !hasNavigated.current) {
    return <Screen className="bg-white"><Box className="flex-1 bg-white flex flex-col items-center justify-center p-6 text-center">
                <Box className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-white text-[#6A2385] ring-1 ring-[#EFE8F4] shadow-[0_10px_24px_-16px_rgba(90,26,120,0.6)]"><I icon={ShoppingBag} size={32} /></Box>
                <Txt className="text-base font-bold text-gray-900 mb-1">Your cart is empty</Txt>
                <Txt className="text-xs text-gray-500 mb-4">Please select a service or product to continue.</Txt>
                <Btn onPress={() => navigate('/user/services')} className="px-6 py-3 bg-gradient-to-r from-[#8A3FA6] to-[#5A1A78] text-white rounded-full text-xs font-bold shadow-[0_12px_24px_-12px_rgba(90,26,120,0.9)] active:scale-95 cursor-pointer">
                    Explore Services
                </Btn>
            </Box></Screen>;
  }
  return <Screen className="bg-white"><Box className="flex-1 bg-white font-sans text-gray-900">
            {/* Full Screen Processing Loader */}
            {isProcessing && <Box className="fixed inset-0 bg-gray-900/60 backdrop-blur-md z-[1000] flex flex-col items-center justify-center text-white">
                    <Spin size={56} className="mb-6 text-indigo-400" />
                    <Txt className="text-xl font-black uppercase tracking-widest">{loadingText}</Txt>
                    <Txt className="text-xs font-bold text-gray-300 mt-2 opacity-80">Please do not close this window</Txt>
                </Box>}
            {/* 1. Header */}
            <Box className="sticky top-0 z-40 border-b border-[#F1EAF6] bg-white/95 px-4 py-3 backdrop-blur">
                <Box className="mx-auto flex max-w-xl items-center gap-2">
                    <Btn onPress={() => safeBack(navigate, '/user/checkout/address')} className="-ml-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#1A1523] hover:bg-[#F6EEFA] cursor-pointer">
                        <I icon={ArrowLeft} size={22} />
                    </Btn>
                    <Box className="min-w-0 flex-1">
                        <Txt className="truncate text-[18px] font-extrabold leading-tight tracking-tight text-[#1A1523]">Review &amp; Place Order</Txt>
                        <Txt className="truncate text-[12.5px] text-gray-500">
                            {isServiceCheckout && currentCheckoutItems.length > 1 ? `${currentCheckoutItems.length} outfits · one tailor · one delivery` : isServiceCheckout ? 'Check details and confirm your stitching order' : 'Check your details and confirm your order'}
                        </Txt>
                    </Box>
                    <Btn onPress={() => navigate('/user/cart')} className="relative -mr-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#6A2385] hover:bg-[#F6EEFA] cursor-pointer">
                        <I icon={ShoppingCart} size={21} />
                        {cartItems.length > 0 && <Txt className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E64980] px-1 text-[11px] font-bold text-white">
                                {cartItems.length}
                            </Txt>}
                    </Btn>
                </Box>
            </Box>

            <Scroll ref={scrollRef} className="flex-1" contentClassName="pb-6" keyboardShouldPersistTaps="handled">
            <Box className="mt-3 space-y-3.5 px-4 pb-4">

                {isServiceCheckout && !bulkOrderId && <OrderFlowStepper current={3} />}

                {isCalculatingDistance && <Box className="bg-white ring-1 ring-[#EFE8F4] p-4 rounded-[22px] flex items-center gap-3 text-[#6A2385] animate-pulse">
                        <Spin size={20} className="text-[#8A3FA6]" />
                        <Txt className="text-sm font-bold">Calculating road distance for Tailor visit...</Txt>
                    </Box>}

                {/* 2. Review Section */}
                {bulkOrderId && bulkOrder ? <Box className="relative overflow-hidden rounded-[22px] bg-white p-4 shadow-[0_8px_24px_-18px_rgba(42,15,56,0.45)] ring-1 ring-[#EFE8F4]">
                        <Box className="absolute top-0 right-0 p-3">
                            <Txt className="px-3 py-1 bg-primary/5 text-primary rounded-full text-[11.5px] font-black uppercase tracking-widest border border-primary/10">{isBulkBalance ? 'Bulk Order Balance' : 'Bulk Order Deposit'}</Txt>
                        </Box>
                        <Txt className="text-sm font-bold text-gray-900 mb-4 tracking-tight">Inquiry Review</Txt>
                        <Box className="flex gap-5">
                            <Box className="w-20 h-24 bg-gray-50 rounded-2xl flex items-center justify-center border border-gray-100 shrink-0">
                                <I icon={Package} size={24} className="text-gray-400" />
                            </Box>
                            <Box className="flex-1">
                                <Txt className="text-lg font-bold text-gray-900 leading-tight">{bulkOrder.serviceType}</Txt>
                                <Txt className="text-xs text-gray-500 font-semibold mt-1">{bulkOrder.organizationName || 'Bulk Inquiry'}</Txt>
                                <Box className="mt-4 flex items-center gap-6">
                                    <Box>
                                        <Txt className="text-[11.5px] text-gray-400 font-bold uppercase tracking-wider mb-0.5">Quantity</Txt>
                                        <Txt className="text-sm font-bold text-gray-900">{bulkOrder.estimatedQuantity} Units</Txt>
                                    </Box>
                                    <Box>
                                        <Txt className="text-[11.5px] text-gray-400 font-bold uppercase tracking-wider mb-0.5">Total Quote</Txt>
                                        <Txt className="text-sm font-bold text-gray-900">₹{(bulkOrder.quote?.totalAmount || 0).toLocaleString('en-IN')}</Txt>
                                    </Box>
                                </Box>
                            </Box>
                        </Box>
                    </Box> : isServiceCheckout ? <Box className="space-y-3">
                        {currentCheckoutItems.map((item, idx) => <Box key={item.basketId || idx} className="space-y-3">
                                {currentCheckoutItems.length > 1 && <Txt className="inline-flex rounded-full bg-white px-3 py-1 text-[12.5px] font-bold uppercase tracking-wider text-[#6A2385] ring-1 ring-[#E4D6EC]">
                                        Outfit {idx + 1} of {currentCheckoutItems.length}
                                    </Txt>}
                                <ServiceReviewCard service={item.serviceDetails} config={item.configuration} pricing={item.pricing} onRemove={!isBuyNowMode ? () => removeServiceItem(idx) : undefined} />
                            </Box>)}
                    </Box> : <Box className="rounded-[22px] bg-white p-4 shadow-[0_8px_24px_-18px_rgba(42,15,56,0.45)] ring-1 ring-[#EFE8F4]">
                        <Txt className="text-[16.5px] font-bold text-[#1A1523] mb-3">Cart Items ({cartItems.length})</Txt>
                        <Box className="space-y-4">
                            {cartItems.map(item => {
            const isItemAlteration = item.isAlteration;
            const imageSrc = isItemAlteration ? item.config?.alterationImages?.[0] : item.images?.[0] || item.image;
            const title = isItemAlteration ? 'Custom Alteration Request' : item.title;
            const description = isItemAlteration ? item.config?.alterationDescription : `Size: ${item.selectedSize} • ${item.selectedColor}`;
            const priceDisplay = isItemAlteration ? 'Awaiting Quote' : `₹${item.price}`;
            return <Box key={item.cartId} className="flex gap-4 items-center">
                                        <Box className="w-16 h-20 bg-[#F6EEFA] rounded-2xl overflow-hidden ring-1 ring-[#EFE8F4] shrink-0">
                                            <SafeImg src={imageSrc} alt={title} fallbackText={title} className="w-full h-full object-cover" />
                                        </Box>
                                        <Box className="flex-1">
                                            <Txt className="text-sm font-bold text-gray-900 line-clamp-1">{title}</Txt>
                                            <Txt className="text-xs text-gray-500 font-medium mt-1 line-clamp-1">{description}</Txt>
                                            <Box className="flex justify-between items-center mt-2">
                                                <Txt className="text-sm font-bold text-primary">{priceDisplay}</Txt>
                                                {!isItemAlteration && <Txt className="text-xs font-bold text-gray-400">QTY: {item.quantity}</Txt>}
                                            </Box>
                                        </Box>
                                    </Box>;
          })}
                        </Box>
                    </Box>}

                {/* 3. Pickup / Home visit */}
                {isServiceCheckout && !bulkOrderId && <ReviewCard icon={Home} title="Pickup / Home Visit" onEdit={editFirstService}>
                        <Box className="flex items-center gap-3 rounded-2xl bg-[#FBF7FD] p-3 ring-1 ring-[#EFE8F4]">
                            <Box className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#6A2385] ring-1 ring-[#EFE8F4]">
                                {hasTailorAtHome ? <I icon={Home} size={20} strokeWidth={1.7} /> : needsFabricPickup ? <I icon={Truck} size={20} strokeWidth={1.7} /> : <I icon={Package} size={20} strokeWidth={1.7} />}
                            </Box>
                            <Box className="min-w-0 flex-1">
                                <Txt className="text-[15.5px] font-bold text-[#1A1523]">
                                    {hasTailorAtHome ? 'Home Visit Selected' : needsFabricPickup ? 'Fabric Pickup' : 'No Pickup Needed'}
                                </Txt>
                                <Txt className="text-[13.5px] leading-snug text-[#4B4453]">
                                    {hasTailorAtHome ? 'Our executive will collect measurements at your home at the time you pick below.' : needsFabricPickup ? 'Our delivery partner will pick up your fabric from your address.' : "The tailor provides the fabric — nothing to hand over."}
                                </Txt>
                            </Box>
                            {hasTailorAtHome && <Box className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-bold ${visitFee > 0 ? 'bg-[#F3E9F8] text-[#6A2385]' : 'bg-emerald-50 text-emerald-600'}`}>
                                    <I icon={Gift} size={13} /> {visitFee > 0 ? `₹${visitFee}` : 'FREE'}
                                </Box>}
                        </Box>
                    </ReviewCard>}

                {/* 3.5. Measurement Visit Schedule Picker */}
                {hasTailorAtHome && <MeasurementSchedulePicker value={measurementSchedule} onChange={setMeasurementSchedule} />}

                {/* 4. Delivery details */}
                <ReviewCard icon={Truck} title="Delivery Details" onEdit={() => navigate('/user/checkout/address')}>
                    {selectedAddress ? <Box className="flex items-stretch overflow-hidden rounded-2xl bg-[#FBF7FD] ring-1 ring-[#F1E8F6]">
                            {isServiceCheckout && <Box className="flex w-[44%] shrink-0 items-center gap-2 border-r border-dashed border-[#E4D6EC] p-3">
                                    <I icon={Calendar} size={20} strokeWidth={1.7} className="shrink-0 text-[#6A2385]" />
                                    <Box className="min-w-0">
                                        <Txt className="text-[15px] font-bold capitalize text-[#1A1523]">{checkoutDeliveryType} Delivery</Txt>
                                        <Txt className="text-[13.5px] text-[#4B4453]">{checkoutDeliveryDays} Days · by {estimatedDeliveryDate}</Txt>
                                    </Box>
                                </Box>}
                            <Btn onPress={() => navigate('/user/checkout/address')} className="flex min-w-0 flex-1 items-center gap-2 p-3 text-left cursor-pointer">
                                <I icon={MapPin} size={20} strokeWidth={1.7} className="shrink-0 text-[#6A2385]" />
                                <Box className="min-w-0 flex-1">
                                    <Txt className="block text-[15px] font-bold text-[#1A1523]">Deliver to</Txt>
                                    <Txt className="line-clamp-2 block text-[13.5px] leading-snug text-[#4B4453]">
                                        {selectedAddress?.receiverName ? `${selectedAddress.receiverName}, ` : ''}{formatCheckoutAddress(selectedAddress)}
                                    </Txt>
                                </Box>
                                <I icon={ChevronRight} size={18} className="shrink-0 text-gray-400" />
                            </Btn>
                        </Box> : <Box className="space-y-3 rounded-2xl bg-amber-50 p-5 text-center ring-1 ring-amber-100">
                            <I icon={MapPin} size={30} className="mx-auto text-amber-500 opacity-60" />
                            <Txt className="text-xs font-bold text-amber-900">No Address Selected</Txt>
                            <Btn onPress={() => navigate('/user/checkout/address')} className="rounded-full bg-amber-500 px-4 py-2 text-xs font-bold text-white cursor-pointer">
                                Select Address Now
                            </Btn>
                        </Box>}
                </ReviewCard>

                {isCartAlteration ? <Box className="bg-white ring-1 ring-[#EFE8F4] rounded-[22px] p-5 text-center shadow-[0_8px_24px_-18px_rgba(42,15,56,0.45)]">
                        <Txt className="text-sm font-bold text-primary mb-1">Awaiting Quote</Txt>
                        <Txt className="text-xs text-primary/80">The tailor will review your request and send you a custom price quote. You do not need to pay anything right now.</Txt>
                    </Box> : isLoadingPricing ? <Box className="bg-white rounded-[22px] p-5 ring-1 ring-[#EFE8F4] animate-pulse space-y-3">
                        <Box className="h-4 bg-gray-200 rounded w-1/3 mb-4"></Box>
                        <Box className="h-3 bg-gray-200 rounded w-full"></Box>
                        <Box className="h-3 bg-gray-200 rounded w-full"></Box>
                    </Box> : <Box onLayout={e => { breakdownY.current = e.nativeEvent.layout.y; }}><BillDetails pricing={displayPricing} advancePercentage={effectiveAdvancePct} baseLabel={bulkOrderId ? (isBulkBalance ? "Balance Amount" : "Security Deposit") : isCartCheckout ? "Product Charges" : "Stitching Charges"} items={isServiceCheckout && !bulkOrderId ? currentCheckoutItems : []} /></Box>}

                {/* Coupons / offers (kept from the existing checkout) */}
                {!isCartAlteration && !bulkOrderId && !isLoadingPricing && <CouponOfferSection orderAmount={baseTotal} checkoutType={couponCheckoutType} appliedCoupon={appliedCoupon} onApplied={setAppliedCoupon} onRemoved={clearAppliedCoupon} />}

                {/* 5. Additional Instructions (Optional) */}
                <ReviewCard icon={FileText} title="Additional Instructions" optional onEdit={() => instructionsRef.current?.focus()}>
                    <Box className="rounded-2xl bg-[#FBF7FD] p-3 ring-1 ring-[#EFE4F5] focus-within:bg-white focus-within:ring-[#CBA8DD]">
                        <Input ref={instructionsRef} rows={2} maxLength={300} value={specialInstructions} onChangeText={e => setSpecialInstructions(e)} placeholder="E.g., Use fine finishing and same neck design as the reference image." className="w-full resize-none bg-transparent text-[14.5px] text-[#1A1523] outline-none placeholder:text-gray-400 min-h-[52px]" multiline textAlignVertical="top" />
                        {specialInstructions.length > 0 && <Txt className="text-right text-[12px] text-gray-400">{specialInstructions.length}/300</Txt>}
                    </Box>
                </ReviewCard>

                {/* Trust row */}
                <Box className="flex rounded-[22px] bg-white py-3.5 ring-1 ring-[#EFE8F4]">
                    {[{
          icon: ShieldCheck,
          title: 'Verified Tailors',
          sub: '100% checked'
        }, {
          icon: Lock,
          title: 'Secure Payment',
          sub: 'Safe & Encrypted'
        }, {
          icon: Headphones,
          title: 'Support',
          sub: 'Chat or Call'
        }].map(({
          icon: Icon,
          title,
          sub
        }, i) => <Box key={title} className={`flex-1 flex flex-col items-center px-1 text-center ${i ? 'border-l border-dashed border-[#E4D6EC]' : ''}`}>
                            <Box className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3E9F8] text-[#6A2385]"><I icon={Icon} size={18} strokeWidth={1.8} /></Box>
                            <Txt className="mt-1.5 text-[13.5px] font-bold text-[#1A1523]">{title}</Txt>
                            <Txt className="text-[12px] text-[#4B4453]">{sub}</Txt>
                        </Box>)}
                </Box>

            </Box>
            </Scroll>

            {/* Bottom Bar */}
            <Box className="rounded-t-[24px] bg-white px-4 pt-3.5 pb-3 shadow-[0_-12px_36px_-12px_rgba(42,15,56,0.22)] backdrop-blur-2xl">
                {walletEligible && walletBalance > 0 && <Box className="mx-auto mb-3 max-w-xl">
                        <WalletPayToggle balance={walletBalance} due={finalTotal} checked={useWallet} onChange={setUseWallet} />
                    </Box>}
                <Box className="mx-auto flex max-w-xl items-center justify-between gap-3">
                    <Box className="min-w-0 flex-1 text-left">
                        <Txt className="text-[12.5px] font-semibold text-gray-500">Total Payable</Txt>
                        <Box className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <Txt className="text-[24px] font-extrabold leading-tight text-[#1A1523]">₹{finalTotal.toLocaleString('en-IN')}</Txt>
                            <Btn onPress={() => scrollRef.current?.scrollTo({ y: breakdownY.current, animated: true })} className="flex items-center gap-0.5 whitespace-nowrap rounded-full bg-[#F6EEFA] px-2 py-0.5 text-[12.5px] font-semibold text-[#6A2385] ring-1 ring-[#E4D6EC] cursor-pointer">
                                View Breakdown <I icon={ChevronUp} size={14} />
                            </Btn>
                        </Box>
                        {effectiveAdvancePct < 100 && <Txt className="text-[12.5px] font-semibold text-[#6A2385]">Pay now ₹{advanceAmount.toLocaleString('en-IN')} (advance {effectiveAdvancePct}%)</Txt>}
                    </Box>
                    <Btn onPress={handlePayment} disabled={isProcessing || isLoadingPricing || !selectedAddress || paymentBlocked} className="flex shrink-0 items-center gap-2 rounded-full bg-gradient-to-r from-[#8A3FA6] to-[#5A1A78] px-6 py-3.5 text-[16.5px] font-bold text-white shadow-[0_12px_24px_-12px_rgba(74,18,101,0.9)] transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer">
                        {isProcessing ? <><Spin size={18} color="#fff" /> Submitting...</> : <>{paymentBlocked ? 'Payment Unavailable' : bulkOrderId ? (finalTotal > 0 ? 'Pay Now' : 'Accept Quote') : 'Place Order'} <I icon={ArrowRight} size={18} /></>}
                    </Btn>
                </Box>
            </Box>
        </Box></Screen>;
};
export default CheckoutSummary;
