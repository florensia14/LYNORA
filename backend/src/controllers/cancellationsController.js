const db = require("../config/database");
const { createNotification, notifyRole } = require("../services/notificationService");

// EO: request cancellation. Concert/order history is preserved; no hard delete occurs.
exports.requestCancellation = async (req, res) => {
  const eventId = Number(req.params.id);
  const reason = String(req.body.reason || "").trim();
  if (!Number.isSafeInteger(eventId) || eventId <= 0 || reason.length < 10) {
    return res.status(400).json({ success: false, message: "Alasan pembatalan minimal 10 karakter." });
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [events] = await connection.execute(
      `SELECT id, name, organizer_id, status, approval_status, publication_status, end_date
       FROM events WHERE id=? AND organizer_id=? AND deleted_at IS NULL FOR UPDATE`,
      [eventId, req.user.id]
    );
    if (!events.length) throw new Error("Konser tidak ditemukan atau bukan milik EO ini.");
    const event = events[0];
    if (event.status === "cancelled") throw new Error("Konser sudah dibatalkan.");
    if (new Date(event.end_date).getTime() <= Date.now()) throw new Error("Konser yang sudah selesai tidak dapat diajukan pembatalannya.");
    if (event.approval_status !== "approved" || event.publication_status !== "published") {
      throw new Error("Hanya konser yang sudah disetujui dan dipublikasikan yang dapat diajukan pembatalannya.");
    }
    const [existing] = await connection.execute(
      `SELECT id FROM event_cancellation_requests WHERE event_id=? AND status='pending' LIMIT 1 FOR UPDATE`, [eventId]
    );
    if (existing.length) throw new Error("Permintaan pembatalan konser ini masih menunggu pemeriksaan.");
    const [result] = await connection.execute(
      `INSERT INTO event_cancellation_requests (event_id, organizer_id, reason, status)
       VALUES (?, ?, ?, 'pending')`, [eventId, req.user.id, reason]
    );
    await connection.commit();
    try {
      await notifyRole("super_admin", {
        eventId, title: "Permintaan Pembatalan Konser",
        message: `${event.name}: EO mengajukan pembatalan. Alasan: ${reason}`,
        type: "cancellation",
      });
      await createNotification({ userId: req.user.id, eventId, title: "Permintaan Pembatalan Terkirim", message: `Permintaan pembatalan ${event.name} telah dikirim dan menunggu pemeriksaan Super Admin.`, type: "cancellation" });
    } catch (notificationError) { console.error("Cancellation request notification:", notificationError.message); }
    return res.status(201).json({ success: true, message: "Permintaan pembatalan berhasil dikirim.", data: { id: result.insertId, status: "pending" } });
  } catch (error) {
    await connection.rollback().catch(() => {});
    return res.status(400).json({ success: false, message: error.message || "Gagal mengajukan pembatalan." });
  } finally { connection.release(); }
};

// EO: only cancellation requests belonging to the authenticated organizer.
exports.getOrganizerCancellations = async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT cr.id, cr.event_id, cr.reason, cr.status, cr.rejection_reason, cr.created_at, cr.reviewed_at,
              e.name AS event_name, e.start_date,
              (SELECT COUNT(DISTINCT o.id) FROM orders o JOIN order_items oi ON oi.order_id=o.id
               JOIN ticket_categories tc ON tc.id=oi.ticket_category_id WHERE tc.event_id=e.id AND o.status IN ('paid','refunded')) AS affected_orders,
              (SELECT COALESCE(SUM(x.total_amount),0) FROM (SELECT DISTINCT o.id, o.total_amount FROM orders o
               JOIN order_items oi ON oi.order_id=o.id JOIN ticket_categories tc ON tc.id=oi.ticket_category_id
               WHERE tc.event_id=e.id AND o.status IN ('paid','refunded')) x) AS paid_total
       FROM event_cancellation_requests cr JOIN events e ON e.id=cr.event_id
       WHERE cr.organizer_id=? ORDER BY cr.created_at DESC, cr.id DESC`, [req.user.id]
    );
    return res.json({ success: true, data: rows });
  } catch (error) {
    console.error("getOrganizerCancellations:", error.message);
    return res.status(500).json({ success: false, message: "Gagal mengambil monitoring pembatalan." });
  }
};

// Super Admin: all requests, newest first.
exports.getAdminCancellations = async (_req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT cr.*, e.name AS event_name, e.start_date, e.status AS event_status,
              u.name AS organizer_name,
              (SELECT COUNT(DISTINCT o.id) FROM orders o JOIN order_items oi ON oi.order_id=o.id
               JOIN ticket_categories tc ON tc.id=oi.ticket_category_id WHERE tc.event_id=e.id AND o.status IN ('paid','refunded')) AS affected_orders,
              (SELECT COUNT(DISTINCT o.customer_id) FROM orders o JOIN order_items oi ON oi.order_id=o.id
               JOIN ticket_categories tc ON tc.id=oi.ticket_category_id WHERE tc.event_id=e.id AND o.status IN ('paid','refunded')) AS affected_customers,
              (SELECT COALESCE(SUM(x.total_amount),0) FROM (SELECT DISTINCT o.id, o.total_amount FROM orders o
               JOIN order_items oi ON oi.order_id=o.id JOIN ticket_categories tc ON tc.id=oi.ticket_category_id
               WHERE tc.event_id=e.id AND o.status IN ('paid','refunded')) x) AS paid_total
       FROM event_cancellation_requests cr JOIN events e ON e.id=cr.event_id
       JOIN users u ON u.id=cr.organizer_id ORDER BY cr.created_at DESC, cr.id DESC`
    );
    return res.json({ success: true, data: rows });
  } catch (error) {
    console.error("getAdminCancellations:", error.message);
    return res.status(500).json({ success: false, message: "Gagal mengambil permintaan pembatalan." });
  }
};

