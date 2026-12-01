import React, { useEffect, useState } from 'react';
import { Play, BookOpen, Ruler, GraduationCap } from 'lucide-react';
import api from '../../../shared/utils/api';
import { API_URL } from '../../../config/constants';
import { PageHeader, Screen, Card, Loading, Sheet, EmptyState } from '../components/ui';
import ExecutiveMeasurementGuideModal from '../components/ExecutiveMeasurementGuideModal';

const GUIDE_VIDEO_SLUG = 'measurement-guide-video';

const youtubeId = (url = '') => {
    const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/);
    return m ? m[1] : null;
};

const mediaUrl = (raw = '') => {
    const url = raw.trim();
    if (/^https?:\/\//.test(url)) return url;
    const file = url.includes('/uploads/') ? url.split('/uploads/')[1] : url.replace(/^\/+/, '');
    return `${API_URL}/uploads/${file}`;
};

const fmtDuration = (secs) => {
    if (!Number.isFinite(secs) || secs <= 0) return null;
    const m = Math.floor(secs / 60);
    const s = Math.round(secs % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

const stripHtml = (html = '') => html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();

/** Thumbnail: YouTube still, first frame of an uploaded video, or an icon tile */
const Thumb = ({ item, onDuration }) => {
    const yt = item.type === 'video' ? youtubeId(item.content) : null;
    if (yt) {
        return <img src={`https://img.youtube.com/vi/${yt}/mqdefault.jpg`} alt="" className="h-full w-full object-cover" loading="lazy" />;
    }
    if (item.type === 'video' && item.content) {
        return (
            <video
                src={`${mediaUrl(item.content)}#t=1`}
                preload="metadata"
                muted
                playsInline
                onLoadedMetadata={(e) => onDuration?.(e.currentTarget.duration)}
                className="h-full w-full object-cover"
            />
        );
    }
    const Icon = item.icon || BookOpen;
    return (
        <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#EEE2F6] to-[#F8F2FB] text-[#6A2A8C]">
            <Icon size={30} strokeWidth={1.6} />
        </span>
    );
};

const TrainingRow = ({ item, onOpen }) => {
    const [duration, setDuration] = useState(null);
    const isVideo = item.type === 'video' || item.builtIn;
    return (
        <Card className="flex items-center gap-3 p-2.5" onClick={onOpen}>
            <div className="h-[62px] w-[86px] shrink-0 overflow-hidden rounded-xl bg-[#F5EEF9]">
                <Thumb item={item} onDuration={(d) => setDuration(fmtDuration(d))} />
            </div>
            <p className="min-w-0 flex-1 text-[13.5px] font-semibold leading-snug line-clamp-2">{item.title}</p>
            <span className="flex shrink-0 items-center gap-1 pr-1 text-[12px] font-semibold text-[#6A2A8C]">
                {isVideo ? <Play size={13} fill="currentColor" /> : <BookOpen size={14} />}
                {isVideo ? duration || 'Watch' : 'Read'}
            </span>
        </Card>
    );
};

const Training = () => {
    const [items, setItems] = useState(null);
    const [guideOpen, setGuideOpen] = useState(false);
    const [active, setActive] = useState(null);

    useEffect(() => {
        api.get(`/cms/content?category=executive&t=${Date.now()}`)
            .then((res) => {
                const list = (res.data?.data || []).filter(
                    (c) => ['video', 'guide'].includes(c.type) && c.category === 'executive' && c.slug !== GUIDE_VIDEO_SLUG
                );
                setItems(list);
            })
            .catch(() => setItems([]));
    }, []);

    const builtIn = { _id: 'builtin', builtIn: true, type: 'video', title: 'How to Take Accurate Measurements', icon: Ruler };
    const all = items ? [builtIn, ...items] : null;

    const open = (item) => (item.builtIn ? setGuideOpen(true) : setActive(item));
    const activeYt = active?.type === 'video' ? youtubeId(active.content) : null;

    return (
        <Screen>
            <PageHeader title="Training & Guidelines" backTo="/executive/dashboard" />
            <div className="space-y-3 px-4">
                {!all ? (
                    <Loading label="Loading trainings…" />
                ) : (
                    <>
                        {all.map((item) => <TrainingRow key={item._id} item={item} onOpen={() => open(item)} />)}
                        {items.length === 0 && (
                            <EmptyState icon={GraduationCap} title="More trainings coming soon" subtitle="Your admin can add videos and guides for executives." />
                        )}
                    </>
                )}
            </div>

            <ExecutiveMeasurementGuideModal isOpen={guideOpen} onClose={() => setGuideOpen(false)} />

            <Sheet open={Boolean(active)} onClose={() => setActive(null)} title={active?.title || ''}>
                {active?.type === 'video' ? (
                    <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
                        {activeYt ? (
                            <iframe
                                title={active.title}
                                src={`https://www.youtube-nocookie.com/embed/${activeYt}?autoplay=1`}
                                allow="autoplay; encrypted-media; picture-in-picture"
                                allowFullScreen
                                className="h-full w-full"
                            />
                        ) : (
                            <video src={mediaUrl(active.content)} controls autoPlay playsInline className="h-full w-full" />
                        )}
                    </div>
                ) : active ? (
                    <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-[#4B3A57]">{stripHtml(active.content)}</p>
                ) : null}
            </Sheet>
        </Screen>
    );
};

export default Training;
