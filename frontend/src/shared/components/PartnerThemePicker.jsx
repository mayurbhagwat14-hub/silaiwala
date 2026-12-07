import React from 'react';
import { Check } from 'lucide-react';
import { THEME_OPTIONS, setPartnerTheme, usePartnerTheme } from '../utils/partnerTheme';

/** Light / Dark / System choice for a partner app ("delivery" | "executive") */
const PartnerThemePicker = ({ app }) => {
    const theme = usePartnerTheme(app);
    return (
        <div className="space-y-2">
            {THEME_OPTIONS.map((o) => {
                const selected = o.value === theme;
                return (
                    <button
                        key={o.value}
                        type="button"
                        onClick={() => setPartnerTheme(app, o.value)}
                        className={`flex w-full items-center justify-between rounded-2xl px-4 py-3.5 text-left transition-colors ${selected ? 'bg-[#F3E9F9] ring-2 ring-[#6A2A8C]' : 'bg-[#F6F2F9] hover:bg-[#EEE2F6]'}`}
                    >
                        <span className="min-w-0">
                            <span className="block text-[15.5px] font-semibold">{o.label}</span>
                            {o.note && <span className="block text-[13px] text-gray-500">{o.note}</span>}
                        </span>
                        {selected && <Check size={18} className="shrink-0 text-[#6A2A8C]" />}
                    </button>
                );
            })}
        </div>
    );
};

export default PartnerThemePicker;
