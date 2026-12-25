import React from 'react';
import { Crown, Home, Scissors } from 'lucide-react';
import { jobTypeLabel } from '../utils/format';

const ICONS = { tailor_at_home: Scissors, home_visit: Home, bridal_visit: Crown };

/** Name of the request ("Tailor at Home", "Home Visit"…) — same badge on every screen */
const JobTypePill = ({ type, className = '' }) => {
    const Icon = ICONS[type] || Scissors;
    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full bg-[#6A2A8C] px-2.5 py-1 text-[12.5px] font-semibold text-white ${className}`}>
            <Icon size={12} strokeWidth={2.4} /> {jobTypeLabel(type)}
        </span>
    );
};

export default JobTypePill;
