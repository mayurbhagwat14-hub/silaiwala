// Port of modules/customer/pages/Orders.jsx
import Screen from '../components/common/Screen';
import Select from '../components/ui/Select';
import Spin from '../components/ui/Spin';
import React, { useEffect, useState, useMemo } from "react";
import { useLocation, useNavigate } from '../lib/nav';
import { Package, Search, Filter, Truck, CheckCircle2, Scissors, PenTool, ShoppingBag, Shirt, Layers, Hourglass, Shuffle, Headphones } from "lucide-react-native";
import useOrderStore from "../store/orderStore";
import OrderCard from "../components/customer/orders/OrderCard";
import AlterationCard from "../components/customer/orders/AlterationCard";
import CustomDesignCard from "../components/customer/orders/CustomDesignCard";
import BottomNav from "../components/customer/BottomNav";
import { io } from "socket.io-client";
import { SOCKET_URL } from "../lib/config";
import useAuthStore from "../store/authStore";
import { getToken } from "../lib/auth";
import api from "../lib/api";
import { Box, Txt, I, Input, Btn, Scroll } from '../components/ui/primitives';
const DONE_STATUSES = ['delivered', 'completed', 'product-delivered', 'order-completed'];
const CANCELLED_STATUSES = ['cancelled', 'failed-delivery', 'rejected'];
const STATUS_FILTERS = [{
  value: 'All',
  label: 'All Status'
}, {
  value: 'pending',
  label: 'Pending'
}, {
  value: 'in-progress',
  label: 'In Progress'
}, {
  value: 'delivered',
  label: 'Completed'
}, {
  value: 'cancelled',
  label: 'Cancelled'
}];
// Orders use `status`; alteration / custom-design requests use `quotationStatus`.
const inStatusGroup = (item, group) => {
  if (group === 'All') return true;
  const s = String(item.status || item.quotationStatus || 'pending').toLowerCase();
  if (group === 'pending') return s === 'pending' || s === 'quoted';
  if (group === 'delivered') return DONE_STATUSES.includes(s);
  if (group === 'cancelled') return CANCELLED_STATUSES.includes(s);
  return !['pending', 'quoted', ...DONE_STATUSES, ...CANCELLED_STATUSES].includes(s);
};
const TAB_IDS = ['orders', 'stitching', 'alterations', 'custom-designs', 'fabric'];
const tabFromState = tab => TAB_IDS.includes(tab) ? tab : 'orders';
const OrdersPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    orders,
    fetchOrders,
    isLoading
  } = useOrderStore();
  const {
    user
  } = useAuthStore();
  const [alterations, setAlterations] = useState([]);
  const [customDesigns, setCustomDesigns] = useState([]);
  const [activeTab, setActiveTab] = useState(() => tabFromState(location.state?.activeTab));
  const [filterStatus, setFilterStatus] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  useEffect(() => {
    if (location.state?.activeTab) {
      setActiveTab(tabFromState(location.state.activeTab));
    }
  }, [location.state]);

  useEffect(() => {
    fetchOrders();
    fetchAlterations();
    fetchCustomDesigns();
    const socket = io(SOCKET_URL, {
      auth: {
        token: getToken()
      }
    });
    if (user?.id || user?._id) {
      const userId = user.id || user._id;
      const joinOwnRoom = () => socket.emit('join_user_room', String(userId));
      socket.on('connect', joinOwnRoom);
      joinOwnRoom();
    }
    socket.on('new_notification', data => {
      fetchOrders();
    });
    socket.on('order_status_updated', data => {
      fetchOrders();
    });
    return () => {
      socket.off('new_notification');
      socket.off('order_status_updated');
      socket.disconnect();
    };
  }, [fetchOrders, user?.id, user?._id]);
  const fetchAlterations = async () => {
    try {
      const res = await api.get('/alterations');
      if (res.data.success) {
        setAlterations(res.data.data);
      }
    } catch (error) {
      console.error('Failed to fetch alterations:', error);
    }
  };
  const fetchCustomDesigns = async () => {
    try {
      const res = await api.get('/custom-designs');
      if (res.data.success) {
        setCustomDesigns(res.data.data);
      }
    } catch (error) {
      console.error('Failed to fetch custom designs:', error);
    }
  };
  const matchSearch = item => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    const idMatch = (item.orderId || item._id || '').toLowerCase().includes(q);
    let detailsMatch = false;
    if (item.items) {
      detailsMatch = item.items.some(i => (i.service?.title || i.service?.name || '').toLowerCase().includes(q) || (i.product?.name || '').toLowerCase().includes(q));
    } else if (item.garmentType) {
      detailsMatch = item.garmentType.toLowerCase().includes(q);
    } else if (item.designType || item.referenceStyle) {
      detailsMatch = ((item.designType || '') + ' ' + (item.referenceStyle || '')).toLowerCase().includes(q);
    }
    return idMatch || detailsMatch;
  };

  // Filter Logic
  const isProductOnly = o => (o.items || []).length > 0 && o.items.every(i => i.product && !i.service);
  let activeData = [];
  if (activeTab === 'orders') activeData = orders || [];else if (activeTab === 'stitching') activeData = (orders || []).filter(o => !isProductOnly(o));else if (activeTab === 'fabric') activeData = (orders || []).filter(isProductOnly);else if (activeTab === 'alterations') activeData = alterations || [];else if (activeTab === 'custom-designs') activeData = customDesigns || [];
  const filteredData = activeData.filter(o => inStatusGroup(o, filterStatus) && matchSearch(o));

  // Summary across all of the customer's orders
  const stats = useMemo(() => {
    const list = orders || [];
    const s = o => String(o.status || '').toLowerCase();
    return {
      total: list.length,
      inProgress: list.filter(o => !['pending', ...DONE_STATUSES, ...CANCELLED_STATUSES].includes(s(o))).length,
      completed: list.filter(o => DONE_STATUSES.includes(s(o))).length,
      cancelled: list.filter(o => CANCELLED_STATUSES.includes(s(o))).length
    };
  }, [orders]);
  const TABS = [{
    id: 'orders',
    label: 'All Orders',
    icon: ShoppingBag
  }, {
    id: 'stitching',
    label: 'Stitching',
    icon: Shirt
  }, {
    id: 'alterations',
    label: 'Alterations',
    icon: Scissors
  }, {
    id: 'custom-designs',
    label: 'Custom Designs',
    icon: PenTool
  }, {
    id: 'fabric',
    label: 'Fabric Orders',
    icon: Layers
  }];
  const STAT_ITEMS = [{
    label: 'Total Orders',
    value: stats.total,
    icon: ShoppingBag,
    cls: 'text-[#6A2385]'
  }, {
    label: 'In Progress',
    value: stats.inProgress,
    icon: Hourglass,
    cls: 'text-[#6A2385]'
  }, {
    label: 'Completed',
    value: stats.completed,
    icon: CheckCircle2,
    cls: 'text-emerald-600'
  }, {
    label: 'Cancelled',
    value: stats.cancelled,
    icon: Shuffle,
    cls: 'text-[#6A2385]'
  }];
  const tabLabel = TABS.find(t => t.id === activeTab)?.label || 'orders';
  return <Screen className="bg-white" bottom={false}>
            <Scroll className="flex-1 bg-white" contentClassName="bg-white pb-6 font-sans" stickyHeaderIndices={[1]}>
            <Box className="relative bg-white px-4 pb-1 pt-5 md:px-6 lg:px-8">
                <Box className="mx-auto max-w-5xl">
                    <Box>
                        <Box className="min-w-0">
                            <Txt className="text-[24px] font-bold leading-tight tracking-tight text-[#1A1523]" >My Orders</Txt>
                            <Txt className="mt-0.5 text-[13.5px] leading-snug text-gray-500">Track and manage your stitching, alteration and custom requests</Txt>
                        </Box>
                    </Box>

                    <Box className="mt-4 grid grid-cols-4 rounded-2xl bg-white px-1 py-3 shadow-[0_8px_22px_-16px_rgba(42,15,56,0.45)] ring-1 ring-[#EFE8F4]">
                        {STAT_ITEMS.map(({
            label,
            value,
            icon,
            cls
          }, i) => <Box key={label} className={`flex min-w-0 flex-col items-center justify-center px-1 text-center ${i > 0 ? 'border-l border-[#EFE8F4]' : ''}`}>
                                <Box className="flex items-center gap-1.5">
                                    <I icon={icon} size={17} className={`shrink-0 ${cls}`} strokeWidth={1.9} />
                                    <Txt className="text-[17.5px] font-bold leading-none text-[#1A1523]">{value}</Txt>
                                </Box>
                                <Txt className="mt-1.5 w-full whitespace-nowrap text-[11.5px] leading-none text-gray-500">{label}</Txt>
                            </Box>)}
                    </Box>
                </Box>
            </Box>

                {/* Search + filter, then tabs (second child: stays pinned while scrolling) */}
                <Box className="z-40 bg-white px-4 pb-3 pt-4 md:px-6 lg:px-8">
                    <Box className="flex items-center gap-2.5">
                        <Box className="flex h-12 min-w-0 flex-1 items-center rounded-full bg-white px-1 ring-1 ring-[#E4D6EC] focus-within:ring-[#B98FCF]">
                            <I icon={Search} size={17} className="ml-3 shrink-0 text-gray-400" />
                            <Input value={searchQuery} onChangeText={e => setSearchQuery(e)} placeholder="Search by order ID, design, or category..." className="h-full w-full min-w-0 bg-transparent px-2.5 text-[14.5px] text-[#1A1523] placeholder:text-gray-400 focus:outline-none" />
                        </Box>
                        <Select value={filterStatus} onChange={setFilterStatus} title="Filter by status" options={STATUS_FILTERS}
                            className="flex h-12 shrink-0 flex-row items-center gap-1.5 rounded-full bg-gradient-to-r from-[#7B2D93] to-[#5A1A78] px-4"
                            trigger={<><I icon={Filter} size={15} color="#fff" /><Txt className="text-[14px] font-semibold text-white">{filterStatus === 'All' ? 'Filter' : STATUS_FILTERS.find(f => f.value === filterStatus)?.label}</Txt></>} />
                    </Box>

                    <Box className="relative -mx-4 mt-2 md:-mx-6 lg:-mx-8">
                    <Scroll contentClassName="flex gap-2 px-4 py-1.5" className="no-scrollbar scroll-px-4 md:px-6 lg:px-8" horizontal>
                        {TABS.map(({
              id,
              label,
              icon
            }) => {
              const active = activeTab === id;
              return <Btn key={id} onPress={() => setActiveTab(id)} className={`flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors ${active ? 'border-transparent bg-gradient-to-r from-[#7B2D93] to-[#5A1A78] text-white' : 'border-[#E4D6EC] bg-white text-[#2A1F33] hover:border-[#B98FCF]'}`}>
                                    <I icon={icon} size={14} className={active ? 'text-white' : 'text-[#6A2385]'} />
                                    {label}
                                </Btn>;
            })}
                    </Scroll>
                    </Box>
                </Box>

                {/* Orders list */}
                <Box className="mb-5 px-4 pt-1 md:px-6 lg:px-8">
                    {isLoading && !orders?.length ? <Box className="flex flex-col items-center justify-center py-20 text-center opacity-60">
                            <Spin size={40} className="mb-4 text-[#843D9B]" />
                            <Txt className="text-xs font-bold uppercase tracking-wider text-gray-500">Loading {tabLabel}...</Txt>
                        </Box> : filteredData.length === 0 ? <Box className="flex flex-col items-center justify-center rounded-[20px] bg-white px-6 py-14 text-center ring-1 ring-[#EFE8F4]">
                            <Box className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F3E9F8] text-[#6A2385]">
                                <I icon={Package} size={26} />
                            </Box>
                            <Txt className="text-[15.5px] font-semibold text-[#1A1523]">No {tabLabel.toLowerCase()} found</Txt>
                            <Txt className="mt-1 max-w-[230px] text-[13.5px] text-gray-500">
                                {searchQuery || filterStatus !== 'All' ? 'Nothing matches your search or filter.' : "You haven't placed any yet."}
                            </Txt>
                        </Box> : <Box className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                            {activeTab === 'alterations' ? filteredData.map(alt => <AlterationCard key={alt._id} alteration={alt} onPaymentSuccess={() => {
            fetchAlterations();
            fetchOrders();
          }} />) : activeTab === 'custom-designs' ? filteredData.map(design => <CustomDesignCard key={design._id} design={design} onPaymentSuccess={() => {
            fetchCustomDesigns();
            fetchOrders();
          }} />) : filteredData.map(order => <OrderCard key={order._id || order.orderId} order={order} />)}
                        </Box>}
                </Box>

                {/* Help */}
                <Box className="px-4 pb-28 md:px-6 lg:px-8">
                    <Box className="relative flex items-center gap-3 overflow-hidden rounded-[18px] bg-gradient-to-r from-[#F6EEFA] to-[#EFE2F6] p-4">
                        <Box className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white text-[#6A2385] shadow-sm">
                            <I icon={Truck} size={22} />
                        </Box>
                        <Box className="min-w-0 flex-1">
                            <Txt className="text-[15.5px] font-bold leading-tight text-[#1A1523]">Need Help with Your Order?</Txt>
                            <Txt className="mt-0.5 text-[13px] leading-snug text-gray-500">Track, update or get support from our team.</Txt>
                        </Box>
                        <Btn onPress={() => navigate('/user/support')} className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-[13px] font-semibold text-[#6A2385] ring-1 ring-[#6A2385]/40 transition-all hover:bg-[#F3E9F8] active:scale-95">
                            <I icon={Headphones} size={13} /> Contact Support
                        </Btn>
                    </Box>
                </Box>
            </Scroll>
            <BottomNav />
        </Screen>;
};
export default OrdersPage;
