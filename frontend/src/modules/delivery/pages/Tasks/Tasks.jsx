import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import PullToRefresh from 'react-simple-pull-to-refresh';
import { toast } from 'react-hot-toast';
import { Bell, Store, MapPin, Clock, ChevronRight, Check, X, ClipboardList } from 'lucide-react';
import useAuthStore from '../../../../store/authStore';
import useSocketStore from '../../../../store/socketStore';
import deliveryService from '../../services/deliveryService';
import { isPendingAcceptanceTask, isAcceptedActiveTask } from '../../utils/taskStatus';
import { getTaskStops } from '../../utils/taskStops';
import { shortOrderId, area, dayTime, taskKind, money, earningOf } from '../../utils/format';
import { PageHeader, Card, Loading, EmptyState } from '../../components/ui';

const KindPill = ({ kind, done }) => {
    if (done) return <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-600">Delivered</span>;
    return kind === 'deliver'
        ? <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-600">Deliver</span>
        : <span className="rounded-full bg-[#EEE2F6] px-2.5 py-1 text-[11px] font-semibold text-[#6A2A8C]">Pickup</span>;
};

const TaskCard = ({ task, mode, onOpen, onAccept, onReject, busy }) => {
    const stops = getTaskStops(task);
    const kind = taskKind(task);
    const done = mode === 'completed';
    const stop = done ? stops?.dropoff : stops?.target;
    const Icon = kind === 'deliver' || done ? MapPin : Store;
    const isRequest = mode === 'request' || mode === 'pool';

    return (
        <Card className="p-3.5">
            <button type="button" onClick={onOpen} className="flex w-full items-start gap-3 text-left">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F5EEF9] text-[#6A2A8C]">
                    <Icon size={20} strokeWidth={1.9} />
                </span>
                <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                        <p className="text-[13.5px] font-bold text-[#6A2A8C]">#{shortOrderId(task)}</p>
                        <KindPill kind={kind} done={done} />
                    </div>
                    <p className="mt-0.5 truncate text-[14px] font-semibold">{stop?.name || '—'}</p>
                    <p className="truncate text-[12px] text-gray-500">{area(stop?.address)}</p>
                    <div className="mt-1.5 flex items-center justify-between text-[11.5px] text-gray-500">
                        <span className="flex items-center gap-1"><Clock size={12} /> {dayTime(task.updatedAt || task.createdAt)}</span>
                        {isRequest ? (
                            <span className="font-semibold text-emerald-600">Earn {money(earningOf(task))}</span>
                        ) : (
                            <ChevronRight size={17} className="text-gray-400" />
                        )}
                    </div>
                </div>
            </button>

            {isRequest && (
                <div className="mt-3 flex gap-2 border-t border-[#F3ECF7] pt-3">
                    {mode === 'request' && (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={onReject}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-gray-200 py-2.5 text-[13px] font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                        >
                            <X size={15} /> Reject
                        </button>
                    )}
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onAccept}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#6A2A8C] py-2.5 text-[13px] font-semibold text-white hover:bg-[#55206F] disabled:opacity-50"
                    >
                        <Check size={15} strokeWidth={2.6} /> Accept
                    </button>
                </div>
            )}
        </Card>
    );
};

