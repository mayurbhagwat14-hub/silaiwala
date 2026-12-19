import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Headphones,
    Mail,
    MessageSquare,
    MessageCircle,
    PhoneCall,
    ShieldAlert,
} from 'lucide-react';
import { openAdminWhatsApp } from '../../../../utils/whatsapp';
import { Sheet, Card, MenuRow } from '../../../../shared/components/PartnerUI';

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

        window.location.href = `mailto:${supportEmail}?subject=${subject}&body=${encodeURIComponent(bodyLines)}`;
    };

    const handleCallClick = (phoneNumber) => {
        if (!phoneNumber) return;
        const cleanNumber = phoneNumber.replace(/[^+\d]/g, '');
        window.location.href = `tel:${cleanNumber}`;
    };

    const handleWhatsAppClick = () => {
        const bodyLines = [
            `Hi Sewzella Admin, I need help with my order.`,
            `Order ID: ${orderIdDisplay}`,
            `Order Status: ${order?.status || 'In Progress'}`,
        ].join('\n');
        openAdminWhatsApp(bodyLines);
    };

    return (
        <Sheet
            open={!!isOpen}
            onClose={onClose}
            icon={Headphones}
            title="Need Help?"
            subtitle={`Order #${orderIdDisplay}`}
        >
            <div className="space-y-4">
                <Card className="divide-y divide-[#F3ECF7] overflow-hidden">
                    <MenuRow
                        icon={MessageCircle}
                        title="Chat with Support"
                        subtitle="Live chat with our team on WhatsApp"
                        onClick={handleWhatsAppClick}
                    />
                    <MenuRow
                        icon={PhoneCall}
                        title="Call Support"
                        subtitle={supportPhone}
                        onClick={() => handleCallClick(supportPhone)}
                    />
                    <MenuRow
                        icon={Mail}
                        title="Email Support"
                        subtitle={supportEmail}
                        onClick={handleEmailClick}
                    />
                    {order?._id && (
                        <MenuRow
                            icon={MessageSquare}
                            title="Chat about this Order"
                            subtitle="Direct message with tailor & delivery team"
                            onClick={() => {
                                onClose?.();
                                navigate(`/user/orders/${order._id}/chat`);
                            }}
                        />
                    )}
                </Card>

                {emergencyPhone && (
                    <Card className="overflow-hidden">
                        <MenuRow
                            icon={ShieldAlert}
                            title="Emergency Helpline"
                            subtitle={emergencyPhone}
                            onClick={() => handleCallClick(emergencyPhone)}
                            danger
                        />
                    </Card>
                )}

                <p className="text-center text-[12px] text-gray-400">
                    Support typically responds within 2–4 hours during business hours.
                </p>
            </div>
        </Sheet>
    );
};

export default OrderHelpModal;
