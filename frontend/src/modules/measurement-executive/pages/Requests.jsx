import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import PullToRefresh from 'react-simple-pull-to-refresh';
import toast from 'react-hot-toast';
import { Filter, MapPin, ChevronRight, CalendarX2, Check } from 'lucide-react';
import useMeasurementStore from '../store/measurementExecutiveStore';
import { PageHeader, Screen, Card, Avatar, Pill, Loading, EmptyState } from '../components/ui';
import JobTypePill from '../components/JobTypePill';
import HistoryCard from '../components/HistoryCard';
import {
    isForToday, timeLabel, dayLabel, requestDay, todayStr, formatShortAddress, serviceLabel, refLabel, imageUrl, statusMeta,
    bySchedule, historyPath, isNewJob, jobPath,
} from '../utils/format';

const FILTERS = [
    { id: 'all', label: 'All appointments' },
    { id: 'new', label: 'New requests' },
    { id: 'accepted', label: 'Accepted visits' },
];

const AppointmentCard = ({ req, showDay, onOpen, onAccept, onDecline, busy }) => {
    const isNew = isNewJob(req);
    const overdue = Boolean(requestDay(req) && requestDay(req) < todayStr());
    const service = req.services ? req.services.join(' · ') : serviceLabel(req.order);
    // "assigned" is a new request only for Tailor at Home; an admin-assigned visit is already theirs
    const meta = statusMeta(req.status === 'assigned' && !isNew ? 'scheduled' : req.status);
    return (
        <Card className="p-3.5">
            <JobTypePill type={req.jobType} className="mb-3" />
            <button type="button" onClick={onOpen} className="flex w-full items-start gap-3 text-left">
                <Avatar src={imageUrl(req.customer?.profileImage)} name={req.customer?.name} size={40} />
                <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                            <p className="truncate text-[16.5px] font-bold leading-tight">{req.customer?.name || 'Customer'}</p>
                            <p className="mt-0.5 text-[13.5px] text-gray-500">{refLabel(req)}</p>
                        </div>
                        <span className="shrink-0 rounded-full bg-[#EEE2F6] px-2.5 py-1 text-[13px] font-semibold text-[#6A2A8C]">
                            {showDay || overdue ? `${dayLabel(req)}, ` : ''}{timeLabel(req)}
                        </span>
                    </div>
                    <p className="mt-2 flex items-start gap-1.5 text-[14px] text-[#4B3A57]">
                        <MapPin size={14} className="mt-0.5 shrink-0 text-[#6A2A8C]" />
                        <span className="line-clamp-1">{formatShortAddress(req.customerAddress)}</span>
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap gap-1.5">
                            {service && <Pill className="max-w-full truncate">{service}</Pill>}
                            {overdue && <Pill tone="red">Overdue</Pill>}
                            {req.status !== 'accepted' && <Pill tone={meta.tone}>{meta.label}</Pill>}
                        </div>
                        <ChevronRight size={18} className="shrink-0 text-gray-400" />
                    </div>
                </div>
            </button>

            {isNew && (
                <div className="mt-3 flex gap-2 border-t border-[#F3ECF7] pt-3">
                    {req.status === 'assigned' && (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={onDecline}
                            className="flex-1 rounded-xl border border-gray-200 py-2.5 text-[14.5px] font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                        >
                            Decline
                        </button>
                    )}
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onAccept}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#6A2A8C] py-2.5 text-[14.5px] font-semibold text-white hover:bg-[#55206F] disabled:opacity-50"
                    >
                        <Check size={15} strokeWidth={2.6} /> Accept Visit
                    </button>
                </div>
            )}
        </Card>
    );
};

