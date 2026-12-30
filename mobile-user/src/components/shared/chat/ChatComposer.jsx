// Port of shared/components/chat/ChatComposer.jsx. Voice notes can be played here; recording one needs a
// native audio module the app does not ship, so the mic button of the web is left out.
import React, { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Send, Paperclip, X, Play, Pause, Video as VideoIcon } from 'lucide-react-native';
import { alert } from '../../../lib/alert';
import { pickImage } from '../../../lib/files';
import { getImageUrl } from '../../../utils/imageUrl';
import Spin from '../../ui/Spin';
import { Box, Txt, Btn, I, Img, Input, Scroll } from '../../ui/primitives';

const MAX_FILES = 10;
const MAX_IMAGE_MB = 15;
const MAX_VIDEO_MB = 100;

const formatDuration = (seconds) => {
  const s = Math.max(0, Math.round(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Uploads one file through /upload and returns its public URL */
const uploadFile = async (api, file) => {
  const fd = new FormData();
  fd.append('folder', 'chat');
  fd.append('file', file);
  const res = await api.post('/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
  if (!res.data?.success || !res.data.data) throw new Error(res.data?.message || 'Upload failed');
  return res.data.data;
};

const VoiceNote = ({ url, duration }) => {
  const player = useVideoPlayer(getImageUrl(url), (p) => { p.timeUpdateEventInterval = 0.25; });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const time = useEvent(player, 'timeUpdate', { currentTime: 0 });
  const progress = time?.currentTime || 0;
  const total = duration || (Number.isFinite(player.duration) ? player.duration : 0);
  const toggle = () => {
    if (isPlaying) { player.pause(); return; }
    if (total && progress >= total - 0.3) player.replay();
    player.play();
  };
  return (
    <Box className="flex items-center gap-2.5 py-0.5" style={{ width: 230 }}>
      <Btn onPress={toggle} accessibilityLabel={isPlaying ? 'Pause voice message' : 'Play voice message'} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#6A2A8C]">
        <I icon={isPlaying ? Pause : Play} size={18} color="#fff" />
      </Btn>
      <Box className="min-w-0 flex-1">
        <Box className="h-1.5 overflow-hidden rounded-full bg-[#D9C4E6]">
          <Box className="h-full rounded-full bg-[#6A2A8C]" style={{ width: `${total ? Math.min(100, (progress / total) * 100) : 0}%` }} />
        </Box>
        <Txt className="mt-1 text-[12px] text-gray-500">{formatDuration(isPlaying || progress ? progress : total)}</Txt>
      </Box>
    </Box>
  );
};

const ChatVideo = ({ url }) => {
  const player = useVideoPlayer(getImageUrl(url));
  return <VideoView player={player} style={{ width: 230, height: 230, borderRadius: 12, backgroundColor: '#000' }} contentFit="contain" nativeControls />;
};

const PhotoViewer = ({ url, onClose }) => {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)' }}>
        <Img src={getImageUrl(url)} style={{ flex: 1, margin: 16 }} contentFit="contain" />
        <View style={{ position: 'absolute', right: 16, top: insets.top + 12 }}>
          <Btn onPress={onClose} accessibilityLabel="Close" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20">
            <I icon={X} size={22} color="#fff" />
          </Btn>
        </View>
      </Pressable>
    </Modal>
  );
};

/** Photos, videos and voice notes inside a chat bubble */
export const ChatAttachments = ({ attachments }) => {
  const [openImage, setOpenImage] = useState(null);
  if (!attachments?.length) return null;
  const images = attachments.filter((a) => a.kind === 'image');
  const others = attachments.filter((a) => a.kind !== 'image');
  const many = images.length > 1;
  const size = many ? 113 : 230;
  return (
    <Box className="space-y-1.5">
      {images.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, width: 230 }}>
          {images.map((a) => (
            <Pressable key={a.url} onPress={() => setOpenImage(a.url)} accessibilityLabel="Open photo" style={{ width: size, height: size, borderRadius: 12, overflow: 'hidden' }}>
              <Img src={getImageUrl(a.url)} style={{ width: size, height: size }} contentFit="cover" />
            </Pressable>
          ))}
        </View>
      )}
      {others.map((a) => (a.kind === 'video' ? <ChatVideo key={a.url} url={a.url} /> : <VoiceNote key={a.url} url={a.url} duration={a.duration} />))}
      {openImage && <PhotoViewer url={openImage} onClose={() => setOpenImage(null)} />}
    </Box>
  );
};

