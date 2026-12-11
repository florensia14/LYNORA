const db = require("../config/database");

const money = (value) => Number(Number(value || 0).toFixed(2));

// Shared financial calculation: revenue is reduced only by confirmed refunds.
async function getOrganizerFinancialDashboard(req, res) {
  try {
    const organizerId = Number(req.user.id);
    const [events] = await db.execute(
      `SELECT e.id, e.name, e.start_date,
        COALESCE(efs.platform_fee_percent, 10.00) AS platform_fee_percent,
        COALESCE(s.gross_revenue,0) AS gross_revenue,
        COALESCE(s.platform_commission,0) AS platform_commission,
        COALESCE(r.refunded,0) AS refunded,
        COALESCE(r.refund_commission,0) AS refund_commission,
        COALESCE(x.approved_expenses,0) AS approved_expenses
       FROM events e
       LEFT JOIN event_financial_settings efs ON efs.event_id=e.id
       LEFT JOIN (
         SELECT tc.event_id, SUM(oi.subtotal) AS gross_revenue,
                SUM(oi.subtotal * oi.platform_fee_percent_at_purchase / 100) AS platform_commission
         FROM orders o JOIN order_items oi ON oi.order_id=o.id
         JOIN ticket_categories tc ON tc.id=oi.ticket_category_id
         WHERE o.status IN ('paid','refunded') GROUP BY tc.event_id
       ) s ON s.event_id=e.id
       LEFT JOIN (
         SELECT tc.event_id, SUM(rr.amount) AS refunded,
                SUM(ri.amount * oi.platform_fee_percent_at_purchase / 100) AS refund_commission
         FROM refund_requests rr JOIN refund_request_items ri ON ri.refund_request_id=rr.id
         JOIN tickets t ON t.id=ri.ticket_id JOIN order_items oi ON oi.id=t.order_item_id
         JOIN ticket_categories tc ON tc.id=oi.ticket_category_id
         WHERE rr.status='succeeded' GROUP BY tc.event_id
       ) r ON r.event_id=e.id
       LEFT JOIN (
         SELECT event_id, SUM(amount) AS approved_expenses FROM event_expenses
         WHERE status='approved' GROUP BY event_id
       ) x ON x.event_id=e.id
       WHERE e.organizer_id=? AND e.deleted_at IS NULL ORDER BY e.start_date DESC`, [organizerId]
    );
    const [payoutTotals] = await db.execute(
      `SELECT COALESCE(SUM(CASE WHEN status='paid' THEN amount ELSE 0 END),0) paid,
              COALESCE(SUM(CASE WHEN status IN ('pending','approved','processing') THEN amount ELSE 0 END),0) reserved
       FROM organizer_payouts WHERE organizer_id=?`, [organizerId]
    );
    const [expenseRows] = await db.execute(
      `SELECT ex.*, COALESCE(ec.name, ex.category) AS category_name, e.name AS event_name FROM event_expenses ex JOIN events e ON e.id=ex.event_id
       LEFT JOIN expense_categories ec ON ec.id=ex.expense_category_id
       WHERE ex.organizer_id=? ORDER BY ex.created_at DESC LIMIT 100`, [organizerId]
    );
    const [payoutRows] = await db.execute(
      "SELECT * FROM organizer_payouts WHERE organizer_id=? ORDER BY requested_at DESC LIMIT 100", [organizerId]
    );
    const [refundRows] = await db.execute(
      `SELECT rr.id, rr.amount, rr.status, rr.created_at, MAX(o.order_code) AS order_code, GROUP_CONCAT(DISTINCT e.name SEPARATOR ', ') AS event_name
       FROM refund_requests rr JOIN orders o ON o.id=rr.order_id
       JOIN refund_request_items ri ON ri.refund_request_id=rr.id JOIN tickets t ON t.id=ri.ticket_id
       JOIN order_items oi ON oi.id=t.order_item_id JOIN ticket_categories tc ON tc.id=oi.ticket_category_id
       JOIN events e ON e.id=tc.event_id WHERE e.organizer_id=?
       GROUP BY rr.id ORDER BY rr.created_at DESC LIMIT 100`, [organizerId]
    );
    const summary = events.reduce((total, event) => {
      const netRevenue = Number(event.gross_revenue) - Number(event.refunded);
      const fee = Number(event.platform_commission) - Number(event.refund_commission);
      const organizerShare = netRevenue - fee;
      total.gross_revenue += Number(event.gross_revenue);
      total.refunds += Number(event.refunded);
      total.platform_commission += fee;
      total.organizer_share += organizerShare;
      total.approved_expenses += Number(event.approved_expenses);
      return total;
    }, { gross_revenue: 0, refunds: 0, platform_commission: 0, organizer_share: 0, approved_expenses: 0 });
    summary.net_organizer_share = summary.organizer_share - summary.approved_expenses;
    summary.available_balance = Math.max(0, summary.net_organizer_share - Number(payoutTotals[0].paid) - Number(payoutTotals[0].reserved));
    return res.json({ success: true, data: { summary: Object.fromEntries(Object.entries(summary).map(([key, value]) => [key, money(value)])), events, expenses: expenseRows, payouts: payoutRows, refunds: refundRows } });
  } catch (error) {
    console.error("getOrganizerFinancialDashboard:", error.message);
    return res.status(500).json({ success: false, message: "Gagal mengambil dashboard keuangan." });
  }
}

