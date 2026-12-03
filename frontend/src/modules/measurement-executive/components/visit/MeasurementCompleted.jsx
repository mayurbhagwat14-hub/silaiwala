import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { Card, PrimaryButton, OutlineButton } from '../ui';
import { orderNo, refLabel } from '../../utils/format';

const prettyKey = (k) => k.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

/** Saved report → [{ title, rows: [[label, value]] }] */
const reportSections = (report) => {
    const fd = report?.formData || {};
    const unit = report?.unit === 'cm' ? 'cm' : 'in';
    const toRows = (values = {}) =>
        Object.entries(values)
            .filter(([k, v]) => !k.startsWith('__') && k !== 'items' && v !== '' && v != null && typeof v !== 'object')
            .map(([k, v]) => [prettyKey(k), `${v} ${unit}`]);
    if (Array.isArray(fd.items) && fd.items.length > 0) {
        return fd.items.map((it, i) => ({ title: it.title || `Item ${i + 1}`, rows: toRows(it.values) }));
    }
    return [{ title: 'Measurements', rows: toRows(fd) }];
};

/** Confetti + green tick from the mockup */
const SuccessBadge = () => (
    <div className="relative mx-auto h-32 w-40">
        <svg viewBox="0 0 160 128" className="absolute inset-0 h-full w-full" aria-hidden="true">
            {[
                [22, 30, '#F4B400', 18], [36, 92, '#6A2A8C', -24], [128, 26, '#E5243B', 30], [140, 84, '#22A55A', -12],
                [52, 14, '#22A55A', 45], [108, 112, '#F4B400', 12], [18, 64, '#E5243B', 60], [146, 56, '#6A2A8C', -40],
            ].map(([x, y, c, r], i) => (
                <rect key={i} x={x} y={y} width="9" height="4" rx="2" fill={c} transform={`rotate(${r} ${x} ${y})`} />
            ))}
            {[[30, 48, '#6A2A8C'], [132, 104, '#E5243B'], [120, 12, '#22A55A'], [44, 114, '#F4B400']].map(([x, y, c], i) => (
                <circle key={`d${i}`} cx={x} cy={y} r="3" fill={c} />
            ))}
        </svg>
        <span className="absolute left-1/2 top-1/2 flex h-[74px] w-[74px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#22A55A] text-white shadow-[0_10px_24px_-8px_rgba(34,165,90,0.7)] ring-8 ring-[#E3F6EA]">
            <Check size={40} strokeWidth={3.2} />
        </span>
    </div>
);

/**
 * justCompleted: shown right after submitting (celebration first, details on tap).
 * Otherwise (opened from history) the details are open straight away.
 */
const MeasurementCompleted = ({ request, onBackToAppointments, justCompleted = false }) => {
    const [showDetails, setShowDetails] = useState(!justCompleted);
    const sections = reportSections(request.report);

    return (
        <div className="px-4 pt-6 text-center">
            <SuccessBadge />
            <h2 className="mx-auto mt-4 max-w-[260px] text-[23px] font-bold leading-tight">
                {justCompleted ? 'Measurement Submitted Successfully' : 'Measurement Completed'}
            </h2>
            <p className="mx-auto mt-2 max-w-[290px] text-[14.5px] text-gray-500">
                Measurements for {refLabel(request)} have been saved and shared with the tailor.
            </p>

            <div className="mt-6 space-y-2.5">
                <OutlineButton onClick={() => setShowDetails((v) => !v)}>{showDetails ? 'Hide Details' : 'View Details'}</OutlineButton>
                <PrimaryButton onClick={onBackToAppointments}>Back to Appointments</PrimaryButton>
            </div>

            {showDetails && (
                <div className="mt-5 space-y-3 text-left">
                    {sections.map((s) => (
                        <Card key={s.title} className="p-3.5">
                            <h3 className="mb-1 text-[15.5px] font-bold">{s.title}</h3>
                            {s.rows.length === 0 ? (
                                <p className="text-[13.5px] text-gray-500">No values recorded.</p>
                            ) : (
                                <dl className="divide-y divide-[#F3ECF7]">
                                    {s.rows.map(([label, value]) => (
                                        <div key={label} className="flex justify-between py-2 text-[14.5px]">
                                            <dt className="text-gray-600">{label}</dt>
                                            <dd className="font-semibold">{value}</dd>
                                        </div>
                                    ))}
                                </dl>
                            )}
                        </Card>
                    ))}
                    {request.report?.notes && (
                        <Card className="p-3.5">
                            <h3 className="mb-1 text-[15.5px] font-bold">Notes</h3>
                            <p className="text-[14.5px] text-gray-600">{request.report.notes}</p>
                        </Card>
                    )}
                </div>
            )}
        </div>
    );
};

export default MeasurementCompleted;
