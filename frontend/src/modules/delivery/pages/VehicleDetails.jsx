import React, { useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { Bike, ChevronDown } from 'lucide-react';
import deliveryService from '../services/deliveryService';
import DocumentRow from '../components/DocumentRow';
import { PageHeader, Card, Loading, PrimaryButton, Field, inputClass } from '../components/ui';

const VEHICLE_TYPES = [
    { value: 'bike', label: 'Two Wheeler (Bike)' },
    { value: 'scooter', label: 'Two Wheeler (Scooter)' },
    { value: 'cycle', label: 'Bicycle' },
    { value: 'car', label: 'Car' },
    { value: 'other', label: 'Other' },
];

/** Scooter illustration from the mockup */
const ScooterArt = () => (
    <svg viewBox="0 0 200 110" className="mx-auto h-28 w-52" aria-hidden="true">
        <ellipse cx="100" cy="100" rx="80" ry="7" fill="#EDE2F4" />
        <circle cx="48" cy="82" r="17" fill="#2E2238" /><circle cx="48" cy="82" r="7" fill="#C9B8D6" />
        <circle cx="152" cy="82" r="17" fill="#2E2238" /><circle cx="152" cy="82" r="7" fill="#C9B8D6" />
        <path d="M44 70c8-22 34-24 52-18l30 2 20-30h10l-14 34c10 2 18 10 20 20H66c-6-6-14-9-22-8z" fill="#8E44B5" />
        <path d="M60 52h40l-6 12H58z" fill="#6A2A8C" />
        <rect x="140" y="16" width="22" height="6" rx="3" fill="#2E2238" />
        <rect x="24" y="44" width="34" height="22" rx="4" fill="#F2B84B" />
    </svg>
);

const VehicleDetails = () => {
    const [profile, setProfile] = useState(null);
    const [form, setForm] = useState({ vehicleType: 'bike', vehicleNumber: '', vehicleModel: '' });
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        deliveryService.getProfile()
            .then((res) => {
                const d = res.data || {};
                setProfile(d);
                setForm({ vehicleType: d.vehicleType || 'bike', vehicleNumber: d.vehicleNumber || '', vehicleModel: d.vehicleModel || '' });
            })
            .catch(() => setProfile({}));
    }, []);

    if (!profile) return <Loading label="Loading vehicle…" />;

    const save = async () => {
        if (!form.vehicleNumber.trim()) return toast.error('Enter the registration number');
        setSaving(true);
        try {
            const res = await deliveryService.updateProfile({
                vehicleType: form.vehicleType,
                vehicleNumber: form.vehicleNumber.trim(),
                vehicleModel: form.vehicleModel.trim(),
            });
            setProfile(res.data || profile);
            toast.success('Vehicle details saved');
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to save');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="min-h-[100dvh] bg-gradient-to-b from-[#FBF7FD] to-white pb-10">
            <PageHeader title="Vehicle Details" />
            <div className="space-y-4 px-4">
                <ScooterArt />
                <Card className="space-y-4 p-4">
                    <Field label="Vehicle type">
                        <div className="relative">
                            <select value={form.vehicleType} onChange={(e) => setForm({ ...form, vehicleType: e.target.value })} className={`${inputClass} appearance-none pr-10`}>
                                {VEHICLE_TYPES.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
                            </select>
                            <ChevronDown size={17} className="pointer-events-none absolute right-4 top-4 text-gray-500" />
                        </div>
                    </Field>
                    <Field label="Registration no.">
                        <input value={form.vehicleNumber} onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value.toUpperCase() })} placeholder="e.g. JK01AB1234" className={`${inputClass} uppercase tracking-wider`} />
                    </Field>
                    <Field label="Vehicle model" optional>
                        <input value={form.vehicleModel} onChange={(e) => setForm({ ...form, vehicleModel: e.target.value })} placeholder="e.g. Honda Activa 6G" className={inputClass} />
                    </Field>
                </Card>

                <div>
                    <h3 className="mb-2 flex items-center gap-2 text-[14px] font-bold"><Bike size={16} className="text-[#6A2A8C]" /> Upload Documents</h3>
                    <Card className="divide-y divide-[#F3ECF7] overflow-hidden">
                        {['rc', 'insurance', 'pollution'].map((t) => (
                            <DocumentRow key={t} type={t} documents={profile.documents || []} onUploaded={(docs) => setProfile((p) => ({ ...p, documents: docs }))} />
                        ))}
                    </Card>
                </div>

                <PrimaryButton onClick={save} loading={saving}>Save Details</PrimaryButton>
            </div>
        </div>
    );
};

export default VehicleDetails;
