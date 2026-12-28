import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Search, Filter, MoreVertical, Check, X, Scissors, Layers, CheckCircle2, Truck, Phone, MapPin, MessageSquare, Clock, ArrowLeft, Package, Calendar, User, Loader2, Heart, RefreshCcw, Navigation, XCircle, Sparkles, ChevronRight, Star, Plus, Ruler } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { io } from 'socket.io-client';
import { SOCKET_URL } from '../../../config/constants';
import { getToken } from '../../../utils/auth';
import { useTailorAuth } from '../context/AuthContext';
import { getPageCache, setPageCache } from '../utils/pageCache';
import api from '../services/api';
import { cn } from '../../../utils/cn';
import LiveDeliveryTracker from '../../../shared/components/LiveDeliveryTracker';
import CustomerDropoffTracker from '../../../shared/components/CustomerDropoffTracker';
import TailorLiveDeliveryTracker from '../../../shared/components/TailorLiveDeliveryTracker';
import { getDeliveryView } from '../../../shared/utils/deliverySearchState';
import toast from 'react-hot-toast';
import MeasurementDetail from './MeasurementDetail';
import MeasurementDataDisplay from '../../../components/Common/MeasurementDataDisplay';
import { isGarmentStoreOrder } from '../../../shared/utils/shiprocketEligibility';
import { formatOrderItemsTitle, getItemImage, getItemLabel } from '../../../utils/orderItems';
import { getExpectedDeliveryDate, formatDeliveryDate, describeDue } from '../utils/deliveryDate';

const DONE_STATUSES = ['delivered', 'product-delivered', 'order-completed', 'cancelled', 'failed-delivery'];

// Stitching / alteration orders carry a delivery promise; finished, cancelled and shop orders do not
const deliveryDueOf = (order) => {
    if (!order || DONE_STATUSES.includes(order.status) || isReadyMadeOrder(order)) return null;
    const date = getExpectedDeliveryDate(order);
    return date ? { date, ...describeDue(date) } : null;
};

const DUE_TONE = {
    red: 'bg-red-50 text-red-600 border-red-100',
    amber: 'bg-amber-50 text-amber-700 border-amber-100',
    green: 'bg-emerald-50 text-emerald-700 border-emerald-100',
};

// The alteration / custom design request behind an order item (populated by the tailor orders API)
const requestOf = (item) => item?.alterationRef || item?.customDesignRef || null;

const CUSTOMIZATION_SLOT_LABELS = {
    neck: 'Neck Design',
    sleeve: 'Sleeve Style',
    bottom: 'Bottom Style',
    embroidery: 'Embroidery Work',
    lacePiping: 'Lace / Piping',
    lining: 'Inner Lining',
    other: 'Customization'
};

const getNormalizedCustomizations = (item) => {
    const custs = item?.customizations || item?.configuration?.customizations || {};
    if (!custs || typeof custs !== 'object') return [];

    const entries = [];
    for (const [key, val] of Object.entries(custs)) {
        if (!val) continue;

        if (typeof val === 'string') {
            const trimmed = val.trim();
            if (trimmed) {
                entries.push({
                    key,
                    label: CUSTOMIZATION_SLOT_LABELS[key] || key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase()),
                    name: trimmed,
                    price: 0,
                    refImage: '',
                    description: '',
                    notes: '',
                    isCustom: true
                });
            }
        } else if (typeof val === 'object') {
            if (val.enabled === false) continue;
            const name = val.name || val.title || '';
            const refImage = val.refImage || val.image || '';
            const price = Number(val.price) || 0;
            const description = val.description || '';
            const notes = val.notes || '';

            if (name || refImage || price > 0 || description || notes) {
                entries.push({
                    key,
                    label: CUSTOMIZATION_SLOT_LABELS[key] || key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase()),
                    name: name || (notes ? 'Custom Instruction' : 'Custom Selection'),
                    price,
                    refImage,
                    description,
                    notes,
                    isCustom: !!val.isCustom
                });
            }
        }
    }
    return entries;
};

const getNormalizedAddons = (item) => {
    const rawAddons = item?.styleAddons || item?.addons || item?.configuration?.addons || item?.configuration?.styleAddons || [];
    if (!Array.isArray(rawAddons)) return [];
    return rawAddons.filter(a => a && (a.name || a.title || Number(a.price) > 0 || a.image || a.refImage)).map((a, idx) => ({
        _id: a._id || a.id || idx,
        name: a.name || a.title || 'Add-on Option',
        price: Number(a.price) || 0,
        image: a.image || a.refImage || '',
        description: a.description || '',
        category: a.category || ''
    }));
};

const isReadyMadeOrder = (order) =>
    Boolean(order?.items?.length && order.items.some((item) => item?.product) && !order.items.some((item) => item?.service));

const getOrderStatusBadge = (status, isReadyMade = false) => {
    const s = String(status || '').toLowerCase().replace(/_/g, '-');
    if (isReadyMade && s === 'in-progress') {
        return { label: 'Packing', className: 'bg-purple-50 text-[#843D9B] border border-purple-200' };
    }
    if (!s || s === 'pending') {
        return { label: 'Pending Accept', className: 'bg-amber-50 text-amber-700 border border-amber-200' };
    }
    if (s === 'accepted') {
        return { label: 'Accepted', className: 'bg-blue-50 text-blue-700 border border-blue-200' };
    }
    if (['fabric-ready-for-pickup', 'waiting-for-customer-dropoff', 'fabric-picked-up'].includes(s)) {
        return { label: s.replace(/-/g, ' '), className: 'bg-indigo-50 text-indigo-700 border border-indigo-200' };
    }
    if (['fabric-delivered', 'fabric-received', 'order-received'].includes(s)) {
        return { label: s.replace(/-/g, ' '), className: 'bg-teal-50 text-teal-700 border border-teal-200' };
    }
    if (['cutting', 'stitching', 'finishing', 'quality-check', 'in-progress'].includes(s)) {
        return { label: s.replace(/-/g, ' '), className: 'bg-purple-50 text-[#843D9B] border border-purple-200' };
    }
    if (['ready', 'ready-for-delivery', 'ready-for-pickup'].includes(s)) {
        return { label: s.replace(/-/g, ' '), className: 'bg-cyan-50 text-cyan-800 border border-cyan-200' };
    }
    if (s === 'out-for-delivery') {
        return { label: 'Out for Delivery', className: 'bg-orange-50 text-orange-700 border border-orange-200' };
    }
    if (['delivered', 'product-delivered', 'order-completed'].includes(s)) {
        return { label: 'Delivered', className: 'bg-emerald-50 text-emerald-700 border border-emerald-200' };
    }
    if (s === 'cancelled') {
        return { label: 'Cancelled', className: 'bg-rose-50 text-rose-700 border border-rose-200' };
    }
    return { label: s.replace(/-/g, ' '), className: 'bg-gray-100 text-gray-800 border border-gray-200' };
};

