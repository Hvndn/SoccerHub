"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Users,
  Calendar,
  Search,
  Loader2,
  ChevronRight,
  ArrowLeft,
  Shield,
  Plus,
  Trash2,
  DollarSign,
  QrCode,
  CheckCircle2,
  XCircle,
  Clock,
  Shirt,
  MapPin,
  Phone,
  Swords,
  Copy,
  AlertCircle,
  Info,
  Check,
  Handshake,
  Sparkles,
  Share2,
  Edit3,
  ExternalLink,
  Camera,
  Image as ImageIcon,
} from "lucide-react";
import { fetchTournaments, sportLabel } from "@/lib/tournamentService";
import CommunityChat from "./CommunityChat";
import { MessageSquare } from "lucide-react";
import CustomSelect from "@/components/CustomSelect";
import PageSpinner from "@/components/PageSpinner";
import { getMyBookingsApi, getAllPitchesApi, type BookingSearchResult } from "@/lib/pitchService";
import {
  fetchMyClubs,
  createClub,
  updateClub,
  joinClubByCode,
  discoverPublicClubs,
  approveClubMember,
  rejectClubMember,
  regenerateClubCode,
  type Club as BackendClub,
  type ClubGalleryItem,
  type ClubMemberRow,
} from "@/lib/clubService";

interface HomePitchComboInputProps {
  value: string;
  onChange: (val: string) => void;
  options: string[];
  placeholder?: string;
  className?: string;
}