const Tasks = () => {
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const user = useAuthStore((s) => s.user);
    const { socket } = useSocketStore();

    const [loading, setLoading] = useState(true);
    const [assigned, setAssigned] = useState([]);
    const [pool, setPool] = useState([]);
    const [completed, setCompleted] = useState([]);
    const [busyId, setBusyId] = useState(null);

    const tab = ['all', 'pending', 'completed'].includes(params.get('tab')) ? params.get('tab') : 'all';
    const setTab = (t) => setParams(t === 'all' ? {} : { tab: t }, { replace: true });

    const load = useCallback(async () => {
        const [a, p, c] = await Promise.allSettled([
            deliveryService.getAssignedOrders(null, true),
            deliveryService.getAvailableOrders(true),
            deliveryService.getAssignedOrders('completed', true),
        ]);
        if (a.status === 'fulfilled' && a.value?.success) setAssigned(a.value.data || []);
        if (p.status === 'fulfilled' && p.value?.success) setPool(p.value.data || []);
        if (c.status === 'fulfilled' && c.value?.success) setCompleted(c.value.data || []);
        setLoading(false);
    }, []);

    useEffect(() => {
        load();
        if (!socket) return undefined;
        const refresh = () => load();
        ['new_task', 'receive_new_order', 'new_notification', 'task_claimed'].forEach((e) => socket.on(e, refresh));
        return () => ['new_task', 'receive_new_order', 'new_notification', 'task_claimed'].forEach((e) => socket.off(e, refresh));
    }, [socket, load]);

    const requests = useMemo(() => assigned.filter((t) => isPendingAcceptanceTask(t, user)), [assigned, user]);
    const active = useMemo(() => assigned.filter((t) => isAcceptedActiveTask(t, user)), [assigned, user]);
    // Pool tasks not already shown as a direct request
    const poolOnly = useMemo(() => {
        const ids = new Set(requests.map((t) => String(t._id)));
        return pool.filter((t) => !ids.has(String(t._id)));
    }, [pool, requests]);

    const pendingCount = requests.length + poolOnly.length;

    const handleAccept = async (task) => {
        setBusyId(task._id);
        try {
            const res = await deliveryService.acceptOrder(task._id);
            if (res.success) {
                toast.success('Task accepted');
                await load();
                navigate(`/delivery/orders/${task.orderId || task._id}`);
            }
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to accept task');
            load();
        } finally {
            setBusyId(null);
        }
    };

    const handleReject = async (task) => {
        if (!window.confirm('Reject this task? It will go to another partner.')) return;
        setBusyId(task._id);
        try {
            await deliveryService.rejectOrder(task._id);
            toast.success('Task rejected');
            load();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to reject task');
        } finally {
            setBusyId(null);
        }
    };

    const open = (task) => navigate(`/delivery/orders/${task.orderId || task._id}`);

    const card = (task, mode) => (
        <TaskCard
            key={`${mode}-${task._id}`}
            task={task}
            mode={mode}
            busy={busyId === task._id}
            onOpen={() => open(task)}
            onAccept={() => handleAccept(task)}
            onReject={() => handleReject(task)}
        />
    );

    const tabs = [
        { id: 'all', label: `All (${active.length + pendingCount})` },
        { id: 'pending', label: `Pending (${pendingCount})` },
        { id: 'completed', label: `Completed (${completed.length})` },
    ];

    let content;
    if (tab === 'completed') content = completed.map((t) => card(t, 'completed'));
    else if (tab === 'pending') content = [...requests.map((t) => card(t, 'request')), ...poolOnly.map((t) => card(t, 'pool'))];
    else content = [...active.map((t) => card(t, 'active')), ...requests.map((t) => card(t, 'request')), ...poolOnly.map((t) => card(t, 'pool'))];

    return (
        <PullToRefresh onRefresh={load}>
            <div className="min-h-[100dvh] bg-gradient-to-b from-[#FBF7FD] to-white pb-28">
                <PageHeader
                    title="My Tasks"
                    backTo="/delivery/dashboard"
                    right={
                        <button type="button" onClick={() => navigate('/delivery/notifications')} aria-label="Notifications" className="flex h-9 w-9 items-center justify-center rounded-full text-[#6A2A8C] hover:bg-[#F5EEF9]">
                            <Bell size={20} />
                        </button>
                    }
                />
                <div className="px-4">
                    <div className="no-scrollbar flex gap-2 overflow-x-auto">
                        {tabs.map((t) => (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => setTab(t.id)}
                                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-[12.5px] font-semibold ${tab === t.id ? 'bg-[#6A2A8C] text-white' : 'bg-white text-[#4B3A57] ring-1 ring-[#E6DAEE]'}`}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>
                    <div className="mt-4 space-y-3">
                        {loading ? (
                            <Loading label="Loading tasks…" />
                        ) : content.length === 0 ? (
                            <EmptyState
                                icon={ClipboardList}
                                title={tab === 'completed' ? 'No completed deliveries yet' : 'No tasks right now'}
                                subtitle={tab === 'completed' ? 'Finished trips will show here.' : 'Stay online — new requests appear automatically.'}
                            />
                        ) : content}
                    </div>
                </div>
            </div>
        </PullToRefresh>
    );
};

export default Tasks;
