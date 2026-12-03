import React, { useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import {
    TicketPlus, MessageCircle, PhoneCall, HelpCircle, PlayCircle, ShieldAlert, ChevronDown, Ticket,
} from 'lucide-react';
import api from '../../utils/api';
import useBrandingStore from '../../store/brandingStore';
import { openAdminWhatsApp } from '../../utils/whatsapp';
import { PageHeader, Card, MenuRow, Sheet, PrimaryButton, Field, textareaClass, inputClass, Loading, Pill } from './PartnerUI';
import { formatDate } from '../../modules/delivery/utils/format';

const stripHtml = (html = '') => html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();

const youtubeId = (url = '') => url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/)?.[1] || null;

/** Help & Support screen shared by the delivery and measurement executive apps */
const PartnerHelpSupport = ({ user, category, appName, fallbackName, openSOS, platformSettings, onOpenGuides, backTo }) => {
    const { supportPhone } = useBrandingStore();
    const callNumber = supportPhone || platformSettings?.general?.supportPhone || platformSettings?.general?.emergencyPhone;

    const [sheet, setSheet] = useState(null); // ticket | faq | guides
    const [subject, setSubject] = useState('');
    const [message, setMessage] = useState('');
    const [sending, setSending] = useState(false);
    const [tickets, setTickets] = useState([]);
    const [faqs, setFaqs] = useState(null);
    const [guides, setGuides] = useState(null);
    const [openFaq, setOpenFaq] = useState(null);
    const [playing, setPlaying] = useState(null);

    const loadTickets = () => {
        if (!user?.email) return;
        api.get('/support/my-tickets').then((r) => setTickets(r.data?.data || [])).catch(() => {});
    };

    useEffect(loadTickets, [user?.email]);

    const openFaqs = async () => {
        setSheet('faq');
        if (faqs) return;
        try {
            const r = await api.get('/cms/content?type=faq&category=' + category);
            setFaqs((r.data?.data || []).filter((c) => [category, 'general'].includes(c.category)));
        } catch {
            setFaqs([]);
        }
    };

    const openGuides = async () => {
        if (onOpenGuides) return onOpenGuides();
        setSheet('guides');
        if (guides) return;
        try {
            const r = await api.get(`/cms/content?category=${category}`);
            setGuides((r.data?.data || []).filter((c) => ['video', 'guide'].includes(c.type) && c.category === category));
        } catch {
            setGuides([]);
        }
    };

    const submitTicket = async () => {
        if (!message.trim()) return toast.error('Please describe your issue');
        setSending(true);
        try {
            await api.post('/support', {
                name: user?.name || fallbackName,
                email: user?.email || `${category}@silaiwala.com`,
                subject: subject.trim() || `${appName} App Support`,
                message: `${message.trim()}${user?.phoneNumber ? `\n\nPartner phone: ${user.phoneNumber}` : ''}`,
            });
            toast.success('Ticket raised — support will contact you soon');
            setSubject('');
            setMessage('');
            setSheet(null);
            loadTickets();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to raise ticket');
        } finally {
            setSending(false);
        }
    };

    return (
        <div className="min-h-[100dvh] bg-white pb-10">
            <PageHeader title="Help & Support" backTo={backTo} />
            <div className="space-y-4 px-4">
                <Card className="divide-y divide-[#F3ECF7] overflow-hidden">
                    <MenuRow icon={TicketPlus} title="Raise a Support Ticket" subtitle="Get help for any issue" onClick={() => setSheet('ticket')} />
                    <MenuRow icon={MessageCircle} title="Chat with Support" subtitle="Live chat with our team on WhatsApp" onClick={() => openAdminWhatsApp(`Hi Sewzella team, I need help with the ${fallbackName} app.`)} />
                    <MenuRow
                        icon={PhoneCall}
                        title="Call Support"
                        subtitle={callNumber || 'Number not set by admin'}
                        onClick={() => (callNumber ? (window.location.href = `tel:${callNumber}`) : toast.error('Support number not available'))}
                    />
                    <MenuRow icon={HelpCircle} title="Frequently Asked Questions" subtitle="Find quick answers" onClick={openFaqs} />
                    <MenuRow icon={PlayCircle} title="App Guide & Training" subtitle="Learn how to use the app" onClick={openGuides} />
                </Card>

                {openSOS && (
                    <Card className="overflow-hidden">
                        <MenuRow icon={ShieldAlert} title="Emergency SOS" subtitle="Call for help right away" onClick={openSOS} danger />
                    </Card>
                )}

                {tickets.length > 0 && (
                    <div>
                        <h3 className="mb-2 text-[15.5px] font-bold">Your Tickets</h3>
                        <Card className="divide-y divide-[#F3ECF7] px-4">
                            {tickets.slice(0, 5).map((t) => (
                                <div key={t._id} className="py-3">
                                    <div className="flex items-start justify-between gap-2">
                                        <p className="flex items-center gap-1.5 text-[15px] font-semibold"><Ticket size={14} className="text-[#6A2A8C]" /> {t.subject}</p>
                                        <Pill tone={t.status === 'Resolved' ? 'green' : t.status === 'In Progress' ? 'purple' : 'amber'}>{t.status}</Pill>
                                    </div>
                                    <p className="mt-0.5 line-clamp-2 text-[13.5px] text-gray-500">{t.message}</p>
                                    {t.adminResponse && <p className="mt-1.5 rounded-lg bg-[#F6F2F9] px-2.5 py-2 text-[13.5px] text-[#2E2238]"><b>Support:</b> {t.adminResponse}</p>}
                                    <p className="mt-1 text-[12.5px] text-gray-400">{formatDate(t.createdAt)}</p>
                                </div>
                            ))}
                        </Card>
                    </div>
                )}
            </div>

            <Sheet
                open={sheet === 'ticket'}
                onClose={() => setSheet(null)}
                icon={TicketPlus}
                title="Raise a Support Ticket"
                subtitle="We usually reply within a few hours"
                footer={<PrimaryButton loading={sending} onClick={submitTicket}>Submit Ticket</PrimaryButton>}
            >
                <div className="space-y-4">
                    <Field label="Subject" optional>
                        <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Payout not received" className={inputClass} />
                    </Field>
                    <Field label="Describe your issue">
                        <textarea rows={5} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Order number, what happened, when…" className={textareaClass} />
                    </Field>
                </div>
            </Sheet>

            <Sheet open={sheet === 'faq'} onClose={() => setSheet(null)} icon={HelpCircle} title="FAQs" subtitle="Quick answers to common questions">
                {!faqs ? <Loading label="Loading…" /> : faqs.length === 0 ? (
                    <p className="py-6 text-center text-[14.5px] text-gray-500">No FAQs yet. Raise a ticket and we'll help.</p>
                ) : (
                    <div className="divide-y divide-[#F3ECF7]">
                        {faqs.map((f) => (
                            <div key={f._id} className="py-1">
                                <button type="button" onClick={() => setOpenFaq(openFaq === f._id ? null : f._id)} className="flex w-full items-center justify-between gap-3 py-2.5 text-left">
                                    <span className="text-[15px] font-semibold">{f.title}</span>
                                    <ChevronDown size={17} className={`shrink-0 text-gray-400 transition-transform ${openFaq === f._id ? 'rotate-180' : ''}`} />
                                </button>
                                {openFaq === f._id && <p className="whitespace-pre-line pb-3 text-[14.5px] leading-relaxed text-[#4B3A57]">{stripHtml(f.content)}</p>}
                            </div>
                        ))}
                    </div>
                )}
            </Sheet>

            <Sheet open={sheet === 'guides'} onClose={() => { setSheet(null); setPlaying(null); }} icon={PlayCircle} title="App Guide & Training" subtitle="Videos and guides for partners">
                {!guides ? <Loading label="Loading…" /> : guides.length === 0 ? (
                    <p className="py-6 text-center text-[14.5px] text-gray-500">No guides yet — check back soon.</p>
                ) : (
                    <div className="space-y-3">
                        {guides.map((g) => {
                            const yt = g.type === 'video' ? youtubeId(g.content) : null;
                            return (
                                <div key={g._id} className="rounded-2xl bg-[#F6F2F9] p-3">
                                    <button type="button" onClick={() => setPlaying(playing === g._id ? null : g._id)} className="flex w-full items-center justify-between gap-3 text-left">
                                        <span className="text-[15px] font-semibold">{g.title}</span>
                                        <PlayCircle size={20} className="shrink-0 text-[#6A2A8C]" />
                                    </button>
                                    {playing === g._id && (
                                        <div className="mt-3">
                                            {g.type === 'video' ? (
                                                <div className="aspect-video overflow-hidden rounded-xl bg-black">
                                                    {yt
                                                        ? <iframe title={g.title} src={`https://www.youtube-nocookie.com/embed/${yt}`} allowFullScreen className="h-full w-full" />
                                                        : <video src={g.content} controls playsInline className="h-full w-full" />}
                                                </div>
                                            ) : (
                                                <p className="whitespace-pre-line text-[14.5px] leading-relaxed text-[#4B3A57]">{stripHtml(g.content)}</p>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </Sheet>
        </div>
    );
};

export default PartnerHelpSupport;
