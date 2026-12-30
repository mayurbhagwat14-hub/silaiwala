// Port of modules/customer/components/store/ProductGallery.jsx: swipeable hero, thumbnails, tap for the full-screen viewer.
import React, { useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X, Expand } from 'lucide-react-native';
import { getImageUrl } from '../../../utils/imageUrl';
import { Box, Txt, Btn, I, Img, Scroll } from '../../ui/primitives';

const FALLBACK = 'https://placehold.co/600x750/e6e8f0/843d9b?text=Product';

/** Paged strip that follows `index` (thumbnail taps) and reports swipes. */
const Slides = ({ urls, index, onIndexChange, width, height, alt, contentFit, onPressSlide }) => {
  const ref = useRef(null);
  const shown = useRef(index);
  useEffect(() => {
    if (shown.current === index) return;
    shown.current = index;
    ref.current?.scrollTo({ x: index * width, animated: true });
  }, [index, width]);
  return (
    <ScrollView
      ref={ref}
      horizontal
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      contentOffset={{ x: index * width, y: 0 }}
      onMomentumScrollEnd={(e) => {
        const i = Math.max(0, Math.min(urls.length - 1, Math.round(e.nativeEvent.contentOffset.x / width)));
        shown.current = i;
        onIndexChange(i);
      }}
      style={{ width, height }}
    >
      {urls.map((src, i) => (
        <Pressable key={i} onPress={onPressSlide ? () => onPressSlide(i) : undefined} accessibilityLabel={`${alt} ${i + 1}`} style={{ width, height }}>
          <Img src={src} fallback={FALLBACK} style={{ width, height }} contentFit={contentFit} />
        </Pressable>
      ))}
    </ScrollView>
  );
};

const Viewer = ({ urls, alt, index, onIndexChange, onClose }) => {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  return (
    <Modal visible statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <Box className="flex items-center justify-between px-3 pb-2 pt-3">
          <Txt className="rounded-full bg-white/10 px-3 py-1 text-[13.5px] font-semibold text-white">{index + 1} / {urls.length}</Txt>
          <Btn onPress={onClose} accessibilityLabel="Close" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10">
            <I icon={X} size={20} color="#fff" />
          </Btn>
        </Box>
        <View style={{ flex: 1 }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
          {height > 0 && <Slides urls={urls} index={index} onIndexChange={onIndexChange} width={width} height={height} alt={alt} contentFit="contain" />}
        </View>
        {urls.length > 1 && (
          <Scroll horizontal style={{ flexGrow: 0 }} contentClassName="flex gap-2 px-3 pb-4 pt-3">
            {urls.map((src, i) => (
              <Btn key={i} onPress={() => onIndexChange(i)} className={`h-14 w-12 shrink-0 overflow-hidden rounded-lg border-2 ${i === index ? 'border-white' : 'border-transparent opacity-50'}`}>
                <Img src={src} fallback={FALLBACK} className="h-full w-full object-cover" />
              </Btn>
            ))}
          </Scroll>
        )}
      </View>
    </Modal>
  );
};

/** images: raw paths; overlay: buttons on top of the hero; badge: chip bottom-right (rating). */
const ProductGallery = ({ images = [], alt = 'Product', overlay, badge }) => {
  const { width, height: screenH } = useWindowDimensions();
  const height = Math.min(screenH * 0.58, 460);
  const urls = (images.length ? images : [FALLBACK]).map((src) => getImageUrl(src) || FALLBACK);
  const [index, setIndex] = useState(0);
  const [viewer, setViewer] = useState(false);
  const first = urls[0];
  useEffect(() => { setIndex(0); }, [first]);

  return (
    <Box>
      <Box className="relative w-full overflow-hidden bg-[#F4F1F6]" style={{ height }}>
        <Slides key={first} urls={urls} index={index} onIndexChange={setIndex} width={width} height={height} alt={alt} contentFit="cover" onPressSlide={(i) => { setIndex(i); setViewer(true); }} />
        {overlay ? <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>{overlay}</View> : null}
        <View pointerEvents="none" style={{ position: 'absolute', left: 14, right: 14, bottom: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Box className="flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1">
            <I icon={Expand} size={11} color="#fff" />
            <Txt className="text-[12.5px] font-semibold text-white">{urls.length > 1 ? `${index + 1}/${urls.length}` : 'Tap to zoom'}</Txt>
          </Box>
          {urls.length > 1 && (
            <Box className="flex gap-1.5">
              {urls.map((_, i) => <Box key={i} className={`h-1.5 rounded-full ${i === index ? 'w-5 bg-white' : 'w-1.5 bg-white/60'}`} />)}
            </Box>
          )}
          {badge}
        </View>
      </Box>
      {urls.length > 1 && (
        <Scroll horizontal contentClassName="flex gap-2 px-4 pt-3">
          {urls.map((src, i) => (
            <Btn key={i} onPress={() => setIndex(i)} className={`h-14 w-12 shrink-0 overflow-hidden rounded-xl border-2 bg-white ${i === index ? 'border-primary' : 'border-transparent opacity-70'}`}>
              <Img src={src} fallback={FALLBACK} className="h-full w-full object-cover" />
            </Btn>
          ))}
        </Scroll>
      )}
      {viewer && <Viewer urls={urls} alt={alt} index={index} onIndexChange={setIndex} onClose={() => setViewer(false)} />}
    </Box>
  );
};

export default ProductGallery;
