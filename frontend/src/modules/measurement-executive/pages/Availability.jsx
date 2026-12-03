import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, ChevronDown, MapPin, LocateFixed, Loader2 } from 'lucide-react';
import useMeasurementStore from '../store/measurementExecutiveStore';
import useUnifiedLocation from '../../../shared/hooks/useUnifiedLocation';
import { PageHeader, Screen, Card, PrimaryButton, Loading } from '../components/ui';

const DAYS = [
    { id: 'mon', label: 'Mon' }, { id: 'tue', label: 'Tue' }, { id: 'wed', label: 'Wed' }, { id: 'thu', label: 'Thu' },
    { id: 'fri', label: 'Fri' }, { id: 'sat', label: 'Sat' }, { id: 'sun', label: 'Sun' },
];

// 06:00 → 22:00 every 30 minutes
const TIME_OPTIONS = Array.from({ length: 33 }, (_, i) => {
    const mins = 6 * 60 + i * 30;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    const value = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    const label = `${String(((h + 11) % 12) + 1).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
    return { value, label };
});

const RADIUS_OPTIONS = [3, 5, 10, 15, 20, 25, 30, 40, 50];

const Toggle = ({ checked, onChange, disabled }) => (
    <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${checked ? 'bg-[#22A55A]' : 'bg-gray-300'}`}
    >
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-6' : 'left-1'}`} />
    </button>
);

const Select = ({ value, onChange, options, label }) => (
    <label className="relative block">
        <span className="mb-1.5 block text-[13.5px] text-gray-500">{label}</span>
        <select
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="w-full appearance-none rounded-xl bg-white px-3.5 py-3 pr-9 text-[15.5px] font-medium outline-none ring-1 ring-[#E6DAEE] focus:ring-2 focus:ring-[#6A2A8C]/40"
        >
            {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <ChevronDown size={17} className="pointer-events-none absolute bottom-3.5 right-3 text-gray-500" />
    </label>
);

const Availability = () => {
    const { profile, fetchDashboard, toggleAvailability, updateProfile, updateLocation } = useMeasurementStore();
    const { detectLocation } = useUnifiedLocation({ fetchAddress: false });

    const [days, setDays] = useState([]);
    const [from, setFrom] = useState('09:00');
    const [to, setTo] = useState('18:00');
    const [radius, setRadius] = useState(10);
    const [saving, setSaving] = useState(false);
    const [toggling, setToggling] = useState(false);
    const [locating, setLocating] = useState(false);

    useEffect(() => { if (!profile) fetchDashboard(); }, [profile, fetchDashboard]);

    useEffect(() => {
        if (!profile) return;
        setDays(profile.workingDays?.length ? profile.workingDays : ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
        setFrom(profile.workingHours?.from || '09:00');
        setTo(profile.workingHours?.to || '18:00');
        setRadius(profile.serviceRadius || 10);
    }, [profile]);

    if (!profile) return <Loading label="Loading availability…" />;

    const isOnline = profile.availabilityStatus === 'online';

    const refreshLocation = async () => {
        const data = await detectLocation();
        if (data?.latitude && data?.longitude) await updateLocation([data.longitude, data.latitude]);
    };

    const handleToggle = async (next) => {
        setToggling(true);
        try {
            if (next) {
                // Fresh location so nearby requests reach you
                try { await refreshLocation(); } catch { /* location is optional here */ }
            }
            await toggleAvailability(next ? 'online' : 'offline');
            toast.success(next ? 'You are available for visits' : 'You are now offline');
        } catch {
            toast.error('Failed to update availability');
        } finally {
            setToggling(false);
        }
    };

    const handleLocate = async () => {
        setLocating(true);
        try {
            await refreshLocation();
            await fetchDashboard();
            toast.success('Location updated');
        } catch {
            toast.error('Could not get your location');
        } finally {
            setLocating(false);
        }
    };

    const handleSave = async () => {
        if (days.length === 0) return toast.error('Pick at least one working day');
        if (from >= to) return toast.error("'From' time must be before 'To' time");
        setSaving(true);
        try {
            await updateProfile({ workingDays: days, workingHours: { from, to }, serviceRadius: Number(radius) });
            toast.success('Availability saved');
        } catch (error) {
            toast.error(error?.response?.data?.message || 'Failed to save');
        } finally {
            setSaving(false);
        }
    };

    const toggleDay = (id) => setDays((d) => (d.includes(id) ? d.filter((x) => x !== id) : [...d, id]));

    return (
        <Screen>
            <PageHeader title="Working Availability" backTo="/executive/profile" />
            <div className="space-y-4 px-4">
                <Card className="flex items-center justify-between px-4 py-3.5">
                    <div>
                        <p className="text-[16px] font-semibold">I am Available</p>
                        <p className="text-[13px] text-gray-500">{isOnline ? 'You are receiving new visit requests' : 'Turn on to receive visit requests'}</p>
                    </div>
                    {toggling ? <Loader2 size={22} className="animate-spin text-[#6A2A8C]" /> : <Toggle checked={isOnline} onChange={handleToggle} />}
                </Card>

                <div>
                    <h3 className="mb-2 text-[15.5px] font-bold">Working Days</h3>
                    <div className="grid grid-cols-7 gap-1.5">
                        {DAYS.map((d) => {
                            const on = days.includes(d.id);
                            return (
                                <button key={d.id} type="button" onClick={() => toggleDay(d.id)} aria-pressed={on} className="flex flex-col items-center gap-1.5">
                                    <span className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${on ? 'bg-[#6A2A8C] text-white' : 'bg-white ring-1 ring-[#D9C4E6]'}`}>
                                        {on && <Check size={17} strokeWidth={3} />}
                                    </span>
                                    <span className="text-[13px] text-[#4B3A57]">{d.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div>
                    <h3 className="mb-2 text-[15.5px] font-bold">Working Hours</h3>
                    <div className="grid grid-cols-2 gap-3">
                        <Select label="From" value={from} onChange={setFrom} options={TIME_OPTIONS} />
                        <Select label="To" value={to} onChange={setTo} options={TIME_OPTIONS} />
                    </div>
                </div>

                <div>
                    <h3 className="mb-2 text-[15.5px] font-bold">Service Area</h3>
                    <Card className="space-y-3 p-3.5">
                        <div className="flex items-start gap-2.5">
                            <MapPin size={17} className="mt-0.5 shrink-0 text-[#6A2A8C]" />
                            <p className="min-w-0 flex-1 text-[14.5px] text-[#4B3A57]">{profile.address || 'Location not set yet'}</p>
                            <button
                                type="button"
                                onClick={handleLocate}
                                disabled={locating}
                                aria-label="Use my current location"
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F5EEF9] text-[#6A2A8C] disabled:opacity-60"
                            >
                                {locating ? <Loader2 size={15} className="animate-spin" /> : <LocateFixed size={16} />}
                            </button>
                        </div>
                        <Select
                            label="Visit customers within"
                            value={radius}
                            onChange={setRadius}
                            options={[...new Set([...RADIUS_OPTIONS, Number(radius)])]
                                .sort((a, b) => a - b)
                                .map((r) => ({ value: r, label: `${r} km` }))}
                        />
                    </Card>
                </div>

                <PrimaryButton onClick={handleSave} loading={saving}>Save Changes</PrimaryButton>
            </div>
        </Screen>
    );
};

export default Availability;
