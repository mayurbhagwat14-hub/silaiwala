import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Send, Loader2, Paperclip, Mic, X, Trash2, Play, Pause, Video as VideoIcon } from 'lucide-react';

const MAX_FILES = 10;
const MAX_IMAGE_MB = 15;
const MAX_VIDEO_MB = 100;
const MAX_VOICE_SECONDS = 5 * 60;

const formatDuration = (seconds) => {
    const s = Math.max(0, Math.round(seconds || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Uploads one file through /upload and returns its public URL */
const uploadFile = async (api, file, fileName) => {
    const fd = new FormData();
    fd.append('folder', 'chat');
    fd.append('file', file, fileName || file.name);
    const res = await api.post('/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
    if (!res.data?.success || !res.data.data) throw new Error(res.data?.message || 'Upload failed');
    return res.data.data;
};

/** Best recording format this browser supports (Chrome/Android: webm, Safari/iOS: mp4) */
const pickAudioFormat = () => {
    const options = [
        { mime: 'audio/webm;codecs=opus', ext: 'webm' },
        { mime: 'audio/webm', ext: 'webm' },
        { mime: 'audio/mp4', ext: 'm4a' },
        { mime: 'audio/ogg;codecs=opus', ext: 'ogg' },
    ];
    if (typeof MediaRecorder === 'undefined') return null;
    return options.find((o) => MediaRecorder.isTypeSupported?.(o.mime)) || { mime: '', ext: 'webm' };
};

// ─────────────────────────── Message attachments ───────────────────────────

const VoiceNote = ({ url, duration, mine }) => {
    const audioRef = useRef(null);
    const [playing, setPlaying] = useState(false);
    const [progress, setProgress] = useState(0);
    const [total, setTotal] = useState(duration || 0);

    const toggle = () => {
        const a = audioRef.current;
        if (!a) return;
        if (a.paused) a.play().catch(() => {});
        else a.pause();
    };

    return (
        <div className="flex w-[230px] max-w-full items-center gap-2.5 py-0.5">
            <button
                type="button"
                onClick={toggle}
                aria-label={playing ? 'Pause voice message' : 'Play voice message'}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${mine ? 'bg-white/90 text-[#6A2A8C]' : 'bg-[#6A2A8C] text-white'}`}
            >
                {playing ? <Pause size={18} /> : <Play size={18} className="ml-0.5" />}
            </button>
            <div className="min-w-0 flex-1">
                <div className={`h-1.5 overflow-hidden rounded-full ${mine ? 'bg-white/40' : 'bg-[#D9C4E6]'}`}>
                    <div className={`h-full rounded-full ${mine ? 'bg-white' : 'bg-[#6A2A8C]'}`} style={{ width: `${total ? Math.min(100, (progress / total) * 100) : 0}%` }} />
                </div>
                <p className={`mt-1 text-[12px] ${mine ? 'text-white/80' : 'text-gray-500'}`}>
                    {formatDuration(playing || progress ? progress : total)}
                </p>
            </div>
            <audio
                ref={audioRef}
                src={url}
                preload="metadata"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => { setPlaying(false); setProgress(0); }}
                onTimeUpdate={(e) => setProgress(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => { if (Number.isFinite(e.currentTarget.duration)) setTotal(e.currentTarget.duration); }}
                className="hidden"
            />
        </div>
    );
};

const Lightbox = ({ url, onClose }) =>
    createPortal(
        <div className="fixed inset-0 z-[500] flex items-center justify-center bg-black/90 p-4" onClick={onClose} role="dialog" aria-modal="true">
            <button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-[max(env(safe-area-inset-top),16px)] flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white">
                <X size={22} />
            </button>
            <img src={url} alt="" className="max-h-full max-w-full rounded-lg object-contain" onClick={(e) => e.stopPropagation()} />
        </div>,
        document.body
    );

/** Photos, videos and voice notes inside a chat bubble */
export const ChatAttachments = ({ attachments, mine = false }) => {
    const [openImage, setOpenImage] = useState(null);
    if (!attachments?.length) return null;
    const images = attachments.filter((a) => a.kind === 'image');
    const others = attachments.filter((a) => a.kind !== 'image');

    return (
        <div className="space-y-1.5">
            {images.length > 0 && (
                <div className={`grid gap-1 ${images.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    {images.map((a) => (
                        <button key={a.url} type="button" onClick={() => setOpenImage(a.url)} className="overflow-hidden rounded-xl">
                            <img src={a.url} alt="Photo" loading="lazy" className={`w-full object-cover ${images.length > 1 ? 'aspect-square' : 'max-h-72'}`} />
                        </button>
                    ))}
                </div>
            )}
            {others.map((a) =>
                a.kind === 'video' ? (
                    <video key={a.url} src={a.url} controls playsInline preload="metadata" className="max-h-72 w-full rounded-xl bg-black" />
                ) : (
                    <VoiceNote key={a.url} url={a.url} duration={a.duration} mine={mine} />
                )
            )}
            {openImage && <Lightbox url={openImage} onClose={() => setOpenImage(null)} />}
        </div>
    );
};

// ─────────────────────────────── Composer ───────────────────────────────

/**
 * Message box with photo/video attachments and voice recording.
 * @param {object}   api        axios instance of the current app
 * @param {Function} onSend     async ({ message, attachments }) => void; throw to keep the draft
 * @param {Function} onError    (text) => void
 * @param {'customer'|'tailor'} [tone]
 */
const ChatComposer = ({ api, onSend, onError, placeholder = 'Type a message…', tone = 'customer' }) => {
    const [text, setText] = useState('');
    const [pending, setPending] = useState([]); // { id, file, kind, preview }
    const [busy, setBusy] = useState('');       // '' | 'Uploading…' | 'Sending…'
    const [recording, setRecording] = useState(null); // { seconds }
    const fileInputRef = useRef(null);
    const recorderRef = useRef(null);
    const chunksRef = useRef([]);
    const timerRef = useRef(null);
    const startedAtRef = useRef(0);
    const cancelRef = useRef(false);

    const accent = tone === 'tailor' ? 'bg-gradient-to-br from-[#843D9B] to-[#6a317c]' : 'bg-[#6A2A8C]';

    // Free object URLs and the microphone when leaving the chat
    useEffect(() => () => {
        pending.forEach((p) => URL.revokeObjectURL(p.preview));
        clearInterval(timerRef.current);
        recorderRef.current?.stream?.getTracks().forEach((t) => t.stop());
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const report = (msg) => (onError ? onError(msg) : alert(msg));

    const addFiles = (fileList) => {
        const files = Array.from(fileList || []);
        const next = [];
        for (const file of files) {
            const kind = file.type.startsWith('video/') ? 'video' : file.type.startsWith('image/') ? 'image' : null;
            if (!kind) { report(`${file.name} is not a photo or video`); continue; }
            const limit = kind === 'video' ? MAX_VIDEO_MB : MAX_IMAGE_MB;
            if (file.size > limit * 1024 * 1024) { report(`${file.name} is larger than ${limit} MB`); continue; }
            next.push({ id: `${Date.now()}-${Math.random()}`, file, kind, preview: URL.createObjectURL(file) });
        }
        setPending((prev) => {
            const merged = [...prev, ...next];
            if (merged.length > MAX_FILES) {
                report(`You can send up to ${MAX_FILES} files at once`);
                merged.slice(MAX_FILES).forEach((p) => URL.revokeObjectURL(p.preview));
            }
            return merged.slice(0, MAX_FILES);
        });
    };

    const removePending = (id) =>
        setPending((prev) => {
            const item = prev.find((p) => p.id === id);
            if (item) URL.revokeObjectURL(item.preview);
            return prev.filter((p) => p.id !== id);
        });

    const submit = async (e) => {
        e?.preventDefault();
        const message = text.trim();
        if ((!message && pending.length === 0) || busy) return;
        try {
            let attachments = [];
            if (pending.length) {
                setBusy('Uploading…');
                attachments = [];
                for (const p of pending) {
                    const url = await uploadFile(api, p.file);
                    attachments.push({ kind: p.kind, url, name: p.file.name });
                }
            }
            setBusy('Sending…');
            await onSend({ message, attachments });
            pending.forEach((p) => URL.revokeObjectURL(p.preview));
            setPending([]);
            setText('');
        } catch (err) {
            report(err.response?.data?.message || err.message || 'Failed to send message');
        } finally {
            setBusy('');
        }
    };

    // ── Voice ──
    const stopTimer = () => { clearInterval(timerRef.current); timerRef.current = null; };

    const startRecording = async () => {
        const format = pickAudioFormat();
        if (!format || !navigator.mediaDevices?.getUserMedia) {
            report('Voice messages are not supported in this browser');
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const recorder = new MediaRecorder(stream, format.mime ? { mimeType: format.mime } : undefined);
            chunksRef.current = [];
            cancelRef.current = false;
            recorder.ondataavailable = (ev) => { if (ev.data?.size) chunksRef.current.push(ev.data); };
            recorder.onstop = async () => {
                stream.getTracks().forEach((t) => t.stop());
                stopTimer();
                const seconds = (Date.now() - startedAtRef.current) / 1000;
                setRecording(null);
                if (cancelRef.current || !chunksRef.current.length) return;
                if (seconds < 1) { report('Hold on a little longer to record a voice message'); return; }
                const type = recorder.mimeType || format.mime || 'audio/webm';
                const blob = new Blob(chunksRef.current, { type });
                const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
                try {
                    setBusy('Sending…');
                    const url = await uploadFile(api, blob, `voice-${Date.now()}.${ext}`);
                    await onSend({ message: '', attachments: [{ kind: 'audio', url, duration: Math.round(seconds) }] });
                } catch (err) {
                    report(err.response?.data?.message || err.message || 'Failed to send voice message');
                } finally {
                    setBusy('');
                }
            };
            recorderRef.current = recorder;
            startedAtRef.current = Date.now();
            recorder.start();
            setRecording({ seconds: 0 });
            timerRef.current = setInterval(() => {
                const s = (Date.now() - startedAtRef.current) / 1000;
                if (s >= MAX_VOICE_SECONDS) recorder.state === 'recording' && recorder.stop();
                setRecording({ seconds: s });
            }, 250);
        } catch (err) {
            report(err?.name === 'NotAllowedError'
                ? 'Allow microphone access in your browser settings to send voice messages'
                : 'Could not start recording');
        }
    };

    const finishRecording = (cancel) => {
        cancelRef.current = cancel;
        if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    };

    const canSend = !!text.trim() || pending.length > 0;

    return (
        <div className="mx-auto w-full max-w-3xl">
            {/* Selected photos / videos */}
            {pending.length > 0 && (
                <div className="no-scrollbar mb-2 flex gap-2 overflow-x-auto pb-1">
                    {pending.map((p) => (
                        <div key={p.id} className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-[#F6F2F9] ring-1 ring-[#EADBF2]">
                            {p.kind === 'image' ? (
                                <img src={p.preview} alt="" className="h-full w-full object-cover" />
                            ) : (
                                <>
                                    <video src={p.preview} muted playsInline className="h-full w-full object-cover" />
                                    <span className="absolute bottom-1 left-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white"><VideoIcon size={11} /></span>
                                </>
                            )}
                            {!busy && (
                                <button
                                    type="button"
                                    onClick={() => removePending(p.id)}
                                    aria-label="Remove"
                                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white"
                                >
                                    <X size={13} />
                                </button>
                            )}
                        </div>
                    ))}
                </div>
            )}

            {recording ? (
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => finishRecording(true)}
                        aria-label="Cancel recording"
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-500"
                    >
                        <Trash2 size={19} />
                    </button>
                    <div className="flex h-12 flex-1 items-center gap-2.5 rounded-full bg-[#F6F2F9] px-5">
                        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" />
                        <span className="text-[15.5px] font-semibold tabular-nums text-[#1E1529]">{formatDuration(recording.seconds)}</span>
                        <span className="truncate text-[13.5px] text-gray-500">Recording…</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => finishRecording(false)}
                        aria-label="Send voice message"
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white active:scale-95 ${accent}`}
                    >
                        <Send size={18} className="ml-0.5" />
                    </button>
                </div>
            ) : (
                <form onSubmit={submit} className="flex items-center gap-2">
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*,video/*"
                        multiple
                        className="hidden"
                        onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }}
                    />
                    <div className="flex h-12 flex-1 items-center rounded-full border border-transparent bg-[#F6F2F9] pl-2 pr-5 focus-within:border-[#6A2A8C] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#6A2A8C]/10">
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={!!busy}
                            aria-label="Attach photo or video"
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#6A2A8C] hover:bg-[#EEE2F6] disabled:opacity-40"
                        >
                            <Paperclip size={19} />
                        </button>
                        <input
                            type="text"
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                            placeholder={busy || placeholder}
                            disabled={!!busy}
                            className="h-full min-w-0 flex-1 bg-transparent pl-1.5 text-[16px] outline-none placeholder:text-[#A79BB2]"
                        />
                    </div>
                    {canSend || busy ? (
                        <button
                            type="submit"
                            disabled={!!busy}
                            aria-label="Send"
                            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white transition-all active:scale-95 disabled:opacity-70 ${accent}`}
                        >
                            {busy ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} className="ml-0.5" />}
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={startRecording}
                            aria-label="Record voice message"
                            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white transition-all active:scale-95 ${accent}`}
                        >
                            <Mic size={20} />
                        </button>
                    )}
                </form>
            )}
        </div>
    );
};

export default ChatComposer;