async function getAdminFinancialDashboard(req, res) {
  try {
    const [rows] = await db.execute(
      `SELECT e.id AS event_id, e.name AS event_name, u.name AS organizer_name,
        COALESCE(efs.platform_fee_percent,10.00) AS platform_fee_percent,
        COALESCE(efs.refund_enabled,1) AS refund_enabled,
        COALESCE(efs.refund_cutoff_hours,24) AS refund_cutoff_hours,
        COALESCE(rev.gross_revenue,0) AS gross_revenue,
        COALESCE(rev.platform_commission,0) AS platform_commission,
        COALESCE(ref.refunded,0) AS refunded,
        COALESCE(ref.refund_commission,0) AS refund_commission,
        COALESCE(exp.approved_expenses,0) AS approved_expenses
       FROM events e JOIN users u ON u.id=e.organizer_id
       LEFT JOIN event_financial_settings efs ON efs.event_id=e.id
       LEFT JOIN (SELECT tc.event_id,SUM(oi.subtotal) gross_revenue,
         SUM(oi.subtotal * oi.platform_fee_percent_at_purchase / 100) platform_commission FROM orders o
         JOIN order_items oi ON oi.order_id=o.id JOIN ticket_categories tc ON tc.id=oi.ticket_category_id
         WHERE o.status IN ('paid','refunded') GROUP BY tc.event_id) rev ON rev.event_id=e.id
       LEFT JOIN (SELECT tc.event_id,SUM(rr.amount) refunded,
         SUM(ri.amount*oi.platform_fee_percent_at_purchase/100) refund_commission FROM refund_requests rr
         JOIN refund_request_items ri ON ri.refund_request_id=rr.id JOIN tickets t ON t.id=ri.ticket_id
         JOIN order_items oi ON oi.id=t.order_item_id JOIN ticket_categories tc ON tc.id=oi.ticket_category_id
         WHERE rr.status='succeeded' GROUP BY tc.event_id) ref ON ref.event_id=e.id
       LEFT JOIN (SELECT event_id,SUM(amount) approved_expenses FROM event_expenses WHERE status='approved' GROUP BY event_id) exp ON exp.event_id=e.id
       WHERE e.deleted_at IS NULL ORDER BY e.start_date DESC`
    );
    const [payouts] = await db.execute(
      `SELECT p.*, u.name AS organizer_name FROM organizer_payouts p JOIN users u ON u.id=p.organizer_id ORDER BY p.requested_at DESC LIMIT 150`
    );
    const [expenses] = await db.execute(
      `SELECT ex.*, COALESCE(ec.name, ex.category) AS category_name, e.name AS event_name, u.name AS organizer_name FROM event_expenses ex
       JOIN events e ON e.id=ex.event_id JOIN users u ON u.id=ex.organizer_id
       LEFT JOIN expense_categories ec ON ec.id=ex.expense_category_id
       ORDER BY FIELD(ex.status,'pending','approved','rejected'), ex.created_at DESC LIMIT 150`
    );
    const total = rows.reduce((sum, row) => {
      const net = Number(row.gross_revenue) - Number(row.refunded);
      const fee = Number(row.platform_commission) - Number(row.refund_commission);
      sum.gross_revenue += Number(row.gross_revenue);
      sum.refunds += Number(row.refunded);
      sum.platform_revenue += fee;
      sum.organizer_share += net - fee;
      sum.approved_expenses += Number(row.approved_expenses);
      return sum;
    }, { gross_revenue: 0, refunds: 0, platform_revenue: 0, organizer_share: 0, approved_expenses: 0 });
    return res.json({ success: true, data: { summary: Object.fromEntries(Object.entries(total).map(([key, value]) => [key, money(value)])), events: rows, payouts, expenses } });
  } catch (error) {
    console.error("getAdminFinancialDashboard:", error.message);
    return res.status(500).json({ success: false, message: "Gagal mengambil laporan keuangan." });
  }
}

