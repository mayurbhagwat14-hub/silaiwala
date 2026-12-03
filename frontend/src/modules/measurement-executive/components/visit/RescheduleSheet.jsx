import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { Sheet, PrimaryButton, inputClass } from '../ui';
import { TIME_SLOTS, toDateStr, todayStr } from '../../utils/format';

const slotStartHour = (slot) => {
    const [time, ampm] = slot.split('-')[0].trim().split(' ');
    let h = parseInt(time, 10) % 12;
    if (ampm === 'PM') h += 12;
    return h;
};

const RescheduleSheet = ({ open, onClose, request, onSubmit, saving }) => {
    const days = useMemo(() => Array.from({ length: 7 }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() + i);
        return {
            value: toDateStr(d),
            top: i === 0 ? 'Today' : d.toLocaleDateString('en-IN', { weekday: 'short' }),
            bottom: d.getDate(),
        };
    }), [open]); // eslint-disable-line react-hooks/exhaustive-deps

    const [date, setDate] = useState('');
    const [slot, setSlot] = useState('');
    const [reason, setReason] = useState('');

    useEffect(() => {
        if (!open) return;
        setDate(request?.scheduledDate && request.scheduledDate >= todayStr() ? request.scheduledDate : days[0].value);
        setSlot(request?.scheduledTimeSlot && TIME_SLOTS.includes(request.scheduledTimeSlot) ? request.scheduledTimeSlot : '');
        setReason('');
    }, [open, request, days]);

    // Slots already started today can't be picked
    const nowHour = new Date().getHours();
    const isPast = (s) => date === todayStr() && slotStartHour(s) <= nowHour;
    const unchanged = date === request?.scheduledDate && slot === request?.scheduledTimeSlot;

    return (
        <Sheet
            open={open}
            onClose={onClose}
            icon={CalendarClock}
            title="Reschedule Visit"
            subtitle="The customer is notified of the new time"
            footer={
                <PrimaryButton
                    loading={saving}
                    disabled={!date || !slot || isPast(slot) || unchanged}
                    onClick={() => onSubmit({ scheduledDate: date, scheduledTimeSlot: slot, reason: reason.trim() || undefined })}
                >
                    Confirm New Time
                </PrimaryButton>
            }
        >
            <p className="mb-2 text-[14.5px] font-semibold text-[#2E2238]">Date</p>
            <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
                {days.map((d) => (
                    <button
                        key={d.value}
                        type="button"
                        onClick={() => setDate(d.value)}
                        className={`flex w-14 shrink-0 flex-col items-center rounded-2xl py-2.5 ${date === d.value ? 'bg-[#6A2A8C] text-white' : 'bg-[#F6F2F9] text-[#1E1529]'}`}
                    >
                        <span className="text-[12.5px] font-medium opacity-80">{d.top}</span>
                        <span className="text-[18.5px] font-bold">{d.bottom}</span>
                    </button>
                ))}
            </div>

            <p className="mb-2 mt-4 text-[14.5px] font-semibold text-[#2E2238]">Time slot</p>
            <div className="grid grid-cols-2 gap-2">
                {TIME_SLOTS.map((s) => {
                    const disabled = isPast(s);
                    return (
                        <button
                            key={s}
                            type="button"
                            disabled={disabled}
                            onClick={() => setSlot(s)}
                            className={`rounded-2xl px-2 py-3 text-[14px] font-semibold disabled:opacity-35 ${slot === s ? 'bg-[#6A2A8C] text-white' : 'bg-[#F6F2F9] text-[#1E1529]'}`}
                        >
                            {s}
                        </button>
                    );
                })}
            </div>

            <p className="mb-2 mt-4 text-[14.5px] font-semibold text-[#2E2238]">Reason <span className="font-normal text-gray-400">(shared with customer)</span></p>
            <input
                value={reason}
                maxLength={200}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Customer asked for evening"
                className={inputClass}
            />
        </Sheet>
    );
};

export default RescheduleSheet;
