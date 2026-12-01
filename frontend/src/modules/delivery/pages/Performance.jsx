import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Star, FileBarChart, Lightbulb, CheckCircle2 } from 'lucide-react';
import deliveryService from '../services/deliveryService';
import { PageHeader, Card, Loading, MenuRow, Sheet } from '../components/ui';

const TIPS = [
    'Accept requests quickly — fast acceptance keeps you higher in the queue.',
    'Call the customer or tailor before you reach, so the handover is quick.',
    'Always take a clear parcel photo at pickup and delivery.',
    'Keep the package dry and folded garments flat on the way.',
    'Be polite at the door — ratings come from every handover.',
    'Deposit collected cash on time so your account is never blocked.',
];

/** Half-circle gauge with the rating in the middle */
const RatingGauge = ({ rating }) => {
    const r = 70;
    const half = Math.PI * r;
    const value = Math.min(5, Math.max(0, Number(rating) || 0));
    return (
        <div className="relative mx-auto h-[100px] w-[180px]">
            <svg viewBox="0 0 180 100" className="h-full w-full">
                <path d="M20 90 A70 70 0 0 1 160 90" fill="none" stroke="#EEE2F6" strokeWidth="14" strokeLinecap="round" />
                <path d="M20 90 A70 70 0 0 1 160 90" fill="none" stroke="#6A2A8C" strokeWidth="14" strokeLinecap="round" strokeDasharray={half} strokeDashoffset={half * (1 - value / 5)} />
            </svg>
            <div className="absolute inset-x-0 bottom-0 text-center">
                <p className="flex items-center justify-center gap-1 text-[30px] font-bold leading-none">
                    {value ? value.toFixed(1) : '—'} <Star size={22} className="fill-amber-400 text-amber-400" />
                </p>
                <p className="mt-1 text-[12px] text-gray-500">Your Rating</p>
            </div>
        </div>
    );
};

const Performance = () => {
    const navigate = useNavigate();
    const [perf, setPerf] = useState(null);
    const [tipsOpen, setTipsOpen] = useState(false);

    useEffect(() => {
        deliveryService.getInsights()
            .then((res) => setPerf(res.data?.performance || {}))
            .catch(() => setPerf({}));
    }, []);

    if (!perf) return <Loading label="Loading performance…" />;

    const stats = [
        { value: `${perf.completionRate ?? 100}%`, label: 'Completion' },
        { value: perf.totalDeliveries ?? 0, label: 'Deliveries' },
        { value: perf.declined ?? 0, label: 'Declined' },
    ];

    return (
        <div className="min-h-[100dvh] bg-gradient-to-b from-[#FBF7FD] to-white pb-10">
            <PageHeader title="Performance" />
            <div className="space-y-4 px-4">
                <Card className="px-4 pb-4 pt-5">
                    <RatingGauge rating={perf.rating} />
                    <div className="mt-5 grid grid-cols-3 divide-x divide-[#F3ECF7] text-center">
                        {stats.map((s) => (
                            <div key={s.label}>
                                <p className="text-[20px] font-bold">{s.value}</p>
                                <p className="text-[11.5px] text-gray-500">{s.label}</p>
                            </div>
                        ))}
                    </div>
                    <p className="mt-4 rounded-xl bg-[#F6F2F9] px-3 py-2.5 text-center text-[12px] text-[#4B3A57]">
                        {perf.monthDeliveries ?? 0} deliveries completed this month
                    </p>
                </Card>

                <Card className="divide-y divide-[#F3ECF7] overflow-hidden">
                    <MenuRow icon={FileBarChart} title="Monthly Report" subtitle="Earnings and deliveries by month" onClick={() => navigate('/delivery/earnings')} />
                    <MenuRow icon={Lightbulb} title="Performance Tips" subtitle="How to earn better ratings" onClick={() => setTipsOpen(true)} />
                </Card>
            </div>

            <Sheet open={tipsOpen} onClose={() => setTipsOpen(false)} icon={Lightbulb} title="Performance Tips" subtitle="Small habits, better ratings">
                <ul className="space-y-3">
                    {TIPS.map((t) => (
                        <li key={t} className="flex gap-2.5 text-[13.5px] leading-snug text-[#2E2238]">
                            <CheckCircle2 size={18} className="mt-px shrink-0 text-emerald-500" /> {t}
                        </li>
                    ))}
                </ul>
            </Sheet>
        </div>
    );
};

export default Performance;
