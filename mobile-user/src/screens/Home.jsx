// Port of modules/customer/pages/Home.jsx
import React from 'react';
import Screen from '../components/common/Screen';
import { HomeTopRow, HomeSearchRow } from '../components/customer/HomeHeader';
import HomeHero from '../components/customer/home/HomeHero';
import CategoryRail from '../components/customer/home/CategoryRail';
import PopularServices from '../components/customer/home/PopularServices';
import { ReadymadeCollections, FabricStore } from '../components/customer/home/ShopCollections';
import FeaturedTailors from '../components/customer/home/FeaturedTailors';
import BulkOrderPromo from '../components/customer/home/BulkOrderPromo';
import HomeBottomSections from '../components/customer/home/HomeBottomSections';
import ActiveOrderBanner, { useActiveOrder } from '../components/customer/ActiveOrderBanner';
import BottomNav from '../components/customer/BottomNav';
import { Scroll } from '../components/ui/primitives';

const Home = () => {
  const active = useActiveOrder();
  return (
    <Screen className="bg-white" bottom={false}>
      {/* The search row (second child) stays pinned while the rest scrolls */}
      <Scroll className="flex-1 bg-white" contentClassName={`bg-white font-sans ${active.order ? 'pb-48' : 'pb-28'}`} stickyHeaderIndices={[1]}>
        <HomeTopRow />
        <HomeSearchRow />
        <HomeHero />
        <CategoryRail />
        <PopularServices />
        <ReadymadeCollections />
        <FabricStore />
        <FeaturedTailors />
        <BulkOrderPromo />
        <HomeBottomSections />
      </Scroll>
      <ActiveOrderBanner {...active} />
      <BottomNav />
    </Screen>
  );
};

export default Home;
