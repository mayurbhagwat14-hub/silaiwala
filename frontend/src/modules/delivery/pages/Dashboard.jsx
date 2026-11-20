import { useState, useEffect, useRef, useCallback } from 'react';
import { useOutletContext, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { FiTruck, FiNavigation, FiZap, FiArrowRight, FiActivity, FiAlertCircle, FiTrendingUp } from 'react-icons/fi';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import PageTransition from '../../../shared/components/PageTransition';
import toast from 'react-hot-toast';
import WithdrawalModal from '../components/WithdrawalModal';
import socketService from '../../../shared/utils/socket';
import { useDeliveryTracking } from '../../../shared/hooks/useDeliveryTracking';
import { formatPrice } from '../../../shared/utils/helpers';
import DashboardMap from '../components/DashboardMap';
import { Bell } from 'lucide-react';
import useSocketStore from '../../../store/socketStore';

const DeliveryDashboard = () => {
  const { isLoaded, isOnline: outletIsOnline, toggleAvailability } = useOutletContext() || {};
  const navigate = useNavigate();
  const {
    deliveryBoy, updateStatus, fetchProfile, fetchDashboardSummary, fetchOrders,
    isUpdatingStatus, orders, dashboardStats
  } = useDeliveryAuthStore();

  const [isDashboardLoading, setIsDashboardLoading] = useState(true);
  const { socket } = useSocketStore();
  const isOnline = outletIsOnline !== undefined
    ? outletIsOnline
    : Boolean(deliveryBoy?.isAvailable ?? (deliveryBoy?.status === 'active' || deliveryBoy?.status === 'available'));

  const [showWithdrawalModal, setShowWithdrawalModal] = useState(false);
  const [isAccepting, setIsAccepting] = useState(false);

  // --- Real-time Delivery Tracking ---
  const activeTasks = (orders || []).filter(o => 
    ['assigned', 'ready_for_pickup', 'picked_up', 'out_for_delivery', 'picked-up', 'out-for-delivery', 'arrived'].includes(o.status?.toLowerCase())
  );

  // Prioritize "on-going" tasks for the map focus
  const primaryOrder = activeTasks.find(o => ['picked_up', 'out_for_delivery', 'picked-up', 'out-for-delivery', 'arrived'].includes(o.status?.toLowerCase())) || activeTasks[0];

  // Capture current location and sync with backend
  const currentLocation = useDeliveryTracking(deliveryBoy?.id, activeTasks);

  const loadDashboardData = async () => {
    try {
      setIsDashboardLoading(true);
      await Promise.all([fetchProfile(), fetchDashboardSummary(), fetchOrders()]); // Parallelize for speed
    } catch (err) {
      console.error('Dashboard load error:', err);
    } finally {
      setIsDashboardLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();

    // Socket registration is handled globally in DeliveryLayout.jsx

    const handleRefresh = () => {
      loadDashboardData();
    };

    window.addEventListener('delivery-dashboard-refresh', handleRefresh);

    if (socket) {
      socket.on('order_picked_up', handleRefresh);
      socket.on('order_delivered', handleRefresh);
      socket.on('order_updated', handleRefresh);
      socket.on('payment_collected', handleRefresh);
    }

    const interval = setInterval(loadDashboardData, 120000); // Polling every 2 minutes instead of 1

    return () => {
      window.removeEventListener('delivery-dashboard-refresh', handleRefresh);
      if (socket) {
        socket.off('order_picked_up', handleRefresh);
        socket.off('order_delivered', handleRefresh);
        socket.off('order_updated', handleRefresh);
        socket.off('payment_collected', handleRefresh);
      }
      clearInterval(interval);
    };
  }, [deliveryBoy?.id, socket]); 

  const handleToggleOnline = async () => {
    if (isUpdatingStatus) return;
    if (toggleAvailability) {
      await toggleAvailability();
      loadDashboardData();
      return;
    }
    const wasOnline = isOnline;
    const newStatus = wasOnline ? 'offline' : 'available';
    try {
      await updateStatus(newStatus);
      toast.success(wasOnline ? 'You are now Offline' : 'You are now Online!');
      if (!wasOnline) loadDashboardData();
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to update status';
      toast.error(msg);
    }
  };

  const getStatusColor = (status) => {
    const s = String(status).toLowerCase();
    switch (s) {
      case 'pending': return 'bg-amber-50 text-amber-700 border border-amber-200';
      case 'accepted':
      case 'assigned': return 'bg-indigo-50 text-indigo-700 border border-indigo-200';
      case 'picked_up':
      case 'picked-up':
      case 'processing': return 'bg-sky-50 text-sky-700 border border-sky-200';
      case 'out_for_delivery':
      case 'out-for-delivery': return 'bg-violet-50 text-primary border border-violet-200';
      case 'delivered':
      case 'completed': return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
      default: return 'bg-slate-50 text-slate-600 border border-slate-200';
    }
  };

  return (
    <PageTransition>
      <div className="relative h-[calc(100vh-140px)] w-full overflow-hidden bg-slate-900 font-sans">
        
        {/* BACKGROUND MAP LAYER - FULL SCREEN */}
        <div className="absolute inset-0 z-0">
          <DashboardMap 
            currentLocation={currentLocation} 
            activeOrder={primaryOrder}
            isOnline={isOnline} 
            isLoaded={isLoaded}
            height="100%"
            hideHeader={true}
          />
          <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/50 to-transparent pointer-events-none" />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/30 to-transparent pointer-events-none" />
        </div>

        {/* TOP OVERLAYS */}
        <div className="absolute top-4 inset-x-4 z-10 space-y-3">
          <div className="flex items-center justify-between">
            <motion.div 
              initial={{ opacity: 0, x: -20 }} 
              animate={{ opacity: 1, x: 0 }}
              className="flex items-center gap-3"
            >
              <div className="w-12 h-12 rounded-2xl bg-white/95 backdrop-blur-md border border-white/20 shadow-xl p-0.5 relative">
                <img 
                  src={deliveryBoy?.avatar || `https://ui-avatars.com/api/?name=${deliveryBoy?.name}&background=6366f1&color=fff`} 
                  className="w-full h-full object-cover rounded-[14px]" 
                  alt="Profile" 
                />
                <div className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-white shadow-sm flex items-center justify-center ${isOnline ? 'bg-emerald-500' : 'bg-slate-400'}`}>
                  {isOnline && <div className="w-full h-full rounded-full bg-emerald-500 animate-ping opacity-40" />}
                </div>
              </div>
              <div 
                onClick={handleToggleOnline}
                role="button"
                tabIndex={0}
                title="Tap to toggle online/offline"
                className="bg-white/90 backdrop-blur-md px-4 py-2 rounded-2xl border border-white/20 shadow-lg relative group overflow-hidden cursor-pointer hover:bg-white active:scale-95 transition-all select-none"
              >
                <div className="relative z-10">
                  <h1 className="text-[14px] font-black text-slate-800 leading-none">Hi, {deliveryBoy?.name?.split(' ')[0] || 'Partner'}</h1>
                  <p className={`text-[10px] font-bold uppercase tracking-widest mt-1 flex items-center gap-1 ${isOnline ? 'text-emerald-600' : 'text-slate-500'}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                    {isOnline ? 'System Online' : 'Currently Offline'}
                  </p>
                </div>
                {isOnline && <div className="absolute top-0 right-0 w-8 h-8 bg-emerald-500/10 blur-xl rounded-full -mr-2 -mt-2" />}
              </div>
            </motion.div>
            
            <div className="flex gap-2">
              <motion.button 
                initial={{ opacity: 0, scale: 0.8 }} 
                animate={{ opacity: 1, scale: 1 }}
                onClick={async () => {
                  try {
                    const { testPushToThisDevice } = await import('../../../hooks/usePushNotifications');
                    await testPushToThisDevice();
                    toast.success('Test push sent to this device!');
                  } catch (err) {
                    toast.error('Failed to send test push');
                  }
                }}
                className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 shadow-xl flex items-center justify-center text-indigo-600 active:scale-95 transition-transform"
                title="Test Push"
              >
                <Bell className="text-xl" />
              </motion.button>
              <motion.button 
                initial={{ opacity: 0, scale: 0.8 }} 
                animate={{ opacity: 1, scale: 1 }}
                onClick={() => navigate('/delivery/notifications')}
                className="w-12 h-12 rounded-2xl bg-white/95 backdrop-blur-md border border-white/20 shadow-xl flex items-center justify-center text-slate-700 active:scale-95 transition-transform"
            >
              <FiAlertCircle size={20} />
            </motion.button>
          </div>
        </div>

          {/* EARNINGS & STATS SUMMARY OVERLAY */}
          {dashboardStats && (
            <motion.div 
              initial={{ opacity: 0, y: -10 }} 
              animate={{ opacity: 1, y: 0 }}
              className="bg-white/95 backdrop-blur-md rounded-2xl border border-white/20 shadow-xl p-4 flex items-center justify-between"
            >
              <div className="flex flex-col">
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Today's Earnings</span>
                <span className="text-2xl font-black text-slate-800">{formatPrice(dashboardStats.todayEarnings || 0)}</span>
              </div>
              <div className="h-10 w-[1px] bg-slate-200 mx-4"></div>
              <div className="flex flex-col flex-1 gap-1">
                <div className="flex justify-between items-center">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Today's Orders</span>
                  <span className="text-[12px] font-black text-slate-800">{dashboardStats.todayCount || 0}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Wallet Balance</span>
                  <span className="text-[12px] font-black text-emerald-600">{formatPrice(dashboardStats.walletBalance || 0)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Total Deliveries</span>
                  <span className="text-[12px] font-black text-slate-800">{dashboardStats.totalDeliveries || 0}</span>
                </div>
              </div>
            </motion.div>
          )}

        </div>

        {/* BOTTOM ACTIVE MISSION OVERLAY (Flush & Compact Layout) */}
        <div className="absolute inset-x-0 bottom-4 z-10 pointer-events-none px-4">
          <AnimatePresence>
            {activeTasks.length > 0 ? (
              <motion.div 
                initial={{ y: 100, opacity: 0 }} 
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 100, opacity: 0 }}
                className="bg-white rounded-[18px] p-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.2)] pointer-events-auto max-w-[320px] mx-auto border border-white/80"
              >
                {/* Slim Header */}
                <div className="flex items-center justify-between mb-1.5 px-2 pt-1">
                  <div className="flex items-center gap-1.5">
                    <div className="w-0.5 h-3 bg-indigo-600 rounded-full" />
                    <h2 className="text-[9px] font-bold text-slate-800 uppercase tracking-wider leading-none">Active Mission</h2>
                  </div>
                  <button 
                    onClick={() => navigate('/delivery/orders')}
                    className="w-5 h-5 rounded-md bg-slate-50 flex items-center justify-center text-indigo-600 border border-slate-100 shadow-sm"
                  >
                    <FiArrowRight size={12} />
                  </button>
                </div>

                {activeTasks.slice(0, 1).map((order) => (
                  <motion.div 
                    key={order.id}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => navigate(`/delivery/orders/${order.id}`)}
                    className="bg-[#0F172A] rounded-[14px] p-2 flex items-center gap-2.5 cursor-pointer group active:scale-95 transition-all"
                  >
                    {/* Compact Icon Hub */}
                    <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white shrink-0 shadow-lg shadow-indigo-500/10 relative">
                      <FiTruck size={16} />
                      {order.items?.length > 0 && (
                        <div className="absolute -top-1.5 -right-1.5 bg-rose-500 text-white text-[7px] font-black min-w-[14px] h-[14px] rounded-full flex items-center justify-center px-0.5 border border-white">
                          {order.items.length}
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-0.5">
                        <h3 className="font-bold text-white text-[11px] tracking-tight truncate mr-2">#{String(order.id).slice(-6)}</h3>
                        <div className={`px-1 py-0.5 bg-indigo-400 text-white rounded-[3px] text-[6px] font-bold uppercase tracking-tight`}>
                          {order.status.replace(/_/g, ' ')}
                        </div>
                      </div>
                      
                      <p className="text-[8px] text-slate-400 font-medium leading-none truncate mb-1 opacity-70">{order.address}</p>
                      
                      <div className="flex items-center gap-2.5">
                        <div className="flex items-center gap-1">
                          <FiTrendingUp size={9} className="text-emerald-500" />
                          <span className="text-[8px] font-bold text-emerald-400">{formatPrice(order.deliveryEarnings || 0)}</span>
                        </div>
                        <div className="flex items-center gap-1 text-indigo-400">
                          <FiNavigation size={9} />
                          <span className="text-[8px] font-bold">
                            {order.distance || 'MAP'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </motion.div>
            ) : isOnline ? (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex items-center justify-center py-4 px-8 text-center bg-white/95 backdrop-blur-md rounded-full shadow-2xl border border-white/20 max-w-[280px] mx-auto pointer-events-auto"
              >
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse mr-3 shadow-lg shadow-emerald-200" />
                <p className="text-slate-800 font-black text-[11px] uppercase tracking-widest leading-none">Scanning for Deliveries...</p>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        <WithdrawalModal
          isOpen={showWithdrawalModal}
          onClose={() => setShowWithdrawalModal(false)}
          balance={deliveryBoy?.availableBalance || 0}
          onWithdrawalRequested={() => { setShowWithdrawalModal(false); loadDashboardData(); }}
        />
      </div>
    </PageTransition>
  );
};

export default DeliveryDashboard;
