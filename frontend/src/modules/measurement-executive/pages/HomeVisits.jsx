import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { CalendarDays, ChevronRight, Home, MapPin } from 'lucide-react';
import api from '../../../utils/api';
import { Card, EmptyState, Loading, PageHeader, Pill, Screen, SegmentTabs } from '../components/ui';
import { apiError, formatDate, isCancelError } from '../../customer/utils/bridal';
import { VISIT_STATUS, addressLine } from '../../../shared/utils/executiveVisit';

const TONE = { amber: 'amber', violet: 'purple', blue: 'purple', green: 'green', red: 'red', gray: 'gray' };
const ACTIVE = ['assigned', 'on_the_way', 'arrived'];

/** Customer-requested home visits assigned to this executive by admin */
const HomeVisits = () => {
    const navigate = useNavigate();
    const [visits, setVisits] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [tab, setTab] = useState('active');

    const load = useCallback(async () => {
        try {
            const res = await api.get('/executive-visits/partner/list');
            setVisits(res.data?.data || []);
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Could not load visits'));
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const active = visits.filter((v) => ACTIVE.includes(v.status));
    const past = visits.filter((v) => !ACTIVE.includes(v.status));
    const list = tab === 'active' ? active : past;

    return (
        <Screen>
            <PageHeader title="Home Visits" backTo="/executive/dashboard" />
            <div className="space-y-3 px-4 md:px-0">
                <SegmentTabs tabs={[{ id: 'active', label: `Active (${active.length})` }, { id: 'past', label: `Past (${past.length})` }]} value={tab} onChange={setTab} />
                {isLoading ? <Loading /> : list.length === 0 ? (
                    <EmptyState icon={Home} title={tab === 'active' ? 'No active visits' : 'No past visits'} subtitle="Home visits assigned by admin show up here." />
                ) : list.map((v) => {
                    const st = VISIT_STATUS[v.status] || VISIT_STATUS.pending;
                    return (
                        <Card key={v._id} as="button" onClick={() => navigate(`/executive/visits/${v._id}`)} className="w-full p-4 text-left">
                            <div className="flex items-start gap-3">
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <p className="text-[15.5px] font-bold text-[#1E1529]">{v.contactName}</p>
                                        <Pill tone={TONE[st.tone]}>{st.label}</Pill>
                                    </div>
                                    <p className="mt-1 flex items-center gap-1.5 text-[13.5px] text-gray-500"><CalendarDays size={14} /> {formatDate(v.preferredDate)} · {v.preferredTimeSlot}</p>
                                    <p className="mt-0.5 flex items-start gap-1.5 text-[13.5px] text-gray-500"><MapPin size={14} className="mt-0.5 shrink-0" /> <span className="line-clamp-2">{addressLine(v.address)}</span></p>
                                    {v.interests?.length > 0 && <p className="mt-1.5 truncate text-[13px] font-semibold text-[#6A2A8C]">{v.interests.join(' · ')}</p>}
                                </div>
                                <ChevronRight size={18} className="mt-1 text-gray-400" />
                            </div>
                        </Card>
                    );
                })}
            </div>
        </Screen>
    );
};

export default HomeVisits;
