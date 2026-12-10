ALTER TABLE order_items ADD COLUMN platform_fee_percent_at_purchase DECIMAL(5,2) NOT NULL DEFAULT 10.00 AFTER subtotal;

-- LYNORA Financial Management + Refund Management
-- Jalankan setelah database LYNORA_DATABASE_FINAL.
-- Snapshot komisi per konser menjaga transaksi historis dari perubahan persentase.
CREATE TABLE IF NOT EXISTS event_financial_settings (
  event_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  platform_fee_percent DECIMAL(5,2) NOT NULL DEFAULT 10.00,
  refund_enabled TINYINT(1) NOT NULL DEFAULT 1,
  refund_cutoff_hours INT UNSIGNED NOT NULL DEFAULT 24,
  updated_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_financial_settings_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  CONSTRAINT fk_financial_settings_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_platform_fee_percent CHECK (platform_fee_percent >= 0 AND platform_fee_percent <= 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS refund_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL,
  customer_id BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(500) NOT NULL,
  customer_note TEXT NULL,
  amount DECIMAL(12,2) NOT NULL,
  status ENUM('pending','approved','rejected','processing','succeeded','failed') NOT NULL DEFAULT 'pending',
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  rejection_reason TEXT NULL,
  refund_key VARCHAR(50) NOT NULL,
  midtrans_refund_id VARCHAR(100) NULL,
  midtrans_response JSON NULL,
  processed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_refund_key (refund_key),
  KEY idx_refund_status_created (status, created_at),
  KEY idx_refund_customer (customer_id, created_at),
  CONSTRAINT fk_refund_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_refund_customer FOREIGN KEY (customer_id) REFERENCES users(id),
  CONSTRAINT fk_refund_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_refund_amount CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS refund_request_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  refund_request_id BIGINT UNSIGNED NOT NULL,
  ticket_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  KEY idx_refund_ticket (ticket_id),
  CONSTRAINT fk_refund_item_request FOREIGN KEY (refund_request_id) REFERENCES refund_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_refund_item_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id),
  CONSTRAINT chk_refund_item_amount CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS event_expenses (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  event_id BIGINT UNSIGNED NOT NULL,
  organizer_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(180) NOT NULL,
  category VARCHAR(80) NOT NULL,
  description TEXT NULL,
  amount DECIMAL(12,2) NOT NULL,
  expense_date DATE NOT NULL,
  receipt_url VARCHAR(500) NULL,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  review_note TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_expense_event_status (event_id, status),
  CONSTRAINT fk_expense_event FOREIGN KEY (event_id) REFERENCES events(id),
  CONSTRAINT fk_expense_organizer FOREIGN KEY (organizer_id) REFERENCES users(id),
  CONSTRAINT fk_expense_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_expense_amount CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS organizer_payouts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organizer_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  bank_name VARCHAR(100) NOT NULL,
  account_name VARCHAR(150) NOT NULL,
  account_number VARCHAR(80) NOT NULL,
  status ENUM('pending','approved','rejected','processing','paid','failed') NOT NULL DEFAULT 'pending',
  requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  paid_at DATETIME NULL,
  transfer_reference VARCHAR(150) NULL,
  review_note TEXT NULL,
  KEY idx_payout_organizer_status (organizer_id, status),
  CONSTRAINT fk_payout_organizer FOREIGN KEY (organizer_id) REFERENCES users(id),
  CONSTRAINT fk_payout_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_payout_amount CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS financial_ledger (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  event_id BIGINT UNSIGNED NOT NULL,
  order_id BIGINT UNSIGNED NULL,
  refund_request_id BIGINT UNSIGNED NULL,
  entry_type ENUM('ticket_revenue','refund','platform_commission','organizer_share','expense','payout','adjustment') NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  description VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_ledger_event_date (event_id, created_at),
  CONSTRAINT fk_ledger_event FOREIGN KEY (event_id) REFERENCES events(id),
  CONSTRAINT fk_ledger_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL,
  CONSTRAINT fk_ledger_refund FOREIGN KEY (refund_request_id) REFERENCES refund_requests(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