async function updateEventCommission(req, res) {
  const eventId = Number(req.params.eventId);
  const percent = Number(req.body.platform_fee_percent);
  const refundCutoffHours = req.body.refund_cutoff_hours === undefined ? null : Number(req.body.refund_cutoff_hours);
  const refundEnabled = req.body.refund_enabled === undefined ? null : (req.body.refund_enabled ? 1 : 0);
  if (!Number.isSafeInteger(eventId) || eventId <= 0 || !Number.isFinite(percent) || percent < 0 || percent > 100 || (refundCutoffHours !== null && (!Number.isInteger(refundCutoffHours) || refundCutoffHours < 0 || refundCutoffHours > 8760))) return res.status(400).json({ success: false, message: "Komisi harus 0–100% dan batas refund 0–8760 jam." });
  try {
    const [events] = await db.execute("SELECT id FROM events WHERE id=?", [eventId]);
    if (!events.length) return res.status(404).json({ success: false, message: "Konser tidak ditemukan." });
    await db.execute(
      `INSERT INTO event_financial_settings (event_id,platform_fee_percent,refund_enabled,refund_cutoff_hours,updated_by) VALUES (?,?,COALESCE(?,1),COALESCE(?,24),?)
       ON DUPLICATE KEY UPDATE platform_fee_percent=VALUES(platform_fee_percent),refund_enabled=COALESCE(?,refund_enabled),refund_cutoff_hours=COALESCE(?,refund_cutoff_hours),updated_by=VALUES(updated_by)`, [eventId, percent, refundEnabled, refundCutoffHours, req.user.id, refundEnabled, refundCutoffHours]
    );
    return res.json({ success: true, message: "Persentase komisi konser diperbarui.", data: { event_id: eventId, platform_fee_percent: percent, refund_enabled: refundEnabled === null ? undefined : Boolean(refundEnabled), refund_cutoff_hours: refundCutoffHours } });
  } catch (error) {
    console.error("updateEventCommission:", error.message);
    return res.status(500).json({ success: false, message: "Gagal memperbarui komisi." });
  }
}

async function getExpenseCategories(req, res) {
  try {
    const [categories] = await db.execute(
      "SELECT id, name, description FROM expense_categories WHERE status='active' ORDER BY name ASC"
    );
    return res.json({ success: true, data: categories });
  } catch (error) {
    console.error("getExpenseCategories:", error.message);
    return res.status(500).json({ success: false, message: "Gagal mengambil kategori pengeluaran." });
  }
}

