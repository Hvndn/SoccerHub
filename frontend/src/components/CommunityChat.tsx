"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MessageCircle, Send, Loader2, Users, Search, ArrowLeft, UserPlus,
  Reply, Pin, Trash2, X, Bookmark, Smile, Paperclip, Image, FileText, Check, Eye,
  Lock, Globe, MapPin, Pencil, ExternalLink,
} from "lucide-react";
import { apiRequest, API_BASE_URL, ensureLoggedIn } from "@/lib/api";
import { toastErr, toastOk } from "@/lib/toast";
import PageSpinner from "./PageSpinner";
import { useChatPushNotification } from "@/lib/pushNotify";
import { uploadChatFile } from "@/lib/groupChat";
import { useSiteConfig } from "@/components/SiteConfigContext";
import CustomSelect from "@/components/CustomSelect";
import { getEloRankInfo } from "@/lib/eloUtils";

interface ChatMessage {
  id: number;
  senderName: string;
  senderEmail: string;
  senderRole: string;
  recipientEmail?: string;
  recipientName?: string;
  channel?: string;
  replyToId?: number | null;
  pinned?: boolean;
  pitchId?: number | null;
  pitchName?: string | null;
  pitchOwnerEmail?: string | null;
  visibility?: "PUBLIC" | "PRIVATE" | string | null;
  content: string;
  createdAt: string;
  // New fields
  fileUrl?: string | null;
  fileType?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
  locationName?: string | null;
  locationLat?: number | null;
  locationLng?: number | null;
  editedAt?: string | null;
  readAt?: string | null;
  reactions?: ReactionSummary[];
}

interface ReactionSummary {
  emoji: string;
  count: number;
  users: string[];
  meReacted: boolean;
}

interface Conversation {
  partnerEmail: string;
  partnerName: string;
  lastMessage: string;
  lastTime: string;
  isMine: boolean;
}

interface UserInfo {
  name: string;
  fullName?: string;
  email: string;
  role: string;
  avatar?: string;
  position?: string;
  level?: string;
  area?: string;
  eloRating?: number;
  currentClub?: string;
  favoriteSport?: string;
  dominantFoot?: string;
  jerseyNumber?: string;
}

/** Vòng xoay trong ô chat tối thiểu 500ms để không nháy khi dữ liệu về nhanh. */
const MIN_SPINNER_MS = 500;

const ROLE_LABEL: Record<string, string> = {
  ADMIN: "Quản Trị",
  ORGANIZER: "Ban Tổ Chức",
  OWNER: "Chủ Sân",
  PLAYER: "Cầu Thủ",
};

