import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import PullToRefresh from 'react-simple-pull-to-refresh';
import { Search, ClipboardList } from 'lucide-react';
import api from '../../../shared/utils/api';
import { PageHeader, Screen, Card, Avatar, Pill, Loading, EmptyState } from '../components/ui';
import { formatDate, orderNo, refLabel, imageUrl } from '../utils/format';

const History = () => {
    const navigate = useNavigate();
    const [list, setList] = useState(null);
    const [query, setQuery] = useState('');

    const load = async () => {
        try {
            const res = await api.get('/measurement-executive/requests?status=completed');
            setList(res.data?.data || []);
        } catch {
            setList([]);
        }
    };

    useEffect(() => { load(); }, []);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!list || !q) return list || [];
        return list.filter((r) =>
            [r.customer?.name, orderNo(r), formatDate(r.updatedAt), r.scheduledDate]
                .filter(Boolean)
                .some((v) => String(v).toLowerCase().includes(q))
        );
    }, [list, query]);

    return (
        <PullToRefresh onRefresh={load}>
            <Screen>
                <PageHeader title="Measurement History" backTo="/executive/dashboard" />
                <div className="px-4">
                    <label className="flex items-center gap-2.5 rounded-xl bg-white px-3.5 py-3 ring-1 ring-[#E6DAEE] focus-within:ring-2 focus-within:ring-[#6A2A8C]/40">
                        <Search size={17} className="text-gray-400" />
                        <input
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Search by order, name or date"
                            className="flex-1 bg-transparent text-[15px] outline-none placeholder:text-gray-400"
                        />
                    </label>

                    <div className="mt-4 space-y-3">
                        {!list ? (
                            <Loading label="Loading history…" />
                        ) : filtered.length === 0 ? (
                            <EmptyState
                                icon={ClipboardList}
                                title={query ? 'No matching measurements' : 'No completed measurements yet'}
                                subtitle={query ? 'Try another name, order number or date.' : 'Completed visits will show up here.'}
                            />
                        ) : (
                            filtered.map((r) => (
                                <Card key={r._id} className="flex items-center gap-3 p-3.5" onClick={() => navigate(`/executive/requests/${r._id}`)}>
                                    <Avatar src={imageUrl(r.customer?.profileImage)} name={r.customer?.name} size={42} />
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-[16px] font-bold">{r.customer?.name || 'Customer'}</p>
                                        <p className="text-[13.5px] text-gray-500">{refLabel(r)}</p>
                                        <p className="text-[13.5px] text-gray-500">{formatDate(r.updatedAt)}</p>
                                    </div>
                                    <Pill tone="green">Completed</Pill>
                                </Card>
                            ))
                        )}
                    </div>
                </div>
            </Screen>
        </PullToRefresh>
    );
};

export default History;
