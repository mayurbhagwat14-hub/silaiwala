import React from 'react';
import { Ruler } from 'lucide-react';
import QuoteRequests from '../components/QuoteRequests';

const TailorAlterations = () => (
    <QuoteRequests
        kind="alteration"
        endpoint="/alterations"
        idField="alterationId"
        noun="alteration"
        title="Alteration Requests"
        subtitle="Review customer alteration requests, send a quote or decline"
        emptyIcon={Ruler}
        emptyText="When customers request alterations, they will appear here."
        notificationType="ALTERATION_REQUEST"
        bufferDays={2}
        quoteHint="The customer pays the full amount online. A delivery partner (or the customer) then brings the garment to your shop, and the order appears in your Active orders."
    />
);

export default TailorAlterations;
