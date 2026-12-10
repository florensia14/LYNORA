const db = require("../config/database");
const midtransConfig = require("../config/midtrans");

// Customer: submit a partial or full refund request from the existing My Orders page.
async function createRefundRequest(req, res) {
  const customerId = Number(req.user.id);
  const orderId = Number(req.params.orderId);
  const ticketIds = [...new Set((Array.isArray(req.body.ticket_ids) ? req.body.ticket_ids : []).map(Number))];
  const reason = String(req.body.reason || "").trim();
  const note = String(req.body.note || "").trim();
  if (!Number.isSafeInteger(orderId) || orderId <= 0 || !ticketIds.length || ticketIds.some((id) => !Number.isSafeInteger(id) || id <= 0) || !reason) {
    return res.status(400).json({ success: false, message: "Pilih tiket dan isi alasan refund." });
  }
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [orders] = await connection.execute(
      `SELECT o.id, o.status, o.customer_id, p.method, p.transaction_id,
              COALESCE(p.midtrans_order_id,(SELECT pa.midtrans_order_id FROM payment_attempts pa WHERE pa.order_id=o.id ORDER BY pa.id DESC LIMIT 1)) AS midtrans_order_id
       FROM orders o JOIN payments p ON p.order_id = o.id
       WHERE o.id = ? AND o.customer_id = ? FOR UPDATE`, [orderId, customerId]
    );
    if (!orders.length || orders[0].status !== "paid") throw new Error("Pesanan tidak ditemukan atau belum dibayar.");
    if (orders[0].method !== "midtrans" || !orders[0].transaction_id) throw new Error("Refund otomatis hanya tersedia untuk transaksi Midtrans yang memiliki transaction ID. Hubungi bantuan LYNORA untuk metode pembayaran lain.");
    const [policyRows] = await connection.execute(
      `SELECT MIN(e.start_date) AS event_start_at, COALESCE(MIN(efs.refund_enabled),1) AS refund_enabled,
              COALESCE(MAX(efs.refund_cutoff_hours),24) AS refund_cutoff_hours
       FROM order_items oi JOIN ticket_categories tc ON tc.id=oi.ticket_category_id
       JOIN events e ON e.id=tc.event_id LEFT JOIN event_financial_settings efs ON efs.event_id=e.id
       WHERE oi.order_id=?`, [orderId]
    );
    const policy = policyRows[0];
    if (!Number(policy.refund_enabled)) throw new Error("Kebijakan refund untuk konser ini sedang dinonaktifkan.");
    const refundDeadline = new Date(policy.event_start_at).getTime() - Number(policy.refund_cutoff_hours) * 60 * 60 * 1000;
    if (Date.now() > refundDeadline) throw new Error(`Periode refund sudah ditutup. Pengajuan harus dilakukan minimal ${policy.refund_cutoff_hours} jam sebelum konser dimulai.`);
    const placeholders = ticketIds.map(() => "?").join(",");
    const [tickets] = await connection.execute(
      `SELECT t.id, t.status, oi.price_at_purchase, oi.order_id
       FROM tickets t JOIN order_items oi ON oi.id = t.order_item_id
       WHERE oi.order_id = ? AND t.id IN (${placeholders}) FOR UPDATE`, [orderId, ...ticketIds]
    );
    if (tickets.length !== ticketIds.length || tickets.some((ticket) => ticket.status !== "valid")) throw new Error("Sebagian tiket tidak valid, sudah digunakan, atau bukan bagian dari pesanan ini.");
    const [existing] = await connection.execute(
      `SELECT ri.ticket_id FROM refund_request_items ri
       JOIN refund_requests rr ON rr.id = ri.refund_request_id
       WHERE ri.ticket_id IN (${placeholders}) AND rr.status IN ('pending','approved','processing','succeeded')`, ticketIds
    );
    if (existing.length) throw new Error("Ada tiket yang sudah memiliki pengajuan refund aktif atau berhasil.");
    const amount = tickets.reduce((sum, ticket) => sum + Number(ticket.price_at_purchase), 0);
    const refundKey = `LYN-RF-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`.slice(0, 50);
    const [result] = await connection.execute(
      `INSERT INTO refund_requests (order_id, customer_id, reason, customer_note, amount, refund_key)
       VALUES (?, ?, ?, ?, ?, ?)`, [orderId, customerId, reason, note || null, amount, refundKey]
    );
    for (const ticket of tickets) {
      await connection.execute(
        "INSERT INTO refund_request_items (refund_request_id, ticket_id, amount) VALUES (?, ?, ?)",
        [result.insertId, ticket.id, ticket.price_at_purchase]
      );
    }
    await connection.commit();
    return res.status(201).json({ success: true, message: "Pengajuan refund berhasil dikirim.", data: { id: result.insertId, amount, status: "pending" } });
  } catch (error) {
    if (connection) await connection.rollback();
    return res.status(400).json({ success: false, message: error.message || "Gagal mengajukan refund." });
  } finally {
    connection?.release();
  }
}

