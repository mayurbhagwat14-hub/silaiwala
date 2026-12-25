import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { io } from 'socket.io-client';
import { MoreVertical, HelpCircle, AlertTriangle } from 'lucide-react';
import useMeasurementStore from '../store/measurementExecutiveStore';
import api from '../../../shared/utils/api';
import { SOCKET_URL } from '../../../config/constants';
import { openAdminWhatsApp } from '../../../utils/whatsapp';
import { PageHeader, Screen, Loading } from '../components/ui';
import VisitDetails from '../components/visit/VisitDetails';
import TakeMeasurements from '../components/visit/TakeMeasurements';
import VerifyCustomer from '../components/visit/VerifyCustomer';
import MeasurementCompleted from '../components/visit/MeasurementCompleted';
import RescheduleSheet from '../components/visit/RescheduleSheet';
import CustomMeasurementModal from '../components/measurement-sheet/CustomMeasurementModal';
import AddItemModal from '../components/measurement-sheet/AddItemModal';
import ExecutiveMeasurementGuideModal from '../components/ExecutiveMeasurementGuideModal';
import { safeBack } from '../../../utils/navigation';

// Standard Kameez / top measurements
const STANDARD_KAMEEZ_FIELDS = [
    { key: 'shoulder', label: 'Shoulder' },
    { key: 'chest', label: 'Chest' },
    { key: 'bust', label: 'Bust' },
    { key: 'waist', label: 'Waist' },
    { key: 'hip', label: 'Hip' },
    { key: 'armhole', label: 'Armhole' },
    { key: 'sleeveLength', label: 'Sleeve Length' },
    { key: 'kameezLength', label: 'Kurti Length' },
    { key: 'neckWidth', label: 'Neck Width' },
    { key: 'neckDepth', label: 'Neck Depth' },
];

const STANDARD_BOTTOM_FIELDS = [
    { key: 'waist', label: 'Waist' },
    { key: 'hip', label: 'Hips' },
    { key: 'length', label: 'Full Length' },
    { key: 'inseam', label: 'Inseam' },
    { key: 'thigh', label: 'Thigh Width' },
    { key: 'bottom', label: 'Bottom Opening' },
];

const BOTTOM_RE = /pajama|pant|trouser|salwar|bottom|plazo|palazzo|skirt/i;

const standardFields = (item) =>
    item?.type === 'bottom' || BOTTOM_RE.test(item?.name || '') ? STANDARD_BOTTOM_FIELDS : STANDARD_KAMEEZ_FIELDS;

/** Only values that were really entered (blank and 0 are left out) */
const filledValues = (values = {}) => Object.fromEntries(Object.entries(values).filter(([, v]) => Number(v) > 0));

const STEP_TITLES = {
    visit: 'Tailor at Home',
    measure: 'Take Measurements',
    verify: 'Customer Verification',
    done: 'Measurement Completed',
};

/** Which screen a request should open on */
const stepForStatus = (req) => {
    if (!req) return 'visit';
    if (req.status === 'completed') return 'done';
    if (['measurements_uploaded', 'otp_sent', 'otp_verified'].includes(req.status)) return 'verify';
    if (req.status === 'accepted' && req.arrivedAt) return 'measure';
    return 'visit';
};

const collectReferenceImages = (data) => {
    const out = [];
    const add = (img) => { if (img && !out.includes(img)) out.push(img); };
    (data.order?.items || []).forEach((it) => {
        add(it.service?.image || it.product?.image || it.product?.images?.[0] || it.selectedFabric?.image || it.selectedFabric?.images?.[0] || it.image);
        (it.service?.images || []).forEach(add);
        (it.customDesignRef?.referenceImages || []).forEach(add);
    });
    (data.order?.exchangeDetails?.images || []).forEach(add);
    (data.report?.photos || []).forEach(add);
    return out;
};