async function createExpense(req, res) {
  const eventId = Number(req.body.event_id);
  const amount = Number(req.body.amount);
  const title = String(req.body.title || "").trim();
  const categoryId = Number(req.body.expense_category_id);
  const expenseDate = String(req.body.expense_date || "").trim();
  if (!eventId || !title || !Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(categoryId) || categoryId <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) return res.status(400).json({ success: false, message: "Lengkapi konser, judul, kategori, nominal, dan tanggal pengeluaran." });
  try {
    const [events] = await db.execute("SELECT id FROM events WHERE id=? AND organizer_id=?", [eventId, req.user.id]);
    if (!events.length) return res.status(404).json({ success: false, message: "Konser tidak ditemukan atau bukan milik akun ini." });
    const [categoryRows] = await db.execute(
      "SELECT id, name FROM expense_categories WHERE id=? AND status='active'",
      [categoryId]
    );
    if (!categoryRows.length) return res.status(400).json({ success: false, message: "Kategori pengeluaran tidak tersedia atau sudah dinonaktifkan." });
    const [result] = await db.execute(
      `INSERT INTO event_expenses (event_id,organizer_id,title,category,expense_category_id,description,amount,expense_date,receipt_url)
       VALUES (?,?,?,?,?,?,?,?,?)`, [eventId, req.user.id, title, categoryRows[0].name, categoryId, req.body.description || null, amount, expenseDate, req.body.receipt_url || null]
    );
    return res.status(201).json({ success: true, message: "Pengeluaran dikirim untuk verifikasi.", data: { id: result.insertId, status: "pending" } });
  } catch (error) {
    console.error("createExpense:", error.message);
    return res.status(500).json({ success: false, message: "Gagal menyimpan pengeluaran." });
  }
}

async function reviewExpense(req, res) {
  const expenseId = Number(req.params.id);
  const status = String(req.body.status || "").toLowerCase();
  if (!expenseId || !["approved", "rejected"].includes(status)) return res.status(400).json({ success: false, message: "Status verifikasi tidak valid." });
  try {
    const [result] = await db.execute(
      `UPDATE event_expenses SET status=?,reviewed_by=?,reviewed_at=NOW(),review_note=?
       WHERE id=? AND status='pending'`, [status, req.user.id, req.body.review_note || null, expenseId]
    );
    if (!result.affectedRows) return res.status(404).json({ success: false, message: "Pengeluaran tidak ditemukan atau sudah diverifikasi." });
    return res.json({ success: true, message: `Pengeluaran ${status === "approved" ? "disetujui" : "ditolak"}.` });
  } catch (error) {
    console.error("reviewExpense:", error.message);
    return res.status(500).json({ success: false, message: "Gagal memverifikasi pengeluaran." });
  }
}

