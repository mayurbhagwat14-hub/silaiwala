import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import PullToRefresh from 'react-simple-pull-to-refresh';
import toast from 'react-hot-toast';
import {
    Bell, Clock3, CalendarDays, ArrowRight, CalendarCheck, Ruler, Presentation,
    Headset, LayoutGrid, AlertCircle, ChevronRight, MapPin, Home,
} from 'lucide-react';
import useMeasurementStore from '../store/measurementExecutiveStore';
import api from '../../../shared/utils/api';
import { openAdminWhatsApp } from '../../../utils/whatsapp';
import { Card, Loading, Avatar, PrimaryButton } from '../components/ui';
import BridalJobsCard from '../../../shared/components/BridalJobsCard';
import {
    ACTIVE_STATUSES, isForToday, timeLabel, formatShortAddress, imageUrl, orderNo,
} from '../utils/format';

const Tile = ({ icon: Icon, label, onClick }) => (
    <button
        type="button"
        onClick={onClick}
        className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-white px-2 py-4 shadow-[0_6px_24px_-14px_rgba(74,26,99,0.35)] ring-1 ring-[#F0E6F6] transition-transform active:scale-[0.97]"
    >
        <Icon size={26} strokeWidth={1.7} className="text-[#6A2A8C]" />
        <span className="text-[13.5px] font-semibold text-[#1E1529]">{label}</span>
    </button>
);

const Dashboard = () => {
    const navigate = useNavigate();
    const { profile, stats, loading, error, fetchDashboard, fetchAllRequests } = useMeasurementStore();
    const [lists, setLists] = useState({ pending: [], active: [], completed: [] });
    const [unread, setUnread] = useState(0);

    const loadLists = useCallback(async () => {
        setLists(await fetchAllRequests());
    }, [fetchAllRequests]);

    const loadUnread = useCallback(async () => {
        try {
            const res = await api.get('/notifications');
            setUnread((res.data?.data || []).filter((n) => !n.isRead).length);
        } catch { /* badge is optional */ }
    }, []);

    useEffect(() => {
        fetchDashboard();
        loadLists();
        loadUnread();
    }, [fetchDashboard, loadLists, loadUnread]);

    const todays = useMemo(
        () => [...lists.active, ...lists.pending].filter(isForToday),
        [lists]
    );
    const activeTask = lists.active[0] || null;

    if (loading && !profile) return <Loading label="Loading dashboard…" />;

    if (!profile) {
        return (
            <div className="mx-auto mt-16 flex max-w-sm flex-col items-center px-6 text-center">
                <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 text-rose-500"><AlertCircle size={30} /></span>
                <h3 className="text-lg font-bold">Couldn't load your dashboard</h3>
                <p className="mb-6 mt-1 text-xs text-gray-500">{error || 'Please check your connection and try again.'}</p>
                <PrimaryButton onClick={() => { fetchDashboard(); loadLists(); }}>Retry</PrimaryButton>
                <button
                    type="button"
                    onClick={() => { useMeasurementStore.getState().logout?.(); navigate('/executive/login'); }}
                    className="mt-3 text-xs font-semibold text-gray-500 underline"
                >
                    Sign in again
                </button>
            </div>
        );
    }

    const name = profile?.user?.name || profile?.name || 'Executive';
    const firstName = name.split(' ')[0];
    const isOnline = profile?.availabilityStatus === 'online';
    const photo = imageUrl(profile?.profilePhoto) || imageUrl(profile?.user?.profileImage);

    if (profile.verificationStatus !== 'verified') {
        return (
            <div className="mx-auto max-w-md px-5 py-10">
                <Card className="p-5">
                    <div className="flex gap-3">
                        <AlertCircle className="mt-0.5 shrink-0 text-amber-500" size={20} />
                        <p className="text-sm text-gray-700">
                            Your account is <strong>{profile.verificationStatus || 'pending'}</strong>. You'll start receiving measurement requests once an admin approves it.
                        </p>
                    </div>
                </Card>
            </div>
        );
    }

    const openTakeMeasurement = () => {
        if (activeTask) navigate(`/executive/requests/${activeTask._id}`);
        else {
            toast('No accepted visit yet — pick one from your appointments.', { icon: '📋' });
            navigate('/executive/requests');
        }
    };

    return (
        <PullToRefresh onRefresh={async () => { await Promise.all([fetchDashboard(), loadLists(), loadUnread()]); }}>
            <div className="mx-auto min-h-full w-full max-w-md bg-white px-4 pb-28 pt-app-navbar md:max-w-2xl md:pb-10 md:pt-0">
                {/* Greeting */}
                <div className="flex items-center gap-3">
                    {photo ? (
                        <Avatar src={photo} name={name} size={46} />
                    ) : (
                        <span className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-[#6A2A8C] text-lg font-bold text-white">
                            {firstName.charAt(0).toUpperCase()}
                        </span>
                    )}
                    <div className="min-w-0 flex-1">
                        <h2 className="truncate text-[18.5px] font-bold leading-tight">Hello, {name}</h2>
                        <button
                            type="button"
                            onClick={() => navigate('/executive/availability')}
                            className="mt-0.5 flex items-center gap-1.5 text-[13.5px] text-gray-500"
                        >
                            Measurement Executive
                            <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[11.5px] font-semibold ${isOnline ? 'bg-emerald-50 text-emerald-600' : 'bg-gray-100 text-gray-500'}`}>
                                <span className={`h-1.5 w-1.5 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-gray-400'}`} />
                                {isOnline ? 'Online' : 'Offline'}
                            </span>
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={() => navigate('/executive/notifications')}
                        aria-label="Notifications"
                        className="relative flex h-10 w-10 items-center justify-center rounded-full text-[#6A2A8C]"
                    >
                        <Bell size={23} strokeWidth={1.9} />
                        {unread > 0 && (
                            <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-rose-500" />
                        )}
                    </button>
                </div>

                <BridalJobsCard
                    className="mt-4"
                    endpoint="/bridal/partner/executive/visits"
                    isActive={(v) => v.visit?.status !== 'completed'}
                    to="/executive/bridal-visits"
                    label="Bridal home visits"
                />

                <BridalJobsCard
                    className="mt-3"
                    endpoint="/executive-visits/partner/list"
                    isActive={(v) => ['assigned', 'on_the_way', 'arrived'].includes(v.status)}
                    to="/executive/visits"
                    label="Customer home visits"
                    icon={Home}
                />

                {/* Stats */}
                <div className="mt-5 grid grid-cols-3 gap-2.5">
                    <button type="button" onClick={() => navigate('/executive/requests')} className="rounded-2xl bg-white p-3 text-left shadow-[0_6px_24px_-14px_rgba(74,26,99,0.35)] ring-1 ring-[#F0E6F6]">
                        <p className="text-[13.5px] text-gray-500">Today</p>
                        <p className="mt-1 text-[24px] font-bold leading-none">{stats?.todayVisits ?? todays.length} <span className="text-[14.5px] font-semibold">Visits</span></p>
                    </button>
                    <button type="button" onClick={() => navigate('/executive/requests')} className="rounded-2xl bg-[#FFF1E8] p-3 text-left ring-1 ring-[#FBE3D3]">
                        <p className="flex items-center gap-1 text-[13.5px] font-medium text-[#E0662B]"><Clock3 size={12} strokeWidth={2.4} /> Pending</p>
                        <p className="mt-1 text-[24px] font-bold leading-none text-[#D8521A]">{(stats?.totalPending || 0) + (stats?.totalAccepted || 0)}</p>
                    </button>
                    <button type="button" onClick={() => navigate('/executive/history')} className="rounded-2xl bg-[#EAF8EF] p-3 text-left ring-1 ring-[#D3F0DD]">
                        <p className="text-[13.5px] font-medium text-emerald-700">Completed</p>
                        <p className="mt-1 text-[24px] font-bold leading-none text-emerald-700">{stats?.totalCompleted || 0}</p>
                    </button>
                </div>

                {/* Assignments banner */}
                <button
                    type="button"
                    onClick={() => navigate('/executive/requests')}
                    className="mt-4 flex w-full items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-[#E9D9F4] to-[#F3EAF9] px-4 py-4 text-left ring-1 ring-[#E3D0F0]"
                >
                    <div>
                        <p className="text-[16.5px] font-bold">Your Assignments</p>
                        <p className="mt-0.5 text-[13.5px] text-[#4B3A57]">
                            {(stats?.todayVisits ?? todays.length)} appointment{(stats?.todayVisits ?? todays.length) === 1 ? '' : 's'} today
                        </p>
                        <p className="mt-2.5 flex items-center gap-1 text-[14px] font-semibold text-[#6A2A8C]">
                            View Schedule <ArrowRight size={14} />
                        </p>
                    </div>
                    <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/80 text-[#6A2A8C] shadow-sm">
                        <CalendarDays size={34} strokeWidth={1.6} />
                    </span>
                </button>

                {/* Ongoing visit */}
                {activeTask && (
                    <Card className="mt-4 flex items-center gap-3 p-3.5" onClick={() => navigate(`/executive/requests/${activeTask._id}`)}>
                        <span className="relative flex h-2.5 w-2.5 shrink-0">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                        </span>
                        <div className="min-w-0 flex-1">
                            <p className="text-[12.5px] font-semibold text-emerald-600">Ongoing visit · {timeLabel(activeTask)}</p>
                            <p className="truncate text-[15.5px] font-bold">{activeTask.customer?.name || 'Customer'} <span className="font-medium text-gray-400">#{orderNo(activeTask)}</span></p>
                            <p className="flex items-center gap-1 truncate text-[13.5px] text-gray-500"><MapPin size={12} className="shrink-0" />{formatShortAddress(activeTask.customerAddress)}</p>
                        </div>
                        <ChevronRight size={18} className="shrink-0 text-gray-400" />
                    </Card>
                )}

                {/* Shortcuts */}
                <div className="mt-4 grid grid-cols-2 gap-2.5">
                    <Tile icon={CalendarCheck} label="My Appointments" onClick={() => navigate('/executive/requests')} />
                    <Tile icon={Ruler} label="Take Measurement" onClick={openTakeMeasurement} />
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-2.5">
                    <Tile icon={Presentation} label="Trainings" onClick={() => navigate('/executive/training')} />
                    <Tile icon={Headset} label="Support" onClick={() => openAdminWhatsApp('Hi Sewzella team, I need help with the Measurement Executive app.')} />
                    <Tile icon={LayoutGrid} label="More" onClick={() => navigate('/executive/profile')} />
                </div>
            </div>
        </PullToRefresh>
    );
};

export default Dashboard;
