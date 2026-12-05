import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { CalendarDays, CheckCircle2, ChevronDown, Crown, MapPin, Phone, Ruler } from 'lucide-react';
import api from '../../../utils/api';
import { isHeadingField } from '../../../utils/measurementFields';
import { Card, EmptyState, Loading, PageHeader, Pill, PrimaryButton, Screen, SegmentTabs } from '../components/ui';
import { apiError, formatDate, isCancelError } from '../../customer/utils/bridal';

const VisitCard = ({ visit, onSaved }) => {
    const [open, setOpen] = useState(false);
    const [values, setValues] = useState(() => Object.fromEntries(visit.items.map((i) => [i._id, { ...(i.measurements || {}) }])));
    const [saving, setSaving] = useState(false);
    const done = visit.visit?.status === 'completed';
    const addr = visit.address || {};
    const fullAddress = [addr.street, addr.city, addr.state, addr.zipCode].filter(Boolean).join(', ');

    const setVal = (itemId, key, v) => setValues((s) => ({ ...s, [itemId]: { ...s[itemId], [key]: v.replace(/[^0-9.]/g, '').slice(0, 6) } }));

    const submit = async () => {
        for (const it of visit.items) {
            const miss = (it.measurementFields || []).find((f) => !isHeadingField(f) && f.isRequired !== false && !String(values[it._id]?.[f.key] ?? '').trim());
            if (miss) return toast.error(`${it.outfitName}: enter ${miss.label}`);
        }
        setSaving(true);
        try {
            await api.post(`/bridal/partner/executive/visits/${visit._id}/measurements`, {
                items: visit.items.map((it) => ({ itemId: it._id, measurements: values[it._id] })),
            });
            toast.success('Measurements submitted');
            setOpen(false);
            onSaved();
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Could not submit measurements'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card className="p-3.5">
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <p className="truncate text-[16.5px] font-bold">{visit.customer?.name || 'Customer'}</p>
                    <p className="text-[13px] text-gray-500">{visit.bookingId} · {visit.items.length} outfit{visit.items.length > 1 ? 's' : ''}</p>
                </div>
                {done ? <Pill tone="green">Done</Pill> : <Pill>{visit.visit?.timeSlot}</Pill>}
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-[14px] text-[#4B3A57]"><CalendarDays size={14} className="text-[#6A2A8C]" /> {formatDate(visit.visit?.date)}, {visit.visit?.timeSlot}</p>
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}`} target="_blank" rel="noreferrer" className="mt-1 flex items-start gap-1.5 text-[14px] text-[#4B3A57]">
                <MapPin size={14} className="mt-0.5 shrink-0 text-[#6A2A8C]" /> <span>{fullAddress}</span>
            </a>
            {visit.notes && <p className="mt-2 rounded-xl bg-[#F6F2F9] p-2.5 text-[13px] text-[#4B3A57]">Note: {visit.notes}</p>}

            <div className="mt-3 flex gap-2">
                {visit.customer?.phone && (
                    <a href={`tel:${visit.customer.phone}`} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#F3E9F9] py-2.5 text-[14px] font-semibold text-[#6A2A8C]"><Phone size={15} /> Call</a>
                )}
                {(visit.editable || !done) && (
                    <button type="button" onClick={() => setOpen((o) => !o)} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#6A2A8C] py-2.5 text-[14px] font-semibold text-white">
                        <Ruler size={15} /> {done ? 'Edit Measurements' : 'Take Measurements'} <ChevronDown size={15} className={open ? 'rotate-180' : ''} />
                    </button>
                )}
            </div>
            {done && !visit.editable && <p className="mt-2 flex items-center gap-1.5 text-[13px] font-semibold text-emerald-600"><CheckCircle2 size={14} /> Submitted — stitching has started.</p>}

            {open && (
                <div className="mt-4 space-y-4">
                    {visit.items.map((it) => (
                        <div key={it._id}>
                            <p className="mb-2 text-[15px] font-bold">{it.outfitName}{it.quantity > 1 ? ` × ${it.quantity}` : ''}</p>
                            <div className="grid grid-cols-2 gap-2.5">
                                {(it.measurementFields || []).map((f) => (isHeadingField(f) ? (
                                    <p key={f.key} className="col-span-2 pt-1 text-[12.5px] font-bold uppercase tracking-wide text-[#6A2A8C]">{f.label}</p>
                                ) : (
                                    <label key={f.key} className="block">
                                        <span className="mb-1 block truncate text-[12.5px] font-semibold text-gray-600">{f.label}{f.isRequired !== false && <span className="text-rose-500"> *</span>}</span>
                                        <input
                                            inputMode="decimal"
                                            value={values[it._id]?.[f.key] ?? ''}
                                            placeholder={f.placeholder || 'inches'}
                                            onChange={(e) => setVal(it._id, f.key, e.target.value)}
                                            className="h-11 w-full rounded-xl bg-[#F6F2F9] px-3 text-[15px] font-semibold outline-none focus:ring-2 focus:ring-[#6A2A8C]"
                                        />
                                    </label>
                                )))}
                            </div>
                        </div>
                    ))}
                    <p className="text-[12.5px] text-gray-400">All measurements in inches.</p>
                    <PrimaryButton onClick={submit} loading={saving}>Submit Measurements</PrimaryButton>
                </div>
            )}
        </Card>
    );
};

const BridalVisits = () => {
    const [visits, setVisits] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [tab, setTab] = useState('upcoming');

    const load = useCallback(async () => {
        try {
            const res = await api.get('/bridal/partner/executive/visits');
            setVisits(res.data?.data || []);
        } catch (e) {
            if (!isCancelError(e)) toast.error(apiError(e, 'Could not load visits'));
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const upcoming = visits.filter((v) => v.visit?.status !== 'completed');
    const done = visits.filter((v) => v.visit?.status === 'completed');
    const list = tab === 'upcoming' ? upcoming : done;

    return (
        <Screen>
            <PageHeader title="Bridal Home Visits" backTo="/executive/dashboard" />
            <div className="space-y-3 px-4 md:px-0">
                <SegmentTabs tabs={[{ id: 'upcoming', label: `Upcoming (${upcoming.length})` }, { id: 'done', label: `Done (${done.length})` }]} value={tab} onChange={setTab} />
                {isLoading ? <Loading /> : list.length === 0 ? (
                    <EmptyState icon={Crown} title={tab === 'upcoming' ? 'No bridal visits' : 'Nothing completed yet'} subtitle="Bridal visits assigned by admin show up here." />
                ) : list.map((v) => <VisitCard key={v._id} visit={v} onSaved={load} />)}
            </div>
        </Screen>
    );
};

export default BridalVisits;
