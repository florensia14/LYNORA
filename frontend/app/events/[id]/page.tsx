"use client";

import { useEffect, useMemo, useState } from "react";

import Link from "next/link";

import { useParams, useRouter } from "next/navigation";

import CustomerShell from "@/components/layout/CustomerShell";

import { fetchConcertById, fetchConcerts } from "@/lib/api";

import { API_URL, imageUrl, type Concert } from "@/lib/customer";

type Artist = {

  id?: number;

  name?: string | null;

  country?: string | null;

  photo_url?: string | null;

  image_url?: string | null;

  bio?: string | null;

};

type TicketCategory = {

  id: number;

  event_id?: number;

  name: string;

  price: number;

  quota?: number;

  benefit?: string | null;

  sold?: number;

  remaining: number;

};

type ScheduleItem = {

  time?: string;

  title?: string;

  description?: string;

};

type ConcertDetail = Concert & {

  artists?: Artist[];

  organizer_name?: string | null;

  venue_description?: string | null;

  venue_image?: string | null;

  latitude?: number | string | null;

  longitude?: number | string | null;

  ticket_categories?: TicketCategory[];

  schedule?: ScheduleItem[];

};

const FALLBACK_POSTER = "/images/hero/blackpink.jpg";

const WISHLIST_EVENT = "lynora:wishlist-updated";

type TabKey = "overview" | "tickets" | "venue" | "terms";

function posterUrl(path?: string | null) {

  if (!path) return FALLBACK_POSTER;

  if (path.startsWith("/") || /^https?:\/\//i.test(path)) return path;

  return imageUrl(path);

}

function money(value?: number) {

  if (typeof value !== "number" || Number.isNaN(value)) return "Price unavailable";

  return new Intl.NumberFormat("id-ID", {

    style: "currency",

    currency: "IDR",

    maximumFractionDigits: 0,

  }).format(value);

}

function isConcertEnded(concert: ConcertDetail) {

  const status = String(concert.sales_status || concert.status || "").toLowerCase();

  if (["ended", "completed", "finished", "past"].includes(status)) return true;

  if (concert.end_date) {

    const endDate = new Date(concert.end_date);

    if (!Number.isNaN(endDate.getTime()) && endDate.getTime() < Date.now()) return true;

  }

  return false;

}

function getConcertLifecycleLabel(concert: ConcertDetail) {
  const lifecycle = String((concert as ConcertDetail & { lifecycle_status?: string }).lifecycle_status || "").toLowerCase();
  if (lifecycle === "ongoing") return "LIVE NOW";
  if (lifecycle === "completed") return "COMPLETED";

  const now = Date.now();
  const start = new Date(concert.start_date).getTime();
  const end = new Date(concert.end_date || concert.start_date).getTime();
  if (!Number.isNaN(end) && now >= end) return "COMPLETED";
  if (!Number.isNaN(start) && now >= start) return "LIVE NOW";
  return "UPCOMING";
}

function dateTime(value?: string) {

  if (!value) return "Date to be announced";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Date to be announced";

  return (

    new Intl.DateTimeFormat("en-GB", {

      weekday: "long",

      day: "2-digit",

      month: "long",

      year: "numeric",

      hour: "2-digit",

      minute: "2-digit",

      timeZone: "Asia/Jakarta",

    }).format(date) + " WIB"

  );

}

type WishlistApiResponse = {
  wishlists?: { event_id?: number | string; id?: number | string }[];
  message?: string;
};

async function fetchWishlistIds(): Promise<string[]> {
  const token = localStorage.getItem("token");
  if (!token) return [];

  const response = await fetch(`${API_URL}/wishlist`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => null)) as WishlistApiResponse | null;

  if (response.status === 401 || response.status === 403) {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    throw new Error("Your session has expired. Please log in again.");
  }

  if (!response.ok) {
    throw new Error(payload?.message || "Failed to sync wishlist.");
  }

  return Array.isArray(payload?.wishlists)
    ? payload.wishlists
        .map((item) => String(item.event_id ?? item.id ?? ""))
        .filter(Boolean)
    : [];
}

function SectionHeading({ children }: { children: React.ReactNode }) {

  return (

    <div className="mb-4 flex items-center gap-3">

      <span className="h-7 w-1.5 shrink-0 rounded-full bg-gradient-to-b from-[#8B5CF6] to-[#22D3EE]" />

      <h2 className="text-base font-black text-white sm:text-lg">{children}</h2>

    </div>

  );

}

function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {

  return (

    <section className={`min-w-0 rounded-xl border border-[#676D89] bg-[#161624] p-4 sm:p-5 ${className}`}>

      {children}

    </section>

  );

}

const tabs: { id: TabKey; label: string }[] = [

  { id: "overview", label: "Overview & Lineup" },

  { id: "tickets", label: "Ticket categories" },

  { id: "venue", label: "Venue & seating" },

  { id: "terms", label: "Terms & FAQ" },

];

