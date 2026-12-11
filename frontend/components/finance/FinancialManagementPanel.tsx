"use client";

import { useCallback, useEffect, useState } from "react";

type Role = "organizer" | "admin";
type Payload = {
  summary: Record<string, number>;
  events: Record<string, unknown>[];
  expenses: Record<string, unknown>[];
  payouts: Record<string, unknown>[];
  refunds?: Record<string, unknown>[];
  cancellations?: Record<string, unknown>[];
  expense_categories?: { id: number; name: string; description?: string | null }[];
};

const API_ROOT = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api").replace(/\/$/, "");
const money = (value: unknown) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(value || 0));
const statusStyle = "rounded-full border border-white/10 bg-white/5 px-2 py-1 text-[10px] capitalize text-slate-300";

async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const token = localStorage.getItem("token");
  const response = await fetch(`${API_ROOT}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success === false) throw new Error(result.message || "Request gagal.");
  return result as T;
}

export default function FinancialManagementPanel({ role }: { role: Role }) {
  const [data, setData] = useState<Payload | null>(null);
  const [tab, setTab] = useState(role === "organizer" ? "Overview" : "Overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [expense, setExpense] = useState({ event_id: "", title: "", expense_category_id: "", amount: "", expense_date: new Date().toISOString().slice(0, 10), description: "" });
  const [payout, setPayout] = useState({ amount: "", bank_name: "", account_name: "", account_number: "" });
  const [payoutFormKey, setPayoutFormKey] = useState(0);
  const [commission, setCommission] = useState<Record<number, string>>({});
  const [refundCutoff, setRefundCutoff] = useState<Record<number, string>>({});
  const [refundEnabled, setRefundEnabled] = useState<Record<number, boolean>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api<{ success: boolean; data: Payload }>(role === "organizer" ? "/finance/organizer/dashboard" : "/finance/admin/dashboard");
      if (role === "organizer") {
        const categoryResult = await api<{ success: boolean; data: Payload["expense_categories"] }>("/finance/expense-categories");
        result.data.expense_categories = categoryResult.data || [];
      }
      if (role === "admin") {
        const refundResult = await api<{ success: boolean; data: Record<string, unknown>[] }>("/finance/admin/refunds");
        result.data.refunds = refundResult.data;
      }
      const cancellationResult = await api<{ success: boolean; data: Record<string, unknown>[] }>(role === "organizer" ? "/events/organizer/cancellations" : "/events/admin/cancellations");
      result.data.cancellations = cancellationResult.data || [];
      setData(result.data);
      setCommission((result.data.events || []).reduce<Record<number, string>>((state, event) => { state[Number(event.id || event.event_id)] = String(event.platform_fee_percent ?? 10); return state; }, {}));
      setRefundCutoff((result.data.events || []).reduce<Record<number, string>>((state, event) => { state[Number(event.id || event.event_id)] = String(event.refund_cutoff_hours ?? 24); return state; }, {}));
      setRefundEnabled((result.data.events || []).reduce<Record<number, boolean>>((state, event) => { state[Number(event.id || event.event_id)] = Number(event.refund_enabled ?? 1) === 1; return state; }, {}));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat keuangan.");
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => { load(); }, [load]);

  async function run(action: () => Promise<unknown>, message: string): Promise<boolean> {
    setBusy(true); setNotice(""); setError("");
    try {
      await action();
      setNotice(message);
      await load();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Aksi gagal.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const tabs = role === "organizer" ? ["Overview", "Transactions", "Cancellations", "Expenses", "Payouts"] : ["Overview", "Refunds", "Cancellations", "Expenses", "Payouts"];
  const summary = data?.summary || {};
  const cards = role === "organizer"
    ? [["Gross Revenue", summary.gross_revenue], ["Net EO Share", summary.net_organizer_share], ["Refunds", summary.refunds], ["Available Balance", summary.available_balance]]
    : [["Gross Revenue", summary.gross_revenue], ["Platform Revenue", summary.platform_revenue], ["Refunds", summary.refunds], ["EO Share", summary.organizer_share]];

  if (loading && !data) return <section className="rounded-xl border border-white/10 bg-[#171B26] p-6 text-sm text-slate-300">Loading financial management...</section>;

  return (
    <section className="space-y-4 rounded-xl border border-white/10 bg-[#111827] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-violet-300">LYNORA FINANCIAL</p><h2 className="mt-1 text-lg font-extrabold text-white">{role === "organizer" ? "Financial Dashboard" : "Financial Management"}</h2></div>
        <button onClick={load} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-200">Refresh</button>
      </div>
      {error && <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-xs text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 p-3 text-xs text-emerald-300">{notice}</p>}
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">{cards.map(([label, value]) => <div key={String(label)} className="rounded-lg border border-white/10 bg-[#1B2232] p-3"><p className="text-[10px] text-slate-400">{label}</p><p className="mt-2 text-sm font-extrabold text-white">{money(value)}</p></div>)}</div>
      <div className="flex flex-wrap gap-1 border-b border-white/10 pb-2">{tabs.map((item) => <button key={item} onClick={() => setTab(item)} className={`rounded-md px-3 py-2 text-xs font-semibold ${tab === item ? "bg-violet-600 text-white" : "text-slate-400 hover:bg-white/5 hover:text-white"}`}>{item}</button>)}</div>

      {tab === "Overview" && <div className="space-y-3">
        <h3 className="text-sm font-bold text-white">Revenue per Concert</h3>
        <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-xs"><thead className="text-slate-400"><tr><th className="p-2">Concert</th><th className="p-2">Gross</th><th className="p-2">Refund</th><th className="p-2">Platform fee</th>{role === "admin" && <th className="p-2">Refund policy</th>}<th className="p-2">Expense</th></tr></thead><tbody>{(data?.events || []).map((event) => <tr key={String(event.id || event.event_id)} className="border-t border-white/10 text-slate-200"><td className="p-2">{String(event.name || event.event_name)}</td><td className="p-2">{money(event.gross_revenue)}</td><td className="p-2">{money(event.refunded)}</td><td className="p-2">{role === "admin" ? <div className="flex items-center gap-1"><input aria-label="Platform fee percent" className="w-14 rounded bg-[#0B1020] p-1" value={commission[Number(event.id || event.event_id)] || "10"} onChange={(e) => setCommission((current) => ({ ...current, [Number(event.id || event.event_id)]: e.target.value }))} /><span>%</span><button disabled={busy} onClick={() => run(() => api(`/finance/admin/events/${Number(event.id || event.event_id)}/commission`, "PUT", { platform_fee_percent: Number(commission[Number(event.id || event.event_id)]), refund_cutoff_hours: Number(refundCutoff[Number(event.id || event.event_id)]), refund_enabled: refundEnabled[Number(event.id || event.event_id)] }), "Komisi dan kebijakan refund konser diperbarui.")} className="rounded bg-violet-600 px-2 py-1 text-white">Save</button></div> : `${Number(event.platform_fee_percent || 10)}%`}</td>{role === "admin" && <td className="p-2"><div className="flex items-center gap-2"><input aria-label="Refund cutoff hours" type="number" min="0" max="8760" className="w-16 rounded bg-[#0B1020] p-1" value={refundCutoff[Number(event.id || event.event_id)] || "24"} onChange={(e) => setRefundCutoff((current) => ({ ...current, [Number(event.id || event.event_id)]: e.target.value }))} /><label className="flex items-center gap-1"><input type="checkbox" checked={refundEnabled[Number(event.id || event.event_id)] ?? true} onChange={(e) => setRefundEnabled((current) => ({ ...current, [Number(event.id || event.event_id)]: e.target.checked }))} />On</label></div></td>}<td className="p-2">{money(event.approved_expenses)}</td></tr>)}</tbody></table></div>
      </div>}

      {tab === "Transactions" && role === "organizer" && <div className="space-y-2"><h3 className="text-sm font-bold text-white">Financial activity</h3><p className="text-xs text-slate-400">Pendapatan tiket dan penyesuaian refund dihitung dari transaksi yang tercatat. Refund baru mengurangi saldo setelah Midtrans mengonfirmasi berhasil.</p>{(data?.refunds || []).map((item) => <div key={String(item.id)} className="flex justify-between gap-3 rounded-lg border border-white/10 p-3 text-xs"><span className="text-slate-200">{String(item.event_name)} · {String(item.order_code)} · <span className="capitalize">{String(item.status)}</span></span><b className="text-amber-300">-{money(item.amount)}</b></div>)}</div>}

      {tab === "Cancellations" && <div className="space-y-3">
        <div><h3 className="text-sm font-bold text-white">{role === "admin" ? "Concert cancellation requests" : "Cancellation monitoring"}</h3><p className="mt-1 text-[11px] text-slate-400">{role === "admin" ? "Review EO requests. Approval stops ticket sales and notifies customers; refunds remain a separate verified workflow." : "Read-only monitoring for your concerts. Cancellation decisions and refund processing are controlled by Super Admin."}</p></div>
        {(data?.cancellations || []).length === 0 && <p className="rounded-lg border border-white/10 p-4 text-xs text-slate-400">Belum ada permintaan pembatalan konser.</p>}
        {(data?.cancellations || []).map((item) => <div key={String(item.id)} className="rounded-lg border border-white/10 bg-[#1B2232] p-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs font-bold text-white">{String(item.event_name || "Concert")}</p><p className="mt-1 text-[10px] text-slate-400">{role === "admin" ? `EO: ${String(item.organizer_name || "-")} · ` : ""}Request #{String(item.id)} · {item.created_at ? new Date(String(item.created_at)).toLocaleString("id-ID") : ""}</p></div><span className={statusStyle}>{String(item.status || "pending")}</span></div>
          <p className="mt-2 whitespace-pre-wrap text-xs text-slate-300">{String(item.reason || "-")}</p>
          <div className="mt-3 grid grid-cols-2 gap-2 text-[10px] text-slate-400 sm:grid-cols-3"><span>Paid orders: <b className="text-white">{String(item.affected_orders ?? 0)}</b></span><span>Customers: <b className="text-white">{String(item.affected_customers ?? "-")}</b></span><span>Paid total: <b className="text-white">{money(item.paid_total)}</b></span></div>
         {Boolean(item.rejection_reason) && (<p className="mt-2 rounded bg-rose-500/10 p-2 text-[11px] text-rose-300"> Rejection reason: {String(item.rejection_reason)} </p>)}
          {role === "admin" && item.status === "pending" && <div className="mt-3 flex flex-wrap gap-2"><button disabled={busy} onClick={() => { if (window.confirm(`Approve cancellation for ${String(item.event_name)}? Ticket sales will stop and paid customers will be notified.`)) void run(() => api(`/events/admin/cancellations/${Number(item.id)}/review`, "PATCH", { action: "approve" }), "Pembatalan disetujui. EO dan customer terdampak telah diberi notifikasi."); }} className="rounded bg-emerald-600 px-3 py-2 text-[10px] font-bold text-white">Approve Cancellation</button><button disabled={busy} onClick={() => { const reason = window.prompt("Alasan penolakan pembatalan:"); if (reason?.trim()) void run(() => api(`/events/admin/cancellations/${Number(item.id)}/review`, "PATCH", { action: "reject", rejection_reason: reason.trim() }), "Permintaan pembatalan ditolak. EO telah diberi notifikasi."); }} className="rounded bg-rose-600 px-3 py-2 text-[10px] font-bold text-white">Reject Request</button></div>}
        </div>)}
      </div>}

      {tab === "Refunds" && role === "admin" && <div className="space-y-2"><h3 className="text-sm font-bold text-white">Refund requests</h3>{(data?.refunds || []).length === 0 && <p className="text-xs text-slate-400">Belum ada permintaan refund.</p>}{(data?.refunds || []).map((item) => <div key={String(item.id)} className="rounded-lg border border-white/10 bg-[#1B2232] p-3"><div className="flex flex-wrap justify-between gap-2"><div><p className="text-xs font-bold text-white">{String(item.event_name)} · {String(item.order_code)}</p><p className="mt-1 text-[10px] text-slate-400">{String(item.customer_name)} · {String(item.ticket_codes)} · {String(item.reason)}</p></div><div className="text-right"><p className="text-xs font-bold text-violet-300">{money(item.amount)}</p><span className={statusStyle}>{String(item.status)}</span></div></div><div className="mt-3 flex flex-wrap gap-2">{item.status === "pending" && <><button disabled={busy} onClick={() => run(() => api(`/finance/admin/refunds/${Number(item.id)}/review`, "PATCH", { action: "approve" }), "Refund diteruskan ke Midtrans.")} className="rounded bg-emerald-600 px-3 py-2 text-[10px] font-bold text-white">Approve</button><button disabled={busy} onClick={() => { const reason = window.prompt("Alasan penolakan refund:"); if (reason?.trim()) void run(() => api(`/finance/admin/refunds/${Number(item.id)}/review`, "PATCH", { action: "reject", rejection_reason: reason.trim() }), "Refund ditolak."); }} className="rounded bg-rose-600 px-3 py-2 text-[10px] font-bold text-white">Reject</button></>}{item.status === "processing" && <button disabled={busy} onClick={() => run(() => api(`/finance/admin/refunds/${Number(item.id)}/sync`, "POST"), "Status refund diperbarui dari Midtrans.")} className="rounded bg-violet-600 px-3 py-2 text-[10px] font-bold text-white">Check Midtrans Status</button>}</div></div>)}</div>}

      {tab === "Expenses" && <div className="space-y-3"><h3 className="text-sm font-bold text-white">Expense Management</h3>{role === "organizer" && <form className="grid gap-2 rounded-lg border border-white/10 bg-[#1B2232] p-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void run(() => api("/finance/expenses", "POST", { ...expense, event_id: Number(expense.event_id), amount: Number(expense.amount) }), "Pengeluaran dikirim untuk verifikasi.").then(() => setExpense({ event_id: "", title: "", expense_category_id: "", amount: "", expense_date: new Date().toISOString().slice(0, 10), description: "" })); }}><select required value={expense.event_id} onChange={(e) => setExpense({ ...expense, event_id: e.target.value })} className="rounded bg-[#0B1020] p-2 text-xs text-white"><option value="">Select concert</option>{(data?.events || []).map((event) => <option key={String(event.id)} value={String(event.id)}>{String(event.name)}</option>)}</select><input required placeholder="Expense title" value={expense.title} onChange={(e) => setExpense({ ...expense, title: e.target.value })} className="rounded bg-[#0B1020] p-2 text-xs text-white"/><select required value={expense.expense_category_id} onChange={(e) => setExpense({ ...expense, expense_category_id: e.target.value })} className="rounded bg-[#0B1020] p-2 text-xs text-white"><option value="">Select expense category</option>{(data?.expense_categories || []).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select><input required type="number" min="1" placeholder="Amount (IDR)" value={expense.amount} onChange={(e) => setExpense({ ...expense, amount: e.target.value })} className="rounded bg-[#0B1020] p-2 text-xs text-white"/><input required type="date" value={expense.expense_date} onChange={(e) => setExpense({ ...expense, expense_date: e.target.value })} className="rounded bg-[#0B1020] p-2 text-xs text-white"/><input placeholder="Description" value={expense.description} onChange={(e) => setExpense({ ...expense, description: e.target.value })} className="rounded bg-[#0B1020] p-2 text-xs text-white"/><button disabled={busy || !data?.expense_categories?.length} className="rounded bg-violet-600 px-3 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-2">Submit expense</button>{!data?.expense_categories?.length && <p className="text-[11px] text-amber-300 sm:col-span-2">Kategori pengeluaran belum tersedia. Jalankan migration expense categories terlebih dahulu.</p>}</form>}{(data?.expenses || []).map((item) => <div key={String(item.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 p-3 text-xs"><div><p className="font-semibold text-white">{String(item.title)} · {String(item.event_name)}</p><p className="text-slate-400">{String(item.category_name || item.category)} · {String(item.expense_date)}</p></div><div className="flex items-center gap-2"><b className="text-white">{money(item.amount)}</b><span className={statusStyle}>{String(item.status)}</span>{role === "admin" && item.status === "pending" && <><button onClick={() => run(() => api(`/finance/admin/expenses/${Number(item.id)}/review`, "PATCH", { status: "approved" }), "Pengeluaran disetujui.")} className="rounded bg-emerald-600 px-2 py-1 text-white">Approve</button><button onClick={() => run(() => api(`/finance/admin/expenses/${Number(item.id)}/review`, "PATCH", { status: "rejected" }), "Pengeluaran ditolak.")} className="rounded bg-rose-600 px-2 py-1 text-white">Reject</button></>}</div></div>)}</div>}

      {tab === "Payouts" && <div className="space-y-3"><h3 className="text-sm font-bold text-white">Payout Management</h3>{role === "organizer" && <form key={payoutFormKey} autoComplete="off" className="grid gap-2 rounded-lg border border-white/10 bg-[#1B2232] p-3 sm:grid-cols-2" onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const submitted = { ...payout };
          setBusy(true);
          setNotice("");
          setError("");
          try {
            await api("/finance/payouts", "POST", { ...submitted, amount: Number(submitted.amount) });
            // Clear the form immediately after the server confirms creation.
            setPayout({ amount: "", bank_name: "", account_name: "", account_number: "" });
            setPayoutFormKey((current) => current + 1);
            setNotice("Pengajuan payout dikirim ke Super Admin.");
            await load();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Pengajuan payout gagal.");
          } finally {
            setBusy(false);
          }
        }}><input required type="number" min="1" placeholder="Amount (IDR)" value={payout.amount} onChange={(e) => setPayout({ ...payout, amount: e.target.value })} className="rounded bg-[#0B1020] p-2 text-xs text-white"/><input required placeholder="Bank name" value={payout.bank_name} onChange={(e) => setPayout({ ...payout, bank_name: e.target.value })} className="rounded bg-[#0B1020] p-2 text-xs text-white"/><input required placeholder="Account holder" value={payout.account_name} onChange={(e) => setPayout({ ...payout, account_name: e.target.value })} className="rounded bg-[#0B1020] p-2 text-xs text-white"/><input required placeholder="Account number" value={payout.account_number} onChange={(e) => setPayout({ ...payout, account_number: e.target.value })} className="rounded bg-[#0B1020] p-2 text-xs text-white"/><button disabled={busy} className="rounded bg-violet-600 px-3 py-2 text-xs font-bold text-white sm:col-span-2">Request withdrawal</button></form>}{(data?.payouts || []).map((item) => <div key={String(item.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 p-3 text-xs"><div><p className="font-semibold text-white">{role === "admin" ? String(item.organizer_name) : String(item.bank_name)} · {money(item.amount)}</p><p className="text-slate-400">{String(item.bank_name)} · {String(item.account_number)}</p>{item.status === "rejected" && Boolean(String(item.review_note ?? item.rejection_reason ?? item.rejectionReason ?? "").trim()) && <p className="mt-1 text-[11px] text-rose-300">Rejection reason: {String(item.review_note ?? item.rejection_reason ?? item.rejectionReason).trim()}</p>}</div><div className="flex flex-wrap items-center gap-2"><span className={statusStyle}>{String(item.status)}</span>{role === "admin" && item.status === "pending" && <><button disabled={busy} onClick={() => run(() => api(`/finance/admin/payouts/${Number(item.id)}/review`, "PATCH", { status: "approved" }), "Payout disetujui.")} className="rounded bg-emerald-600 px-2 py-1 text-white disabled:opacity-50">Approve</button><button disabled={busy} onClick={() => { const reason = window.prompt("Alasan penolakan payout (wajib):"); if (reason === null) return; if (!reason.trim()) { window.alert("Alasan penolakan wajib diisi."); return; } void run(() => api(`/finance/admin/payouts/${Number(item.id)}/review`, "PATCH", { status: "rejected", review_note: reason.trim() }), "Payout ditolak. Alasan penolakan tersimpan dan dapat dilihat EO."); }} className="rounded bg-rose-600 px-2 py-1 text-white disabled:opacity-50">Reject</button></>}{role === "admin" && item.status === "approved" && <button onClick={() => run(() => api(`/finance/admin/payouts/${Number(item.id)}/review`, "PATCH", { status: "processing" }), "Payout masuk tahap transfer manual.")} className="rounded bg-amber-600 px-2 py-1 text-white">Mark Processing</button>}{role === "admin" && ["approved", "processing"].includes(String(item.status)) && <button onClick={() => run(() => api(`/finance/admin/payouts/${Number(item.id)}/review`, "PATCH", { status: "paid", transfer_reference: window.prompt("Transfer reference (optional):") || "manual-confirmation" }), "Payout ditandai telah dibayar.")} className="rounded bg-violet-600 px-2 py-1 text-white">Mark Paid</button>}</div></div>)}</div>}
      <p className="text-[10px] leading-relaxed text-slate-500">Payout ditandai Paid setelah transfer bank dilakukan dan dikonfirmasi manual oleh Super Admin. Sistem ini belum mengirim transfer bank otomatis. Refund hanya mengurangi pendapatan setelah status Succeeded dikonfirmasi Midtrans.</p>
    </section>
  );
}
