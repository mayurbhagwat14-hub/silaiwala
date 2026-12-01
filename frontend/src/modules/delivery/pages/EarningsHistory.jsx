import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import deliveryService from '../services/deliveryService';
import { PageHeader, Card, Loading, SegmentTabs, EmptyState } from '../components/ui';
import { money } from '../utils/format';

const pad = (n) => String(n).padStart(2, '0');
const localKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const labelFor = (key, mode) => {
    if (mode === 'daily') {
        const today = new Date();
        const yest = new Date();
        yest.setDate(today.getDate() - 1);
        if (key === localKey(today)) return 'Today';
        if (key === localKey(yest)) return 'Yesterday';
        return new Date(`${key}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
    }
    if (mode === 'weekly') return `Week ${Number(key.split('-W')[1])}, ${key.slice(0, 4)}`;
    return new Date(`${key}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
};

const shortLabel = (key, mode) => {
    if (mode === 'daily') return new Date(`${key}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit' });
    if (mode === 'weekly') return `W${Number(key.split('-W')[1])}`;
    return new Date(`${key}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short' });
};

const EarningsHistory = () => {
    const [data, setData] = useState(null);
    const [mode, setMode] = useState('daily');

    useEffect(() => {
        deliveryService.getInsights()
            .then((res) => setData(res.data?.earnings || {}))
            .catch(() => setData({}));
    }, []);

    const rows = useMemo(() => data?.[mode] || [], [data, mode]);
    const chart = useMemo(() => [...rows].slice(0, 7).reverse(), [rows]);
    const max = Math.max(1, ...chart.map((r) => r.amount));

    if (!data) return <Loading label="Loading earnings…" />;

    const headline = mode === 'monthly' ? data.monthTotal : rows[0]?.amount || 0;
    const headlineLabel = mode === 'daily' ? (rows[0] ? labelFor(rows[0].key, 'daily') : 'Today') : mode === 'weekly' ? 'Latest week' : 'This Month';

    return (
        <div className="min-h-[100dvh] bg-gradient-to-b from-[#FBF7FD] to-white pb-10">
            <PageHeader title="Earnings History" />
            <div className="space-y-4 px-4">
                <SegmentTabs
                    tabs={[{ id: 'daily', label: 'Daily' }, { id: 'weekly', label: 'Weekly' }, { id: 'monthly', label: 'Monthly' }]}
                    value={mode}
                    onChange={setMode}
                />

                <Card className="p-4">
                    <div className="flex items-start justify-between">
                        <div>
                            <p className="text-[26px] font-bold leading-none">{money(headline)}</p>
                            <p className="mt-1 text-[12px] text-gray-500">{headlineLabel}</p>
                        </div>
                    </div>
                    {chart.length > 0 ? (
                        <div className="mt-4 flex h-32 items-end gap-2">
                            {chart.map((r, i) => (
                                <div key={r.key} className="flex flex-1 flex-col items-center gap-1.5">
                                    <div
                                        className={`w-full max-w-[26px] rounded-t-lg ${i === chart.length - 1 ? 'bg-[#6A2A8C]' : 'bg-[#D9C4E6]'}`}
                                        style={{ height: `${Math.max(6, (r.amount / max) * 100)}%` }}
                                        title={`${labelFor(r.key, mode)}: ${money(r.amount)}`}
                                    />
                                    <span className="text-[10px] text-gray-500">{shortLabel(r.key, mode)}</span>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="mt-4 rounded-xl bg-[#F6F2F9] px-3 py-6 text-center text-[12.5px] text-gray-500">No earnings in this period yet.</p>
                    )}
                </Card>

                {rows.length === 0 ? (
                    <EmptyState icon={BarChart3} title="No earnings yet" subtitle="Completed deliveries will show up here." />
                ) : (
                    <Card className="divide-y divide-[#F3ECF7] px-4">
                        {rows.map((r) => (
                            <div key={r.key} className="flex items-center justify-between py-3">
                                <div>
                                    <p className="text-[14px] font-semibold">{labelFor(r.key, mode)}</p>
                                    <p className="text-[12px] text-gray-500">{r.count} {r.count === 1 ? 'Delivery' : 'Deliveries'}</p>
                                </div>
                                <p className="text-[14.5px] font-bold text-emerald-600">+{money(r.amount)}</p>
                            </div>
                        ))}
                    </Card>
                )}
            </div>
        </div>
    );
};

export default EarningsHistory;
