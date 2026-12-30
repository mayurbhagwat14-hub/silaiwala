// Port of modules/customer/components/orders/RequestDetailsSheet.jsx
import React, { useState } from 'react';
import { Calendar, Clock, MapPin, Store, IndianRupee, FileText } from 'lucide-react-native';
import SafeImg from '../../common/SafeImg';
import { Sheet } from '../../shared/PartnerUI';
import { Box, Txt, Btn, I, Scroll } from '../../ui/primitives';

const STATUS_STYLES = {
  accepted: 'bg-green-50 text-green-600 ring-green-100',
  paid: 'bg-green-50 text-green-600 ring-green-100',
  pending: 'bg-orange-50 text-orange-500 ring-orange-100',
  quoted: 'bg-blue-50 text-blue-600 ring-blue-100',
  rejected: 'bg-red-50 text-red-500 ring-red-100',
};
const PILL = 'rounded-full px-2.5 py-1 text-[11.5px] font-bold uppercase tracking-wider ring-1';

const formatDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

const Row = ({ icon, label, children, muted }) => (
  <Box className="flex items-start gap-3 border-t border-[#F4EEF7] py-2.5">
    <Box className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F6EEFA]"><I icon={icon} size={15} color="#6A2385" /></Box>
    <Box className="min-w-0 flex-1">
      <Txt className="text-[12px] font-semibold uppercase tracking-wide text-gray-400">{label}</Txt>
      <Txt className={`mt-0.5 text-[14.5px] font-medium ${muted ? 'text-gray-400' : 'text-[#1A1523]'}`}>{children}</Txt>
    </Box>
  </Box>
);

/**
 * Bottom sheet with the full details of an alteration / custom-design request.
 * Used for requests that don't have a trackable order yet.
 */
const RequestDetailsSheet = ({ open, onClose, title, requestId, request, paymentStatus, footer }) => {
  const [activeImg, setActiveImg] = useState(0);
  if (!open || !request) return null;

  const images = request.images || [];
  const status = String(request.quotationStatus || 'pending').toLowerCase();
  const addr = request.pickupAddress;
  const addressText = addr ? [addr.street, addr.city, addr.state, addr.zipCode].filter(Boolean).join(', ') : '';

  return (
    <Sheet open={open} onClose={onClose} title={title} subtitle={requestId ? `#${requestId}` : ''} footer={footer}>
      {images.length > 0 && (
        <Box className="mb-4">
          <SafeImg src={images[activeImg] || images[0]} alt={`${title} ${activeImg + 1}`} className="aspect-[4/3] w-full rounded-2xl bg-gray-50 object-cover" />
          {images.length > 1 && (
            <Scroll horizontal className="mt-2" contentClassName="flex gap-2">
              {images.map((src, i) => (
                <Btn key={src + i} onPress={() => setActiveImg(i)} accessibilityLabel={`Photo ${i + 1}`} className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 ${i === activeImg ? 'border-[#6A2385]' : 'border-transparent'}`}>
                  <SafeImg src={src} alt="" className="h-full w-full object-cover" />
                </Btn>
              ))}
            </Scroll>
          )}
        </Box>
      )}

      <Box className="mb-2 flex flex-wrap items-center gap-2">
        <Txt className={`${PILL} ${STATUS_STYLES[status] || 'bg-[#F8F5FF] text-[#843D9B] ring-[#843D9B]/10'}`}>{status.replace(/-/g, ' ')}</Txt>
        <Txt className={`${PILL} ${paymentStatus === 'paid' ? STATUS_STYLES.paid : 'bg-gray-50 text-gray-500 ring-gray-200'}`}>{`Payment: ${paymentStatus || 'pending'}`}</Txt>
      </Box>

      {request.description ? <Row icon={FileText} label="Your request">{request.description}</Row> : null}
      <Row icon={Store} label="Tailor">{request.tailor?.shopName || request.tailor?.name || 'Assigned'}</Row>
      <Row icon={Calendar} label="Requested on">{formatDate(request.createdAt)}</Row>
      <Row icon={IndianRupee} label="Quote" muted={!request.quoteAmount}>{request.quoteAmount ? `₹${request.quoteAmount}` : 'Waiting for tailor to send a quote'}</Row>
      {request.estimatedCompletionTime ? <Row icon={Clock} label="Estimated completion">{request.estimatedCompletionTime}</Row> : null}
      {addressText ? <Row icon={MapPin} label="Pickup address">{addressText}</Row> : null}
    </Sheet>
  );
};

export default RequestDetailsSheet;
