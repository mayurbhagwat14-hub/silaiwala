import React, { useEffect, useState } from 'react';
import { IdCard, CreditCard, BadgeCheck, FileText, ShieldCheck, Info } from 'lucide-react';
import deliveryService from '../services/deliveryService';
import DocumentRow, { findDoc } from '../components/DocumentRow';
import { PageHeader, Card, Loading } from '../components/ui';

const KYC = [
    { type: 'aadhar', icon: IdCard },
    { type: 'pan', icon: CreditCard },
    { type: 'license', icon: BadgeCheck },
    { type: 'rc', icon: FileText },
    { type: 'insurance', icon: ShieldCheck },
];

const KycDocuments = () => {
    const [documents, setDocuments] = useState(null);

    useEffect(() => {
        deliveryService.getProfile()
            .then((res) => setDocuments(res.data?.documents || []))
            .catch(() => setDocuments([]));
    }, []);

    if (!documents) return <Loading label="Loading documents…" />;

    const verified = KYC.filter((k) => findDoc(documents, k.type)?.status === 'verified').length;

    return (
        <div className="min-h-[100dvh] bg-gradient-to-b from-[#FBF7FD] to-white pb-10">
            <PageHeader title="KYC & Documents" />
            <div className="space-y-4 px-4">
                <Card className="flex items-center gap-3 p-4">
                    <div className="relative h-12 w-12 shrink-0">
                        <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90">
                            <circle cx="18" cy="18" r="15" fill="none" stroke="#EEE2F6" strokeWidth="4" />
                            <circle cx="18" cy="18" r="15" fill="none" stroke="#22A55A" strokeWidth="4" strokeLinecap="round" strokeDasharray={94.2} strokeDashoffset={94.2 * (1 - verified / KYC.length)} />
                        </svg>
                        <span className="absolute inset-0 flex items-center justify-center text-[12px] font-bold">{verified}/{KYC.length}</span>
                    </div>
                    <div>
                        <p className="text-[14.5px] font-bold">{verified === KYC.length ? 'All documents verified' : 'Complete your KYC'}</p>
                        <p className="text-[12px] text-gray-500">Verified documents keep your account active.</p>
                    </div>
                </Card>

                <Card className="divide-y divide-[#F3ECF7] overflow-hidden">
                    {KYC.map((k) => (
                        <DocumentRow key={k.type} type={k.type} icon={k.icon} documents={documents} onUploaded={setDocuments} />
                    ))}
                </Card>

                <p className="flex items-start gap-2 px-1 text-[12px] text-gray-500">
                    <Info size={14} className="mt-0.5 shrink-0" />
                    Upload a clear photo or PDF. A new upload goes back to review; verified documents are locked.
                </p>
            </div>
        </div>
    );
};

export default KycDocuments;
