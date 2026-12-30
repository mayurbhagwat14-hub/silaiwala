// Port of modules/customer/pages/OrderChat.jsx (converted with scripts/web2rn.js, then reviewed)
import { alert } from '../lib/alert';
import { KeyboardAvoidingView } from 'react-native';
import Screen from '../components/common/Screen';
import React, { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from '../lib/nav';
import { ArrowLeft, Send, Loader2, Info, BadgeCheck, Ruler, Truck, MessageCircle } from "lucide-react-native";
import api from "../lib/api";
import SafeImg from "../components/common/SafeImg";
import useSocketStore from "../store/socketStore";
import ChatComposer, { ChatAttachments } from "../components/shared/chat/ChatComposer";
import { Txt, Box, I, Btn, Scroll } from '../components/ui/primitives';
import Spin from '../components/ui/Spin';

// One-tap messages above the input (sent as normal chat text)
const QUICK_REPLIES = [{
  icon: Ruler,
  text: 'Do you need any more measurements from me?'
}, {
  icon: Truck,
  text: 'When will my order be ready?'
}, {
  icon: MessageCircle,
  text: 'Please share a progress photo.'
}];
const dayLabel = value => {
  const d = new Date(value);
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yest.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};
const timeOf = value => new Date(value).toLocaleTimeString('en-IN', {
  hour: '2-digit',
  minute: '2-digit'
});
const TailorAvatar = ({
  tailor,
  size = 40
}) => <Box style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#F3E9F9] font-bold text-[#6A2A8C]">
        <SafeImg src={tailor?.profileImage} alt="" className="h-full w-full object-cover" fallback={<Txt style={{ fontSize: size * 0.4 }}>{(tailor?.shopName || 'T').charAt(0).toUpperCase()}</Txt>} />
    </Box>;
const OrderChat = () => {
  const {
    id
  } = useParams();
  const navigate = useNavigate();
  const {
    socket
  } = useSocketStore();
  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState(null);
  const [order, setOrder] = useState(null);
  const messagesEndRef = useRef(null);
  useEffect(() => {
    messagesEndRef.current?.scrollToEnd({ animated: true });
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
    const handleNewMessage = msg => {
      if (msg.order === id || msg.order?._id === id) {
        setMessages(prev => prev.find(m => m._id === msg._id) ? prev : [...prev, msg]);
      }
    };
    socket.emit('join_order_room', id);
    socket.on('new_chat_message', handleNewMessage);
    return () => socket.off('new_chat_message', handleNewMessage);
  }, [id, socket]);

  // Used by the composer (text, photos, videos, voice); throws so the draft is kept on failure
  const postMessage = async payload => {
    const res = await api.post(`/orders/${id}/chat`, payload);
    // Show it right away; the socket echo is de-duplicated by _id
    const saved = res.data?.data;
    if (saved?._id) setMessages(prev => prev.find(m => m._id === saved._id) ? prev : [...prev, saved]);
  };
  const send = async text => {
    if (isSending) return;
    setIsSending(true);
    try {
      await postMessage({
        message: text
      });
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to send message');
    } finally {
      setIsSending(false);
    }
  };
  if (isLoading) {
    return <Screen className="bg-white"><Box className="flex flex-1 flex-col items-center justify-center bg-white">
                <Spin size={30} className="mb-3 animate-spin text-[#6A2A8C]" />
                <Txt className="text-sm font-medium text-gray-500">Loading chat…</Txt>
            </Box></Screen>;
  }
  if (error) {
    return <Screen className="bg-white"><Box className="flex flex-1 flex-col items-center justify-center bg-white p-6 text-center">
                <Box className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 text-rose-500"><I icon={Info} size={28} /></Box>
                <Txt className="text-lg font-bold">Chat not available</Txt>
                <Txt className="mt-1 max-w-xs text-[14.5px] text-gray-500">{error}</Txt>
                <Btn onPress={() => navigate(`/user/orders/${id}/track`)} className="mt-5 rounded-xl bg-[#6A2A8C] px-6 py-2.5 text-[14.5px] font-semibold text-white">
                    Back to order
                </Btn>
            </Box></Screen>;
  }
  const tailor = order?.tailor;
  const tailorName = tailor?.shopName || 'Your Tailor';

  // Group by day for "Today / Yesterday" separators
  let lastDay = '';
  return <Screen className="bg-white"><KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
            {/* Header */}
            <Box className="sticky top-0 z-40 flex items-center gap-3 border-b border-[#F3ECF7] bg-white/95 px-4 py-3 backdrop-blur">
                <Btn onPress={() => navigate(`/user/orders/${id}/track`)} className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#F5EEF9]">
                    <I icon={ArrowLeft} size={21} />
                </Btn>
                <TailorAvatar tailor={tailor} size={40} />
                <Box className="min-w-0 flex-1">
                    <Box className="flex items-center gap-1 truncate text-[17px] font-bold leading-tight">
                        {tailorName} <I icon={BadgeCheck} size={16} className="shrink-0 fill-emerald-500 text-white" />
                    </Box>
                    <Txt className="truncate text-[13px] text-gray-500">Order #{order?.orderId || id}</Txt>
                </Box>
            </Box>

            {/* Messages */}
            <Scroll ref={messagesEndRef} className="flex-1" contentClassName="grow space-y-3 px-4 py-4" keyboardShouldPersistTaps="handled" onContentSizeChange={() => messagesEndRef.current?.scrollToEnd({ animated: true })}>
                {messages.length === 0 ? <Box className="flex flex-1 flex-col items-center justify-center text-center">
                        <TailorAvatar tailor={tailor} size={64} />
                        <Txt className="mt-3 text-[16.5px] font-bold">Chat with {tailorName}</Txt>
                        <Txt className="mt-1 max-w-[260px] text-[14px] text-gray-500">Ask about your design, fit or delivery. The tailor replies here.</Txt>
                    </Box> : messages.map((msg, index) => {
        const isMe = msg.senderModel === 'Customer';
        const day = dayLabel(msg.createdAt);
        const showDay = day !== lastDay;
        lastDay = day;
        return <React.Fragment key={msg._id || index}>
                                {showDay && <Box className="py-1 text-center">
                                        <Txt className="rounded-full bg-[#F6F2F9] px-3 py-1 text-[12.5px] font-semibold text-gray-500">{day}</Txt>
                                    </Box>}
                                <Box className={`flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}>
                                    {!isMe && <TailorAvatar tailor={tailor} size={28} />}
                                    <Box className={`max-w-[78%] rounded-2xl ${msg.attachments?.length ? 'p-1.5' : 'px-3.5 py-2.5'} ${isMe ? 'rounded-br-md bg-[#EEE2F6] text-[#1E1529]' : 'rounded-bl-md bg-[#F6F2F9] text-[#1E1529]'}`}>
                                        <ChatAttachments attachments={msg.attachments} />
                                        {!!msg.message && <Txt className={`whitespace-pre-line break-words text-[15.5px] leading-relaxed ${msg.attachments?.length ? 'px-2 pt-1.5' : ''}`}>{msg.message}</Txt>}
                                        <Txt className={`mt-1 text-right text-[12px] text-gray-500 ${msg.attachments?.length ? 'px-2 pb-0.5' : ''}`}>{timeOf(msg.createdAt)}</Txt>
                                    </Box>
                                </Box>
                            </React.Fragment>;
      })}
            </Scroll>

            {/* Quick replies + input */}
            <Box className="border-t border-[#F3ECF7] bg-white px-3 pt-2.5" style={{ paddingBottom: 10 }}>
                <Scroll contentClassName="flex gap-2 p-0.5" className="no-scrollbar mb-2.5" horizontal>
                    {QUICK_REPLIES.map(q => <Btn key={q.text} disabled={isSending} onPress={() => send(q.text)} className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-2 text-[13.5px] font-semibold text-[#6A2A8C] ring-1 ring-[#D9C4E6] disabled:opacity-50">
                            <I icon={q.icon} size={14} /> {q.text}
                        </Btn>)}
                </Scroll>
                <ChatComposer api={api} onSend={postMessage} />
            </Box>
        </KeyboardAvoidingView></Screen>;
};
export default OrderChat;