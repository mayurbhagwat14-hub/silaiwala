const cron = require("node-cron");

let escalationRunning = false;

const initCronJobs = () => {
    // ── Background Cron Jobs (every minute) ──
    // 1. Delivery partner search: if nobody accepted within 5 min, rebroadcast with a wider
    //    radius (+10 km, up to 35 km). After the max radius the admin is asked to assign.
    // 2. Admin escalation: if no delivery partner / measurement executive accepted a request
    //    within Admin → Settings → "Alert Admin After (minutes)" (default 10), every admin gets
    //    ONE notification per broadcast to assign someone manually.
    cron.schedule("* * * * *", async () => {
        if (escalationRunning) return; // previous run still busy (slow DB) — skip this tick
        escalationRunning = true;
        try {
            const { expandStuckDeliverySearches } = require("./deliveryAssignment.js");
            await expandStuckDeliverySearches();
            const { runAssignmentEscalations } = require("./assignmentEscalation.js");
            await runAssignmentEscalations();
        } catch (err) {
            console.error("⏰ [cron] Assignment escalation failed:", err.message);
        } finally {
            escalationRunning = false;
        }
    });

    // 3. Ready-made orders left unpaid for 30 minutes are cancelled (stock is only taken on payment)
    let unpaidRunning = false;
    cron.schedule("*/5 * * * *", async () => {
        if (unpaidRunning) return;
        unpaidRunning = true;
        try {
            const { cancelStaleUnpaidReadymade } = require("../modules/orders/controllers/storeCheckout.controller.js");
            const n = await cancelStaleUnpaidReadymade();
            if (n) console.log(`⏰ [cron] Cancelled ${n} unpaid ready-made order(s)`);
        } catch (err) {
            console.error("⏰ [cron] Unpaid ready-made cleanup failed:", err.message);
        } finally {
            unpaidRunning = false;
        }
    });

    // Hourly: drop tailor plans / customer memberships whose time is up
    cron.schedule("7 * * * *", async () => {
        try {
            const { expireEndedPlans } = require("../modules/subscriptions/controllers/subscription.controller.js");
            const n = await expireEndedPlans();
            if (n) console.log(`⏰ [cron] Expired ${n} plan(s)`);
        } catch (err) {
            console.error("⏰ [cron] Plan expiry failed:", err.message);
        }
    });

    console.log("⏰ Cron jobs initialized (delivery search expansion + admin escalation: every minute; unpaid ready-made cleanup: every 5 min; plan expiry: hourly).");
};

module.exports = { initCronJobs };
