import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
    ArrowLeft,
    ClipboardList,
    Building2,
    Calendar,
    Clock,
    ChevronRight,
    CheckCircle2,
    AlertCircle,
    Info,
    MoreHorizontal,
    Search,
    Filter,
    Sparkles,
    X,
    FileText,
    Scissors
} from 'lucide-react';
import { safeBack } from '../../../utils/navigation';
import api from '../../../utils/api';
import useBrandingStore from '../../../store/brandingStore';

const statusConfig = {
    pending: { color: 'text-amber-500', bg: 'bg-amber-50', icon: <Clock size={14} />, label: 'Lead Received' },
    reviewing: { color: 'text-blue-500', bg: 'bg-blue-50', icon: <Search size={14} />, label: 'Reviewing' },
    quoted: { color: 'text-purple-500', bg: 'bg-purple-50', icon: <ClipboardList size={14} />, label: 'Quote Ready' },
    accepted: { color: 'text-green-500', bg: 'bg-green-50', icon: <CheckCircle2 size={14} />, label: 'Accepted' },
    'in-production': { color: 'text-[#843D9B]', bg: 'bg-indigo-50', icon: <MoreHorizontal size={14} />, label: 'In Production' },
    'accepted-by-tailor': { color: 'text-indigo-600', bg: 'bg-indigo-50', icon: <Scissors size={14} />, label: 'Tailor Assigned' },
    'fabric-ready-for-pickup': { color: 'text-orange-600', bg: 'bg-orange-50', icon: <MoreHorizontal size={14} />, label: 'Fabric Scheduled' },
    'ready-for-pickup': { color: 'text-cyan-600', bg: 'bg-cyan-50', icon: <CheckCircle2 size={14} />, label: 'Quality Checked' },
    shipped: { color: 'text-sky-600', bg: 'bg-sky-50', icon: <MoreHorizontal size={14} />, label: 'In Transit' },
    delivered: { color: 'text-green-600', bg: 'bg-green-100', icon: <CheckCircle2 size={14} />, label: 'Delivered' },
    completed: { color: 'text-green-600', bg: 'bg-green-100', icon: <CheckCircle2 size={14} />, label: 'Completed' },
    rejected: { color: 'text-red-500', bg: 'bg-red-50', icon: <AlertCircle size={14} />, label: 'Rejected' },
    cancelled: { color: 'text-gray-400', bg: 'bg-gray-100', icon: <AlertCircle size={14} />, label: 'Closed' }
};

const rupees = (v) => (Number(v) || 0).toLocaleString('en-IN');

