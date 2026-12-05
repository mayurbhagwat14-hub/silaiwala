import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Banknote, CheckCircle2, Crown, MapPin, Navigation, Phone, QrCode, Scissors, Store, Truck } from 'lucide-react';
import api from '../../../utils/api';
import { Card, EmptyState, Loading, PageHeader, Pill, PrimaryButton, Screen, SegmentTabs, Sheet } from '../../../shared/components/PartnerUI';
import { apiError, formatDate, formatINR, isCancelError } from '../../customer/utils/bridal';

const STATUS_PILL = {
    team_assigned: { label: 'Assigned', tone: 'purple' },
    in_progress: { label: 'Stitching', tone: 'amber' },
    fitting: { label: 'Fitting', tone: 'amber' },
    ready: { label: 'Ready to collect', tone: 'green' },
    out_for_delivery: { label: 'Out for delivery', tone: 'purple' },
    delivered: { label: 'Delivered', tone: 'green' },
};

const mapsLink = (q) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

const Step = ({ done, active, title, children }) => (
    <div className={`rounded-xl p-3 ${active ? 'bg-[#FBF7FD] ring-1 ring-[#E3D0F0]' : 'bg-gray-50'}`}>
        <p className={`flex items-center gap-1.5 text-[14px] font-bold ${done ? 'text-emerald-600' : active ? 'text-[#1E1529]' : 'text-gray-400'}`}>
            {done && <CheckCircle2 size={15} />} {title}
        </p>
        {children && <div className="mt-2">{children}</div>}
    </div>
);

