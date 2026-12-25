import React from 'react';
import { CalendarDays, ChevronRight, MapPin } from 'lucide-react';
import { Card, Avatar, Pill } from './ui';
import JobTypePill from './JobTypePill';
import { formatDate, formatShortAddress, imageUrl, money, statusMeta } from '../utils/format';

/** One finished job of any type */
const HistoryCard = ({ job, onOpen }) => {
    const meta = statusMeta(job.status);
    return (
        <Card className="p-3.5" onClick={onOpen}>
            <div className="flex items-center justify-between gap-2">
                <JobTypePill type={job.jobType} />
                <Pill tone={meta.tone}>{meta.label}</Pill>
            </div>
            <div className="mt-3 flex items-center gap-3">
                <Avatar src={imageUrl(job.customer?.profileImage)} name={job.customer?.name} size={42} />
                <div className="min-w-0 flex-1">
                    <p className="truncate text-[16px] font-bold leading-tight">{job.customer?.name}</p>
                    <p className="mt-0.5 truncate text-[13.5px] text-gray-500">#{job.reference}</p>
                </div>
                {job.earning > 0 && <span className="text-[15px] font-bold text-emerald-600">+{money(job.earning)}</span>}
                <ChevronRight size={18} className="shrink-0 text-gray-400" />
            </div>
            <p className="mt-2.5 flex items-center gap-1.5 text-[13.5px] text-[#4B3A57]"><CalendarDays size={14} className="shrink-0 text-[#6A2A8C]" /> {formatDate(job.closedAt)}</p>
            <p className="mt-1 flex items-center gap-1.5 text-[13.5px] text-[#4B3A57]"><MapPin size={14} className="shrink-0 text-[#6A2A8C]" /> <span className="truncate">{formatShortAddress(job.customerAddress)}</span></p>
            {job.services?.length > 0 && <p className="mt-1.5 truncate text-[13px] font-semibold text-[#6A2A8C]">{job.services.join(' · ')}</p>}
        </Card>
    );
};

export default HistoryCard;