const Orders = () => {
    const { user } = useTailorAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const [selectedOrder, setSelectedOrder] = useState(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    // Order detail: which group of details is visible ('garment' | 'measurements')
    const [detailSection, setDetailSection] = useState('garment');
    useEffect(() => { setDetailSection('garment'); }, [selectedOrder?._id]);
    const [activeTab, setActiveTab] = useState('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [activeMenuId, setActiveMenuId] = useState(null);
    const [orders, setOrders] = useState(() => getPageCache('me', 'orders:all') || []);
    const [isLoading, setIsLoading] = useState(false);
    const [shiprocketValidation, setShiprocketValidation] = useState(null);
    const [unreadChats, setUnreadChats] = useState(() => getPageCache('me', 'orders:unread') || {});

    // Production Notes State for Active Orders
    const [productionNotes, setProductionNotes] = useState({});
    const [noteInput, setNoteInput] = useState('');

    // Dispatch Delivery Modal State
    const [dispatchOrder, setDispatchOrder] = useState(null);
    // Customer self drop-off: tailor types the customer's drop-off code to confirm receipt
    const [fabricCodeOrder, setFabricCodeOrder] = useState(null);
    const [fabricCode, setFabricCode] = useState('');
    const [isDispatching, setIsDispatching] = useState(false);
    const [updatingOrders, setUpdatingOrders] = useState({});
    const [dispatchingMethod, setDispatchingMethod] = useState(null);
    const lastNewOrderEventRef = useRef({ key: null, at: 0 });
    const fetchSequenceRef = useRef(0);

    // Ref to always have the latest activeTab in socket/timer callbacks without re-subscribing
    const activeTabRef = useRef(activeTab);
    useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);

    const fetchOrders = useCallback(async (tabOverride) => {
        const tab = tabOverride || activeTabRef.current;
        const sequence = ++fetchSequenceRef.current;
        // Show this tab's last list instantly; only spin when it has never loaded
        const cachedList = getPageCache('me', `orders:${tab}`);
        if (cachedList) setOrders(cachedList);
        setIsLoading(!cachedList);
        try {
            const [response, unreadRes] = await Promise.all([
                api.get(`/tailors/orders?status=${tab}`),
                api.get(`/orders/chats/unread`).catch(() => ({ data: { success: false } }))
            ]);
            
            if (unreadRes.data?.success) {
                setUnreadChats(unreadRes.data.data || {});
                setPageCache('me', 'orders:unread', unreadRes.data.data || {});
            }

            // A request for the previous tab may finish after Accept switched us
            // to Active. Never let that stale response overwrite the current tab.
            if (sequence === fetchSequenceRef.current && response.data.success) {
                const list = response.data.data || [];
                setOrders(list);
                setPageCache('me', `orders:${tab}`, list);
                // Keep open modal OTP/status in sync with server (select+ includes OTPs)
                setSelectedOrder((prev) => {
                    let targetId = prev ? prev._id : sessionStorage.getItem('tailorSelectedOrderId');
                    if (!targetId) return prev;
                    
                    const fresh = list.find((o) => String(o._id) === String(targetId));
                    if (fresh && !prev) {
                        setIsModalOpen(true);
                    }
                    return fresh || prev;
                });
            }
        } catch (error) {
            if (sequence === fetchSequenceRef.current) {
                console.error('Error fetching orders:', error);
            }
        } finally {
            if (sequence === fetchSequenceRef.current) {
                setIsLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        if (selectedOrder) {
            if (isGarmentStoreOrder(selectedOrder) && !selectedOrder.shiprocketDetails?.shipmentId) {
                api.get(`/shiprocket/validate/${selectedOrder._id}`)
                   .then(res => setShiprocketValidation(res.data.data))
                   .catch(err => setShiprocketValidation({ isValid: false, errors: ['Failed to load validation status'] }));
            }
        } else {
            setShiprocketValidation(null);
        }
    }, [selectedOrder]);

    const handleStatusUpdate = async (orderId, status, extraPayload = {}) => {
        setUpdatingOrders(prev => ({ ...prev, [orderId]: true }));
        try {
            const response = await api.patch(`/tailors/orders/${orderId}/status`, { status, ...extraPayload });
            if (response.data.success) {
                const updatedObj = response.data.data;
                const displayId = updatedObj?.orderId || orderId;
                const statusKey = String(status).toLowerCase();
                window._lastStatusToastTime = Date.now();
                toast.success(`Status updated to ${status.replace(/-/g, ' ')}`, {
                    id: `toast-status-${displayId}-${statusKey}`
                });
                if (updatedObj) {
                    setOrders(prev => prev.map(o => (String(o._id) === String(orderId) ? { ...o, ...updatedObj } : o)));
                    if (selectedOrder && String(selectedOrder._id) === String(orderId)) {
                        setSelectedOrder(prev => (prev ? { ...prev, ...updatedObj } : updatedObj));
                    }
                }
                if (status === 'accepted') {
                    // Accepted orders belong to the Active tab now
                    setActiveTab('active');
                    fetchOrders('active');
                } else {
                    fetchOrders();
                }
                return response.data;
            }
        } catch (error) {
            console.error('Error updating status:', error);
            toast.error(error.response?.data?.message || 'Failed to update status');
        } finally {
            setUpdatingOrders(prev => ({ ...prev, [orderId]: false }));
        }
    };

    const submitFabricCode = async (e) => {
        e?.preventDefault?.();
        if (!fabricCodeOrder || !/^\d{6}$/.test(fabricCode)) return;
        const result = await handleStatusUpdate(fabricCodeOrder._id, 'fabric-received', { otp: fabricCode });
        if (result?.success) {
            setFabricCodeOrder(null);
            setFabricCode('');
        }
    };

    const handleDispatchAction = async (method) => {
        if (!dispatchOrder) return;
        setDispatchingMethod(method);
        setIsDispatching(true);
        try {
            const isBroadcastOrAuto = method === 'broadcast' || method === 'auto';
            let statusToSend = dispatchOrder.targetStatus || dispatchOrder.order.status;

            // Broadcast must stay on ready-for-delivery so partners can accept.
            // out-for-delivery only happens after a partner claims the job.
            if (isBroadcastOrAuto && statusToSend === 'out-for-delivery') {
                statusToSend = 'ready-for-delivery';
            }
            
            await handleStatusUpdate(dispatchOrder.order._id, statusToSend, { 
                autoAssign: isBroadcastOrAuto,
                deliveryMethod: method 
            });
            if (method === 'shiprocket') {
                toast.success('Shiprocket selected. Open the order and use the Shiprocket section to create the shipment.');
            }
            setDispatchOrder(null);
        } finally {
            setIsDispatching(false);
            setDispatchingMethod(null);
        }
    };

    // Socket listener for new chat messages
    useEffect(() => {
        let socket;
        if (user && getToken()) {
            socket = io(SOCKET_URL, {
                auth: { token: getToken() }
            });
            
            socket.on('new_chat_message', (msg) => {
                if (msg.senderModel !== 'Tailor') {
                    setUnreadChats(prev => ({
                        ...prev,
                        [msg.order]: (prev[msg.order] || 0) + 1
                    }));
                }
            });
            
            // Join user room for tailor
            socket.on('connect', () => {
                socket.emit('join_user_room', user._id || user.id);
            });
        }
        
        return () => {
            if (socket) {
                socket.off('new_chat_message');
                socket.off('connect');
            }
        };
    }, [user]);

    const handleShiprocketAction = async (action, orderId) => {
        try {
            setUpdatingOrders(prev => ({ ...prev, [orderId]: true }));
            let response;
            if (action === 'create-shipment') {
                response = await api.post(`/shiprocket/create-shipment/${orderId}`);
                toast.success("Shipment created!");
            } else if (action === 'generate-awb') {
                response = await api.post(`/shiprocket/generate-awb/${orderId}`);
                toast.success("AWB generated!");
            } else if (action === 'schedule-pickup') {
                response = await api.post(`/shiprocket/schedule-pickup/${orderId}`);
                toast.success("Pickup scheduled!");
            } else if (action === 'label') {
                response = await api.get(`/shiprocket/label/${orderId}`);
                window.open(response.data.data.label_url, '_blank');
            }
            
            await fetchOrders();
            if (response?.data?.data && selectedOrder && selectedOrder._id === orderId) {
                setSelectedOrder(response.data.data);
                if (action === 'create-shipment') {
                   setShiprocketValidation(null);
                }
            }
        } catch (error) {
            console.error('Shiprocket action error:', error);
            toast.error(error.response?.data?.message || "Action failed");
        } finally {
            setUpdatingOrders(prev => ({ ...prev, [orderId]: false }));
        }
    };

    const [socketInstance, setSocketInstance] = useState(null);

    useEffect(() => {
        const socket = io(SOCKET_URL, {
            auth: {
                token: getToken()
            }
        });
        setSocketInstance(socket);
        const userId = user?._id || user?.id;
        const joinOwnRoom = () => {
            if (userId) socket.emit('join_user_room', String(userId));
        };
        socket.on('connect', joinOwnRoom);
        joinOwnRoom();

        const handleNewOrder = (data = {}) => {
            const eventKey = String(data._id || data.orderId || '');
            const now = Date.now();
            if (
                eventKey &&
                lastNewOrderEventRef.current.key === eventKey &&
                now - lastNewOrderEventRef.current.at < 3000
            ) {
                return;
            }
            lastNewOrderEventRef.current = { key: eventKey, at: now };
            
            // Play loud buzzer (dispatch alert)
            try { playNotificationSound('tailor'); } catch(e) {}
            
            toast.success('New order received', { id: `toast-order-${eventKey || 'new'}` });
            fetchOrders();
        };
        // createOrder emits receive_new_order directly and notification utility
        // emits new_order; listen to both so neither delivery path is missed.
        socket.on('receive_new_order', handleNewOrder);
        socket.on('new_order', handleNewOrder);
        
        // Refresh orders when delivery partner updates status, picks up fabric, generates OTP, etc.
        socket.on('order_status_updated', (data = {}) => {
            const rawStatus = typeof data.status === 'string' ? data.status.toLowerCase().replace(/_/g, '-') : null;
            const patch = {};
            if (rawStatus) patch.status = rawStatus;
            if (data.acceptedAt !== undefined) patch.acceptedAt = data.acceptedAt;
            if (data.pickupDeliveryStatus !== undefined) patch.pickupDeliveryStatus = data.pickupDeliveryStatus;
            if (data.dropoffDeliveryStatus !== undefined) patch.dropoffDeliveryStatus = data.dropoffDeliveryStatus;
            if (data.deliveryStatus !== undefined) patch.deliveryStatus = data.deliveryStatus;
            if (data.deliverySearch !== undefined) patch.deliverySearch = data.deliverySearch;
            if (data.dropoffDeliveryOtp !== undefined) patch.dropoffDeliveryOtp = data.dropoffDeliveryOtp;
            if (data.pickupDeliveryOtp !== undefined) patch.pickupDeliveryOtp = data.pickupDeliveryOtp;
            if (data.dropoffOtpVerified !== undefined) patch.dropoffOtpVerified = data.dropoffOtpVerified;
            if (data.pickupOtpVerified !== undefined) patch.pickupOtpVerified = data.pickupOtpVerified;
            if (data.paymentStatus !== undefined) patch.paymentStatus = data.paymentStatus;
            if (data.advancePaymentStatus !== undefined) patch.advancePaymentStatus = data.advancePaymentStatus;
            if (data.remainingPaymentStatus !== undefined) patch.remainingPaymentStatus = data.remainingPaymentStatus;

            const matches = (o) =>
                (data._id && String(o._id) === String(data._id)) ||
                (data.orderId && o.orderId === data.orderId);

            if (Object.keys(patch).length > 0) {
                setSelectedOrder(prev => (prev && matches(prev) ? { ...prev, ...patch } : prev));
                setOrders(prev => prev.map(o => (matches(o) ? { ...o, ...patch } : o)));
            }

            // Always re-fetch for full consistency (OTP select+, populated partners, etc.)
            fetchOrders();
        });

        socket.on('new_notification', (data = {}) => {
            // Re-fetch orders for any delivery or order status update notification
            const notifType = data.type || '';
            const isOrderNotif = [
                'PARTNER_ACCEPTED', 'PARTNER_ASSIGNED', 'FABRIC_PICKED_UP', 
                'OTP_GENERATED', 'REACHED_DROPOFF', 'FABRIC_DELIVERED', 'STATUS_UPDATE', 'ORDER_CREATED'
            ].includes(notifType) || data?.data?.orderId || data?.orderId;

            if (isOrderNotif) {
                fetchOrders();
            }
        });

        return () => {
            socket.off('connect', joinOwnRoom);
            socket.off('receive_new_order', handleNewOrder);
            socket.off('new_order', handleNewOrder);
            socket.off('order_status_updated');
            socket.off('new_notification');
        };
        // Socket should NOT depend on activeTab — fetchOrders uses activeTabRef
        // to always fetch with the current tab without needing to disconnect/reconnect
    }, [user?._id, fetchOrders]);

    // Join order room when modal is opened so tailor receives live tracking / locationUpdated
    useEffect(() => {
        if (!socketInstance || !selectedOrder?._id) return;
        const oid = String(selectedOrder._id);
        socketInstance.emit('join_order_room', oid);

        const handleLocationUpdate = (data) => {
            if (String(data.orderId) === oid && data.currentLocation) {
                setSelectedOrder(prev => {
                    if (!prev || String(prev._id) !== oid) return prev;
                    return {
                        ...prev,
                        deliveryTracking: {
                            ...(prev.deliveryTracking || {}),
                            currentLocation: data.currentLocation,
                            eta: data.eta || prev.deliveryTracking?.eta,
                            distanceRemaining: data.distanceRemaining ?? prev.deliveryTracking?.distanceRemaining,
                            lastUpdated: data.timestamp || new Date()
                        }
                    };
                });
            }
        };

        socketInstance.on('locationUpdated', handleLocationUpdate);

        return () => {
            socketInstance.emit('leave_order_room', oid);
            socketInstance.off('locationUpdated', handleLocationUpdate);
        };
    }, [socketInstance, selectedOrder?._id]);

    useEffect(() => {
        fetchOrders();
    }, [activeTab]);

    // Socket delivery can be interrupted by device sleep/network changes. Keep a
    // small polling fallback so newly assigned orders and status changes recover.
    useEffect(() => {
        const interval = window.setInterval(() => {
            if (document.visibilityState === 'visible') fetchOrders();
        }, 20000);
        return () => window.clearInterval(interval);
    }, [fetchOrders]);

    useEffect(() => {
        if (location.state) {
            let stateHandled = false;
            
            if (location.state.highlightOrderTitle) {
                setSearchQuery(location.state.highlightOrderTitle);
                stateHandled = true;
            }
            if (location.state.orderStatus) {
                const status = location.state.orderStatus;
                if (status === 'Pending' || status === 'Active') setActiveTab('active');
                if (status === 'Done') setActiveTab('history');
                stateHandled = true;
            }
            if (location.state.status) {
                const s = location.state.status;
                if (s === 'pending') setActiveTab('new');
                if (s === 'in-progress') setActiveTab('active');
                if (s === 'completed') setActiveTab('history');
                stateHandled = true;
            }

            let highlightHandled = false;
            if (location.state.highlightOrderId) {
                if (orders.length > 0) {
                    const targetOrder = orders.find(o => o._id === location.state.highlightOrderId);
                    if (targetOrder) {
                        setSelectedOrder(targetOrder);
                        setIsModalOpen(true);
                    }
                    highlightHandled = true;
                } else {
                    // Orders not loaded yet, wait for next render before clearing state
                    return;
                }
            }

            if (stateHandled || highlightHandled) {
                // Clear state from React Router so refresh or state changes don't re-trigger initial tab override
                navigate(location.pathname, { replace: true, state: {} });
            }
        }
    }, [location.state, navigate, location.pathname, orders]);

    // Sync selectedOrder with the latest data from the orders list
    useEffect(() => {
        if (selectedOrder && orders.length > 0) {
            const updatedOrder = orders.find(o => String(o._id) === String(selectedOrder._id));
            if (updatedOrder) {
                // Ensure the modal updates if the order was modified (like tracking history or status)
                // We use JSON.stringify to do a deep comparison avoiding unnecessary re-renders
                if (JSON.stringify(updatedOrder) !== JSON.stringify(selectedOrder)) {
                    setSelectedOrder(updatedOrder);
                }
            }
        }
    }, [orders]);

    const filteredOrders = orders.filter(order => {
        const q = searchQuery.toLowerCase();
        const orderId = order.orderId || '';
        const customerName = order.customer?.name || '';
        const itemMatch = (order.items || []).some((item) => {
            const title = item.service?.title || item.service?.name || item.product?.name || '';
            return title.toLowerCase().includes(q);
        });

        return orderId.toLowerCase().includes(q) ||
            customerName.toLowerCase().includes(q) ||
            itemMatch;
    });

    const handleAction = (action, order) => {
        if (action === 'View Detail') {
            setSelectedOrder(order);
            sessionStorage.setItem('tailorSelectedOrderId', order._id);
            setIsModalOpen(true);
        } else if (action === 'Accept Order') {
            handleStatusUpdate(order._id, 'accepted');
        } else if (action === 'Reject Order') {
            handleStatusUpdate(order._id, 'cancelled');
        }
    };

    const handleAddNote = (orderId) => {
        if (!noteInput.trim()) return;
        const noteObj = { text: noteInput, time: 'Today, ' + new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) };
        setProductionNotes(prev => ({
            ...prev,
            [orderId]: [...(prev[orderId] || []), noteObj]
        }));
        setNoteInput('');
    };

    /* ── DETAIL MODAL (FIGMA MATCH) ── */
    const OrderDetailModal = ({ order, isOpen, onClose }) => {
        if (!order || !isOpen) return null;

        // Status is the workflow source of truth. Missing legacy acceptedAt must not
        // rewind an in-progress order back to the Accept Order screen.
        const isReadyMade = isReadyMadeOrder(order);
        const isPending = order.status === 'pending';
        const hasGarmentDetails = !isReadyMade && order.items?.some((item) => getNormalizedAddons(item).length > 0 || getNormalizedCustomizations(item).length > 0);
        const hasMeasurementDetails = !isReadyMade && Boolean(order.isMeasurementHome || order.measurementReport || order.items?.some(item => {
                        const m = item.measurements;
                        if (!m) return false;
                        if (m instanceof Map) return m.size > 0;
                        return Object.keys(m).length > 0;
                    }));
        const canRequestApproval = ['pending', 'measurements-uploaded', 'accepted', 'measurement-verification', 'measurement-revision-required'].includes(order.status);

        return (
            <div className="fixed inset-0 z-[60] bg-white flex flex-col animate-in fade-in duration-200 overflow-y-auto pb-24">
                {/* Header */}
                <div className="bg-white px-2 h-14 flex items-center justify-between border-b border-gray-100 sticky top-0 z-50 shrink-0">
                    <button onClick={onClose} aria-label="Back" className="p-2 rounded-xl text-gray-700 hover:bg-gray-100 transition-colors">
                        <ArrowLeft size={22} />
                    </button>
                    <h1 className="text-base font-bold text-[#843D9B] tracking-wide">SEWZELLA</h1>
                    <div className="w-9 h-9 mr-1 bg-[#F5EDFA] rounded-full flex items-center justify-center text-[#843D9B] font-bold text-sm">
                        {order.customer?.name?.charAt(0) || 'C'}
                    </div>
                </div>

                <div className="flex-1 p-3 space-y-3 max-w-md mx-auto w-full">
                    
                    {/* Active Issue Warning & OTPs */}
                    {order.reportedIssue && !['resolved', 'rejected', 'closed'].includes(order.reportedIssue.status) && (
                        <div className="bg-red-50 rounded-xl p-4 border border-red-100 mb-4">
                            <div className="flex items-center justify-between mb-3">
                                <p className="text-[12.5px] font-bold text-red-600 uppercase tracking-widest flex items-center gap-2">
                                    <XCircle size={14} /> Active Issue Reported
                                </p>
                                <span className="text-[10.5px] font-bold uppercase bg-red-100 text-red-700 px-2 py-1 rounded-md">
                                    {order.reportedIssue.status.replace(/_/g, ' ')}
                                </span>
                            </div>
                            <p className="text-sm font-medium text-red-900 mb-4 bg-white/50 p-3 rounded-xl border border-red-100/50">
                                {order.reportedIssue.description}
                            </p>
                            
                            {/* Rework OTPs */}
                            {order.reportedIssue.reworkOrder && (
                                <div className="space-y-2 mt-2">
                                    {order.reportedIssue.reworkOrder.dropoffDeliveryOtp && ['pending', 'accepted', 'pickup_completed'].includes(order.reportedIssue.status) && (
                                        <div className="flex justify-between items-center bg-white p-3 rounded-xl border border-red-100">
                                            <div>
                                                <p className="text-[11.5px] font-bold text-red-400 uppercase tracking-widest">Dropoff to Tailor OTP</p>
                                                <p className="text-[12.5px] font-medium text-gray-600 mt-0.5">Give to rider when receiving garment</p>
                                            </div>
                                            <p className="text-xl font-bold text-gray-900 tracking-widest bg-gray-50 px-3 py-1 rounded-lg border border-gray-100">
                                                {order.reportedIssue.reworkOrder.dropoffDeliveryOtp}
                                            </p>
                                        </div>
                                    )}
                                    {order.reportedIssue.reworkOrder.pickupDeliveryOtp && ['ready_for_delivery'].includes(order.reportedIssue.status) && (
                                        <div className="flex justify-between items-center bg-white p-3 rounded-xl border border-red-100">
                                            <div>
                                                <p className="text-[11.5px] font-bold text-red-400 uppercase tracking-widest">Pickup from Tailor OTP</p>
                                                <p className="text-[12.5px] font-medium text-gray-600 mt-0.5">Give to rider when returning fixed garment</p>
                                            </div>
                                            <p className="text-xl font-bold text-gray-900 tracking-widest bg-gray-50 px-3 py-1 rounded-lg border border-gray-100">
                                                {order.reportedIssue.reworkOrder.pickupDeliveryOtp}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Order ID & Meta */}
                    <div className="bg-white rounded-xl p-4 border border-gray-100 flex justify-between items-center">
                        <div>
                            <p className="text-[11.5px] font-bold text-gray-400 uppercase tracking-widest mb-1">Order ID</p>
                            <h3 className="text-lg font-bold text-gray-900 tracking-tight break-all leading-tight">#{order.orderId || 'ALT-8829-X'}</h3>
                            <p className="text-[12.5px] text-gray-400 font-medium mt-1 flex items-center gap-1">
                                <Clock size={12} /> Placed {new Date(order.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                            </p>
                        </div>
                        {(() => {
                            const badge = getOrderStatusBadge(order.status, isReadyMade);
                            return (
                                <span className={`text-[11.5px] font-semibold uppercase px-2.5 py-1 rounded-full text-center shrink-0 max-w-[45%] ${badge.className}`}>
                                    {badge.label}
                                </span>
                            );
                        })()}
                    </div>

                    {/* Promised delivery date */}
                    {(() => {
                        const due = deliveryDueOf(order);
                        if (!due) return null;
                        return (
                            <div className="bg-white rounded-xl p-4 border border-gray-100 flex items-center gap-3">
                                <span className="w-10 h-10 rounded-xl bg-[#F5EDFA] text-[#843D9B] flex items-center justify-center shrink-0">
                                    <Calendar size={18} />
                                </span>
                                <div className="flex-1 min-w-0">
                                    <p className="text-[11.5px] font-bold text-gray-400 uppercase tracking-widest">Deliver to customer by</p>
                                    <p className="text-[15.5px] font-bold text-gray-900 mt-0.5">{formatDeliveryDate(due.date)}</p>
                                    {!order.expectedDeliveryDate && !order.acceptedAt && (
                                        <p className="text-[12px] text-gray-400 mt-0.5">Estimated — fixed when you accept the order</p>
                                    )}
                                </div>
                                <span className={`text-[11.5px] font-semibold px-2.5 py-1 rounded-full border shrink-0 ${DUE_TONE[due.tone]}`}>{due.text}</span>
                            </div>
                        );
                    })()}
                    {/* Order Items Section */}
                    <div className="space-y-3 pt-2">
                        {order.isBridalConsultation && (
                            <div className="bg-rose-50 rounded-xl p-4 border border-rose-100 mb-4">
                                <div className="flex items-center gap-2 mb-3">
                                    <Heart size={18} className="text-rose-500 fill-rose-500" />
                                    <h4 className="text-sm font-bold text-rose-900 uppercase tracking-widest">Bridal Consultation</h4>
                                </div>
                                <div className="grid grid-cols-2 gap-4 mb-3">
                                    <div>
                                        <p className="text-[11.5px] font-bold text-rose-400 uppercase tracking-widest">Preferred Date</p>
                                        <p className="text-sm font-bold text-rose-950">{order.bridalDate || 'N/A'}</p>
                                    </div>
                                    <div>
                                        <p className="text-[11.5px] font-bold text-rose-400 uppercase tracking-widest">Preferred Time</p>
                                        <p className="text-sm font-bold text-rose-950">{order.bridalTime || 'N/A'}</p>
                                    </div>
                                </div>
                                <div>
                                    <p className="text-[11.5px] font-bold text-rose-400 uppercase tracking-widest mb-1">Customer Notes</p>
                                    <p className="text-xs text-rose-900 leading-relaxed font-medium bg-white/50 p-3 rounded-xl border border-rose-100/50">
                                        {order.bridalNotes || 'No notes provided.'}
                                    </p>
                                </div>
                            </div>
                        )}
                        <p className="text-[12.5px] font-bold text-gray-900 uppercase tracking-widest">Order Items ({order.items?.length || 0})</p>
                        {order.items?.map((item, idx) => (
                            <div key={idx} className="bg-white rounded-xl p-4 border border-gray-100 flex flex-col gap-3 shadow-2xs">
                                <div className="flex items-center gap-3">
                                    <div className="w-16 h-16 bg-gray-50 border border-gray-100 rounded-xl flex items-center justify-center shrink-0 overflow-hidden">
                                        {requestOf(item)?.images?.[0] || item.selectedFabric?.image || item.selectedFabric?.images?.[0] || item.product?.image || item.product?.images?.[0] || item.service?.image || item.service?.images?.[0] ? (
                                            <img src={requestOf(item)?.images?.[0] || item.selectedFabric?.image || item.selectedFabric?.images?.[0] || item.product?.image || item.product?.images?.[0] || item.service?.image || item.service?.images?.[0]} className="w-full h-full object-cover" />
                                        ) : (
                                            <Scissors size={24} className="text-gray-400" />
                                        )}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex justify-between items-start gap-2">
                                            <h4 className="text-[16.5px] font-bold text-gray-900 leading-snug truncate">{item.service?.title || item.product?.name || getItemLabel(item)}</h4>
                                            <p className="text-[16.5px] font-bold text-gray-900 shrink-0">₹{Math.round(((Number(item.price) || 0) + (item.styleAddons || []).reduce((s, a) => s + (Number(a?.price) || 0), 0) + Object.values(item.customizations || {}).reduce((s, c) => s + (c?.enabled ? Number(c.price) || 0 : 0), 0)) * (Number(item.quantity) || 1))}</p>
                                        </div>
                                        <p className="text-[12.5px] text-gray-400 mt-0.5 font-medium">
                                            {item.product && !item.service
                                                ? 'Store / Shop Product'
                                                : (item.fabricSource === 'platform' ? 'Platform Fabric' : 'Customer Fabric')}
                                        </p>
                                        <div className="flex flex-wrap gap-2 mt-2">
                                            {item.product && !item.service ? (
                                                <>
                                                    <span className="text-[10.5px] font-bold uppercase bg-gray-50 text-gray-600 px-2 py-0.5 rounded-md border border-gray-100">
                                                        Qty: {item.quantity || 1}
                                                    </span>
                                                    {item.selectedSize && (
                                                        <span className="text-[10.5px] font-bold uppercase bg-purple-50 text-[#843D9B] px-2 py-0.5 rounded-md border border-purple-100">
                                                            Size: {item.selectedSize}
                                                        </span>
                                                    )}
                                                    {item.selectedColor && (
                                                        <span className="text-[10.5px] font-bold uppercase bg-gray-50 text-gray-600 px-2 py-0.5 rounded-md border border-gray-100">
                                                            {item.selectedColor}
                                                        </span>
                                                    )}
                                                </>
                                            ) : (
                                                <>
                                                    <span className="text-[10.5px] font-bold uppercase bg-gray-50 text-gray-600 px-2 py-0.5 rounded-md border border-gray-100">
                                                        Size: {item.measurements?.type === 'slip' ? 'Slip' : 'Custom'}
                                                    </span>
                                                    <span className={`text-[10.5px] font-bold uppercase px-2 py-0.5 rounded-md border ${item.deliveryType === 'express' ? 'bg-red-50 text-[#843D9B] border-red-100' : 'bg-blue-50 text-blue-600 border-blue-100'}`}>
                                                        {item.deliveryType || 'Standard'}
                                                    </span>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* What the customer asked for (alteration / custom design request) */}
                                {requestOf(item) && (
                                    <div className="p-3 bg-purple-50/70 rounded-xl border border-purple-100 space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <p className="text-[11.5px] font-bold uppercase text-[#843D9B] tracking-wider flex items-center gap-1.5">
                                                <Scissors size={12} /> {item.isAlteration ? 'Alteration request' : 'Custom design request'}
                                            </p>
                                            <span className="text-[10.5px] font-bold uppercase bg-purple-100 text-purple-800 px-2 py-0.5 rounded-md shrink-0">
                                                #{requestOf(item).alterationId || requestOf(item).customDesignId}
                                            </span>
                                        </div>
                                        <p className="text-[13.5px] text-gray-800 leading-relaxed whitespace-pre-wrap">{requestOf(item).description}</p>
                                        {requestOf(item).estimatedCompletionTime && (
                                            <p className="text-[12.5px] text-gray-500">Your quote: ₹{requestOf(item).quoteAmount} · {requestOf(item).estimatedCompletionTime} to complete</p>
                                        )}
                                        {requestOf(item).images?.length > 0 && (
                                            <div className="flex gap-2 overflow-x-auto pb-1">
                                                {requestOf(item).images.map((img, i) => (
                                                    <img
                                                        key={i}
                                                        src={img}
                                                        alt={`Request photo ${i + 1}`}
                                                        onClick={() => window.open(img, '_blank')}
                                                        className="h-20 w-20 shrink-0 cursor-pointer rounded-lg border border-purple-200 object-cover"
                                                    />
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {(item.selectedStyle || item.configuration?.selectedStyle) && (
                                    <div className="p-3 bg-purple-50/70 rounded-xl border border-purple-100 space-y-2">
                                        <div className="flex items-center justify-between">
                                            <p className="text-[11.5px] font-bold uppercase text-[#843D9B] tracking-wider flex items-center gap-1.5">
                                                <Scissors size={12} /> {(item.selectedStyle || item.configuration?.selectedStyle).isCustom ? '📸 Custom Reference Design Photo' : '✂️ Selected Style Variant'}
                                            </p>
                                            <span className="text-[9.5px] font-bold uppercase bg-purple-100 text-purple-800 px-2 py-0.5 rounded-md">
                                                {(item.selectedStyle || item.configuration?.selectedStyle).isCustom ? 'Custom Upload' : 'Variant'}
                                            </span>
                                        </div>
                                        <p className="text-xs font-bold text-gray-900">{(item.selectedStyle || item.configuration?.selectedStyle).name || 'Custom Design'}</p>
                                        {(item.selectedStyle || item.configuration?.selectedStyle).image && (
                                            <div className="relative group max-w-full overflow-hidden rounded-xl border border-purple-200 shadow-xs bg-white mt-1">
                                                <img 
                                                    src={(item.selectedStyle || item.configuration?.selectedStyle).image} 
                                                    alt="Style Reference" 
                                                    className="w-full max-h-48 object-contain cursor-pointer transition-transform duration-300 hover:scale-105"
                                                    onClick={() => window.open((item.selectedStyle || item.configuration?.selectedStyle).image, '_blank')}
                                                />
                                                <div className="absolute bottom-1.5 right-1.5 bg-black/60 text-white text-[10.5px] font-bold px-2 py-0.5 rounded backdrop-blur-xs">
                                                    Click to expand 🔍
                                                </div>
                                            </div>
                                        )}
                                        {(item.selectedStyle || item.configuration?.selectedStyle).description && (
                                            <p className="text-[11.5px] text-gray-600 font-medium italic">"{(item.selectedStyle || item.configuration?.selectedStyle).description}"</p>
                                        )}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>

                    {/* Garment / Measurements toggle (only for stitching orders, not shop products) */}
                    {!isReadyMade && (
                        <>
                    <div className="bg-white rounded-xl p-1 border border-gray-100 grid grid-cols-2 gap-1" role="tablist" aria-label="Order details">
                        {[
                            { key: 'garment', label: 'Garment', Icon: Scissors },
                            { key: 'measurements', label: 'Measurements', Icon: Ruler },
                        ].map((tab) => { const { key, label } = tab; const TabIcon = tab.Icon; return (
                            <button
                                key={key}
                                type="button"
                                role="tab"
                                aria-selected={detailSection === key}
                                onClick={() => setDetailSection(key)}
                                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-semibold transition-all ${
                                    detailSection === key ? 'bg-[#843D9B] text-white shadow-sm shadow-[#843D9B]/20' : 'text-gray-500 hover:bg-gray-50'
                                }`}
                            >
                                <TabIcon size={15} />
                                {label}
                            </button>
                        ); })}
                    </div>

                    {detailSection === 'garment' && (
                        <>
                    {/* Style Add-ons (Single Dedicated Section matching design) */}
                    {order.items?.some((item) => getNormalizedAddons(item).length > 0) && (
                        <div className="bg-white rounded-xl p-4 border border-purple-100/60 shadow-xs space-y-3">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-8 h-8 rounded-xl bg-purple-50 flex items-center justify-center text-[#843D9B] shadow-2xs">
                                        <Sparkles size={16} />
                                    </div>
                                    <div>
                                        <h4 className="text-sm font-bold text-gray-900 leading-tight">Style Add-ons</h4>
                                        <p className="text-[12.5px] text-gray-400 font-medium leading-tight mt-0.5">Add a little extra style to your outfit</p>
                                    </div>
                                </div>
                                <span className="text-[11.5px] font-bold uppercase bg-purple-50 text-[#843D9B] px-3 py-1 rounded-full flex items-center gap-1 border border-purple-100/60">
                                    Extra Add-ons <ChevronRight size={12} />
                                </span>
                            </div>

                            <div className="space-y-2 pt-1">
                                {order.items.flatMap((item, itemIdx) => 
                                    getNormalizedAddons(item).map((addon, aIdx) => (
                                        <div
                                            key={`addon-${itemIdx}-${addon._id || aIdx}`}
                                            className="bg-purple-50/20 hover:bg-purple-50/40 rounded-xl p-3 border border-purple-100/70 flex items-center justify-between gap-3 transition-all"
                                        >
                                            {/* Left Image */}
                                            <div className="relative shrink-0">
                                                {addon.image ? (
                                                    <img
                                                        src={addon.image}
                                                        alt={addon.name}
                                                        className="w-16 h-16 rounded-xl object-cover border border-purple-100 bg-white cursor-pointer shadow-2xs hover:opacity-95"
                                                        onClick={() => window.open(addon.image, '_blank')}
                                                    />
                                                ) : (
                                                    <div className="w-16 h-16 rounded-xl bg-purple-100/80 text-[#843D9B] flex items-center justify-center text-xl font-bold">
                                                        ✨
                                                    </div>
                                                )}
                                                <div className="absolute -bottom-1 -right-1 w-5 h-5 bg-[#843D9B] text-white rounded-full flex items-center justify-center text-[11.5px] font-bold shadow-xs">
                                                    +
                                                </div>
                                            </div>

                                            {/* Middle Details */}
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-1.5 mb-1">
                                                    <span className="text-[10.5px] font-bold uppercase bg-purple-100 text-purple-800 px-2 py-0.5 rounded-md flex items-center gap-1">
                                                        ★ {addon.category || 'Premium'}
                                                    </span>
                                                    {order.items.length > 1 && (
                                                        <span className="text-[9.5px] font-bold text-gray-400">
                                                            (Item {itemIdx + 1})
                                                        </span>
                                                    )}
                                                </div>
                                                <h5 className="text-sm font-bold text-gray-900 leading-tight truncate">{addon.name}</h5>
                                                {addon.description && (
                                                    <p className="text-[12.5px] text-gray-400 font-medium line-clamp-1 mt-0.5">{addon.description}</p>
                                                )}
                                                <p className="text-[11.5px] text-gray-600 font-bold flex items-center gap-1 mt-1">
                                                    <span>👕</span> {addon.name}
                                                </p>
                                            </div>

                                            {/* Right Price & Arrow */}
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <span className="text-xs font-bold text-purple-900 bg-purple-100/80 px-3 py-1.5 rounded-full">
                                                    +₹{Number(addon.price || 0).toLocaleString()}
                                                </span>
                                                <ChevronRight size={16} className="text-gray-300" />
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    )}

                    {/* Garment Customizations (Single Dedicated Section matching design) */}
                    {order.items?.some((item) => getNormalizedCustomizations(item).length > 0) && (
                        <div className="bg-white rounded-xl p-4 border border-purple-100/60 shadow-xs space-y-3">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-8 h-8 rounded-xl bg-purple-50 flex items-center justify-center text-[#843D9B] shadow-2xs">
                                        <Scissors size={16} />
                                    </div>
                                    <div>
                                        <h4 className="text-sm font-bold text-gray-900 leading-tight">Garment Customizations</h4>
                                        <p className="text-[12.5px] text-gray-400 font-medium leading-tight mt-0.5">Make it uniquely yours</p>
                                    </div>
                                </div>
                                <span className="text-[11.5px] font-bold uppercase bg-purple-50 text-[#843D9B] px-3 py-1 rounded-full flex items-center gap-1 border border-purple-100/60">
                                    Tailor Specs <ChevronRight size={12} />
                                </span>
                            </div>

                            <div className="space-y-2 pt-1">
                                {order.items.flatMap((item, itemIdx) => 
                                    getNormalizedCustomizations(item).map((cust) => (
                                        <div
                                            key={`cust-${itemIdx}-${cust.key}`}
                                            className="bg-purple-50/20 hover:bg-purple-50/40 rounded-xl p-3 border border-purple-100/70 flex items-center justify-between gap-3 transition-all"
                                        >
                                            {/* Left Image */}
                                            <div className="relative shrink-0">
                                                {cust.refImage ? (
                                                    <img
                                                        src={cust.refImage}
                                                        alt={cust.name}
                                                        className="w-16 h-16 rounded-xl object-cover border border-purple-100 bg-white cursor-pointer shadow-2xs hover:opacity-95"
                                                        onClick={() => window.open(cust.refImage, '_blank')}
                                                    />
                                                ) : (
                                                    <div className="w-16 h-16 rounded-xl bg-purple-100/80 text-[#843D9B] flex items-center justify-center text-xl font-bold">
                                                        ✂️
                                                    </div>
                                                )}
                                                <div className="absolute -bottom-1 -right-1 w-5 h-5 bg-[#843D9B] text-white rounded-full flex items-center justify-center text-[11.5px] font-bold shadow-xs">
                                                    +
                                                </div>
                                            </div>

                                            {/* Middle Details */}
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-1.5 mb-1">
                                                    <span className="text-[10.5px] font-bold uppercase bg-purple-100 text-purple-800 px-2 py-0.5 rounded-md">
                                                        {cust.label || 'CUSTOM FIT'}
                                                    </span>
                                                    {order.items.length > 1 && (
                                                        <span className="text-[9.5px] font-bold text-gray-400">
                                                            (Item {itemIdx + 1})
                                                        </span>
                                                    )}
                                                </div>
                                                <h5 className="text-sm font-bold text-gray-900 leading-tight truncate">{cust.name}</h5>
                                                {cust.description && (
                                                    <p className="text-[12.5px] text-gray-400 font-medium line-clamp-1 mt-0.5">
                                                        {cust.description}
                                                    </p>
                                                )}
                                                {cust.notes && (
                                                    <div className="mt-1.5 px-2.5 py-1.5 bg-amber-50 border border-amber-200/70 rounded-xl text-amber-900 text-[12.5px] font-medium flex items-start gap-1.5">
                                                        <span className="font-bold text-amber-700 shrink-0">📌 Note:</span>
                                                        <span className="break-words">{cust.notes}</span>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Right Price & Arrow */}
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <span className="text-xs font-bold text-purple-900 bg-purple-100/80 px-3 py-1.5 rounded-full">
                                                    {cust.price > 0 ? `+₹${Number(cust.price).toLocaleString()}` : 'Included'}
                                                </span>
                                                <ChevronRight size={16} className="text-gray-300" />
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    )}

                    {!hasGarmentDetails && (
                            <div className="bg-white rounded-xl p-6 border border-gray-100 text-center">
                                <p className="text-sm font-semibold text-gray-700">No garment customizations</p>
                                <p className="text-xs text-gray-400 mt-0.5">Nothing has been added for this order.</p>
                            </div>
                    )}
                        </>
                    )}

                    {detailSection === 'measurements' && (
                        <>
                    {/* Customer Measurements Section */}
                    {(order.isMeasurementHome || order.measurementReport || order.items?.some(item => {
                        const m = item.measurements;
                        if (!m) return false;
                        if (m instanceof Map) return m.size > 0;
                        return Object.keys(m).length > 0;
                    })) && (
                        <div className="bg-white rounded-xl p-4 border border-gray-100 space-y-4">
                            <div className="flex items-center justify-between">
                                <p className="text-[12.5px] font-bold text-gray-900 uppercase tracking-widest">📐 Customer Measurements</p>
                                <span className="text-[10.5px] font-bold uppercase bg-green-50 text-green-600 px-2 py-1 rounded-full border border-green-100">Provided</span>
                            </div>
                            
                            {(order.isMeasurementHome || order.measurementReport) && (
                                <div className="mt-2 mb-4">
                                    <MeasurementDetail orderId={order._id} inline={true} />
                                </div>
                            )}
                            {order.items?.map((item, idx) => {
                                const measurements = item.measurements || {};
                                const mObj =
                                    measurements instanceof Map
                                        ? Object.fromEntries(measurements)
                                        : measurements;
                                const slipSrc =
                                    mObj.slipImage || mObj.image || mObj.url || mObj.slipUrl || '';
                                const META_KEYS = new Set([
                                    'type',
                                    'slipImage',
                                    'image',
                                    'url',
                                    'slipUrl',
                                    'file',
                                    'notes',
                                    'isConfirmed',
                                    'saveProfile',
                                    'sampleGarment',
                                    'slipAttached',
                                    'data',
                                    'measurementLayout',
                                    'categoryId',
                                    'garmentType',
                                    'unit',
                                ]);
                                const entries = Object.entries(mObj).filter(
                                    ([key, value]) =>
                                        !META_KEYS.has(key) &&
                                        value !== '' &&
                                        value != null &&
                                        typeof value !== 'object'
                                );
                                const layoutFields =
                                    Array.isArray(mObj.measurementLayout) && mObj.measurementLayout.length
                                        ? mObj.measurementLayout
                                        : item.service?.category?.measurementFields ||
                                          item.serviceDetails?.category?.measurementFields ||
                                          null;

                                // We only return null if there is absolutely NO measurement data at all
                                if (
                                    entries.length === 0 &&
                                    !slipSrc &&
                                    !mObj.type &&
                                    !mObj.sampleGarment
                                )
                                    return null;

                                return (
                                    <div key={idx} className="space-y-3">
                                        {order.items.length > 1 && (
                                            <p key={`info-${idx}`} className="text-xs text-gray-500 font-medium">
                                                Item {idx + 1}: {item.service?.title || item.product?.name || getItemLabel(item)}
                                            </p>
                                        )}
                                        
                                        {/* Measurement Type Badge */}
                                        {(mObj.type || mObj.sampleGarment) && (
                                            <div className="flex items-center gap-2 mb-2 flex-wrap">
                                                {mObj.type && (
                                                    <span className="text-[10.5px] font-bold uppercase bg-indigo-50 text-[#843D9B] px-2.5 py-1 rounded-full border border-indigo-100">
                                                        {mObj.type === 'slip' ? '📎 Uploaded Slip' : 
                                                         mObj.type === 'saved' ? '💾 Saved Profile' : 
                                                         mObj.type === 'home' ? '🏠 Tailor at Home' : 
                                                         mObj.type === 'sample' ? '👕 Sample Garment' : 
                                                         '✏️ Self Measured'}
                                                    </span>
                                                )}
                                                {mObj.sampleGarment && mObj.type !== 'sample' && (
                                                    <span className="text-[10.5px] font-bold uppercase bg-amber-50 text-amber-700 px-2.5 py-1 rounded-full border border-amber-100">
                                                        👕 Sample garment also
                                                    </span>
                                                )}
                                            </div>
                                        )}

                                        {/* Slip Image */}
                                        {slipSrc && (
                                            <div className="bg-gray-50 rounded-xl p-3 border border-gray-100">
                                                <p className="text-[11.5px] font-bold text-gray-500 uppercase tracking-wider mb-2">Measurement Slip</p>
                                                <img 
                                                    src={slipSrc} 
                                                    alt="Measurement Slip" 
                                                    className="w-full max-h-60 object-contain rounded-xl border border-gray-200 cursor-pointer bg-white"
                                                    onClick={() => window.open(slipSrc, '_blank')}
                                                />
                                            </div>
                                        )}

                                        {mObj.type === 'sample' && (
                                            <div className="bg-amber-50 rounded-xl p-3 border border-amber-100">
                                                <p className="text-[11.5px] font-bold text-amber-700 uppercase tracking-wider mb-1">Sample Garment</p>
                                                <p className="text-[13.5px] text-amber-900 font-medium">
                                                    Customer will provide a sample garment for fitting reference at fabric pickup.
                                                </p>
                                            </div>
                                        )}

                                        {/* Measurement Values — sectioned by service headings */}
                                        {entries.length > 0 && (
                                            <MeasurementDataDisplay
                                                measurements={mObj}
                                                layoutFields={layoutFields}
                                            />
                                        )}

                                        {/* Customer Notes for this item */}
                                        {mObj.notes && (
                                            <div className="bg-amber-50 rounded-xl p-3 border border-amber-100 mt-2">
                                                <p className="text-[10.5px] font-bold text-amber-600 uppercase tracking-wider mb-1">Customer Notes</p>
                                                <p className="text-[13.5px] text-gray-700 font-medium italic">"{mObj.notes}"</p>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {isPending && (
                        <div className="bg-amber-50 border border-amber-100 text-amber-900 rounded-xl p-4 space-y-2">
                            <p className="text-[11.5px] font-bold text-amber-600 uppercase tracking-widest flex items-center gap-1.5">
                                <span className="text-amber-500">ℹ️</span> Special Instructions
                            </p>
                            <p className="text-[13.5px] text-amber-800 leading-relaxed font-medium">
                                "Please ensure optimal fitting around the waist. Use premium thread. Customer has requested delivery before weekend."
                            </p>
                        </div>
                    )}

                    {!hasMeasurementDetails && (
                            <div className="bg-white rounded-xl p-6 border border-gray-100 text-center">
                                <p className="text-sm font-semibold text-gray-700">No measurements yet</p>
                                <p className="text-xs text-gray-400 mt-0.5">Nothing has been added for this order.</p>
                            </div>
                    )}
                        </>
                    )}
                        </>
                    )}

                    {/* OTP Display for Tailor */}
                    {order.pickupDeliveryOtp && order.pickupOtpVerified !== true && ['ready-for-pickup', 'ready-for-delivery', 'out-for-delivery'].includes(order.status) && (
                        <div className="mb-4 p-4 bg-indigo-50 rounded-xl border border-indigo-100 flex items-center justify-between">
                            <div>
                                <p className="text-[12.5px] font-bold uppercase text-[#843D9B] tracking-wider">Pickup OTP</p>
                                <p className="text-[13.5px] text-gray-600 font-medium">Share with delivery partner for final product pickup</p>
                            </div>
                            <div className="text-2xl font-bold text-[#843D9B] tracking-widest bg-white px-4 py-2 rounded-xl border border-indigo-100">
                                {order.pickupDeliveryOtp}
                            </div>
                        </div>
                    )}
                    {order.dropoffDeliveryOtp && order.dropoffOtpVerified !== true && (
                        ['fabric-picked-up', 'fabric-ready-for-pickup', 'fabric-delivered'].includes(order.status) ||
                        order.pickupDeliveryStatus === 'reached-dropoff'
                    ) && (
                        <div className="mb-4 p-4 bg-green-50 rounded-xl border border-green-100 flex items-center justify-between">
                            <div>
                                <p className="text-[12.5px] font-bold uppercase text-green-700 tracking-wider">Fabric Receive OTP</p>
                                <p className="text-[13.5px] text-gray-600 font-medium">Share this with the delivery partner to accept fabric</p>
                            </div>
                            <div className="text-2xl font-bold text-green-700 tracking-widest bg-white px-4 py-2 rounded-xl border border-green-100">
                                {order.dropoffDeliveryOtp}
                            </div>
                        </div>
                    )}

                    {/* Delivery Partner Details */}
                    {(() => {
                        const isPickupPhase = ['fabric-ready-for-pickup', 'fabric-picked-up'].includes(order.status) || (order.status === 'in-progress' && order.pickupDeliveryStatus === 'delivered');
                        const isDropoffPhase = ['ready', 'ready-for-delivery', 'ready-for-pickup', 'out-for-delivery'].includes(order.status) || (order.status === 'delivered' && order.dropoffDeliveryStatus === 'delivered');
                        
                        let showPartner = false;
                        let partnerInfo = null;

                        if (isPickupPhase && ['accepted', 'reached-pickup', 'picked-up', 'reached-dropoff', 'delivered'].includes(order.pickupDeliveryStatus)) {
                            showPartner = true;
                            // If we have separate pickupPartner populated, prefer it. Otherwise fallback to deliveryPartner
                            partnerInfo = order.pickupPartner?.name ? order.pickupPartner : order.deliveryPartner;
                        } else if (isDropoffPhase && ['accepted', 'reached-pickup', 'picked-up', 'reached-dropoff', 'delivered'].includes(order.dropoffDeliveryStatus)) {
                            showPartner = true;
                            partnerInfo = order.dropoffPartner?.name ? order.dropoffPartner : order.deliveryPartner;
                        }

                        if (!showPartner || !partnerInfo) return null;

                        return (
                            <div className="bg-white rounded-xl p-4 border border-gray-100 space-y-4">
                            <p className="text-[12.5px] font-bold text-gray-900 uppercase tracking-widest">Delivery Partner</p>
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-full bg-gray-50 flex items-center justify-center border border-gray-100 overflow-hidden shrink-0">
                                    {partnerInfo.profileImage ? (
                                        <img src={partnerInfo.profileImage} alt={partnerInfo.name} className="w-full h-full object-cover" />
                                    ) : (
                                        <Truck size={16} className="text-[#843D9B]" />
                                    )}
                                </div>
                                <div className="flex-1">
                                    <p className="text-[15.5px] font-bold text-gray-900 leading-none mb-1">{partnerInfo.name || 'Delivery Partner'}</p>
                                    <p className="text-[12.5px] font-bold text-gray-400 mt-0.5 flex items-center gap-1">
                                        <Phone size={10} /> {partnerInfo.phoneNumber || 'Contact Unavailable'}
                                    </p>
                                </div>
                                {partnerInfo.phoneNumber && (
                                    <a 
                                        href={`tel:${partnerInfo.phoneNumber}`}
                                        className="w-8 h-8 bg-indigo-50 text-[#843D9B] rounded-full flex items-center justify-center border border-indigo-100 shrink-0"
                                    >
                                        <Phone size={14} />
                                    </a>
                                )}
                            </div>
                        </div>
                        );
                    })()}

                    {(() => {
                        const deliveryView = getDeliveryView(order);

                        if (deliveryView.kind === 'tailor-self') {
                            return <TailorLiveDeliveryTracker 
                                order={order} 
                                socket={socketInstance} 
                                onDeliveryComplete={(updatedOrder) => {
                                    setOrders(prev => prev.map(o => o._id === updatedOrder._id ? updatedOrder : o));
                                    setSelectedOrder(updatedOrder);
                                }}
                            />;
                        }

                        if (deliveryView.kind !== 'hidden') {
                            return (
                                <LiveDeliveryTracker
                                    order={order}
                                    socket={socketInstance}
                                    onRetrySearch={async () => {
                                        await api.post(`/orders/${order._id}/delivery/retry-search`);
                                        await fetchOrders();
                                    }}
                                />
                            );
                        }
                        return null;
                    })()}

                    {isPending && (
                        <div className="flex flex-col gap-2 pt-4 sticky bottom-0 bg-[#F5F5F5] pb-4 z-10">
                            <div className="flex gap-2 w-full">
                                <button 
                                    onClick={async () => {
                                        await handleStatusUpdate(order._id, 'cancelled');
                                        onClose();
                                    }}
                                    disabled={updatingOrders[order._id]}
                                    className="flex-1 py-3 bg-white border border-gray-200 text-gray-700 text-[11.5px] font-bold uppercase rounded-xl active:scale-95 transition-all shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-50"
                                >
                                    {updatingOrders[order._id] ? <Loader2 className="w-3.5 h-3.5 animate-spin text-gray-700" /> : 'Reject'}
                                </button>
                                <button 
                                    onClick={async () => {
                                        await handleStatusUpdate(order._id, 'accepted');
                                        onClose();
                                    }}
                                    disabled={updatingOrders[order._id]}
                                    className="flex-[2] py-3 bg-[#843D9B] text-white text-[11.5px] font-bold uppercase rounded-xl shadow-lg shadow-[#843D9B]/25 active:scale-95 transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                                >
                                    {updatingOrders[order._id] ? <Loader2 className="w-3.5 h-3.5 animate-spin text-white" /> : 'Accept Order'}
                                </button>
                            </div>
                        </div>
                    )}

                </div>
            </div>
        );
    };

    return (
        <div className="min-h-full bg-white flex flex-col font-sans selection:bg-[#843D9B] selection:text-white pb-24 md:pb-0">
            
            {/* ── HEADER ── */}
            <div className="md:hidden bg-white pt-3 pb-3 border-b border-gray-100 text-left px-4">
                {/* Search & Filter Header */}
                <div className="space-y-3">
                    <div className="relative">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                        <input
                            type="text"
                            placeholder="Search Order ID or Customer..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-full focus:outline-none focus:border-[#843D9B] focus:bg-white text-[14.5px] text-gray-900"
                        />
                    </div>

                    <div className="flex gap-2 overflow-x-auto scrollbar-hide">
                        {['all', 'new', 'active', 'issues', 'history'].map((tab) => (
                            <button
                                key={tab}
                                onClick={() => setActiveTab(tab)}
                                className={cn(
                                    "px-4 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap border",
                                    activeTab === tab ? "bg-[#843D9B] text-white border-[#843D9B] shadow-sm shadow-[#843D9B]/20" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                                )}
                            >
                                {tab === 'all' ? 'All' : tab === 'new' ? 'New' : tab === 'active' ? 'Active' : tab === 'issues' ? 'Issues' : 'History'}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            <div className="hidden md:flex flex-col md:flex-row md:items-center justify-between gap-4 py-4 px-2 md:px-0">
                <div className="hidden md:block">
                    <h2 className="text-2xl font-black text-gray-900 tracking-tight">Orders Management</h2>
                    <p className="text-xs text-gray-400 font-bold uppercase tracking-widest mt-1">Manage and track production status</p>
                </div>

                <div className="flex flex-col md:flex-row gap-3 w-full md:w-auto">
                    <div className="relative flex-1 md:w-80">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                        <input
                            type="text"
                            placeholder="Search Order ID or Customer..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-full focus:outline-none focus:border-[#843D9B] focus:bg-white text-[14.5px] text-gray-900"
                        />
                    </div>

                    <div className="flex gap-2 overflow-x-auto scrollbar-hide">
                        {['all', 'new', 'active', 'issues', 'history'].map((tab) => (
                            <button
                                key={tab}
                                onClick={() => setActiveTab(tab)}
                                className={cn(
                                    "px-4 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap border",
                                    activeTab === tab ? "bg-[#843D9B] text-white border-[#843D9B] shadow-sm shadow-[#843D9B]/20" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                                )}
                            >
                                {tab === 'all' ? 'All' : tab === 'new' ? 'New' : tab === 'active' ? 'Active' : tab === 'issues' ? 'Issues' : 'History'}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* List Content */}
            <div className="flex-1">
                {isLoading ? (
                    <div className="flex flex-col items-center justify-center py-24 gap-3">
                        <div className="h-8 w-8 border-[3px] border-[#843D9B] border-t-transparent rounded-full animate-spin"></div>
                        <p className="text-[11.5px] font-black text-gray-400 uppercase tracking-[0.2em]">Synchronizing orders...</p>
                    </div>
                ) : filteredOrders.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20 mx-3 md:mx-0 bg-white rounded-2xl border border-gray-100 shadow-sm">
                        <div className="w-16 h-16 bg-gray-50 rounded-2xl flex items-center justify-center text-gray-300 mb-4">
                            <Layers size={32} />
                        </div>
                        <p className="text-gray-400 font-black uppercase tracking-widest text-xs">No orders found in this section</p>
                    </div>
                ) : (
                    <div className="bg-white divide-y divide-gray-100 mx-3 md:mx-0 md:rounded-2xl md:border md:border-gray-100 md:overflow-hidden">
                        {filteredOrders.map((order) => {
                            const isNew = order.status === 'pending' || (!order.acceptedAt && order.status === 'pending');
                            return (
                                <div
                                    key={order._id}
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => handleAction('View Detail', order)}
                                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleAction('View Detail', order); } }}
                                    className="px-1 md:px-4 py-2.5 flex flex-col gap-2 cursor-pointer hover:bg-gray-50/70 active:bg-gray-50 transition-colors focus:outline-none focus-visible:bg-gray-50"
                                >
                                    <div className="flex items-start gap-3">
                                        <div className="w-14 h-14 md:w-[72px] md:h-[72px] bg-[#F5EDFA] rounded-xl flex items-center justify-center shrink-0 overflow-hidden relative">
                                            {getItemImage(order.items?.[0]) ? (
                                                <img src={getItemImage(order.items[0])} className="w-full h-full object-cover" alt="" />
                                            ) : (
                                                <Scissors size={20} className="text-[#843D9B]" />
                                            )}
                                            {(order.items?.length || 0) > 1 && (
                                                <span className="absolute bottom-0 right-0 bg-[#843D9B] text-white text-[10.5px] font-semibold px-1.5 rounded-tl-lg">
                                                    {order.items.length}
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                <p className="text-[14.5px] font-bold text-[#843D9B] truncate">
                                                    #{order.orderId || 'ALT123456'}
                                                </p>
                                                {isReadyMadeOrder(order) && (
                                                    <span className="shrink-0 text-[10.5px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                                                        Shop
                                                    </span>
                                                )}
                                                {order.exchangeStatus && order.exchangeStatus !== 'none' && (
                                                    <span className="shrink-0 text-[11.5px] font-semibold px-2 py-0.5 rounded-full bg-purple-100 text-[#843D9B] animate-pulse">
                                                        Exchange
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-sm font-semibold text-gray-900 truncate mt-0.5">
                                                {formatOrderItemsTitle(order.items, { fallback: 'Custom Design' })}
                                            </p>
                                            <p className="text-xs text-gray-500 truncate">{order.customer?.name}</p>
                                            <div className="flex items-center gap-1 mt-1 text-[12.5px] text-gray-400 min-w-0">
                                                <Clock size={11} className="shrink-0" />
                                                <span className="shrink-0">Received {new Date(order.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, {new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                                <span className="shrink-0">·</span>
                                                <MapPin size={11} className="shrink-0" />
                                                <span className="truncate">{order.deliveryAddress?.street || 'Local Pick-up'}</span>
                                            </div>
                                            {(() => {
                                                const due = deliveryDueOf(order);
                                                if (!due) return null;
                                                return (
                                                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                                        <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-gray-700">
                                                            <Calendar size={12} className="text-[#843D9B]" /> Deliver by {due.date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                                                        </span>
                                                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${DUE_TONE[due.tone]}`}>{due.text}</span>
                                                    </div>
                                                );
                                            })()}
                                        </div>
                                        <div className="flex flex-col items-end justify-between self-stretch shrink-0 gap-2">
                                            <span className={cn(
                                                "text-[11.5px] font-semibold capitalize px-2.5 py-0.5 rounded-full max-w-[110px] truncate",
                                                ['delivered', 'product-delivered', 'order-completed'].includes(order.status) ? "bg-green-50 text-green-700" :
                                                order.status === 'cancelled' ? "bg-red-50 text-red-600" :
                                                order.status === 'pending' ? "bg-[#FFF3EA] text-[#D9822B]" :
                                                "bg-[#F5EDFA] text-[#843D9B]"
                                            )}>
                                                {isReadyMadeOrder(order) && order.status === 'in-progress'
                                                    ? 'Packing'
                                                    : order.status?.replace(/-/g, ' ')}
                                            </span>
                                            <ChevronRight size={18} className="text-gray-400" />
                                        </div>
                                    </div>

                                    {/* Row actions — stopPropagation keeps these from also opening the detail panel */}
                                    <div className="flex gap-2 pl-[68px] md:pl-[84px]" onClick={(e) => e.stopPropagation()}>
                                        {!isNew && order.status !== 'cancelled' && (
                                            <button
                                                type="button"
                                                aria-label="Chat with customer"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setUnreadChats(prev => ({ ...prev, [order._id]: 0 }));
                                                    navigate(`/partner/orders/${order._id}/chat`);
                                                }}
                                                className="relative w-11 shrink-0 py-2 bg-white border border-gray-200 rounded-xl flex items-center justify-center shadow-sm hover:bg-gray-50"
                                            >
                                                <MessageSquare size={16} className="text-[#843D9B]" />
                                                {unreadChats[order._id] > 0 && (
                                                    <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 border-2 border-white text-[10.5px] font-black text-white flex items-center justify-center">
                                                        {unreadChats[order._id] > 9 ? '9+' : unreadChats[order._id]}
                                                    </span>
                                                )}
                                            </button>
                                        )}
                                        {isNew ? (
                                            <button 
                                                onClick={() => handleStatusUpdate(order._id, 'accepted')}
                                                disabled={updatingOrders[order._id]}
                                                className="flex-1 py-2 bg-[#843D9B] rounded-xl text-xs font-semibold text-white shadow-md shadow-[#843D9B]/20 hover:bg-[#6B2F7E] active:scale-95 transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                                            >
                                                {updatingOrders[order._id] ? <Loader2 className="w-3.5 h-3.5 animate-spin text-white" /> : 'Accept Order'}
                                            </button>
                                        ) : (
                                            (() => {
                                                if (order.reportedIssue && !['resolved', 'rejected', 'closed'].includes(order.reportedIssue.status)) {
                                                    return (
                                                        <button 
                                                            onClick={(e) => { e.stopPropagation(); navigate(`/partner/issues/${order.reportedIssue._id}`); }}
                                                            className="flex-1 py-2 bg-red-600 rounded-xl text-xs font-semibold text-white shadow-lg shadow-red-600/20 hover:bg-red-700 active:scale-95 transition-all flex items-center justify-center gap-1.5"
                                                        >
                                                            Manage Issue
                                                        </button>
                                                    );
                                                }

                                                if (['delivered', 'product-delivered', 'order-completed'].includes(order.status)) {
                                                    return (
                                                        <button 
                                                            onClick={() => handleAction('View Detail', order)}
                                                            className="flex-1 py-2 bg-green-50 border border-green-200 rounded-xl text-xs font-semibold text-green-700 flex items-center justify-center gap-1.5"
                                                        >
                                                            <CheckCircle2 size={14} className="text-green-600" /> Completed
                                                        </button>
                                                    );
                                                }

                                                if (order.status === 'cancelled') {
                                                    return (
                                                        <button 
                                                            onClick={() => handleAction('View Detail', order)}
                                                            className="flex-1 py-2 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-600 flex items-center justify-center gap-1.5"
                                                        >
                                                            <X size={14} className="text-red-600" /> Cancelled
                                                        </button>
                                                    );
                                                }

                                                const isReadyMade = isReadyMadeOrder(order);
                                                const flow = isReadyMade
                                                    ? [
                                                        { current: 'accepted', next: 'in-progress', label: 'Start Packing' },
                                                        { current: 'order-received', next: 'in-progress', label: 'Start Packing' },
                                                        { current: 'in-progress', next: 'ready-for-delivery', label: 'Ready & Dispatch' },
                                                        { current: 'ready', next: 'ready-for-delivery', label: 'Ready & Dispatch' },
                                                        { current: 'ready-for-pickup', next: 'out-for-delivery', label: 'Dispatch' },
                                                        { current: 'ready-for-delivery', next: 'out-for-delivery', label: 'Dispatch' },
                                                        { current: 'out-for-delivery', next: 'delivered', label: 'Mark Delivered' }
                                                    ]
                                                    : order.fabricPickupRequired 
                                                    ? [
                                                        // Only after fabric has actually arrived (partner drop-off or customer self-dropoff)
                                                        { current: 'fabric-delivered', next: 'fabric-received', label: 'Receive Fabric' },
                                                        { current: 'waiting-for-customer-dropoff', next: 'fabric-received', label: 'Receive Fabric' },
                                                        { current: 'fabric-received', next: 'cutting', label: 'Start Cutting' },
                                                        { current: 'in-progress', next: 'cutting', label: 'Start Cutting' },
                                                        { current: 'cutting', next: 'stitching', label: 'Start Stitching' },
                                                        { current: 'stitching', next: 'quality-check', label: 'Mark Completed' },
                                                        { current: 'quality-check', next: 'ready-for-delivery', label: 'Mark Ready' },
                                                        { current: 'ready', next: 'ready-for-delivery', label: 'Mark Ready' },
                                                        { current: 'ready-for-pickup', next: 'out-for-delivery', label: 'Dispatch' },
                                                        { current: 'ready-for-delivery', next: 'out-for-delivery', label: 'Dispatch' },
                                                        { current: 'out-for-delivery', next: 'delivered', label: 'Mark Delivered' }
                                                    ]
                                                    : [
                                                        { current: 'measurements-approved', next: 'order-received', label: 'Receive Order' },
                                                        { current: 'accepted', next: 'order-received', label: 'Receive Order' },
                                                        { current: 'order-received', next: 'cutting', label: 'Start Cutting' },
                                                        { current: 'waiting-for-customer-dropoff', next: 'fabric-received', label: 'Receive Fabric' },
                                                        { current: 'fabric-received', next: 'cutting', label: 'Start Cutting' },
                                                        { current: 'in-progress', next: 'cutting', label: 'Start Cutting' },
                                                        { current: 'cutting', next: 'stitching', label: 'Start Stitching' },
                                                        { current: 'stitching', next: 'quality-check', label: 'Mark Completed' },
                                                        { current: 'quality-check', next: 'ready-for-delivery', label: 'Mark Ready' },
                                                        { current: 'ready', next: 'ready-for-delivery', label: 'Mark Ready' },
                                                        { current: 'ready-for-pickup', next: 'out-for-delivery', label: 'Dispatch' },
                                                        { current: 'ready-for-delivery', next: 'out-for-delivery', label: 'Dispatch' },
                                                        { current: 'out-for-delivery', next: 'delivered', label: 'Mark Delivered' }
                                                    ];
                                                
                                                if (order.advancePaymentStatus !== 'paid' && order.paymentStatus !== 'paid') {
                                                    return (
                                                        <div className="flex-1 text-center py-2 px-2 bg-amber-50 border border-amber-100 rounded-xl text-xs font-semibold text-amber-700 flex items-center justify-center gap-1.5 shadow-sm">
                                                            <Clock size={12} className="text-amber-600 animate-pulse" /> Awaiting customer payment
                                                        </div>
                                                    );
                                                }

                                                // Customer→tailor fabric must physically arrive before tailor can mark received
                                                const awaitingCustomerFabric =
                                                    !isReadyMade &&
                                                    order.fabricPickupRequired &&
                                                    ['accepted', 'measurements-approved', 'order-received', 'fabric-ready-for-pickup', 'fabric-picked-up'].includes(order.status);

                                                if (awaitingCustomerFabric) {
                                                    let awaitingLabel = 'Awaiting fabric delivery';
                                                    if (order.status === 'fabric-picked-up') {
                                                        awaitingLabel = 'Fabric in transit — share OTP';
                                                    } else if (order.status === 'fabric-ready-for-pickup') {
                                                        awaitingLabel = 'Awaiting fabric pickup';
                                                    } else if (order.advancePaymentStatus !== 'paid' && order.paymentStatus !== 'paid') {
                                                        awaitingLabel = 'Awaiting customer payment';
                                                    } else if (order.fabricDeliveryPreference === 'self') {
                                                        awaitingLabel = 'Awaiting customer fabric drop-off';
                                                    } else if (!order.fabricDeliveryPreference || order.fabricDeliveryPreference === 'pending') {
                                                        awaitingLabel = 'Awaiting fabric option from customer';
                                                    }
                                                    return (
                                                        <div className="flex-1 text-center py-2 px-2 bg-amber-50 border border-amber-100 rounded-xl text-xs font-semibold text-amber-700 flex items-center justify-center gap-1.5">
                                                            <Clock size={12} /> {awaitingLabel}
                                                        </div>
                                                    );
                                                }

                                                const currentStatusForFlow = order.status;
                                                const nextStep = flow.find(f => f.current === currentStatusForFlow);
                                                
                                                if (order.status === 'out-for-delivery' && order.deliveryMethod === 'tailor') {
                                                    return (
                                                        <div className="flex-1 text-center py-2 px-2 bg-gray-50 border border-gray-100 rounded-xl text-xs font-semibold text-gray-400">
                                                            Use the OTP form in the live tracking area above to complete delivery
                                                        </div>
                                                    );
                                                }

                                                if (!nextStep) {
                                                    return (
                                                        <button 
                                                            onClick={() => handleAction('View Detail', order)}
                                                            className="flex-1 py-2 bg-gray-100 text-gray-700 rounded-xl text-xs font-semibold hover:bg-gray-200 active:scale-95 transition-all flex items-center justify-center gap-1.5"
                                                        >
                                                            View Detail
                                                        </button>
                                                    );
                                                }

                                                return (
                                                    <button 
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            if (order.status === 'waiting-for-customer-dropoff') {
                                                                setFabricCode('');
                                                                setFabricCodeOrder(order);
                                                                return;
                                                            }
                                                            if (
                                                                nextStep.current === 'quality-check' ||
                                                                (isReadyMade && (nextStep.current === 'in-progress' || nextStep.current === 'ready')) ||
                                                                (order.status === 'ready-for-pickup' && order.deliveryMethod !== 'self') ||
                                                                (order.status === 'ready-for-delivery' && order.deliveryMethod !== 'self')
                                                            ) {
                                                                setDispatchOrder({ order, targetStatus: nextStep.next });
                                                            } else {
                                                                handleStatusUpdate(order._id, nextStep.next);
                                                            }
                                                        }}
                                                        disabled={updatingOrders[order._id]}
                                                        className="flex-1 py-2 bg-[#843D9B] rounded-xl text-xs font-semibold text-white shadow-md shadow-[#843D9B]/20 hover:bg-[#6B2F7E] active:scale-95 transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                                                    >
                                                        {updatingOrders[order._id] ? <Loader2 className="w-3.5 h-3.5 animate-spin text-white" /> : nextStep.label}
                                                    </button>
                                                );
                                            })()
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Slide-over Detail Panel */}
            {isModalOpen && (
                <div className="fixed inset-0 z-[100] flex justify-end">
                    <div 
                        className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-in fade-in duration-300"
                        onClick={() => {
                            setIsModalOpen(false);
                            setSelectedOrder(null);
                            sessionStorage.removeItem('tailorSelectedOrderId');
                        }}
                    />
                    <div className="relative w-full max-w-xl bg-[#F5F5F5] h-full shadow-2xl animate-in slide-in-from-right duration-500 overflow-hidden flex flex-col">
                        <OrderDetailModal 
                            order={selectedOrder} 
                            isOpen={isModalOpen} 
                            onClose={() => {
                                setIsModalOpen(false);
                                setSelectedOrder(null);
                                sessionStorage.removeItem('tailorSelectedOrderId');
                            }} 
                        />
                    </div>
                </div>
            )}

            {/* Receive Fabric (customer self drop-off) */}
            {fabricCodeOrder && (
                <div className="fixed inset-0 z-[110] flex items-end justify-center sm:items-center p-0 sm:p-4">
                    <div
                        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
                        onClick={() => !updatingOrders[fabricCodeOrder._id] && setFabricCodeOrder(null)}
                    />
                    <form onSubmit={submitFabricCode} className="relative bg-white rounded-t-3xl sm:rounded-3xl p-6 max-w-sm w-full shadow-2xl">
                        <div className="mx-auto mb-1 mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-[#E3D6EC] sm:hidden" />
                        <div className="flex items-center justify-between mb-3">
                            <h3 className="text-lg font-black text-gray-900">Receive fabric</h3>
                            <button type="button" onClick={() => setFabricCodeOrder(null)} className="p-2 bg-gray-100 rounded-full hover:bg-gray-200 text-gray-600">
                                <X size={18} />
                            </button>
                        </div>
                        <p className="text-xs text-gray-500 font-medium mb-4">
                            Ask the customer for the 6-digit drop-off code shown in their app (order #{fabricCodeOrder.orderId}).
                        </p>
                        <input
                            autoFocus
                            inputMode="numeric"
                            maxLength={6}
                            value={fabricCode}
                            onChange={(e) => setFabricCode(e.target.value.replace(/\D/g, ''))}
                            placeholder="••••••"
                            className="w-full bg-gray-50 border-2 border-gray-100 px-4 py-4 rounded-2xl text-center text-2xl font-black tracking-[0.5em] mb-4 focus:outline-none focus:border-gray-900 focus:bg-white"
                        />
                        <button
                            type="submit"
                            disabled={fabricCode.length !== 6 || updatingOrders[fabricCodeOrder._id]}
                            className="w-full py-3.5 rounded-2xl text-sm font-black uppercase tracking-wider bg-gray-900 text-white disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                            {updatingOrders[fabricCodeOrder._id] ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Confirm fabric received'}
                        </button>
                    </form>
                </div>
            )}

            {/* Delivery Dispatch Modal */}
            {dispatchOrder && (
                <div className="fixed inset-0 z-[110] flex items-end justify-center sm:items-center p-0 sm:p-4">
                    <div 
                        className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-in fade-in duration-200"
                        onClick={() => !isDispatching && setDispatchOrder(null)}
                    />
                    <div className="relative bg-white rounded-t-3xl sm:rounded-3xl p-6 max-w-md w-full shadow-2xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-200">
                        <div className="mx-auto mb-1 mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-[#E3D6EC] sm:hidden" />
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-black text-gray-900">How will this order reach the customer?</h3>
                            <button onClick={() => !isDispatching && setDispatchOrder(null)} className="p-2 bg-gray-100 rounded-full hover:bg-gray-200 text-gray-600">
                                <X size={18} />
                            </button>
                        </div>
                        <p className="text-xs text-gray-500 font-medium mb-6">Select how you want to dispatch this order for delivery.</p>
                        
                        <div className="space-y-3">
                            <button 
                                onClick={() => handleDispatchAction('broadcast')}
                                disabled={isDispatching}
                                className="w-full p-4 border border-blue-100 bg-blue-50 hover:bg-blue-100 hover:border-blue-200 rounded-2xl flex items-center gap-4 transition-all text-left group disabled:opacity-60"
                            >
                                <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-blue-600 shadow-sm shrink-0">
                                    {isDispatching && dispatchingMethod === 'broadcast' ? <Loader2 className="w-5 h-5 animate-spin text-blue-600" /> : <Truck size={20} />}
                                </div>
                                <div>
                                    <h4 className="text-sm font-black text-blue-900 mb-0.5 group-hover:text-blue-700">Broadcast to Partners</h4>
                                    <p className="text-[11.5px] font-bold text-blue-600/70">Send request to all available delivery agents.</p>
                                </div>
                            </button>

                            <button 
                                onClick={() => handleDispatchAction('tailor')}
                                disabled={isDispatching}
                                className="w-full p-4 border border-emerald-100 bg-emerald-50 hover:bg-emerald-100 hover:border-emerald-200 rounded-2xl flex items-center gap-4 transition-all text-left group disabled:opacity-60"
                            >
                                <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-emerald-600 shadow-sm shrink-0">
                                    {isDispatching && dispatchingMethod === 'tailor' ? <Loader2 className="w-5 h-5 animate-spin text-emerald-600" /> : <Navigation size={20} />}
                                </div>
                                <div>
                                    <h4 className="text-sm font-black text-emerald-900 mb-0.5 group-hover:text-emerald-700">Deliver it myself</h4>
                                    <p className="text-[11.5px] font-bold text-emerald-600/70">You take it to the customer. They show a code; you enter it to finish.</p>
                                </div>
                            </button>

                            <button 
                                onClick={() => handleDispatchAction('manual')}
                                disabled={isDispatching}
                                className="w-full p-4 border border-amber-100 bg-amber-50 hover:bg-amber-100 hover:border-amber-200 rounded-2xl flex items-center gap-4 transition-all text-left group disabled:opacity-60"
                            >
                                <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-amber-600 shadow-sm shrink-0">
                                    {isDispatching && dispatchingMethod === 'manual' ? <Loader2 className="w-5 h-5 animate-spin text-amber-600" /> : <User size={20} />}
                                </div>
                                <div>
                                    <h4 className="text-sm font-black text-amber-900 mb-0.5 group-hover:text-amber-700">Manual Assignment</h4>
                                    <p className="text-[11.5px] font-bold text-amber-600/70">Admin will manually select a partner.</p>
                                </div>
                            </button>

                            {isGarmentStoreOrder(dispatchOrder.order) && (
                            <button 
                                onClick={() => handleDispatchAction('shiprocket')}
                                disabled={isDispatching}
                                className="w-full p-4 border border-purple-100 bg-purple-50 hover:bg-purple-100 hover:border-purple-200 rounded-2xl flex items-center gap-4 transition-all text-left group disabled:opacity-60"
                            >
                                <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-primary shadow-sm shrink-0">
                                    {isDispatching && dispatchingMethod === 'shiprocket' ? <Loader2 className="w-5 h-5 animate-spin text-primary" /> : <Package size={20} />}
                                </div>
                                <div>
                                    <h4 className="text-sm font-black text-purple-900 mb-0.5 group-hover:text-primary">Shiprocket Delivery</h4>
                                    <p className="text-[11.5px] font-bold text-primary/70">Courier pickup for garment orders (long distance).</p>
                                </div>
                            </button>
                            )}

                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};


export default Orders;
