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

    console.log("⏰ Cron jobs initialized (delivery search expansion + admin escalation: every minute).");
};

module.exports = { initCronJobs };