async function getMyRefunds(req, res) {
  try {
    const [rows] = await db.execute(
      `SELECT rr.id, rr.order_id, MAX(o.order_code) AS order_code, rr.reason, rr.customer_note, rr.amount,
              rr.status, rr.rejection_reason, rr.created_at, rr.updated_at,
              GROUP_CONCAT(t.ticket_code ORDER BY t.id SEPARATOR ', ') AS ticket_codes
       FROM refund_requests rr JOIN orders o ON o.id = rr.order_id
       JOIN refund_request_items ri ON ri.refund_request_id = rr.id
       JOIN tickets t ON t.id = ri.ticket_id
       WHERE rr.customer_id = ? GROUP BY rr.id ORDER BY rr.created_at DESC`, [req.user.id]
    );
    return res.json({ success: true, data: rows });
  } catch (error) {
    console.error("getMyRefunds:", error.message);
    return res.status(500).json({ success: false, message: "Gagal mengambil riwayat refund." });
  }
}

async function getAdminRefunds(req, res) {
  try {
    const [rows] = await db.execute(
      `SELECT rr.*, MAX(o.order_code) AS order_code, MAX(u.name) AS customer_name, MAX(u.email) AS customer_email,
              MIN(e.id) AS event_id, GROUP_CONCAT(DISTINCT e.name SEPARATOR ', ') AS event_name,
              GROUP_CONCAT(t.ticket_code ORDER BY t.id SEPARATOR ', ') AS ticket_codes
       FROM refund_requests rr JOIN orders o ON o.id = rr.order_id
       JOIN users u ON u.id = rr.customer_id
       JOIN refund_request_items ri ON ri.refund_request_id = rr.id
       JOIN tickets t ON t.id = ri.ticket_id
       JOIN order_items oi ON oi.id = t.order_item_id
       JOIN ticket_categories tc ON tc.id = oi.ticket_category_id
       JOIN events e ON e.id = tc.event_id
       GROUP BY rr.id ORDER BY FIELD(rr.status,'pending','approved','processing','failed','succeeded','rejected'), rr.created_at ASC`
    );
    return res.json({ success: true, data: rows });
  } catch (error) {
    console.error("getAdminRefunds:", error.message);
    return res.status(500).json({ success: false, message: "Gagal mengambil daftar refund." });
  }
}