const Requests = () => {
    const navigate = useNavigate();
    const { fetchAllRequests, acceptRequest, rejectRequest } = useMeasurementStore();
    const [lists, setLists] = useState(null);
    const [tab, setTab] = useState('today');
    const [filter, setFilter] = useState('all');
    const [filterOpen, setFilterOpen] = useState(false);
    const [busyId, setBusyId] = useState(null);

    const load = useCallback(async () => {
        setLists(await fetchAllRequests());
    }, [fetchAllRequests]);

    useEffect(() => { load(); }, [load]);

    const open = useMemo(() => {
        if (!lists) return [];
        let all = [...lists.active, ...lists.pending];
        if (filter === 'new') all = all.filter(isNewJob);
        if (filter === 'accepted') all = all.filter((r) => !isNewJob(r));
        return all;
    }, [lists, filter]);

    const today = open.filter(isForToday).sort(bySchedule);
    const upcoming = open.filter((r) => !isForToday(r)).sort(bySchedule);
    const completed = lists?.completed || [];

    const shown = tab === 'today' ? today : tab === 'upcoming' ? upcoming : completed;

    const handleAccept = async (req) => {
        setBusyId(req._id);
        try {
            await acceptRequest(req._id);
            toast.success('Visit accepted');
            await load();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to accept request');
            await load();
        } finally {
            setBusyId(null);
        }
    };

    const handleDecline = async (req) => {
        if (!window.confirm('Decline this visit? It will be offered to another executive.')) return;
        setBusyId(req._id);
        try {
            await rejectRequest(req._id);
            toast.success('Visit declined');
            await load();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to decline request');
        } finally {
            setBusyId(null);
        }
    };

    const tabs = [
        { id: 'today', label: `Today (${today.length})` },
        { id: 'upcoming', label: `Upcoming (${upcoming.length})` },
        { id: 'completed', label: 'Completed' },
    ];

    return (
        <PullToRefresh onRefresh={load}>
            <Screen>
                <PageHeader
                    title="My Appointments"
                    backTo="/executive/dashboard"
                    right={
                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setFilterOpen((v) => !v)}
                                aria-label="Filter appointments"
                                className={`flex h-9 w-9 items-center justify-center rounded-full ${filter !== 'all' ? 'bg-[#EEE2F6] text-[#6A2A8C]' : 'text-[#1E1529] hover:bg-[#F5EEF9]'}`}
                            >
                                <Filter size={19} strokeWidth={2} />
                            </button>
                            {filterOpen && (
                                <>
                                    <div className="fixed inset-0 z-40" onClick={() => setFilterOpen(false)} />
                                    <div className="absolute right-0 top-11 z-50 w-48 overflow-hidden rounded-xl bg-white py-1 shadow-xl ring-1 ring-[#F0E6F6]">
                                        {FILTERS.map((f) => (
                                            <button
                                                key={f.id}
                                                type="button"
                                                onClick={() => { setFilter(f.id); setFilterOpen(false); }}
                                                className="flex w-full items-center justify-between px-4 py-2.5 text-left text-[14.5px] font-medium hover:bg-[#F5EEF9]"
                                            >
                                                {f.label}
                                                {filter === f.id && <Check size={15} className="text-[#6A2A8C]" />}
                                            </button>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                    }
                />

                <div className="px-4">
                    <div className="flex gap-2">
                        {tabs.map((t) => (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => setTab(t.id)}
                                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-[14px] font-semibold transition-colors ${tab === t.id ? 'bg-[#6A2A8C] text-white' : 'bg-white text-[#4B3A57] ring-1 ring-[#E6DAEE]'}`}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>

                    <div className="mt-4 space-y-3">
                        {!lists ? (
                            <Loading label="Loading appointments…" />
                        ) : shown.length === 0 ? (
                            <EmptyState
                                icon={CalendarX2}
                                title={tab === 'completed' ? 'No completed visits yet' : `No ${tab === 'today' ? "appointments today" : 'upcoming appointments'}`}
                                subtitle="Stay online to receive new measurement requests."
                            />
                        ) : tab === 'completed' ? (
                            shown.map((job) => <HistoryCard key={`${job.jobType}-${job._id}`} job={job} onOpen={() => navigate(historyPath(job))} />)
                        ) : (
                            shown.map((req) => (
                                <AppointmentCard
                                    key={`${req.jobType}-${req._id}`}
                                    req={req}
                                    showDay={tab === 'upcoming'}
                                    busy={busyId === req._id}
                                    onOpen={() => (
                                        // Pool requests (not yet claimed) have no detail access until accepted
                                        isNewJob(req) && !req.executive
                                            ? toast('Accept the visit to open its details.', { icon: '👆' })
                                            : navigate(jobPath(req))
                                    )}
                                    onAccept={() => handleAccept(req)}
                                    onDecline={() => handleDecline(req)}
                                />
                            ))
                        )}
                    </div>
                </div>
            </Screen>
        </PullToRefresh>
    );
};

export default Requests;
