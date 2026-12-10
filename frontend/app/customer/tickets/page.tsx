"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import CustomerShell from "@/components/layout/CustomerShell";
import { fetchMyTickets, type ApiMyTicket } from "@/lib/api";
import { QRCodeSVG } from "qrcode.react";


const GRADIENT = "bg-[linear-gradient(90deg,#8B5CF6_0%,#22D3EE_31%)]";
const GRADIENT_V = "bg-[linear-gradient(180deg,#8B5CF6_0%,#22D3EE_100%)]";

type Tab = "active" | "history" | "cancelled";

const tabs: { key: Tab; label: string }[] = [
  { key: "active", label: "Active Tickets" },
  { key: "history", label: "History" },
  { key: "cancelled", label: "Cancelled" },
];

function formatDate(date: string): string {
  if (!date) return "-";

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) return date;

  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

function formatTime(date: string): string {
  if (!date) return "";

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) return "";

  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(parsed);
}

function formatDateTime(date: string): string {
  const formattedDate = formatDate(date);
  const formattedTime = formatTime(date);

  return formattedTime
    ? `${formattedDate} · ${formattedTime}`
    : formattedDate;
}

function formatStatus(status: ApiMyTicket["ticket_status"]): string {
  switch (status) {
    case "valid":
      return "Ready To Use";
    case "used":
      return "Completed";
    case "cancelled":
      return "Cancelled";
    case "refunded":
      return "Refunded";
    default:
      return status;
  }
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className={`h-6 w-1 rounded-full ${GRADIENT_V}`} />
      <h2 className="text-lg font-semibold text-white">{children}</h2>
    </div>
  );
}

