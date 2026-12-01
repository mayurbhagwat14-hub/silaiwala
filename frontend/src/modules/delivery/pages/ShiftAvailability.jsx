import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { Check, ChevronDown, Clock } from 'lucide-react';
import deliveryService from '../services/deliveryService';
import { PageHeader, Card, PrimaryButton, Loading, Toggle } from '../components/ui';

const DAYS = [
    { id: 'mon', label: 'Mon' }, { id: 'tue', label: 'Tue' }, { id: 'wed', label: 'Wed' }, { id: 'thu', label: 'Thu' },
    { id: 'fri', label: 'Fri' }, { id: 'sat', label: 'Sat' }, { id: 'sun', label: 'Sun' },
];

// 06:00 → 23:00 every 30 minutes
const TIMES = Array.from({ length: 35 }, (_, i) => {
    const mins = 6 * 60 + i * 30;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    const value = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    const label = `${String(((h + 11) % 12) + 1).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
    return { value, label };
});
const timeLabel = (v) => TIMES.find((t) => t.value === v)?.label || v;

const TimeSelect = ({ label, value, onChange }) => (
    <label className="relative block">
        <span className="mb-1.5 block text-[12px] text-gray-500">{label}</span>
        <select
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="h-[50px] w-full appearance-none rounded-2xl bg-[#F6F2F9] px-4 pr-9 text-[15px] font-medium outline-none focus:ring-4 focus:ring-[#6A2A8C]/10"
        >
            {TIMES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <ChevronDown size={17} className="pointer-events-none absolute bottom-4 right-3 text-gray-500" />
    </label>
);

const ShiftAvailability = () => {
    const { isOnline, toggleAvailability } = useOutletContext() || {};
    const [loaded, setLoaded] = useState(false);
    const [days, setDays] = useState([]);
    const [from, setFrom] = useState('10:00');
    const [to, setTo] = useState('19:00');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        deliveryService.getProfile()
            .then((res) => {
                const shift = res.data?.shift || {};
                setDays(shift.workingDays?.length ? shift.workingDays : ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
                setFrom(shift.from || '10:00');
                setTo(shift.to || '19:00');
            })
            .catch(() => setDays(['mon', 'tue', 'wed', 'thu', 'fri', 'sat']))
            .finally(() => setLoaded(true));
    }, []);

    if (!loaded) return <Loading label="Loading shift…" />;

    const toggleDay = (id) => setDays((d) => (d.includes(id) ? d.filter((x) => x !== id) : [...d, id]));

    const save = async () => {
        if (days.length === 0) return toast.error('Pick at least one working day');
        if (from >= to) return toast.error("'From' time must be before 'To' time");
        setSaving(true);
        try {
            await deliveryService.updateProfile({ shift: { workingDays: days, from, to } });
            toast.success('Shift saved');
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to save');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="min-h-[100dvh] bg-gradient-to-b from-[#FBF7FD] to-white pb-10">
            <PageHeader title="Shift & Availability" />
            <div className="space-y-5 px-4">
                <Card className="flex items-center justify-between px-4 py-3.5">
                    <div>
                        <p className="text-[14.5px] font-semibold">Online Status</p>
                        <p className="text-[12px] text-gray-500">{isOnline ? 'You are receiving delivery requests' : 'Turn on to receive requests'}</p>
                    </div>
                    <Toggle checked={Boolean(isOnline)} onChange={() => toggleAvailability?.()} label="Online status" />
                </Card>

                <div>
                    <h3 className="mb-2 flex items-center gap-2 text-[14px] font-bold"><Clock size={16} className="text-[#6A2A8C]" /> Working Hours</h3>
                    <div className="grid grid-cols-2 gap-3">
                        <TimeSelect label="From" value={from} onChange={setFrom} />
                        <TimeSelect label="To" value={to} onChange={setTo} />
                    </div>
                    <p className="mt-2 text-[12px] text-gray-500">{timeLabel(from)} – {timeLabel(to)}</p>
                </div>

                <div>
                    <h3 className="mb-2 text-[14px] font-bold">Available Days</h3>
                    <Card className="grid grid-cols-2 gap-x-4 gap-y-1 p-3">
                        {DAYS.map((d) => {
                            const on = days.includes(d.id);
                            return (
                                <button key={d.id} type="button" onClick={() => toggleDay(d.id)} aria-pressed={on} className="flex items-center gap-2.5 rounded-lg px-1.5 py-2 text-left">
                                    <span className={`flex h-6 w-6 items-center justify-center rounded-md ${on ? 'bg-[#6A2A8C] text-white' : 'ring-2 ring-[#D9C4E6]'}`}>
                                        {on && <Check size={15} strokeWidth={3} />}
                                    </span>
                                    <span className="text-[14px]">{d.label}</span>
                                </button>
                            );
                        })}
                    </Card>
                </div>

                <PrimaryButton onClick={save} loading={saving}>Save Changes</PrimaryButton>
            </div>
        </div>
    );
};

export default ShiftAvailability;
