import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CalendarDays, MapPin, Ruler } from 'lucide-react';
import api from '../../../shared/utils/api';
import { buildMeasurementDisplayRows } from '../../../utils/measurementFields';
import { Avatar, Card, EmptyState, Loading, OutlineButton, PageHeader, Pill, Screen } from '../components/ui';
import JobTypePill from '../components/JobTypePill';
import { formatDate, formatFullAddress, imageUrl, money, statusMeta } from '../utils/format';

const stamp = (at) => `${formatDate(at)}, ${new Date(at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`;

const RecordCard = ({ record, unit }) => {
    const rows = buildMeasurementDisplayRows(record.measurements, record.measurementLayout);
    return (
        <Card className="p-3.5">
            <h3 className="text-[15.5px] font-bold">{record.title}{record.quantity > 1 ? ` × ${record.quantity}` : ''}</h3>
            {record.reference && <p className="text-[13px] text-gray-500">#{record.reference}</p>}
            {rows.length === 0 ? (
                <p className="mt-1 text-[13.5px] text-gray-500">No values recorded.</p>
            ) : (
                <div className="mt-1 divide-y divide-[#F3ECF7]">
                    {rows.map((row, i) => (row.type === 'heading' ? (
                        <p key={`h${i}`} className="pb-1.5 pt-3 text-[12.5px] font-bold uppercase tracking-wide text-[#6A2A8C]">{row.label}</p>
                    ) : (
                        <div key={row.key} className="flex justify-between gap-3 py-2 text-[14.5px]">
                            <span className="text-gray-600">{row.label}</span>
                            <span className="font-semibold">{row.value} {unit}</span>
                        </div>
                    )))}
                </div>
            )}
            {record.notes && <p className="mt-2 rounded-xl bg-[#F6F2F9] p-2.5 text-[13.5px] text-[#4B3A57]">{record.notes}</p>}
        </Card>
    );
};

/** Full record of a finished job — same screen for every request type */
const HistoryDetail = () => {
    const { type, id } = useParams();
    const navigate = useNavigate();
    const [job, setJob] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        let alive = true;
        api.get(`/measurement-executive/history/${type}/${id}`)
            .then((res) => { if (alive) setJob(res.data.data); })
            .catch((e) => { if (alive) setError(e.response?.data?.message || 'Could not load this record'); });
        return () => { alive = false; };
    }, [type, id]);

    const header = <PageHeader title="Visit Record" backTo="/executive/history" />;
    if (error) return <Screen>{header}<div className="px-4"><EmptyState icon={Ruler} title={error} /></div></Screen>;
    if (!job) return <Screen>{header}<Loading label="Loading record…" /></Screen>;

    const meta = statusMeta(job.status);
    const unit = job.unit === 'cm' ? 'cm' : 'in';
    const cashCollected = job.status === 'completed' && job.visitCharge > 0 && ['cash', 'upi'].includes(job.visitChargeMethod);

    return (
        <Screen>
            {header}
            <div className="space-y-3 px-4">
                <Card className="p-3.5">
                    <div className="flex items-center justify-between gap-2">
                        <JobTypePill type={job.jobType} />
                        <Pill tone={meta.tone}>{meta.label}</Pill>
                    </div>
                    <div className="mt-3 flex items-center gap-3">
                        <Avatar src={imageUrl(job.customer?.profileImage)} name={job.customer?.name} size={44} />
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-[17px] font-bold leading-tight">{job.customer?.name}</p>
                            <p className="mt-0.5 text-[14px] text-gray-500">#{job.reference}</p>
                        </div>
                    </div>
                    <p className="mt-3 flex gap-2 text-[14px] text-[#4B3A57]"><MapPin size={15} className="mt-0.5 shrink-0 text-[#6A2A8C]" /> {formatFullAddress(job.customerAddress)}</p>
                    <p className="mt-1.5 flex gap-2 text-[14px] text-[#4B3A57]"><CalendarDays size={15} className="mt-0.5 shrink-0 text-[#6A2A8C]" /> {meta.label} on {formatDate(job.closedAt)}</p>
                    {job.earning > 0 && <p className="mt-2 text-[14.5px] font-semibold text-emerald-600">You earned {money(job.earning)}</p>}
                    {cashCollected && <p className="mt-2 text-[14.5px] font-semibold text-emerald-600">You collected {money(job.visitCharge)} by {job.visitChargeMethod.toUpperCase()}</p>}
                    {job.closeReason && <p className="mt-2 text-[14px] text-rose-600">{job.closeReason}</p>}
                </Card>

                {job.orders?.length > 0 && (
                    <Card className="p-3.5">
                        <h3 className="text-[15.5px] font-bold">Orders placed ({job.orders.length})</h3>
                        <div className="mt-1 divide-y divide-[#F3ECF7]">
                            {job.orders.map((o) => (
                                <div key={o.reference} className="flex items-center justify-between gap-3 py-2 text-[14.5px]">
                                    <span className="min-w-0">
                                        <span className="block truncate font-semibold">{o.title}</span>
                                        <span className="block text-[13px] text-gray-500">#{o.reference}</span>
                                    </span>
                                    {o.amount > 0 && <span className="font-semibold">{money(o.amount)}</span>}
                                </div>
                            ))}
                        </div>
                    </Card>
                )}

                <h2 className="pt-1 text-[16.5px] font-bold">Measurements taken</h2>
                {job.records.length === 0
                    ? <Card className="p-3.5 text-[14px] text-gray-500">No measurements were recorded in this visit.</Card>
                    : job.records.map((r, i) => <RecordCard key={i} record={r} unit={unit} />)}

                {job.editable && (
                    <OutlineButton icon={Ruler} onClick={() => navigate(`/executive/bridal-visits/${job._id}`)}>Edit Measurements</OutlineButton>
                )}

                {job.photos?.length > 0 && (
                    <Card className="p-3.5">
                        <h3 className="mb-2 text-[15.5px] font-bold">Photos</h3>
                        <div className="grid grid-cols-3 gap-2">
                            {job.photos.map((p) => (
                                <a key={p} href={imageUrl(p)} target="_blank" rel="noreferrer"><img src={imageUrl(p)} alt="Reference" className="aspect-square w-full rounded-xl object-cover" /></a>
                            ))}
                        </div>
                    </Card>
                )}

                {job.notes && (
                    <Card className="p-3.5">
                        <h3 className="mb-1 text-[15.5px] font-bold">Notes</h3>
                        <p className="whitespace-pre-line text-[14.5px] text-gray-600">{job.notes}</p>
                    </Card>
                )}

                {job.timeline?.length > 0 && (
                    <Card className="p-3.5">
                        <h3 className="mb-2 text-[15.5px] font-bold">Timeline</h3>
                        <ul className="space-y-3">
                            {job.timeline.map((t, i) => (
                                <li key={i} className="flex gap-3">
                                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#6A2A8C]" />
                                    <span>
                                        <span className="block text-[14.5px] font-medium">{t.label}</span>
                                        <span className="block text-[13px] text-gray-500">{stamp(t.at)}</span>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </Card>
                )}
            </div>
        </Screen>
    );
};

export default HistoryDetail;