const RequestDetail = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const {
        profile, fetchDashboard, getRequestDetail, acceptRequest, rejectRequest, generateOTP, verifyOTP,
        uploadMeasurements, completeMeasurement, markArrival, rescheduleRequest,
    } = useMeasurementStore();

    const [request, setRequest] = useState(null);
    const [loading, setLoading] = useState(true);
    const [step, setStep] = useState('visit');

    const [accepting, setAccepting] = useState(false);
    const [arriving, setArriving] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [verifying, setVerifying] = useState(false);
    const [completing, setCompleting] = useState(false);
    const [resendingOtp, setResendingOtp] = useState(false);
    const [rescheduling, setRescheduling] = useState(false);
    const [justCompleted, setJustCompleted] = useState(false);

    const [menuOpen, setMenuOpen] = useState(false);
    const [rescheduleOpen, setRescheduleOpen] = useState(false);
    const [customOpen, setCustomOpen] = useState(false);
    const [addItemOpen, setAddItemOpen] = useState(false);
    const [guideOpen, setGuideOpen] = useState(false);

    // Garments + their measurements
    const [items, setItems] = useState([{ id: 'item_0', name: 'Suit', type: 'top' }]);
    const [activeTabId, setActiveTabId] = useState('item_0');
    const [measurementsByItem, setMeasurementsByItem] = useState({});
    const [customFieldsByItem, setCustomFieldsByItem] = useState({});
    const [notes, setNotes] = useState('');
    const [referenceImages, setReferenceImages] = useState([]);

    const otpRequestedRef = useRef(false);

    const loadDetail = useCallback(async ({ syncStep = false } = {}) => {
        try {
            const data = await getRequestDetail(id);
            setRequest(data);
            if (syncStep) setStep(stepForStatus(data));

            if (data.order?.items?.length > 0) {
                const orderItems = data.order.items.map((it, idx) => {
                    const title = it.service?.title || it.service?.name || it.product?.name || `Item ${idx + 1}`;
                    const categoryName = it.service?.category?.name || title;
                    return {
                        id: `order_item_${idx}`,
                        name: title,
                        type: BOTTOM_RE.test(title) || BOTTOM_RE.test(categoryName) ? 'bottom' : 'top',
                    };
                });
                setItems((prev) => {
                    // keep garments the executive added by hand
                    const extra = prev.filter((p) => !p.id.startsWith('order_item_') && p.id !== 'item_0');
                    return [...orderItems, ...extra];
                });
                setActiveTabId((cur) => (cur === 'item_0' ? orderItems[0].id : cur));
            }

            setReferenceImages((prev) => {
                const fromOrder = collectReferenceImages(data);
                const local = prev.filter((p) => p instanceof File);
                return [...fromOrder, ...local];
            });
            if (data.report?.notes) setNotes(data.report.notes);
            return data;
        } catch (error) {
            if (error.name === 'CanceledError') return null;
            toast.error(error.response?.data?.message || 'Failed to load this visit');
            return null;
        } finally {
            setLoading(false);
        }
    }, [getRequestDetail, id]);

    // First load + restore local draft
    useEffect(() => {
        loadDetail({ syncStep: true });
        try {
            const saved = JSON.parse(localStorage.getItem(`sewzella_draft_${id}`) || 'null');
            if (saved?.measurementsByItem) setMeasurementsByItem(saved.measurementsByItem);
            if (saved?.customFieldsByItem) setCustomFieldsByItem(saved.customFieldsByItem);
            if (saved?.notes) setNotes(saved.notes);
        } catch { /* corrupt draft */ }
    }, [id, loadDetail]);

    // Executive position for the route on the map
    useEffect(() => {
        if (!profile) fetchDashboard();
    }, [profile, fetchDashboard]);

    // Live: customer confirmed on their phone
    const orderRef = request?.order?._id || request?.order;
    useEffect(() => {
        if (!orderRef) return undefined;
        const token = localStorage.getItem('executive_token') || localStorage.getItem('token');
        const socket = io(SOCKET_URL, { auth: { token }, transports: ['websocket', 'polling'] });
        socket.emit('join_order_room', orderRef);
        socket.on('measurement_otp_verified', () => {
            toast.success('Customer verified the measurements');
            loadDetail();
        });
        return () => socket.disconnect();
    }, [orderRef, loadDetail]);

    // Opening the verify screen with no OTP sent yet (e.g. OTP failed right after upload) → send one
    useEffect(() => {
        if (step === 'verify' && request?.status === 'measurements_uploaded' && !otpRequestedRef.current) {
            otpRequestedRef.current = true;
            generateOTP(id)
                .then(() => { toast.success('OTP sent to customer'); loadDetail(); })
                .catch((e) => toast.error(e.response?.data?.message || 'Could not send OTP — tap Resend'));
        }
    }, [step, request?.status, generateOTP, id, loadDetail]);

    // ── Actions ──
    const handleAccept = async () => {
        setAccepting(true);
        try {
            await acceptRequest(id);
            toast.success('Visit accepted');
            await loadDetail({ syncStep: true });
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to accept request');
        } finally {
            setAccepting(false);
        }
    };

    const handleMarkArrival = async () => {
        setArriving(true);
        try {
            await markArrival(id);
            toast.success('Arrival marked — customer notified');
            await loadDetail();
            setStep('measure');
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to mark arrival');
        } finally {
            setArriving(false);
        }
    };

    const handleReschedule = async (payload) => {
        setRescheduling(true);
        try {
            await rescheduleRequest(id, payload);
            toast.success('Visit rescheduled — customer notified');
            setRescheduleOpen(false);
            await loadDetail({ syncStep: true });
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to reschedule');
        } finally {
            setRescheduling(false);
        }
    };

    const handleCancelTask = async () => {
        setMenuOpen(false);
        if (!window.confirm('Cancel this visit? It will be re-assigned to another executive.')) return;
        try {
            await rejectRequest(id);
            toast.success('Visit returned to the pool');
            navigate('/executive/requests');
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to cancel visit');
        }
    };

    const handleMeasurementChange = (key, value) => {
        setMeasurementsByItem((prev) => ({ ...prev, [activeTabId]: { ...(prev[activeTabId] || {}), [key]: value } }));
    };

    const handleAddCustomMeasurement = (field) => {
        setCustomFieldsByItem((prev) => ({ ...prev, [activeTabId]: [...(prev[activeTabId] || []), field] }));
        handleMeasurementChange(field.key, field.value);
        toast.success(`Added ${field.label}`);
    };

    const handleAddItem = (newItem) => {
        setItems((prev) => [...prev, newItem]);
        setActiveTabId(newItem.id);
        toast.success(`Added ${newItem.name}`);
    };

    const handleSaveDraft = () => {
        try {
            localStorage.setItem(`sewzella_draft_${id}`, JSON.stringify({
                measurementsByItem, customFieldsByItem, notes, updatedAt: new Date().toISOString(),
            }));
            toast.success('Draft saved');
        } catch {
            toast.error('Failed to save draft');
        }
    };

    // Save & Next → upload measurements, send OTP, go to verification
    const handleSubmitMeasurements = async () => {
        for (const item of items) {
            const filled = filledValues(measurementsByItem[item.id]);
            if (!Object.keys(filled).length) {
                setActiveTabId(item.id);
                return toast.error(`Enter measurements for ${item.name}`);
            }
            const blank = standardFields(item).filter((f) => !filled[f.key]).map((f) => f.label);
            if (blank.length && !window.confirm(`${item.name}: ${blank.join(', ')} not filled. Save without them?`)) {
                setActiveTabId(item.id);
                return undefined;
            }
        }
        setUploading(true);
        try {
            const newFiles = referenceImages.filter((img) => img instanceof File);
            const existingUrls = referenceImages.filter((img) => typeof img === 'string');
            let uploadedUrls = [];
            if (newFiles.length > 0) {
                const photoData = new FormData();
                newFiles.forEach((p) => photoData.append('images', p));
                photoData.append('folder', 'measurements/photos');
                const photoRes = await api.post('/upload/bulk', photoData, { headers: { 'Content-Type': 'multipart/form-data' } });
                if (photoRes.data.success) uploadedUrls = photoRes.data.data;
            }

            const itemsPayload = items.map((item, idx) => ({
                index: idx,
                title: item.name,
                categoryName: item.type,
                values: filledValues(measurementsByItem[item.id]),
                // Field names as the executive saw them, so custom points stay readable later
                measurementLayout: [
                    ...standardFields(item),
                    ...(customFieldsByItem[item.id] || []),
                ].map(({ key, label }) => ({ type: 'field', key, label })),
            }));

            await uploadMeasurements(id, {
                formData: { ...filledValues(measurementsByItem[items[0]?.id]), __multi: items.length > 1, items: itemsPayload },
                notes,
                photos: [...existingUrls, ...uploadedUrls],
                unit: 'inches',
            });
            localStorage.removeItem(`sewzella_draft_${id}`);

            otpRequestedRef.current = true;
            try {
                await generateOTP(id);
                toast.success('Measurements saved. OTP sent to customer.');
            } catch {
                otpRequestedRef.current = false;
                toast.success('Measurements saved.');
            }
            await loadDetail();
            setStep('verify');
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to submit measurements');
        } finally {
            setUploading(false);
        }
    };

    const handleResendOtp = async () => {
        setResendingOtp(true);
        try {
            await generateOTP(id);
            toast.success('New OTP sent to customer');
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to resend OTP');
        } finally {
            setResendingOtp(false);
        }
    };

    const finish = async () => {
        setCompleting(true);
        try {
            await completeMeasurement(id);
            await loadDetail();
            setJustCompleted(true);
            setStep('done');
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to complete the visit');
            await loadDetail();
        } finally {
            setCompleting(false);
        }
    };

    // Verify & Continue → verify OTP, then complete in one go
    const handleVerify = async (otp, consents) => {
        setVerifying(true);
        try {
            await verifyOTP(id, otp, consents);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Invalid OTP. Please try again.');
            setVerifying(false);
            return;
        }
        setVerifying(false);
        await finish();
    };

    if (loading) return <Loading label="Loading visit…" />;
    if (!request) {
        return (
            <Screen>
                <PageHeader title="Visit Details" backTo="/executive/requests" />
                <p className="px-6 pt-10 text-center text-sm text-gray-500">This visit is not available.</p>
            </Screen>
        );
    }

    const activeItem = items.find((it) => it.id === activeTabId) || items[0];
    const isBottom = activeItem?.type === 'bottom' || BOTTOM_RE.test(activeItem?.name || '');
    const heading = activeItem
        ? `${activeItem.name} — ${isBottom ? 'Bottom' : 'Top / Kurti'} Measurements`
        : 'Top / Kurti Measurements';

    const onBack = () => {
        if (step === 'measure' || step === 'verify') setStep('visit');
        else if (step === 'done') navigate('/executive/requests');
        else safeBack(navigate, '/executive/requests');
    };

    const canCancel = ['assigned', 'accepted'].includes(request.status);

    return (
        <Screen>
            <PageHeader
                title={STEP_TITLES[step]}
                onBack={onBack}
                right={step === 'visit' && (
                    <div className="relative">
                        <button
                            type="button"
                            onClick={() => setMenuOpen((v) => !v)}
                            aria-label="More options"
                            className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#F5EEF9]"
                        >
                            <MoreVertical size={19} />
                        </button>
                        {menuOpen && (
                            <>
                                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                                <div className="absolute right-0 top-11 z-50 w-48 overflow-hidden rounded-xl bg-white py-1 shadow-xl ring-1 ring-[#F0E6F6]">
                                    <button
                                        type="button"
                                        onClick={() => { setMenuOpen(false); openAdminWhatsApp(`Hi Sewzella team, I need help with measurement visit for order #${request.order?.orderId || ''}.`); }}
                                        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[14.5px] font-medium hover:bg-[#F5EEF9]"
                                    >
                                        <HelpCircle size={15} /> Help & Support
                                    </button>
                                    {canCancel && (
                                        <button
                                            type="button"
                                            onClick={handleCancelTask}
                                            className="flex w-full items-center gap-2.5 border-t border-[#F3ECF7] px-4 py-2.5 text-left text-[14.5px] font-medium text-rose-600 hover:bg-rose-50"
                                        >
                                            <AlertTriangle size={15} /> Cancel Visit
                                        </button>
                                    )}
                                </div>
                            </>
                        )}
                    </div>
                )}
            />

            {step === 'visit' && (
                <VisitDetails
                    request={request}
                    executiveCoords={profile?.currentLocation?.coordinates}
                    onAccept={handleAccept}
                    accepting={accepting}
                    onMarkArrival={handleMarkArrival}
                    arriving={arriving}
                    onStartMeasurement={() => setStep('measure')}
                    onOpenVerify={() => setStep('verify')}
                    onOpenSummary={() => setStep('done')}
                    onReschedule={() => setRescheduleOpen(true)}
                />
            )}

            {step === 'measure' && (
                <TakeMeasurements
                    request={request}
                    items={items}
                    activeItemId={activeTabId}
                    onSelectItem={setActiveTabId}
                    onAddItem={() => setAddItemOpen(true)}
                    heading={heading}
                    fields={standardFields(activeItem)}
                    customFields={customFieldsByItem[activeTabId] || []}
                    values={measurementsByItem[activeTabId] || {}}
                    onChange={handleMeasurementChange}
                    onAddCustom={() => setCustomOpen(true)}
                    notes={notes}
                    onNotesChange={setNotes}
                    referenceImages={referenceImages}
                    onAddPhotos={(files) => setReferenceImages((prev) => [...prev, ...files])}
                    onRemovePhoto={(idx) => setReferenceImages((prev) => prev.filter((_, i) => i !== idx))}
                    onSaveDraft={handleSaveDraft}
                    onSubmit={handleSubmitMeasurements}
                    submitting={uploading}
                    onOpenGuide={() => setGuideOpen(true)}
                />
            )}

            {step === 'verify' && (
                <VerifyCustomer
                    request={request}
                    onVerify={handleVerify}
                    verifying={verifying}
                    onResend={handleResendOtp}
                    resending={resendingOtp}
                    onComplete={finish}
                    completing={completing}
                />
            )}

            {step === 'done' && (
                <MeasurementCompleted
                    key={justCompleted ? 'just-done' : 'history'}
                    request={request}
                    justCompleted={justCompleted}
                    onBackToAppointments={() => navigate('/executive/requests')}
                />
            )}

            <RescheduleSheet
                open={rescheduleOpen}
                onClose={() => setRescheduleOpen(false)}
                request={request}
                onSubmit={handleReschedule}
                saving={rescheduling}
            />
            <CustomMeasurementModal isOpen={customOpen} onClose={() => setCustomOpen(false)} onAdd={handleAddCustomMeasurement} />
            <AddItemModal isOpen={addItemOpen} onClose={() => setAddItemOpen(false)} onAdd={handleAddItem} />
            <ExecutiveMeasurementGuideModal isOpen={guideOpen} onClose={() => setGuideOpen(false)} />
        </Screen>
    );
};

export default RequestDetail;
