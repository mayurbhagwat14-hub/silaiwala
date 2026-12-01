import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { GoogleMap, MarkerF, PolylineF } from '@react-google-maps/api';
import PullToRefresh from 'react-simple-pull-to-refresh';
import { Route as RouteIcon, ChevronRight, LocateFixed } from 'lucide-react';
import useAuthStore from '../../../store/authStore';
import deliveryService from '../services/deliveryService';
import { isAcceptedActiveTask } from '../utils/taskStatus';
import { getTaskStops, googleNavUrl } from '../utils/taskStops';
import { shortOrderId, area } from '../utils/format';
import { DEFAULT_MAP_CENTER } from '../../../config/maps';
import { PageHeader, Card, Loading, EmptyState } from '../components/ui';

const MAP_STYLE = { width: '100%', height: '100%' };

/** Every stop still ahead of the rider, in task order */
const buildStops = (tasks) => {
    const stops = [];
    tasks.forEach((task) => {
        const s = getTaskStops(task);
        if (!s) return;
        if (s.phase === 'pickup') stops.push({ ...s.pickup, type: 'pickup', task });
        stops.push({ ...s.dropoff, type: 'deliver', task });
    });
    return stops;
};

const MyRoutes = () => {
    const navigate = useNavigate();
    const user = useAuthStore((s) => s.user);
    const { isLoaded, layoutLocationCoords } = useOutletContext() || {};
    const [tasks, setTasks] = useState(null);
    const [map, setMap] = useState(null);

    const load = useCallback(async () => {
        try {
            const res = await deliveryService.getAssignedOrders(null, true);
            setTasks((res.data || []).filter((t) => isAcceptedActiveTask(t, user)));
        } catch {
            setTasks([]);
        }
    }, [user]);

    useEffect(() => { load(); }, [load]);

    const stops = useMemo(() => buildStops(tasks || []), [tasks]);
    const withCoords = stops.filter((s) => s.coords);
    const path = useMemo(
        () => [layoutLocationCoords, ...withCoords.map((s) => s.coords)].filter(Boolean),
        [layoutLocationCoords, withCoords]
    );

    const fit = useCallback(() => {
        if (!map || !window.google || path.length === 0) return;
        if (path.length === 1) {
            map.setCenter(path[0]);
            map.setZoom(14);
            return;
        }
        const bounds = new window.google.maps.LatLngBounds();
        path.forEach((p) => bounds.extend(p));
        map.fitBounds(bounds, 48);
    }, [map, path]);

    useEffect(() => { fit(); }, [fit]);

    if (!tasks) return <Loading label="Loading your route…" />;

    return (
        <PullToRefresh onRefresh={load}>
            <div className="min-h-[100dvh] bg-gradient-to-b from-[#FBF7FD] to-white pb-28">
                <PageHeader title="My Routes" backTo="/delivery/dashboard" />
                <div className="space-y-4 px-4">
                    <div className="relative h-64 overflow-hidden rounded-2xl bg-[#EEE7F2] ring-1 ring-[#F0E6F6]">
                        {isLoaded ? (
                            <GoogleMap
                                mapContainerStyle={MAP_STYLE}
                                center={path[0] || DEFAULT_MAP_CENTER}
                                zoom={13}
                                onLoad={setMap}
                                options={{ disableDefaultUI: true, clickableIcons: false, gestureHandling: 'greedy' }}
                            >
                                {layoutLocationCoords && (
                                    <MarkerF
                                        position={layoutLocationCoords}
                                        icon={{ path: window.google.maps.SymbolPath.CIRCLE, scale: 8, fillColor: '#2563EB', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 3 }}
                                        title="You"
                                    />
                                )}
                                {withCoords.map((s, i) => (
                                    <MarkerF
                                        key={`${s.task._id}-${s.type}`}
                                        position={s.coords}
                                        label={{ text: String(i + 1), color: '#fff', fontWeight: '700', fontSize: '12px' }}
                                        icon={{ path: window.google.maps.SymbolPath.CIRCLE, scale: 13, fillColor: s.type === 'pickup' ? '#6A2A8C' : '#16A34A', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 3 }}
                                        title={s.name}
                                    />
                                ))}
                                {path.length > 1 && (
                                    <PolylineF path={path} options={{ strokeColor: '#6A2A8C', strokeOpacity: 0.85, strokeWeight: 4 }} />
                                )}
                            </GoogleMap>
                        ) : (
                            <Loading label="Loading map…" />
                        )}
                        <button type="button" onClick={fit} aria-label="Fit route" className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#6A2A8C] shadow-md">
                            <LocateFixed size={19} />
                        </button>
                    </div>

                    <div>
                        <h2 className="mb-2 text-[15px] font-bold">Today's Route <span className="font-medium text-gray-500">({stops.length} {stops.length === 1 ? 'Stop' : 'Stops'})</span></h2>
                        {stops.length === 0 ? (
                            <EmptyState icon={RouteIcon} title="No stops right now" subtitle="Accepted tasks will appear here in order." />
                        ) : (
                            <Card className="divide-y divide-[#F3ECF7] overflow-hidden">
                                {stops.map((s, i) => (
                                    <button
                                        key={`${s.task._id}-${s.type}`}
                                        type="button"
                                        onClick={() => navigate(`/delivery/orders/${s.task.orderId || s.task._id}`)}
                                        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[#FBF7FD]"
                                    >
                                        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white ${s.type === 'pickup' ? 'bg-[#6A2A8C]' : 'bg-emerald-600'}`}>{i + 1}</span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-[14px] font-semibold">{s.name}</span>
                                            <span className="block truncate text-[12px] text-gray-500">#{shortOrderId(s.task)} · {area(s.address)}</span>
                                        </span>
                                        <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${s.type === 'pickup' ? 'bg-[#EEE2F6] text-[#6A2A8C]' : 'bg-emerald-50 text-emerald-600'}`}>
                                            {s.type === 'pickup' ? 'Pickup' : 'Deliver'}
                                        </span>
                                        <ChevronRight size={16} className="shrink-0 text-gray-400" />
                                    </button>
                                ))}
                            </Card>
                        )}
                        {stops[0] && (
                            <a
                                href={googleNavUrl(stops[0]) || undefined}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#6A2A8C] py-3.5 text-[14px] font-semibold text-white"
                            >
                                Navigate to next stop
                            </a>
                        )}
                    </div>
                </div>
            </div>
        </PullToRefresh>
    );
};

export default MyRoutes;
