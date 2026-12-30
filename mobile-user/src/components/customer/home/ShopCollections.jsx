// Port of modules/customer/components/home/ShopCollections.jsx
import React, { useEffect, useState } from 'react';
import { useNavigate } from '../../../lib/nav';
import api from '../../../lib/api';
import { getImageUrl } from '../../../utils/imageUrl';
import SafeImg from '../../common/SafeImg';
import { SectionHeader, LetterTile, titleCase } from './PopularServices';
import { Box, Txt, Btn, Scroll } from '../../ui/primitives';

/**
 * Admin-managed home shelves: one tile per active category from Admin → Store → Categories.
 * Readymade = categories of type "Readymade (Store Item)", Fabric = type "Fabric (Product)".
 */
const useCategories = (types) => {
  const [tiles, setTiles] = useState([]);
  useEffect(() => {
    let alive = true;
    api.get('/products/categories', { params: { type: types, exact: true } })
      .then((res) => {
        const list = (res.data?.data || [])
          .filter((c) => c?.name && c.isActive !== false)
          .map((c) => ({ id: c._id, name: titleCase(c.name), image: c.image ? getImageUrl(c.image) : '' }));
        if (alive) setTiles(list);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [types]);
  return tiles;
};

const storeLink = (type, tile) => {
  const params = new URLSearchParams();
  if (type === 'fabric') params.set('type', 'fabric');
  params.set('category', tile.id);
  params.set('categoryName', tile.name);
  return `/user/store?${params.toString()}`;
};

const Shelf = ({ title, subtitle, to, type, types, width }) => {
  const navigate = useNavigate();
  const tiles = useCategories(types);
  if (!tiles.length) return null;
  const size = { width, height: Math.round(width * 1.25) };
  return (
    <Box className="mt-6">
      <SectionHeader title={title} subtitle={subtitle} to={to} />
      <Scroll horizontal contentClassName="flex gap-2.5 px-4 pb-3 pt-0.5">
        {tiles.map((t) => (
          <Btn
            key={t.id}
            onPress={() => navigate(storeLink(type, t))}
            accessibilityLabel={t.name}
            className="flex flex-col rounded-[14px] bg-white shadow-[0_8px_20px_-14px_rgba(42,15,56,0.6)] ring-1 ring-[#EFE8F4]"
            style={{ width }}
          >
            <Box className="overflow-hidden rounded-t-[14px] bg-[#F6EEFA]" style={size}>
              <SafeImg src={t.image} resolve={false} alt={t.name} className="h-full w-full object-cover" style={size} fallback={<Box style={size}><LetterTile name={t.name} className="flex-1" /></Box>} />
            </Box>
            <Txt className="w-full px-1.5 py-2 text-center text-[13px] font-semibold text-[#1A1523]" numberOfLines={1}>{t.name}</Txt>
          </Btn>
        ))}
      </Scroll>
    </Box>
  );
};

export const ReadymadeCollections = () => (
  <Shelf title="Readymade Collections" subtitle="Shop ready-to-wear suits, kurtis, co-ord sets & more" to="/user/store" type="store_item" types="store_item" width={92} />
);

export const FabricStore = () => (
  <Shelf title="Fabric Store" subtitle="Explore premium fabrics for your custom designs" to="/user/store?type=fabric" type="fabric" types="product,fabric" width={112} />
);
