// Port of modules/customer/components/orders/OrderHelpModal.jsx matching Delivery Panel UI
import { Linking } from 'react-native';
import { Sheet } from '../../../components/ui/Sheet';
import React from 'react';
import { useNavigate } from '../../../lib/nav';
import { X, Headphones, Mail, MessageSquare, MessageCircle, PhoneCall, ShieldAlert, ChevronRight } from 'lucide-react-native';
import { openAdminWhatsApp } from '../../../utils/whatsapp';
import { Box, Btn, I, Txt, Scroll } from '../../ui/primitives';

const HelpMenuRow = ({ icon, title, subtitle, onPress, danger = false, isLast = false }) => (
  <Btn
    onPress={onPress}
    className={`flex-row items-center gap-3.5 px-4 py-3.5 ${!isLast ? 'border-b border-[#F3ECF7]' : ''}`}
  >
    <Box className={`h-10 w-10 rounded-full items-center justify-center ${danger ? 'bg-rose-50' : 'bg-[#F5EEF9]'}`}>
      <I icon={icon} size={18} className={danger ? 'text-rose-600' : 'text-[#6A2A8C]'} />
    </Box>
    <Box className="flex-1 min-w-0">
      <Txt className={`text-[14.5px] font-semibold ${danger ? 'text-rose-600' : 'text-[#1E1529]'}`}>{title}</Txt>
      {!!subtitle && <Txt className="text-[12.5px] text-gray-500 mt-0.5" numberOfLines={1}>{subtitle}</Txt>}
    </Box>
    <I icon={ChevronRight} size={16} className="text-gray-400" />
  </Btn>
);

const OrderHelpModal = ({ isOpen, onClose, order, settings }) => {
  const navigate = useNavigate();

  const supportEmail = settings?.general?.supportEmail || 'support@silaiwala.com';
  const supportPhone = settings?.general?.supportPhone || '+91 9429692921';
  const emergencyPhone = settings?.general?.emergencyPhone;
  const orderIdDisplay = order?.orderId || order?._id || 'Order';

  const handleEmailClick = () => {
    const subject = encodeURIComponent(`Help Needed: Order #${orderIdDisplay}`);
    const bodyLines = [
      `Hello Support Team,`,
      ``,
      `I need assistance with my order:`,
      `- Order ID: ${orderIdDisplay}`,
      `- Order Status: ${order?.status || 'In Progress'}`,
      order?.customer?.name ? `- Customer Name: ${order.customer.name}` : '',
      order?.customer?.phoneNumber ? `- Contact Number: ${order.customer.phoneNumber}` : '',
      ``,
      `Issue details:`,
      `[Please describe your issue here]`,
      ``,
      `Thank you!`,
    ].filter(Boolean).join('\n');
    Linking.openURL(`mailto:${supportEmail}?subject=${subject}&body=${encodeURIComponent(bodyLines)}`);
  };

  const handleCallClick = (phoneNumber) => {
    if (!phoneNumber) return;
    const cleanNumber = phoneNumber.replace(/[^+\d]/g, '');
    Linking.openURL(`tel:${cleanNumber}`);
  };

  const handleWhatsAppClick = () => {
    const bodyLines = [
      `Hi Sewzella Admin, I need help with my order.`,
      `Order ID: ${orderIdDisplay}`,
      `Order Status: ${order?.status || 'In Progress'}`,
    ].join('\n');
    openAdminWhatsApp(bodyLines);
  };

  const rows = [
    {
      key: 'whatsapp',
      icon: MessageCircle,
      title: 'Chat with Support',
      subtitle: 'Live chat with our team on WhatsApp',
      onPress: handleWhatsAppClick,
    },
    {
      key: 'call',
      icon: PhoneCall,
      title: 'Call Support',
      subtitle: supportPhone,
      onPress: () => handleCallClick(supportPhone),
    },
    {
      key: 'email',
      icon: Mail,
      title: 'Email Support',
      subtitle: supportEmail,
      onPress: handleEmailClick,
    },
    ...(order?._id
      ? [
          {
            key: 'order-chat',
            icon: MessageSquare,
            title: 'Chat about this Order',
            subtitle: 'Direct message with tailor & delivery team',
            onPress: () => {
              onClose?.();
              navigate(`/user/orders/${order._id}/chat`);
            },
          },
        ]
      : []),
  ];

  return (
    <Sheet visible={!!isOpen} onClose={onClose} className="bg-white w-full rounded-t-[28px] overflow-hidden max-h-[88%]">
      <Box className="bg-white">
        {/* Handle bar */}
        <Box className="items-center pt-2.5 pb-1">
          <Box className="w-10 h-1 rounded-full bg-gray-200" />
        </Box>

        {/* Clean Delivery-style Header */}
        <Box className="flex-row items-center justify-between px-5 pt-2 pb-3.5 border-b border-[#F3ECF7]">
          <Box className="flex-row items-center gap-3 flex-1 min-w-0">
            <Box className="h-10 w-10 rounded-full bg-[#F5EEF9] items-center justify-center">
              <I icon={Headphones} size={20} className="text-[#6A2A8C]" />
            </Box>
            <Box className="flex-1 min-w-0">
              <Txt className="text-[17px] font-bold text-[#1E1529]">Need Help?</Txt>
              <Txt className="text-[12.5px] text-gray-500 mt-0.5" numberOfLines={1}>
                Order #{orderIdDisplay}
              </Txt>
            </Box>
          </Box>
          <Btn
            onPress={onClose}
            className="h-9 w-9 rounded-full bg-[#F5EEF9] items-center justify-center"
          >
            <I icon={X} size={18} className="text-[#1E1529]" />
          </Btn>
        </Box>

        {/* Clean MenuRow Card Body */}
        <Scroll contentClassName="p-4 space-y-3 bg-[#FBF9FC]" nestedScrollEnabled>
          <Box className="rounded-2xl bg-white border border-[#F0E6F6] overflow-hidden">
            {rows.map((row, idx) => (
              <HelpMenuRow
                key={row.key}
                icon={row.icon}
                title={row.title}
                subtitle={row.subtitle}
                onPress={row.onPress}
                isLast={idx === rows.length - 1}
              />
            ))}
          </Box>

          {!!emergencyPhone && (
            <Box className="rounded-2xl bg-white border border-[#F0E6F6] overflow-hidden">
              <HelpMenuRow
                icon={ShieldAlert}
                title="Emergency Helpline"
                subtitle={emergencyPhone}
                onPress={() => handleCallClick(emergencyPhone)}
                danger
                isLast
              />
            </Box>
          )}

          <Txt className="text-center text-[11.5px] text-gray-400 pt-1 pb-2">
            Support typically responds within 2–4 hours during business hours.
          </Txt>
        </Scroll>
      </Box>
    </Sheet>
  );
};

export default OrderHelpModal;
