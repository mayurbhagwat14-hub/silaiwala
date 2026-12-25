import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import PullToRefresh from 'react-simple-pull-to-refresh';
import toast from 'react-hot-toast';
import { Search, ClipboardList } from 'lucide-react';
import api from '../../../shared/utils/api';
import { PageHeader, Screen, Loading, EmptyState } from '../components/ui';
import HistoryCard from '../components/HistoryCard';
import { JOB_TYPES, formatDate, historyPath, jobTypeLabel } from '../utils/format';

const History = () => {
    const navigate = useNavigate();
    const [list, setList] = useState(null);
    const [query, setQuery] = useState('');
    const [type, setType] = useState('all');

    const load = useCallback(async () => {
        try {
            const res = await api.get('/measurement-executive/history');
            setList(res.data?.data || []);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not load history');
            setList((prev) => prev || []);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return (list || []).filter((j) =>
            (type === 'all' || j.jobType === type) &&
            (!q || [j.customer?.name, j.reference, formatDate(j.closedAt), j.scheduledDate, ...(j.services || [])]
                .filter(Boolean)
                .some((v) => String(v).toLowerCase().includes(q)))
        );
    }, [list, query, type]);

    const chips = [
        { id: 'all', label: 'All', count: (list || []).length },
        ...Object.keys(JOB_TYPES).map((id) => ({ id, label: jobTypeLabel(id), count: (list || []).filter((j) => j.jobType === id).length })),
    ];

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
                            placeholder="Search by order, name, service or date"
                            className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-gray-400"
                        />
                    </label>

                    <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 py-0.5">
                        {chips.map((c) => (
                            <button
                                key={c.id}
                                type="button"
                                onClick={() => setType(c.id)}
                                className={`shrink-0 rounded-full px-3.5 py-1.5 text-[14px] font-semibold ${type === c.id ? 'bg-[#6A2A8C] text-white' : 'bg-white text-[#4B3A57] ring-1 ring-[#E6DAEE]'}`}
                            >
                                {c.label} ({c.count})
                            </button>
                        ))}
                    </div>

                    <div className="mt-3 space-y-3">
                        {!list ? (
                            <Loading label="Loading history…" />
                        ) : filtered.length === 0 ? (
                            <EmptyState
                                icon={ClipboardList}
                                title={query ? 'No matching visits' : 'No visits here yet'}
                                subtitle={query ? 'Try another name, order number or date.' : 'Finished visits will show up here.'}
                            />
                        ) : (
                            filtered.map((j) => <HistoryCard key={`${j.jobType}-${j._id}`} job={j} onOpen={() => navigate(historyPath(j))} />)
                        )}
                    </div>
                </div>
            </Screen>
        </PullToRefresh>
    );
};

export default History;