export default function EventDetailPage() {

  const params = useParams<{ id: string }>();

  const router = useRouter();

  const eventId = String(params.id || "");

  const [concert, setConcert] = useState<ConcertDetail | null>(null);

  const [similar, setSimilar] = useState<Concert[]>([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const [wishlisted, setWishlisted] = useState(false);

  const [activeTab, setActiveTab] = useState<TabKey>("overview");

  const [isVenueMapExpanded, setIsVenueMapExpanded] = useState(false);

  const [selectedTicket, setSelectedTicket] = useState(0);

  const [quantity, setQuantity] = useState(1);

  useEffect(() => {

    let mounted = true;

    async function loadEvent() {

      try {

        setLoading(true);

        setError("");

        // Ambil detail konser langsung berdasarkan ID

        const detail = await fetchConcertById(eventId);

        if (!mounted) return;

        setConcert(detail as ConcertDetail);

        // Ambil daftar konser hanya untuk rekomendasi konser serupa

        try {

          const events = await fetchConcerts();

          if (!mounted) return;

          setSimilar(

            events

              .filter((item) => String(item.id) !== eventId)

              .sort(

                (a, b) =>

                  Number(b.category_name === detail.category_name) -

                  Number(a.category_name === detail.category_name)

              )

          );

        } catch (similarError) {

          console.error("Failed to load similar concerts:", similarError);

          if (mounted) {

            setSimilar([]);

          }

        }

      } catch (loadError) {

        console.error("Failed to load event detail:", loadError);

        if (mounted) {

          setConcert(null);

          setError(

            loadError instanceof Error

              ? loadError.message

              : "Unable to load concert details. Please try again."

          );

        }

      } finally {

        if (mounted) {

          setLoading(false);

        }

      }

    }

    loadEvent();

    return () => {

      mounted = false;

    };

  }, [eventId]);

  useEffect(() => {
    let mounted = true;

    const syncWishlist = async () => {
      try {
        const ids = await fetchWishlistIds();
        if (mounted) setWishlisted(ids.includes(eventId));
      } catch (syncError) {
        console.error("Failed to sync event wishlist:", syncError);
        if (mounted) setWishlisted(false);
      }
    };

    const handleWishlistUpdate = () => {
      void syncWishlist();
    };

    void syncWishlist();
    window.addEventListener("storage", handleWishlistUpdate);
    window.addEventListener(WISHLIST_EVENT, handleWishlistUpdate);

    return () => {
      mounted = false;
      window.removeEventListener("storage", handleWishlistUpdate);
      window.removeEventListener(WISHLIST_EVENT, handleWishlistUpdate);
    };
  }, [eventId]);

  const tickets = useMemo<TicketCategory[]>(

    () => concert?.ticket_categories ?? [],

    [concert],

  );

  const currentTicket = tickets[selectedTicket];

  const totalPrice = (currentTicket?.price || 0) * quantity;

  async function toggleWishlist() {
    if (!concert) return;

    const token = localStorage.getItem("token");
    if (!token) {
      window.alert("Please log in to use your wishlist.");
      router.push("/login");
      return;
    }

    const shouldAdd = !wishlisted;

    try {
      const response = await fetch(`${API_URL}/wishlist/${concert.id}`, {
        method: shouldAdd ? "POST" : "DELETE",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
      });

      const payload = (await response.json().catch(() => null)) as { message?: string } | null;

      if (response.status === 401 || response.status === 403) {
        localStorage.removeItem("token");
        localStorage.removeItem("user");
        router.push("/login");
        return;
      }

      if (!response.ok) {
        throw new Error(payload?.message || "Unable to update wishlist.");
      }

      setWishlisted(shouldAdd);
      window.dispatchEvent(new CustomEvent(WISHLIST_EVENT));
      window.alert(
        shouldAdd
          ? "Concert has been added to your wishlist."
          : "Concert has been removed from your wishlist.",
      );
    } catch (wishlistError) {
      console.error("Failed to update wishlist:", wishlistError);
      window.alert(
        wishlistError instanceof Error
          ? wishlistError.message
          : "Unable to update wishlist. Please try again.",
      );
    }
  }

  if (loading) {

    return (

      <CustomerShell title="Concert Details" subtitle="Discover every detail of this live experience.">

        <main className="w-full min-w-0 px-3 py-5 sm:px-5 lg:px-7">

          <div className="h-[230px] animate-pulse rounded-2xl bg-[#161624]" />

          <div className="mt-5 h-14 animate-pulse rounded-xl bg-[#161624]" />

          <div className="mt-5 h-[520px] animate-pulse rounded-xl bg-[#161624]" />

        </main>

      </CustomerShell>

    );

  }

  if (!concert) {

    return (

      <CustomerShell title="Concert Details" subtitle="Concert information">

        <main className="w-full px-4 py-16">

          <div className="mx-auto max-w-2xl rounded-2xl border border-[#676D89] bg-[#161624] p-8 text-center">

            <p className="text-xs font-black text-[#F5B84E]">EVENT NOT FOUND</p>

            <h1 className="mt-3 text-2xl font-black text-white">Concert unavailable</h1>

            <p className="mt-2 text-sm text-slate-400">{error || "This event may have been removed."}</p>

            <Link href="/customer/explore" className="mt-6 inline-flex rounded-xl bg-[#6255DF] px-5 py-3 text-sm font-extrabold text-white">

              Explore concerts

            </Link>

          </div>

        </main>

      </CustomerShell>

    );

  }

  const artists = concert.artists ?? [];


  const eventEnded = isConcertEnded(concert);

  const salesStatus = String(concert.sales_status || "").toLowerCase();

  const canPurchase =

    !eventEnded &&

    salesStatus === "on_sale" &&

    currentTicket !== undefined &&

    currentTicket.remaining >= quantity;

  return (

    <CustomerShell title="Concert Details" subtitle="Discover every detail of this live experience.">

      <main className="w-full min-w-0 px-3 pb-8 pt-4 sm:px-5 sm:pb-10 sm:pt-5 lg:px-7 xl:px-8">

        {/* BACK BUTTON: berada di luar hero dan responsif */}

        <div className="mb-3 flex w-full items-center sm:mb-4">

          <button

            type="button"

            onClick={() => router.back()}

            aria-label="Go back"

            className="inline-flex min-h-9 items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/[0.06] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] sm:min-h-10 sm:px-3 sm:text-sm"

          >

            <img

              src="/icons/back.png"

              alt=""

              className="h-4 w-4 shrink-0 object-contain sm:h-5 sm:w-5"

            />

            <span>Back</span>

          </button>

        </div>

        {/* HERO — mengikuti ukuran Featured Hero Home/Explore */}

        <section className="relative isolate flex min-h-[230px] w-full min-w-0 select-none items-end overflow-hidden rounded-xl border border-white/10 bg-[#0B1122] sm:min-h-[250px] sm:items-center lg:min-h-[275px]">

          <img

            src={posterUrl(concert.poster_url)}

            alt={concert.name}

            className="absolute inset-0 -z-20 h-full w-full object-cover object-center"

          />

          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#080D20] via-[#080D20]/75 to-[#080D20]/25 sm:bg-gradient-to-r sm:from-[#080D20]/95 sm:via-[#080D20]/70 sm:to-[#080D20]/20" />

          <div className="w-full min-w-0 p-4 pb-10 sm:p-6 sm:pb-11 lg:p-7 lg:pb-12">

            <div className="w-full min-w-0 max-w-[560px]">

              <div className="flex flex-wrap items-center gap-2">

                <span className="rounded-full bg-[#C30437] px-3.5 py-1.5 text-[10px] font-black tracking-wide text-white sm:px-4 sm:text-xs">

                  {getConcertLifecycleLabel(concert)}

                </span>

                {concert.category_name && (

                  <span className="rounded-full border border-white/30 bg-[#161624]/60 px-3.5 py-1.5 text-[10px] font-extrabold text-white">

                    {concert.category_name}

                  </span>

                )}



              </div>

              <h1 className="mt-2.5 line-clamp-2 break-words text-xl font-black leading-tight text-white min-[420px]\:text-2xl sm:mt-3 sm:text-[28px] lg:text-[32px]">

                {concert.name}

              </h1>

              <div className="mt-2.5 flex flex-col gap-1.5 text-[11px] font-semibold text-white sm:mt-3 sm:flex-row sm:flex-wrap sm:gap-x-5 sm:text-xs">

                <div className="flex items-center gap-2">

                  <img

                    src="/icons/calendar (1).png"

                    alt=""

                    className="h-4 w-4 shrink-0 object-contain sm:h-5 sm:w-5"

                  />

                  <span>{dateTime(concert.start_date)}</span>

                </div>

                <div className="flex min-w-0 items-start gap-2 sm:items-center">

                  <img

                    src="/icons/pin.png"

                    alt=""

                    className="mt-0.5 h-4 w-4 shrink-0 object-contain sm:mt-0 sm:h-5 sm:w-5"

                  />

                  <span className="line-clamp-2 min-w-0 break-words">

                    {concert.venue_name || "Venue to be announced"}

                    {concert.venue_address ? `, ${concert.venue_address}` : ""}

                  </span>

                </div>

              </div>

              <div className="mt-3 flex items-center gap-2 sm:mt-4 sm:gap-2.5">

                {!eventEnded && (

                <button

                  type="button"

                  onClick={() => setActiveTab("tickets")}

                  className="flex items-center justify-center gap-1.5 rounded-lg bg-[#5456DE] px-4 py-2.5 text-xs font-extrabold text-white shadow-md transition hover:bg-[#6B6DE8] focus-visible:ring-2 focus-visible:ring-[#22D3EE]"

                >

                  <img

                    src="/icons/ticket (1).png"

                    alt=""

                    className="h-4 w-4 object-contain"

                  />

                  Find Tickets

                </button>

                )}

                <button

                  type="button"

                  onClick={toggleWishlist}

                  aria-label={wishlisted ? "Remove from wishlist" : "Add to wishlist"}

                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/30 bg-[#0B1122]/80 transition hover:scale-105 focus-visible:ring-2 focus-visible:ring-[#22D3EE]"

                >

                  <img

                    src={wishlisted ? "/icons/wishlist(1).png" : "/icons/wishlist.png"}

                    alt=""

                    className="h-[18px] w-[18px] object-contain"

                  />

                </button>

              </div>

            </div>

          </div>

        </section>

        {/* TAB BAR: one outer border, clean tabs like the reference */}

        <nav

          aria-label="Event detail sections"

          className="mt-4 flex w-full min-w-0 gap-1.5 overflow-x-auto rounded-xl border border-[#454B63] bg-[#161624] p-1.5 sm:mt-5 sm:gap-2 sm:p-2"

        >

          {tabs.map((tab) => (

            <button

              key={tab.id}

              type="button"

              onClick={() => setActiveTab(tab.id)}

              aria-current={activeTab === tab.id ? "page" : undefined}

              className={`min-h-10 min-w-[145px] flex-1 whitespace-nowrap rounded-lg px-3 py-2.5 text-[11px] font-bold transition sm:min-w-0 sm:px-3 sm:text-sm ${activeTab === tab.id

                ? "bg-[#514FE5] text-white shadow-sm"

                : "border border-transparent bg-transparent text-slate-400 hover:bg-white/[0.04] hover:text-white"

                }`}

            >

              {tab.label}

            </button>

          ))}

        </nav>

        {/* TAB CONTENT: konten kiri + ticket panel kanan, keduanya mengisi lebar penuh */}

        <div className="mt-4 grid w-full min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,340px)] xl:gap-5">

          <div className="min-w-0 space-y-4">

            {activeTab === "overview" && (

              <>

                <Panel>

                  <div className="flex items-center justify-between gap-3">

                    <SectionHeading>About the show</SectionHeading>

                    <span className="shrink-0 text-[9px] font-bold text-cyan-300">Event information</span>

                  </div>

                  <p className="whitespace-pre-line text-xs leading-6 text-slate-300 sm:text-sm">

                    {concert.description || `Get ready for an unforgettable live music experience at ${concert.venue_name || "the venue"}. Join fellow music fans for a night of incredible performances.`}

                  </p>

                  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">

                    {[

                      ["Category", concert.category_name || "Not provided"],

                      ["Ticket quota", String(concert.total_quota ?? 0)],

                      ["Tickets sold", String(concert.total_sold ?? 0)],

                      ["Official promoter", concert.organizer_name || "LYNORA"],

                    ].map(([label, value]) => (

                      <div key={label} className="rounded-lg border border-[#676D89] bg-[#161624]/60 p-3">

                        <p className="text-[9px] font-bold text-slate-500">{label}</p>

                        <p className="mt-1 text-xs font-black text-cyan-300">{value}</p>

                      </div>

                    ))}

                  </div>

                </Panel>

                <Panel>

                  <div className="flex items-center justify-between gap-3">

                    <SectionHeading>Lineup & artist profiles</SectionHeading>

                    <span className="text-[9px] font-bold text-cyan-300">Headlining act</span>

                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">

                    {artists.map((artist, index) => (

                      <article key={`${artist.name || "artist"}-${index}`} className="min-w-0 overflow-hidden rounded-lg border border-[#676D89] bg-[#161624]/70">

                        <div className="h-32 overflow-hidden bg-gradient-to-br from-[#6255DF]/40 to-[#22D3EE]/10 sm:h-40">

                          <img src={posterUrl(artist.photo_url || artist.image_url || concert.poster_url)} alt={artist.name || "Artist"} className="h-full w-full object-cover" />

                        </div>

                        <div className="p-2.5">

                          <h3 className="truncate text-xs font-extrabold text-white">{artist.name || "Artist to be announced"}</h3>

                          <p className="mt-1 text-[10px] text-slate-400">{artist.country || concert.artist_country || "Artist"}</p>

                          {artist.bio && <p className="mt-2 line-clamp-3 text-[10px] leading-relaxed text-slate-400">{artist.bio}</p>}

                        </div>

                      </article>

                    ))}

                  </div>

                  <div className="mt-4 rounded-lg border border-[#676D89] bg-[#161624]/60 p-3">

                    <p className="text-xs font-extrabold text-white">Official <span className="text-pink-300">[{concert.name}]</span> World Tour setlist</p>

                    <p className="mt-1 text-[10px] text-slate-400">Setlist and performance details will be announced by the organizer.</p>

                  </div>

                </Panel>

                <Panel className="sm:p-6">

                  <h3 className="mb-5 text-lg font-black text-white sm:text-2xl">
                    Event schedule · both nights
                  </h3>

                  <div className="divide-y divide-white/20">

                    {[
                      { time: "4:00 PM", description: "Gates open and merch booths start" },
                      { time: "6:30 PM", description: "Entry for Floor and Lower Tribune closes" },
                      { time: "7:30 PM", description: "Show starts" },
                      { time: "~10:00 PM", description: "Show ends and staggered exit begins" },
                    ].map((item) => (

                      <div key={item.time} className="grid grid-cols-[105px_minmax(0,1fr)] items-center gap-3 py-4 sm:grid-cols-[150px_minmax(0,1fr)] sm:py-5">

                        <p className="text-base font-black text-cyan-400 sm:text-xl">{item.time}</p>

                        <p className="text-right text-xs leading-relaxed text-slate-300 sm:text-base">
                          {item.description}
                        </p>

                      </div>

                    ))}

                  </div>

                </Panel>

              </>

            )}

            {activeTab === "tickets" && (

              <>

                {salesStatus !== "on_sale" && (

                  <div className="rounded-xl border border-[#8B5CF6]/40 bg-[#17142B] p-5 sm:p-6">

                    <p className="text-xs font-black uppercase tracking-wider text-violet-300">

                      {salesStatus === "coming_soon" ? "Coming Soon" : salesStatus === "sold_out" ? "Sold Out" : salesStatus === "ended" || eventEnded ? "Ended" : salesStatus === "sales_closed" ? "Sales Closed" : "Ticket Sales Unavailable"}

                    </p>

                    <h2 className="mt-2 text-lg font-black text-white">

                      {salesStatus === "coming_soon" ? "Ticket Sales Have Not Started" : salesStatus === "sold_out" ? "All Tickets Are Sold Out" : salesStatus === "ended" || eventEnded ? "This Concert Has Ended" : salesStatus === "sales_closed" ? "Ticket Sales Have Closed" : "Ticket Sales Are Currently Unavailable"}

                    </h2>

                    <p className="mt-2 text-sm leading-relaxed text-slate-300">

                      {salesStatus === "coming_soon" && concert.sales_start_at

                        ? `Ticket sales will open on ${new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(concert.sales_start_at))} WIB.`

                        : salesStatus === "sold_out"

                          ? "Unfortunately, all tickets for this concert have been sold out."

                          : salesStatus === "ended" || eventEnded

                            ? "This concert has ended. Please explore other upcoming concerts."

                            : "Ticket sales are not available at the moment. Please check again later."}

                    </p>

                  </div>

                )}

                <Panel>

                  <div className="flex items-center justify-between gap-3">

                    <SectionHeading>Ticket categories & benefits</SectionHeading>

                    <span className="text-[9px] font-bold text-cyan-300">All prices include tax</span>

                  </div>

                  <div className="space-y-3">

                    {tickets.map((ticket, index) => (

                      <button

                        key={`${ticket.name}-${index}`}

                        type="button"

                        onClick={() => canPurchase && setSelectedTicket(index)}

                        disabled={!canPurchase}

                        className={`w-full ${!canPurchase ? "cursor-not-allowed opacity-60" : ""} rounded-lg border p-3 text-left transition sm:p-4 ${selectedTicket === index ? "border-[#8B5CF6] bg-[#6255DF]/15" : "border-[#676D89] bg-[#161624]/50 hover:border-[#8B5CF6]/60"

                          }`}

                      >

                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">

                          <div className="min-w-0">

                            <h3 className="text-xs font-black text-white sm:text-sm">{ticket.name}</h3>

                            <p className="mt-1 text-[10px] leading-relaxed text-slate-400">{ticket.benefit || "No additional benefits have been provided."}</p>

                            <p className="mt-1 text-[10px] text-cyan-300">{ticket.remaining} tickets available</p>

                          </div>

                          <div className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end">

                            <span className="text-xs font-black text-white">{money(ticket.price)}</span>

                            <span className={`rounded-md px-3 py-1.5 text-[10px] font-extrabold ${selectedTicket === index ? "bg-[#8B5CF6] text-white" : "bg-[#6255DF]/30 text-violet-200"}`}>

                              {selectedTicket === index ? "Selected" : "Select ticket"}

                            </span>

                          </div>

                        </div>

                      </button>

                    ))}

                    {!tickets.length && <p className="rounded-lg bg-[#161624]/60 p-4 text-xs text-slate-400">Ticket categories have not been published yet.</p>}

                  </div>

                </Panel>

                <Panel>

                  <SectionHeading>Ticket rules</SectionHeading>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">

                    {[

                      ["Purchase limit", "Each account may purchase up to the limit shown during checkout."],

                      ["E-ticket delivery", "Your e-ticket will be available in My Tickets after successful payment."],

                      ["Name & ID check", "Bring a valid identification document matching the ticket details."],

                      ["Payment options", "Available payment methods will be displayed during checkout."],

                    ].map(([title, description]) => (

                      <div key={title} className="rounded-lg border border-[#676D89] bg-[#161624]/60 p-3">

                        <h3 className="text-xs font-extrabold text-white">{title}</h3>

                        <p className="mt-1 text-[10px] leading-relaxed text-slate-400">{description}</p>

                      </div>

                    ))}

                  </div>

                </Panel>

              </>

            )}

            {activeTab === "venue" && (
              <>
                <Panel>
                  <SectionHeading>Venue & location</SectionHeading>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(110px,0.9fr)_minmax(0,1.1fr)] sm:items-start sm:gap-3">
                    <div className="min-w-0">
                      {concert.latitude != null &&
                      concert.longitude != null &&
                      Number.isFinite(Number(concert.latitude)) &&
                      Number.isFinite(Number(concert.longitude)) ? (
                        <>
                          <div className="group relative h-[210px] overflow-hidden rounded-lg border border-[#676D89] bg-[#0B1122] sm:h-[220px]">
                            <iframe
                              title={`Interactive map of ${concert.venue_name || "concert venue"}`}
                              className="h-full w-full"
                              loading="lazy"
                              referrerPolicy="no-referrer-when-downgrade"
                              allowFullScreen
                              src={`https://www.openstreetmap.org/export/embed.html?bbox=${Number(concert.longitude) - 0.008}%2C${Number(concert.latitude) - 0.006}%2C${Number(concert.longitude) + 0.008}%2C${Number(concert.latitude) + 0.006}&layer=mapnik&marker=${Number(concert.latitude)}%2C${Number(concert.longitude)}`}
                            />
                            <button
                              type="button"
                              onClick={() => setIsVenueMapExpanded(true)}
                              aria-label="Expand venue map"
                              title="Expand map"
                              className="absolute bottom-2 right-2 z-10 grid h-9 w-9 place-items-center rounded-lg border border-slate-300/40 bg-[#0B1122]/90 text-white shadow-lg transition hover:bg-[#5456DE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
                            >
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
                                <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M3 16v3a2 2 0 0 0 2 2h3" />
                              </svg>
                            </button>
                          </div>
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${Number(concert.latitude)},${Number(concert.longitude)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-2.5 inline-flex items-center text-xs font-extrabold text-[#A78BFA] transition hover:text-[#C4B5FD]"
                          >
                            Open in Google Maps ↗
                          </a>
                        </>
                      ) : concert.venue_address ? (
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(concert.venue_address)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="flex h-28 items-center justify-center rounded-lg border border-[#676D89] bg-[#161624] p-3 text-center text-[10px] font-semibold text-slate-400 transition hover:border-[#8B5CF6]"
                        >
                          Map coordinates unavailable. Open venue in Google Maps ↗
                        </a>
                      ) : (
                        <div className="flex h-28 items-center justify-center rounded-lg border border-[#676D89] bg-[#161624] p-3 text-center text-[10px] text-slate-400">
                          Venue location has not been provided.
                        </div>
                      )}
                    </div>

                    <div className="min-w-0">
                      <h3 className="text-xs font-extrabold leading-snug text-white sm:text-sm">
                        {concert.venue_name || "Venue to be announced"}
                      </h3>
                      <p className="mt-1 text-[10px] leading-relaxed text-slate-400 sm:text-[11px]">
                        {concert.venue_address || "Venue address will be announced."}
                      </p>
                      <ul className="mt-2 space-y-1.5 text-[9px] leading-relaxed text-slate-300 sm:text-[10px]">
                        <li>• Capacity: To be confirmed by venue</li>
                        <li>• Gates open: Check event schedule</li>
                        <li>• Accessibility: Contact the venue for assistance</li>
                      </ul>
                    </div>
                  </div>
                </Panel>

                <Panel>
                  <SectionHeading>Seating & entry gates</SectionHeading>
                  <div className="divide-y divide-white/10">
                    {[
                      {
                        name: "Festival Floor",
                        detail: "Enter through Gate 5. Please follow the floor staff's directions.",
                      },
                      {
                        name: "Lower Tribune",
                        detail: "Use Gates 3–7 and follow the signs to your seating block.",
                      },
                      {
                        name: "Tribune",
                        detail: "Access is available through Gates 3–7. Follow venue signage.",
                      },
                      {
                        name: "Upper Tribune",
                        detail: "Use Gates 1–2 or 8–10. Please allow extra time to reach your seat.",
                      },
                    ].map((item) => (
                      <div
                        key={item.name}
                        className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-3 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] sm:gap-5"
                      >
                        <h3 className="text-[10px] font-extrabold text-[#22D3EE] sm:text-xs">
                          {item.name}
                        </h3>
                        <p className="text-right text-[9px] leading-relaxed text-slate-400 sm:text-[10px]">
                          {item.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </Panel>

                {isVenueMapExpanded && concert.latitude != null && concert.longitude != null && (
                  <div
                    className="fixed inset-0 z-[100] flex items-center justify-center bg-[#050713]/95 p-3 backdrop-blur-sm sm:p-6"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Expanded venue map"
                  >
                    <div className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#676D89] bg-[#161624] shadow-2xl">
                      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-5">
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-extrabold text-white sm:text-base">{concert.venue_name || "Concert venue"}</h3>
                          <p className="mt-0.5 truncate text-[10px] text-slate-400 sm:text-xs">{concert.venue_address || "Venue location"}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsVenueMapExpanded(false)}
                          aria-label="Close expanded map"
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/15 text-white transition hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
                        >
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden="true"><path d="m18 6-12 12M6 6l12 12" /></svg>
                        </button>
                      </div>
                      <div className="min-h-0 flex-1 bg-[#0B1122]">
                        <iframe
                          title={`Expanded interactive map of ${concert.venue_name || "concert venue"}`}
                          className="h-full w-full"
                          loading="lazy"
                          referrerPolicy="no-referrer-when-downgrade"
                          allowFullScreen
                          src={`https://www.openstreetmap.org/export/embed.html?bbox=${Number(concert.longitude) - 0.012}%2C${Number(concert.latitude) - 0.009}%2C${Number(concert.longitude) + 0.012}%2C${Number(concert.latitude) + 0.009}&layer=mapnik&marker=${Number(concert.latitude)}%2C${Number(concert.longitude)}`}
                        />
                      </div>
                      <div className="flex justify-end border-t border-white/10 px-4 py-3 sm:px-5">
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${Number(concert.latitude)},${Number(concert.longitude)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center justify-center rounded-lg bg-[#5456DE] px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#6B6DE8]"
                        >
                          Open in Google Maps ↗
                        </a>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {activeTab === "terms" && (

              <>

                {/* TERMS & CONDITIONS */}

                <Panel>

                  <SectionHeading>Terms & conditions</SectionHeading>

                  <ul className="space-y-2.5 text-xs leading-relaxed text-slate-400">

                    <li className="flex items-start gap-2">

                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#8B5CF6]" />

                      <span>

                        Tickets are non-transferable except through LYNORA official

                        channels.

                      </span>

                    </li>

                    <li className="flex items-start gap-2">

                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#8B5CF6]" />

                      <span>

                        Guests under 17 must be accompanied by an adult with a valid

                        ticket.

                      </span>

                    </li>

                    <li className="flex items-start gap-2">

                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#8B5CF6]" />

                      <span>

                        Professional cameras, drones, outside food and drinks, and

                        sharp objects are prohibited.

                      </span>

                    </li>

                    <li className="flex items-start gap-2">

                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#8B5CF6]" />

                      <span>

                        The promoter may change the schedule or running order

                        without prior notice.

                      </span>

                    </li>

                    <li className="flex items-start gap-2">

                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#8B5CF6]" />

                      <span>

                        Duplicated or resold tickets outside official channels

                        will be rejected at the gate.

                      </span>

                    </li>

                  </ul>

                </Panel>

                {/* FREQUENTLY ASKED QUESTIONS */}

                {/* FREQUENTLY ASKED QUESTIONS */}

                <Panel>

                  <SectionHeading>Frequently asked questions</SectionHeading>

                  <div className="space-y-1.5">

                    {/* FAQ 1 */}

                    <details className="group overflow-hidden rounded-md border border-[#292D3A] bg-[#1C1C2C]">

                      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-xs font-bold text-white [&::-webkit-details-marker]\:hidden">

                        <span className="shrink-0 text-white transition-transform duration-200 group-open:rotate-90">

                          ▶

                        </span>

                        How will I receive my ticket?

                      </summary>

                      <div className="border-t border-[#292D3A] px-3 pb-3 pt-2.5 pl-8">

                        <p className="text-[11px] leading-relaxed text-slate-400">

                          Your e-ticket will be available in My Tickets after

                          your payment has been successfully confirmed.

                        </p>

                      </div>

                    </details>

                    {/* FAQ 2 */}

                    <details className="group overflow-hidden rounded-md border border-[#292D3A] bg-[#1C1C2C]">

                      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-xs font-bold text-white [&::-webkit-details-marker]\:hidden">

                        <span className="shrink-0 text-white transition-transform duration-200 group-open:rotate-90">

                          ▶

                        </span>

                        Can I get a refund or resell my ticket?

                      </summary>

                      <div className="border-t border-[#292D3A] px-3 pb-3 pt-2.5 pl-8">

                        <p className="text-[11px] leading-relaxed text-slate-400">

                          Refunds follow the promoter's policy. You can resell

                          tickets only through official LYNORA channels when

                          such options are available.

                        </p>

                      </div>

                    </details>

                    {/* FAQ 3 */}

                    <details className="group overflow-hidden rounded-md border border-[#292D3A] bg-[#1C1C2C]">

                      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-xs font-bold text-white [&::-webkit-details-marker]\:hidden">

                        <span className="shrink-0 text-white transition-transform duration-200 group-open:rotate-90">

                          ▶

                        </span>

                        What can I bring into the stadium?

                      </summary>

                      <div className="border-t border-[#292D3A] px-3 pb-3 pt-2.5 pl-8">

                        <p className="text-[11px] leading-relaxed text-slate-400">

                          Personal belongings are subject to venue security

                          regulations. Prohibited items include professional

                          cameras, drones, sharp objects, and outside food

                          or drinks.

                        </p>

                      </div>

                    </details>

                    {/* FAQ 4 */}

                    <details className="group overflow-hidden rounded-md border border-[#292D3A] bg-[#1C1C2C]">

                      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-xs font-bold text-white [&::-webkit-details-marker]\:hidden">

                        <span className="shrink-0 text-white transition-transform duration-200 group-open:rotate-90">

                          ▶

                        </span>

                        Is there an age limit?

                      </summary>

                      <div className="border-t border-[#292D3A] px-3 pb-3 pt-2.5 pl-8">

                        <p className="text-[11px] leading-relaxed text-slate-400">

                          Guests under 17 must be accompanied by an adult

                          with a valid ticket. Additional age restrictions

                          may apply depending on the event.

                        </p>

                      </div>

                    </details>

                    {/* FAQ 5 */}

                    <details className="group overflow-hidden rounded-md border border-[#292D3A] bg-[#1C1C2C]">

                      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-xs font-bold text-white [&::-webkit-details-marker]\:hidden">

                        <span className="shrink-0 text-white transition-transform duration-200 group-open:rotate-90">

                          ▶

                        </span>

                        What if the show is cancelled or rescheduled?

                      </summary>

                      <div className="border-t border-[#292D3A] px-3 pb-3 pt-2.5 pl-8">

                        <p className="text-[11px] leading-relaxed text-slate-400">

                          Updates regarding cancellations or schedule changes

                          will be announced through official LYNORA channels.

                          Refund arrangements will follow the promoter's policy.

                        </p>

                      </div>

                    </details>

                  </div>

                </Panel>

                {/* NEED HELP */}

                <Panel>

                  <div className="rounded-lg border border-[#8B5CF6]/20 bg-[#20203A] p-3">

                    <h3 className="text-xs font-extrabold text-white">

                      Need Help?

                    </h3>

                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">

                      Contact LYNORA Support from My Orders. We'll reply

                      within 15 minutes from 9:00 AM to 9:00 PM WIB.

                    </p>

                  </div>

                </Panel>

              </>

            )}

          </div>

          {/* Ticket purchase panel: same visual role as reference, uses the full right column */}

          <aside className="min-w-0 lg:sticky lg:top-5">

            {eventEnded ? (

              <Panel className="border-[#8B5CF6]/35 bg-[#17152B] shadow-xl shadow-black/20">

                <div className="rounded-xl border border-[#8B5CF6]/30 bg-[#211B3D] p-5 text-center">

                  <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[#8B5CF6]/15 text-2xl text-[#B9A7FF]">♪</div>

                  <p className="mt-3 text-[10px] font-black uppercase tracking-[0.18em] text-[#B9A7FF]">Event Ended</p>

                  <h3 className="mt-2 text-base font-black text-white">This concert has ended.</h3>

                  <p className="mt-2 text-xs leading-relaxed text-slate-300">Please explore other upcoming concerts.</p>

                  <Link href="/customer/explore" className="mt-4 inline-flex w-full items-center justify-center rounded-lg bg-[#5456DE] px-4 py-3 text-xs font-extrabold text-white transition hover:bg-[#6668E8]">

                    Explore Upcoming Concerts

                  </Link>

                </div>

              </Panel>

            ) : (

            <Panel className="border-[#676D89] shadow-xl shadow-black/20">

              <div className="flex items-center justify-between gap-2">

                <span className="rounded-md bg-[#3A202E] px-2 py-1 text-[9px] font-black uppercase tracking-wider text-[#FF6B81]">Ticket availability</span>

                <span className="text-[9px] text-slate-500">Tax included</span>

              </div>

              <p className="mt-4 text-[10px] font-bold uppercase text-slate-400">Starting from</p>

              <p className="mt-1 text-2xl font-black text-[#B9A7FF]">{tickets.length ? money(Math.min(...tickets.map((ticket) => ticket.price))) : "Price unavailable"}</p>

              <div className="mt-4 rounded-lg border border-[#676D89] bg-[#161624]/70 p-3">

                <p className="text-[10px] font-bold text-slate-400">Event date</p>

                <p className="mt-1 text-xs font-extrabold text-white">{dateTime(concert.start_date)}</p>

              </div>

              <div className="mt-4">

                <label htmlFor="ticket-category" className="mb-2 block text-xs font-extrabold text-white">Ticket category</label>

                <select id="ticket-category" value={selectedTicket} disabled={!tickets.length} onChange={(event) => setSelectedTicket(Number(event.target.value))} className="w-full rounded-lg border border-[#676D89] bg-[#161624] px-3 py-2.5 text-xs text-white outline-none focus:border-[#8B5CF6]">

                  {tickets.map((ticket, index) => <option key={`${ticket.name}-${index}`} value={index}>{ticket.name} - {money(ticket.price)}</option>)}

                </select>

              </div>

              <div className="mt-4 flex items-center justify-between">

                <div>

                  <p className="text-xs font-extrabold text-white">Quantity</p>

                  <p className="mt-0.5 text-[9px] text-slate-500">Maximum 10 tickets per order</p>

                </div>

                <div className="flex items-center gap-3 rounded-lg border border-[#676D89] bg-[#161624] p-1">

                  <button type="button" onClick={() => setQuantity((value) => Math.max(1, value - 1))} className="grid h-7 w-7 place-items-center rounded text-white hover:bg-white/10" aria-label="Decrease quantity">−</button>

                  <span className="min-w-4 text-center text-xs font-black text-white">{quantity}</span>

                  <button type="button" onClick={() => setQuantity((value) => Math.min(10, currentTicket?.remaining ?? 1, value + 1))} className="grid h-7 w-7 place-items-center rounded text-white hover:bg-white/10" aria-label="Increase quantity">+</button>

                </div>

              </div>

              <div className="mt-4 flex items-center justify-between rounded-lg border border-[#676D89] bg-[#161624]/70 p-3">

                <span className="text-[10px] font-bold text-slate-400">Estimated total</span>

                <span className="text-sm font-black text-[#B9A7FF]">{currentTicket ? money(totalPrice) : "Price unavailable"}</span>

              </div>

              <button

                type="button"

                disabled={

                  !tickets.length ||

                  !tickets[selectedTicket]?.id ||

                  Number(tickets[selectedTicket]?.remaining ?? 0) < 1

                }

               onClick={() => {

  const selectedCategory = tickets[selectedTicket];

  if (!selectedCategory?.id) {

    alert("Please select a ticket category.");

    return;

  }

  router.push(

  `/customer/checkout?eventId=${concert.id}&ticketCategoryId=${tickets[selectedTicket].id}&quantity=${quantity}`

);

}}

                className="mt-4 w-full rounded-lg bg-gradient-to-r from-[#6255DF] to-[#8B5CF6] px-4 py-3 text-xs font-black text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"

              >

                Buy Ticket

              </button>

              <p className="mt-4 text-[10px] leading-relaxed text-slate-400">

                Ticket availability is subject to the organizer's sales schedule and remaining quota.

              </p>

            </Panel>

            )}

          </aside>

        </div>

        {/* SIMILAR CONCERTS — mengikuti Concert Card Home/Explore */}

        {similar.length > 0 && (

          <section className="mt-8 w-full min-w-0">

            <SectionHeading>

              Similar concerts you may like

            </SectionHeading>

            <div className="flex w-full min-w-0 items-stretch gap-3 overflow-x-auto overflow-y-hidden pb-3 snap-x snap-mandatory scrollbar-thin scrollbar-thumb-[#8B5CF6]/50 scrollbar-track-[#161624] sm:gap-4">

              {similar.map((item) => (

                <Link

                  key={item.id}

                  href={`/events/${item.id}`}

                  className="group flex h-auto min-h-[280px] w-[200px] min-w-[200px] max-w-[200px] shrink-0 snap-start cursor-pointer flex-col self-stretch overflow-hidden rounded-xl border border-[#8B5CF6]/30 bg-[#202A4F] transition-[border-color,box-shadow,transform] duration-300 hover:-translate-y-1 hover:border-[#8B5CF6]/70 hover:shadow-[0_14px_34px_rgba(91,52,170,0.28)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"

                >

                  {/* Poster */}

                  <div className="relative aspect-[16/9] w-full min-w-0 shrink-0 overflow-hidden">

                    <img

                      src={posterUrl(item.poster_url)}

                      alt={item.name}

                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"

                    />

                    {/* Price */}

                    <span className="absolute bottom-2 right-2.5 max-w-[80%] truncate rounded-lg border border-[#8B5CF6] bg-[#0B1122]/95 px-2.5 py-1.5 text-xs font-extrabold text-white">

                      {money(item.price)}

                    </span>

                  </div>

                  {/* Card Body */}

                  <div className="flex min-w-0 flex-1 flex-col bg-transparent px-2.5 py-2">

                    <p className="line-clamp-2 min-h-[2.25rem] break-words text-xs font-extrabold leading-snug text-white group-hover:text-cyan-300">

                      {item.name}

                    </p>

                    {item.category_name && (

                      <p className="mt-1 min-h-[1rem] text-xs font-bold text-[#A78BFA]">

                        {item.category_name}

                      </p>

                    )}

                    {item.description && (

                      <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-[#A9AAB4]">

                        {item.description}

                      </p>

                    )}

                    <div className="mb-1 mt-3 border-t border-white/20" />

                    <div className="flex flex-col gap-1">

                      <p className="truncate text-[11px] text-[#D1D5E0]">

                        {item.venue_name || "Venue to be announced"}

                      </p>

                    </div>

                  </div>

                </Link>

              ))}

            </div>

          </section>

        )}

      </main>

    </CustomerShell>

  );

}