const MyBulkOrders = () => {
    const appName = useBrandingStore(state => state.appName);
    const navigate = useNavigate();
    const [orders, setOrders] = useState([]);
    const [isLoading, setIsLoading] = useState(true);

    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [showFilters, setShowFilters] = useState(false);
    const [selectedOrder, setSelectedOrder] = useState(null);

    useEffect(() => {
        const fetchOrders = async () => {
            try {
                const res = await api.get('/bulk-orders/my');
                setOrders(res.data.data);
            } catch (error) {
                console.error('Failed to fetch bulk orders:', error);
            } finally {
                setIsLoading(false);
            }
        };
        fetchOrders();
    }, []);

    const filteredOrders = orders.filter(order => {
        const query = searchQuery.toLowerCase();
        const matchesSearch = 
            (order.orderId && order.orderId.toLowerCase().includes(query)) || 
            (order.organizationName && order.organizationName.toLowerCase().includes(query)) ||
            (order.contactPerson && order.contactPerson.toLowerCase().includes(query));
        
        const matchesFilter = statusFilter === 'all' || order.status === statusFilter;
        
        return matchesSearch && matchesFilter;
    });

    if (isLoading) return (
        <div className="min-h-screen flex items-center justify-center bg-white">
            <div className="w-10 h-10 border-4 border-[#843D9B] border-t-transparent rounded-full animate-spin" />
        </div>
    );

    return (
        <div className="min-h-screen bg-white font-sans pb-10">
            {/* Header */}
            <div className="sticky top-0 z-50 bg-white/80 backdrop-blur-xl border-b border-gray-100 px-4 py-3 flex items-center gap-4">
                <button
                    onClick={() => safeBack(navigate, '/user/profile')}
                    className="p-2 -ml-2 rounded-full hover:bg-gray-100 text-gray-800 transition-all active:scale-90"
                >
                    <ArrowLeft size={20} />
                </button>
                <div className="flex-1 min-w-0 leading-none">
                    <h1 className="text-base font-black text-gray-900 truncate">Bulk Orders</h1>
                    <p className="text-[9.5px] text-gray-400 font-bold uppercase tracking-widest mt-0.5">Wholesale Tracking</p>
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 mt-4">
                {/* Search / Filter Placeholder - Compact */}
                <div className="flex items-center gap-2 mb-4">
                    <div className="flex-1 relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-300" size={14} />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search organization or ID..."
                            className="w-full pl-9 pr-3 py-2 bg-white border border-gray-100 rounded-xl text-[11.5px] font-medium outline-none"
                        />
                    </div>
                    <button onClick={() => setShowFilters(!showFilters)} className={`p-2.5 bg-white border ${showFilters ? 'border-[#843D9B] text-[#843D9B]' : 'border-gray-100 text-gray-400'} rounded-xl transition-colors`}>
                        <Filter size={14} />
                    </button>
                </div>
                
                <AnimatePresence>
                    {showFilters && (
                        <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            className="mb-4 overflow-hidden"
                        >
                            <div className="flex flex-wrap gap-2 p-3 bg-white rounded-xl border border-gray-100">
                                <button 
                                    onClick={() => setStatusFilter('all')} 
                                    className={`px-3 py-1.5 rounded-lg text-[10.5px] font-black uppercase tracking-widest transition-colors ${statusFilter === 'all' ? 'bg-[#843D9B] text-white' : 'bg-gray-50 text-gray-500 hover:bg-gray-100'}`}
                                >
                                    All
                                </button>
                                {Object.keys(statusConfig).map(status => (
                                    <button 
                                        key={status}
                                        onClick={() => setStatusFilter(status)} 
                                        className={`px-3 py-1.5 rounded-lg text-[10.5px] font-black uppercase tracking-widest transition-colors ${statusFilter === status ? 'bg-[#843D9B] text-white' : 'bg-gray-50 text-gray-500 hover:bg-gray-100'}`}
                                    >
                                        {statusConfig[status].label}
                                    </button>
                                ))}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {filteredOrders.length === 0 ? (
                    <div className="text-center py-20 bg-white rounded-[2.5rem] border border-gray-100 shadow-xl shadow-gray-200/50">
                        <div className="w-16 h-16 bg-gray-50 rounded-[1.5rem] flex items-center justify-center mx-auto mb-4 text-gray-300">
                            <ClipboardList size={28} />
                        </div>
                        <h3 className="text-lg font-black text-gray-900 leading-tight">No Bulk Inquiries Found</h3>
                        <p className="text-[12.5px] text-gray-400 font-bold uppercase tracking-widest mt-2">Scale your team's look Today</p>
                        <button
                            onClick={() => navigate('/user/bulk-order')}
                            className="mt-8 px-8 py-3 bg-[#843D9B] text-white rounded-xl font-black text-[11.5px] uppercase tracking-widest active:scale-95 transition-all shadow-lg shadow-[#843D9B]/20"
                        >
                            Start First Bulk Request
                        </button>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {filteredOrders.map((order) => {
                            const config = statusConfig[order.status] || statusConfig.pending;
                            return (
                                <motion.div
                                    key={order._id}
                                    initial={{ opacity: 0, y: 20 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    onClick={() => setSelectedOrder(order)}
                                    className="bg-white rounded-2xl p-3 sm:p-4 shadow-xl shadow-gray-200/40 border border-white group relative overflow-hidden cursor-pointer"
                                >
                                    {/* Quote Available Badge - Compact Version */}
                                    {order.status === 'quoted' && (
                                        <div className="absolute top-0 right-0 p-1.5 px-3 bg-gradient-to-l from-[#843D9B] to-[#ff8da8] text-white rounded-bl-xl shadow-md z-10 transition-transform group-hover:scale-105">
                                            <span className="text-[8.5px] sm:text-[10.5px] font-black uppercase tracking-widest whitespace-nowrap flex items-center gap-1">
                                                <Sparkles size={8} /> Quote Ready
                                            </span>
                                        </div>
                                    )}

                                    <div className="flex items-center gap-2 mb-2">
                                        <div className="w-8 h-8 bg-gray-50 rounded-lg flex items-center justify-center text-gray-300 border border-gray-50 shrink-0">
                                            <Building2 size={16} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <h3 className="text-xs font-black text-gray-900 leading-none truncate mb-0.5">{order.organizationName || order.contactPerson}</h3>
                                            <div className="flex items-center gap-2">
                                                <span className="text-[8.5px] text-gray-400 font-bold uppercase tracking-tight">#{order.orderId.slice(-6)}</span>
                                                <div className={`px-1.5 py-0.5 rounded-md flex items-center gap-1 ${config.bg} ${config.color} border border-current/5`}>
                                                    {React.cloneElement(config.icon, { size: 8 })}
                                                    <span className="text-[7.5px] font-black uppercase tracking-tight">{config.label}</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-1.5 mb-2">
                                        <div className="bg-gray-50/30 px-2 py-1.5 rounded-lg border border-gray-50/50 flex justify-between items-center">
                                            <span className="text-[7.5px] text-gray-400 font-black uppercase tracking-tight">Item</span>
                                            <span className="text-[9.5px] font-black text-gray-900 truncate max-w-[50%]">{order.serviceType}</span>
                                        </div>
                                        <div className="bg-gray-50/30 px-2 py-1.5 rounded-lg border border-gray-50/50 flex justify-between items-center">
                                            <span className="text-[7.5px] text-gray-400 font-black uppercase tracking-tight">Units</span>
                                            <span className="text-[9.5px] font-black text-gray-900">{order.estimatedQuantity}</span>
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-1">
                                            <Calendar className="text-gray-300" size={8} />
                                            <span className="text-[8.5px] font-bold text-gray-400 uppercase">{new Date(order.createdAt).toLocaleDateString()}</span>
                                        </div>
                                        <div className="w-5 h-5 rounded-full bg-indigo-50 flex items-center justify-center text-[#843D9B]">
                                            <ChevronRight size={10} />
                                        </div>
                                    </div>
                                </motion.div>
                            );
                        })}
                    </div>
                )}

                {/* Detail Drawer */}
                <AnimatePresence>
                    {selectedOrder && (
                        <>
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[60]"
                                onClick={() => setSelectedOrder(null)}
                            />
                            <motion.div
                                initial={{ y: '100%' }}
                                animate={{ y: 0 }}
                                exit={{ y: '100%' }}
                                transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                                className="fixed inset-x-0 bottom-0 top-16 sm:top-20 bg-white rounded-t-[2.5rem] sm:rounded-t-[3rem] z-[70] flex flex-col overflow-hidden shadow-2xl"
                            >
                                {/* Drawer Header - Compact */}
                                <div className="p-3 sm:p-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                                    <div>
                                        <h2 className="text-base sm:text-lg font-black text-gray-900 tracking-tight flex items-center gap-2">
                                            {selectedOrder.orderId}
                                            <span className={`px-2 py-0.5 rounded-full text-[7.5px] sm:text-[9.5px] uppercase tracking-widest font-black border ${(statusConfig[selectedOrder.status] || statusConfig.pending).bg} ${(statusConfig[selectedOrder.status] || statusConfig.pending).color}`}>
                                                {(statusConfig[selectedOrder.status] || statusConfig.pending).label}
                                            </span>
                                        </h2>
                                        <p className="text-[9.5px] sm:text-[11.5px] text-gray-400 font-bold uppercase tracking-widest mt-0.5">Submitted: {new Date(selectedOrder.createdAt).toLocaleDateString()}</p>
                                    </div>
                                    <button
                                        onClick={() => setSelectedOrder(null)}
                                        className="p-2 sm:p-2.5 bg-white text-gray-400 border border-gray-100 rounded-full shadow-sm"
                                    >
                                        <X size={16} />
                                    </button>
                                </div>

                                {/* Drawer Body - Compact */}
                                <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4 sm:space-y-6 pb-20 scrollbar-hide">

                                    {/* Quote Section (if available) */}
                                    {selectedOrder.quote?.totalAmount > 0 && (
                                        <section className="bg-gradient-to-br from-[#843D9B]/10 to-indigo-50 p-5 sm:p-7 rounded-[2rem] sm:rounded-[2.5rem] border border-[#843D9B]/20 shadow-xl shadow-indigo-100/50 relative overflow-hidden group">
                                            <div className="absolute -right-4 -top-4 w-20 sm:w-24 h-20 sm:h-24 bg-white/20 rounded-full blur-2xl group-hover:scale-150 transition-transform duration-1000" />
                                            <h3 className="text-[11.5px] sm:text-sm font-black uppercase text-[#843D9B] tracking-[0.2em] mb-4 sm:mb-6 flex items-center gap-2 sm:gap-3 italic">
                                                <div className="px-1.5 py-0.5 bg-[#843D9B] rounded text-white italic scale-x-[-1]">
                                                    <FileText size={10} strokeWidth={3} />
                                                </div>
                                                Official Quote
                                            </h3>
                                            <div className="grid grid-cols-2 gap-3 sm:gap-6 relative z-10">
                                                <div className="bg-white p-3 sm:p-5 rounded-2xl sm:rounded-3xl shadow-sm border border-[#843D9B]/10">
                                                    <p className="text-[9.5px] sm:text-[11.5px] text-gray-400 font-black uppercase tracking-widest mb-1 sm:mb-1.5">Unit Price</p>
                                                    <p className="text-md sm:text-xl font-black text-gray-900 tracking-tight">₹{rupees(selectedOrder.quote.pricePerUnit)}</p>
                                                </div>
                                                <div className="bg-white p-3 sm:p-5 rounded-2xl sm:rounded-3xl shadow-sm border border-[#843D9B]/10">
                                                    <p className="text-[9.5px] sm:text-[11.5px] text-gray-400 font-black uppercase tracking-widest mb-1 sm:mb-1.5">Total Quote</p>
                                                    <p className="text-md sm:text-xl font-black text-[#843D9B] tracking-tight">₹{rupees(selectedOrder.quote.totalAmount)}</p>
                                                </div>
                                                <div className="bg-white p-4 sm:p-6 rounded-[2rem] border border-[#843D9B]/20 flex flex-col items-center justify-center col-span-2 mt-2 shadow-inner bg-indigo-50/30">
                                                    <p className="text-[11.5px] text-[#843D9B] font-black uppercase tracking-[0.2em] mb-1">{(selectedOrder.money?.paid || 0) >= selectedOrder.quote.depositRequired && selectedOrder.quote.depositRequired > 0 ? 'Security Deposit Paid' : 'Security Deposit Required'}</p>
                                                    <p className="text-2xl sm:text-3xl font-black text-[#843D9B] tracking-tighter">₹{rupees(selectedOrder.quote.depositRequired)}</p>
                                                    {selectedOrder.status === 'quoted' && <p className="text-[9.5px] sm:text-[10.5px] text-gray-400 font-bold uppercase mt-1 tracking-widest text-center">Pay this amount to confirm your order & start production</p>}
                                                </div>
                                                {selectedOrder.money?.paid > 0 && [['Paid', selectedOrder.money?.paid], ['Balance', selectedOrder.money?.balance]].map(([label, value]) => (
                                                    <div key={label} className="bg-white p-3 sm:p-5 rounded-2xl sm:rounded-3xl shadow-sm border border-[#843D9B]/10">
                                                        <p className="text-[9.5px] sm:text-[11.5px] text-gray-400 font-black uppercase tracking-widest mb-1 sm:mb-1.5">{label}</p>
                                                        <p className="text-md sm:text-xl font-black text-gray-900 tracking-tight">₹{rupees(value)}</p>
                                                    </div>
                                                ))}
                                            </div>
                                            {(selectedOrder.refund?.at || selectedOrder.money?.refundPending) && <p className="mt-3 text-[12.5px] font-bold text-gray-700 text-center">
                                                {selectedOrder.refund?.at
                                                  ? (selectedOrder.refund.amount > 0 ? `₹${rupees(selectedOrder.refund.amount)} refunded to your wallet` : 'Closed without a refund')
                                                  : selectedOrder.money?.refundPending ? 'Your refund is under review' : null}
                                            </p>}
                                            {selectedOrder.quote.adminNotes && (
                                                <div className="mt-4 p-3 bg-white/60 backdrop-blur-sm rounded-xl border border-white text-[11.5px] text-gray-600 font-medium leading-relaxed italic text-center">
                                                    " {selectedOrder.quote.adminNotes} "
                                                </div>
                                            )}
                                        </section>
                                    )}

                                    {/* Location Section */}
                                    <section className="space-y-2">
                                        <h3 className="text-[10.5px] font-black uppercase text-gray-400 tracking-[0.2em] flex items-center gap-2 italic">
                                            <Building2 size={12} className="text-[#843D9B]" /> Service Location
                                        </h3>
                                        <div className="bg-gray-50/50 p-3 rounded-2xl border border-gray-100 flex items-start gap-3">
                                            <div className="p-2 bg-white rounded-xl shadow-sm border border-gray-50">
                                                <Info size={14} className="text-gray-400" />
                                            </div>
                                            <div>
                                                <p className="text-[12.5px] font-bold text-gray-800 leading-snug">{selectedOrder.location.address}</p>
                                                <p className="text-[10.5px] text-gray-400 font-bold uppercase mt-0.5">{selectedOrder.location.city}, {selectedOrder.location.pincode}</p>
                                            </div>
                                        </div>
                                    </section>

                                    {/* Measurement Details */}
                                    <section className="space-y-3">
                                        <h3 className="text-[10.5px] font-black uppercase text-gray-400 tracking-[0.2em] flex items-center gap-2 italic">
                                            <Scissors size={12} className="text-[#843D9B]" /> Measurement Strategy
                                        </h3>
                                        <div className="bg-white p-4 rounded-[2rem] border border-gray-100 shadow-sm border-l-4 border-l-[#843D9B]">
                                            <p className="text-[11.5px] font-black text-gray-900 uppercase mb-1">
                                                {selectedOrder.measurementMethod === 'standard-sizes' ? 'Standard Sizing' :
                                                    selectedOrder.measurementMethod === 'custom-sheet' ? 'Custom Measurement Sheet' :
                                                        'On-site Professional Measurement'}
                                            </p>
                                            <p className="text-[10.5px] text-gray-400 font-medium leading-tight mb-4">
                                                {selectedOrder.measurementMethod === 'standard-sizes' ? 'We will stitch based on the size distribution provided below.' :
                                                    selectedOrder.measurementMethod === 'custom-sheet' ? 'Customer will provide an Excel/CSV sheet with detailed body measurements.' :
                                                        `${appName} will send a professional tailor to the customer location for measurements.`}
                                            </p>

                                            {selectedOrder.measurementMethod === 'standard-sizes' && selectedOrder.sizeDistribution && (
                                                <div className="grid grid-cols-5 gap-1.5 p-2 bg-gray-50 rounded-xl">
                                                    {Object.entries(selectedOrder.sizeDistribution).map(([size, qty]) => (
                                                        qty > 0 && (
                                                            <div key={size} className="text-center bg-white py-1.5 rounded-lg border border-gray-100 shadow-sm">
                                                                <p className="text-[9.5px] font-black text-[#843D9B] mb-0.5">{size}</p>
                                                                <p className="text-[11.5px] font-black text-gray-900">{qty}</p>
                                                            </div>
                                                        )
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </section>

                                    {/* Request Section */}
                                    <section className="space-y-3">
                                        <h3 className="text-[10.5px] sm:text-[12.5px] font-black uppercase text-gray-400 tracking-[0.2em] flex items-center gap-2 italic">
                                            <ClipboardList size={12} className="text-[#843D9B]" /> Requirements
                                        </h3>
                                        <div className="bg-white p-4 sm:p-6 rounded-[2rem] sm:rounded-[2.5rem] border border-gray-100 shadow-xl shadow-gray-100/50 space-y-4">
                                            <div className="flex justify-between items-start">
                                                <div className="min-w-0">
                                                    <p className="text-lg sm:text-2xl font-black text-gray-900 tracking-tight leading-none mb-1.5 truncate">{selectedOrder.serviceType}</p>
                                                    <p className="text-[10.5px] sm:text-[12.5px] font-bold text-[#843D9B] uppercase tracking-[0.2em] italic">{selectedOrder.orderType} Category</p>
                                                </div>
                                                <div className="text-right shrink-0">
                                                    <p className="text-md sm:text-lg font-black text-gray-900 leading-none">{selectedOrder.estimatedQuantity}</p>
                                                    <p className="text-[8.5px] sm:text-[10.5px] font-black text-gray-400 uppercase tracking-widest mt-0.5">Units</p>
                                                </div>
                                            </div>
                                            <div className="h-px bg-gray-50 w-full" />
                                            <div className="flex items-center gap-2">
                                                <div className="p-1.5 bg-indigo-50 rounded-lg text-[#843D9B]">
                                                    <Info size={12} />
                                                </div>
                                                <div>
                                                    <p className="text-[9.5px] font-black text-gray-400 uppercase tracking-widest">Fabric Choice</p>
                                                    <p className="text-[11.5px] font-bold text-gray-700 capitalize">{selectedOrder.fabricPreference.replace(/-/g, ' ')}</p>
                                                </div>
                                            </div>
                                            {selectedOrder.notes && (
                                                <div className="p-3.5 bg-gray-50/50 rounded-xl border border-dashed border-gray-200">
                                                    <p className="text-[10.5px] font-black text-gray-400 uppercase tracking-widest mb-2 flex items-center gap-1.5">
                                                        <FileText size={10} /> My Notes
                                                    </p>
                                                    <p className="text-xs text-gray-600 font-medium leading-relaxed italic">
                                                        "{selectedOrder.notes}"
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                    </section>
                                </div>

                                {/* Bottom Action (if quoted) */}
                                {(selectedOrder.status === 'quoted' || selectedOrder.money?.due > 0) && (
                                    <div className="absolute bottom-0 left-0 right-0 p-4 sm:p-6 bg-white/80 backdrop-blur-xl border-t border-gray-100 flex gap-3 sm:gap-4">
                                        <button
                                            onClick={() => navigate('/user/checkout/summary', { state: { bulkOrderId: selectedOrder._id } })}
                                            className="flex-1 py-3.5 sm:py-4 bg-[#843D9B] text-white rounded-xl sm:rounded-2xl font-black text-[11.5px] sm:text-xs uppercase tracking-widest shadow-xl shadow-indigo-200 active:scale-95 transition-all"
                                        >
                                            {selectedOrder.money?.dueKind === 'balance' ? `Pay Balance ₹${rupees(selectedOrder.money.due)}` : selectedOrder.status === 'quoted' ? 'Accept Quote & Pay' : `Pay Deposit ₹${rupees(selectedOrder.money?.due)}`}
                                        </button>
                                    </div>
                                )}
                            </motion.div>
                        </>
                    )}
                </AnimatePresence>

                {/* Info Card - Compact */}
                <div className="mt-8 p-4 bg-white rounded-2xl border border-gray-100 shadow-lg shadow-gray-200/30 flex flex-col sm:flex-row items-center gap-4 mx-1">
                    <div className="w-12 h-12 bg-indigo-50 rounded-xl flex items-center justify-center text-[#843D9B] shrink-0">
                        <Info size={20} />
                    </div>
                    <div className="text-center sm:text-left">
                        <h4 className="text-[11.5px] font-black text-gray-900 uppercase tracking-widest mb-1">About Bulk Pricing</h4>
                        <p className="text-[10.5px] text-gray-500 font-medium leading-tight">
                            Orders are manually reviewed. Once quoted, approve to start production.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default MyBulkOrders;
