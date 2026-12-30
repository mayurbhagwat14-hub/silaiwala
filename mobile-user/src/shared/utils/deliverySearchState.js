// Same rules as the web app: shared/utils/deliverySearchState.js
/**
 * Decides what the delivery widget should show for an order. Every screen (customer, tailor,
 * admin) uses this, so they all agree on when "Searching for Delivery Partner" appears.
 *
 * Backend source of truth: `order.deliverySearch = { cycle, state, startedAt }`
 *   state: 'searching' | 'escalated' | 'idle'   (see backend/src/utils/deliveryAssignment.js)
 *
 * Returned `kind`:
 *   'hidden'      – no delivery leg is active (e.g. order is being stitched)
 *   'searching'   – broadcast is live, waiting for a partner to accept
 *   'escalated'   – nobody accepted; our team (admin) is assigning a partner
 *   'tracking'    – a partner is assigned / on the way
 *   'tailor-self' – tailor is delivering the order personally
 */

const TERMINAL_STATUSES = ['delivered', 'product-delivered', 'order-completed', 'cancelled', 'fabric-delivered', 'fabric-received'];
const PICKUP_STATUSES = ['fabric-ready-for-pickup', 'fabric-picked-up'];
const DROPOFF_STATUSES = ['ready', 'ready-for-pickup', 'ready-for-delivery', 'out-for-delivery'];
const PARTNER_ON_JOB = ['assigned', 'accepted', 'reached-pickup', 'picked-up', 'reached-dropoff'];
const NON_PARTNER_DROPOFF = ['self', 'shiprocket', 'tailor'];

const HIDDEN = { kind: 'hidden', cycle: null };

export const getDeliveryView = (order) => {
    if (!order || TERMINAL_STATUSES.includes(order.status)) return HIDDEN;

    if (order.deliveryMethod === 'tailor' && order.status === 'out-for-delivery') {
        return { kind: 'tailor-self', cycle: 'dropoff' };
    }

    let cycle = null;
    if (PICKUP_STATUSES.includes(order.status)) cycle = 'pickup';
    else if (DROPOFF_STATUSES.includes(order.status)) cycle = 'dropoff';
    if (!cycle) return HIDDEN;

    if (cycle === 'pickup' && order.fabricDeliveryPreference === 'self') return HIDDEN;
    if (cycle === 'dropoff' && NON_PARTNER_DROPOFF.includes(order.deliveryMethod)) return HIDDEN;

    const partner = cycle === 'pickup'
        ? order.pickupPartner || order.deliveryPartner
        : order.dropoffPartner || order.deliveryPartner;
    const partnerStatus = cycle === 'pickup' ? order.pickupDeliveryStatus : order.dropoffDeliveryStatus;

    if (partner && (PARTNER_ON_JOB.includes(partnerStatus) || order.status === 'out-for-delivery')) {
        return { kind: 'tracking', cycle, partnerStatus };
    }

    const search = order.deliverySearch;
    if (search?.state && search.cycle === cycle) {
        if (search.state === 'searching') return { kind: 'searching', cycle, startedAt: search.startedAt };
        if (search.state === 'escalated') return { kind: 'escalated', cycle, startedAt: search.startedAt };
        return HIDDEN; // 'idle' with no partner on the job
    }

    // Orders created before `deliverySearch` existed: only these states always mean a live broadcast.
    if (cycle === 'dropoff' && order.deliveryMethod === 'manual') return { kind: 'escalated', cycle };
    if (['fabric-ready-for-pickup', 'ready-for-delivery'].includes(order.status) && (!partnerStatus || partnerStatus === 'pending')) {
        return { kind: 'searching', cycle };
    }
    return HIDDEN;
};

export const shouldShowDeliveryWidget = (order) => getDeliveryView(order).kind !== 'hidden';