// Super Admin: approve/reject. Approval stops sales but deliberately does not mark refunds as paid.
exports.reviewCancellation = async (req, res) => {
  const requestId = Number(req.params.id);
  const action = String(req.body.action || "").toLowerCase();
  const rejectionReason = String(req.body.rejection_reason || "").trim();
  if (!Number.isSafeInteger(requestId) || requestId <= 0 || !["approve", "reject"].includes(action)) {
    return res.status(400).json({ success: false, message: "Aksi pembatalan tidak valid." });
  }
  if (action === "reject" && rejectionReason.length < 5) {
    return res.status(400).json({ success: false, message: "Alasan penolakan minimal 5 karakter." });
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT cr.*, e.name AS event_name, e.status AS event_status
       FROM event_cancellation_requests cr JOIN events e ON e.id=cr.event_id
       WHERE cr.id=? FOR UPDATE`, [requestId]
    );
    if (!rows.length) throw new Error("Permintaan pembatalan tidak ditemukan.");
    const request = rows[0];
    if (request.status !== "pending") throw new Error("Permintaan ini sudah diproses.");
    if (action === "approve") {
      if (request.event_status === "cancelled") throw new Error("Konser sudah berstatus Cancelled.");
      await connection.execute(
        `UPDATE events SET status='cancelled', publication_status='unpublished', updated_at=CURRENT_TIMESTAMP WHERE id=?`,
        [request.event_id]
      );
      await connection.execute(
        `UPDATE event_cancellation_requests SET status='approved', reviewed_by=?, reviewed_at=NOW(), rejection_reason=NULL WHERE id=?`,
        [req.user.id, requestId]
      );
    } else {
      await connection.execute(
        `UPDATE event_cancellation_requests SET status='rejected', reviewed_by=?, reviewed_at=NOW(), rejection_reason=? WHERE id=?`,
        [req.user.id, rejectionReason, requestId]
      );
    }
    const [customers] = action === "approve" ? await connection.execute(
      `SELECT DISTINCT o.customer_id FROM orders o
       JOIN order_items oi ON oi.order_id=o.id JOIN ticket_categories tc ON tc.id=oi.ticket_category_id
       WHERE tc.event_id=? AND o.status IN ('paid','refunded')`, [request.event_id]
    ) : [[]];
    await connection.commit();

    if (action === "approve") {
      try {
        await createNotification({ userId: request.organizer_id, eventId: request.event_id, title: "Pembatalan Konser Disetujui", message: `${request.event_name} telah dibatalkan. Penjualan dihentikan; pantau proses refund customer melalui Refund Monitoring.`, type: "cancellation" });
        for (const customer of customers) {
          await createNotification({ userId: customer.customer_id, eventId: request.event_id, title: "Konser Dibatalkan", message: `${request.event_name} dibatalkan. Pesanan yang telah dibayar terdampak kebijakan pembatalan. Buka My Orders untuk informasi dan pengajuan refund. Pengembalian dana belum dianggap selesai sampai status refund Succeeded.`, type: "cancellation" });
        }
      } catch (notificationError) { console.error("Cancellation approval notification:", notificationError.message); }
      return res.json({ success: true, message: `Konser dibatalkan. ${customers.length} customer diberi notifikasi; refund tetap diproses dan diverifikasi secara terpisah.` });
    }
    try { await createNotification({ userId: request.organizer_id, eventId: request.event_id, title: "Permintaan Pembatalan Ditolak", message: `${request.event_name}: ${rejectionReason}`, type: "cancellation" }); }
    catch (notificationError) { console.error("Cancellation rejection notification:", notificationError.message); }
    return res.json({ success: true, message: "Permintaan pembatalan ditolak dan EO telah diberi notifikasi." });
  } catch (error) {
    await connection.rollback().catch(() => {});
    return res.status(400).json({ success: false, message: error.message || "Gagal memproses pembatalan." });
  } finally { connection.release(); }
};