function Field({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  if (!value) return null;

  return (
    <div className="min-w-0">
      <p className="text-[11px] text-[#AAB0C5]">{label}</p>
      <p className="mt-0.5 truncate text-[13px] font-semibold text-white">
        {value}
      </p>
    </div>
  );
}

function QrCard({
  ticket,
  onOpenQr,
}: {
  ticket: ApiMyTicket;
  onOpenQr: () => void;
}) {
  return (
    <aside className="flex flex-col items-center rounded-xl border border-[#676D89] bg-[#171B26] px-6 py-4">
      <div className="flex w-full items-center justify-between text-[10px]">
        <span className="flex items-center gap-1.5 text-[#72E08C]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#72E08C]" />
          OFFICIAL PASS
        </span>
        <span className="font-semibold text-white">SECURE QR VALIDATION</span>
      </div>
      <button
        type="button"
        onClick={onOpenQr}
        aria-label="Open a larger ticket QR code"
        className="mt-5 flex h-[248px] w-[248px] items-center justify-center rounded-xl bg-white p-4 transition hover:ring-4 hover:ring-[#8B5CF6]/40 focus:outline-none focus:ring-4 focus:ring-[#8B5CF6]/60"
      >
        <QRCodeSVG
          value={ticket.ticket_code}
          size={216}
          level="H"
          bgColor="#FFFFFF"
          fgColor="#0B1020"
          marginSize={4}
          title={`QR code for ticket ${ticket.ticket_code}`}
        />
      </button>
      <p className="mt-4 text-center text-[11px] leading-relaxed text-[#AAB0C5]">
        <span className="font-semibold text-[#72E08C]">Official LYNORA Ticket</span>
        <br />
        Click the QR code to enlarge it for easier scanning.
      </p>
      <div className="mt-4 max-w-full truncate rounded-full border border-[#676D89] bg-[#0C1122] px-6 py-2 text-xs font-semibold tracking-wide text-white">
        CODE: {ticket.ticket_code}
      </div>
    </aside>
  );
}

function QrModal({
  ticket,
  onClose,
}: {
  ticket: ApiMyTicket;
  onClose: () => void;
}) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-md sm:p-5"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="ticket-qr-title"
        className="my-auto flex max-h-[92dvh] w-full max-w-[440px] flex-col overflow-y-auto rounded-2xl border border-[#676D89] bg-[#171B26] p-4 shadow-2xl sm:p-5"
      >
        <div className="flex shrink-0 items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold tracking-[0.18em] text-[#9B7BFF]">LYNORA OFFICIAL PASS</p>
            <h2 id="ticket-qr-title" className="mt-1 text-lg font-bold text-white">Scan E-Ticket</h2>
            <p className="mt-1 truncate text-xs text-[#AAB0C5]">{ticket.event_name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR code"
            className="shrink-0 rounded-lg border border-[#676D89] p-2 text-white transition hover:bg-white/10"
          >
            <span aria-hidden="true" className="text-lg leading-none">×</span>
          </button>
        </div>
        <div className="mx-auto mt-4 flex w-full max-w-[340px] justify-center rounded-xl bg-white p-3 sm:mt-5 sm:p-4">
          <QRCodeSVG
            value={ticket.ticket_code}
            size={320}
            level="H"
            bgColor="#FFFFFF"
            fgColor="#0B1020"
            marginSize={4}
            title={`Large QR code for ticket ${ticket.ticket_code}`}
            className="block h-auto w-full max-w-[320px]"
          />
        </div>
        <p className="mt-3 break-all text-center text-xs font-bold tracking-wide text-white">
          {ticket.ticket_code}
        </p>
        <p className="mx-auto mt-2 max-w-sm text-center text-xs leading-relaxed text-[#AAB0C5]">
          Ask the Event Organizer to scan this QR code. Keep your screen brightness high and show the code clearly.
        </p>
        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full shrink-0 rounded-lg bg-[#5456DE] px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
        >
          Done
        </button>
      </section>
    </div>,
    document.body
  );
}

// OTHER ACTIVE TICKETS

function OtherTicketRow({
  tickets,
  onOpenTicket,
  onOpenQr,
  selectedTicketId,
  onDownload,
}: {
  tickets: ApiMyTicket[];
  onOpenTicket: (ticketId: ApiMyTicket["ticket_id"]) => void;
  onOpenQr: () => void;
  selectedTicketId: ApiMyTicket["ticket_id"] | null;
  onDownload: () => void;
}) {
  return (
    <div className="space-y-4">
      {tickets.map((ticket) => {
        const isExpanded = String(ticket.ticket_id) === String(selectedTicketId);

        return (
          <article
            key={ticket.ticket_id}
            className="overflow-hidden rounded-xl border border-[#676D89] bg-[#171B26]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#676D89]/60 px-4 py-3">
              <div className="grid flex-1 gap-2 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] text-[#AAB0C5]">Order No.</p>
                  <p className="mt-0.5 text-sm font-semibold text-white">{ticket.order_code}</p>
                </div>
                <div>
                  <p className="text-[11px] text-[#AAB0C5]">Event Date</p>
                  <p className="mt-0.5 text-sm font-semibold text-white">{formatDateTime(ticket.start_date)}</p>
                </div>
              </div>
              <span className="rounded-full bg-[#12383A] px-3 py-1.5 text-[11px] font-semibold text-[#48D7D0]">● Ready To Use</span>
            </div>

            <div className="flex flex-wrap items-center gap-4 p-4">
              <img
                src={ticket.poster_url || "/images/hero/home.jpg"}
                alt={ticket.event_name}
                className="h-20 w-20 shrink-0 rounded-lg object-cover"
                onError={(e) => { e.currentTarget.src = "/images/hero/home.jpg"; }}
              />
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold text-white">{ticket.event_name}</h3>
                <p className="mt-1 text-xs text-[#AAB0C5]">{ticket.category_name} · LYNORA E-Ticket</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <span className="rounded-full border border-[#8B5CF6]/50 bg-[#8B5CF6]/10 px-2.5 py-1 text-[10px] font-semibold text-[#B99AFF]">E-Ticket</span>
                  <span className="rounded-full border border-[#676D89] bg-[#0C1122] px-2.5 py-1 text-[10px] text-[#C5CADB]">{ticket.ticket_code}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#676D89]/60 bg-[#0C1122]/60 px-4 py-3">
              <span className="text-xs text-[#AAB0C5]">Order: <strong className="font-medium text-white">{ticket.order_code}</strong></span>
              <button
                type="button"
                onClick={() => onOpenTicket(ticket.ticket_id)}
                aria-expanded={isExpanded}
                aria-label={`${isExpanded ? "Close" : "See"} e-ticket for ${ticket.event_name}`}
                className="rounded-lg bg-[#8B5CF6] px-4 py-2.5 text-xs font-bold text-white transition hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-[#A78BFA]"
              >
                <span className="flex items-center gap-2">
                  {isExpanded ? "Close Details" : "See E-Ticket"}
                  <img src="/icons/down-arrow.png" alt="" className={`h-3.5 w-3.5 object-contain transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                </span>
              </button>
            </div>

            {isExpanded && (
              <div className="border-t border-[#676D89]/60 bg-[#111625] p-4 sm:p-5">
                <div className="mb-4 flex items-start gap-2 rounded-lg border border-[#8B5CF6]/30 bg-[#8B5CF6]/10 p-3 text-xs text-[#D7D9E8]">
                  <span className="text-[#A78BFA]" aria-hidden="true">ⓘ</span>
                  <p>Ticket details are open below. Click the QR code to display a larger version for scanning.</p>
                </div>
                <div className="grid gap-4 lg:grid-cols-[1.35fr_0.9fr]">
                  <section className="rounded-xl border border-[#676D89]/50 bg-[#0C1122] p-4">
                    <h4 className="text-sm font-bold text-white">Order Information</h4>
                    <div className="mt-4 grid gap-x-5 gap-y-4 sm:grid-cols-2">
                      <Field label="Order Number" value={ticket.order_code} />
                      <Field label="Ticket Number" value={ticket.ticket_code} />
                      <Field label="Event Date & Time" value={formatDateTime(ticket.start_date)} />
                      <Field label="Category" value={ticket.category_name} />
                      <Field label="Venue" value={ticket.venue_name} />
                      <Field label="Venue Address" value={ticket.venue_address} />
                    </div>
                    <button
                      type="button"
                      onClick={onDownload}
                      className="mt-5 rounded-lg bg-[#5456DE] px-4 py-2.5 text-xs font-semibold text-white transition hover:brightness-110"
                    >
                      Download E-Ticket (PDF)
                    </button>
                  </section>
                  <QrCard ticket={ticket} onOpenQr={onOpenQr} />
                </div>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}

// HISTORY GRID

function HistoryGrid({
  tickets,
}: {
  tickets: ApiMyTicket[];
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {tickets.map((ticket) => (
        <article
          key={ticket.ticket_id}
          className="overflow-hidden rounded-xl border border-[#676D89] bg-[#171B26]"
        >
          <div className="relative h-36 bg-[#0C1122]">
            <img
              src={ticket.poster_url || "/images/hero/home.jpg"}
              alt={ticket.event_name}
              className="h-full w-full object-cover"
              onError={(e) => {
                e.currentTarget.src = "/images/hero/home.jpg";
              }}
            />

            <span className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-[10px] text-white">
              Completed
            </span>

            <span className="absolute right-2 top-2 rounded bg-black/60 px-2 py-0.5 text-[10px] text-white">
              {ticket.category_name}
            </span>
          </div>

          <div className="space-y-2 p-3">
            <h3 className="text-sm font-semibold text-white">
              {ticket.event_name}
            </h3>

            <p className="text-[11px] text-[#AAB0C5]">
              {formatDate(ticket.start_date)}
            </p>

            <p className="text-[11px] text-[#AAB0C5]">
              {ticket.venue_name || "Venue information unavailable"}
            </p>

            <div className="flex items-center justify-between gap-2 border-t border-[#676D89]/60 pt-3">
              <span className="truncate text-[10px] text-[#AAB0C5]">
                {ticket.ticket_code}
              </span>

              <span className="shrink-0 rounded-full bg-[#2E2723] px-2.5 py-1 text-[10px] font-semibold text-[#F5B84E]">
                USED
              </span>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

// CANCELLED TICKET LIST

function CancelledTickets({
  tickets,
}: {
  tickets: ApiMyTicket[];
}) {
  return (
    <div className="space-y-4">
      {tickets.map((ticket) => (
        <article
          key={ticket.ticket_id}
          className="flex items-center gap-4 rounded-xl border border-[#676D89] bg-[#171B26] p-4"
        >
          <img
            src={ticket.poster_url || "/images/hero/home.jpg"}
            alt={ticket.event_name}
            className="h-14 w-14 shrink-0 rounded-md object-cover opacity-60"
            onError={(e) => {
              e.currentTarget.src = "/images/hero/home.jpg";
            }}
          />

          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-semibold text-white">
              {ticket.event_name}
            </h3>

            <p className="mt-1 text-[11px] text-[#AAB0C5]">
              {ticket.category_name} · {ticket.ticket_code}
            </p>

            <p className="mt-1 text-[11px] text-[#AAB0C5]">
              {formatDate(ticket.start_date)}
            </p>
          </div>

          <span className="shrink-0 rounded-full bg-[#2F1E2A] px-2.5 py-1 text-[10px] font-semibold text-[#FF6B81]">
            {ticket.ticket_status === "refunded" ? "REFUNDED" : "CANCELLED"}
          </span>
        </article>
      ))}
    </div>
  );
}

// EMPTY STATE

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-[#676D89] bg-[#171B26] px-6 py-14 text-center">
      <img
        src="/icons/ticket.png"
        alt=""
        className="h-10 w-10 opacity-70"
      />

      <h3 className="mt-4 text-base font-semibold text-white">
        {message}
      </h3>

      <p className="mt-1 max-w-sm text-sm text-[#AAB0C5]">
       Your purchased tickets will appear here along with their available e-ticket information.
      </p>

      <Link
        href="/customer/explore"
        className="mt-5 rounded-md bg-[#8B5CF6] px-5 py-2 text-sm font-semibold text-white transition hover:brightness-110"
      >
        Buy Tickets
      </Link>
    </div>
  );
}

// MAIN PAGE

export default function MyTicketsPage() {
  const [tab, setTab] = useState<Tab>("active");

  const [tickets, setTickets] = useState<ApiMyTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedTicketId, setSelectedTicketId] = useState<ApiMyTicket["ticket_id"] | null>(null);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadTickets() {
      try {
        setLoading(true);
        setError("");

        const result = await fetchMyTickets();

        if (isMounted) {
          setTickets(result);

          // Tickets stay collapsed until the customer selects See E-Ticket.
          setSelectedTicketId(null);
        }
      } catch (err) {
        if (isMounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Gagal mengambil data tiket."
          );
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    loadTickets();

    return () => {
      isMounted = false;
    };
  }, []);

  const activeTickets = tickets.filter(
    (ticket) => ticket.ticket_status === "valid"
  );

  const historyTickets = tickets.filter(
    (ticket) => ticket.ticket_status === "used"
  );

  const cancelledTickets = tickets.filter(
    (ticket) =>
      ticket.ticket_status === "cancelled" ||
      ticket.ticket_status === "refunded"
  );

  const mainTicket = activeTickets.find(
    (ticket) => String(ticket.ticket_id) === String(selectedTicketId)
  );

  // All valid tickets remain visible in the active-ticket list.
  const otherActiveTickets = activeTickets;

  const handleOpenTicket = (ticketId: ApiMyTicket["ticket_id"]) => {
    setIsQrModalOpen(false);
    setSelectedTicketId((current) =>
      String(current) === String(ticketId) ? null : ticketId
    );
  };

  const handleDownloadTicket = () => {
    window.print();
  };

  return (
    <CustomerShell
      title="My Tickets"
      subtitle="E-ticket dan riwayat tiket konsermu"
    >
      {/* HEADING + TABS */}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p
            className={`${GRADIENT} bg-clip-text text-xs font-bold tracking-wide text-transparent`}
          >
            LYNORA E-TICKETS
          </p>

          <h1 className="mt-1 text-3xl font-extrabold text-white">
            MY TICKETS
          </h1>
        </div>

        <div className="flex gap-2">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                tab === t.key
                  ? "border-[#8B5CF6] bg-[#8B5CF6] text-white"
                  : "border-[#676D89] bg-transparent text-white hover:border-white/60"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* LOADING */}

      {loading && (
        <div className="mt-8 flex flex-col items-center justify-center rounded-xl border border-[#676D89] bg-[#171B26] py-16">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#676D89] border-t-[#8B5CF6]" />

          <p className="mt-4 text-sm text-[#AAB0C5]">
            Loading your tickets...
          </p>
        </div>
      )}

      {/* ERROR */}

      {!loading && error && (
        <div className="mt-6 rounded-xl border border-[#FF6B81]/40 bg-[#2F1E2A] p-5">
          <h3 className="text-sm font-semibold text-[#FF6B81]">
            Failed to Load Tickets
          </h3>

          <p className="mt-2 text-xs text-[#AAB0C5]">
            {error}
          </p>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-md bg-[#8B5CF6] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110"
          >
            Try Again
          </button>
        </div>
      )}

      {/* ACTIVE TICKETS */}

      {!loading && !error && tab === "active" && (
        <>
          {activeTickets.length === 0 ? (
            <div className="mt-6">
              <EmptyState message="	No Active Tickets Yet" />
            </div>
          ) : (
            <>
              <section className="mt-6 space-y-4">
                <OtherTicketRow
                  tickets={otherActiveTickets}
                  onOpenTicket={handleOpenTicket}
                  onOpenQr={() => setIsQrModalOpen(true)}
                  selectedTicketId={selectedTicketId}
                  onDownload={handleDownloadTicket}
                />
              </section>

              {mainTicket && (
                <>
                  <div id="ticket-print-area">
                    <div className="ticket-print-header">
                      <div>
                        <p className="ticket-print-brand">LYNORA</p>
                        <p className="ticket-print-subtitle">OFFICIAL E-TICKET</p>
                      </div>
                      <span className="ticket-print-status">{formatStatus(mainTicket.ticket_status)}</span>
                    </div>

                    <h1 className="ticket-print-event">{mainTicket.event_name}</h1>
                    {mainTicket.poster_url && (
                      <img
                        src={mainTicket.poster_url}
                        alt={mainTicket.event_name}
                        className="ticket-print-poster"
                      />
                    )}

                    <div className="ticket-print-content">
                      <div className="ticket-print-details">
                        <div><span>Date &amp; Time</span><strong>{formatDateTime(mainTicket.start_date)}</strong></div>
                        <div><span>Ticket No.</span><strong>{mainTicket.ticket_code}</strong></div>
                        <div><span>Category</span><strong>{mainTicket.category_name}</strong></div>
                        <div><span>Venue</span><strong>{mainTicket.venue_name || "-"}</strong></div>
                        <div><span>Venue Address</span><strong>{mainTicket.venue_address || "-"}</strong></div>
                        <div><span>Booking ID</span><strong>{mainTicket.order_code}</strong></div>
                      </div>

                      <div className="ticket-print-qr">
                        <QRCodeSVG
                          value={mainTicket.ticket_code}
                          size={190}
                          level="H"
                          bgColor="#FFFFFF"
                          fgColor="#0B1020"
                          marginSize={2}
                        />
                        <strong>{mainTicket.ticket_code}</strong>
                        <span>Present this QR code at the event check-in.</span>
                      </div>
                    </div>
                    <p className="ticket-print-footer">Keep this ticket and its QR code private. Each ticket can only be validated once.</p>
                  </div>

                  <style jsx global>{`
                    #ticket-print-area { display: none; }
                    @media print {
                      @page { size: A4; margin: 14mm; }
                      body * { visibility: hidden !important; }
                      #ticket-print-area,
                      #ticket-print-area * { visibility: visible !important; }
                      #ticket-print-area {
                        display: block !important;
                        position: absolute !important;
                        inset: 0 auto auto 0 !important;
                        width: 100% !important;
                        padding: 8mm !important;
                        color: #111827 !important;
                        background: #ffffff !important;
                        font-family: Arial, sans-serif !important;
                      }
                      .ticket-print-header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #8B5CF6; padding-bottom: 12px; }
                      .ticket-print-brand { margin: 0; font-size: 28px; font-weight: 800; letter-spacing: 2px; color: #764ED1; }
                      .ticket-print-subtitle { margin: 2px 0 0; font-size: 10px; letter-spacing: 2px; color: #64748b; }
                      .ticket-print-status { padding: 7px 12px; border-radius: 20px; background: #dcfce7; color: #166534; font-size: 11px; font-weight: 700; }
                      .ticket-print-event { margin: 22px 0 14px; font-size: 25px; font-weight: 800; color: #111827; }
                      .ticket-print-poster { width: 100%; max-height: 210px; object-fit: cover; border-radius: 10px; margin-bottom: 20px; }
                      .ticket-print-content { display: grid; grid-template-columns: 1fr 220px; gap: 24px; align-items: center; }
                      .ticket-print-details { display: grid; grid-template-columns: 1fr 1fr; gap: 18px 12px; }
                      .ticket-print-details div { min-width: 0; }
                      .ticket-print-details span { display: block; margin-bottom: 5px; font-size: 10px; color: #64748b; }
                      .ticket-print-details strong { display: block; overflow-wrap: anywhere; font-size: 12px; color: #111827; }
                      .ticket-print-qr { display: flex; flex-direction: column; align-items: center; gap: 9px; padding: 12px; border: 1px solid #d1d5db; border-radius: 12px; text-align: center; }
                      .ticket-print-qr strong { font-size: 10px; overflow-wrap: anywhere; color: #111827; }
                      .ticket-print-qr span { font-size: 9px; color: #64748b; }
                      .ticket-print-footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid #d1d5db; font-size: 9px; color: #64748b; }
                    }
                  `}</style>
                </>
              )}
            </>
          )}

          <section className="mt-10 space-y-1">
            <SectionTitle>Concert History</SectionTitle>

            <p className="pb-3 pl-4 text-xs text-[#AAB0C5]">
              A record of the concerts you&apos;ve attended with LYNORA.
            </p>

            {historyTickets.length > 0 ? (
              <HistoryGrid tickets={historyTickets.slice(0, 2)} />
            ) : (
              <p className="pl-4 text-xs text-[#AAB0C5]">
                No Concert History Yet
              </p>
            )}
          </section>
        </>
      )}

      {/* HISTORY */}

      {!loading && !error && tab === "history" && (
        <section className="mt-6 space-y-1">
          <SectionTitle>Concert History</SectionTitle>

          <p className="pb-3 pl-4 text-xs text-[#AAB0C5]">
            A record of the concerts you&apos;ve attended with LYNORA.
          </p>

          {historyTickets.length > 0 ? (
            <HistoryGrid tickets={historyTickets} />
          ) : (
            <EmptyState message="No Concert History Yet" />
          )}
        </section>
      )}

      {/* CANCELLED */}

      {!loading && !error && tab === "cancelled" && (
        <div className="mt-6">
          {cancelledTickets.length > 0 ? (
            <CancelledTickets tickets={cancelledTickets} />
          ) : (
            <EmptyState message="No Cancelled Tickets Yet" />
          )}
        </div>
      )}

      {isQrModalOpen && mainTicket && (
        <QrModal
          ticket={mainTicket}
          onClose={() => setIsQrModalOpen(false)}
        />
      )}
    </CustomerShell>
  );
}
