import React, { useState } from 'react';
import { Minus, Plus, BookOpen, Save } from 'lucide-react';
import { Card, Avatar, Pill, PrimaryButton, SegmentTabs } from '../ui';
import ReferenceImages from '../measurement-sheet/ReferenceImages';
import { orderNo, refLabel, imageUrl, serviceLabel } from '../../utils/format';

const STEP = 0.5;

const round1 = (n) => Math.round(n * 10) / 10;

/** "−  [ 14.0 in ]  +" row from the mockup; the value box stays typeable */
export const StepperRow = ({ label, value, unit = 'in', onChange }) => {
    const num = parseFloat(value);
    const bump = (delta) => {
        const base = Number.isFinite(num) ? num : 0;
        onChange(String(Math.max(0, round1(base + delta)).toFixed(1)));
    };
    return (
        <div className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0 flex-1 truncate text-[13.5px] text-[#1E1529]">{label}</span>
            <div className="flex shrink-0 items-center gap-1.5">
                <button
                    type="button"
                    onClick={() => bump(-STEP)}
                    aria-label={`Decrease ${label}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#1E1529] ring-1 ring-[#E6DAEE] hover:bg-[#F5EEF9]"
                >
                    <Minus size={15} strokeWidth={2.4} />
                </button>
                <label className="flex h-8 w-[86px] items-center justify-center gap-1 rounded-lg px-2 ring-1 ring-[#E6DAEE] focus-within:ring-2 focus-within:ring-[#6A2A8C]/40">
                    <input
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        min="0"
                        value={value ?? ''}
                        placeholder="0.0"
                        onChange={(e) => onChange(e.target.value)}
                        aria-label={label}
                        className="w-11 bg-transparent text-right text-[13.5px] font-semibold outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                    <span className="text-[12px] text-gray-500">{unit}</span>
                </label>
                <button
                    type="button"
                    onClick={() => bump(STEP)}
                    aria-label={`Increase ${label}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6A2A8C] ring-1 ring-[#E6DAEE] hover:bg-[#F5EEF9]"
                >
                    <Plus size={15} strokeWidth={2.4} />
                </button>
            </div>
        </div>
    );
};

const TakeMeasurements = ({
    request, items, activeItemId, onSelectItem, onAddItem, heading, fields, customFields, values, onChange,
    onAddCustom, notes, onNotesChange, referenceImages, onAddPhotos, onRemovePhoto,
    onSaveDraft, onSubmit, submitting, onOpenGuide,
}) => {
    const [tab, setTab] = useState('standard');
    const service = serviceLabel(request.order);

    return (
        <div className="space-y-3 px-4">
            {/* Customer */}
            <Card className="flex items-center gap-3 p-3.5">
                <Avatar src={imageUrl(request.customer?.profileImage)} name={request.customer?.name} size={44} />
                <div className="min-w-0 flex-1">
                    <p className="truncate text-[15.5px] font-bold leading-tight">{request.customer?.name || 'Customer'}</p>
                    <p className="mt-0.5 text-[12.5px] text-gray-500">{refLabel(request)}</p>
                    {service && <Pill className="mt-1.5">{service}</Pill>}
                </div>
            </Card>

            {/* Garments (only when the order has more than one) */}
            {items.length > 1 && (
                <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
                    {items.map((it) => (
                        <button
                            key={it.id}
                            type="button"
                            onClick={() => onSelectItem(it.id)}
                            className={`shrink-0 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold ${it.id === activeItemId ? 'bg-[#6A2A8C] text-white' : 'bg-white text-[#4B3A57] ring-1 ring-[#E6DAEE]'}`}
                        >
                            {it.name}
                        </button>
                    ))}
                </div>
            )}

            <SegmentTabs
                tabs={[{ id: 'standard', label: 'Standard' }, { id: 'custom', label: 'Custom' }, { id: 'notes', label: 'Notes' }]}
                value={tab}
                onChange={setTab}
            />

            {tab === 'standard' && (
                <Card className="px-3.5 pb-1.5 pt-3">
                    <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[14px] font-bold">{heading}</h3>
                        <button type="button" onClick={onOpenGuide} className="flex items-center gap-1 text-[12px] font-semibold text-[#6A2A8C]">
                            <BookOpen size={14} /> Guide
                        </button>
                    </div>
                    <div className="mt-1 divide-y divide-[#F3ECF7]">
                        {fields.map((f) => (
                            <StepperRow key={f.key} label={f.label} value={values[f.key]} onChange={(v) => onChange(f.key, v)} />
                        ))}
                    </div>
                </Card>
            )}

            {tab === 'custom' && (
                <Card className="px-3.5 pb-3.5 pt-3">
                    <h3 className="text-[14px] font-bold">Custom Measurements</h3>
                    <p className="mt-0.5 text-[12px] text-gray-500">Extra points this customer asked for.</p>
                    {customFields.length > 0 ? (
                        <div className="mt-1 divide-y divide-[#F3ECF7]">
                            {customFields.map((f) => (
                                <StepperRow key={f.key} label={f.label} unit={f.unit || 'in'} value={values[f.key]} onChange={(v) => onChange(f.key, v)} />
                            ))}
                        </div>
                    ) : (
                        <p className="mt-3 rounded-xl bg-[#F5EEF9] px-3 py-3 text-center text-[12px] text-[#4B3A57]">No custom measurements yet.</p>
                    )}
                    <div className="mt-3 grid grid-cols-2 gap-2">
                        <button type="button" onClick={onAddCustom} className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#C9A8DD] py-2.5 text-[12.5px] font-semibold text-[#6A2A8C] hover:bg-[#F5EEF9]">
                            <Plus size={15} /> Add Measurement
                        </button>
                        <button type="button" onClick={onAddItem} className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#C9A8DD] py-2.5 text-[12.5px] font-semibold text-[#6A2A8C] hover:bg-[#F5EEF9]">
                            <Plus size={15} /> Add Garment
                        </button>
                    </div>
                </Card>
            )}

            {tab === 'notes' && (
                <Card className="space-y-4 p-3.5">
                    <div>
                        <h3 className="mb-2 text-[14px] font-bold">Notes <span className="font-normal text-gray-400">(optional)</span></h3>
                        <div className="relative">
                            <textarea
                                rows={4}
                                maxLength={200}
                                value={notes}
                                onChange={(e) => onNotesChange(e.target.value)}
                                placeholder="Fitting, style or customer preferences…"
                                className="w-full resize-none rounded-xl border border-[#E6DAEE] p-3 text-[13px] outline-none focus:border-[#6A2A8C] focus:ring-2 focus:ring-[#6A2A8C]/15"
                            />
                            <span className="absolute bottom-2 right-3 text-[10.5px] text-gray-400">{notes.length}/200</span>
                        </div>
                    </div>
                    <ReferenceImages images={referenceImages} onAddPhotos={onAddPhotos} onRemovePhoto={onRemovePhoto} />
                </Card>
            )}

            <div className="space-y-2 pt-1">
                <PrimaryButton onClick={onSubmit} loading={submitting}>Save &amp; Next</PrimaryButton>
                <button type="button" onClick={onSaveDraft} className="flex w-full items-center justify-center gap-1.5 py-2 text-[12.5px] font-semibold text-[#6A2A8C]">
                    <Save size={14} /> Save draft
                </button>
            </div>
        </div>
    );
};

export default TakeMeasurements;
