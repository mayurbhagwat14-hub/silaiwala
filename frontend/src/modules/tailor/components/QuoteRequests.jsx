/**
 * Tailor side of the "customer request → tailor quote → customer pays → order" flows.
 * Used by /partner/alterations and /partner/custom-designs (same data shape, different API).
 *
 * - List with status filter (new / quoted / paid / declined)
 * - Details open as a full page: photos, customer requirements, contact, address,
 *   quote, linked order and its delivery date
 * - Send / update a quote (amount + days, with the resulting delivery date)
 * - Decline a request with a reason
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
    CalendarDays, CheckCircle, ChevronRight, Clock, ImageIcon, MapPin, Phone, User, X, XCircle, IndianRupee, Package,
} from 'lucide-react';
import api from '../../../utils/api';
import { getPageCache, setPageCache } from '../utils/pageCache';
import useSocketStore from '../../../store/socketStore';
import { Sheet, SegmentTabs, Field, inputClass, textareaClass } from '../../../shared/components/PartnerUI';
import { formatDeliveryDate, addDays } from '../utils/deliveryDate';

const STATUS = {
    pending: { label: 'New request', className: 'bg-amber-50 text-amber-700 ring-1 ring-amber-100' },
    quoted: { label: 'Quote sent', className: 'bg-blue-50 text-blue-700 ring-1 ring-blue-100' },
    accepted: { label: 'Paid · Order created', className: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100' },
    rejected: { label: 'Declined', className: 'bg-rose-50 text-rose-600 ring-1 ring-rose-100' },
};

const FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'pending', label: 'New' },
    { id: 'quoted', label: 'Quoted' },
    { id: 'accepted', label: 'Paid' },
    { id: 'rejected', label: 'Declined' },
];

const DAY_CHIPS = [2, 3, 5, 7, 10, 15];

const ORDER_STATUS_LABEL = (status = '') => status.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

const formatDateTime = (d) =>
    d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

const addressOf = (req) => req?.pickupAddress || req?.deliveryAddress || null;

const addressLine = (a) => [a?.street, a?.city, a?.state].filter(Boolean).join(', ') + (a?.zipCode ? ` - ${a.zipCode}` : '');

const StatusPill = ({ status }) => {
    const s = STATUS[status] || STATUS.pending;
    return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[12px] font-semibold ${s.className}`}>{s.label}</span>;
};

// eslint-disable-next-line no-unused-vars
const InfoRow = ({ icon: Icon, label, children }) => (
    <div className="flex items-start gap-3 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F5EDFA] text-[#843D9B]">
            <Icon size={17} />
        </span>
        <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-medium text-gray-500">{label}</p>
            <div className="mt-0.5 text-[14.5px] font-semibold text-gray-900">{children}</div>
        </div>
    </div>
);

/**
 * @param {object} props
 * @param {'alteration'|'customDesign'} props.kind
 * @param {string} props.endpoint         e.g. '/alterations'
 * @param {string} props.idField          e.g. 'alterationId'
 * @param {string} props.title
 * @param {string} props.subtitle
 * @param {string} props.noun             e.g. 'alteration'
 * @param {Component} props.emptyIcon
 * @param {string} props.emptyText
 * @param {string} props.notificationType socket notification that means "new request"
 * @param {number} props.bufferDays       travel / measurement days added on top of the tailor's days
 * @param {string} props.quoteHint        what happens once the customer pays
 */
