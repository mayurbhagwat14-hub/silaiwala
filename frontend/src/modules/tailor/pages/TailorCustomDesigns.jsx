import React from 'react';
import { Wand2 } from 'lucide-react';
import QuoteRequests from '../components/QuoteRequests';

const TailorCustomDesigns = () => (
    <QuoteRequests
        kind="customDesign"
        endpoint="/custom-designs"
        idField="customDesignId"
        noun="custom design"
        title="Custom Design Requests"
        subtitle="Review custom stitching designs, send a quote or decline"
        emptyIcon={Wand2}
        emptyText="When customers request custom stitching designs, they will appear here."
        notificationType="CUSTOM_DESIGN_REQUEST"
        bufferDays={4}
        quoteHint="The customer pays an advance online and the rest on delivery. A measurement executive visits the customer, and the fabric is picked up once the measurements are approved — then the order appears in your Active orders."
    />
);

export default TailorCustomDesigns;