/** Message box with photo/video attachments. onSend({ message, attachments }) may throw to keep the draft. */
const ChatComposer = ({ api, onSend, placeholder = 'Type a message…' }) => {
  const [text, setText] = useState('');
  const [pending, setPending] = useState([]); // { id, file, kind }
  const [busy, setBusy] = useState('');

  const addFiles = async () => {
    const left = MAX_FILES - pending.length;
    if (left <= 0) { alert(`You can send up to ${MAX_FILES} files at once`); return; }
    const files = await pickImage({ multiple: true, video: true, limit: left });
    const next = [];
    for (const file of files) {
      const kind = file.type?.startsWith('video/') ? 'video' : 'image';
      const limit = kind === 'video' ? MAX_VIDEO_MB : MAX_IMAGE_MB;
      if (file.size > limit * 1024 * 1024) { alert(`${file.name} is larger than ${limit} MB`); continue; }
      next.push({ id: `${Date.now()}-${Math.random()}`, file, kind });
    }
    setPending((prev) => [...prev, ...next].slice(0, MAX_FILES));
  };

  const submit = async () => {
    const message = text.trim();
    if ((!message && pending.length === 0) || busy) return;
    try {
      const attachments = [];
      if (pending.length) setBusy('Uploading…');
      for (const p of pending) {
        attachments.push({ kind: p.kind, url: await uploadFile(api, p.file), name: p.file.name });
      }
      setBusy('Sending…');
      await onSend({ message, attachments });
      setPending([]);
      setText('');
    } catch (err) {
      alert(err.response?.data?.message || err.message || 'Failed to send message');
    } finally {
      setBusy('');
    }
  };

  const canSend = !!text.trim() || pending.length > 0;
  return (
    <Box className="w-full">
      {pending.length > 0 && (
        <Scroll horizontal contentClassName="flex gap-2 pb-2">
          {pending.map((p) => (
            <Box key={p.id} className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-[#F6F2F9] border border-[#EADBF2]">
              {p.kind === 'image'
                ? <Img src={p.file.uri} className="h-full w-full object-cover" />
                : <Box className="flex h-full w-full items-center justify-center"><I icon={VideoIcon} size={24} color="#6A2A8C" /></Box>}
              {!busy && (
                <Btn onPress={() => setPending((prev) => prev.filter((x) => x.id !== p.id))} accessibilityLabel="Remove" className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60">
                  <I icon={X} size={13} color="#fff" />
                </Btn>
              )}
            </Box>
          ))}
        </Scroll>
      )}
      <Box className="flex items-center gap-2">
        <Box className="flex h-12 flex-1 items-center rounded-full bg-[#F6F2F9] pl-2 pr-5">
          <Btn onPress={addFiles} disabled={!!busy} accessibilityLabel="Attach photo or video" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full disabled:opacity-40">
            <I icon={Paperclip} size={19} color="#6A2A8C" />
          </Btn>
          <Input
            value={text}
            onChangeText={setText}
            placeholder={busy || placeholder}
            placeholderTextColor="#A79BB2"
            editable={!busy}
            returnKeyType="send"
            onSubmitEditing={submit}
            className="h-full min-w-0 flex-1 bg-transparent pl-1.5 text-[16px] text-[#1E1529]"
          />
        </Box>
        <Btn onPress={submit} disabled={!canSend || !!busy} accessibilityLabel="Send" className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#6A2A8C] ${canSend || busy ? '' : 'opacity-40'}`}>
          {busy ? <Spin size={18} color="#fff" /> : <I icon={Send} size={18} color="#fff" />}
        </Btn>
      </Box>
    </Box>
  );
};

export default ChatComposer;
