const express = require("express");
const router = express.Router();
const auth = require("../middlewares/authMiddleware");
const roles = require("../middlewares/authorizeRoles");
const finance = require("../controllers/financialController");
const refunds = require("../controllers/refundsController");

router.use(auth);

// Customer refund requests live under My Orders; no separate customer route/page is needed.
router.post("/orders/:orderId/refunds", roles("customer"), refunds.createRefundRequest);
router.get("/my-refunds", roles("customer"), refunds.getMyRefunds);

// Organizer financial dashboard, expense submission, and payout requests.
router.get("/organizer/dashboard", roles("organizer"), finance.getOrganizerFinancialDashboard);
router.get("/expense-categories", roles("organizer"), finance.getExpenseCategories);
router.post("/expenses", roles("organizer"), finance.createExpense);
router.post("/payouts", roles("organizer"), finance.createPayoutRequest);

// Super Admin financial management and refund review.
router.get("/admin/dashboard", roles("super_admin"), finance.getAdminFinancialDashboard);
router.put("/admin/events/:eventId/commission", roles("super_admin"), finance.updateEventCommission);
router.get("/admin/refunds", roles("super_admin"), refunds.getAdminRefunds);
router.patch("/admin/refunds/:id/review", roles("super_admin"), refunds.reviewRefund);
router.post("/admin/refunds/:id/sync", roles("super_admin"), refunds.syncRefundStatus);
router.post("/admin/refunds/:id/manual-complete", roles("super_admin"), refunds.completeManualRefund);
router.patch("/admin/expenses/:id/review", roles("super_admin"), finance.reviewExpense);
router.patch("/admin/payouts/:id/review", roles("super_admin"), finance.reviewPayout);

module.exports = router;