// eslint-disable-next-line no-unused-vars
const QuoteRequests = ({ kind, endpoint, idField, title, subtitle, noun, emptyIcon: EmptyIcon, emptyText, notificationType, bufferDays, quoteHint }) => {
    const navigate = useNavigate();
    const cacheKey = kind === 'alteration' ? 'alterations' : 'customDesigns';
    const socket = useSocketStore((s) => s.socket);

    const [requests, setRequests] = useState(() => getPageCache('me', cacheKey) || []);
    const [isLoading, setIsLoading] = useState(() => !getPageCache('me', cacheKey));
    const [filter, setFilter] = useState('all');
    const [selectedId, setSelectedId] = useState(null);
    const [detailsOpen, setDetailsOpen] = useState(false);
    const [sheet, setSheet] = useState(null); // 'quote' | 'decline'
    const [fullscreenImage, setFullscreenImage] = useState(null);

    const [quoteAmount, setQuoteAmount] = useState('');
    const [quoteDays, setQuoteDays] = useState('');
    const [declineReason, setDeclineReason] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const selected = useMemo(() => requests.find((r) => r._id === selectedId) || null, [requests, selectedId]);

    const fetchRequests = useCallback(async () => {
        try {
            const res = await api.get(endpoint);
            if (res.data.success) {
                setRequests(res.data.data);
                setPageCache('me', cacheKey, res.data.data);
            }
        } catch (error) {
            console.error(`Failed to fetch ${noun} requests:`, error);
        } finally {
            setIsLoading(false);
        }
    }, [endpoint, cacheKey, noun]);

    useEffect(() => { fetchRequests(); }, [fetchRequests]);

    // Live refresh on new requests / payments (shared tailor socket from TailorLayout)
    useEffect(() => {
        if (!socket) return undefined;
        const onNotification = (data = {}) => {
            if (data.type === notificationType || data.type === 'ORDER_CREATED') fetchRequests();
        };
        socket.on('new_notification', onNotification);
        return () => socket.off('new_notification', onNotification);
    }, [socket, notificationType, fetchRequests]);

    const counts = useMemo(() => {
        const c = { all: requests.length };
        requests.forEach((r) => { c[r.quotationStatus] = (c[r.quotationStatus] || 0) + 1; });
        return c;
    }, [requests]);

    const visible = filter === 'all' ? requests : requests.filter((r) => r.quotationStatus === filter);

    const openQuote = (req) => {
        setSelectedId(req._id);
        setQuoteAmount(req.quoteAmount ? String(req.quoteAmount) : '');
        setQuoteDays(req.estimatedDays ? String(req.estimatedDays) : '');
        setSheet('quote');
    };

    const openDecline = (req) => {
        setSelectedId(req._id);
        setDeclineReason('');
        setSheet('decline');
    };

    const days = Number(quoteDays);
    const previewDate = days > 0 ? addDays(new Date(), days + bufferDays) : null;

    const submitQuote = async () => {
        const amount = Number(quoteAmount);
        if (!amount || amount <= 0) return toast.error('Please enter a valid amount');
        if (!days || days <= 0) return toast.error('Please enter the number of days you need');
        if (days > 90) return toast.error('Completion time cannot be more than 90 days');
        setIsSubmitting(true);
        try {
            const res = await api.patch(`${endpoint}/${selected._id}/quote`, {
                quoteAmount: amount,
                estimatedDays: days,
                estimatedCompletionTime: `${days} ${days === 1 ? 'day' : 'days'}`,
            });
            if (res.data.success) {
                toast.success('Quote sent to customer!');
                setSheet(null);
                fetchRequests();
            }
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to submit quote');
        } finally {
            setIsSubmitting(false);
        }
    };

    const submitDecline = async () => {
        setIsSubmitting(true);
        try {
            const res = await api.patch(`${endpoint}/${selected._id}/reject`, { reason: declineReason.trim() });
            if (res.data.success) {
                toast.success('Request declined. The customer has been informed.');
                setSheet(null);
                setDetailsOpen(false);
                fetchRequests();
            }
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to decline request');
        } finally {
            setIsSubmitting(false);
        }
    };

    const openOrder = (order) => {
        if (!order?._id) return;
        navigate('/partner/orders', { state: { status: 'in-progress', highlightOrderId: order._id } });
    };

    const canQuote = (r) => ['pending', 'quoted'].includes(r?.quotationStatus) && r?.paymentStatus !== 'paid';

    const renderCard = (req) => {
        const order = req.linkedOrderId && typeof req.linkedOrderId === 'object' ? req.linkedOrderId : null;
        return (
            <div key={req._id} className="flex flex-col gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-[12px] font-semibold uppercase tracking-wider text-gray-400">#{req[idField]}</p>
                        <h3 className="mt-0.5 truncate text-[15.5px] font-bold text-gray-900">{req.customer?.name || 'Customer'}</h3>
                        <p className="mt-0.5 flex items-center gap-1 text-[12.5px] text-gray-500"><Clock size={12} /> {formatDateTime(req.createdAt)}</p>
                    </div>
                    <StatusPill status={req.quotationStatus} />
                </div>

                <button
                    type="button"
                    onClick={() => { setSelectedId(req._id); setDetailsOpen(true); }}
                    className="flex gap-3 rounded-xl border border-gray-100 bg-gray-50 p-3 text-left transition-colors hover:bg-gray-100/80"
                >
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-gray-200">
                        {req.images?.[0] ? (
                            <img src={req.images[0]} alt="Garment" className="h-full w-full object-cover" />
                        ) : (
                            <span className="flex h-full w-full items-center justify-center text-gray-400"><ImageIcon size={20} /></span>
                        )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                        <p className="line-clamp-2 text-[13.5px] font-medium text-gray-700">{req.description}</p>
                        <p className="mt-1 flex items-center gap-0.5 text-[12.5px] font-semibold text-[#843D9B]">
                            View full details ({req.images?.length || 0} photos) <ChevronRight size={14} />
                        </p>
                    </div>
                </button>

                {req.quotationStatus === 'quoted' && (
                    <div className="flex items-center justify-between rounded-xl border border-blue-100 bg-blue-50/60 px-3.5 py-2.5">
                        <span className="text-[13px] font-medium text-blue-800">Your quote · {req.estimatedCompletionTime}</span>
                        <span className="text-[15px] font-bold text-blue-900">₹{req.quoteAmount}</span>
                    </div>
                )}

                {req.quotationStatus === 'accepted' && (
                    <button
                        type="button"
                        onClick={() => openOrder(order)}
                        className="flex items-center justify-between gap-2 rounded-xl border border-emerald-100 bg-emerald-50 px-3.5 py-2.5 text-left"
                    >
                        <span className="min-w-0">
                            <span className="flex items-center gap-1 text-[13px] font-semibold text-emerald-700">
                                <CheckCircle size={14} /> ₹{req.quoteAmount} paid{order?.orderId ? ` · #${order.orderId}` : ''}
                            </span>
                            {order?.expectedDeliveryDate && (
                                <span className="mt-0.5 flex items-center gap-1 text-[12.5px] text-emerald-800">
                                    <CalendarDays size={12} /> Deliver by {formatDeliveryDate(order.expectedDeliveryDate)}
                                </span>
                            )}
                        </span>
                        {order && <span className="flex shrink-0 items-center text-[12.5px] font-semibold text-emerald-700">Open order <ChevronRight size={14} /></span>}
                    </button>
                )}

                {req.quotationStatus === 'rejected' && req.rejectionReason && (
                    <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-[13px] text-rose-700">Declined: {req.rejectionReason}</p>
                )}

                {canQuote(req) && (
                    <div className="flex gap-2">
                        {req.quotationStatus === 'pending' && (
                            <button
                                type="button"
                                onClick={() => openDecline(req)}
                                className="flex-1 rounded-xl border border-gray-200 bg-white py-3 text-[13.5px] font-semibold text-gray-600 transition-colors hover:bg-gray-50"
                            >
                                Decline
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => openQuote(req)}
                            className="flex-[2] rounded-xl bg-[#843D9B] py-3 text-[13.5px] font-semibold text-white shadow-sm transition-all hover:bg-[#6B2F7E] active:scale-[0.98]"
                        >
                            {req.quotationStatus === 'quoted' ? 'Update Quote' : 'Send Quote'}
                        </button>
                    </div>
                )}
            </div>
        );
    };

    const renderDetails = (req) => {
        const addr = addressOf(req);
        const order = req.linkedOrderId && typeof req.linkedOrderId === 'object' ? req.linkedOrderId : null;
        const phone = addr?.phone || req.customer?.phoneNumber;
        return (
            <div className="space-y-5">
                <div className="flex items-center justify-between gap-3">
                    <p className="text-[13px] text-gray-500">Requested {formatDateTime(req.createdAt)}</p>
                    <StatusPill status={req.quotationStatus} />
                </div>

                <div>
                    <p className="mb-2.5 text-[13px] font-bold uppercase tracking-wider text-gray-400">Photos ({req.images?.length || 0})</p>
                    <div className="grid grid-cols-3 gap-2.5">
                        {req.images?.map((img, idx) => (
                            <button
                                type="button"
                                key={idx}
                                onClick={() => setFullscreenImage(img)}
                                className="aspect-square overflow-hidden rounded-xl border border-gray-200 bg-gray-50"
                            >
                                <img src={img} alt={`Photo ${idx + 1}`} className="h-full w-full object-cover" />
                            </button>
                        ))}
                    </div>
                </div>

                <div className="rounded-2xl border border-gray-100 bg-gray-50 p-4">
                    <p className="mb-1.5 text-[13px] font-bold uppercase tracking-wider text-gray-400">Customer requirements</p>
                    <p className="whitespace-pre-wrap text-[14.5px] leading-relaxed text-gray-800">{req.description || 'No description provided.'}</p>
                </div>

                <div className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white px-4">
                    <InfoRow icon={User} label="Customer">{addr?.receiverName || req.customer?.name || 'Customer'}</InfoRow>
                    {phone && (
                        <InfoRow icon={Phone} label="Phone">
                            <a href={`tel:${phone}`} className="text-[#843D9B]">{phone}</a>
                        </InfoRow>
                    )}
                    {addr && addressLine(addr).trim() && (
                        <InfoRow icon={MapPin} label={kind === 'alteration' ? 'Garment pickup & return address' : 'Delivery address'}>
                            <span className="font-medium">{addressLine(addr)}</span>
                        </InfoRow>
                    )}
                    {req.quoteAmount > 0 && (
                        <InfoRow icon={IndianRupee} label="Your quote">
                            ₹{req.quoteAmount}{req.estimatedCompletionTime ? <span className="font-medium text-gray-500"> · {req.estimatedCompletionTime} to complete</span> : null}
                        </InfoRow>
                    )}
                    {order && (
                        <InfoRow icon={Package} label="Order">
                            <button type="button" onClick={() => openOrder(order)} className="text-left text-[#843D9B]">
                                #{order.orderId} · {ORDER_STATUS_LABEL(order.status)}
                            </button>
                        </InfoRow>
                    )}
                    {order?.expectedDeliveryDate && (
                        <InfoRow icon={CalendarDays} label="Deliver to customer by">{formatDeliveryDate(order.expectedDeliveryDate)}</InfoRow>
                    )}
                </div>

                {req.quotationStatus === 'rejected' && (
                    <div className="flex items-start gap-2.5 rounded-2xl bg-rose-50 px-4 py-3 text-[14px] text-rose-700">
                        <XCircle size={17} className="mt-0.5 shrink-0" />
                        <span>You declined this request.{req.rejectionReason ? ` Reason: ${req.rejectionReason}` : ''}</span>
                    </div>
                )}
                {req.quotationStatus === 'quoted' && (
                    <p className="rounded-2xl bg-blue-50 px-4 py-3 text-[13.5px] text-blue-800">Waiting for the customer to accept and pay your quote.</p>
                )}
            </div>
        );
    };

    return (
        <div className="min-h-full bg-white pb-24">
            <div className="mx-auto max-w-5xl">
                <div className="mb-4">
                    <h1 className="text-xl font-bold tracking-tight text-gray-900 md:text-2xl">{title}</h1>
                    <p className="mt-0.5 text-[13px] text-gray-500">{subtitle}</p>
                </div>

                <div className="-mx-1 mb-4 overflow-x-auto px-1 no-scrollbar">
                    <SegmentTabs
                        className="min-w-max"
                        value={filter}
                        onChange={setFilter}
                        tabs={FILTERS.map((f) => ({ id: f.id, label: counts[f.id] ? `${f.label} (${counts[f.id]})` : f.label }))}
                    />
                </div>

                {isLoading ? (
                    <div className="flex flex-col items-center justify-center py-20 text-center opacity-60">
                        <div className="mb-4 h-10 w-10 animate-spin rounded-full border-4 border-[#843D9B] border-t-transparent" />
                        <p className="text-xs font-bold text-gray-500">Loading requests...</p>
                    </div>
                ) : visible.length === 0 ? (
                    <div className="flex min-h-[280px] flex-col items-center justify-center rounded-3xl border border-gray-100 bg-white p-10 text-center shadow-sm">
                        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#843D9B]/10 text-[#843D9B]">
                            <EmptyIcon size={32} />
                        </div>
                        <h3 className="mb-1 text-lg font-bold text-gray-900">{filter === 'all' ? 'No requests yet' : 'Nothing here'}</h3>
                        <p className="max-w-[260px] text-xs font-medium text-gray-500">{filter === 'all' ? emptyText : 'No requests with this status.'}</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">{visible.map(renderCard)}</div>
                )}
            </div>

            {/* Request details — full page */}
            <Sheet
                fullScreen
                open={detailsOpen && !!selected && !sheet}
                onClose={() => setDetailsOpen(false)}
                title={`${noun.charAt(0).toUpperCase()}${noun.slice(1)} #${selected?.[idField] || ''}`}
                subtitle={selected?.customer?.name}
                footer={selected && canQuote(selected) ? (
                    <div className="flex gap-3">
                        {selected.quotationStatus === 'pending' && (
                            <button type="button" onClick={() => openDecline(selected)} className="h-[52px] flex-1 rounded-2xl bg-[#F5F1F8] text-[15.5px] font-semibold text-[#4B3A57]">
                                Decline
                            </button>
                        )}
                        <button type="button" onClick={() => openQuote(selected)} className="h-[52px] flex-[2] rounded-2xl bg-[#843D9B] text-[15.5px] font-semibold text-white">
                            {selected.quotationStatus === 'quoted' ? 'Update Quote' : 'Send Quote'}
                        </button>
                    </div>
                ) : null}
            >
                {selected && renderDetails(selected)}
            </Sheet>

            {/* Quote */}
            <Sheet
                open={sheet === 'quote' && !!selected}
                onClose={() => setSheet(null)}
                icon={IndianRupee}
                title={selected?.quotationStatus === 'quoted' ? 'Update Quote' : 'Send Quote'}
                subtitle={`#${selected?.[idField] || ''} · ${selected?.customer?.name || 'Customer'}`}
                footer={
                    <button
                        type="button"
                        onClick={submitQuote}
                        disabled={isSubmitting}
                        className="h-[52px] w-full rounded-2xl bg-[#843D9B] text-[16px] font-semibold text-white transition-all active:scale-[0.98] disabled:opacity-50"
                    >
                        {isSubmitting ? 'Sending...' : 'Send Quote to Customer'}
                    </button>
                }
            >
                <div className="space-y-4">
                    <p className="text-[13.5px] leading-relaxed text-gray-500">{quoteHint}</p>
                    <Field label="Quote amount (₹)">
                        <input type="number" inputMode="numeric" min="1" placeholder="e.g. 350" value={quoteAmount} onChange={(e) => setQuoteAmount(e.target.value)} className={inputClass} />
                    </Field>
                    <Field label="Days to complete the work" hint={`Counted from when you can start. We add ${bufferDays} days for ${kind === 'alteration' ? 'garment pickup and return' : 'measurement and fabric pickup'}.`}>
                        <input type="number" inputMode="numeric" min="1" max="90" placeholder="e.g. 3" value={quoteDays} onChange={(e) => setQuoteDays(e.target.value.replace(/\D/g, '').slice(0, 2))} className={inputClass} />
                    </Field>
                    <div className="flex flex-wrap gap-2">
                        {DAY_CHIPS.map((d) => (
                            <button
                                key={d}
                                type="button"
                                onClick={() => setQuoteDays(String(d))}
                                className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${days === d ? 'bg-[#843D9B] text-white' : 'bg-[#F5EEF9] text-[#6A2A8C]'}`}
                            >
                                {d} days
                            </button>
                        ))}
                    </div>
                    {previewDate && (
                        <div className="flex items-center gap-2.5 rounded-2xl bg-[#F1FAF4] px-3.5 py-3 text-[14px] text-emerald-800">
                            <CalendarDays size={17} className="shrink-0 text-emerald-600" />
                            <span>If paid today, the customer gets it by <b>{formatDeliveryDate(previewDate)}</b></span>
                        </div>
                    )}
                </div>
            </Sheet>

            {/* Decline */}
            <Sheet
                open={sheet === 'decline' && !!selected}
                onClose={() => setSheet(null)}
                icon={XCircle}
                title="Decline request?"
                subtitle="The customer will be informed"
                footer={
                    <div className="flex gap-3">
                        <button type="button" onClick={() => setSheet(null)} className="h-[52px] flex-1 rounded-2xl bg-[#F5F1F8] text-[16px] font-semibold text-[#4B3A57]">Cancel</button>
                        <button type="button" onClick={submitDecline} disabled={isSubmitting} className="h-[52px] flex-1 rounded-2xl bg-rose-600 text-[16px] font-semibold text-white disabled:opacity-50">
                            {isSubmitting ? 'Declining...' : 'Decline'}
                        </button>
                    </div>
                }
            >
                <div className="space-y-3">
                    <div className="flex flex-wrap gap-2">
                        {['Too busy right now', 'Fabric / garment not suitable', 'Design not possible', 'Outside my service area'].map((r) => (
                            <button
                                key={r}
                                type="button"
                                onClick={() => setDeclineReason(r)}
                                className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${declineReason === r ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-700'}`}
                            >
                                {r}
                            </button>
                        ))}
                    </div>
                    <Field label="Reason" optional>
                        <textarea rows={3} maxLength={500} value={declineReason} onChange={(e) => setDeclineReason(e.target.value)} placeholder="Tell the customer why" className={textareaClass} />
                    </Field>
                </div>
            </Sheet>

            {/* Fullscreen photo */}
            {fullscreenImage && (
                <div className="fixed inset-0 z-[400] flex items-center justify-center bg-black/90 p-4" onClick={() => setFullscreenImage(null)}>
                    <button type="button" aria-label="Close photo" onClick={() => setFullscreenImage(null)} className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] rounded-full bg-black/50 p-2 text-white">
                        <X size={24} />
                    </button>
                    <img src={fullscreenImage} alt="Full size" className="max-h-[90vh] max-w-full rounded-lg object-contain" onClick={(e) => e.stopPropagation()} />
                </div>
            )}
        </div>
    );
};

export default QuoteRequests;