function HomePitchComboInput({
  value,
  onChange,
  options,
  placeholder,
  className,
}: HomePitchComboInputProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q || options.some((o) => o.toLowerCase() === q)) return options;
    return options.filter((o) => o.toLowerCase().includes(q));
  }, [options, value]);

  return (
    <div ref={wrapRef} className="relative">
      <input
        type="text"
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        placeholder={placeholder}
        className={className}
      />
      {open && filtered.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1 z-30 max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg py-1">
          {filtered.map((opt) => {
            const active = opt.toLowerCase() === value.trim().toLowerCase();
            return (
              <button
                key={opt}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(opt);
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-2 text-[13px] transition-colors cursor-pointer ${
                  active
                    ? "bg-sky-50 text-[#0369a1] font-bold"
                    : "text-slate-700 hover:bg-slate-50 hover:text-[#0369a1]"
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface TeamClubManagementProps {
  user?: any;
  onBackToHome?: () => void;
  onNavigateTab?: (tab: string) => void;
}

// Grassroots club player representation
interface SquadPlayer {
  id: string;
  name: string;
  jerseyNumber: number;
  position: "GK" | "DF" | "MF" | "FW";
  role: "Đội Trưởng" | "Đội Phó" | "Thành Viên";
  phone: string;
  rsvpStatus?: "ATTENDING" | "ABSENT" | "LATE";
  paidFee?: boolean;
}

interface ClubExpense {
  id: string;
  date: string;
  type: "INCOME" | "EXPENSE";
  category: "Thu Quỹ Tháng" | "Tiền Thuê Sân" | "Tiền Nước Uống" | "Mua Bóng/Áo" | "Khác";
  amount: number;
  note: string;
}

const VI_WEEKDAYS = [
  "Chủ Nhật",
  "Thứ Hai",
  "Thứ Ba",
  "Thứ Tư",
  "Thứ Năm",
  "Thứ Sáu",
  "Thứ Bảy",
];

function getDefaultMatchIsoDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatVietnameseMatchDate(raw: string): string {
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const dt = new Date(y, m - 1, day);
    if (!Number.isNaN(dt.getTime())) {
      return `${VI_WEEKDAYS[dt.getDay()]}, ${String(day).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
    }
  }
  const vnMatch = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(raw);
  if (vnMatch) {
    const day = Number(vnMatch[1]);
    const m = Number(vnMatch[2]);
    const y = Number(vnMatch[3]);
    const dt = new Date(y, m - 1, day);
    if (!Number.isNaN(dt.getTime())) {
      return `${VI_WEEKDAYS[dt.getDay()]}, ${String(day).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
    }
  }
  return raw;
}

interface ClubScheduleMatch {
  id: string;
  opponent: string;
  date: string;
  timeSlot: string;
  pitchName: string;
  format: "Sân 5" | "Sân 7" | "Sân 11";
  note: string;
  rsvps: Record<string, "ATTENDING" | "ABSENT" | "LATE">;
}

export interface ClubSponsor {
  id: string;
  name: string;
  representative: string;
  phone: string;
  tier: "Kim Cương" | "Vàng" | "Bạc" | "Đồng Hành" | "Hiện Vật";
  amount: number;
  inKindNote?: string;
  logoPlacement: "Ngực Áo Chính" | "Lưng Áo" | "Tay Áo" | "Quần Đấu" | "Banner Sân & Nước Uống";
  contractPeriod: string;
  rightsSummary: string;
  disbursedToFund: boolean;
  createdAt: string;
}

interface GrassrootsClub {
  id: string;
  name: string;
  slug: string;
  slogan: string;
  homePitch: string;
  primaryColor: string;
  secondaryColor: string;
  level: "Văn Phòng Phong Trào" | "Bán Chuyên Chiến" | "Dưỡng Sinh Cuối Tuần";
  inviteCode?: string;
  ownerName?: string;
  canManage?: boolean;
  logoUrl?: string;
  coverUrl?: string;
  galleryUrls?: string[];
  galleryItems?: ClubGalleryItem[];
  pendingMembers?: ClubMemberRow[];
  fundBalance: number;
  roster: SquadPlayer[];
  expenses: ClubExpense[];
  matches: ClubScheduleMatch[];
  sponsors?: ClubSponsor[];
}

const DEFAULT_DEMO_CLUB: GrassrootsClub = {
  id: "club-demo-1",
  name: "FC Anh Em Đà Nẵng",
  slug: "fc-anh-em-da-nang",
  slogan: "Đoàn kết - Giao lưu - Thể thao lành mạnh",
  homePitch: "Sân Bóng Chuyên Việt (Đà Nẵng)",
  primaryColor: "#0284c7",
  secondaryColor: "#ffffff",
  level: "Văn Phòng Phong Trào",
  fundBalance: 1850000,
  roster: [
    {
      id: "p1",
      name: "Nguyễn Văn Hùng",
      jerseyNumber: 10,
      position: "MF",
      role: "Đội Trưởng",
      phone: "0905123456",
      rsvpStatus: "ATTENDING",
      paidFee: true,
    },
    {
      id: "p2",
      name: "Trần Minh Quang",
      jerseyNumber: 1,
      position: "GK",
      role: "Đội Phó",
      phone: "0905987654",
      rsvpStatus: "ATTENDING",
      paidFee: true,
    },
    {
      id: "p3",
      name: "Lê Hoàng Long",
      jerseyNumber: 4,
      position: "DF",
      role: "Thành Viên",
      phone: "0914112233",
      rsvpStatus: "ATTENDING",
      paidFee: false,
    },
    {
      id: "p4",
      name: "Phạm Hải Đăng",
      jerseyNumber: 7,
      position: "FW",
      role: "Thành Viên",
      phone: "0935334455",
      rsvpStatus: "ATTENDING",
      paidFee: true,
    },
    {
      id: "p5",
      name: "Võ Thành Đạt",
      jerseyNumber: 8,
      position: "MF",
      role: "Thành Viên",
      phone: "0908778899",
      rsvpStatus: "LATE",
      paidFee: false,
    },
    {
      id: "p6",
      name: "Đặng Quốc Bảo",
      jerseyNumber: 3,
      position: "DF",
      role: "Thành Viên",
      phone: "0977665544",
      rsvpStatus: "ABSENT",
      paidFee: true,
    },
    {
      id: "p7",
      name: "Hoàng Gia Huy",
      jerseyNumber: 9,
      position: "FW",
      role: "Thành Viên",
      phone: "0988223311",
      rsvpStatus: "ATTENDING",
      paidFee: true,
    },
    {
      id: "p8",
      name: "Bùi Tuấn Anh",
      jerseyNumber: 14,
      position: "MF",
      role: "Thành Viên",
      phone: "0934556677",
      rsvpStatus: "ATTENDING",
      paidFee: true,
    },
  ],
  expenses: [
    {
      id: "exp-1",
      date: "12/11/2026",
      type: "EXPENSE",
      category: "Tiền Thuê Sân",
      amount: 450000,
      note: "Sân Chuyên Việt (19:30 - 21:00)",
    },
    {
      id: "exp-2",
      date: "12/11/2026",
      type: "EXPENSE",
      category: "Tiền Nước Uống",
      amount: 120000,
      note: "2 thùng Revive + 1 bình Lavie",
    },
    {
      id: "exp-3",
      date: "01/11/2026",
      type: "INCOME",
      category: "Thu Quỹ Tháng",
      amount: 1600000,
      note: "Thu quỹ định kỳ tháng 11 (8 anh em)",
    },
  ],
  matches: [],
  sponsors: [
    {
      id: "sp-1",
      name: "Phủi Sport Store Đà Nẵng",
      representative: "Anh Tuấn (Chủ Shop)",
      phone: "0905888999",
      tier: "Vàng",
      amount: 3000000,
      inKindNote: "Tài trợ 15 bộ trang phục thi đấu mùa giải 2026 + 3 quả bóng thi đấu",
      logoPlacement: "Ngực Áo Chính",
      contractPeriod: "Mùa Giải 2026 (12 Tháng)",
      rightsSummary: "In logo to trước ngực áo đấu sân nhà & sân khách; Đăng bài cảm ơn fanpage sau mỗi trận thắng",
      disbursedToFund: true,
      createdAt: "01/10/2026",
    },
    {
      id: "sp-2",
      name: "Nha Khoa Quốc Tế Smile Care",
      representative: "Bác Sĩ Hoàng Hải",
      phone: "0914222333",
      tier: "Bạc",
      amount: 1500000,
      inKindNote: "Voucher giảm 30% chăm sóc răng miệng cho cầu thủ và người thân",
      logoPlacement: "Tay Áo",
      contractPeriod: "6 Tháng (Q4/2026 - Q1/2027)",
      rightsSummary: "In logo tay áo thi đấu bên phải; Đặt standee/banner chụp hình đội trước các trận giao lưu",
      disbursedToFund: false,
      createdAt: "15/10/2026",
    },
    {
      id: "sp-3",
      name: "Cà Phê Bóng Đá 247",
      representative: "Chị Thảo Vy",
      phone: "0935111222",
      tier: "Hiện Vật",
      amount: 0,
      inKindNote: "Tài trợ toàn bộ nước uống giải khát (Revive + Lavie) trong mọi trận đấu giao lưu cuối tuần",
      logoPlacement: "Banner Sân & Nước Uống",
      contractPeriod: "Cả Năm 2026",
      rightsSummary: "Đội tổ chức liên hoan sau trận tại quán cà phê; Đặt khay nước gắn logo quán tại cabin",
      disbursedToFund: false,
      createdAt: "05/11/2026",
    },
  ],
};

const STORAGE_KEY = "turfzone_player_clubs_v1";

export default function TeamClubManagement({
  user,
  onNavigateTab,
}: TeamClubManagementProps) {
  // Main Sub-tabs: Roster, Treasury, RSVP, Tournament
  const [activeSubTab, setActiveSubTab] = useState<
    "roster" | "treasury" | "rsvp" | "tournament" | "sponsors" | "chat"
  >("roster");

  // Tournament integration states
  const [tournaments, setTournaments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Grassroots clubs state
  const [clubs, setClubs] = useState<GrassrootsClub[]>([]);
  const [loadingClubs, setLoadingClubs] = useState(true);
  const [activeClubId, setActiveClubId] = useState<string>("");

  // Inline forms toggles
  const [showCreateClubForm, setShowCreateClubForm] = useState(false);
  const [showAddMemberForm, setShowAddMemberForm] = useState(false);
  const [showAddExpenseForm, setShowAddExpenseForm] = useState(false);
  const [showAddMatchForm, setShowAddMatchForm] = useState(false);
  const [showQrBox, setShowQrBox] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState("");

  // Search filter
  const [searchMember, setSearchMember] = useState("");

  // Quick split calculator state
  const [splitMatchCost, setSplitMatchCost] = useState<number>(600000);
  const [splitPlayerCount, setSplitPlayerCount] = useState<number>(10);

  // New Club Form State
  const [newClubName, setNewClubName] = useState("");
  const [newClubHomePitch, setNewClubHomePitch] = useState("");
  const [homePitchOptions, setHomePitchOptions] = useState<string[]>([
    "Quận Hải Châu, Đà Nẵng",
    "Quận Thanh Khê, Đà Nẵng",
    "Quận Sơn Trà, Đà Nẵng",
    "Quận Ngũ Hành Sơn, Đà Nẵng",
    "Quận Liên Chiểu, Đà Nẵng",
    "Quận Cẩm Lệ, Đà Nẵng",
    "Huyện Hòa Vang, Đà Nẵng",
  ]);
  useEffect(() => {
    if (!showCreateClubForm) return;
    let alive = true;
    getAllPitchesApi()
      .then((list) => {
        if (!alive || !Array.isArray(list)) return;
        const pitchNames = list
          .map((p: any) => (p?.name ? String(p.name).trim() : ""))
          .filter(Boolean);
        setHomePitchOptions((prev) => Array.from(new Set([...pitchNames, ...prev])));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [showCreateClubForm]);
  const [newClubSlogan, setNewClubSlogan] = useState("");
  const [newClubLevel, setNewClubLevel] = useState<
    "Văn Phòng Phong Trào" | "Bán Chuyên Chiến" | "Dưỡng Sinh Cuối Tuần"
  >("Văn Phòng Phong Trào");

  // New Member Form State
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberJersey, setNewMemberJersey] = useState<number | string>(9);
  const [newMemberPosition, setNewMemberPosition] = useState<"GK" | "DF" | "MF" | "FW">("MF");
  const [newMemberRole, setNewMemberRole] = useState<"Đội Trưởng" | "Đội Phó" | "Thành Viên">("Thành Viên");
  const [newMemberPhone, setNewMemberPhone] = useState("");

  // New Expense Form State
  const [newExpType, setNewExpType] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const [newExpCategory, setNewExpCategory] = useState<
    "Thu Quỹ Tháng" | "Tiền Thuê Sân" | "Tiền Nước Uống" | "Mua Bóng/Áo" | "Khác"
  >("Tiền Thuê Sân");
  const [newExpAmount, setNewExpAmount] = useState<number | string>(450000);
  const [newExpNote, setNewExpNote] = useState("");

  // New Match Form State
  const [newMatchOpponent, setNewMatchOpponent] = useState("");
  const [newMatchDate, setNewMatchDate] = useState(() => getDefaultMatchIsoDate());
  const [myBookings, setMyBookings] = useState<BookingSearchResult[]>([]);
  const [loadingMyBookings, setLoadingMyBookings] = useState(false);
  const [pitchNameMap, setPitchNameMap] = useState<Record<number, string>>({});
  const [selectedBookingId, setSelectedBookingId] = useState("");
  const [newMatchTime, setNewMatchTime] = useState("18:00 - 19:30");
  const [newMatchPitch, setNewMatchPitch] = useState("");
  const [newMatchFormat, setNewMatchFormat] = useState<"Sân 5" | "Sân 7" | "Sân 11">("Sân 5");
  const [newMatchNote, setNewMatchNote] = useState("Kèo giao lưu nhẹ nhàng vui vẻ");

  // Sponsor state variables
  const [showAddSponsorForm, setShowAddSponsorForm] = useState(false);
  const [editingSponsorId, setEditingSponsorId] = useState<string | null>(null);
  const [sponsorName, setSponsorName] = useState("");
  const [sponsorRep, setSponsorRep] = useState("");
  const [sponsorPhone, setSponsorPhone] = useState("");
  const [sponsorTier, setSponsorTier] = useState<"Kim Cương" | "Vàng" | "Bạc" | "Đồng Hành" | "Hiện Vật">("Vàng");
  const [sponsorAmount, setSponsorAmount] = useState<number | string>(2000000);
  const [sponsorInKind, setSponsorInKind] = useState("");
  const [sponsorPlacement, setSponsorPlacement] = useState<"Ngực Áo Chính" | "Lưng Áo" | "Tay Áo" | "Quần Đấu" | "Banner Sân & Nước Uống">("Ngực Áo Chính");
  const [sponsorPeriod, setSponsorPeriod] = useState("Mùa Giải 2026 (12 Tháng)");
  const [sponsorRights, setSponsorRights] = useState("In logo áo đấu, chụp ảnh check-in banner sân trước trận và tag fanpage");
  const [sponsorToast, setSponsorToast] = useState("");

  const myPhone = (user?.phone ?? "").toString().replace(/\s/g, "");
  const userStorageKey = useMemo(() => {
    const email = String(user?.email || "").trim().toLowerCase();
    return email ? `${STORAGE_KEY}_${email}` : `${STORAGE_KEY}_guest`;
  }, [user?.email]);

  // Load clubs from Backend API (/api/v1/clubs/mine) per user, fallback to user-scoped localStorage
  useEffect(() => {
    let alive = true;
    const readLocalUserClubs = (): GrassrootsClub[] => {
      try {
        const raw = localStorage.getItem(userStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {
        // ignore
      }
      return [];
    };

    const cachedClubs = readLocalUserClubs();
    const cachedById = new Map<string, GrassrootsClub>();
    for (const c of cachedClubs) {
      cachedById.set(String(c.id), c);
    }

    if (!user?.email) {
      setClubs([]);
      setActiveClubId("");
      setLoadingClubs(false);
      return;
    }

    setLoadingClubs(true);
    fetchMyClubs()
      .then((apiClubs: BackendClub[]) => {
        if (!alive) return;
        const mapped: GrassrootsClub[] = (apiClubs || []).map((c) => {
          const idStr = String(c.id);
          const local = cachedById.get(idStr);
          const backendRoster: SquadPlayer[] = Array.isArray(c.memberList)
            ? c.memberList.map((m, idx) => ({
                id: `m-${c.id}-${idx}-${m.email}`,
                name: m.name || m.email.split("@")[0] || "Thành viên",
                jerseyNumber: idx + 1,
                position: m.isRepresentative ? "MF" : "FW",
                role: m.isRepresentative ? "Đội Trưởng" : "Thành Viên",
                phone: m.phone || "",
                rsvpStatus: "ATTENDING",
                paidFee: true,
              }))
            : [];
          const mergedRoster: SquadPlayer[] =
            local?.roster && local.roster.length > 0
              ? local.roster
              : backendRoster.length > 0
              ? backendRoster
              : [
                  {
                    id: `p-${c.id}-owner`,
                    name: c.ownerName || user?.fullName || "Đội Trưởng",
                    jerseyNumber: 10,
                    position: "MF",
                    role: "Đội Trưởng",
                    phone: c.phone || user?.phone || "",
                    rsvpStatus: "ATTENDING",
                    paidFee: true,
                  },
                ];
          return {
            id: idStr,
            name: c.name,
            slug: c.slug || c.name.toLowerCase().replace(/\s+/g, "-"),
            slogan: c.description || local?.slogan || "Chơi hết mình, giao lưu hết sức",
            inviteCode:
              c.inviteCode ||
              local?.inviteCode ||
              (Number.isFinite(Number(c.id)) && Number(c.id) > 0
                ? `TZ${String(Number(c.id)).padStart(4, "0")}`
                : ""),
            ownerName: c.ownerName || local?.ownerName || user?.fullName || "",
            canManage: c.canManage !== undefined ? c.canManage : (local?.canManage ?? true),
            homePitch: c.area || local?.homePitch || "Chưa chọn sân nhà",
            logoUrl: c.logoUrl || local?.logoUrl || "",
            coverUrl: c.coverUrl || local?.coverUrl || "",
            galleryUrls: Array.isArray(c.galleryUrls) && c.galleryUrls.length > 0 ? c.galleryUrls : (local?.galleryUrls || []),
            galleryItems: Array.isArray(c.galleryItems) && c.galleryItems.length > 0 ? c.galleryItems : (local?.galleryItems || []),
            pendingMembers: Array.isArray(c.pendingMembers) ? c.pendingMembers : [],
            primaryColor: local?.primaryColor || "#0284c7",
            secondaryColor: local?.secondaryColor || "#ffffff",
            level: local?.level || "Văn Phòng Phong Trào",
            fundBalance: local?.fundBalance ?? 0,
            roster: mergedRoster,
            expenses: local?.expenses || [],
            matches: local?.matches || [],
            sponsors: local?.sponsors || [],
          };
        });
        // Giữ lại các CLB đã tạo cục bộ (id dạng "club-..." hoặc khi server vừa khởi động lại) để không bị xóa mất dữ liệu
        const mappedIds = new Set(mapped.map((m) => m.id));
        const localOnlyClubs = cachedClubs.filter(
          (c) => !mappedIds.has(c.id) && (String(c.id).startsWith("club-") || mapped.length === 0)
        );
        const finalClubs = [...mapped, ...localOnlyClubs];
        setClubs(finalClubs);
        setActiveClubId((prev) =>
          finalClubs.some((m) => m.id === prev) ? prev : finalClubs[0]?.id || ""
        );
        try {
          localStorage.setItem(userStorageKey, JSON.stringify(finalClubs));
        } catch {
          // ignore
        }
      })
      .catch(() => {
        if (!alive) return;
        setClubs(cachedClubs);
        setActiveClubId(cachedClubs[0]?.id || "");
      })
      .finally(() => {
        if (alive) setLoadingClubs(false);
      });

    return () => {
      alive = false;
    };
  }, [user?.email, userStorageKey]);

  // Save to user-scoped localStorage whenever clubs update
  const saveClubs = (updated: GrassrootsClub[]) => {
    setClubs(updated);
    try {
      localStorage.setItem(userStorageKey, JSON.stringify(updated));
    } catch {
      // ignore
    }
  };

  // Fetch tournaments for the official tournament sub-tab
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const data = await fetchTournaments();
        if (alive) setTournaments(Array.isArray(data) ? data : []);
      } catch (e: any) {
        if (alive) setError(e?.message || "Không tải được danh sách giải");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const currentClub = useMemo(() => {
    return clubs.find((c) => c.id === activeClubId) || clubs[0] || DEFAULT_DEMO_CLUB;
  }, [clubs, activeClubId]);

  // Tournament teams registered with user's phone
  const myTeams = useMemo(() => {
    if (!myPhone) return [];
    const out: any[] = [];
    for (const t of tournaments) {
      for (const z of t.teams ?? []) {
        if (String(z.captainPhone ?? "").replace(/\s/g, "") !== myPhone) continue;
        out.push({ ...z, tournament: t });
      }
    }
    return out;
  }, [tournaments, myPhone]);

  const primaryTeam = myTeams[0] ?? null;

  const myMatches = useMemo(() => {
    const out: any[] = [];
    if (!primaryTeam?.teamName) return out;
    for (const t of tournaments) {
      const team = (t.teams ?? []).find(
        (z: any) => String(z.captainPhone ?? "").replace(/\s/g, "") === myPhone
      );
      if (!team?.teamName || !t.bracketJson) continue;
      let bracket: any = null;
      try {
        bracket = JSON.parse(t.bracketJson);
      } catch {
        continue;
      }
      if (!Array.isArray(bracket?.rounds)) continue;
      for (const r of bracket.rounds) {
        for (const m of r.matches ?? []) {
          if (!m.teamA || !m.teamB) continue;
          const isA = m.teamA.name === team.teamName;
          const isB = m.teamB.name === team.teamName;
          if (!isA && !isB) continue;
          out.push({
            id: `${t.id}-${m.matchId}`,
            round: r.name ?? r.roundName ?? "Vòng",
            date: m.matchDate ?? "—",
            time: m.timeSlot ?? "—",
            pitch: m.pitchName ?? t.pitchName ?? t.location ?? "Chưa xếp sân",
            myTeam: isA ? m.teamA.name : m.teamB.name,
            opponent: isA ? m.teamB.name : m.teamA.name,
            status: m.status ?? "PENDING",
            score: m.status === "DONE" ? `${m.scoreA ?? 0} - ${m.scoreB ?? 0}` : "Chưa đấu",
            format: sportLabel(t.sportType),
          });
        }
      }
    }
    return out;
  }, [tournaments, primaryTeam, myPhone]);

  /* =========================================================
   * VALIDATION RULES & INLINE FEEDBACK COMPUTATION
   * ========================================================= */

  // 1. Validation for Creating Club
  const clubNameTrimmed = newClubName.trim();
  const clubNameError = useMemo(() => {
    if (!newClubName) return "";
    if (clubNameTrimmed.length < 3) return "Tên CLB phải có ít nhất 3 ký tự.";
    if (clubNameTrimmed.length > 50) return "Tên CLB không được vượt quá 50 ký tự.";
    if (
      clubs.some(
        (c) => c.name.trim().toLowerCase() === clubNameTrimmed.toLowerCase()
      )
    ) {
      return `Tên CLB "${clubNameTrimmed}" đã tồn tại trên hệ thống. Vui lòng chọn tên khác!`;
    }
    return "";
  }, [newClubName, clubNameTrimmed, clubs]);

  const clubSloganError = useMemo(() => {
    if (newClubSlogan.length > 100) return "Slogan tối đa 100 ký tự.";
    return "";
  }, [newClubSlogan]);

  const clubHomePitchError = useMemo(() => {
    if (newClubHomePitch.trim().length > 80) return "Tên sân không được vượt quá 80 ký tự.";
    return "";
  }, [newClubHomePitch]);

  const isClubValid =
    clubNameTrimmed.length >= 3 &&
    clubNameTrimmed.length <= 50 &&
    !clubNameError &&
    !clubSloganError &&
    !clubHomePitchError;

  // 2. Validation for Adding Squad Player
  const memberNameTrimmed = newMemberName.trim();
  const memberNameError = useMemo(() => {
    if (!newMemberName) return "";
    if (memberNameTrimmed.length < 3) return "Vui lòng nhập tên cầu thủ (tối thiểu 3 ký tự).";
    const words = memberNameTrimmed.split(/\s+/).filter(Boolean);
    if (words.length < 2) return "Vui lòng nhập đầy đủ cả họ và tên (tối thiểu 2 từ).";
    return "";
  }, [newMemberName, memberNameTrimmed]);

  const memberJerseyNumber = Number(newMemberJersey);
  const memberJerseyError = useMemo(() => {
    if (newMemberJersey === "" || isNaN(memberJerseyNumber)) {
      return "Vui lòng nhập số áo hợp lệ.";
    }
    if (memberJerseyNumber < 0 || memberJerseyNumber > 99) {
      return "Số áo hợp lệ từ 0 đến 99.";
    }
    const duplicate = currentClub.roster.find((p) => p.jerseyNumber === memberJerseyNumber);
    if (duplicate) {
      return `Số áo #${memberJerseyNumber} đã thuộc về cầu thủ ${duplicate.name}!`;
    }
    return "";
  }, [newMemberJersey, memberJerseyNumber, currentClub.roster]);

  const memberPhoneTrimmed = newMemberPhone.trim().replace(/\s/g, "");
  const memberPhoneError = useMemo(() => {
    if (!newMemberPhone) return "";
    if (!/^(0[3|5|7|8|9])[0-9]{8}$/.test(memberPhoneTrimmed)) {
      return "Số điện thoại không đúng định dạng Việt Nam (10 số, bắt đầu 03/05/07/08/09).";
    }
    const duplicate = currentClub.roster.find(
      (p) => p.phone && p.phone.replace(/\s/g, "") === memberPhoneTrimmed
    );
    if (duplicate) {
      return `Số điện thoại này đã được đăng ký bởi cầu thủ ${duplicate.name}!`;
    }
    return "";
  }, [newMemberPhone, memberPhoneTrimmed, currentClub.roster]);

  const memberRoleWarning = useMemo(() => {
    if (newMemberRole === "Đội Trưởng") {
      const existingCaptain = currentClub.roster.find((p) => p.role === "Đội Trưởng");
      if (existingCaptain) {
        return `Đội hiện đã có Đội Trưởng (${existingCaptain.name}). Khi thêm mới, vai trò Đội Trưởng sẽ chuyển sang cho cầu thủ này.`;
      }
    }
    return "";
  }, [newMemberRole, currentClub.roster]);

  const isMemberValid =
    memberNameTrimmed.length >= 3 &&
    !memberNameError &&
    !memberJerseyError &&
    (!newMemberPhone || !memberPhoneError);

  // 3. Validation for Treasury Income/Expense
  const expAmountNumber = Number(newExpAmount);
  const expenseAmountError = useMemo(() => {
    if (newExpAmount === "" || isNaN(expAmountNumber)) {
      return "Vui lòng nhập số tiền hợp lệ.";
    }
    if (expAmountNumber < 1000) {
      return "Số tiền giao dịch tối thiểu là 1.000 đ.";
    }
    if (expAmountNumber > 100000000) {
      return "Số tiền giao dịch tối đa là 100.000.000 đ.";
    }
    return "";
  }, [newExpAmount, expAmountNumber]);

  const expenseNoteError = useMemo(() => {
    if (newExpCategory === "Khác" && !newExpNote.trim()) {
      return "Vui lòng nhập ghi chú chi tiết khi chọn danh mục Khác.";
    }
    if (newExpNote.length > 200) {
      return "Ghi chú không được vượt quá 200 ký tự.";
    }
    return "";
  }, [newExpCategory, newExpNote]);

  const isExpenseValid = !expenseAmountError && !expenseNoteError;

  // 4. Validation for Quick Split Calculator
  const splitCostError = useMemo(() => {
    if (splitMatchCost <= 0) return "Tổng chi phí trận đấu phải lớn hơn 0 đ.";
    return "";
  }, [splitMatchCost]);

  const splitCountError = useMemo(() => {
    if (splitPlayerCount < 1) return "Số người chia tiền tối thiểu là 1.";
    if (splitPlayerCount > 50) return "Số người chia tiền tối đa là 50.";
    return "";
  }, [splitPlayerCount]);

  const splitWarning = useMemo(() => {
    if (splitPlayerCount > currentClub.roster.length && currentClub.roster.length > 0) {
      return `Lưu ý: Số người chia (${splitPlayerCount}) nhiều hơn quân số hiện tại của CLB (${currentClub.roster.length} người).`;
    }
    return "";
  }, [splitPlayerCount, currentClub.roster.length]);

  // 5. Validation for Adding Match
  const matchOpponentTrimmed = newMatchOpponent.trim();
  const matchOpponentError = useMemo(() => {
    if (!newMatchOpponent) return "";
    if (matchOpponentTrimmed.length < 2) return "Tên đối thủ phải có ít nhất 2 ký tự.";
    if (
      matchOpponentTrimmed.toLowerCase() === currentClub.name.trim().toLowerCase()
    ) {
      return "Tên đối thủ không được trùng với tên CLB của bạn!";
    }
    return "";
  }, [newMatchOpponent, matchOpponentTrimmed, currentClub.name]);

  const matchDateError = useMemo(() => {
    if (!newMatchDate.trim()) return "Vui lòng nhập ngày thi đấu.";
    return "";
  }, [newMatchDate]);

  const matchTimeError = useMemo(() => {
    if (!newMatchTime.trim()) return "Vui lòng nhập khung giờ thi đấu.";
    return "";
  }, [newMatchTime]);

  const isMatchValid =
    matchOpponentTrimmed.length >= 2 &&
    !matchOpponentError &&
    !matchDateError &&
    !matchTimeError;

  /* =========================================================
   * HANDLERS
   * ========================================================= */

  // Handle adding new club (persist to backend DB when online)
  const handleCreateClub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isClubValid) return;

    let createdId = `club-${Date.now()}`;
    let createdSlug = clubNameTrimmed.toLowerCase().replace(/\s+/g, "-");
    let createdInviteCode = "";
    try {
      const res = await createClub({
        name: clubNameTrimmed,
        area: newClubHomePitch.trim() || undefined,
        description: newClubSlogan.trim() || undefined,
        phone: user?.phone || undefined,
      });
      if (res?.club?.id != null) {
        createdId = String(res.club.id);
        createdSlug = res.club.slug || createdSlug;
        createdInviteCode =
          res.club.inviteCode || `TZ${String(res.club.id).padStart(4, "0")}`;
      }
    } catch {
      // Fallback to local club entry if backend is unavailable
    }

    const newClub: GrassrootsClub = {
      id: createdId,
      name: clubNameTrimmed,
      slug: createdSlug,
      inviteCode: createdInviteCode,
      canManage: true,
      slogan: newClubSlogan.trim() || "Chơi hết mình, giao lưu hết sức",
      homePitch: newClubHomePitch.trim() || "Chưa chọn sân nhà",
      primaryColor: "#0284c7",
      secondaryColor: "#ffffff",
      level: newClubLevel,
      fundBalance: 0,
      roster: [
        {
          id: `p-${Date.now()}-1`,
          name: user?.fullName || "Đội Trưởng",
          jerseyNumber: 10,
          position: "MF",
          role: "Đội Trưởng",
          phone: user?.phone || "0900000000",
          rsvpStatus: "ATTENDING",
          paidFee: true,
        },
      ],
      expenses: [],
      matches: [],
      sponsors: [],
    };

    const updated = [newClub, ...clubs];
    saveClubs(updated);
    setActiveClubId(newClub.id);
    setNewClubName("");
    setNewClubHomePitch("");
    setNewClubSlogan("");
    setShowCreateClubForm(false);
  };

  // Handle adding new player to current club
  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMemberValid) return;

    // If new player is Captain, demote previous Captain to Vice-Captain
    const updatedRoster = currentClub.roster.map((p) => {
      if (newMemberRole === "Đội Trưởng" && p.role === "Đội Trưởng") {
        return { ...p, role: "Đội Phó" as const };
      }
      return p;
    });

    const newPlayer: SquadPlayer = {
      id: `p-${Date.now()}`,
      name: memberNameTrimmed,
      jerseyNumber: memberJerseyNumber,
      position: newMemberPosition,
      role: newMemberRole,
      phone: memberPhoneTrimmed || "—",
      rsvpStatus: "ATTENDING",
      paidFee: false,
    };

    const updated = clubs.map((c) => {
      if (c.id === currentClub.id) {
        return {
          ...c,
          roster: [...updatedRoster, newPlayer],
        };
      }
      return c;
    });

    saveClubs(updated);
    setNewMemberName("");
    setNewMemberPhone("");
    setNewMemberJersey(
      Math.min(
        99,
        Math.max(
          1,
          ...currentClub.roster.map((p) => p.jerseyNumber).filter((n) => n < 99),
          0
        ) + 1
      )
    );
    setShowAddMemberForm(false);
  };

  // Handle removing a player (prevent removing Captain or self)
  const handleRemoveMember = (playerId: string) => {
    const target = currentClub.roster.find((p) => p.id === playerId);
    if (!target) return;
    const isCaptain = target.role === "Đội Trưởng";
    const isSelf =
      !!user?.fullName &&
      target.name.trim().toLowerCase() === user.fullName.trim().toLowerCase();
    if (isCaptain || isSelf) {
      return;
    }
    if (!confirm("Bạn có chắc chắn muốn xóa cầu thủ này khỏi danh sách đội?")) return;
    const updated = clubs.map((c) => {
      if (c.id === currentClub.id) {
        return {
          ...c,
          roster: c.roster.filter((p) => p.id !== playerId),
        };
      }
      return c;
    });
    saveClubs(updated);
  };

  // Handle toggle paid fee
  const handleTogglePaidFee = (playerId: string) => {
    const updated = clubs.map((c) => {
      if (c.id === currentClub.id) {
        return {
          ...c,
          roster: c.roster.map((p) =>
            p.id === playerId ? { ...p, paidFee: !p.paidFee } : p
          ),
        };
      }
      return c;
    });
    saveClubs(updated);
  };

  // Handle adding expense/income
  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isExpenseValid) return;

    const newRecord: ClubExpense = {
      id: `exp-${Date.now()}`,
      date: new Date().toLocaleDateString("vi-VN"),
      type: newExpType,
      category: newExpCategory,
      amount: expAmountNumber,
      note: newExpNote.trim() || newExpCategory,
    };

    const diff = newExpType === "INCOME" ? newRecord.amount : -newRecord.amount;

    const updated = clubs.map((c) => {
      if (c.id === currentClub.id) {
        return {
          ...c,
          fundBalance: Math.max(0, c.fundBalance + diff),
          expenses: [newRecord, ...c.expenses],
        };
      }
      return c;
    });

    saveClubs(updated);
    setNewExpAmount(450000);
    setNewExpNote("");
    setShowAddExpenseForm(false);
  };

  // Handle RSVP status for a match
  const handleSetRsvp = (matchId: string, playerId: string, status: "ATTENDING" | "ABSENT" | "LATE") => {
    const updated = clubs.map((c) => {
      if (c.id === currentClub.id) {
        return {
          ...c,
          matches: c.matches.map((m) => {
            if (m.id === matchId) {
              return {
                ...m,
                rsvps: {
                  ...m.rsvps,
                  [playerId]: status,
                },
              };
            }
            return m;
          }),
        };
      }
      return c;
    });
    saveClubs(updated);
  };

  useEffect(() => {
    if (!showAddMatchForm) return;
    let alive = true;
    setLoadingMyBookings(true);
    setSelectedBookingId("");
    Promise.all([getMyBookingsApi(), getAllPitchesApi()])
      .then(([bookingsRes, pitchesRes]) => {
        if (!alive) return;
        const pMap: Record<number, string> = {};
        for (const p of pitchesRes || []) {
          if (p.id != null && p.name) pMap[Number(p.id)] = p.name;
        }
        setPitchNameMap(pMap);
        const valid = (bookingsRes || []).filter((b) => {
          const st = String(b.status || "").toUpperCase();
          return st !== "CANCELLED" && st !== "EXPIRED" && st !== "REJECTED";
        });
        setMyBookings(valid);
      })
      .catch(() => {
        if (alive) setMyBookings([]);
      })
      .finally(() => {
        if (alive) setLoadingMyBookings(false);
      });
    return () => {
      alive = false;
    };
  }, [showAddMatchForm]);

  // Handle adding new match
  const handleAddMatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMatchValid) return;

    const newMatch: ClubScheduleMatch = {
      id: `match-${Date.now()}`,
      opponent: matchOpponentTrimmed,
      date: formatVietnameseMatchDate(newMatchDate.trim()),
      timeSlot: newMatchTime.trim(),
      pitchName: newMatchPitch.trim() || currentClub.homePitch || "Sân Bóng Thân Quen",
      format: newMatchFormat,
      note: newMatchNote.trim(),
      rsvps: {},
    };

    const updated = clubs.map((c) => {
      if (c.id === currentClub.id) {
        return {
          ...c,
          matches: [newMatch, ...c.matches],
        };
      }
      return c;
    });

    saveClubs(updated);
    setNewMatchOpponent("");
    setShowAddMatchForm(false);
  };

  // Copy helper
  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopyFeedback(`Đã sao chép ${label}!`);
    setTimeout(() => setCopyFeedback(""), 2500);
  };

  // Position badge colors
  const positionBadge = (pos: "GK" | "DF" | "MF" | "FW") => {
    switch (pos) {
      case "GK":
        return "bg-amber-100 text-amber-900 border-amber-300";
      case "DF":
        return "bg-blue-100 text-blue-900 border-blue-300";
      case "MF":
        return "bg-emerald-100 text-emerald-900 border-emerald-300";
      case "FW":
        return "bg-rose-100 text-rose-900 border-rose-300";
    }
  };

  // =========================================================
  // SPONSOR HANDLERS & HELPERS
  // =========================================================
  const handleResetSponsorForm = () => {
    setEditingSponsorId(null);
    setSponsorName("");
    setSponsorRep("");
    setSponsorPhone("");
    setSponsorTier("Vàng");
    setSponsorAmount(2000000);
    setSponsorInKind("");
    setSponsorPlacement("Ngực Áo Chính");
    setSponsorPeriod("Mùa Giải 2026 (12 Tháng)");
    setSponsorRights("In logo áo đấu, chụp ảnh check-in banner sân trước trận và tag fanpage");
    setShowAddSponsorForm(false);
  };

  const handleOpenAddSponsor = () => {
    handleResetSponsorForm();
    setShowAddSponsorForm(true);
  };

  const handleOpenEditSponsor = (sp: ClubSponsor) => {
    setEditingSponsorId(sp.id);
    setSponsorName(sp.name);
    setSponsorRep(sp.representative);
    setSponsorPhone(sp.phone);
    setSponsorTier(sp.tier);
    setSponsorAmount(sp.amount);
    setSponsorInKind(sp.inKindNote || "");
    setSponsorPlacement(sp.logoPlacement);
    setSponsorPeriod(sp.contractPeriod);
    setSponsorRights(sp.rightsSummary);
    setShowAddSponsorForm(true);
  };

  const handleSaveSponsor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sponsorName.trim()) return;

    const currentSponsors = currentClub.sponsors || [];
    let updatedSponsors: ClubSponsor[];

    if (editingSponsorId) {
      updatedSponsors = currentSponsors.map((s) => {
        if (s.id === editingSponsorId) {
          return {
            ...s,
            name: sponsorName.trim(),
            representative: sponsorRep.trim() || "Đại diện thương hiệu",
            phone: sponsorPhone.trim(),
            tier: sponsorTier,
            amount: sponsorTier === "Hiện Vật" ? 0 : Number(sponsorAmount) || 0,
            inKindNote: sponsorInKind.trim(),
            logoPlacement: sponsorPlacement,
            contractPeriod: sponsorPeriod.trim() || "Mùa Giải 2026",
            rightsSummary: sponsorRights.trim() || "In logo áo đấu và tri ân đối tác",
          };
        }
        return s;
      });
      setSponsorToast("Đã cập nhật thông tin nhà tài trợ thành công!");
    } else {
      const newSponsor: ClubSponsor = {
        id: `sp-${Date.now()}`,
        name: sponsorName.trim(),
        representative: sponsorRep.trim() || "Đại diện thương hiệu",
        phone: sponsorPhone.trim(),
        tier: sponsorTier,
        amount: sponsorTier === "Hiện Vật" ? 0 : Number(sponsorAmount) || 0,
        inKindNote: sponsorInKind.trim(),
        logoPlacement: sponsorPlacement,
        contractPeriod: sponsorPeriod.trim() || "Mùa Giải 2026",
        rightsSummary: sponsorRights.trim() || "In logo áo đấu và tri ân đối tác",
        disbursedToFund: false,
        createdAt: new Date().toLocaleDateString("vi-VN"),
      };
      updatedSponsors = [newSponsor, ...currentSponsors];
      setSponsorToast("Đã thêm nhà tài trợ mới vào danh mục CLB!");
    }

    const updatedClubs = clubs.map((c) => {
      if (c.id === currentClub.id) {
        return {
          ...c,
          sponsors: updatedSponsors,
        };
      }
      return c;
    });

    saveClubs(updatedClubs);
    handleResetSponsorForm();
    setTimeout(() => setSponsorToast(""), 3500);
  };

  const handleDeleteSponsor = (spId: string) => {
    const currentSponsors = currentClub.sponsors || [];
    const updatedSponsors = currentSponsors.filter((s) => s.id !== spId);
    const updatedClubs = clubs.map((c) => {
      if (c.id === currentClub.id) {
        return {
          ...c,
          sponsors: updatedSponsors,
        };
      }
      return c;
    });
    saveClubs(updatedClubs);
    setSponsorToast("Đã xóa đối tác khỏi danh mục tài trợ.");
    setTimeout(() => setSponsorToast(""), 3000);
  };

  const handleDisburseToTreasury = (sp: ClubSponsor) => {
    if (sp.disbursedToFund || sp.amount <= 0) return;

    const newExpense: ClubExpense = {
      id: `exp-sp-${Date.now()}`,
      date: new Date().toLocaleDateString("vi-VN"),
      type: "INCOME",
      category: "Khác",
      amount: sp.amount,
      note: `[Tài trợ] Nhận tiền tài trợ từ đối tác ${sp.name} (${sp.tier})`,
    };

    const currentSponsors = currentClub.sponsors || [];
    const updatedSponsors = currentSponsors.map((s) =>
      s.id === sp.id ? { ...s, disbursedToFund: true } : s
    );

    const updatedClubs = clubs.map((c) => {
      if (c.id === currentClub.id) {
        return {
          ...c,
          fundBalance: c.fundBalance + sp.amount,
          expenses: [newExpense, ...c.expenses],
          sponsors: updatedSponsors,
        };
      }
      return c;
    });

    saveClubs(updatedClubs);
    setSponsorToast(`Đã giải ngân ${sp.amount.toLocaleString("vi-VN")} đ từ ${sp.name} vào Quỹ Đội!`);
    setTimeout(() => setSponsorToast(""), 4000);
  };

  const handleCopyZaloSponsorReport = () => {
    const sponsorsList = currentClub.sponsors || [];
    const totalVal = sponsorsList.reduce((acc, s) => acc + (s.amount || 0), 0);
    const disbursedVal = sponsorsList.filter((s) => s.disbursedToFund).reduce((acc, s) => acc + (s.amount || 0), 0);

    const lines = [
      `🤝 BÁO CÁO NHÀ TÀI TRỢ & QUYỀN LỢI THƯƠNG HIỆU`,
      `⚽ Câu Lạc Bộ: ${currentClub.name}`,
      `📅 Ngày Lập Báo Cáo: ${new Date().toLocaleDateString("vi-VN")}`,
      `🏟️ Sân Nhà Hoạt Động: ${currentClub.homePitch}`,
      `----------------------------------------`,
      `💎 TỔNG GIÁ TRỊ TÀI TRỢ: ${totalVal.toLocaleString("vi-VN")} đ`,
      `🏢 Đối Tác Đang Đồng Hành: ${sponsorsList.length} thương hiệu`,
      `💰 Đã Nhập Vào Quỹ Đội: ${disbursedVal.toLocaleString("vi-VN")} đ`,
      ``,
      `📋 DANH SÁCH ĐỐI TÁC & VỊ TRÍ QUẢNG BÁ:`,
    ];

    sponsorsList.forEach((s, idx) => {
      lines.push(
        `${idx + 1}. ${s.name} (Hạng ${s.tier})`,
        `   • Kinh phí: ${s.amount > 0 ? s.amount.toLocaleString("vi-VN") + " đ" : "Hiện vật"}`,
        s.inKindNote ? `   • Hiện vật: ${s.inKindNote}` : "",
        `   • Vị trí in ấn: ${s.logoPlacement}`,
        `   • Thời hạn cam kết: ${s.contractPeriod}`,
        `   • Quyền lợi: ${s.rightsSummary}`,
        `   • Tình trạng quỹ: ${s.disbursedToFund ? "Đã nhập quỹ CLB" : "Chưa giải ngân"}`,
        ``
      );
    });

    lines.push(
      `----------------------------------------`,
      `🙏 Ban Cán Sự ${currentClub.name} trân trọng cảm ơn các quý đối tác đã luôn đồng hành cùng tinh thần thể thao phong trào!`
    );

    const reportText = lines.filter((l) => l !== "").join("\n");
    navigator.clipboard.writeText(reportText);
    setSponsorToast("Đã sao chép báo cáo Zalo nhà tài trợ vào bộ nhớ tạm!");
    setTimeout(() => setSponsorToast(""), 3500);
  };

  const [showMediaPanel, setShowMediaPanel] = useState(false);
  const [mediaUrlInput, setMediaUrlInput] = useState("");
  const [showMediaUrlBox, setShowMediaUrlBox] = useState(false);
  const [showJoinByCodeForm, setShowJoinByCodeForm] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [joinSearchResults, setJoinSearchResults] = useState<BackendClub[]>([]);
  const [joinSearching, setJoinSearching] = useState(false);
  const [previewJoinClub, setPreviewJoinClub] = useState<BackendClub | null>(null);
  const [joinPosition, setJoinPosition] = useState("MF");
  const [joinJersey, setJoinJersey] = useState("");
  const [joinNote, setJoinNote] = useState("");
  const [joiningByCode, setJoiningByCode] = useState(false);
  const [joinFeedback, setJoinFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [approvingEmail, setApprovingEmail] = useState<string | null>(null);
  const [copiedInviteCode, setCopiedInviteCode] = useState(false);
  const [subPageLoadingLabel, setSubPageLoadingLabel] = useState<string | null>(null);

  const navigateSubPage = (label: string, action: () => void) => {
    setSubPageLoadingLabel(label);
    window.setTimeout(() => {
      action();
      setSubPageLoadingLabel(null);
    }, 280);
  };
  const [mediaSaving, setMediaSaving] = useState(false);
  const [mediaNotice, setMediaNotice] = useState("");

  const persistClubMedia = async (
    patch: { logoUrl?: string; coverUrl?: string; galleryUrls?: string[]; galleryItems?: ClubGalleryItem[] },
    msg: string
  ) => {
    if (!currentClub) return;
    setMediaSaving(true);
    setClubs((prev) =>
      prev.map((c) => (c.id === currentClub.id ? { ...c, ...patch } : c))
    );
    try {
      const numericId = Number(currentClub.id);
      if (Number.isFinite(numericId) && numericId > 0) {
        await updateClub(numericId, patch);
      }
      setMediaNotice(msg);
      setTimeout(() => setMediaNotice(""), 3000);
    } catch {
      setMediaNotice("Đã cập nhật cục bộ (máy chủ đang bận).");
      setTimeout(() => setMediaNotice(""), 3500);
    } finally {
      setMediaSaving(false);
    }
  };

  useEffect(() => {
    if (!showJoinByCodeForm) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      setJoinSearching(true);
      discoverPublicClubs(joinCodeInput.trim())
        .then((list) => {
          if (!alive) return;
          setJoinSearchResults(Array.isArray(list) ? list : []);
        })
        .catch(() => {
          if (alive) setJoinSearchResults([]);
        })
        .finally(() => {
          if (alive) setJoinSearching(false);
        });
    }, 220);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [showJoinByCodeForm, joinCodeInput]);

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCodeInput.trim().toUpperCase();
    if (!previewJoinClub && !code) return;
    setJoiningByCode(true);
    setJoinFeedback(null);
    try {
      const res = await joinClubByCode({
        ...(previewJoinClub?.id ? { clubId: previewJoinClub.id } : { inviteCode: code }),
        position: joinPosition,
        jerseyNumber: joinJersey ? Number(joinJersey) : undefined,
        note: joinNote.trim() || undefined,
      });
      setJoinFeedback({ ok: true, msg: res.message || "Đã gửi yêu cầu gia nhập CLB!" });
      setJoinJersey("");
      setJoinNote("");
    } catch (err: any) {
      setJoinFeedback({ ok: false, msg: err?.message || "Không tìm thấy CLB hoặc không thể gửi yêu cầu." });
    } finally {
      setJoiningByCode(false);
    }
  };

  const handleApprovePending = async (memberEmail: string) => {
    if (!currentClub) return;
    const numericId = Number(currentClub.id);
    if (!Number.isFinite(numericId) || numericId <= 0) return;
    setApprovingEmail(memberEmail);
    try {
      const res = await approveClubMember(numericId, memberEmail);
      const updatedClub = res?.club;
      if (updatedClub) {
        setClubs((prev) =>
          prev.map((c) =>
            c.id === currentClub.id
              ? {
                  ...c,
                  pendingMembers: updatedClub.pendingMembers || [],
                  roster: Array.isArray(updatedClub.memberList)
                    ? updatedClub.memberList.map((m, idx) => ({
                        id: `m-${updatedClub.id}-${idx}-${m.email}`,
                        name: m.name || m.email.split("@")[0] || "Thành viên",
                        jerseyNumber: Number(m.jerseyNumber) || idx + 1,
                        position: (m.position as any) || (m.isRepresentative ? "MF" : "FW"),
                        role: m.isRepresentative ? "Đội Trưởng" : "Thành Viên",
                        phone: m.phone || "",
                        rsvpStatus: "ATTENDING",
                        paidFee: true,
                      }))
                    : c.roster,
                }
              : c
          )
        );
      }
    } catch {
      // ignore
    } finally {
      setApprovingEmail(null);
    }
  };

  const handleRejectPending = async (memberEmail: string) => {
    if (!currentClub) return;
    const numericId = Number(currentClub.id);
    if (!Number.isFinite(numericId) || numericId <= 0) return;
    setApprovingEmail(memberEmail);
    try {
      const res = await rejectClubMember(numericId, memberEmail);
      const updatedClub = res?.club;
      if (updatedClub) {
        setClubs((prev) =>
          prev.map((c) =>
            c.id === currentClub.id
              ? { ...c, pendingMembers: updatedClub.pendingMembers || [] }
              : c
          )
        );
      }
    } catch {
      // ignore
    } finally {
      setApprovingEmail(null);
    }
  };

  const handleRegenerateInviteCode = async () => {
    if (!currentClub) return;
    const numericId = Number(currentClub.id);
    let nextCode = "";
    if (Number.isFinite(numericId) && numericId > 0) {
      try {
        const res = await regenerateClubCode(numericId);
        if (res?.club?.inviteCode) {
          nextCode = res.club.inviteCode;
        }
      } catch {
        // Fallback local code when backend is restarting
      }
    }
    if (!nextCode) {
      nextCode = Math.random().toString(36).substring(2, 8).toUpperCase();
    }
    const updated = clubs.map((c) =>
      c.id === currentClub.id ? { ...c, inviteCode: nextCode } : c
    );
    saveClubs(updated);
    setMediaNotice(`Mã CLB: ${nextCode}`);
    setTimeout(() => setMediaNotice(""), 3000);
  };

  const compressImageFile = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new window.Image();
        img.onload = () => {
          const maxW = 900;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext("2d");
          if (!ctx) return reject(new Error("Canvas unavailable"));
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.78));
        };
        img.onerror = reject;
        img.src = String(reader.result);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handleUploadClubGalleryFiles = async (files: FileList | null) => {
    if (!files || !currentClub) return;
    const added: string[] = [];
    for (const f of Array.from(files).slice(0, 6)) {
      try {
        const dataUrl = await compressImageFile(f);
        added.push(dataUrl);
      } catch {
        // skip invalid image
      }
    }
    if (added.length === 0) return;
    const uploader = user?.fullName || user?.email || "Thành viên CLB";
    const nowIso = new Date().toISOString();
    const prevItems: ClubGalleryItem[] = currentClub.galleryItems && currentClub.galleryItems.length > 0
      ? currentClub.galleryItems
      : (currentClub.galleryUrls || []).map((u) => ({ url: u, uploadedBy: uploader, uploadedAt: nowIso }));
    const existingSet = new Set(prevItems.map((x) => x.url));
    const newItems = added
      .filter((u) => !existingSet.has(u))
      .map((u) => ({ url: u, uploadedBy: uploader, uploadedAt: nowIso }));
    const nextItems = [...newItems, ...prevItems].slice(0, 24);
    const nextGallery = nextItems.map((x) => x.url);
    await persistClubMedia(
      { galleryUrls: nextGallery, galleryItems: nextItems },
      `Đã đăng ${newItems.length} ảnh mới lên CLB!`
    );
  };

  const handleAddClubMediaUrl = async () => {
    const url = mediaUrlInput.trim();
    if (!url || !currentClub) return;
    const uploader = user?.fullName || user?.email || "Thành viên CLB";
    const nowIso = new Date().toISOString();
    const prevItems: ClubGalleryItem[] = currentClub.galleryItems && currentClub.galleryItems.length > 0
      ? currentClub.galleryItems
      : (currentClub.galleryUrls || []).map((u) => ({ url: u, uploadedBy: uploader, uploadedAt: nowIso }));
    const nextItems = prevItems.some((x) => x.url === url)
      ? prevItems
      : [{ url, uploadedBy: uploader, uploadedAt: nowIso }, ...prevItems].slice(0, 24);
    const nextGallery = nextItems.map((x) => x.url);
    setMediaUrlInput("");
    await persistClubMedia({ galleryUrls: nextGallery, galleryItems: nextItems }, "Đã đăng ảnh mới lên CLB!");
  };

  // Sub-tabs list
  const subTabs = [
    {
      key: "roster",
      label: `👥 Đội Hình (${currentClub.roster.length})`,
      shortLabel: `👥 Đội Hình (${currentClub.roster.length})`,
    },
    {
      key: "treasury",
      label: "💰 Quỹ Đội & Tiền Sân",
      shortLabel: "💰 Quỹ Đội",
    },
    {
      key: "rsvp",
      label: `📅 Lịch Đá & Điểm Danh (${currentClub.matches.length})`,
      shortLabel: `📅 Lịch Đá (${currentClub.matches.length})`,
    },
    {
      key: "sponsors",
      label: `🤝 Nhà Tài Trợ (${(currentClub.sponsors || []).length})`,
      shortLabel: `🤝 Tài Trợ (${(currentClub.sponsors || []).length})`,
    },
    {
      key: "tournament",
      label: `🏆 Giải Đấu & Thành Tích (${myTeams.length})`,
      shortLabel: `🏆 Giải Đấu (${myTeams.length})`,
    },
    {
      key: "chat",
      label: "💬 Phòng Chat CLB",
      shortLabel: "💬 Chat CLB",
    },
  ];

  const renderJoinClubPanel = () => (
    <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() =>
              navigateSubPage(
                previewJoinClub ? "Đang quay lại tìm kiếm…" : "Đang quay lại trang CLB…",
                () => {
                  if (previewJoinClub) {
                    setPreviewJoinClub(null);
                    setJoinFeedback(null);
                  } else {
                    setShowJoinByCodeForm(false);
                  }
                }
              )
            }
            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{previewJoinClub ? "Quay lại tìm kiếm" : "Quay lại"}</span>
          </button>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              {previewJoinClub ? previewJoinClub.name : "Tìm & Gia Nhập Câu Lạc Bộ"}
            </h2>
            <p className="text-[13px] text-slate-500">
              {previewJoinClub
                ? "Xem hồ sơ CLB và gửi yêu cầu gia nhập cho đội trưởng duyệt"
                : "Tìm theo Mã CLB hoặc Tên CLB để xem hồ sơ và gửi yêu cầu gia nhập"}
            </p>
          </div>
        </div>
        {previewJoinClub && (
          <button
            type="button"
            onClick={() => {
              setShowJoinByCodeForm(false);
              setPreviewJoinClub(null);
            }}
            className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-[13px] font-semibold cursor-pointer"
          >
            Về trang CLB của tôi
          </button>
        )}
      </div>

      {!previewJoinClub && (
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={joinCodeInput}
            onChange={(e) => {
              setJoinCodeInput(e.target.value);
              setJoinFeedback(null);
            }}
            placeholder="Nhập Mã CLB (VD: TZ4K9M) hoặc Tên CLB, khu vực..."
            className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 bg-white text-[14px] text-slate-900 focus:outline-none focus:border-[#0369a1]"
          />
        </div>
      )}

      {/* Chi tiết Profile CLB trước khi gửi yêu cầu gia nhập */}
      {previewJoinClub ? (
        <div className="rounded-xl border border-sky-200 bg-white overflow-hidden space-y-4 pb-4">
          <div className="relative h-36 sm:h-44 bg-slate-200">
            {previewJoinClub.coverUrl ? (
              <img
                src={previewJoinClub.coverUrl}
                alt={previewJoinClub.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-r from-[#0369a1] to-sky-500" />
            )}
            <button
              type="button"
              onClick={() => {
                setPreviewJoinClub(null);
                setJoinFeedback(null);
              }}
              className="absolute top-3 right-3 px-3 py-1.5 rounded-lg bg-white/95 text-slate-800 text-[13px] font-bold shadow-xs cursor-pointer"
            >
              ← Chọn CLB khác
            </button>
          </div>

          <div className="px-4 sm:px-5 space-y-4">
            <div className="flex flex-wrap items-end gap-3 -mt-10 relative">
              <div className="w-16 h-16 rounded-2xl bg-white border-2 border-white shadow-md overflow-hidden flex items-center justify-center shrink-0">
                {previewJoinClub.logoUrl ? (
                  <img
                    src={previewJoinClub.logoUrl}
                    alt={previewJoinClub.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Shield className="w-7 h-7 text-[#0369a1]" />
                )}
              </div>
              <div className="bg-white/95 px-3 py-1.5 rounded-xl border border-slate-200 shadow-xs">
                <h4 className="text-base sm:text-lg font-bold text-slate-900">{previewJoinClub.name}</h4>
                <p className="text-[13px] text-slate-600">
                  {previewJoinClub.area || "Đà Nẵng"} · {previewJoinClub.memberCount} thành viên
                  {previewJoinClub.ownerName ? ` · Đội trưởng: ${previewJoinClub.ownerName}` : ""}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[13px] text-slate-500">Khu vực</p>
                <p className="text-[14px] font-bold text-slate-900 mt-0.5">{previewJoinClub.area || "Đà Nẵng"}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[13px] text-slate-500">Đội trưởng</p>
                <p className="text-[14px] font-bold text-slate-900 mt-0.5">{previewJoinClub.ownerName || "Đang cập nhật"}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[13px] text-slate-500">Quy mô</p>
                <p className="text-[14px] font-bold text-[#0369a1] mt-0.5">
                  {previewJoinClub.memberCount}
                  {previewJoinClub.maxMembers ? ` / ${previewJoinClub.maxMembers}` : ""} thành viên
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[13px] text-slate-500">Thành lập</p>
                <p className="text-[14px] font-bold text-slate-900 mt-0.5">
                  {previewJoinClub.createdAt
                    ? new Date(previewJoinClub.createdAt).toLocaleDateString("vi-VN")
                    : "Mới thành lập"}
                </p>
              </div>
            </div>

            {previewJoinClub.description && (
              <p className="text-[14px] text-slate-700 italic">"{previewJoinClub.description}"</p>
            )}

            {Array.isArray(previewJoinClub.memberList) && previewJoinClub.memberList.length > 0 && (
              <div className="space-y-2">
                <p className="text-[13px] font-bold text-slate-800">
                  Danh sách thành viên ({previewJoinClub.memberList.length})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {previewJoinClub.memberList.map((mb, idx) => (
                    <div
                      key={mb.id ?? idx}
                      className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2.5"
                    >
                      <div className="w-8 h-8 rounded-full bg-sky-100 text-[#0369a1] font-bold text-[13px] flex items-center justify-center shrink-0">
                        {(mb.name || "C").charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[13px] font-bold text-slate-900 truncate">
                            {mb.name || "Thành viên"}
                          </span>
                          {mb.isRepresentative && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[13px] font-semibold">
                              Đội trưởng
                            </span>
                          )}
                        </div>
                        <p className="text-[13px] text-slate-600">
                          {mb.position || "Đa năng"}
                          {mb.jerseyNumber ? ` · Số ${mb.jerseyNumber}` : ""}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {Array.isArray(previewJoinClub.galleryItems) && previewJoinClub.galleryItems.length > 0 && (
              <div className="space-y-2">
                <p className="text-[13px] font-bold text-slate-800">Ảnh &amp; Khoảnh khắc CLB</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {previewJoinClub.galleryItems.slice(0, 6).map((gi, idx) => (
                    <div key={idx} className="rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
                      <img src={gi.url} alt={`Ảnh ${idx + 1}`} className="w-full h-28 object-cover" />
                      <div className="px-2 py-1 text-[13px] text-slate-600 truncate">
                        {gi.uploadedBy}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleJoinByCode} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <p className="text-[14px] font-bold text-slate-900">Gửi yêu cầu gia nhập CLB này</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">Vị trí sở trường</label>
                  <CustomSelect
                    value={joinPosition}
                    onChange={(e) => setJoinPosition(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-[14px] font-semibold"
                  >
                    <option value="GK">Thủ môn (GK)</option>
                    <option value="DF">Hậu vệ (DF)</option>
                    <option value="MF">Tiền vệ (MF)</option>
                    <option value="FW">Tiền đạo (FW)</option>
                  </CustomSelect>
                </div>
                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">Số áo mong muốn</label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={joinJersey}
                    onChange={(e) => setJoinJersey(e.target.value)}
                    placeholder="VD: 10"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-[14px]"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">Lời nhắn cho đội trưởng</label>
                  <input
                    type="text"
                    value={joinNote}
                    onChange={(e) => setJoinNote(e.target.value)}
                    placeholder="Đá tối T3/T6 tại Hải Châu..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-[14px]"
                  />
                </div>
              </div>
              {joinFeedback && (
                <p className={`text-[13px] font-bold ${joinFeedback.ok ? "text-emerald-700" : "text-rose-600"}`}>
                  {joinFeedback.msg}
                </p>
              )}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={joiningByCode}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[14px] disabled:opacity-50 cursor-pointer"
                >
                  {joiningByCode ? "Đang gửi..." : "Gửi Yêu Cầu Gia Nhập"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : joinSearching ? (
        <div className="py-6 text-center text-[13px] text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Đang tìm CLB phù hợp...
        </div>
      ) : joinSearchResults.length === 0 ? (
        <p className="py-4 text-center text-[13px] text-slate-500">
          Không tìm thấy CLB nào khớp "{joinCodeInput.trim()}".
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {joinSearchResults.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() =>
                navigateSubPage(`Đang mở hồ sơ ${c.name}…`, () => {
                  setPreviewJoinClub(c);
                  setJoinFeedback(null);
                })
              }
              className="p-3 rounded-xl bg-white border border-slate-200 hover:border-[#0369a1] hover:bg-sky-50/40 text-left flex items-center gap-3 cursor-pointer transition-all"
            >
              <div className="w-11 h-11 rounded-xl bg-sky-50 border border-sky-200 overflow-hidden flex items-center justify-center shrink-0">
                {c.logoUrl ? (
                  <img src={c.logoUrl} alt={c.name} className="w-full h-full object-cover" />
                ) : (
                  <Shield className="w-5 h-5 text-[#0369a1]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-bold text-slate-900 truncate">{c.name}</p>
                <p className="text-[13px] text-slate-500 truncate">
                  {c.area || "Đà Nẵng"} · {c.memberCount} thành viên
                </p>
                <p className="text-[13px] text-[#0369a1] font-semibold">Xem hồ sơ &amp; xin gia nhập →</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  if (loadingClubs) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-3">
        <Loader2 className="w-7 h-7 animate-spin text-[#0369a1] mx-auto" />
        <p className="text-[14px] font-semibold text-slate-600">
          Đang tải danh sách câu lạc bộ của bạn…
        </p>
      </div>
    );
  }

  if (subPageLoadingLabel) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 py-16 px-6 flex items-center justify-center animate-fade-in">
        <PageSpinner size="md" sub={subPageLoadingLabel} />
      </div>
    );
  }

  if (showJoinByCodeForm) {
    return renderJoinClubPanel();
  }

  if (clubs.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-sky-50 border border-sky-200 text-[#0369a1] flex items-center justify-center shrink-0">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                Bạn chưa tham gia hoặc sở hữu Câu Lạc Bộ nào
              </h2>
              <p className="text-[14px] text-slate-600 mt-0.5">
                Tạo CLB riêng để quản lý đội hình, quỹ đội, lịch đá và điểm danh ra sân cho tài khoản của bạn.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                navigateSubPage("Đang mở trang tìm kiếm CLB…", () => {
                  setShowJoinByCodeForm(true);
                  setShowCreateClubForm(false);
                  setJoinFeedback(null);
                })
              }
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[14px] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Users className="w-4 h-4" />
              <span>Tìm &amp; Gia Nhập CLB</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!showCreateClubForm) {
                  navigateSubPage("Đang mở form tạo CLB…", () => {
                    setShowCreateClubForm(true);
                    setShowJoinByCodeForm(false);
                  });
                } else {
                  setShowCreateClubForm(false);
                }
              }}
              className="px-4 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[14px] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tạo CLB Mới</span>
            </button>
          </div>
        </div>

        {showCreateClubForm && (
          <form
            onSubmit={handleCreateClub}
            className="p-4 rounded-xl bg-sky-50 border border-sky-200 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-[#0369a1] inline-flex items-center gap-1.5">
                <Shield className="w-4 h-4" />
                Khởi tạo Câu Lạc Bộ Mới
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateClubForm(false)}
                className="text-slate-500 hover:text-slate-700 text-[13px] font-medium cursor-pointer"
              >
                Đóng lại ✕
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                  Tên Câu Lạc Bộ *
                </label>
                <input
                  type="text"
                  required
                  value={newClubName}
                  onChange={(e) => setNewClubName(e.target.value)}
                  placeholder="Ví dụ: FC Hải Châu"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-[14px]"
                />
              </div>
              <div>
                <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                  Sân Nhà / Khu Vực
                </label>
                <HomePitchComboInput
                  value={newClubHomePitch}
                  onChange={setNewClubHomePitch}
                  options={homePitchOptions}
                  placeholder="Chọn sân có sẵn hoặc tự nhập..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-[14px]"
                />
              </div>
              <div>
                <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                  Trình Độ
                </label>
                <CustomSelect
                  value={newClubLevel}
                  onChange={(e) => setNewClubLevel(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-[14px] font-semibold"
                >
                  <option value="Văn Phòng Phong Trào">Văn Phòng Phong Trào</option>
                  <option value="Bán Chuyên Chiến">Bán Chuyên Chiến</option>
                  <option value="Dưỡng Sinh Cuối Tuần">Dưỡng Sinh Cuối Tuần</option>
                </CustomSelect>
              </div>
              <div>
                <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                  Khẩu Hiệu CLB
                </label>
                <input
                  type="text"
                  value={newClubSlogan}
                  onChange={(e) => setNewClubSlogan(e.target.value)}
                  placeholder="Đoàn kết - Giao lưu - Vui khỏe"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-[14px]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCreateClubForm(false)}
                className="px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold text-[13px] cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={!isClubValid}
                className="px-4 py-2 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[13px] disabled:opacity-50 cursor-pointer"
              >
                Tạo Câu Lạc Bộ
              </button>
            </div>
          </form>
        )}
      </div>
    );
  }

  if (showMediaPanel) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() =>
                navigateSubPage("Đang quay lại trang CLB…", () => {
                  setShowMediaPanel(false);
                })
              }
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Quay lại CLB</span>
            </button>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Ảnh &amp; Khoảnh khắc — {currentClub.name}
              </h2>
              <p className="text-[13px] text-slate-500">
                Lưu lại người đăng, thời gian đăng và chọn Ảnh đại diện / Ảnh bìa cho CLB.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {mediaNotice && (
              <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[13px] font-bold">
                {mediaNotice}
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowMediaUrlBox((v) => !v)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[13px] font-semibold cursor-pointer"
            >
              {showMediaUrlBox ? "Ẩn dán link" : "Dán link ảnh"}
            </button>
            <label className="px-3.5 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[13px] inline-flex items-center gap-1.5 cursor-pointer">
              <Plus className="w-4 h-4" />
              <span>Tải ảnh lên</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleUploadClubGalleryFiles(e.target.files);
                  e.currentTarget.value = "";
                }}
              />
            </label>
          </div>
        </div>

        {showMediaUrlBox && (
          <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <input
              type="url"
              value={mediaUrlInput}
              onChange={(e) => setMediaUrlInput(e.target.value)}
              placeholder="Dán đường dẫn ảnh (https://...)..."
              className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-[13px]"
            />
            <button
              type="button"
              disabled={!mediaUrlInput.trim() || mediaSaving}
              onClick={handleAddClubMediaUrl}
              className="px-3.5 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[13px] disabled:opacity-50 cursor-pointer"
            >
              Lưu ảnh
            </button>
          </div>
        )}

        {(() => {
          const itemByUrl = new Map<string, ClubGalleryItem>();
          for (const gi of currentClub.galleryItems || []) {
            if (gi?.url) itemByUrl.set(gi.url, gi);
          }
          const allUrls = Array.from(
            new Set(
              [
                currentClub.logoUrl,
                currentClub.coverUrl,
                ...(currentClub.galleryItems || []).map((g) => g.url),
                ...(currentClub.galleryUrls || []),
              ].filter((x): x is string => !!x && x.trim().length > 0)
            )
          );
          const fmtTime = (iso?: string) => {
            if (!iso) return "Gần đây";
            const d = new Date(iso);
            if (Number.isNaN(d.getTime())) return iso;
            return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()} · ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
          };
          return (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {allUrls.map((imgUrl, idx) => {
                const meta = itemByUrl.get(imgUrl);
                const isAvatar = currentClub.logoUrl === imgUrl;
                const isCover = currentClub.coverUrl === imgUrl;
                const roleText = isAvatar && isCover
                  ? "Đang dùng làm Avatar & Ảnh bìa"
                  : isAvatar
                  ? "Đang dùng làm Ảnh đại diện"
                  : isCover
                  ? "Đang dùng làm Ảnh bìa"
                  : "Ảnh bài đăng CLB";
                return (
                  <div
                    key={idx}
                    className={`rounded-xl overflow-hidden bg-slate-50 border flex flex-col transition-all ${
                      isAvatar
                        ? "border-[#0369a1] ring-2 ring-[#0369a1]/20"
                        : isCover
                        ? "border-emerald-600 ring-2 ring-emerald-500/20"
                        : "border-slate-200"
                    }`}
                  >
                    <div className="px-3 py-2 bg-white border-b border-slate-100 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[13px] font-bold text-slate-900 truncate">
                          {meta?.uploadedBy || user?.fullName || "Ban quản lý CLB"}
                        </p>
                        <p className="text-[13px] text-slate-500 truncate">
                          {fmtTime(meta?.uploadedAt)}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[13px] font-bold shrink-0 ${
                          isAvatar
                            ? "bg-sky-50 text-[#0369a1] border border-sky-200"
                            : isCover
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {isAvatar ? "Ảnh đại diện" : isCover ? "Ảnh bìa" : "Khoảnh khắc"}
                      </span>
                    </div>

                    <div className="relative aspect-[16/10] bg-slate-100">
                      <img
                        src={imgUrl}
                        alt={`Ảnh CLB ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div className="p-2.5 bg-white border-t border-slate-100 space-y-2">
                      <p className="text-[13px] text-slate-600 font-medium">{roleText}</p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={mediaSaving || isAvatar}
                          onClick={() => persistClubMedia({ logoUrl: imgUrl }, "Đã đặt làm Ảnh đại diện CLB!")}
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-[#0369a1] border border-sky-200 text-[13px] font-bold disabled:opacity-45 cursor-pointer"
                        >
                          Đặt Avatar
                        </button>
                        <button
                          type="button"
                          disabled={mediaSaving || isCover}
                          onClick={() => persistClubMedia({ coverUrl: imgUrl }, "Đã đặt làm Ảnh bìa CLB!")}
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[13px] font-bold disabled:opacity-45 cursor-pointer"
                        >
                          Đặt Ảnh bìa
                        </button>
                        <button
                          type="button"
                          disabled={mediaSaving}
                          onClick={() => {
                            const nextItems = (currentClub.galleryItems || []).filter((g) => g.url !== imgUrl);
                            const nextGallery = (currentClub.galleryUrls || []).filter((u) => u !== imgUrl);
                            persistClubMedia(
                              {
                                galleryItems: nextItems,
                                galleryUrls: nextGallery,
                                ...(isAvatar ? { logoUrl: "" } : {}),
                                ...(isCover ? { coverUrl: "" } : {}),
                              },
                              "Đã xóa ảnh khỏi CLB."
                            );
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[13px] font-bold cursor-pointer"
                          title="Xóa ảnh"
                        >
                          Xóa
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              <label className="min-h-[210px] rounded-xl border-2 border-dashed border-slate-300 hover:border-[#0369a1] hover:bg-sky-50/40 flex flex-col items-center justify-center gap-1.5 text-slate-500 hover:text-[#0369a1] cursor-pointer transition-colors">
                <Plus className="w-6 h-6" />
                <span className="text-[14px] font-bold">Đăng ảnh mới</span>
                <span className="text-[13px] text-slate-400">Chọn từ máy tính / điện thoại</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handleUploadClubGalleryFiles(e.target.files);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
            </div>
          );
        })()}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Banner / Club Profile Selector */}
      <div className="bg-white rounded-lg border border-slate-300 overflow-hidden">
        {/* Ảnh bìa CLB */}
        <div className="relative h-32 sm:h-44 w-full bg-gradient-to-r from-[#0369a1] via-[#0284c7] to-[#059669]">
          {currentClub.coverUrl && (
            <img
              src={currentClub.coverUrl}
              alt={`Ảnh bìa ${currentClub.name}`}
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-slate-900/20" />
          <button
            type="button"
            onClick={() =>
              navigateSubPage("Đang tải ảnh & khoảnh khắc CLB…", () => {
                setShowMediaPanel(true);
              })
            }
            className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg bg-white/95 hover:bg-white text-slate-800 font-bold text-[13px] border border-slate-200 shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Camera className="w-4 h-4 text-[#0369a1]" />
            <span>{showMediaPanel ? "Đóng Ảnh CLB" : "Ảnh CLB"}</span>
          </button>
        </div>

        <div className="p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="flex items-start gap-4">
            <div className="w-16 h-16 -mt-10 relative z-10 rounded-xl bg-sky-100 border-4 border-white text-[#0369a1] flex items-center justify-center shrink-0 shadow-md overflow-hidden">
              {currentClub.logoUrl ? (
                <img src={currentClub.logoUrl} alt={currentClub.name} className="w-full h-full object-cover" />
              ) : (
                <Shield className="w-7 h-7" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-slate-900 truncate">
                  {currentClub.name}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-300 text-slate-700 text-[13px] font-semibold">
                  {currentClub.level}
                </span>
                {clubs.length > 1 && (
                  <CustomSelect
                    value={activeClubId}
                    onChange={(e) => setActiveClubId(e.target.value)}
                    className="text-[13px] font-medium border border-slate-300 rounded px-2 py-1 bg-white text-slate-700 cursor-pointer"
                  >
                    {clubs.map((c) => (
                      <option key={c.id} value={c.id}>
                        Đổi sang: {c.name}
                      </option>
                    ))}
                  </CustomSelect>
                )}
              </div>
              <p className="text-[14px] text-slate-600 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  Sân nhà: <strong>{currentClub.homePitch}</strong>
                </span>
                <span>•</span>
                <span className="italic text-slate-500">"{currentClub.slogan}"</span>
                {(currentClub.ownerName || currentClub.roster[0]?.name) && (
                  <>
                    <span>•</span>
                    <span>
                      Đội trưởng:{" "}
                      <strong className="text-slate-800">
                        {currentClub.ownerName || currentClub.roster[0]?.name}
                      </strong>
                    </span>
                  </>
                )}
              </p>
              {(currentClub.inviteCode || currentClub.canManage) && (
                <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[13px]">
                  <span className="text-slate-500 font-semibold">Mã CLB:</span>
                  {currentClub.inviteCode ? (
                    <>
                      <span className="px-2.5 py-0.5 rounded-md bg-sky-50 border border-sky-200 font-mono font-black text-[#0369a1]">
                        {currentClub.inviteCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(currentClub.inviteCode || "");
                          setCopiedInviteCode(true);
                          setTimeout(() => setCopiedInviteCode(false), 2000);
                        }}
                        className="px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer inline-flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{copiedInviteCode ? "Đã copy" : "Copy mã"}</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRegenerateInviteCode}
                      className="px-2.5 py-0.5 rounded-md bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[#0369a1] font-bold cursor-pointer"
                    >
                      Tạo mã CLB
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Quick Action Buttons */}
          <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:flex sm:items-center">
            {user?.role !== "OWNER" && (
              <button
                type="button"
                onClick={() => onNavigateTab?.("matchmaking")}
                className="px-3.5 py-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[14px] inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Swords className="w-4 h-4 shrink-0" />
                <span>Rủ Kèo</span>
                <span className="hidden sm:inline">Cho CLB</span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                navigateSubPage("Đang mở trang tìm kiếm CLB…", () => {
                  setShowJoinByCodeForm(true);
                  setJoinFeedback(null);
                })
              }
              className="px-3.5 py-2 rounded-md bg-sky-50 hover:bg-sky-100 text-[#0369a1] border border-sky-200 font-bold text-[14px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>Gia Nhập CLB Khác</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!showCreateClubForm) {
                  navigateSubPage("Đang mở form tạo CLB…", () => setShowCreateClubForm(true));
                } else {
                  setShowCreateClubForm(false);
                }
              }}
              className="px-3.5 py-2 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold text-[14px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Tạo CLB</span>
              <span className="hidden sm:inline">Mới</span>
            </button>
          </div>
        </div>


        {/* Inline Create Club Form with Immediate Field Validations */}
        {showCreateClubForm && (
          <form
            onSubmit={handleCreateClub}
            className="p-4 rounded-lg bg-sky-50 border border-sky-200 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-[#0369a1] inline-flex items-center gap-1.5">
                <Shield className="w-4 h-4" />
                Khởi Tạo Đội Bóng / Câu Lạc Bộ Mới
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateClubForm(false)}
                className="text-slate-500 hover:text-slate-700 text-[13px] font-medium cursor-pointer"
              >
                Đóng lại ✕
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                  Tên Câu Lạc Bộ *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: FC Galaxy Đà Nẵng"
                  value={newClubName}
                  onChange={(e) => setNewClubName(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded-md border text-[14px] bg-white focus:outline-none ${
                    clubNameError
                      ? "border-rose-400 focus:border-rose-500"
                      : newClubName && !clubNameError
                      ? "border-emerald-400 focus:border-emerald-500"
                      : "border-slate-300 focus:border-[#0369a1]"
                  }`}
                />
                {clubNameError ? (
                  <p className="text-[13px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {clubNameError}
                  </p>
                ) : newClubName ? (
                  <p className="text-[13px] text-emerald-700 mt-1 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    Tên CLB hợp lệ
                  </p>
                ) : (
                  <p className="text-[13px] text-slate-500 mt-1">Từ 3 đến 50 ký tự</p>
                )}
              </div>

              <div>
                <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                  Sân Bóng Thân Quen (Sân Nhà)
                </label>
                <HomePitchComboInput
                  placeholder="Chọn sân có sẵn hoặc tự nhập…"
                  value={newClubHomePitch}
                  onChange={setNewClubHomePitch}
                  options={homePitchOptions}
                  className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1]"
                />
                {clubHomePitchError ? (
                  <p className="text-[13px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {clubHomePitchError}
                  </p>
                ) : (
                  <p className="text-[13px] text-slate-500 mt-1">Sân ruột tập luyện / bắt kèo</p>
                )}
              </div>

              <div>
                <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                  Khẩu Hiệu / Slogan
                </label>
                <input
                  type="text"
                  placeholder="Ví dụ: Đá đẹp - Thắng cùng nhau"
                  value={newClubSlogan}
                  onChange={(e) => setNewClubSlogan(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1]"
                />
                <div className="flex items-center justify-between mt-1 text-[13px]">
                  {clubSloganError ? (
                    <span className="text-rose-600 font-medium">{clubSloganError}</span>
                  ) : (
                    <span className="text-slate-500">Mô tả tinh thần đội bóng</span>
                  )}
                  <span
                    className={`font-mono ${
                      newClubSlogan.length > 100 ? "text-rose-600 font-bold" : "text-slate-400"
                    }`}
                  >
                    {newClubSlogan.length}/100
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                  Trình Độ Hoạt Động
                </label>
                <CustomSelect
                  value={newClubLevel}
                  onChange={(e: any) => setNewClubLevel(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1] cursor-pointer"
                >
                  <option value="Văn Phòng Phong Trào">Văn Phòng Phong Trào</option>
                  <option value="Bán Chuyên Chiến">Bán Chuyên Chiến</option>
                  <option value="Dưỡng Sinh Cuối Tuần">Dưỡng Sinh Cuối Tuần</option>
                </CustomSelect>
                <p className="text-[13px] text-slate-500 mt-1">Giúp ghép kèo phù hợp</p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1 border-t border-sky-100">
              <button
                type="button"
                onClick={() => setShowCreateClubForm(false)}
                className="px-3 py-1.5 rounded-md bg-white border border-slate-300 text-slate-700 font-medium text-[13px] cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={!isClubValid}
                className={`px-4 py-1.5 rounded-md font-bold text-[13px] transition-colors ${
                  isClubValid
                    ? "bg-[#0369a1] hover:bg-[#075985] text-white cursor-pointer"
                    : "bg-slate-300 text-slate-500 cursor-not-allowed"
                }`}
              >
                Lưu Và Tạo CLB
              </button>
            </div>
          </form>
        )}

        {/* Sub-tabs Navigation */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {subTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() =>
                  navigateSubPage(`Đang mở ${tab.shortLabel}…`, () => setActiveSubTab(tab.key as any))
                }
                className={`px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-md text-[13px] sm:text-[14px] font-bold border transition-colors cursor-pointer ${
                  activeSubTab === tab.key
                    ? "bg-[#0369a1] text-white border-[#0369a1]"
                    : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
                }`}
              >
                <span className="sm:hidden">{tab.shortLabel}</span>
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            ))}
          </div>

          {activeSubTab === "roster" && (
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-60">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={searchMember}
                  onChange={(e) => setSearchMember(e.target.value)}
                  placeholder="Tìm cầu thủ, số áo…"
                  className="pl-9 pr-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] w-full focus:outline-none focus:border-[#0369a1]"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!showAddMemberForm) {
                    navigateSubPage("Đang mở form thêm cầu thủ…", () => setShowAddMemberForm(true));
                  } else {
                    setShowAddMemberForm(false);
                  }
                }}
                className="px-3 py-1.5 rounded-md bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[13px] inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Thêm Cầu Thủ</span>
                <span className="sm:hidden">Thêm</span>
              </button>
            </div>
          )}
        </div>
        </div>
      </div>

      {/* Copy notification popup feedback */}
      {copyFeedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-md text-[14px] font-semibold flex items-center justify-between">
          <span>✓ {copyFeedback}</span>
        </div>
      )}

      {/* SUB-TAB 1: ROSTER (Đội hình & Số áo) */}
      {activeSubTab === "roster" && (
        <div className="space-y-4">
          {/* Inline Add Member Form with Realtime Validations */}
          {showAddMemberForm && (
            <form
              onSubmit={handleAddMember}
              className="bg-white rounded-lg border border-sky-300 p-4 space-y-3 bg-sky-50/50"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[15px] font-bold text-[#0369a1] inline-flex items-center gap-1.5">
                  <Shirt className="w-4 h-4" />
                  Thêm Cầu Thủ Vào Danh Sách Đội
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddMemberForm(false)}
                  className="text-slate-500 hover:text-slate-700 text-[13px] font-medium cursor-pointer"
                >
                  Đóng lại ✕
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="lg:col-span-2">
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Họ Và Tên Cầu Thủ *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ví dụ: Lê Minh Trí"
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    className={`w-full px-3 py-1.5 rounded-md border text-[14px] bg-white focus:outline-none ${
                      memberNameError
                        ? "border-rose-400 focus:border-rose-500"
                        : newMemberName && !memberNameError
                        ? "border-emerald-400 focus:border-emerald-500"
                        : "border-slate-300 focus:border-[#0369a1]"
                    }`}
                  />
                  {memberNameError ? (
                    <p className="text-[13px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {memberNameError}
                    </p>
                  ) : newMemberName ? (
                    <p className="text-[13px] text-emerald-700 mt-1 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      Tên cầu thủ hợp lệ
                    </p>
                  ) : (
                    <p className="text-[13px] text-slate-500 mt-1">Gồm họ và tên (tối thiểu 2 từ)</p>
                  )}
                </div>

                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Số Áo (0 - 99) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="99"
                    required
                    value={newMemberJersey}
                    onChange={(e) => setNewMemberJersey(e.target.value)}
                    className={`w-full px-3 py-1.5 rounded-md border text-[14px] font-mono font-bold bg-white focus:outline-none ${
                      memberJerseyError
                        ? "border-rose-400 focus:border-rose-500 bg-rose-50/30"
                        : "border-slate-300 focus:border-[#0369a1]"
                    }`}
                  />
                  {memberJerseyError ? (
                    <p className="text-[13px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {memberJerseyError}
                    </p>
                  ) : (
                    <p className="text-[13px] text-slate-500 mt-1">Chưa bị ai chọn</p>
                  )}
                </div>

                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Vị Trí Sở Trường
                  </label>
                  <CustomSelect
                    value={newMemberPosition}
                    onChange={(e: any) => setNewMemberPosition(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1] cursor-pointer"
                  >
                    <option value="GK">Thủ Môn (GK)</option>
                    <option value="DF">Hậu Vệ (DF)</option>
                    <option value="MF">Tiền Vệ (MF)</option>
                    <option value="FW">Tiền Đạo (FW)</option>
                  </CustomSelect>
                  <p className="text-[13px] text-slate-500 mt-1">Sơ đồ chiến thuật</p>
                </div>

                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Vai Trò Trong Đội
                  </label>
                  <CustomSelect
                    value={newMemberRole}
                    onChange={(e: any) => setNewMemberRole(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1] cursor-pointer"
                  >
                    <option value="Thành Viên">Thành Viên</option>
                    <option value="Đội Trưởng">Đội Trưởng</option>
                    <option value="Đội Phó">Đội Phó</option>
                  </CustomSelect>
                  <p className="text-[13px] text-slate-500 mt-1">Ban cán sự</p>
                </div>
              </div>

              {/* Role Warning if selecting Captain when one exists */}
              {memberRoleWarning && (
                <div className="p-2.5 rounded-md bg-amber-50 border border-amber-300 text-amber-900 text-[13px] flex items-center gap-1.5">
                  <Info className="w-4 h-4 shrink-0 text-amber-700" />
                  <span>{memberRoleWarning}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Số Điện Thoại / Zalo
                  </label>
                  <input
                    type="tel"
                    placeholder="Ví dụ: 0905123456 (10 chữ số)"
                    value={newMemberPhone}
                    onChange={(e) => setNewMemberPhone(e.target.value)}
                    className={`w-full px-3 py-1.5 rounded-md border text-[14px] bg-white focus:outline-none ${
                      memberPhoneError
                        ? "border-rose-400 focus:border-rose-500"
                        : newMemberPhone && !memberPhoneError
                        ? "border-emerald-400 focus:border-emerald-500"
                        : "border-slate-300 focus:border-[#0369a1]"
                    }`}
                  />
                  {memberPhoneError ? (
                    <p className="text-[13px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {memberPhoneError}
                    </p>
                  ) : newMemberPhone ? (
                    <p className="text-[13px] text-emerald-700 mt-1 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      Số điện thoại hợp lệ
                    </p>
                  ) : (
                    <p className="text-[13px] text-slate-500 mt-1">Dùng để rủ đá qua Zalo</p>
                  )}
                </div>

                <div className="flex items-end justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddMemberForm(false)}
                    className="px-3 py-2 rounded-md bg-white border border-slate-300 text-slate-700 font-medium text-[13px] cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={!isMemberValid}
                    className={`px-4 py-2 rounded-md font-bold text-[13px] transition-colors ${
                      isMemberValid
                        ? "bg-[#0369a1] hover:bg-[#075985] text-white cursor-pointer"
                        : "bg-slate-300 text-slate-500 cursor-not-allowed"
                    }`}
                  >
                    Lưu Cầu Thủ
                  </button>
                </div>
              </div>
            </form>
          )}

          {currentClub.canManage && (
            <div
              className={`rounded-xl border p-4 space-y-3 ${
                (currentClub.pendingMembers || []).length > 0
                  ? "bg-amber-50/80 border-amber-200"
                  : "bg-slate-50 border-slate-200"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3
                  className={`text-[15px] font-bold ${
                    (currentClub.pendingMembers || []).length > 0
                      ? "text-amber-900"
                      : "text-slate-800"
                  }`}
                >
                  Duyệt thành viên xin gia nhập ({(currentClub.pendingMembers || []).length})
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    fetchMyClubs()
                      .then((apiClubs) => {
                        const matched = (apiClubs || []).find(
                          (x) => String(x.id) === String(currentClub.id)
                        );
                        if (matched) {
                          setClubs((prev) =>
                            prev.map((c) =>
                              c.id === currentClub.id
                                ? { ...c, pendingMembers: matched.pendingMembers || [] }
                                : c
                            )
                          );
                        }
                      })
                      .catch(() => {});
                  }}
                  className="px-3 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[13px] font-semibold cursor-pointer"
                >
                  Làm mới
                </button>
              </div>
              {(currentClub.pendingMembers || []).length === 0 ? (
                <p className="text-[13px] text-slate-500">
                  Chưa có yêu cầu xin gia nhập mới. Thành viên nhập Mã CLB để gửi yêu cầu sẽ xuất hiện tại đây để bạn duyệt.
                </p>
              ) : (
                <div className="space-y-2">
                  {(currentClub.pendingMembers || []).map((pm) => (
                    <div
                      key={pm.email}
                      className="p-3 rounded-lg bg-white border border-amber-200 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-[14px] font-bold text-slate-900">
                          {pm.name || pm.email}
                          {pm.position ? ` · Vị trí: ${pm.position}` : ""}
                          {pm.jerseyNumber ? ` · Số áo #${pm.jerseyNumber}` : ""}
                        </p>
                        <p className="text-[13px] text-slate-500">
                          {pm.email}{pm.phone ? ` · ${pm.phone}` : ""}
                          {pm.joinNote ? ` — "${pm.joinNote}"` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={approvingEmail === pm.email}
                          onClick={() => handleApprovePending(pm.email)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          Duyệt
                        </button>
                        <button
                          type="button"
                          disabled={approvingEmail === pm.email}
                          onClick={() => handleRejectPending(pm.email)}
                          className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[13px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          Từ chối
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Roster Table */}
          <div className="bg-white rounded-lg border border-slate-300 overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900 text-[15px]">
                  Danh Sách Đội Hình Thi Đấu ({currentClub.roster.length} Cầu Thủ)
                </h3>
                <p className="text-[13px] text-slate-600">
                  Quản lý số áo, vị trí, vai trò cán sự và liên hệ nhanh qua điện thoại/Zalo.
                </p>
              </div>
              <div className="flex items-center gap-2 text-[13px] text-slate-600">
                <span className="inline-flex items-center gap-1 font-semibold">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400"></span> GK (Thủ môn)
                </span>
                <span className="inline-flex items-center gap-1 font-semibold">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span> DF (Hậu vệ)
                </span>
                <span className="inline-flex items-center gap-1 font-semibold">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> MF (Tiền vệ)
                </span>
                <span className="inline-flex items-center gap-1 font-semibold">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span> FW (Tiền đạo)
                </span>
              </div>
            </div>

            {/* Mobile Card List (Zero Horizontal Scroll) */}
            <div className="block sm:hidden divide-y divide-slate-200 bg-slate-50 p-2.5 space-y-2">
              {currentClub.roster
                .filter(
                  (p) =>
                    !searchMember ||
                    p.name.toLowerCase().includes(searchMember.toLowerCase()) ||
                    String(p.jerseyNumber).includes(searchMember) ||
                    p.position.toLowerCase().includes(searchMember.toLowerCase())
                )
                .map((p) => (
                  <div
                    key={`mobile-${p.id}`}
                    className="p-3 bg-white rounded-lg border border-slate-200 flex items-center justify-between gap-2.5 shadow-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-slate-900 text-white font-mono font-bold text-[14px] shrink-0">
                        {p.jerseyNumber}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-bold text-slate-900 text-[14px] truncate">
                            {p.name}
                          </p>
                          {p.role === "Đội Trưởng" ? (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-900 font-bold text-[13px] leading-tight">
                              👑 Trưởng
                            </span>
                          ) : p.role === "Đội Phó" ? (
                            <span className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-300 text-[#0369a1] font-bold text-[13px] leading-tight">
                              ⭐ Phó
                            </span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded border font-bold text-[13px] ${positionBadge(
                              p.position
                            )}`}
                          >
                            {p.position}
                          </span>
                          {p.phone && p.phone !== "—" && (
                            <span className="text-[13px] text-slate-600 flex items-center gap-1">
                              <Phone className="w-3 h-3 text-slate-400" />
                              {p.phone}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {p.phone && p.phone !== "—" && (
                        <a
                          href={`tel:${p.phone}`}
                          className="p-2 text-[#0369a1] bg-sky-50 hover:bg-sky-100 rounded-md border border-sky-200"
                          title="Gọi điện"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {p.role !== "Đội Trưởng" &&
                        (!user?.fullName ||
                          p.name.trim().toLowerCase() !== user.fullName.trim().toLowerCase()) && (
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(p.id)}
                            className="p-2 text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-md border border-rose-200 cursor-pointer"
                            title="Xóa cầu thủ"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                    </div>
                  </div>
                ))}
            </div>

            {/* Desktop Table View */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-[14px]">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr className="text-left text-slate-700">
                    <th className="p-3 font-bold text-center w-16">Số Áo</th>
                    <th className="p-3 font-bold">Cầu Thủ</th>
                    <th className="p-3 font-bold">Vị Trí</th>
                    <th className="p-3 font-bold">Vai Trò</th>
                    <th className="p-3 font-bold">Điện Thoại / Zalo</th>
                    <th className="p-3 font-bold text-center">Thao Tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {currentClub.roster
                    .filter(
                      (p) =>
                        !searchMember ||
                        p.name.toLowerCase().includes(searchMember.toLowerCase()) ||
                        String(p.jerseyNumber).includes(searchMember) ||
                        p.position.toLowerCase().includes(searchMember.toLowerCase())
                    )
                    .map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-3 text-center">
                          <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-slate-900 text-white font-mono font-bold text-[14px]">
                            {p.jerseyNumber}
                          </span>
                        </td>
                        <td className="p-3 font-bold text-slate-900">
                          {p.name}
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2.5 py-0.5 rounded border font-bold text-[13px] ${positionBadge(
                              p.position
                            )}`}
                          >
                            {p.position === "GK"
                              ? "GK - Thủ Môn"
                              : p.position === "DF"
                              ? "DF - Hậu Vệ"
                              : p.position === "MF"
                              ? "MF - Tiền Vệ"
                              : "FW - Tiền Đạo"}
                          </span>
                        </td>
                        <td className="p-3">
                          {p.role === "Đội Trưởng" ? (
                            <span className="px-2.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-900 font-bold text-[13px]">
                              👑 Đội Trưởng
                            </span>
                          ) : p.role === "Đội Phó" ? (
                            <span className="px-2.5 py-0.5 rounded bg-sky-50 border border-sky-300 text-[#0369a1] font-bold text-[13px]">
                              ⭐ Đội Phó
                            </span>
                          ) : (
                            <span className="text-slate-600 text-[13px] font-medium">
                              Thành Viên
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-slate-700">
                          <div className="flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-slate-400" />
                            <span>{p.phone}</span>
                            {p.phone && p.phone !== "—" && (
                              <button
                                type="button"
                                onClick={() => handleCopy(p.phone, "số điện thoại")}
                                title="Sao chép SĐT"
                                className="text-slate-400 hover:text-slate-700 cursor-pointer ml-1"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="p-3 text-center">
                          {p.role !== "Đội Trưởng" &&
                          (!user?.fullName ||
                            p.name.trim().toLowerCase() !== user.fullName.trim().toLowerCase()) ? (
                            <button
                              type="button"
                              onClick={() => handleRemoveMember(p.id)}
                              title="Xóa khỏi đội"
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ) : (
                            <span className="text-[13px] text-slate-400 font-medium">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: TREASURY & PITCH EXPENSES (Quỹ đội & Tiền sân) */}
      {activeSubTab === "treasury" && (
        <div className="space-y-4">
          {/* Fund Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-lg border border-slate-300 p-4 space-y-1">
              <p className="text-[13px] font-semibold text-slate-600">Số Dư Quỹ Đội Hiện Tại</p>
              <p className="text-2xl font-bold text-[#0369a1] font-mono">
                {currentClub.fundBalance.toLocaleString("vi-VN")} đ
              </p>
              <p className="text-[13px] text-slate-500">Sẵn sàng chi trả tiền thuê sân & nước</p>
            </div>
            <div className="bg-white rounded-lg border border-slate-300 p-4 space-y-1">
              <p className="text-[13px] font-semibold text-slate-600">Tiền Thu Quỹ Tháng Này</p>
              <p className="text-2xl font-bold text-emerald-700 font-mono">
                {currentClub.expenses
                  .filter((e) => e.type === "INCOME")
                  .reduce((sum, e) => sum + e.amount, 0)
                  .toLocaleString("vi-VN")}{" "}
                đ
              </p>
              <p className="text-[13px] text-slate-500">Đã thu từ thành viên tham gia</p>
            </div>
            <div className="bg-white rounded-lg border border-slate-300 p-4 space-y-1">
              <p className="text-[13px] font-semibold text-slate-600">Đã Chi Sân & Nước Uống</p>
              <p className="text-2xl font-bold text-slate-800 font-mono">
                {currentClub.expenses
                  .filter((e) => e.type === "EXPENSE")
                  .reduce((sum, e) => sum + e.amount, 0)
                  .toLocaleString("vi-VN")}{" "}
                đ
              </p>
              <p className="text-[13px] text-slate-500">Tổng các khoản chi trong tháng</p>
            </div>
          </div>

          {/* Quick Match Fee Splitter with Validations */}
          <div className="bg-white rounded-lg border border-slate-300 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-1.5">
                  <DollarSign className="w-5 h-5 text-emerald-600" />
                  Công Cụ Chia Tiền Sân Nhanh (Campuchia Theo Đầu Người)
                </h3>
                <p className="text-[13px] text-slate-600">
                  Tự động chia đều chi phí thuê sân + nước uống cho số người ra sân hôm nay.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowQrBox(!showQrBox)}
                className="px-3.5 py-2 rounded-md bg-sky-50 hover:bg-sky-100 text-[#0369a1] border border-sky-300 font-bold text-[13px] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <QrCode className="w-4 h-4" />
                {showQrBox ? "Ẩn Mã VietQR" : "Hiện Mã VietQR Thu Tiền"}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-slate-50 p-4 rounded-lg border border-slate-200">
              <div>
                <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                  Tổng Chi Phí Trận Đấu (Sân + Nước)
                </label>
                <input
                  type="number"
                  step="10000"
                  min="0"
                  value={splitMatchCost}
                  onChange={(e) => setSplitMatchCost(Number(e.target.value) || 0)}
                  className={`w-full px-3 py-2 rounded-md border font-mono font-bold text-[15px] bg-white focus:outline-none ${
                    splitCostError
                      ? "border-rose-400 focus:border-rose-500"
                      : "border-slate-300 focus:border-[#0369a1]"
                  }`}
                />
                {splitCostError && (
                  <p className="text-[13px] text-rose-600 font-medium mt-1">
                    {splitCostError}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                  Số Cầu Thủ Tham Gia Trận Này
                </label>
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={splitPlayerCount}
                  onChange={(e) => setSplitPlayerCount(Math.max(1, Number(e.target.value) || 1))}
                  className={`w-full px-3 py-2 rounded-md border font-mono font-bold text-[15px] bg-white focus:outline-none ${
                    splitCountError
                      ? "border-rose-400 focus:border-rose-500"
                      : "border-slate-300 focus:border-[#0369a1]"
                  }`}
                />
                {splitCountError ? (
                  <p className="text-[13px] text-rose-600 font-medium mt-1">
                    {splitCountError}
                  </p>
                ) : splitWarning ? (
                  <p className="text-[13px] text-amber-700 font-medium mt-1">
                    {splitWarning}
                  </p>
                ) : (
                  <p className="text-[13px] text-slate-500 mt-1">
                    Quân số đội hiện có: {currentClub.roster.length} người
                  </p>
                )}
              </div>

              <div className="bg-emerald-50 border border-emerald-300 rounded-md p-3 flex flex-col justify-center">
                <span className="text-[13px] font-bold text-emerald-800">
                  Mỗi Người Cần Đóng:
                </span>
                <span className="text-xl font-bold font-mono text-emerald-900 mt-0.5">
                  {splitPlayerCount > 0
                    ? Math.round(splitMatchCost / splitPlayerCount).toLocaleString("vi-VN")
                    : 0}{" "}
                  đ / người
                </span>
              </div>
            </div>

            {/* Inline VietQR Box */}
            {showQrBox && (
              <div className="p-4 rounded-lg bg-sky-50 border border-sky-300 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[14px] font-bold text-slate-900 inline-flex items-center gap-1.5">
                    <QrCode className="w-4 h-4 text-[#0369a1]" />
                    Quét Mã VietQR Chuyển Khoản Trực Tiếp Cho Thủ Quỹ
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowQrBox(false)}
                    className="text-slate-500 hover:text-slate-700 text-[13px] cursor-pointer"
                  >
                    Đóng lại ✕
                  </button>
                </div>
                <div className="flex flex-col sm:flex-row items-center gap-4 bg-white p-4 rounded-md border border-slate-200">
                  <div className="w-36 h-36 bg-slate-100 border border-slate-300 rounded-lg flex flex-col items-center justify-center p-2 text-center shrink-0">
                    <img
                      src={`https://api.vietqr.io/image/970422-0905123456-compact2.png?amount=${Math.round(
                        splitMatchCost / Math.max(1, splitPlayerCount)
                      )}&addInfo=${encodeURIComponent(
                        `${currentClub.name} Tien San`
                      )}`}
                      alt="VietQR Tiền Sân"
                      className="w-full h-full object-contain"
                      onError={(e: any) => {
                        e.target.style.display = "none";
                      }}
                    />
                    <span className="text-[13px] font-bold text-slate-700 mt-1">VietQR Chuẩn</span>
                  </div>
                  <div className="space-y-1.5 text-[14px] text-slate-700 flex-1">
                    <p>
                      Ngân hàng: <strong>MBBank (Ngân Hàng Quân Đội)</strong>
                    </p>
                    <p className="flex items-center gap-2">
                      Số tài khoản: <strong className="font-mono text-slate-900">0905123456</strong>
                      <button
                        type="button"
                        onClick={() => handleCopy("0905123456", "số tài khoản")}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                        title="Sao chép"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </p>
                    <p>
                      Chủ tài khoản: <strong>NGUYEN VAN HUNG (THỦ QUỸ CLB)</strong>
                    </p>
                    <p>
                      Số tiền mỗi người:{" "}
                      <strong className="text-emerald-700 font-mono">
                        {Math.round(splitMatchCost / Math.max(1, splitPlayerCount)).toLocaleString(
                          "vi-VN"
                        )}{" "}
                        đ
                      </strong>
                    </p>
                    <p className="text-[13px] text-slate-500">
                      Nội dung gợi ý: <code>{currentClub.name} [Tên Cầu Thủ] Tien san</code>
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Checklist of Players Paid/Unpaid */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[14px] font-bold text-slate-800">
                  Đánh Dấu Cầu Thủ Đã Nộp Tiền Sân Trận Này:
                </span>
                <span className="text-[13px] text-slate-500">
                  Click vào trạng thái để đổi Đã Nộp / Chưa Nộp
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {currentClub.roster.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleTogglePaidFee(p.id)}
                    className={`p-2.5 rounded-md border text-left flex items-center justify-between transition-colors cursor-pointer ${
                      p.paidFee
                        ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                        : "bg-rose-50 border-rose-300 text-rose-900"
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <p className="font-bold text-[14px] truncate">
                        #{p.jerseyNumber} {p.name}
                      </p>
                      <p className="text-[13px] opacity-75">
                        {Math.round(
                          splitMatchCost / Math.max(1, splitPlayerCount)
                        ).toLocaleString("vi-VN")}{" "}
                        đ
                      </p>
                    </div>
                    {p.paidFee ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Transaction History & Inline Add Expense with Validations */}
          <div className="bg-white rounded-lg border border-slate-300 overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900 text-[15px]">
                  Nhật Ký Thu Chi Quỹ Đội Bóng
                </h3>
                <p className="text-[13px] text-slate-600">
                  Minh bạch mọi khoản thu quỹ tháng và chi tiêu tiền sân, nước uống.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddExpenseForm(!showAddExpenseForm)}
                className="px-3 py-1.5 rounded-md bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[13px] inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                Ghi Khoản Thu / Chi Mới
              </button>
            </div>

            {/* Inline Add Expense Form with Realtime Field Validation */}
            {showAddExpenseForm && (
              <form
                onSubmit={handleAddExpense}
                className="p-4 bg-sky-50/60 border-b border-sky-200 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-[14px] font-bold text-[#0369a1]">
                    Ghi Chép Giao Dịch Thu / Chi Quỹ
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowAddExpenseForm(false)}
                    className="text-slate-500 hover:text-slate-700 text-[13px] cursor-pointer"
                  >
                    Đóng lại ✕
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                      Loại Giao Dịch
                    </label>
                    <CustomSelect
                      value={newExpType}
                      onChange={(e: any) => setNewExpType(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1] cursor-pointer"
                    >
                      <option value="EXPENSE">Khoản Chi (Tiền Sân, Nước...)</option>
                      <option value="INCOME">Khoản Thu (Đóng Quỹ Tháng, Tài Trợ...)</option>
                    </CustomSelect>
                  </div>
                  <div>
                    <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                      Danh Mục
                    </label>
                    <CustomSelect
                      value={newExpCategory}
                      onChange={(e: any) => setNewExpCategory(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1] cursor-pointer"
                    >
                      <option value="Tiền Thuê Sân">Tiền Thuê Sân</option>
                      <option value="Tiền Nước Uống">Tiền Nước Uống</option>
                      <option value="Thu Quỹ Tháng">Thu Quỹ Tháng</option>
                      <option value="Mua Bóng/Áo">Mua Bóng/Áo</option>
                      <option value="Khác">Khác</option>
                    </CustomSelect>
                  </div>
                  <div>
                    <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                      Số Tiền (VND) *
                    </label>
                    <input
                      type="number"
                      step="10000"
                      min="1000"
                      required
                      value={newExpAmount}
                      onChange={(e) => setNewExpAmount(e.target.value)}
                      className={`w-full px-3 py-1.5 rounded-md border font-mono text-[14px] bg-white focus:outline-none ${
                        expenseAmountError
                          ? "border-rose-400 focus:border-rose-500"
                          : "border-slate-300 focus:border-[#0369a1]"
                      }`}
                    />
                    {expenseAmountError ? (
                      <p className="text-[13px] text-rose-600 font-medium mt-1">
                        {expenseAmountError}
                      </p>
                    ) : (
                      <p className="text-[13px] text-slate-500 mt-1">Tối thiểu 1.000 đ</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                      Ghi Chú Chi Tiết
                    </label>
                    <input
                      type="text"
                      placeholder="Ví dụ: Trận Thứ Sáu tại sân 5B"
                      value={newExpNote}
                      onChange={(e) => setNewExpNote(e.target.value)}
                      className={`w-full px-3 py-1.5 rounded-md border text-[14px] bg-white focus:outline-none ${
                        expenseNoteError
                          ? "border-rose-400 focus:border-rose-500"
                          : "border-slate-300 focus:border-[#0369a1]"
                      }`}
                    />
                    {expenseNoteError ? (
                      <p className="text-[13px] text-rose-600 font-medium mt-1">
                        {expenseNoteError}
                      </p>
                    ) : (
                      <p className="text-[13px] text-slate-500 mt-1">Mô tả lý do thu chi</p>
                    )}
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAddExpenseForm(false)}
                    className="px-3 py-1.5 rounded-md bg-white border border-slate-300 text-slate-700 font-medium text-[13px] cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={!isExpenseValid}
                    className={`px-4 py-1.5 rounded-md font-bold text-[13px] transition-colors ${
                      isExpenseValid
                        ? "bg-[#0369a1] hover:bg-[#075985] text-white cursor-pointer"
                        : "bg-slate-300 text-slate-500 cursor-not-allowed"
                    }`}
                  >
                    Lưu Giao Dịch
                  </button>
                </div>
              </form>
            )}

            {/* Mobile Transaction Cards */}
            <div className="block sm:hidden divide-y divide-slate-100 bg-slate-50 p-2.5 space-y-2">
              {currentClub.expenses.length === 0 ? (
                <p className="p-6 text-center text-slate-500 text-[14px]">
                  Chưa có khoản thu chi nào được ghi chép.
                </p>
              ) : (
                currentClub.expenses.map((e) => (
                  <div
                    key={`mobile-exp-${e.id}`}
                    className="p-3 bg-white rounded-lg border border-slate-200 space-y-1.5 shadow-2xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[14px] text-slate-900">{e.category}</span>
                      <span
                        className={`font-mono font-bold text-[14px] ${
                          e.type === "INCOME" ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {e.type === "INCOME" ? "+" : "-"}
                        {e.amount.toLocaleString("vi-VN")} đ
                      </span>
                    </div>
                    {e.note && (
                      <p className="text-[13px] text-slate-600 line-clamp-2">{e.note}</p>
                    )}
                    <p className="text-[13px] text-slate-400 font-mono">{e.date}</p>
                  </div>
                ))
              )}
            </div>

            {/* Desktop Table View */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-[14px]">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr className="text-left text-slate-700">
                    <th className="p-3 font-bold">Ngày</th>
                    <th className="p-3 font-bold">Danh Mục</th>
                    <th className="p-3 font-bold">Ghi Chú</th>
                    <th className="p-3 font-bold text-right">Số Tiền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {currentClub.expenses.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-slate-500 text-[14px]">
                        Chưa có khoản thu chi nào được ghi chép.
                      </td>
                    </tr>
                  ) : (
                    currentClub.expenses.map((e) => (
                      <tr key={e.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-3 text-slate-600 font-mono">{e.date}</td>
                        <td className="p-3 font-bold text-slate-900">{e.category}</td>
                        <td className="p-3 text-slate-600">{e.note}</td>
                        <td
                          className={`p-3 text-right font-mono font-bold ${
                            e.type === "INCOME" ? "text-emerald-700" : "text-rose-700"
                          }`}
                        >
                          {e.type === "INCOME" ? "+" : "-"}
                          {e.amount.toLocaleString("vi-VN")} đ
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: MATCH SCHEDULE & RSVP (Lịch đá & Điểm danh) */}
      {activeSubTab === "rsvp" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Lịch Thi Đấu Giao Hữu & Điểm Danh Ra Sân
              </h3>
              <p className="text-[13px] text-slate-600">
                Anh em báo điểm danh [Có Mặt], [Vắng], [Đến Trễ] để ban cán sự chủ động quân số.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddMatchForm(!showAddMatchForm)}
              className="px-3.5 py-2 rounded-md bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[14px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Lên Lịch Kèo Đá Mới
            </button>
          </div>

          {/* Inline Add Match Form with Realtime Validations */}
          {showAddMatchForm && (
            <form
              onSubmit={handleAddMatch}
              className="bg-white rounded-lg border border-sky-300 p-4 space-y-3 bg-sky-50/50"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-[15px] font-bold text-[#0369a1] inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4" />
                  Tạo Lịch Trận Đấu Mới Cho CLB
                </h4>
                <button
                  type="button"
                  onClick={() => setShowAddMatchForm(false)}
                  className="text-slate-500 hover:text-slate-700 text-[13px] cursor-pointer"
                >
                  Đóng lại ✕
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-bold text-slate-700 inline-flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#0369a1]" />
                    Kiểm tra ca sân tài khoản đã đặt
                  </span>
                  {loadingMyBookings && (
                    <span className="text-[13px] text-slate-500 inline-flex items-center gap-1">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Đang kiểm tra…
                    </span>
                  )}
                </div>

                {!loadingMyBookings && myBookings.length > 0 ? (
                  <CustomSelect
                    aria-label="Chọn từ ca sân đã đặt"
                    value={selectedBookingId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedBookingId(val);
                      const picked = myBookings.find((b) => String(b.id) === val);
                      if (!picked) return;
                      if (picked.bookingDate) setNewMatchDate(picked.bookingDate);
                      if (picked.timeSlot) setNewMatchTime(picked.timeSlot);
                      const venueTitle = pitchNameMap[Number(picked.pitchId)] || "";
                      const courtLabel = picked.courtName || "";
                      setNewMatchPitch(
                        venueTitle && courtLabel
                          ? `${venueTitle} (${courtLabel})`
                          : venueTitle || courtLabel
                      );
                      const lowerCourt = courtLabel.toLowerCase();
                      if (lowerCourt.includes("11")) setNewMatchFormat("Sân 11");
                      else if (lowerCourt.includes("7")) setNewMatchFormat("Sân 7");
                      else setNewMatchFormat("Sân 5");
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-sky-300 bg-white text-[13px] font-semibold text-slate-800 cursor-pointer"
                  >
                    <option value="">-- Chọn nhanh ca sân đã đặt ({myBookings.length} ca) --</option>
                    {myBookings.map((b) => {
                      const venueTitle = pitchNameMap[Number(b.pitchId)] || "Cụm sân";
                      return (
                        <option key={b.id} value={String(b.id)}>
                          {formatVietnameseMatchDate(b.bookingDate)} • {b.timeSlot} • {venueTitle} ({b.courtName})
                        </option>
                      );
                    })}
                  </CustomSelect>
                ) : !loadingMyBookings ? (
                  <p className="text-[13px] text-slate-500">
                    Tài khoản hiện chưa có ca đặt sân nào. Bạn có thể tự nhập lịch ở bên dưới.
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Đối Thủ Giao Hữu *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ví dụ: FC Brothers, FC IT…"
                    value={newMatchOpponent}
                    onChange={(e) => setNewMatchOpponent(e.target.value)}
                    className={`w-full px-3 py-1.5 rounded-md border text-[14px] bg-white focus:outline-none ${
                      matchOpponentError
                        ? "border-rose-400 focus:border-rose-500"
                        : newMatchOpponent && !matchOpponentError
                        ? "border-emerald-400 focus:border-emerald-500"
                        : "border-slate-300 focus:border-[#0369a1]"
                    }`}
                  />
                  {matchOpponentError ? (
                    <p className="text-[13px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {matchOpponentError}
                    </p>
                  ) : newMatchOpponent ? (
                    <p className="text-[13px] text-emerald-700 mt-1 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      Đối thủ hợp lệ
                    </p>
                  ) : (
                    <p className="text-[13px] text-slate-500 mt-1">Không trùng tên CLB của bạn</p>
                  )}
                </div>

                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Ngày Thi Đấu *
                  </label>
                  <input
                    type="date"
                    required
                    value={newMatchDate}
                    onChange={(e) => setNewMatchDate(e.target.value)}
                    className={`w-full px-3 py-1.5 rounded-md border text-[14px] bg-white focus:outline-none ${
                      matchDateError
                        ? "border-rose-400 focus:border-rose-500"
                        : "border-slate-300 focus:border-[#0369a1]"
                    }`}
                  />
                  {matchDateError && (
                    <p className="text-[13px] text-rose-600 font-medium mt-1">
                      {matchDateError}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Khung Giờ Đá *
                  </label>
                  <input
                    type="text"
                    required
                    value={newMatchTime}
                    onChange={(e) => setNewMatchTime(e.target.value)}
                    className={`w-full px-3 py-1.5 rounded-md border text-[14px] bg-white focus:outline-none ${
                      matchTimeError
                        ? "border-rose-400 focus:border-rose-500"
                        : "border-slate-300 focus:border-[#0369a1]"
                    }`}
                  />
                  {matchTimeError && (
                    <p className="text-[13px] text-rose-600 font-medium mt-1">
                      {matchTimeError}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Thể Thức Sân
                  </label>
                  <CustomSelect
                    value={newMatchFormat}
                    onChange={(e: any) => setNewMatchFormat(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1] cursor-pointer"
                  >
                    <option value="Sân 5">Sân 5 Người</option>
                    <option value="Sân 7">Sân 7 Người</option>
                    <option value="Sân 11">Sân 11 Người</option>
                  </CustomSelect>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Địa Điểm Sân Bóng
                  </label>
                  <input
                    type="text"
                    placeholder="Để trống sẽ lấy Sân Nhà của CLB"
                    value={newMatchPitch}
                    onChange={(e) => setNewMatchPitch(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1]"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Ghi Chú Kèo Đấu
                  </label>
                  <input
                    type="text"
                    value={newMatchNote}
                    onChange={(e) => setNewMatchNote(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1 border-t border-sky-100">
                <button
                  type="button"
                  onClick={() => setShowAddMatchForm(false)}
                  className="px-3 py-1.5 rounded-md bg-white border border-slate-300 text-slate-700 font-medium text-[13px] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={!isMatchValid}
                  className={`px-4 py-1.5 rounded-md font-bold text-[13px] transition-colors ${
                    isMatchValid
                      ? "bg-[#0369a1] hover:bg-[#075985] text-white cursor-pointer"
                      : "bg-slate-300 text-slate-500 cursor-not-allowed"
                  }`}
                >
                  Lưu Kèo Đấu
                </button>
              </div>
            </form>
          )}

          {/* Matches List */}
          {currentClub.matches.length === 0 ? (
            <div className="bg-white rounded-lg border border-slate-300 p-8 text-center space-y-2">
              <p className="text-[15px] font-bold text-slate-800">
                CLB chưa có lịch thi đấu giao lưu nào sắp tới.
              </p>
              <p className="text-[13px] text-slate-600">
                {user?.role === "OWNER"
                  ? "Bấm nút \"Lên Lịch Kèo Đá Mới\" để tạo lịch thi đấu và điểm danh cho CLB."
                  : "Bấm nút \"Lên Lịch Kèo Đá Mới\" hoặc \"Rủ Kèo Cho CLB\" để kết nối đối thủ trên Chợ Kèo."}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {currentClub.matches.map((m) => {
                // Calculate RSVP totals
                let attending = 0;
                let absent = 0;
                let late = 0;
                currentClub.roster.forEach((p) => {
                  const st = m.rsvps[p.id] || "ATTENDING";
                  if (st === "ATTENDING") attending++;
                  else if (st === "ABSENT") absent++;
                  else if (st === "LATE") late++;
                });

                return (
                  <div
                    key={m.id}
                    className="bg-white rounded-lg border border-slate-300 p-5 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded bg-sky-100 text-[#0369a1] font-bold text-[13px]">
                            {m.format}
                          </span>
                          <h4 className="text-lg font-bold text-slate-900">
                            {currentClub.name}{" "}
                            <span className="text-slate-400 font-normal">vs</span> {m.opponent}
                          </h4>
                        </div>
                        <p className="text-[14px] text-slate-600 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            {formatVietnameseMatchDate(m.date)}
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            {m.timeSlot}
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            {m.pitchName}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const shareText = `⚽ KÈO ĐẤU CLB ${currentClub.name} vs ${m.opponent}\n📅 Thời gian: ${formatVietnameseMatchDate(m.date)} (${m.timeSlot})\n📍 Địa điểm: ${m.pitchName}\n📝 Ghi chú: ${m.note}\nAnh em vào Turfzone điểm danh nhé!`;
                            handleCopy(shareText, "thông báo rủ Zalo");
                          }}
                          className="px-3 py-1.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold text-[13px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Gửi Nhóm Zalo
                        </button>
                      </div>
                    </div>

                    {/* RSVP Stat Bar */}
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-4 text-[14px]">
                        <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" />
                          {attending} Có Mặt
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-bold text-amber-700">
                          <Clock className="w-4 h-4" />
                          {late} Đến Trễ
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-bold text-rose-700">
                          <XCircle className="w-4 h-4" />
                          {absent} Vắng Mặt
                        </span>
                      </div>
                      <p className="text-[13px] font-semibold text-slate-600">
                        {attending >= (m.format === "Sân 5" ? 6 : 9)
                          ? "✓ Đã đủ quân số ra sân!"
                          : "⚠️ Chưa đủ quân số, cần thêm anh em!"}
                      </p>
                    </div>

                    {/* Member RSVP Status List */}
                    <div className="space-y-2">
                      <p className="text-[13px] font-semibold text-slate-700">
                        Danh Sách Điểm Danh Từng Cầu Thủ:
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {currentClub.roster.map((p) => {
                          const currentStatus = m.rsvps[p.id] || "ATTENDING";
                          return (
                            <div
                              key={p.id}
                              className="p-2.5 rounded-md border border-slate-200 bg-white flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-[14px] text-slate-900 truncate">
                                  #{p.jerseyNumber} {p.name}
                                </p>
                                <p className="text-[13px] text-slate-500">{p.position}</p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleSetRsvp(m.id, p.id, "ATTENDING")}
                                  title="Đi được"
                                  className={`px-2 py-1 rounded text-[13px] font-bold cursor-pointer border ${
                                    currentStatus === "ATTENDING"
                                      ? "bg-emerald-600 text-white border-emerald-600"
                                      : "bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200"
                                  }`}
                                >
                                  Đi
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSetRsvp(m.id, p.id, "LATE")}
                                  title="Đến trễ 15p"
                                  className={`px-2 py-1 rounded text-[13px] font-bold cursor-pointer border ${
                                    currentStatus === "LATE"
                                      ? "bg-amber-500 text-white border-amber-500"
                                      : "bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200"
                                  }`}
                                >
                                  Trễ
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSetRsvp(m.id, p.id, "ABSENT")}
                                  title="Vắng mặt"
                                  className={`px-2 py-1 rounded text-[13px] font-bold cursor-pointer border ${
                                    currentStatus === "ABSENT"
                                      ? "bg-rose-600 text-white border-rose-600"
                                      : "bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200"
                                  }`}
                                >
                                  Bận
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 5: SPONSORS & BRAND PARTNERSHIPS (Nhà Tài Trợ & Quyền Lợi Thương Hiệu) */}
      {activeSubTab === "sponsors" && (
        <div className="space-y-4">
          {/* Toast Notification */}
          {sponsorToast && (
            <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-lg text-emerald-800 text-[14px] font-bold flex items-center justify-between animate-fade-in shadow-xs">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                {sponsorToast}
              </span>
              <button
                type="button"
                onClick={() => setSponsorToast("")}
                className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
              >
                <XCircle className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* 4 KPI CARDS */}
          {(() => {
            const list = currentClub.sponsors || [];
            const totalVal = list.reduce((acc, s) => acc + (s.amount || 0), 0);
            const cashCount = list.filter((s) => s.amount > 0).length;
            const inKindCount = list.filter((s) => s.tier === "Hiện Vật" || s.amount === 0).length;
            const disbursedVal = list.filter((s) => s.disbursedToFund).reduce((acc, s) => acc + (s.amount || 0), 0);
            const matchCount = currentClub.matches.length + myMatches.length;

            return (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white rounded-lg border border-slate-300 p-4 space-y-1">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-[13px] font-semibold">Tổng Giá Trị Tài Trợ</span>
                    <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                  </div>
                  <p className="text-xl font-bold text-slate-900">
                    {totalVal.toLocaleString("vi-VN")} đ
                  </p>
                  <p className="text-[13px] text-slate-500 truncate">
                    {cashCount} tiền mặt • {inKindCount} hiện vật
                  </p>
                </div>

                <div className="bg-white rounded-lg border border-slate-300 p-4 space-y-1">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-[13px] font-semibold">Đang Đồng Hành</span>
                    <Handshake className="w-4 h-4 text-[#0369a1] shrink-0" />
                  </div>
                  <p className="text-xl font-bold text-slate-900">
                    {list.length} đối tác
                  </p>
                  <p className="text-[13px] text-slate-500 truncate">
                    Quảng bá trên áo & MXH
                  </p>
                </div>

                <div className="bg-white rounded-lg border border-slate-300 p-4 space-y-1">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-[13px] font-semibold">Trận Thi Đấu Mang Áo</span>
                    <Shirt className="w-4 h-4 text-emerald-600 shrink-0" />
                  </div>
                  <p className="text-xl font-bold text-slate-900">
                    {matchCount} trận đấu
                  </p>
                  <p className="text-[13px] text-slate-500 truncate">
                    Độ phủ truyền thông cao
                  </p>
                </div>

                <div className="bg-white rounded-lg border border-slate-300 p-4 space-y-1">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-[13px] font-semibold">Đã Nhập Vào Quỹ Đội</span>
                    <DollarSign className="w-4 h-4 text-emerald-600 shrink-0" />
                  </div>
                  <p className="text-xl font-bold text-emerald-700">
                    {disbursedVal.toLocaleString("vi-VN")} đ
                  </p>
                  <p className="text-[13px] text-slate-500 truncate">
                    Chi trả tiền sân & nước
                  </p>
                </div>
              </div>
            );
          })()}

          {/* ACTION BUTTONS BAR */}
          <div className="bg-white rounded-lg border border-slate-300 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 text-[15px]">
                Danh Mục Nhà Tài Trợ & Quyền Lợi Thương Hiệu
              </h3>
              <p className="text-[13px] text-slate-600">
                Ghi nhận các gói tài trợ, vị trí in logo trên áo đấu và minh bạch giải ngân vào quỹ đội.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyZaloSponsorReport}
                className="px-3.5 py-2 rounded-md bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-bold text-[13px] inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                title="Sao chép báo cáo chi tiết quyền lợi nhà tài trợ gửi vào nhóm Zalo"
              >
                <Share2 className="w-4 h-4 text-[#0369a1]" />
                Xuất Báo Cáo Zalo
              </button>

              <button
                type="button"
                onClick={() => {
                  if (showAddSponsorForm) handleResetSponsorForm();
                  else handleOpenAddSponsor();
                }}
                className="px-4 py-2 rounded-md bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[13px] inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                {showAddSponsorForm ? (
                  <>
                    <XCircle className="w-4 h-4" /> Đóng Biểu Mẫu
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" /> Thêm Nhà Tài Trợ
                  </>
                )}
              </button>
            </div>
          </div>

          {/* INLINE FORM: ADD / EDIT SPONSOR (100% INLINE - NO POPUP) */}
          {showAddSponsorForm && (
            <form
              onSubmit={handleSaveSponsor}
              className="bg-slate-50 border-2 border-sky-200 rounded-lg p-5 space-y-4 animate-fade-in"
            >
              <div className="flex items-center justify-between pb-3 border-b border-sky-200">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-md bg-sky-100 text-[#0369a1] flex items-center justify-center">
                    <Handshake className="w-4 h-4" />
                  </div>
                  <h4 className="font-bold text-slate-900 text-[15px]">
                    {editingSponsorId
                      ? "Chỉnh Sửa Thông Tin Đối Tác Tài Trợ"
                      : "Thêm Mới Đối Tác / Nhà Tài Trợ Đồng Hành"}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={handleResetSponsorForm}
                  className="text-slate-500 hover:text-slate-800 text-[13px] font-semibold cursor-pointer"
                >
                  Đóng
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {/* Brand Name */}
                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Tên Thương Hiệu / Nhà Tài Trợ <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ví dụ: Phủi Sport Store, Nha Khoa Smile…"
                    value={sponsorName}
                    onChange={(e) => setSponsorName(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1]"
                  />
                </div>

                {/* Representative */}
                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Người Đại Diện / Liên Hệ
                  </label>
                  <input
                    type="text"
                    placeholder="Ví dụ: Anh Tuấn (Chủ Shop)"
                    value={sponsorRep}
                    onChange={(e) => setSponsorRep(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1]"
                  />
                </div>

                {/* Phone / Zalo */}
                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Số Điện Thoại / Zalo Đối Tác
                  </label>
                  <input
                    type="text"
                    placeholder="Ví dụ: 0905888999"
                    value={sponsorPhone}
                    onChange={(e) => setSponsorPhone(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1]"
                  />
                </div>

                {/* Tier */}
                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Hạng Tài Trợ
                  </label>
                  <CustomSelect
                    value={sponsorTier}
                    onChange={(e: any) => setSponsorTier(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1] cursor-pointer"
                  >
                    <option value="Kim Cương">💎 Kim Cương (Tài trợ chính độc quyền)</option>
                    <option value="Vàng">🥇 Vàng (Tài trợ lớn mùa giải)</option>
                    <option value="Bạc">🥈 Bạc (Tài trợ đồng hành)</option>
                    <option value="Đồng Hành">🤝 Đồng Hành (Tài trợ sự kiện/trận)</option>
                    <option value="Hiện Vật">🎁 Hiện Vật (Áo đấu, bóng, nước uống)</option>
                  </CustomSelect>
                </div>

                {/* Amount */}
                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Số Tiền Tài Trợ (VNĐ)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="100000"
                    disabled={sponsorTier === "Hiện Vật"}
                    placeholder="Nhập 0 nếu tài trợ 100% hiện vật"
                    value={sponsorTier === "Hiện Vật" ? 0 : sponsorAmount}
                    onChange={(e) => setSponsorAmount(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1] disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>

                {/* Logo Placement */}
                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Vị Trí In Logo Thương Hiệu
                  </label>
                  <CustomSelect
                    value={sponsorPlacement}
                    onChange={(e: any) => setSponsorPlacement(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1] cursor-pointer"
                  >
                    <option value="Ngực Áo Chính">Ngực Áo Chính (Vị trí đắc địa nhất)</option>
                    <option value="Lưng Áo">Lưng Áo (Phía trên số áo)</option>
                    <option value="Tay Áo">Tay Áo (Bên trái / phải)</option>
                    <option value="Quần Đấu">Ống Quần Đấu</option>
                    <option value="Banner Sân & Nước Uống">Banner Sân & Thùng Nước</option>
                  </CustomSelect>
                </div>

                {/* In-kind Notes */}
                <div className="md:col-span-2 lg:col-span-1">
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Hiện Vật Đi Kèm (Nếu Có)
                  </label>
                  <input
                    type="text"
                    placeholder="Ví dụ: 15 bộ quần áo + 3 quả bóng Molten…"
                    value={sponsorInKind}
                    onChange={(e) => setSponsorInKind(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1]"
                  />
                </div>

                {/* Contract Duration */}
                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Thời Hạn Hợp Đồng
                  </label>
                  <input
                    type="text"
                    placeholder="Ví dụ: Mùa Giải 2026, 6 Tháng…"
                    value={sponsorPeriod}
                    onChange={(e) => setSponsorPeriod(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1]"
                  />
                </div>

                {/* Rights summary */}
                <div className="md:col-span-2 lg:col-span-1">
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Cam Kết Quyền Lợi & Truyền Thông
                  </label>
                  <input
                    type="text"
                    placeholder="Ví dụ: In logo áo, chụp ảnh cùng banner trước trận…"
                    value={sponsorRights}
                    onChange={(e) => setSponsorRights(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 bg-white text-[14px] focus:outline-none focus:border-[#0369a1]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-sky-200">
                <button
                  type="button"
                  onClick={handleResetSponsorForm}
                  className="px-3.5 py-1.5 rounded-md bg-white border border-slate-300 text-slate-700 font-medium text-[13px] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={!sponsorName.trim()}
                  className={`px-4 py-1.5 rounded-md font-bold text-[13px] transition-colors cursor-pointer ${
                    sponsorName.trim()
                      ? "bg-[#0369a1] hover:bg-[#075985] text-white"
                      : "bg-slate-300 text-slate-500 cursor-not-allowed"
                  }`}
                >
                  {editingSponsorId ? "Lưu Cập Nhật" : "Xác Nhận Thêm Nhà Tài Trợ"}
                </button>
              </div>
            </form>
          )}

          {/* SPONSORS DIRECTORY LIST */}
          {(currentClub.sponsors || []).length === 0 ? (
            <div className="bg-white rounded-lg border border-slate-300 p-8 text-center space-y-2">
              <p className="text-[15px] font-bold text-slate-800">
                CLB chưa có nhà tài trợ nào được ghi nhận.
              </p>
              <p className="text-[13px] text-slate-600">
                Bấm nút "Thêm Nhà Tài Trợ" để bắt đầu kết nối với các cửa hàng thể thao, nha khoa, quán cà phê địa phương.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {(currentClub.sponsors || []).map((sp) => {
                const tierClass =
                  sp.tier === "Kim Cương"
                    ? "bg-sky-100 text-sky-800 border-sky-300"
                    : sp.tier === "Vàng"
                    ? "bg-amber-100 text-amber-800 border-amber-300"
                    : sp.tier === "Bạc"
                    ? "bg-slate-100 text-slate-800 border-slate-300"
                    : sp.tier === "Hiện Vật"
                    ? "bg-purple-100 text-purple-800 border-purple-300"
                    : "bg-emerald-100 text-emerald-800 border-emerald-300";

                return (
                  <div
                    key={sp.id}
                    className="bg-white rounded-lg border border-slate-300 p-4 space-y-3 flex flex-col justify-between hover:border-slate-400 transition-colors shadow-xs"
                  >
                    <div className="space-y-2.5">
                      {/* Header with Badges */}
                      <div className="flex items-start justify-between gap-2">
                        <span className={`px-2 py-0.5 rounded text-[13px] font-bold border ${tierClass}`}>
                          {sp.tier === "Kim Cương" ? "💎 Kim Cương" : sp.tier === "Vàng" ? "🥇 Vàng" : sp.tier === "Bạc" ? "🥈 Bạc" : sp.tier === "Hiện Vật" ? "🎁 Hiện Vật" : "🤝 Đồng Hành"}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[13px] font-semibold bg-sky-50 text-[#0369a1] border border-sky-200">
                          {sp.logoPlacement}
                        </span>
                      </div>

                      {/* Brand & Representative Info */}
                      <div>
                        <h4 className="font-bold text-slate-900 text-base leading-snug">
                          {sp.name}
                        </h4>
                        <p className="text-[13px] text-slate-600 mt-0.5 flex items-center gap-1.5">
                          <span>{sp.representative}</span>
                          {sp.phone && (
                            <>
                              <span>•</span>
                              <span className="font-mono text-slate-700">{sp.phone}</span>
                            </>
                          )}
                        </p>
                      </div>

                      {/* Value / In-kind info */}
                      <div className="p-2.5 rounded-md bg-slate-50 border border-slate-200 space-y-1">
                        <div className="flex items-center justify-between text-[13px]">
                          <span className="text-slate-600 font-medium">Giá trị tài trợ:</span>
                          <span className="font-bold text-slate-900 font-mono">
                            {sp.amount > 0 ? `${sp.amount.toLocaleString("vi-VN")} đ` : "Hiện vật"}
                          </span>
                        </div>
                        {sp.inKindNote && (
                          <p className="text-[13px] text-slate-700 pt-1 border-t border-slate-200">
                            🎁 {sp.inKindNote}
                          </p>
                        )}
                        <div className="text-[13px] text-slate-500 pt-1 border-t border-slate-200">
                          ⏱️ Thời hạn: {sp.contractPeriod}
                        </div>
                      </div>

                      {/* Rights delivered */}
                      <div className="text-[13px] text-slate-700">
                        <p className="font-semibold text-slate-800">Cam kết quyền lợi:</p>
                        <p className="text-slate-600 mt-0.5 line-clamp-2">
                          {sp.rightsSummary}
                        </p>
                      </div>
                    </div>

                    {/* Action buttons & Treasury status */}
                    <div className="pt-3 border-t border-slate-200 space-y-2">
                      {sp.amount > 0 && (
                        <div className="flex items-center justify-between text-[13px]">
                          <span className="text-slate-600 font-medium">Quỹ đội:</span>
                          {sp.disbursedToFund ? (
                            <span className="inline-flex items-center gap-1 font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Đã nhập vào quỹ
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleDisburseToTreasury(sp)}
                              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[13px] inline-flex items-center gap-1 transition-colors cursor-pointer shadow-xs"
                              title="Cộng số tiền tài trợ này trực tiếp vào Quỹ Đội"
                            >
                              <DollarSign className="w-3.5 h-3.5" /> Nhập Vào Quỹ Đội
                            </button>
                          )}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-1 pt-1">
                        {sp.phone ? (
                          <a
                            href={`https://zalo.me/${sp.phone.replace(/\s/g, "")}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-100 text-slate-700 text-[13px] font-semibold inline-flex items-center gap-1 transition-colors"
                          >
                            <Phone className="w-3 h-3 text-[#0369a1]" /> Nhắn Zalo
                          </a>
                        ) : (
                          <div />
                        )}

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEditSponsor(sp)}
                            className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-100 text-slate-700 text-[13px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            title="Chỉnh sửa thông tin"
                          >
                            <Edit3 className="w-3 h-3 text-slate-600" /> Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSponsor(sp.id)}
                            className="px-2 py-1 rounded border border-slate-300 hover:bg-rose-50 text-rose-600 text-[13px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            title="Xóa đối tác"
                          >
                            <Trash2 className="w-3 h-3 text-rose-600" /> Xóa
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 4: TOURNAMENTS & OFFICIAL BRACKETS (Giải đấu & Thành tích) */}
      {activeSubTab === "tournament" && (
        <div className="space-y-4">
          <div className="bg-white rounded-lg border border-slate-300 overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 text-[15px]">
                Đội Bóng Đã Đăng Ký Giải Đấu Chính Thức ({myTeams.length})
              </h3>
              <p className="text-[13px] text-slate-600">
                Các giải đấu trên hệ thống Turfzone bạn đã đăng ký theo số điện thoại tài khoản.
              </p>
            </div>

            {loading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-slate-600 text-[14px]">
                <Loader2 className="w-5 h-5 animate-spin text-[#0369a1]" /> Đang tải thông tin giải đấu…
              </div>
            ) : myTeams.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-[15px] font-bold text-slate-800">
                  Bạn chưa đăng ký đội bóng nào trong các giải đấu chính thức.
                </p>
                <p className="text-[14px] text-slate-600">
                  Khi đăng ký tham gia giải đấu, nhánh đấu và lịch đấu sẽ tự động đồng bộ tại đây.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.("tournaments")}
                  className="px-4 py-2 rounded-md bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[14px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  Xem Danh Sách Giải Đấu <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <>
                {/* Mobile Registered Tournament Cards */}
                <div className="block sm:hidden divide-y divide-slate-100 bg-slate-50 p-2.5 space-y-2">
                  {myTeams.map((z, i) => (
                    <div
                      key={`mobile-team-${z.tournament?.id}-${i}`}
                      className="p-3 bg-white rounded-lg border border-slate-200 space-y-2 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 text-[15px] truncate">{z.teamName}</p>
                          <p className="text-[13px] text-slate-600 truncate">{z.tournament?.title || "—"}</p>
                        </div>
                        <span className="px-2.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-[13px] shrink-0">
                          {z.registrationStatus === "CONFIRMED"
                            ? "Đã xác nhận"
                            : z.registrationStatus === "PENDING_PAYMENT"
                            ? "Chờ cọc"
                            : z.registrationStatus || "—"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[13px] pt-1.5 border-t border-slate-100">
                        <span className="text-slate-600">
                          Quân số: <strong>{z.memberCount ?? "—"} người</strong>
                        </span>
                        <span className="font-mono text-emerald-700 font-bold">
                          {z.record && z.record !== "0-0-0"
                            ? `${z.record} • Thắng ${z.winRate ?? 0}%`
                            : "Đội mới"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table View */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-[14px]">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr className="text-left text-slate-700">
                        <th className="p-3 font-bold">Tên Đội</th>
                        <th className="p-3 font-bold">Giải Đấu</th>
                        <th className="p-3 font-bold">Quân Số</th>
                        <th className="p-3 font-bold">Phong Độ</th>
                        <th className="p-3 font-bold">Trạng Thái</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {myTeams.map((z, i) => (
                        <tr key={`${z.tournament?.id}-${i}`} className="hover:bg-slate-50">
                          <td className="p-3 font-bold text-slate-900">{z.teamName}</td>
                          <td className="p-3 text-slate-600">{z.tournament?.title || "—"}</td>
                          <td className="p-3 font-mono">{z.memberCount ?? "—"} người</td>
                          <td className="p-3 font-mono text-emerald-700 font-bold">
                            {z.record && z.record !== "0-0-0"
                              ? `${z.record} • Thắng ${z.winRate ?? 0}%`
                              : "Đội mới"}
                          </td>
                          <td className="p-3">
                            <span className="px-2.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-[13px]">
                              {z.registrationStatus === "CONFIRMED"
                                ? "Đã xác nhận"
                                : z.registrationStatus === "PENDING_PAYMENT"
                                ? "Chờ xác nhận cọc"
                                : z.registrationStatus || "—"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Matches from registered tournaments */}
          {myMatches.length > 0 && (
            <div className="bg-white rounded-lg border border-slate-300 overflow-hidden">
              <div className="p-4 bg-slate-50 border-b border-slate-200">
                <h3 className="font-bold text-slate-900 text-[15px]">
                  Lịch Thi Đấu Nhánh Đấu Giải ({myMatches.length} Trận)
                </h3>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:gap-px bg-slate-200">
                {myMatches.map((m) => (
                  <div
                    key={m.id}
                    className="p-4 bg-white flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 text-[15px] truncate">
                        {m.myTeam} <span className="text-slate-400 font-normal">vs</span> {m.opponent}
                      </p>
                      <p className="text-[13px] text-slate-600 mt-0.5 truncate">
                        {m.round} • {m.date} {m.time !== "—" ? `• ${m.time}` : ""} • {m.pitch}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono font-bold text-slate-900 text-[15px]">{m.score}</p>
                      <p
                        className={`text-[13px] font-bold ${
                          m.status === "DONE" ? "text-emerald-700" : "text-amber-700"
                        }`}
                      >
                        {m.status === "DONE" ? "Đã kết thúc" : "Sắp diễn ra"}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    

      {/* 6. TAB PHÒNG CHAT CLB */}
      {activeSubTab === "chat" && currentClub && (
        <div className="bg-white rounded-lg border border-slate-300 p-4 sm:p-6 space-y-4 animate-fade-in shadow-xs">
          <div className="flex items-center gap-3 pb-3 border-b border-slate-200">
            <div className="w-10 h-10 rounded-xl bg-sky-50 text-[#0369a1] flex items-center justify-center border border-sky-200 shrink-0">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm">
                Phòng Chat Nội Bộ: <span className="text-[#0369a1]">{currentClub.name}</span>
              </h3>
              <p className="text-[13px] text-slate-500">
                Kênh thảo luận riêng của các thành viên trong CLB điểm danh, chiến thuật và thông báo
              </p>
            </div>
          </div>

          <CommunityChat
            user={user}
            channel={`club_${currentClub.id || currentClub.name.replace(/\s+/g, '_')}`}
            channelName={`CLB ${currentClub.name}`}
            channelDesc={`Phòng chat nội bộ câu lạc bộ ${currentClub.name}`}
          />
        </div>
      )}
</div>
  );
}
