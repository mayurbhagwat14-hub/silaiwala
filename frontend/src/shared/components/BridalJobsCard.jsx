import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Crown } from 'lucide-react';
import api from '../../utils/api';

/**
 * Dashboard shortcut to a partner's bridal work. Renders nothing until there is
 * at least one active job, so partners without bridal work never see it.
 *
 * @param {string} endpoint  API path returning { data: [] } of jobs
 * @param {(job) => boolean} isActive  which jobs still need action
 * @param {string} to  page to open
 * @param {string} label  e.g. "Bridal home visits"
 * @param {Component} [icon]  lucide icon (default Crown)
 */
const BridalJobsCard = ({ endpoint, isActive, to, label, className = '', icon: Icon = Crown }) => {
    const [count, setCount] = useState(0);

    useEffect(() => {
        let alive = true;
        api.get(endpoint)
            .then((res) => { if (alive) setCount((res.data?.data || []).filter(isActive).length); })
            .catch(() => { /* optional widget — stay hidden on error */ });
        return () => { alive = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [endpoint]);

    if (!count) return null;

    return (
        <Link to={to} className={`flex items-center gap-3 rounded-2xl bg-gradient-to-r from-[#6A2A8C] to-[#8E44AD] p-4 text-white shadow-[0_10px_24px_-12px_rgba(106,42,140,0.8)] ${className}`}>
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15"><Icon size={22} /></span>
            <span className="min-w-0 flex-1">
                <span className="block text-[15.5px] font-bold">{label}</span>
                <span className="block text-[13px] text-white/80">{count} active {count === 1 ? 'job' : 'jobs'} — tap to open</span>
            </span>
            <ChevronRight size={20} />
        </Link>
    );
};

export default BridalJobsCard;
