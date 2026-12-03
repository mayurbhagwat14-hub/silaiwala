import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Send, Loader2, Info, BadgeCheck, Ruler, Truck, MessageCircle } from 'lucide-react';
import api from '../../../utils/api';
import useSocketStore from '../../../store/socketStore';

// One-tap messages above the input (sent as normal chat text)
const QUICK_REPLIES = [
    { icon: Ruler, text: 'Do you need any more measurements from me?' },
    { icon: Truck, text: 'When will my order be ready?' },
    { icon: MessageCircle, text: 'Please share a progress photo.' },
];

const dayLabel = (value) => {
    const d = new Date(value);
    const today = new Date();
    const yest = new Date();
    yest.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === yest.toDateString()) return 'Yesterday';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const timeOf = (value) => new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

const TailorAvatar = ({ tailor, size = 40 }) => (
    <span style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#F3E9F9] font-bold text-[#6A2A8C]">
        {tailor?.profileImage ? (
            <img src={tailor.profileImage} alt="" className="h-full w-full object-cover" />
        ) : (
            (tailor?.shopName || 'T').charAt(0).toUpperCase()
        )}
    </span>
);

const OrderChat = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { socket } = useSocketStore();

    const [messages, setMessages] = useState([]);
    const [newMessage, setNewMessage] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [isSending, setIsSending] = useState(false);
    const [error, setError] = useState(null);
    const [order, setOrder] = useState(null);
    const messagesEndRef = useRef(null);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    useEffect(() => {
        const fetchChatAndOrder = async () => {
            try {
                const orderRes = await api.get(`/orders/${id}`);
                if (orderRes.data.success) setOrder(orderRes.data.data);
                const chatRes = await api.get(`/orders/${id}/chat`);
                if (chatRes.data.success) setMessages(chatRes.data.data);
            } catch (err) {
                if (err.name === 'CanceledError' || err.message === 'canceled') return;
                console.error('Error fetching chat:', err);
                setError(err.response?.data?.message || 'Failed to load chat.');
            } finally {
                setIsLoading(false);
            }
        };
        fetchChatAndOrder();

        if (!socket) return undefined;
        const handleNewMessage = (msg) => {
            if (msg.order === id || msg.order?._id === id) {
                setMessages((prev) => (prev.find((m) => m._id === msg._id) ? prev : [...prev, msg]));
            }
        };
        socket.emit('join_order_room', id);
        socket.on('new_chat_message', handleNewMessage);
        return () => socket.off('new_chat_message', handleNewMessage);
    }, [id, socket]);

    const send = async (text) => {
        const message = (text ?? newMessage).trim();
        if (!message || isSending) return;
        setIsSending(true);
        try {
            const res = await api.post(`/orders/${id}/chat`, { message });
            if (res.data.success) {
                setNewMessage('');
                // Show it right away; the socket echo is de-duplicated by _id
                const saved = res.data.data;
                if (saved?._id) setMessages((prev) => (prev.find((m) => m._id === saved._id) ? prev : [...prev, saved]));
            }
        } catch (err) {
            console.error('Failed to send message:', err);
            alert(err.response?.data?.message || 'Failed to send message');
        } finally {
            setIsSending(false);
        }
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        send();
    };

    if (isLoading) {
        return (
            <div className="flex min-h-screen flex-col items-center justify-center bg-white">
                <Loader2 size={30} className="mb-3 animate-spin text-[#6A2A8C]" />
                <p className="text-sm font-medium text-gray-500">Loading chat…</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex min-h-screen flex-col items-center justify-center bg-white p-6 text-center">
                <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 text-rose-500"><Info size={28} /></span>
                <h2 className="text-lg font-bold">Chat not available</h2>
                <p className="mt-1 max-w-xs text-[14.5px] text-gray-500">{error}</p>
                <button
                    type="button"
                    onClick={() => navigate(`/user/orders/${id}/track`)}
                    className="mt-5 rounded-xl bg-[#6A2A8C] px-6 py-2.5 text-[14.5px] font-semibold text-white"
                >
                    Back to order
                </button>
            </div>
        );
    }

    const tailor = order?.tailor;
    const tailorName = tailor?.shopName || 'Your Tailor';

    // Group by day for "Today / Yesterday" separators
    let lastDay = '';

    return (
        <div className="flex h-[100dvh] flex-col bg-white font-sans text-[#1E1529]">
            {/* Header */}
            <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-[#F3ECF7] bg-white/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur">
                <button type="button" onClick={() => navigate(`/user/orders/${id}/track`)} aria-label="Go back" className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#F5EEF9]">
                    <ArrowLeft size={21} />
                </button>
                <TailorAvatar tailor={tailor} size={40} />
                <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1 truncate text-[17px] font-bold leading-tight">
                        {tailorName} <BadgeCheck size={16} className="shrink-0 fill-emerald-500 text-white" />
                    </p>
                    <p className="truncate text-[13px] text-gray-500">Order #{order?.orderId || id}</p>
                </div>
            </header>

            {/* Messages */}
            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
                {messages.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center text-center">
                        <TailorAvatar tailor={tailor} size={64} />
                        <p className="mt-3 text-[16.5px] font-bold">Chat with {tailorName}</p>
                        <p className="mt-1 max-w-[260px] text-[14px] text-gray-500">Ask about your design, fit or delivery. The tailor replies here.</p>
                    </div>
                ) : (
                    messages.map((msg, index) => {
                        const isMe = msg.senderModel === 'Customer';
                        const day = dayLabel(msg.createdAt);
                        const showDay = day !== lastDay;
                        lastDay = day;
                        return (
                            <React.Fragment key={msg._id || index}>
                                {showDay && (
                                    <div className="py-1 text-center">
                                        <span className="rounded-full bg-[#F6F2F9] px-3 py-1 text-[12.5px] font-semibold text-gray-500">{day}</span>
                                    </div>
                                )}
                                <div className={`flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}>
                                    {!isMe && <TailorAvatar tailor={tailor} size={28} />}
                                    <div className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 ${isMe ? 'rounded-br-md bg-[#EEE2F6] text-[#1E1529]' : 'rounded-bl-md bg-[#F6F2F9] text-[#1E1529]'}`}>
                                        <p className="whitespace-pre-line break-words text-[15.5px] leading-relaxed">{msg.message}</p>
                                        <p className="mt-1 text-right text-[12px] text-gray-500">{timeOf(msg.createdAt)}</p>
                                    </div>
                                </div>
                            </React.Fragment>
                        );
                    })
                )}
                <div ref={messagesEndRef} />
            </div>

            {/* Quick replies + input */}
            <div className="border-t border-[#F3ECF7] bg-white px-3 pb-[max(env(safe-area-inset-bottom),10px)] pt-2.5">
                <div className="no-scrollbar mb-2.5 flex gap-2 overflow-x-auto">
                    {QUICK_REPLIES.map((q) => (
                        <button
                            key={q.text}
                            type="button"
                            disabled={isSending}
                            onClick={() => send(q.text)}
                            className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-2 text-[13.5px] font-semibold text-[#6A2A8C] ring-1 ring-[#D9C4E6] disabled:opacity-50"
                        >
                            <q.icon size={14} /> {q.text}
                        </button>
                    ))}
                </div>
                <form onSubmit={handleSubmit} className="mx-auto flex max-w-3xl items-center gap-2">
                    <input
                        type="text"
                        value={newMessage}
                        onChange={(e) => setNewMessage(e.target.value)}
                        placeholder="Type a message…"
                        className="h-12 flex-1 rounded-full border border-transparent bg-[#F6F2F9] px-5 text-[16px] outline-none placeholder:text-[#A79BB2] focus:border-[#6A2A8C] focus:bg-white focus:ring-4 focus:ring-[#6A2A8C]/10"
                    />
                    <button
                        type="submit"
                        disabled={!newMessage.trim() || isSending}
                        aria-label="Send"
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#6A2A8C] text-white transition-all active:scale-95 disabled:bg-gray-300"
                    >
                        {isSending ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} className="ml-0.5" />}
                    </button>
                </form>
            </div>
        </div>
    );
};

export default OrderChat;