async function reviewRefund(req, res) {
  const refundId = Number(req.params.id);
  const action = String(req.body.action || "").toLowerCase();
  const rejectionReason = String(req.body.rejection_reason || "").trim();
  if (!Number.isSafeInteger(refundId) || !["approve", "reject"].includes(action)) return res.status(400).json({ success: false, message: "Aksi refund tidak valid." });
  if (action === "reject" && !rejectionReason) return res.status(400).json({ success: false, message: "Alasan penolakan wajib diisi." });
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT rr.*, p.transaction_id, p.midtrans_order_id, p.method
       FROM refund_requests rr JOIN payments p ON p.order_id = rr.order_id
       WHERE rr.id = ? FOR UPDATE`, [refundId]
    );
    if (!rows.length || rows[0].status !== "pending") throw new Error("Pengajuan tidak ditemukan atau sudah diproses.");
    const refund = rows[0];
    if (action === "reject") {
      await connection.execute(
        `UPDATE refund_requests SET status='rejected', rejection_reason=?, reviewed_by=?, reviewed_at=NOW() WHERE id=?`,
        [rejectionReason, req.user.id, refundId]
      );
      await connection.commit();
      return res.json({ success: true, message: "Pengajuan refund ditolak." });
    }
    if (refund.method !== "midtrans" || !refund.transaction_id) throw new Error("Transaksi ini tidak memiliki ID transaksi Midtrans yang dapat direfund.");
    await connection.execute(
      `UPDATE refund_requests SET status='processing', reviewed_by=?, reviewed_at=NOW() WHERE id=?`, [req.user.id, refundId]
    );
    await connection.commit();
    // Midtrans refund is an external operation; keep the request Processing until confirmation.
    const coreApi = midtransConfig.getCoreApi();
    const response = await coreApi.refund(refund.transaction_id, {
      refund_key: refund.refund_key,
      amount: Number(refund.amount),
      reason: refund.reason.slice(0, 255),
    });
    await db.execute(
      `UPDATE refund_requests SET midtrans_refund_id=?, midtrans_response=? WHERE id=? AND status='processing'`,
      [response.refund_id || null, JSON.stringify(response), refundId]
    );
    return res.json({ success: true, message: "Refund diteruskan ke Midtrans dan menunggu konfirmasi.", data: { status: "processing", midtrans: response } });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    if (error.code === "MIDTRANS_CONFIG_INVALID") return res.status(503).json({ success: false, message: "Konfigurasi Midtrans belum valid." });
    console.error("reviewRefund:", error.message);
    if (action === "approve") await db.execute(
      `UPDATE refund_requests SET status='failed', midtrans_response=? WHERE id=? AND status='processing'`,
      [JSON.stringify({ message: error.message }), refundId]
    ).catch(() => {});
    return res.status(400).json({ success: false, message: error.message || "Gagal memproses refund." });
  } finally {
    connection?.release();
  }
}

// Admin reconciliation: read Midtrans refund details and only mark Succeeded after bank confirmation.
async function syncRefundStatus(req, res) {
  const refundId = Number(req.params.id);
  try {
    const [rows] = await db.execute(
      `SELECT rr.*, COALESCE(p.midtrans_order_id,(SELECT pa.midtrans_order_id FROM payment_attempts pa WHERE pa.order_id=rr.order_id ORDER BY pa.id DESC LIMIT 1)) AS midtrans_order_id,
              p.transaction_id FROM refund_requests rr JOIN payments p ON p.order_id=rr.order_id WHERE rr.id=?`, [refundId]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: "Refund tidak ditemukan." });
    const refund = rows[0];
    if (refund.status !== "processing") return res.status(409).json({ success: false, message: "Hanya refund Processing yang dapat disinkronkan." });
    if (!refund.midtrans_order_id) return res.status(409).json({ success: false, message: "Midtrans order ID tidak ditemukan untuk transaksi ini." });
    const status = await midtransConfig.getCoreApi().transaction.status(refund.midtrans_order_id);
    const refunds = Array.isArray(status.refunds) ? status.refunds : [];
    const match = refunds.find((item) => item.refund_key === refund.refund_key || (refund.midtrans_refund_id && item.refund_id === refund.midtrans_refund_id));
    if (!match) return res.json({ success: true, message: "Midtrans belum mengirim detail konfirmasi refund.", data: { status: "processing", midtrans: status } });
    const confirmed = Boolean(match.bank_confirmed_at) || ["completed", "succeeded", "success"].includes(String(match.refund_status || match.status || "").toLowerCase());
    if (!confirmed) {
      await db.execute("UPDATE refund_requests SET midtrans_response=? WHERE id=?", [JSON.stringify(status), refundId]);
      return res.json({ success: true, message: "Refund masih menunggu konfirmasi Midtrans.", data: { status: "processing", midtrans: status } });
    }
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [locked] = await connection.execute("SELECT * FROM refund_requests WHERE id=? FOR UPDATE", [refundId]);
      if (locked[0]?.status === "processing") {
        await connection.execute("UPDATE refund_requests SET status='succeeded', processed_at=NOW(), midtrans_response=? WHERE id=?", [JSON.stringify(status), refundId]);
        await connection.execute(
          `UPDATE tickets t JOIN refund_request_items ri ON ri.ticket_id=t.id
           SET t.status='refunded' WHERE ri.refund_request_id=? AND t.status='valid'`, [refundId]
        );
        const [eventRows] = await connection.execute(
          `SELECT e.id AS event_id, rr.order_id FROM refund_requests rr
           JOIN refund_request_items ri ON ri.refund_request_id=rr.id
           JOIN tickets t ON t.id=ri.ticket_id JOIN order_items oi ON oi.id=t.order_item_id
           JOIN ticket_categories tc ON tc.id=oi.ticket_category_id JOIN events e ON e.id=tc.event_id
           WHERE rr.id=? LIMIT 1`, [refundId]
        );
        if (eventRows.length) await connection.execute(
          `INSERT INTO financial_ledger (event_id, order_id, refund_request_id, entry_type, amount, description)
           VALUES (?, ?, ?, 'refund', ?, ?)`, [eventRows[0].event_id, eventRows[0].order_id, refundId, -Number(refund.amount), `Refund berhasil ${refund.refund_key}`]
        );
        const [remaining] = await connection.execute(
          `SELECT COUNT(*) AS total FROM tickets t JOIN order_items oi ON oi.id=t.order_item_id
           WHERE oi.order_id=? AND t.status <> 'refunded'`, [refund.order_id]
        );
        if (Number(remaining[0].total) === 0) {
          await connection.execute("UPDATE orders SET status='refunded' WHERE id=?", [refund.order_id]);
          await connection.execute("UPDATE payments SET status='refunded' WHERE order_id=?", [refund.order_id]);
        }
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    return res.json({ success: true, message: "Refund telah dikonfirmasi berhasil oleh Midtrans.", data: { status: "succeeded" } });
  } catch (error) {
    console.error("syncRefundStatus:", error.message);
    return res.status(502).json({ success: false, message: "Gagal memeriksa status refund dari Midtrans." });
  }
}

module.exports = { createRefundRequest, getMyRefunds, getAdminRefunds, reviewRefund, syncRefundStatus };
