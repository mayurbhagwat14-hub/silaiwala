// Port of components/Common/SafeImg.jsx: image with a clean fallback when src is missing or fails.
import React, { useEffect, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react-native';
import { getImageUrl } from '../../utils/imageUrl';
import { Box, Txt, Img, I } from '../ui/primitives';

const SafeImg = ({ src, alt = '', className = '', fallback = null, fallbackText = '', hideOnError = false, resolve = true, ...rest }) => {
  const resolved = resolve ? getImageUrl(src) : (src || '');
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [resolved]);

  if (!resolved || failed) {
    if (hideOnError) return null;
    if (fallback !== null) return fallback;
    return (
      <Box className={`flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#F4EBF9] to-[#E6D6F2] ${className}`}>
        {fallbackText
          ? <Txt className="text-xl font-bold uppercase text-[#843D9B]/50">{String(fallbackText).charAt(0)}</Txt>
          : <I icon={ImageIcon} size={20} strokeWidth={1.6} color="rgba(132,61,155,0.5)" />}
      </Box>
    );
  }
  return <Img src={resolved} alt={alt} className={className} onError={() => setFailed(true)} {...rest} />;
};

export default SafeImg;