const JobCard = ({ job, onUpdated }) => {
    const [busy, setBusy] = useState(false);
    const [paySheet, setPaySheet] = useState(null); // 'cash' | 'qr'
    const [payment, setPayment] = useState({ method: null, confirmed: false });
    const addr = job.address || {};
    const customerAddress = [addr.street, addr.city, addr.state, addr.zipCode].filter(Boolean).join(', ');
    const fabricStatus = job.fabricPickup?.status || 'pending';
    const pill = STATUS_PILL[job.status] || STATUS_PILL.team_assigned;
    const due = job.remainingAmount || 0;

    const call = async (path, body, okMsg) => {
        setBusy(true);
        try {
            const res = await api.patch(`/bridal/partner/delivery/jobs/${job._id}/${path}`, body);
            onUpdated(res.data.data);
            toast.success(okMsg);
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Could not update'));
        } finally {
            setBusy(false);
        }
    };

    const confirmPayment = (method) => {
        setPayment({ method, confirmed: true });
        setPaySheet(null);
    };

    const upiId = import.meta.env.VITE_ADMIN_UPI_ID || 'silaiwala@razorpay';

    return (
        <Card className="p-3.5">
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <p className="truncate text-[16px] font-bold">{job.customer?.name}</p>
                    <p className="text-[13px] text-gray-500">{job.bookingId} · Deliver by {formatDate(job.deliveryDate)}</p>
                </div>
                <Pill tone={pill.tone}>{pill.label}</Pill>
            </div>
            <a href={mapsLink(customerAddress)} target="_blank" rel="noreferrer" className="mt-2 flex items-start gap-1.5 text-[14px] text-[#4B3A57]">
                <MapPin size={14} className="mt-0.5 shrink-0 text-[#6A2A8C]" /> <span>{customerAddress}</span>
            </a>
            {job.customer?.phone && (
                <a href={`tel:${job.customer.phone}`} className="mt-1 inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#6A2A8C]"><Phone size={14} /> {job.customer.phone}</a>
            )}

            <div className="mt-3 space-y-1.5">
                {job.tailors.map((t, i) => (
                    <div key={i} className="rounded-xl bg-gray-50 p-2.5">
                        <p className="flex items-center gap-1.5 text-[14px] font-bold"><Store size={14} className="text-[#6A2A8C]" /> {t.shopName}</p>
                        {t.address && <a href={mapsLink(t.address)} target="_blank" rel="noreferrer" className="block text-[12.5px] text-gray-500">{t.address}</a>}
                        <p className="text-[12.5px] text-gray-500">{t.outfits.map((o) => `${o.name} ×${o.quantity}`).join(', ')}</p>
                    </div>
                ))}
            </div>

            <div className="mt-3 space-y-2">
                {job.needsFabricPickup && (
                    <Step done={fabricStatus === 'delivered_to_tailor'} active={fabricStatus !== 'delivered_to_tailor'} title="1. Customer fabric → tailor">
                        {fabricStatus === 'pending' && (
                            <PrimaryButton icon={Scissors} loading={busy} onClick={() => call('fabric', { action: 'picked_up' }, 'Fabric picked up')}>Fabric Picked Up from Customer</PrimaryButton>
                        )}
                        {fabricStatus === 'picked_up' && (
                            <PrimaryButton icon={Store} loading={busy} onClick={() => call('fabric', { action: 'delivered_to_tailor' }, 'Fabric delivered to tailor')}>Fabric Delivered to Tailor</PrimaryButton>
                        )}
                    </Step>
                )}

                <Step
                    done={['out_for_delivery', 'delivered'].includes(job.status)}
                    active={job.status === 'ready'}
                    title={`${job.needsFabricPickup ? '2' : '1'}. Collect outfits from tailor`}
                >
                    {job.status === 'ready' && (
                        <PrimaryButton icon={Truck} loading={busy} onClick={() => call('out-for-delivery', {}, 'Out for delivery')}>Picked Up — Start Delivery</PrimaryButton>
                    )}
                    {['team_assigned', 'in_progress', 'fitting'].includes(job.status) && (
                        <p className="text-[12.5px] text-gray-500">You'll be notified when the outfits are verified ready.</p>
                    )}
                </Step>

                <Step done={job.status === 'delivered'} active={job.status === 'out_for_delivery'} title={`${job.needsFabricPickup ? '3' : '2'}. Deliver to customer`}>
                    {job.status === 'out_for_delivery' && (
                        <div className="space-y-2.5">
                            {due > 0 && (
                                <div className="rounded-xl bg-white p-3 ring-1 ring-[#E6DAEE]">
                                    <p className="text-[13px] text-gray-500">Collect from customer</p>
                                    <p className="text-[22px] font-bold">{formatINR(due)}</p>
                                    <div className="mt-2 grid grid-cols-2 gap-2">
                                        {[{ id: 'cash', label: 'Cash', icon: Banknote }, { id: 'qr', label: 'UPI QR', icon: QrCode }].map((m) => (
                                            <button key={m.id} type="button" onClick={() => setPaySheet(m.id)}
                                                className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-[14px] font-semibold ${payment.confirmed && payment.method === m.id ? 'bg-[#6A2A8C] text-white' : 'bg-[#F6F2F9] text-[#4B3A57]'}`}>
                                                <m.icon size={16} /> {m.label}
                                            </button>
                                        ))}
                                    </div>
                                    <p className={`mt-2 text-center text-[12.5px] font-medium ${payment.confirmed ? 'text-emerald-600' : 'text-amber-600'}`}>
                                        {payment.confirmed ? `✓ ${formatINR(due)} received via ${payment.method === 'qr' ? 'UPI' : 'Cash'}` : 'Collect the full amount and confirm to continue'}
                                    </p>
                                </div>
                            )}
                            <PrimaryButton
                                icon={CheckCircle2}
                                loading={busy}
                                disabled={due > 0 && !payment.confirmed}
                                onClick={() => call('delivered', due > 0 ? { paymentMethod: payment.method, paymentConfirmed: true } : {}, 'Delivered!')}
                            >
                                Mark Delivered
                            </PrimaryButton>
                            <a href={mapsLink(customerAddress)} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 py-1 text-[13.5px] font-semibold text-[#6A2A8C]"><Navigation size={14} /> Navigate to customer</a>
                        </div>
                    )}
                    {job.status === 'delivered' && job.remainingPayment?.status === 'paid' && (
                        <p className="text-[12.5px] text-gray-500">Collected via {job.remainingPayment.method === 'qr' ? 'UPI' : 'cash'}.</p>
                    )}
                </Step>
            </div>

            <Sheet open={paySheet === 'cash'} onClose={() => setPaySheet(null)} icon={Banknote} title="Cash Payment" subtitle={`Collect ${formatINR(due)} in cash`}>
                <p className="text-center text-[24px] font-bold">{formatINR(due)}</p>
                <p className="mt-2 text-center text-[13.5px] text-gray-500">Count the cash and confirm only after the full amount is received.</p>
                <PrimaryButton className="mt-4" onClick={() => confirmPayment('cash')}>Full Cash Received</PrimaryButton>
            </Sheet>
            <Sheet open={paySheet === 'qr'} onClose={() => setPaySheet(null)} icon={QrCode} title="UPI Payment" subtitle={`Ask the customer to pay ${formatINR(due)}`}>
                <div className="mx-auto aspect-square w-full max-w-[240px] rounded-2xl bg-white p-3 ring-1 ring-[#E6DAEE]">
                    <img
                        src={`https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(`upi://pay?pa=${upiId}&pn=Silaiwala&am=${due}&cu=INR&tn=${job.bookingId}`)}`}
                        alt="UPI payment QR"
                        className="h-full w-full"
                    />
                </div>
                <p className="mt-3 text-center text-[13.5px] text-gray-500">Confirm once the payment shows as received.</p>
                <PrimaryButton className="mt-4" onClick={() => confirmPayment('qr')}>Payment Received</PrimaryButton>
            </Sheet>
        </Card>
    );
};

const BridalJobs = () => {
    const [jobs, setJobs] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [tab, setTab] = useState('active');

    const load = useCallback(async () => {
        try {
            const res = await api.get('/bridal/partner/delivery/jobs');
            setJobs(res.data?.data || []);
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Could not load bridal jobs'));
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const onUpdated = (job) => setJobs((prev) => prev.map((j) => (j._id === job._id ? job : j)));
    const active = jobs.filter((j) => j.status !== 'delivered');
    const done = jobs.filter((j) => j.status === 'delivered');

    return (
        <Screen>
            <PageHeader title="Bridal Jobs" backTo="/delivery/dashboard" />
            <div className="space-y-3 px-4 md:px-0">
                <SegmentTabs tabs={[{ id: 'active', label: `Active (${active.length})` }, { id: 'done', label: `Delivered (${done.length})` }]} value={tab} onChange={setTab} />
                {isLoading ? <Loading /> : (tab === 'active' ? active : done).length === 0 ? (
                    <EmptyState icon={Crown} title="No bridal jobs" subtitle="Bridal pickups and deliveries assigned by admin show up here." />
                ) : (tab === 'active' ? active : done).map((j) => <JobCard key={j._id} job={j} onUpdated={onUpdated} />)}
            </div>
        </Screen>
    );
};

export default BridalJobs;