async function createPayoutRequest(req, res) {
  const amount = Number(req.body.amount);
  const bankName = String(req.body.bank_name || "").trim();
  const accountName = String(req.body.account_name || "").trim();
  const accountNumber = String(req.body.account_number || "").trim();
  if (!Number.isFinite(amount) || amount <= 0 || !bankName || !accountName || !accountNumber) return res.status(400).json({ success: false, message: "Lengkapi nominal dan rekening pencairan." });
  try {
    const [summaryRows] = await db.execute(
      `SELECT e.id, COALESCE(efs.platform_fee_percent,10) fee,
        COALESCE(rev.gross,0) gross, COALESCE(rev.commission,0) commission,
        COALESCE(ref.refunded,0) refunded, COALESCE(ref.refund_commission,0) refund_commission,
        COALESCE(exp.expenses,0) expenses
       FROM events e LEFT JOIN event_financial_settings efs ON efs.event_id=e.id
       LEFT JOIN (SELECT tc.event_id,SUM(oi.subtotal) gross,SUM(oi.subtotal*oi.platform_fee_percent_at_purchase/100) commission FROM orders o JOIN order_items oi ON oi.order_id=o.id JOIN ticket_categories tc ON tc.id=oi.ticket_category_id WHERE o.status IN ('paid','refunded') GROUP BY tc.event_id) rev ON rev.event_id=e.id
       LEFT JOIN (SELECT tc.event_id,SUM(rr.amount) refunded,
         SUM(ri.amount*oi.platform_fee_percent_at_purchase/100) refund_commission FROM refund_requests rr JOIN refund_request_items ri ON ri.refund_request_id=rr.id JOIN tickets t ON t.id=ri.ticket_id JOIN order_items oi ON oi.id=t.order_item_id JOIN ticket_categories tc ON tc.id=oi.ticket_category_id WHERE rr.status='succeeded' GROUP BY tc.event_id) ref ON ref.event_id=e.id
       LEFT JOIN (SELECT event_id,SUM(amount) expenses FROM event_expenses WHERE status='approved' GROUP BY event_id) exp ON exp.event_id=e.id
       WHERE e.organizer_id=? AND e.deleted_at IS NULL`, [req.user.id]
    );
    const available = summaryRows.reduce((sum, row) => sum + (Number(row.gross) - Number(row.refunded) - Number(row.commission) + (Number(row.refund_commission)) - Number(row.expenses)), 0);
    const [reservedRows] = await db.execute(
      `SELECT COALESCE(SUM(amount),0) reserved FROM organizer_payouts WHERE organizer_id=? AND status IN ('pending','approved','processing','paid')`, [req.user.id]
    );
    const balance = Math.max(0, available - Number(reservedRows[0].reserved));
    if (amount > balance) return res.status(400).json({ success: false, message: "Nominal pengajuan melebihi saldo tersedia.", data: { available_balance: money(balance) } });
    const [result] = await db.execute(
      `INSERT INTO organizer_payouts (organizer_id,amount,bank_name,account_name,account_number) VALUES (?,?,?,?,?)`,
      [req.user.id, amount, bankName, accountName, accountNumber]
    );
    return res.status(201).json({ success: true, message: "Pengajuan pencairan dikirim untuk verifikasi Super Admin.", data: { id: result.insertId, status: "pending" } });
  } catch (error) {
    console.error("createPayoutRequest:", error.message);
    return res.status(500).json({ success: false, message: "Gagal mengajukan pencairan." });
  }
}

async function reviewPayout(req, res) {
  const payoutId = Number(req.params.id);
  const status = String(req.body.status || "").toLowerCase();
  const reviewNote = String(req.body.review_note || "").trim();
  if (!payoutId || !["approved", "rejected", "processing", "paid", "failed"].includes(status)) return res.status(400).json({ success: false, message: "Status payout tidak valid." });
  if (status === "rejected" && !reviewNote) return res.status(400).json({ success: false, message: "Alasan penolakan payout wajib diisi." });
  try {
    const [currentRows] = await db.execute("SELECT status FROM organizer_payouts WHERE id=?", [payoutId]);
    if (!currentRows.length) return res.status(404).json({ success: false, message: "Pengajuan tidak ditemukan." });
    const current = currentRows[0].status;
    const allowed = current === "pending" ? ["approved", "rejected"] : current === "approved" ? ["processing", "paid", "failed"] : current === "processing" ? ["paid", "failed"] : [];
    if (!allowed.includes(status)) return res.status(409).json({ success: false, message: "Perubahan status payout tidak diizinkan." });
    const [result] = await db.execute(
      `UPDATE organizer_payouts SET status=?,reviewed_by=?,reviewed_at=NOW(),review_note=?,
       transfer_reference=?,paid_at=IF(?='paid',NOW(),paid_at)
       WHERE id=? AND status=?`,
      [status, req.user.id, reviewNote || null, req.body.transfer_reference || null, status, payoutId, current]
    );
    if (!result.affectedRows) return res.status(404).json({ success: false, message: "Pengajuan tidak ditemukan atau sudah final." });
    return res.json({ success: true, message: `Status payout diperbarui menjadi ${status}.` });
  } catch (error) {
    console.error("reviewPayout:", error.message);
    return res.status(500).json({ success: false, message: "Gagal memperbarui payout." });
  }
}

module.exports = { getOrganizerFinancialDashboard, getAdminFinancialDashboard, updateEventCommission, getExpenseCategories, createExpense, reviewExpense, createPayoutRequest, reviewPayout };
