import React, { useState, useEffect, useMemo } from 'react';
import { Search, ChevronRight, Ruler, CalendarDays, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { getItemLabel } from '../../../utils/orderItems';
import { getExpectedDeliveryDate, formatDeliveryDate } from '../utils/deliveryDate';
import { safeBack } from '../../../utils/navigation';

const DONE = ['delivered', 'product-delivered', 'order-completed', 'cancelled', 'failed-delivery'];
const NEEDS_ACTION = ['measurements-uploaded', 'measurement-revision-required', 'measurement-verification'];

const FILTERS = [
    { id: 'active', label: 'Active' },
    { id: 'action', label: 'Needs action' },
    { id: 'all', label: 'All' },
];

const statusLabel = (s = '') => s.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

// Shop (ready-made) orders have no measurements
const isStitchingOrder = (order) => (order.items || []).some((item) => !item.product || item.service);

const MeasurementList = () => {
    const navigate = useNavigate();
    const [filter, setFilter] = useState('active');
    const [searchQuery, setSearchQuery] = useState('');
    const [orders, setOrders] = useState([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        let alive = true;
        api.get('/tailors/orders', { params: { status: 'all', limit: 200 } })
            .then((res) => {
                if (alive && res.data.success) setOrders((res.data.data || []).filter(isStitchingOrder));
            })
            .catch((error) => console.error('Error fetching measurement profiles:', error))
            .finally(() => { if (alive) setIsLoading(false); });
        return () => { alive = false; };
    }, []);

    const visible = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return orders.filter((o) => {
            if (filter === 'active' && DONE.includes(o.status)) return false;
            if (filter === 'action' && !NEEDS_ACTION.includes(o.status)) return false;
            if (!q) return true;
            return (o.customer?.name || '').toLowerCase().includes(q) || (o.orderId || '').toLowerCase().includes(q);
        });
    }, [orders, filter, searchQuery]);

    return (
        <div className="min-h-full bg-white pb-24">
            <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-[#F3ECF7] bg-white/95 px-4 py-3 backdrop-blur md:static md:border-0 md:bg-transparent md:px-0">
                <button type="button" onClick={() => safeBack(navigate, '/partner/orders')} aria-label="Go back" className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#F5EEF9]">
                    <ArrowLeft size={21} />
                </button>
                <div className="min-w-0">
                    <h1 className="text-[18.5px] font-bold leading-tight tracking-tight text-[#1E1529]">Customer Measurements</h1>
                    <p className="text-[13px] text-gray-500">Measurements for your stitching orders</p>
                </div>
            </header>

            <div className="mx-auto max-w-2xl space-y-3.5 px-4 pt-3 md:px-0">
                <div className="relative">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={17} />
                    <input
                        type="text"
                        placeholder="Search by name or order ID..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full rounded-2xl border border-gray-100 bg-white py-3 pl-11 pr-4 text-[14.5px] text-gray-900 shadow-sm focus:border-[#843D9B] focus:outline-none"
                    />
                </div>

                <div className="flex gap-1 rounded-xl bg-gray-100 p-1">
                    {FILTERS.map((f) => (
                        <button
                            key={f.id}
                            type="button"
                            onClick={() => setFilter(f.id)}
                            className={`flex-1 rounded-lg py-2 text-[13px] font-semibold transition-all ${filter === f.id ? 'bg-[#843D9B] text-white shadow-sm' : 'text-gray-500'}`}
                        >
                            {f.label}
                        </button>
                    ))}
                </div>

                {isLoading ? (
                    <div className="flex justify-center py-10">
                        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#843D9B] border-t-transparent" />
                    </div>
                ) : visible.length === 0 ? (
                    <div className="flex flex-col items-center rounded-2xl border border-dashed border-[#E3D3EE] px-6 py-12 text-center">
                        <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#F5EEF9] text-[#843D9B]"><Ruler size={22} /></span>
                        <p className="text-sm font-semibold text-gray-900">No orders here</p>
                        <p className="mt-1 text-xs text-gray-500">Stitching orders with measurements will appear here.</p>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {visible.map((order) => {
                            const due = DONE.includes(order.status) ? null : getExpectedDeliveryDate(order);
                            const needsAction = NEEDS_ACTION.includes(order.status);
                            return (
                                <button
                                    type="button"
                                    key={order._id}
                                    onClick={() => navigate(`/partner/measurements/${order._id}`)}
                                    className="w-full space-y-2.5 rounded-2xl border border-gray-100 bg-white p-3.5 text-left shadow-sm transition-all active:scale-[0.99]"
                                >
                                    <div className="flex items-center gap-3">
                                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F5EDFA] text-base font-bold text-[#843D9B]">
                                            {(order.customer?.name || 'C').charAt(0).toUpperCase()}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-[15.5px] font-bold text-gray-900">{order.customer?.name || 'Customer'}</p>
                                            <p className="truncate text-[12.5px] text-gray-500">
                                                #{order.orderId} · {getItemLabel(order.items?.[0])}{order.items?.length > 1 ? ` +${order.items.length - 1}` : ''}
                                            </p>
                                        </div>
                                        <ChevronRight size={18} className="shrink-0 text-gray-300" />
                                    </div>
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-50 pt-2.5">
                                        <span className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${needsAction ? 'bg-amber-50 text-amber-700' : 'bg-gray-100 text-gray-600'}`}>
                                            {statusLabel(order.status)}
                                        </span>
                                        <span className="flex items-center gap-1 text-[12px] text-gray-500">
                                            <CalendarDays size={12} />
                                            {due ? `Deliver by ${formatDeliveryDate(due)}` : `Placed ${new Date(order.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`}
                                        </span>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
};

export default MeasurementList;