const ROLE_COLOR: Record<string, string> = {
  ADMIN: "text-rose-600",
  ORGANIZER: "text-amber-700",
  OWNER: "text-sky-700",
  PLAYER: "text-[#0b4f6c]",
};

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    if (isToday) return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
    return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export default function CommunityChat({
  user,
  initialMode = "public",
  initialPartner,
  channel = "general",
  channelName = "Phòng Chat Chung",
  channelDesc = "Kênh chung của cộng đồng Turfzone",
  hideModeTabs = false,
}: {
  user?: any;
  initialMode?: "public" | "dm";
  initialPartner?: { partnerEmail: string; partnerName: string };
  channel?: string;
  channelName?: string;
  channelDesc?: string;
  hideModeTabs?: boolean;
}) {
  const { config: siteConfig } = useSiteConfig();
  const canChat = user?.role !== "PLAYER" || siteConfig.roles.PLAYER.canChat;
  const [mode, setMode] = useState<"public" | "dm">(initialMode);
  const myEmail = (user?.email || "").toLowerCase();

  // ---- Public chat state ----
  const [pubMessages, setPubMessages] = useState<ChatMessage[]>([]);
  const [pubInput, setPubInput] = useState("");
  const [pubSending, setPubSending] = useState(false);
  const [pubLoading, setPubLoading] = useState(true);
  const [pubError, setPubError] = useState<string | null>(null);
  const pubBottomRef = useRef<HTMLDivElement>(null);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const isPitchChannel = channel === "tinh-trang-san" || channel === "khieu-nai";
  const [pitchOptions, setPitchOptions] = useState<Array<{ id: number; name: string; area?: string }>>([]);
  const [selectedPitchId, setSelectedPitchId] = useState<string>("");
  const [visibility, setVisibility] = useState<"PUBLIC" | "PRIVATE">("PUBLIC");
  const [viewingProfile, setViewingProfile] = useState<UserInfo | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  // Chỉnh sửa tin nhắn inline
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingText, setEditingText] = useState("");
  const [editingSaving, setEditingSaving] = useState(false);

  // Đính kèm hình ảnh / tệp & vị trí
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingFile, setPendingFile] = useState<{
    fileUrl: string;
    fileType: string;
    fileName: string;
    fileSize: number;
  } | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [showLocationBox, setShowLocationBox] = useState(false);
  const [locLabel, setLocLabel] = useState("");
  const [locLoading, setLocLoading] = useState(false);
  const [pendingLocation, setPendingLocation] = useState<{
    name: string;
    lat?: number | null;
    lng?: number | null;
  } | null>(null);

  const openMemberProfile = useCallback(async (email?: string, fallback?: Partial<UserInfo>) => {
    if (!email) return;
    if (viewingProfile?.email?.toLowerCase() === email.toLowerCase()) {
      setViewingProfile(null);
      return;
    }
    setProfileLoading(true);
    try {
      const data = await apiRequest<UserInfo>(
        `/api/v1/chat/users/profile?email=${encodeURIComponent(email)}`
      );
      setViewingProfile(data);
    } catch {
      if (fallback) {
        setViewingProfile({
          name: fallback.name || email,
          email,
          role: fallback.role || "PLAYER",
          ...fallback,
        });
      } else {
        toastErr("Không tải được hồ sơ thành viên.");
      }
    } finally {
      setProfileLoading(false);
    }
  }, [viewingProfile?.email]);

  useEffect(() => {
    setSelectedPitchId("");
    setVisibility("PUBLIC");
  }, [channel]);

  useEffect(() => {
    if (!isPitchChannel || pitchOptions.length > 0) return;
    apiRequest<any[]>("/api/v1/pitches")
      .then((list) => {
        if (!Array.isArray(list)) return;
        setPitchOptions(
          list
            .filter((p) => p && p.id && p.name)
            .map((p) => ({ id: Number(p.id), name: String(p.name), area: p.area ? String(p.area) : undefined }))
        );
      })
      .catch(() => {});
  }, [isPitchChannel, pitchOptions.length]);

  // Bật thông báo khi có tin mới và người dùng đang ở tab khác
  useChatPushNotification(mode === "public" && !!user, pubMessages, myEmail);

  // ---- DM state ----
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activePartner, setActivePartner] = useState<Conversation | null>(
    initialPartner
      ? { partnerEmail: initialPartner.partnerEmail, partnerName: initialPartner.partnerName, lastMessage: "", lastTime: "", isMine: false }
      : null
  );
  const [dmMessages, setDmMessages] = useState<ChatMessage[]>([]);
  const [dmInput, setDmInput] = useState("");
  const [dmSending, setDmSending] = useState(false);
  const [dmLoading, setDmLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<UserInfo[]>([]);
  const [searching, setSearching] = useState(false);
  const [showNewChat, setShowNewChat] = useState(false);
  const dmBottomRef = useRef<HTMLDivElement>(null);

  // ---- Fetch public messages ----
  const pubLoadingStart = useRef<number>(0);
  const fetchPublic = useCallback(async (silent = false) => {
    try {
      const data = await apiRequest<ChatMessage[]>(
        `/api/v1/chat/messages?channel=${encodeURIComponent(channel)}`
      );
      setPubMessages(Array.isArray(data) ? data : []);
      setPubError(null);
    } catch (e: any) {
      if (!silent) setPubError(e?.message || "Không tải được tin nhắn.");
    } finally {
      // Giữ vòng xoay tối thiểu 500ms để không nháy/flicker khi dữ liệu về quá nhanh
      if (silent) {
        setPubLoading(false);
      } else {
        const elapsed = Date.now() - pubLoadingStart.current;
        const remaining = Math.max(0, MIN_SPINNER_MS - elapsed);
        window.setTimeout(() => setPubLoading(false), remaining);
      }
    }
  }, [channel]);

  useEffect(() => {
    if (mode !== "public") return;
    pubLoadingStart.current = Date.now();
    setPubLoading(true);
    setReplyTo(null);
    fetchPublic();
    const timer = window.setInterval(() => fetchPublic(true), 4000);
    return () => window.clearInterval(timer);
  }, [mode, fetchPublic]);

  useEffect(() => {
    if (mode === "public" && pubBottomRef.current) {
      pubBottomRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [pubMessages.length, mode]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!ensureLoggedIn("gửi hình ảnh")) return;
    setUploadingFile(true);
    try {
      const uploaded = await uploadChatFile(file);
      setPendingFile(uploaded);
    } catch (err: any) {
      toastErr(err?.message || "Không tải lên được tệp.");
    } finally {
      setUploadingFile(false);
    }
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      toastErr("Trình duyệt không hỗ trợ định vị GPS.");
      return;
    }
    setLocLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPendingLocation({
          name: locLabel.trim() || "Vị trí hiện tại",
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setShowLocationBox(false);
        setLocLoading(false);
      },
      () => {
        setLocLoading(false);
        toastErr("Không lấy được vị trí GPS. Bạn có thể nhập tên địa điểm thủ công.");
      },
      { timeout: 8000 }
    );
  };

  const handleSaveManualLocation = () => {
    const label = locLabel.trim();
    if (!label) {
      toastErr("Vui lòng nhập tên địa điểm hoặc bấm Lấy vị trí GPS.");
      return;
    }
    setPendingLocation({ name: label, lat: null, lng: null });
    setShowLocationBox(false);
    setLocLabel("");
  };

  const handlePubSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = pubInput.trim();
    if (!text && !pendingFile && !pendingLocation) return;
    if (!ensureLoggedIn("gửi tin nhắn")) return;

    const effectiveVisibility: "PUBLIC" | "PRIVATE" =
      replyTo?.visibility === "PRIVATE" ? "PRIVATE" : visibility;
    const effectivePitchId =
      replyTo?.visibility === "PRIVATE" && replyTo.pitchId
        ? replyTo.pitchId
        : selectedPitchId
        ? Number(selectedPitchId)
        : null;

    if (effectiveVisibility === "PRIVATE" && !effectivePitchId) {
      toastErr("Vui lòng chọn sân cụ thể để gửi tin riêng tư cho chủ sân.");
      return;
    }

    setPubSending(true);
    try {
      await apiRequest("/api/v1/chat/messages", {
        method: "POST",
        body: JSON.stringify({
          content: text,
          channel,
          replyToId: replyTo ? replyTo.id : null,
          pitchId: effectivePitchId,
          visibility: isPitchChannel || effectiveVisibility === "PRIVATE" ? effectiveVisibility : "PUBLIC",
          fileUrl: pendingFile?.fileUrl ?? null,
          fileType: pendingFile?.fileType ?? null,
          fileName: pendingFile?.fileName ?? null,
          fileSize: pendingFile?.fileSize ?? null,
          locationName: pendingLocation?.name ?? null,
          locationLat: pendingLocation?.lat ?? null,
          locationLng: pendingLocation?.lng ?? null,
        }),
      });
      setPubInput("");
      setReplyTo(null);
      setPendingFile(null);
      setPendingLocation(null);
      await fetchPublic(true);
    } catch (err: any) {
      toastErr(err?.message || "Không gửi được tin nhắn.");
    } finally {
      setPubSending(false);
    }
  };

  // ---- Ghim / gỡ ghim tin nhắn (công khai & DM) ----
  const handlePin = async (m: ChatMessage) => {
    try {
      await apiRequest(`/api/v1/chat/messages/${m.id}/pin?value=${!m.pinned}`, { method: "POST" });
      toastOk(m.pinned ? "Đã gỡ ghim tin nhắn." : "Đã ghim tin nhắn.");
      if (mode === "dm" && activePartner) {
        await fetchDm(activePartner.partnerEmail, true);
      } else {
        await fetchPublic(true);
      }
    } catch (err: any) {
      toastErr(err?.message || "Không cập nhật được trạng thái ghim.");
    }
  };

  // ---- Chỉnh sửa tin nhắn inline ----
  const handleStartEdit = (m: ChatMessage) => {
    setEditingId(m.id);
    setEditingText(m.content || "");
  };

  const handleEditSave = async (m: ChatMessage) => {
    const next = editingText.trim();
    if (!next) {
      toastErr("Nội dung tin nhắn không được để trống.");
      return;
    }
    setEditingSaving(true);
    try {
      await apiRequest(`/api/v1/chat/messages/${m.id}`, {
        method: "PUT",
        body: JSON.stringify({ content: next }),
      });
      setEditingId(null);
      setEditingText("");
      toastOk("Đã cập nhật tin nhắn.");
      if (mode === "dm" && activePartner) {
        await fetchDm(activePartner.partnerEmail, true);
        await fetchConversations();
      } else {
        await fetchPublic(true);
      }
    } catch (err: any) {
      toastErr(err?.message || "Không chỉnh sửa được tin nhắn.");
    } finally {
      setEditingSaving(false);
    }
  };

  // ---- Xóa tin nhắn (công khai & DM) ----
  const handleDelete = async (m: ChatMessage) => {
    try {
      await apiRequest(`/api/v1/chat/messages/${m.id}`, { method: "DELETE" });
      toastOk("Đã xóa tin nhắn.");
      if (mode === "dm" && activePartner) {
        await fetchDm(activePartner.partnerEmail, true);
        await fetchConversations();
      } else {
        await fetchPublic(true);
      }
    } catch (err: any) {
      toastErr(err?.message || "Không xóa được tin nhắn.");
    }
  };

  /** Tìm tin ghim trong kênh hiện tại hoặc DM. */
  const pinnedMsg = useMemo(() => pubMessages.find((m) => m.pinned) || null, [pubMessages]);
  const dmPinnedMsg = useMemo(() => dmMessages.find((m) => m.pinned) || null, [dmMessages]);
  /** Map id -> tin để hiển thị trích dẫn khi reply. */
  const msgById = useMemo(() => {
    const map: Record<number, ChatMessage> = {};
    pubMessages.forEach((m) => { map[m.id] = m; });
    return map;
  }, [pubMessages]);

  // ---- Fetch conversations ----
  const fetchConversations = useCallback(async () => {
    try {
      const data = await apiRequest<Conversation[]>("/api/v1/chat/conversations");
      setConversations(Array.isArray(data) ? data : []);
    } catch (e: any) {
      toastErr(e?.message || "Không tải được danh sách hội thoại.");
    }
  }, []);

  // ---- Fetch DM messages ----
  const fetchDm = useCallback(async (partnerEmail: string, silent = false) => {
    if (!silent) setDmLoading(true);
    try {
      const data = await apiRequest<ChatMessage[]>(`/api/v1/chat/messages?with=${encodeURIComponent(partnerEmail)}`);
      setDmMessages(Array.isArray(data) ? data : []);
    } catch (e: any) {
      if (!silent) toastErr(e?.message || "Không tải được tin nhắn.");
    } finally {
      if (!silent) setDmLoading(false);
    }
  }, []);

  useEffect(() => {
    if (mode !== "dm") return;
    fetchConversations();
    const timer = window.setInterval(() => {
      fetchConversations();
      if (activePartner) fetchDm(activePartner.partnerEmail, true);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [mode, fetchConversations, activePartner, fetchDm]);

  useEffect(() => {
    if (mode === "dm" && activePartner && dmBottomRef.current) {
      dmBottomRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [dmMessages.length, mode, activePartner]);

  const handleDmSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = dmInput.trim();
    if ((!text && !pendingFile && !pendingLocation) || !activePartner) return;
    if (!ensureLoggedIn("gửi tin nhắn")) return;
    setDmSending(true);
    try {
      await apiRequest("/api/v1/chat/messages", {
        method: "POST",
        body: JSON.stringify({
          content: text,
          recipientEmail: activePartner.partnerEmail,
          recipientName: activePartner.partnerName,
          fileUrl: pendingFile?.fileUrl ?? null,
          fileType: pendingFile?.fileType ?? null,
          fileName: pendingFile?.fileName ?? null,
          fileSize: pendingFile?.fileSize ?? null,
          locationName: pendingLocation?.name ?? null,
          locationLat: pendingLocation?.lat ?? null,
          locationLng: pendingLocation?.lng ?? null,
        }),
      });
      setDmInput("");
      setPendingFile(null);
      setPendingLocation(null);
      await fetchDm(activePartner.partnerEmail, true);
      await fetchConversations();
    } catch (err: any) {
      toastErr(err?.message || "Không gửi được tin nhắn.");
    } finally {
      setDmSending(false);
    }
  };

  // ---- User search ----
  const handleSearch = async () => {
    if (!searchQuery.trim()) { setSearchResults([]); return; }
    setSearching(true);
    try {
      const data = await apiRequest<UserInfo[]>(`/api/v1/chat/users?query=${encodeURIComponent(searchQuery.trim())}`);
      setSearchResults(Array.isArray(data) ? data : []);
    } catch (e: any) {
      toastErr(e?.message || "Không tìm được người dùng.");
    } finally {
      setSearching(false);
    }
  };

  const startConversation = (u: UserInfo) => {
    const conv: Conversation = { partnerEmail: u.email, partnerName: u.name, lastMessage: "", lastTime: "", isMine: false };
    setActivePartner(conv);
    setDmMessages([]);
    setShowNewChat(false);
    setSearchQuery("");
    setSearchResults([]);
  };

  const renderMessage = (m: ChatMessage, mine: boolean) => {
    const quoted = m.replyToId ? msgById[m.replyToId] : null;
    const canManage = mine;
    return (
      <div key={m.id} className={`group flex ${mine ? "justify-end" : "justify-start"}`}>
        <div className={`max-w-[82%] sm:max-w-[70%] ${mine ? "items-end" : "items-start"} flex flex-col`}>
          {!mine && (
            <div className="flex items-center gap-1.5 mb-0.5 px-1">
              <button
                type="button"
                onClick={() => openMemberProfile(m.senderEmail, { name: m.senderName, role: m.senderRole })}
                className={`text-[14px] font-bold hover:underline cursor-pointer ${ROLE_COLOR[m.senderRole] || "text-slate-600"}`}
                title="Xem hồ sơ thành viên"
              >
                {m.senderName}
              </button>
              <span className="text-[14px] font-bold text-slate-400">{ROLE_LABEL[m.senderRole] ?? m.senderRole}</span>
            </div>
          )}
          <div
            className={`px-3.5 py-2 rounded-2xl text-sm leading-relaxed break-words shadow-xs ${
              mine
                ? "bg-[#0369a1] text-white rounded-br-sm"
                : "bg-white border border-slate-200 text-slate-800 rounded-bl-sm"
            }`}
          >
            {m.pinned && (
              <div className="flex items-center gap-1 mb-1 text-[13px] font-bold tracking-wide text-amber-600">
                <Bookmark className="w-3 h-3" /> Tin ghim
              </div>
            )}
            {(m.pitchName || m.visibility === "PRIVATE") && (
              <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                {m.pitchName && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[13px] font-semibold ${
                      mine
                        ? "bg-white/15 text-white"
                        : "bg-sky-50 text-[#0369a1] border border-sky-200"
                    }`}
                  >
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span>{m.pitchName}</span>
                  </span>
                )}
                {m.visibility === "PRIVATE" && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[13px] font-semibold ${
                      mine
                        ? "bg-amber-400/25 text-amber-100"
                        : "bg-amber-50 text-amber-800 border border-amber-200"
                    }`}
                  >
                    <Lock className="w-3 h-3 shrink-0" />
                    <span>Riêng tư · Chủ sân thấy</span>
                  </span>
                )}
              </div>
            )}
            {quoted && (
              <div className="mb-1.5 pl-2 border-l-2 border-slate-300 text-[14px] text-slate-500 line-clamp-2">
                {quoted.senderName}: {quoted.content}
              </div>
            )}
            {m.fileUrl && (
              <div className="mb-1.5">
                {m.fileType === "IMAGE" ? (
                  <a
                    href={m.fileUrl.startsWith("http") ? m.fileUrl : `${API_BASE_URL}${m.fileUrl}`}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-xl overflow-hidden border border-black/10 max-w-[260px] bg-slate-100"
                  >
                    <img
                      src={m.fileUrl.startsWith("http") ? m.fileUrl : `${API_BASE_URL}${m.fileUrl}`}
                      alt={m.fileName || "Ảnh đính kèm"}
                      className="w-full max-h-56 object-cover"
                      onError={(ev) => {
                        const img = ev.currentTarget;
                        img.style.display = "none";
                        const parent = img.parentElement;
                        if (parent && !parent.querySelector("[data-img-fallback]")) {
                          const span = document.createElement("span");
                          span.setAttribute("data-img-fallback", "1");
                          span.className = "inline-flex items-center gap-1.5 px-3 py-2 text-[13px] text-slate-600";
                          span.textContent = "Ảnh không khả dụng";
                          parent.appendChild(span);
                        }
                      }}
                    />
                  </a>
                ) : (
                  <a
                    href={m.fileUrl.startsWith("http") ? m.fileUrl : `${API_BASE_URL}${m.fileUrl}`}
                    target="_blank"
                    rel="noreferrer"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[13px] font-medium border ${
                      mine
                        ? "bg-white/15 border-white/25 text-white"
                        : "bg-slate-50 border-slate-200 text-[#0369a1]"
                    }`}
                  >
                    <FileText className="w-4 h-4 shrink-0" />
                    <span className="truncate max-w-[200px]">{m.fileName || "Tệp đính kèm"}</span>
                  </a>
                )}
              </div>
            )}
            {(m.locationName || (m.locationLat != null && m.locationLng != null)) && (
              <div className="mb-1.5">
                {m.locationLat != null && m.locationLng != null ? (
                  <a
                    href={`https://www.google.com/maps?q=${m.locationLat},${m.locationLng}`}
                    target="_blank"
                    rel="noreferrer"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[13px] font-semibold border ${
                      mine
                        ? "bg-white/15 border-white/25 text-white hover:bg-white/25"
                        : "bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100"
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{m.locationName || "Xem vị trí trên bản đồ"}</span>
                    <ExternalLink className="w-3 h-3 shrink-0 opacity-80" />
                  </a>
                ) : (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[13px] font-semibold border ${
                      mine
                        ? "bg-white/15 border-white/25 text-white"
                        : "bg-emerald-50 border-emerald-200 text-emerald-800"
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{m.locationName}</span>
                  </span>
                )}
              </div>
            )}
            {editingId === m.id ? (
              <div className="space-y-2 min-w-[200px]">
                <input
                  type="text"
                  value={editingText}
                  onChange={(e) => setEditingText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleEditSave(m);
                    } else if (e.key === "Escape") {
                      setEditingId(null);
                    }
                  }}
                  maxLength={500}
                  autoFocus
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#0369a1]"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    disabled={editingSaving}
                    className="px-2.5 py-1 rounded-lg text-[13px] font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEditSave(m)}
                    disabled={editingSaving || !editingText.trim()}
                    className="px-2.5 py-1 rounded-lg text-[13px] font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                  >
                    {editingSaving ? "Đang lưu..." : "Lưu"}
                  </button>
                </div>
              </div>
            ) : (
              (() => {
                const raw = (m.content || "").trim();
                const isMediaPlaceholder =
                  Boolean(m.fileUrl) && (raw === "[Hình ảnh]" || raw === "[Tệp đính kèm]");
                const isLocationPlaceholder =
                  Boolean(m.locationLat && m.locationLng) && (raw === "[Vị trí]" || raw.startsWith("[Vị trí] "));
                if (isMediaPlaceholder || isLocationPlaceholder) return null;
                return <span>{m.content}</span>;
              })()
            )}
          </div>
          <div className={`flex items-center gap-1.5 mt-0.5 px-1 ${mine ? "flex-row-reverse" : ""}`}>
            <span className="text-[13px] text-slate-400">
              {formatTime(m.createdAt)}
              {m.editedAt ? " · đã sửa" : ""}
            </span>
            <div className="flex sm:hidden sm:group-hover:flex sm:group-focus-within:flex items-center gap-0.5">
              {mode === "public" && (
                <button
                  type="button"
                  onClick={() => setReplyTo(m)}
                  className="p-1 rounded-md text-slate-400 hover:text-[#0369a1] hover:bg-slate-100 transition-colors"
                  title="Trả lời"
                  aria-label="Trả lời tin nhắn"
                >
                  <Reply className="w-3.5 h-3.5" />
                </button>
              )}
              {(canManage || mode === "dm") && (
                <button
                  type="button"
                  onClick={() => handlePin(m)}
                  className={`p-1 rounded-md hover:bg-slate-100 transition-colors ${
                    m.pinned ? "text-amber-600" : "text-slate-400 hover:text-amber-600"
                  }`}
                  title={m.pinned ? "Gỡ ghim" : "Ghim tin nhắn"}
                  aria-label={m.pinned ? "Gỡ ghim tin nhắn" : "Ghim tin nhắn"}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
              )}
              {mine && editingId !== m.id && (
                <button
                  type="button"
                  onClick={() => handleStartEdit(m)}
                  className="p-1 rounded-md text-slate-400 hover:text-[#0369a1] hover:bg-slate-100 transition-colors"
                  title="Chỉnh sửa"
                  aria-label="Chỉnh sửa tin nhắn"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
              {canManage && (
                <button
                  type="button"
                  onClick={() => handleDelete(m)}
                  className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-slate-100 transition-colors"
                  title="Xóa tin nhắn"
                  aria-label="Xóa tin nhắn"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col flex-1 min-w-0 min-h-[360px] sm:min-h-[520px] h-full rounded-2xl border border-slate-200 bg-white overflow-hidden">
      {/* Input ẩn dùng chung để chọn ảnh/tệp */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.pdf,.doc,.docx"
        onChange={handleFileSelect}
        className="hidden"
      />

      {/* Header with tabs (hidden when embedded in CommunityHub sidebar layout) */}
      {!hideModeTabs && (
      <div className="flex items-center gap-1 px-3 py-2.5 border-b border-slate-100 bg-slate-50">
        <button
          type="button"
          onClick={() => setMode("public")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[14px] font-bold transition-colors ${
            mode === "public" ? "bg-[#0369a1] text-white shadow-sm" : "text-slate-600 hover:bg-slate-200"
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Phòng chat chung</span>
          <span className="sm:hidden">Chung</span>
        </button>
        <button
          type="button"
          onClick={() => setMode("dm")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[14px] font-bold transition-colors ${
            mode === "dm" ? "bg-[#0369a1] text-white shadow-sm" : "text-slate-600 hover:bg-slate-200"
          }`}
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Tin nhắn riêng</span>
          <span className="sm:hidden">Riêng</span>
          {conversations.length > 0 && (
            <span className="ml-1 px-1.5 py-0.2 rounded-full text-[14px] font-bold bg-rose-500 text-white">
              {conversations.length}
            </span>
          )}
        </button>
      </div>
      )}

      {/* ---- PUBLIC CHAT ---- */}
      {mode === "public" && (
        <>
          {/* Tin ghim của kênh */}
          {siteConfig.microUi.showChatPinnedBar && pinnedMsg && (
            <div className="flex items-start gap-2 px-3 sm:px-4 py-2 bg-amber-50 border-b border-amber-200">
              <Pin className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-bold tracking-wide text-amber-700">Tin ghim</p>
                <p className="text-[14px] text-slate-700 truncate">
                  <span className="font-bold">{pinnedMsg.senderName}: </span>
                  {pinnedMsg.content}
                </p>
              </div>
              {(pinnedMsg.senderEmail?.toLowerCase() === myEmail || user?.role === "ADMIN") && (
                <button
                  type="button"
                  onClick={() => handlePin(pinnedMsg)}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-800 hover:bg-amber-100 text-[13px] font-semibold transition-colors cursor-pointer"
                  title="Gỡ ghim tin nhắn này"
                >
                  Gỡ ghim
                </button>
              )}
            </div>
          )}

          {viewingProfile && (
            <div className="px-4 py-3 border-b border-slate-200 bg-sky-50/70 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="text-[14px] font-bold text-slate-900">
                    {viewingProfile.fullName || viewingProfile.name}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[13px] font-bold text-[#0369a1]">
                    {ROLE_LABEL[viewingProfile.role] ?? viewingProfile.role}
                  </span>
                  {typeof viewingProfile.eloRating === "number" && (
                    <span className={`px-2 py-0.5 rounded border text-[13px] font-bold ${getEloRankInfo(viewingProfile.eloRating).badgeClass}`}>
                      {getEloRankInfo(viewingProfile.eloRating).name} ({viewingProfile.eloRating})
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {viewingProfile.email.toLowerCase() !== myEmail && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode("dm");
                        startConversation(viewingProfile);
                        fetchDm(viewingProfile.email);
                      }}
                      className="px-2.5 py-1 rounded-md bg-[#0369a1] text-white text-[13px] font-bold hover:bg-[#075985] cursor-pointer"
                    >
                      Nhắn tin
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewingProfile(null)}
                    className="p-1 rounded-md text-slate-500 hover:bg-white cursor-pointer"
                    aria-label="Đóng hồ sơ"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 text-[13px] text-slate-700">
                {viewingProfile.position && (
                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200">Vị trí: <strong>{viewingProfile.position}</strong></span>
                )}
                {viewingProfile.area && (
                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200">Khu vực: <strong>{viewingProfile.area}</strong></span>
                )}
                {viewingProfile.currentClub && (
                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200">CLB: <strong>{viewingProfile.currentClub}</strong></span>
                )}
                {viewingProfile.level && (
                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200">Trình độ: <strong>{viewingProfile.level}</strong></span>
                )}
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-3 space-y-2.5 bg-slate-50/40">
            {pubLoading ? (
              <div className="flex items-center justify-center h-full">
                <PageSpinner size="sm" showText={false} sub="Đang tải tin nhắn…" />
              </div>
            ) : pubError ? (
              <div className="text-[14px] text-rose-600 text-center py-6">{pubError}</div>
            ) : pubMessages.length === 0 ? (
              <div className="text-center py-10">
                <MessageCircle className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <p className="text-[14px] text-slate-500">
                  Kênh <strong className="text-slate-700">{channelName}</strong> chưa có tin nhắn nào.
                </p>
                <p className="text-[14px] text-slate-400 mt-1">{channelDesc}</p>
              </div>
            ) : (
              pubMessages.map((m) => renderMessage(m, m.senderEmail === myEmail))
            )}
            <div ref={pubBottomRef} />
          </div>

          {/* Ô trả lời */}
          {replyTo && (
            <div className="flex items-center gap-2 px-3 sm:px-4 py-2 border-t border-slate-200 bg-sky-50">
              <Reply className="w-3.5 h-3.5 text-[#0369a1] shrink-0" />
              <div className="min-w-0 flex-1 text-[14px] text-slate-600 truncate">
                <span className="font-bold text-slate-800">Trả lời {replyTo.senderName}: </span>
                {replyTo.content}
              </div>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-white transition-colors shrink-0"
                aria-label="Huỷ trả lời"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {isPitchChannel && (
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-t border-slate-200 bg-slate-50/90 text-[13px]">
              <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                <MapPin className="w-3.5 h-3.5 text-[#0369a1] shrink-0" />
                <CustomSelect
                  value={replyTo?.visibility === "PRIVATE" && replyTo.pitchId ? String(replyTo.pitchId) : selectedPitchId}
                  onChange={(e) => setSelectedPitchId(e.target.value)}
                  disabled={!user || replyTo?.visibility === "PRIVATE"}
                  aria-label="Chọn sân liên quan"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[13px] text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0369a1] disabled:opacity-60"
                >
                  <option value="">Chọn sân trực tiếp (không bắt buộc nếu công khai)</option>
                  {pitchOptions.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name}{p.area ? ` · ${p.area}` : ""}
                    </option>
                  ))}
                </CustomSelect>
              </div>
              {siteConfig.microUi.showChatPrivateToggle && (
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white border border-slate-200 shrink-0">
                <button
                  type="button"
                  disabled={!user || replyTo?.visibility === "PRIVATE"}
                  onClick={() => setVisibility("PUBLIC")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                    (replyTo?.visibility === "PRIVATE" ? "PRIVATE" : visibility) === "PUBLIC"
                      ? "bg-[#0369a1] text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Công khai</span>
                </button>
                <button
                  type="button"
                  disabled={!user}
                  onClick={() => setVisibility("PRIVATE")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                    (replyTo?.visibility === "PRIVATE" ? "PRIVATE" : visibility) === "PRIVATE"
                      ? "bg-amber-600 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Riêng tư (Chủ sân thấy)</span>
                </button>
              </div>
              )}
            </div>
          )}

          {(pendingFile || pendingLocation || showLocationBox) && (
            <div className="px-3 py-2 border-t border-slate-200 bg-slate-50 space-y-2">
              {pendingFile && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[13px]">
                  <div className="flex items-center gap-2 min-w-0">
                    <Image className="w-4 h-4 text-[#0369a1] shrink-0" />
                    <span className="truncate font-medium text-slate-700">{pendingFile.fileName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingFile(null)}
                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    aria-label="Xóa tệp đính kèm"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              {pendingLocation && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[13px]">
                  <div className="flex items-center gap-2 min-w-0 text-emerald-800 font-medium">
                    <MapPin className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {pendingLocation.name}
                      {pendingLocation.lat != null ? ` (${pendingLocation.lat}, ${pendingLocation.lng})` : ""}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingLocation(null)}
                    className="p-1 text-emerald-700 hover:text-rose-600 cursor-pointer"
                    aria-label="Xóa vị trí đính kèm"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              {showLocationBox && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={locLabel}
                    onChange={(e) => setLocLabel(e.target.value)}
                    placeholder="Tên sân / địa điểm (tùy chọn)"
                    className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[13px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1]"
                  />
                  <button
                    type="button"
                    onClick={handleCaptureGps}
                    disabled={locLoading}
                    className="px-2.5 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {locLoading ? "Đang định vị..." : "Lấy GPS hiện tại"}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveManualLocation}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[13px] font-semibold cursor-pointer"
                  >
                    Gắn tên địa điểm
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLocationBox(false)}
                    className="p-1.5 text-slate-500 hover:text-slate-700 cursor-pointer"
                    aria-label="Đóng chọn vị trí"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          )}

          <form onSubmit={handlePubSend} className="flex items-center gap-2 px-3 py-2.5 border-t border-slate-200 bg-white">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={!user || !canChat || uploadingFile}
              title="Gửi hình ảnh / tệp"
              aria-label="Gửi hình ảnh"
              className="shrink-0 w-9 h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer"
            >
              {uploadingFile ? <Loader2 className="w-4 h-4 animate-spin" /> : <Image className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setShowLocationBox((v) => !v)}
              disabled={!user || !canChat}
              title="Gửi vị trí"
              aria-label="Gửi vị trí"
              className={`shrink-0 w-9 h-9 rounded-xl border flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer ${
                showLocationBox || pendingLocation
                  ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600"
              }`}
            >
              <MapPin className="w-4 h-4" />
            </button>
            <input
              type="text"
              value={pubInput}
              onChange={(e) => setPubInput(e.target.value)}
              placeholder={!canChat ? "Ban Quản Trị đang tạm khoá quyền gửi tin nhắn." : user ? `Nhắn vào ${channelName}…` : "Đăng nhập để gửi tin nhắn"}
              disabled={!user || !canChat || pubSending}
              maxLength={500}
              className="flex-1 min-w-0 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0369a1] disabled:opacity-60"
            />
            <button
              type="submit"
            aria-label="Gửi tin nhắn"
            title="Gửi tin nhắn"
              disabled={!user || !canChat || pubSending || (!pubInput.trim() && !pendingFile && !pendingLocation)}
              className="shrink-0 w-10 h-10 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white flex items-center justify-center transition-colors active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {pubSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </form>
        </>
      )}

      {/* ---- DIRECT MESSAGES ---- */}
      {mode === "dm" && (
        <div className="flex flex-1 min-h-0">
          {/* Conversation list */}
          <div className={`${activePartner ? "hidden sm:flex" : "flex"} flex-col w-full sm:w-72 border-r border-slate-200 bg-slate-50/60`}>
            <div className="p-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") handleSearch(); }}
                    placeholder="Tìm người dùng"
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-[14px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0369a1]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewChat(!showNewChat)}
                  className="w-8 h-8 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white flex items-center justify-center transition-colors shrink-0"
                  aria-label="Tìm người mới"
                >
                  <UserPlus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Search results */}
            {showNewChat && searchResults.length > 0 && (
              <div className="border-b border-slate-200 bg-white max-h-40 overflow-y-auto">
                {searchResults.map((u) => (
                  <div
                    key={u.email}
                    className="w-full flex items-center gap-2 px-3 py-2 border-b border-slate-100 hover:bg-slate-50"
                  >
                    <button
                      type="button"
                      onClick={() => startConversation(u)}
                      className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="w-8 h-8 rounded-full bg-[#0369a1] text-white text-[14px] font-bold flex items-center justify-center shrink-0">
                        {u.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-bold text-slate-900 truncate">{u.name}</p>
                        <p className="text-[13px] text-slate-500 truncate">
                          {ROLE_LABEL[u.role] ?? u.role}{u.area ? ` • ${u.area}` : ""}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => openMemberProfile(u.email, u)}
                      className="px-2 py-1 rounded bg-sky-50 hover:bg-sky-100 text-[#0369a1] text-[13px] font-bold shrink-0 cursor-pointer"
                    >
                      Hồ sơ
                    </button>
                  </div>
                ))}
              </div>
            )}
            {showNewChat && searching && (
              <div className="px-3 py-2 text-[14px] text-slate-500 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang tìm…
              </div>
            )}

            {/* Conversation list */}
            <div className="flex-1 overflow-y-auto">
              {conversations.length === 0 && !showNewChat ? (
                <div className="text-center py-8 px-3">
                  <MessageCircle className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-[14px] text-slate-500">Chưa có hội thoại nào.</p>
                  <p className="text-[14px] text-slate-400 mt-1">Bấm <UserPlus className="w-3 h-3 inline" /> để tìm và nhắn tin.</p>
                </div>
              ) : (
                conversations.map((c) => (
                  <button
                    key={c.partnerEmail}
                    type="button"
                    onClick={() => { setActivePartner(c); fetchDm(c.partnerEmail); }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-left transition-colors border-b border-slate-100 ${
                      activePartner?.partnerEmail === c.partnerEmail
                        ? "bg-[#0369a1]/10"
                        : "hover:bg-white"
                    }`}
                  >
                    <div className="w-9 h-9 rounded-full bg-slate-200 text-slate-700 text-[14px] font-bold flex items-center justify-center shrink-0">
                      {c.partnerName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-bold text-slate-900 truncate">{c.partnerName}</p>
                      <p className="text-[14px] text-slate-500 truncate">
                        {c.isMine ? "Bạn: " : ""}{c.lastMessage}
                      </p>
                    </div>
                    <span className="text-[14px] text-slate-400 shrink-0">
                      {formatTime(c.lastTime)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Chat window */}
          <div className={`${activePartner ? "flex" : "hidden sm:flex"} flex-col flex-1 min-w-0`}>
            {activePartner ? (
              <>
                {/* Chat header */}
                <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200 bg-slate-50">
                  <button
                    type="button"
                    onClick={() => setActivePartner(null)}
                    className="sm:hidden w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 transition-colors shrink-0"
                    aria-label="Quay lại"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="w-9 h-9 rounded-full bg-[#0369a1] text-white text-[14px] font-bold flex items-center justify-center shrink-0">
                    {activePartner.partnerName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 truncate">{activePartner.partnerName}</p>
                    <p className="text-[14px] text-slate-500 truncate">{activePartner.partnerEmail}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openMemberProfile(activePartner.partnerEmail, { name: activePartner.partnerName })}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-sky-50 text-[#0369a1] text-[13px] font-bold shrink-0 cursor-pointer transition-colors"
                  >
                    {profileLoading ? "Đang tải..." : viewingProfile?.email?.toLowerCase() === activePartner.partnerEmail.toLowerCase() ? "Ẩn hồ sơ" : "Xem hồ sơ"}
                  </button>
                </div>

                {viewingProfile && (
                  <div className="px-4 py-3 border-b border-slate-200 bg-sky-50/70 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="text-[14px] font-bold text-slate-900">
                          {viewingProfile.fullName || viewingProfile.name}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[13px] font-bold text-[#0369a1]">
                          {ROLE_LABEL[viewingProfile.role] ?? viewingProfile.role}
                        </span>
                        {typeof viewingProfile.eloRating === "number" && (
                          <span className={`px-2 py-0.5 rounded border text-[13px] font-bold ${getEloRankInfo(viewingProfile.eloRating).badgeClass}`}>
                            {getEloRankInfo(viewingProfile.eloRating).name} ({viewingProfile.eloRating})
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setViewingProfile(null)}
                        className="p-1 rounded-md text-slate-500 hover:bg-white cursor-pointer"
                        aria-label="Đóng hồ sơ"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2 text-[13px] text-slate-700">
                      {viewingProfile.position && (
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200">Vị trí: <strong>{viewingProfile.position}</strong></span>
                      )}
                      {viewingProfile.area && (
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200">Khu vực: <strong>{viewingProfile.area}</strong></span>
                      )}
                      {viewingProfile.currentClub && (
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200">CLB: <strong>{viewingProfile.currentClub}</strong></span>
                      )}
                      {viewingProfile.level && (
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200">Trình độ: <strong>{viewingProfile.level}</strong></span>
                      )}
                      {viewingProfile.dominantFoot && (
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200">Chân thuận: <strong>{viewingProfile.dominantFoot}</strong></span>
                      )}
                      {viewingProfile.jerseyNumber && (
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200">Số áo: <strong>#{viewingProfile.jerseyNumber}</strong></span>
                      )}
                    </div>
                  </div>
                )}

                {/* Tin ghim DM */}
                {dmPinnedMsg && (
                  <div className="flex items-start gap-2 px-3 sm:px-4 py-2 bg-amber-50 border-b border-amber-200">
                    <Pin className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-bold text-amber-700">Tin ghim</p>
                      <p className="text-[13px] text-slate-700 truncate">
                        <span className="font-bold">{dmPinnedMsg.senderName}: </span>
                        {dmPinnedMsg.content}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handlePin(dmPinnedMsg)}
                      className="shrink-0 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-800 hover:bg-amber-100 text-[13px] font-semibold transition-colors cursor-pointer"
                    >
                      Gỡ ghim
                    </button>
                  </div>
                )}

                {/* Messages */}
                <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-3 space-y-2.5 bg-slate-50/40">
                  {dmLoading ? (
                    <div className="flex items-center justify-center h-full">
                      <PageSpinner size="sm" showText={false} sub="Đang tải tin nhắn…" />
                    </div>
                  ) : dmMessages.length === 0 ? (
                    <div className="text-center py-10">
                      <MessageCircle className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                      <p className="text-[14px] text-slate-500">Chưa có tin nhắn. Hãy gửi lời chào! 👋</p>
                    </div>
                  ) : (
                    dmMessages.map((m) => renderMessage(m, m.senderEmail === myEmail))
                  )}
                  <div ref={dmBottomRef} />
                </div>

                {(pendingFile || pendingLocation || showLocationBox) && (
                  <div className="px-3 py-2 border-t border-slate-200 bg-slate-50 space-y-2">
                    {pendingFile && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[13px]">
                        <div className="flex items-center gap-2 min-w-0">
                          <Image className="w-4 h-4 text-[#0369a1] shrink-0" />
                          <span className="truncate font-medium text-slate-700">{pendingFile.fileName}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPendingFile(null)}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          aria-label="Xóa tệp đính kèm"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    {pendingLocation && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[13px]">
                        <div className="flex items-center gap-2 min-w-0 text-emerald-800 font-medium">
                          <MapPin className="w-4 h-4 shrink-0" />
                          <span className="truncate">
                            {pendingLocation.name}
                            {pendingLocation.lat != null ? ` (${pendingLocation.lat}, ${pendingLocation.lng})` : ""}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPendingLocation(null)}
                          className="p-1 text-emerald-700 hover:text-rose-600 cursor-pointer"
                          aria-label="Xóa vị trí đính kèm"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    {showLocationBox && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={locLabel}
                          onChange={(e) => setLocLabel(e.target.value)}
                          placeholder="Tên sân / địa điểm (tùy chọn)"
                          className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[13px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1]"
                        />
                        <button
                          type="button"
                          onClick={handleCaptureGps}
                          disabled={locLoading}
                          className="px-2.5 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {locLoading ? "Đang định vị..." : "Lấy GPS hiện tại"}
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveManualLocation}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[13px] font-semibold cursor-pointer"
                        >
                          Gắn tên địa điểm
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowLocationBox(false)}
                          className="p-1.5 text-slate-500 hover:text-slate-700 cursor-pointer"
                          aria-label="Đóng chọn vị trí"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Input */}
                <form onSubmit={handleDmSend} className="flex items-center gap-2 px-3 py-2.5 border-t border-slate-200 bg-white">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={!canChat || uploadingFile}
                    title="Gửi hình ảnh / tệp"
                    aria-label="Gửi hình ảnh"
                    className="shrink-0 w-9 h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer"
                  >
                    {uploadingFile ? <Loader2 className="w-4 h-4 animate-spin" /> : <Image className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLocationBox((v) => !v)}
                    disabled={!canChat}
                    title="Gửi vị trí"
                    aria-label="Gửi vị trí"
                    className={`shrink-0 w-9 h-9 rounded-xl border flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer ${
                      showLocationBox || pendingLocation
                        ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                        : "border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600"
                    }`}
                  >
                    <MapPin className="w-4 h-4" />
                  </button>
                  <input
                    type="text"
                    value={dmInput}
                    onChange={(e) => setDmInput(e.target.value)}
                    placeholder={canChat ? "Nhập tin nhắn…" : "Ban Quản Trị đang tạm khoá quyền gửi tin nhắn."}
                    disabled={!canChat || dmSending}
                    maxLength={500}
                    className="flex-1 min-w-0 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0369a1] disabled:opacity-60"
                  />
                  <button
                    type="submit"
                  aria-label="Gửi tin nhắn"
                  title="Gửi tin nhắn"
                    disabled={!canChat || dmSending || (!dmInput.trim() && !pendingFile && !pendingLocation)}
                    className="shrink-0 w-10 h-10 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white flex items-center justify-center transition-colors active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {dmSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  </button>
                </form>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-slate-400 text-[14px]">
                <div className="text-center">
                  <MessageCircle className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                  <p>Chọn một hội thoại hoặc tìm người mới để nhắn tin.</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
