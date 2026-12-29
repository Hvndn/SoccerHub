"use client";

import React, { useState, useEffect, useMemo } from "react";
import SafeImage from "@/components/SafeImage";
import {
  ArrowLeft,
  MapPin,
  Star,
  Share2,
  Navigation,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Calendar,
  ChevronRight,
  Camera,
  Images,
  ChevronDown,
  Lock,
  ArrowRight,
  QrCode,
  PhoneCall,
  Receipt,
  AlertCircle,
  RefreshCw,
  Copy,
  Sparkles,
  ExternalLink,
  Heart,
  Send,
  MessageCircle,
  X,
  Download,
} from "lucide-react";
import PitchInteractiveMap from "./PitchInteractiveMap";
import { apiRequest, ensureLoggedIn } from "@/lib/api";
import { toastOk, toastErr } from "@/lib/toast";
import { pitchTypeLabel, isPeakSlot } from "@/lib/pitchLabels";
import PitchHoverPreview from "@/components/PitchHoverPreview";
import { getPitchVisual } from "@/lib/pitchVisuals";
import {
  joinBookingWaitlistApi,
  cancelBookingByCustomerApi,
  confirmBookingPaymentApi,
  cancelBookingApi,
  submitBookingPaymentProofApi,
} from "@/lib/pitchService";
import {
  isFavoritePitch,
  toggleFavoritePitch,
  subscribeFavorites,
} from "@/lib/favoritePitchService";
import { broadcastBookingEvent, subscribeToBookingEvents } from "@/lib/realtimeService";
import CustomSelect from "@/components/CustomSelect";

export interface AddOnItem {
  id: string;
  name: string;
  price: number;
  desc: string;
}

const AVAILABLE_ADDONS: AddOnItem[] = [
  { id: "bib", name: "2 bộ áo bib phân đội (Cam / Xanh)", price: 30000, desc: "Chia 2 đội đá tập nội bộ" },
  { id: "ball", name: "Bóng thi đấu tiêu chuẩn (bơm căng)", price: 20000, desc: "Bóng số 4/số 5 tuyển chọn" },
  { id: "water", name: "Thùng nước suối ướp lạnh (24 chai)", price: 60000, desc: "Ướp đá lạnh sẵn tại sân" },
  { id: "gloves", name: "Găng tay thủ môn (đủ size)", price: 20000, desc: "Găng mút cao su bắt dính" },
];

function isSlotExpired(slotTime: string, bookingDate: string): boolean {
  if (!bookingDate || !slotTime) return false;
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const todayStr = `${y}-${m}-${d}`;
  if (bookingDate < todayStr) return true;
  if (bookingDate > todayStr) return false;

  const match = slotTime.match(/(\d{1,2}):(\d{2})/);
  if (!match) return false;
  const slotHour = parseInt(match[1], 10);
  const slotMinute = parseInt(match[2], 10);
  const currentHour = now.getHours();
  const currentMinute = now.getMinutes();

  if (currentHour > slotHour || (currentHour === slotHour && currentMinute >= slotMinute)) {
    return true;
  }
  return false;
}

interface PitchDetailProps {
  pitch: any | null;
  onBack: () => void;
  user?: any;
  onOpenAuth?: (mode: "login" | "register", role?: "PLAYER" | "OWNER" | "ORGANIZER") => void;
}

export default function PitchDetail({ pitch, onBack, user, onOpenAuth }: PitchDetailProps) {
  const pitchId = useMemo(() => {
    if (!pitch?.id) return 1;
    const cleanId = pitch.id.toString().replace(/\D/g, "");
    return Number(cleanId) || 1;
  }, [pitch]);

  const upcomingDays = useMemo(() => {
    const days = [];
    const now = new Date();
    const dayNames = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
    for (let i = 0; i < 7; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() + i);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const date = String(d.getDate()).padStart(2, "0");
      const iso = `${year}-${month}-${date}`;
      const dayOfWeek = dayNames[d.getDay()];
      const dateFormatted = `${date}/${month}`;
      const label = i === 0 ? "Hôm nay" : i === 1 ? "Ngày mai" : dayOfWeek;
      days.push({
        iso,
        dayOfWeek,
        dateFormatted,
        label,
        isWeekend: d.getDay() === 0 || d.getDay() === 6,
      });
    }
    return days;
  }, []);

  const [selectedDate, setSelectedDate] = useState<string>(upcomingDays[0].iso);
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [selectedTimeFilter, setSelectedTimeFilter] = useState<string>("ALL");
  const [depositOption, setDepositOption] = useState<"30%" | "50%" | "100%">("50%");
  const [paymentMethod, setPaymentMethod] = useState<"VIETQR" | "CASH_AT_PITCH">("VIETQR");
  const [txRefInput, setTxRefInput] = useState("");
  const [proofImageInput, setProofImageInput] = useState("");
  const [proofNoteInput, setProofNoteInput] = useState("");
  const [submittingProof, setSubmittingProof] = useState(false);
  const [paymentCountdownSec, setPaymentCountdownSec] = useState<number>(900);
  const [showCustomTestQr, setShowCustomTestQr] = useState(false);
  const [testBankCode, setTestBankCode] = useState("970422");
  const [testBankAccount, setTestBankAccount] = useState("");
  const [testAccountName, setTestAccountName] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isFav, setIsFav] = useState(false);

  useEffect(() => {
    if (pitchId) {
      setIsFav(isFavoritePitch(pitchId, user?.id));
      const unsub = subscribeFavorites(() => {
        setIsFav(isFavoritePitch(pitchId, user?.id));
      }, user?.id);
      return unsub;
    }
  }, [pitchId, user?.id]);

  const [pitchDetails, setPitchDetails] = useState<any>(null);
  const [matrixCourts, setMatrixCourts] = useState<any[]>([]);
  const [matrixError, setMatrixError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isBooking, setIsBooking] = useState(false);
  const [splitCount, setSplitCount] = useState(14);
  const [showSplitTool, setShowSplitTool] = useState(false);
  const [selectedAddOns, setSelectedAddOns] = useState<string[]>([]);
  const [bookingNote, setBookingNote] = useState<string>("");

  const [bookingMode, setBookingMode] = useState<"INDIVIDUAL" | "CLUB">("INDIVIDUAL");
  const [myClubs, setMyClubs] = useState<any[]>([]);
  const [selectedClubName, setSelectedClubName] = useState<string>("");
  const [customClubName, setCustomClubName] = useState<string>("");
  const [fullDayBooking, setFullDayBooking] = useState(false);
  const [selectedChatClubId, setSelectedChatClubId] = useState<string>("");
  const [sendingClubChat, setSendingClubChat] = useState(false);
  const [clubChatSentTarget, setClubChatSentTarget] = useState<string | null>(null);

  const fixedSlotDuration = useMemo(() => {
    return pitchDetails?.slotDurationMinutes || pitch?.slotDurationMinutes || 120;
  }, [pitchDetails, pitch]);

  const [selectedSlot, setSelectedSlot] = useState<any | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [bookingStep, setBookingStep] = useState<"select" | "checkout">("select");
  const [stateHydrated, setStateHydrated] = useState(false);

  const storageKey = `turfzone_pitch_booking_${pitchId}`;

  const clearSavedBookingState = () => {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.removeItem(storageKey);
    } catch {
      // Ignore storage errors
    }
  };

  const openCheckoutStep = () => {
    setBookingStep("checkout");
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("step", "checkout");
        url.searchParams.set("date", selectedDate);
        window.history.pushState({ bookingStep: "checkout" }, "", url.toString());
      } catch {
        // Ignore history errors
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const backToSelectStep = () => {
    setBookingStep("select");
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete("step");
        window.history.replaceState({ bookingStep: "select" }, "", url.toString());
      } catch {
        // Ignore history errors
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  // Restore exact booking state on F5 / reload (per pitchId)
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      const urlDate = url.searchParams.get("date");
      const urlStep = url.searchParams.get("step");
      const raw = window.sessionStorage.getItem(storageKey);
      const saved = raw ? JSON.parse(raw) : null;

      if (saved && typeof saved === "object") {
        if (urlDate && upcomingDays.some((d) => d.iso === urlDate)) {
          setSelectedDate(urlDate);
        } else if (saved.selectedDate && upcomingDays.some((d) => d.iso === saved.selectedDate)) {
          setSelectedDate(saved.selectedDate);
        }
        if (saved.selectedSlot) setSelectedSlot(saved.selectedSlot);
        if (saved.bookingMode === "INDIVIDUAL" || saved.bookingMode === "CLUB") {
          setBookingMode(saved.bookingMode);
        }
        if (typeof saved.selectedClubName === "string") setSelectedClubName(saved.selectedClubName);
        if (typeof saved.customClubName === "string") setCustomClubName(saved.customClubName);
        if (typeof saved.fullDayBooking === "boolean") setFullDayBooking(saved.fullDayBooking);
        if (Array.isArray(saved.selectedAddOns)) setSelectedAddOns(saved.selectedAddOns);
        if (typeof saved.bookingNote === "string") setBookingNote(saved.bookingNote);
        if (saved.depositOption === "30%" || saved.depositOption === "50%" || saved.depositOption === "100%") {
          setDepositOption(saved.depositOption);
        }
        if (typeof saved.splitCount === "number" && saved.splitCount >= 1) {
          setSplitCount(Math.min(40, saved.splitCount));
        }
        if (saved.bookingConfirmed && saved.showQrModal) {
          setBookingConfirmed(saved.bookingConfirmed);
          setShowQrModal(true);
          setBookingStep("checkout");
        } else if ((urlStep === "checkout" || saved.bookingStep === "checkout") && saved.selectedSlot) {
          setBookingStep("checkout");
        }
      } else if (urlDate && upcomingDays.some((d) => d.iso === urlDate)) {
        setSelectedDate(urlDate);
      }
    } catch {
      // Ignore corrupt sessionStorage
    } finally {
      setStateHydrated(true);
    }
  }, [storageKey, upcomingDays]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = () => {
      const url = new URL(window.location.href);
      if (url.searchParams.get("step") !== "checkout") {
        setBookingStep("select");
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const [pendingSlotItem, setPendingSlotItem] = useState<{ court: any; slot: any } | null>(null);
  const [confirmCancelHold, setConfirmCancelHold] = useState(false);
  const [waitlistPhone, setWaitlistPhone] = useState(user?.phone || "");
  const [isProcessingPending, setIsProcessingPending] = useState(false);

  const isCurrentPitchOwner = useMemo(() => {
    if (!user) return false;
    const role = String(user.role || "").toUpperCase();
    if (role !== "OWNER" && role !== "ADMIN") return false;
    if (role === "ADMIN") return true;
    const pitchOwnerId = pitchDetails?.ownerId ?? pitchDetails?.owner?.id ?? pitch?.ownerId ?? pitch?.owner?.id;
    const pitchOwnerEmail = pitchDetails?.ownerEmail ?? pitchDetails?.owner?.email ?? pitch?.ownerEmail ?? pitch?.owner?.email;
    if (pitchOwnerId != null && user.id != null) return String(pitchOwnerId) === String(user.id);
    if (pitchOwnerEmail && user.email) return String(pitchOwnerEmail).toLowerCase() === String(user.email).toLowerCase();
    return false;
  }, [user, pitchDetails, pitch]);

  const [bookingConfirmed, setBookingConfirmed] = useState<any | null>(null);
  const [paymentDone, setPaymentDone] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  useEffect(() => {
    if (!user) return;
    apiRequest<any[]>("/api/v1/clubs/mine")
      .then((clubs) => {
        if (Array.isArray(clubs) && clubs.length > 0) {
          setMyClubs(clubs);
          setSelectedClubName(clubs[0].name || "");
        }
      })
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    async function loadPitchInfo() {
      try {
        const data = await apiRequest<any>(`/api/v1/pitches/${pitchId}`);
        if (data) setPitchDetails(data);
      } catch {
        /* fallback to pitch prop */
      }
    }
    loadPitchInfo();
  }, [pitchId]);

  // Persist booking state to sessionStorage & URL date whenever user interacts
  useEffect(() => {
    if (!stateHydrated || typeof window === "undefined") return;
    try {
      const payload = {
        selectedDate,
        selectedSlot,
        bookingStep,
        bookingMode,
        selectedClubName,
        customClubName,
        fullDayBooking,
        selectedAddOns,
        bookingNote,
        depositOption,
        splitCount,
        showQrModal,
        bookingConfirmed,
      };
      window.sessionStorage.setItem(storageKey, JSON.stringify(payload));
      const url = new URL(window.location.href);
      if (url.searchParams.get("date") !== selectedDate) {
        url.searchParams.set("date", selectedDate);
        window.history.replaceState(window.history.state, "", url.toString());
      }
    } catch {
      // Ignore storage errors
    }
  }, [
    stateHydrated,
    storageKey,
    selectedDate,
    selectedSlot,
    bookingStep,
    bookingMode,
    selectedClubName,
    customClubName,
    fullDayBooking,
    selectedAddOns,
    bookingNote,
    depositOption,
    splitCount,
    showQrModal,
    bookingConfirmed,
  ]);

  const fetchPitchMatrix = async (dateStr: string, durationMin: number, retry = true) => {
    setIsLoading(true);
    setMatrixError(null);
    try {
      const data = await apiRequest<any[]>(
        `/api/v1/pitches/${pitchId}/matrix?date=${dateStr}&duration=${durationMin}`
      );
      setMatrixCourts(Array.isArray(data) ? data : []);
    } catch (err: any) {
      if (retry) {
        window.setTimeout(() => fetchPitchMatrix(dateStr, durationMin, false), 1200);
        return;
      }
      setMatrixCourts([]);
      setMatrixError(
        err?.message || "Không thể tải lịch ca sân — máy chủ đang khởi động lại hoặc phản hồi chậm."
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (selectedDate) {
      fetchPitchMatrix(selectedDate, fixedSlotDuration);
    }
  }, [pitchId, selectedDate, fixedSlotDuration]);

  useEffect(() => {
    const unsubscribe = subscribeToBookingEvents(() => {
      if (selectedDate) {
        fetchPitchMatrix(selectedDate, fixedSlotDuration);
      }
    });
    return () => unsubscribe();
  }, [pitchId, selectedDate, fixedSlotDuration]);

  const [pitchReviews, setPitchReviews] = useState<any[]>([]);
  const [liveRating, setLiveRating] = useState<number | null>(null);
  const [liveReviewCount, setLiveReviewCount] = useState<number | null>(null);
  const [reviewStars, setReviewStars] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState<string>("");
  const [submittingReview, setSubmittingReview] = useState<boolean>(false);

  const loadPitchReviews = async (pid: any) => {
    if (!pid) return;
    try {
      const res = await apiRequest<any>(`/api/v1/pitches/${pid}/reviews`);
      if (res) {
        if (typeof res.rating === "number") setLiveRating(res.rating);
        if (typeof res.reviewCount === "number") setLiveReviewCount(res.reviewCount);
        setPitchReviews(Array.isArray(res.reviews) ? res.reviews : []);
      }
    } catch {
      // Ignore if offline
    }
  };

  useEffect(() => {
    loadPitchReviews(pitchId);
  }, [pitchId]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ensureLoggedIn("đánh giá sân")) return;
    setSubmittingReview(true);
    try {
      const res = await apiRequest<any>(`/api/v1/pitches/${pitchId}/reviews`, {
        method: "POST",
        body: JSON.stringify({
          stars: reviewStars,
          comment: reviewComment.trim(),
        }),
      });
      if (res) {
        if (typeof res.rating === "number") setLiveRating(res.rating);
        if (typeof res.reviewCount === "number") setLiveReviewCount(res.reviewCount);
        if (Array.isArray(res.reviews)) setPitchReviews(res.reviews);
      }
      setReviewComment("");
      toastOk("Đã lưu đánh giá sân của bạn.");
    } catch (err: any) {
      toastErr(err?.message || "Không thể gửi đánh giá lúc này.");
    } finally {
      setSubmittingReview(false);
    }
  };

  useEffect(() => {
    if (!showQrModal || !bookingConfirmed) return;
    const calcRemaining = () => {
      if (bookingConfirmed.paymentExpiresAt) {
        const diff = Math.floor((new Date(bookingConfirmed.paymentExpiresAt).getTime() - Date.now()) / 1000);
        return Math.max(0, diff);
      }
      return 900;
    };
    setPaymentCountdownSec(calcRemaining());
    const timer = window.setInterval(() => {
      setPaymentCountdownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [showQrModal, bookingConfirmed?.id, bookingConfirmed?.paymentExpiresAt]);

  const handleProofFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toastErr("Ảnh biên lai tối đa 2MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setProofImageInput(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitPaymentProof = async () => {
    if (!bookingConfirmed?.id) return;
    setSubmittingProof(true);
    try {
      const [res] = await Promise.all([
        submitBookingPaymentProofApi(bookingConfirmed.id, {
          paymentMethod,
          transactionRef: txRefInput.trim(),
          paymentProofUrl: proofImageInput,
          paymentNote: proofNoteInput.trim(),
        }),
        new Promise((r) => setTimeout(r, 1200)),
      ]);
      if (res?.booking) {
        setBookingConfirmed((prev: any) => ({ ...prev, ...res.booking }));
      } else {
        setBookingConfirmed((prev: any) => ({ ...prev, status: "BOOKED", paymentStatus: "CONFIRMED" }));
      }
      setPaymentDone(true);
      await fetchPitchMatrix(selectedDate, fixedSlotDuration);
      toastOk(res?.autoConfirmed === false
        ? "Đã gửi minh chứng thanh toán cho chủ sân đối soát."
        : "Đã đối soát tự động thành công! Ca sân đã được xác nhận.");
      broadcastBookingEvent({
        type: "BOOKING_CREATED",
        pitchId: pitchId,
        bookingId: bookingConfirmed.id,
        code: bookingConfirmed.code,
        customerName: bookingConfirmed.customerName,
        customerPhone: bookingConfirmed.customerPhone,
        courtName: bookingConfirmed.courtName,
        timeSlot: bookingConfirmed.timeSlot,
        bookingDate: selectedDate,
        totalPrice: bookingConfirmed.totalPrice,
        depositPaid: bookingConfirmed.depositPaid,
        via: "Đặt qua Website",
      });
    } catch (err: any) {
      toastErr(err?.message || "Không gửi được minh chứng thanh toán.");
    } finally {
      setSubmittingProof(false);
    }
  };

  const venueData = useMemo(() => {
    return {
      name: pitchDetails?.name || pitch?.name || "Cụm sân bóng đá",
      address: pitchDetails?.address || pitch?.address || "Chưa khai báo địa chỉ",
      phone: pitchDetails?.phone || pitch?.phone || "Chưa cập nhật",
      openTime: pitchDetails?.openTime || pitch?.openTime || "14:00",
      closeTime: pitchDetails?.closeTime || pitch?.closeTime || "22:30",
      slotDuration: pitchDetails?.slotDurationMinutes || pitch?.slotDurationMinutes || 120,
      rating: (liveReviewCount ?? pitchDetails?.reviewCount ?? pitchDetails?.reviewsCount ?? pitch?.reviewCount ?? pitch?.reviewsCount ?? 0) > 0 ? (liveRating ?? pitchDetails?.rating ?? pitch?.rating ?? 0) : 0,
      reviewsCount: liveReviewCount ?? pitchDetails?.reviewCount ?? pitchDetails?.reviewsCount ?? pitch?.reviewCount ?? pitch?.reviewsCount ?? 0,
      ownerName: pitchDetails?.ownerName || pitch?.ownerName || "Chủ sân",
      mainImage:
        pitchDetails?.imageUrl ||
        pitch?.imageUrl ||
        "/images/pitch-7.jpg",
    };
  }, [pitchDetails, pitch]);

  const [selectedGalleryIdx, setSelectedGalleryIdx] = useState(0);

  const venueGallery = useMemo(() => {
    const list = Array.isArray(pitchDetails?.gallery) && pitchDetails.gallery.length > 0
      ? pitchDetails.gallery
      : (Array.isArray(pitch?.gallery) && pitch.gallery.length > 0 ? pitch.gallery : []);
    if (list.length > 0) return list;
    return [venueData.mainImage];
  }, [pitchDetails, pitch, venueData.mainImage]);

  const selectedCourtData = useMemo(
    () => matrixCourts.find((c: any) => c.pitchName === selectedSlot?.courtName),
    [matrixCourts, selectedSlot]
  );
  const fullDayAvailable = useMemo(
    () =>
      !!selectedCourtData &&
      (selectedCourtData.slots || []).length > 0 &&
      (selectedCourtData.slots || []).every((s: any) => s.status === "empty"),
    [selectedCourtData]
  );
  const fullDayTotal = useMemo(
    () =>
      (selectedCourtData?.slots || []).reduce(
        (sum: number, s: any) => sum + (Number(s.priceValue) || 0),
        0
      ),
    [selectedCourtData]
  );
  const fullDayRange = useMemo(() => {
    const slots = selectedCourtData?.slots || [];
    if (!slots.length) {
      return `${venueData.openTime} - ${venueData.closeTime}`;
    }
    const first = String(slots[0].time || "").split("-")[0]?.trim() || "—";
    const last = String(slots[slots.length - 1].time || "").split("-")[1]?.trim() || "—";
    return `${first} - ${last}`;
  }, [selectedCourtData, venueData]);

  const addOnsTotal = useMemo(() => {
    return selectedAddOns.reduce((sum, id) => {
      const item = AVAILABLE_ADDONS.find((a) => a.id === id);
      return sum + (item ? item.price : 0);
    }, 0);
  }, [selectedAddOns]);

  const originalPrice = fullDayBooking ? fullDayTotal : selectedSlot?.price || 0;
  const totalPrice = originalPrice + addOnsTotal;
  const minDepositPercent = Number(pitchDetails?.minDepositPercent ?? pitch?.minDepositPercent ?? 30);
  const depositPctNum = depositOption === "100%" ? 100 : depositOption === "30%" ? 30 : 50;
  const effectiveDepositPct = Math.max(depositPctNum, minDepositPercent);
  const depositAmount = Math.round(totalPrice * (effectiveDepositPct / 100));
  const splitPerPlayer = Math.round(totalPrice / Math.max(1, splitCount));

  const selectedDayObj = useMemo(() => {
    return upcomingDays.find((d) => d.iso === selectedDate) || upcomingDays[0];
  }, [upcomingDays, selectedDate]);

  const weatherHint = useMemo(() => {
    const isWeekend = selectedDayObj?.isWeekend;
    const timeSlotStr = selectedSlot?.time || "";
    const hour = parseInt(timeSlotStr.split(":")[0]) || 18;

    if (hour >= 6 && hour < 11) {
      return {
        icon: "⛅",
        badge: "Buổi sáng mát mẻ",
        temp: "25°C",
        advice: "Không khí trong lành, mặt cỏ khô ráo • Khuyên dùng giày đinh dăm TF.",
      };
    }
    if (hour >= 11 && hour < 17) {
      return {
        icon: "☀️",
        badge: "Nắng ráo",
        temp: "32°C",
        advice: "Trời nắng mạnh • Nên mang theo nhiều nước và khởi động kỹ khớp cơ.",
      };
    }
    return {
      icon: "🌙",
      badge: isWeekend ? "Khung giờ vàng cuối tuần" : "Buổi tối mát mẻ",
      temp: "26°C",
      advice: "Thời tiết lý tưởng • Dàn đèn cao áp bật 100%, mặt sân bám bóng tốt.",
    };
  }, [selectedDayObj, selectedSlot]);

  const generateZaloMessage = () => {
    const timeStr = bookingConfirmed?.timeSlot || selectedSlot?.time || "";
    const rawCourtStr = bookingConfirmed?.courtName || selectedSlot?.courtName || "Sân bóng";
    const courtStr = pitchTypeLabel(rawCourtStr) || rawCourtStr;
    const codeStr = bookingConfirmed?.code || "";
    const dateStr = `${selectedDayObj?.label} (${selectedDayObj?.dateFormatted})`;
    const perPlayer = splitPerPlayer.toLocaleString("vi-VN");
    const totalFormatted = (bookingConfirmed?.totalPrice || totalPrice).toLocaleString("vi-VN");
    const confirmedAddOnsText = Array.isArray(bookingConfirmed?.addOnsList) && bookingConfirmed.addOnsList.length > 0
      ? bookingConfirmed.addOnsList.join(", ")
      : typeof bookingConfirmed?.addOnsSummary === "string" && bookingConfirmed.addOnsSummary.trim()
      ? bookingConfirmed.addOnsSummary.trim()
      : selectedAddOns
          .map((id) => AVAILABLE_ADDONS.find((a) => a.id === id)?.name)
          .filter(Boolean)
          .join(", ");

    let msg = `THÔNG BÁO CA ĐÁ TUẦN NÀY\n`;
    msg += `📍 Cụm sân: ${venueData.name}\n`;
    msg += `Sân con: ${courtStr}\n`;
    msg += `Ngày đá: ${dateStr}\n`;
    msg += `Khung giờ: ${timeStr}\n`;
    if (codeStr) msg += `🎟️ Mã vé giữ chỗ: ${codeStr}\n`;
    if (confirmedAddOnsText) msg += `🎒 Dịch vụ kèm: ${confirmedAddOnsText}\n`;
    msg += `Tiền sân: ${totalFormatted}đ (~${perPlayer}đ / người, chia ${splitCount} người)\n`;
    if (venueData.address) msg += `Địa chỉ: ${venueData.address}\n`;
    msg += `Vui lòng có mặt trước 15 phút để khởi động.`;
    return msg;
  };

  const copyZaloMessage = () => {
    const text = generateZaloMessage();
    if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text);
      showToast("✓ Đã sao chép tin nhắn ca đá");
    } else {
      showToast("Vui lòng chọn và sao chép văn bản lời nhắn bên dưới.");
    }
  };

  const sendToClubChat = async () => {
    const content = generateZaloMessage();
    const club = myClubs.find((c: any) => String(c.id || c.name) === selectedChatClubId) || myClubs[0];
    const channel = club
      ? `club_${club.id || club.name.replace(/\s+/g, "_")}`
      : "keo-nhanh";
    const targetLabel = club ? `CLB ${club.name}` : "Kênh Cộng Đồng";

    setSendingClubChat(true);
    try {
      await apiRequest("/api/v1/chat/messages", {
        method: "POST",
        body: JSON.stringify({ channel, content }),
      });
      setClubChatSentTarget(targetLabel);
      showToast(`✓ Đã gửi thông báo ca đá vào Phòng Chat ${targetLabel}!`);
    } catch (err: any) {
      showToast(err?.message || "Không gửi được vào phòng chat, bạn có thể sao chép nhanh.");
    } finally {
      setSendingClubChat(false);
    }
  };

  const handlePendingSlotClick = (court: any, slot: any) => {
    if (
      pendingSlotItem?.slot?.time === slot.time &&
      pendingSlotItem?.court?.pitchName === court.pitchName
    ) {
      setPendingSlotItem(null);
      setConfirmCancelHold(false);
    } else {
      setConfirmCancelHold(false);
      setPendingSlotItem({ court, slot });
      if (user?.phone) setWaitlistPhone(user.phone);
    }
  };

  useEffect(() => {
    if (!pendingSlotItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPendingSlotItem(null);
        setConfirmCancelHold(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingSlotItem]);

  const handleCustomerCancelHold = async (bookingId: number | string) => {
    if (!bookingId) return;
    setIsProcessingPending(true);
    try {
      await cancelBookingByCustomerApi(bookingId, "Người đặt tự hủy giữ ca");
      showToast("Đã hủy chọn ca thành công. Ca sân đã được mở lại.");
      setPendingSlotItem(null);
      await fetchPitchMatrix(selectedDate, fixedSlotDuration);
    } catch (err: any) {
      showToast(err?.message || "Không thể hủy giữ ca");
    } finally {
      setIsProcessingPending(false);
    }
  };

  const handleJoinWaitlistForPending = async (court: any, slot: any) => {
    if (!user) {
      onOpenAuth?.("login", "PLAYER");
      return;
    }
    setIsProcessingPending(true);
    try {
      await joinBookingWaitlistApi({
        pitchId: pitch.id,
        courtName: court.pitchName,
        bookingDate: selectedDate,
        timeSlot: slot.time,
      });
      showToast("Đã đăng ký vào hàng chờ. Hệ thống sẽ thông báo khi ca được mở lại.");
      setPendingSlotItem(null);
      setConfirmCancelHold(false);
    } catch (err: any) {
      showToast(err?.message || "Không thể đăng ký hàng chờ");
    } finally {
      setIsProcessingPending(false);
    }
  };

  const handleOwnerConfirmDeposit = async (bookingId: number | string) => {
    if (!bookingId) return;
    setIsProcessingPending(true);
    try {
      await confirmBookingPaymentApi(bookingId);
      showToast("Đã xác nhận thu cọc thành công.");
      setPendingSlotItem(null);
      await fetchPitchMatrix(selectedDate, fixedSlotDuration);
    } catch (err: any) {
      showToast(err?.message || "Không thể xác nhận cọc");
    } finally {
      setIsProcessingPending(false);
    }
  };

  const handleOwnerCancelHold = async (bookingId: number | string) => {
    if (!bookingId) return;
    setIsProcessingPending(true);
    try {
      await cancelBookingApi(bookingId, "Chủ sân mở lại ca trống", "OWNER");
      showToast("Đã hủy giữ chỗ và mở lại ca trống.");
      setPendingSlotItem(null);
      await fetchPitchMatrix(selectedDate, fixedSlotDuration);
    } catch (err: any) {
      showToast(err?.message || "Không thể hủy ca");
    } finally {
      setIsProcessingPending(false);
    }
  };

  const handleSelectSlot = (court: any, slot: any) => {
    if (isSlotExpired(slot.time, selectedDate)) {
      showToast(`Ca [${slot.time}] đã qua giờ trong ngày hôm nay, không thể đặt.`);
      return;
    }
    const slotStatusLower = String(slot.status || "").toLowerCase();
    if (
      slotStatusLower === "booked" ||
      slotStatusLower === "playing" ||
      slotStatusLower === "pending_payment"
    ) {
      showToast(`Ca [${slot.time}] của ${court.pitchName} đã có người giữ hoặc đặt.`);
      return;
    }
    const rawPrice =
      slot.priceValue ||
      parseInt((slot.price || "350k").toString().replace(/\D/g, "")) * 1000 ||
      350000;
    setFullDayBooking(false);
    setShowQrModal(false);
    setBookingConfirmed(null);
    setPaymentDone(false);
    setSelectedSlot({
      courtId: court.pitchId,
      courtName: court.pitchName,
      courtType: court.type,
      time: slot.time,
      price: rawPrice,
      status: slot.status,
    });
  };

  const handleStartBooking = async () => {
    if (selectedSlot && isSlotExpired(selectedSlot.time, selectedDate)) {
      showToast("Ca sân bạn chọn đã qua giờ thi đấu. Vui lòng chọn ca tiếp theo.");
      return;
    }
    if (bookingMode === "CLUB") {
      if ((selectedClubName === "__CUSTOM__" || !selectedClubName) && customClubName.trim().length < 3) {
        showToast("Tên CLB tùy biến phải có ít nhất 3 ký tự.");
        return;
      }
    }
    if (
      !selectedSlot ||
      selectedSlot.status === "booked" ||
      selectedSlot.status === "pending_payment"
    ) {
      showToast("Vui lòng chọn một ca sân còn trống.");
      return;
    }

    if (fullDayBooking && (!selectedCourtData || !fullDayAvailable)) {
      showToast("Sân này đã có ca được đặt, không thể bao cả ngày.");
      return;
    }

    if (!user) {
      showToast("Vui lòng đăng nhập để tiến hành đặt sân và thanh toán cọc VietQR.");
      onOpenAuth?.("login", "PLAYER");
      return;
    }

    setIsBooking(true);
    try {
      const customerName = user.fullName || user.name || "";
      const customerPhone = user.phone || "";
      if (!customerPhone) {
        showToast("Tài khoản chưa có số điện thoại. Vui lòng cập nhật SĐT trong hồ sơ.");
        return;
      }

      const clubNameFinal =
        bookingMode === "CLUB"
          ? selectedClubName === "__CUSTOM__" || !selectedClubName
            ? customClubName.trim() || "CLB Cầu Thủ"
            : selectedClubName
          : undefined;

      const bookingPayload = {
        courtName: selectedSlot.courtName,
        courtType: selectedSlot.courtType || "Sân 7 Người",
        timeSlot: fullDayBooking ? fullDayRange : selectedSlot.time,
        fullDay: fullDayBooking,
        bookingDate: selectedDate,
        customerName: customerName,
        customerPhone: customerPhone,
        depositPercent: effectiveDepositPct,
        paymentMethod,
        isClubBooking: bookingMode === "CLUB",
        clubName: clubNameFinal,
        addOns: selectedAddOns,
        note: bookingNote.trim(),
        via: (() => {
          const addOnNames = selectedAddOns
            .map((id) => AVAILABLE_ADDONS.find((a) => a.id === id)?.name)
            .filter(Boolean);
          const parts = [
            bookingMode === "CLUB"
              ? "Đại diện " + clubNameFinal + " bao sân" + (fullDayBooking ? " cả ngày" : "")
              : fullDayBooking
              ? "Bao sân cả ngày"
              : "Đặt qua Website",
          ];
          if (addOnNames.length > 0) parts.push(`Kèm: ${addOnNames.join(", ")}`);
          if (bookingNote.trim()) parts.push(`Ghi chú: ${bookingNote.trim()}`);
          return parts.join(" • ");
        })(),
      };

      const res = await apiRequest<any>(`/api/v1/pitches/${pitchId}/book`, {
        method: "POST",
        body: JSON.stringify(bookingPayload),
      });

      if (res && res.id) {
        res.addOnsList = selectedAddOns
          .map((id) => AVAILABLE_ADDONS.find((a) => a.id === id)?.name)
          .filter(Boolean);
        res.bookingNote = bookingNote.trim();
        res.totalPrice = res.totalPrice ?? totalPrice;
        setBookingConfirmed(res);
        setPaymentDone(false);
        setTxRefInput("");
        setProofImageInput("");
        setProofNoteInput("");
        setShowQrModal(true);
        fetchPitchMatrix(selectedDate, fixedSlotDuration);
        showToast("Đã tạo đơn giữ chỗ thành công.");

        broadcastBookingEvent({
          type: "BOOKING_CREATED",
          pitchId: pitchId,
          bookingId: res.id,
          code: res.code,
          customerName: customerName,
          customerPhone: customerPhone,
          courtName: selectedSlot.courtName,
          courtType: selectedSlot.courtType || "Sân 7",
          timeSlot: fullDayBooking ? fullDayRange : selectedSlot.time,
          bookingDate: selectedDate,
          totalPrice: res.totalPrice ?? totalPrice,
          via: "Đặt qua Website",
        });
      } else {
        showToast("Không tạo được đơn giữ chỗ, vui lòng thử lại.");
      }
    } catch (err: any) {
      showToast(`Lỗi đặt sân: ${err.message || "Không thể kết nối máy chủ"}`);
    } finally {
      setIsBooking(false);
    }
  };

  const handleCompletePayment = () => {
    setPaymentDone(true);
    fetchPitchMatrix(selectedDate, fixedSlotDuration);
    showToast("Đã ghi nhận thông tin đặt sân. Vui lòng xuất trình mã vé khi đến sân.");

    if (bookingConfirmed) {
      broadcastBookingEvent({
        type: "BOOKING_CREATED",
        pitchId: pitchId,
        bookingId: bookingConfirmed.id,
        code: bookingConfirmed.code,
        customerName: bookingConfirmed.customerName,
        customerPhone: bookingConfirmed.customerPhone,
        courtName: bookingConfirmed.courtName,
        timeSlot: bookingConfirmed.timeSlot,
        bookingDate: selectedDate,
        totalPrice: bookingConfirmed.totalPrice,
        depositPaid: bookingConfirmed.depositPaid,
        via: "Đặt qua Website",
      });
    }
  };

  const handleCopyShare = () => {
    navigator.clipboard?.writeText(window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
    showToast("Đã sao chép đường dẫn sân.");
  };

  const filteredCourts = matrixCourts.filter((court) => {
    if (selectedCategory !== "ALL") {
      if (
        !court.type?.toLowerCase().includes(selectedCategory.toLowerCase()) &&
        !court.pitchName?.toLowerCase().includes(selectedCategory.toLowerCase())
      ) {
        return false;
      }
    }
    return true;
  });

  return (
    <div className="w-full space-y-5 pb-16 text-slate-900">
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-slate-900 text-white px-4 py-3 rounded-lg shadow-lg border border-slate-700">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span className="text-[14px] font-bold">{toastMsg}</span>
        </div>
      )}

      {/* 1. THANH ĐIỀU HƯỚNG QUAY LẠI */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 rounded-lg border border-slate-300 shadow-sm"
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="px-3.5 py-2 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold text-[14px] flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Danh sách sân</span>
          </button>

          <ol className="hidden sm:flex items-center gap-1.5 text-[14px] text-slate-600">
            <li>Đặt sân</li>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <li className="font-bold text-slate-900 truncate max-w-md">{venueData.name}</li>
          </ol>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!pitchId) return;
              const res = toggleFavoritePitch(pitchId, user?.id);
              setIsFav(res.isFavorite);
              if (res.isFavorite) {
                showToast(`Đã thêm "${venueData.name}" vào cụm sân yêu thích.`);
              } else {
                showToast(`Đã bỏ "${venueData.name}" khỏi danh sách yêu thích.`);
              }
            }}
            className={`px-3 py-1.5 rounded-md border font-semibold text-[14px] flex items-center gap-1.5 cursor-pointer transition-colors ${
              isFav
                ? "bg-rose-50 text-rose-700 border-rose-300 ring-1 ring-rose-200"
                : "bg-white hover:bg-slate-50 text-slate-700 border-slate-300"
            }`}
            title={isFav ? "Bỏ yêu thích sân này" : "Thêm vào sân yêu thích"}
          >
            <Heart className={`w-3.5 h-3.5 ${isFav ? "fill-rose-500 text-rose-500" : "text-rose-400"}`} />
            <span>{isFav ? "Đã thích" : "Yêu thích"}</span>
          </button>
          <button
            type="button"
            onClick={handleCopyShare}
            className="px-3 py-1.5 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-semibold text-[14px] flex items-center gap-1.5 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5 text-[#0369a1]" />
            <span>{copiedLink ? "Đã chép link" : "Chia sẻ"}</span>
          </button>
          <a
            href={`https://maps.google.com/?q=${encodeURIComponent(venueData.address)}`}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-1.5 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-semibold text-[14px] flex items-center gap-1.5"
          >
            <Navigation className="w-3.5 h-3.5 text-[#0369a1]" />
            <span>Bản đồ</span>
          </a>
        </div>
      </nav>

      {/* 2. THÔNG TIN CỤM SÂN GỌN GÀNG (CHUẨN WEB ĐẶT SÂN TRUYỀN THỐNG) */}
      <section className="bg-white rounded-lg p-4 sm:p-5 border border-slate-300 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          {/* Gallery Cụm Sân Tương Tác */}
          <div className="md:col-span-4 lg:col-span-3 space-y-2">
            <div className="h-[160px] sm:h-[175px] rounded-md overflow-hidden bg-slate-900 border border-slate-200 relative group shadow-2xs">
              <SafeImage
                src={venueGallery[selectedGalleryIdx] || venueData.mainImage}
                fallbackSrc="/images/pitch-7.jpg"
                priority
                alt={venueData.name}
                className="w-full h-full object-cover transition-transform duration-500 group-"
              />
              <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded bg-slate-900/80 text-white text-[13px] font-bold flex items-center gap-1 shadow-xs">
                <Images className="w-3 h-3 text-sky-400" />
                <span>{selectedGalleryIdx + 1}/{venueGallery.length}</span>
              </span>
            </div>
            {venueGallery.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {venueGallery.map((imgUrl, gIdx) => (
                  <button
                    key={gIdx}
                    type="button"
                    onClick={() => setSelectedGalleryIdx(gIdx)}
                    className={`w-12 h-9 rounded-md overflow-hidden shrink-0 border transition-colors cursor-pointer ${
                      selectedGalleryIdx === gIdx
                        ? "border-[#0369a1] ring-2 ring-[#0369a1]/30 scale-105"
                        : "border-slate-300 opacity-70 hover:opacity-100"
                    }`}
                  >
                    <img src={imgUrl} alt="Thumbnail" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="md:col-span-8 lg:col-span-9 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="bg-[#0369a1] text-white text-[14px] font-bold px-2.5 py-0.5 rounded inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{pitchTypeLabel(pitchDetails?.pitchTypes?.[0]) || "Sân cỏ nhân tạo"}</span>
              </span>
              <span className="bg-slate-100 text-slate-700 text-[14px] font-semibold px-2.5 py-0.5 rounded border border-slate-300">
                {matrixCourts.length > 0 ? `${matrixCourts.length} sân con` : "Cụm sân tiêu chuẩn"}
              </span>
              {venueData.reviewsCount > 0 && Number(venueData.rating || 0) > 0 ? (
                <span className="inline-flex items-center gap-1 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded text-[14px] font-bold text-slate-900">
                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                  <span>{Number(venueData.rating).toFixed(1)}</span>
                  <span className="font-normal text-slate-500">({venueData.reviewsCount} đánh giá)</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded text-[13px] font-semibold text-slate-500">
                  Chưa có đánh giá
                </span>
              )}
            </div>

            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{venueData.name}</h1>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[14px] text-slate-700 pt-0.5">
              <div className="flex items-start gap-1.5">
                <MapPin className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                <span>{venueData.address}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <PhoneCall className="w-4 h-4 text-[#0369a1] shrink-0" />
                <span>
                  Điện thoại: <strong className="font-mono text-slate-900">{venueData.phone}</strong>
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-slate-500 shrink-0" />
                <span>
                  Giờ mở cửa:{" "}
                  <strong className="font-mono text-slate-900">
                    {venueData.openTime} - {venueData.closeTime}
                  </strong>{" "}
                  ({fixedSlotDuration}p/ca)
                </span>
              </div>
            </div>

            {pitchDetails?.amenities?.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[14px] font-semibold text-slate-500 mr-1">Tiện ích:</span>
                {pitchDetails.amenities.map((a: string) => (
                  <span
                    key={a}
                    className="px-2.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[14px] font-medium border border-slate-200"
                  >
                    {a}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 3. MÀN ĐẶT SÂN THÀNH CÔNG / BƯỚC 2 CHECKOUT / BƯỚC 1 CHỌN CA */}
      {showQrModal &&
      bookingConfirmed &&
      (paymentDone ||
        String(bookingConfirmed.paymentStatus || "").toUpperCase() === "CONFIRMED" ||
        String(bookingConfirmed.status || "").toUpperCase() === "BOOKED") ? (
        <section className="t-tab-enter py-2 sm:py-6">
          <div className="max-w-xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
                Đặt Sân Thành Công!
              </h2>
              <p className="text-[14px] text-slate-500">
                Ca sân của bạn đã được xác nhận. Lưu mã vé để check-in khi tới sân.
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2.5 text-[14px] text-left">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Mã đặt sân</span>
                <strong className="font-mono font-bold text-[#0369a1]">
                  {bookingConfirmed.code || "—"}
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Cụm sân</span>
                <strong className="text-slate-900 text-right">{venueData.name}</strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Sân con</span>
                <strong className="text-slate-900">
                  {bookingConfirmed.courtName || selectedSlot?.courtName || "—"}
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Ngày &amp; Giờ đá</span>
                <strong className="font-mono text-slate-900 text-right">
                  {bookingConfirmed.bookingDate || selectedDate} ·{" "}
                  {bookingConfirmed.timeSlot || selectedSlot?.time || ""}
                </strong>
              </div>
              <div className="flex justify-between gap-2 pt-2.5 border-t border-dashed border-slate-200">
                <span className="font-semibold text-slate-700">Đã thanh toán cọc</span>
                <strong className="font-mono font-bold text-emerald-700">
                  {(bookingConfirmed.depositPaid || depositAmount).toLocaleString("vi-VN")}đ
                </strong>
              </div>
              {Number(bookingConfirmed.totalPrice || totalPrice) >
                Number(bookingConfirmed.depositPaid || depositAmount) && (
                <div className="flex justify-between gap-2 text-[13px]">
                  <span className="text-slate-500">Còn lại trả tại sân</span>
                  <strong className="font-mono font-semibold text-slate-700">
                    {Math.max(
                      0,
                      Number(bookingConfirmed.totalPrice || totalPrice) -
                        Number(bookingConfirmed.depositPaid || depositAmount)
                    ).toLocaleString("vi-VN")}
                    đ
                  </strong>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  clearSavedBookingState();
                  window.location.assign("/?tab=my-activities");
                }}
                className="w-full py-3 px-4 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-semibold text-[14px] flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Calendar className="w-4 h-4" />
                <span>Xem ca sân đã đặt</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  clearSavedBookingState();
                  window.location.assign("/");
                }}
                className="w-full py-3 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold text-[14px] flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <span>Về trang chủ</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowQrModal(false);
                setBookingConfirmed(null);
                setPaymentDone(false);
                setSelectedSlot(null);
                clearSavedBookingState();
                backToSelectStep();
              }}
              className="text-[13px] font-semibold text-[#0369a1] hover:underline cursor-pointer"
            >
              Đặt thêm ca khác tại sân này
            </button>
          </div>
        </section>
      ) : (bookingStep === "checkout" && selectedSlot) || (showQrModal && bookingConfirmed) ? (
        <section className="t-tab-enter space-y-5">
          {/* Thanh điều hướng & tiến trình 2 bước (Unslop: sạch, ít chữ, rõ trọng tâm) */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-xl border border-slate-200 px-4 sm:px-5 py-3.5">
            <button
              type="button"
              onClick={() => {
                if (showQrModal && bookingConfirmed) {
                  setShowQrModal(false);
                }
                backToSelectStep();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[13px] font-semibold cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Quay lại chọn ca</span>
            </button>

            <div className="flex items-center gap-2 text-[13px] font-semibold">
              <button
                type="button"
                onClick={backToSelectStep}
                className="text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                1. Chọn ca sân
              </button>
              <ChevronRight className="w-4 h-4 text-slate-300" />
              <span className="px-2.5 py-1 rounded-full bg-sky-50 text-[#0369a1] border border-sky-200">
                {showQrModal && bookingConfirmed ? "2. Thanh toán giữ chỗ" : "2. Xác nhận phiếu đặt"}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* CỘT TRÁI: BIỂU MẪU PHIẾU ĐẶT SÂN (THOÁNG, 1 LỚP CARD, KHÔNG RỐI) */}
            <div className="lg:col-span-7 space-y-5">
              {/* Thẻ vé tóm tắt ca đã chọn (chuẩn Playtomic: ảnh sân + thứ/ngày + thời lượng) */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <SafeImage
                      src={venueData.mainImage}
                      alt={venueData.name}
                      className="w-20 h-20 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0 space-y-1">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-[#0369a1] text-[13px] font-semibold">
                        {bookingConfirmed?.courtName || pitchTypeLabel(selectedSlot?.courtName) || selectedSlot?.courtName}
                      </span>
                      <h2 className="text-[17px] font-bold text-slate-900 leading-snug line-clamp-2">
                        {venueData.name}
                      </h2>
                      {venueData.address && (
                        <p className="text-[13px] text-slate-500 flex items-center gap-1 line-clamp-1">
                          <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                          <span>{venueData.address}</span>
                        </p>
                      )}
                    </div>
                  </div>
                  {!showQrModal && (
                    <button
                      type="button"
                      onClick={backToSelectStep}
                      className="text-[13px] font-semibold text-[#0369a1] hover:underline cursor-pointer shrink-0"
                    >
                      Đổi ca
                    </button>
                  )}
                </div>

                {(() => {
                  const targetIso = bookingConfirmed?.bookingDate || selectedDate;
                  const dayObj = upcomingDays.find((d) => d.iso === targetIso);
                  const readableDate = dayObj ? `${dayObj.dayOfWeek}, ${dayObj.dateFormatted}` : targetIso;
                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3.5 border-t border-dashed border-slate-200 text-[13px]">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-[#0369a1] shrink-0" />
                        <div>
                          <span className="text-slate-500 block">Ngày thi đấu</span>
                          <strong className="text-slate-900 font-semibold">{readableDate}</strong>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-[#0369a1] shrink-0" />
                        <div>
                          <span className="text-slate-500 block">Khung giờ</span>
                          <strong className="font-mono text-[#0369a1] font-semibold">
                            {bookingConfirmed?.timeSlot || (fullDayBooking ? fullDayRange : selectedSlot?.time)}
                          </strong>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <div>
                          <span className="text-slate-500 block">Thời lượng</span>
                          <strong className="text-slate-900 font-semibold">
                            {fullDayBooking ? "Trọn ngày" : `${fixedSlotDuration} phút`}
                          </strong>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {!(showQrModal && bookingConfirmed) && (
                <>
                  {/* Hình thức đứng tên */}
                  <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3.5">
                    <h3 className="text-[15px] font-bold text-slate-900">Hình thức đứng tên đặt sân</h3>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setBookingMode("INDIVIDUAL");
                          setFullDayBooking(false);
                        }}
                        className={`py-2.5 px-4 rounded-lg font-semibold border text-[14px] cursor-pointer transition-colors ${
                          bookingMode === "INDIVIDUAL"
                            ? "bg-[#0369a1] text-white border-[#0369a1]"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        Cá nhân
                      </button>
                      <button
                        type="button"
                        onClick={() => setBookingMode("CLUB")}
                        className={`py-2.5 px-4 rounded-lg font-semibold border text-[14px] cursor-pointer transition-colors ${
                          bookingMode === "CLUB"
                            ? "bg-[#0369a1] text-white border-[#0369a1]"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        Đại diện CLB
                      </button>
                    </div>

                    {bookingMode === "CLUB" && (
                      <div className="pt-3 border-t border-slate-100 space-y-3 text-[14px]">
                        <div className="space-y-1.5">
                          <label className="text-[13px] font-semibold text-slate-700 block">
                            Chọn hoặc nhập tên CLB / Đội bóng
                          </label>
                          {myClubs.length > 0 && (
                            <CustomSelect
                              value={selectedClubName}
                              onChange={(e) => setSelectedClubName(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-900 font-medium text-[14px]"
                            >
                              {myClubs.map((c) => (
                                <option key={c.id || c.name} value={c.name}>
                                  {c.name} ({c.memberCount || 0} thành viên)
                                </option>
                              ))}
                              <option value="__CUSTOM__">+ Nhập tên CLB khác...</option>
                            </CustomSelect>
                          )}

                          {(myClubs.length === 0 || selectedClubName === "__CUSTOM__") && (
                            <input
                              type="text"
                              placeholder="Nhập tên CLB / Đội bóng"
                              value={customClubName}
                              onChange={(e) => setCustomClubName(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-900 text-[14px]"
                            />
                          )}
                        </div>

                        <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={fullDayBooking}
                            disabled={!fullDayAvailable}
                            onChange={(e) => setFullDayBooking(e.target.checked)}
                            className="mt-0.5 accent-[#0369a1]"
                          />
                          <span className="text-[13px]">
                            <strong className="text-slate-900 block">Bao sân cả ngày ({fullDayRange})</strong>
                            <span className="text-slate-500">
                              {fullDayAvailable
                                ? `Trọn ngày: ${fullDayTotal.toLocaleString("vi-VN")}đ`
                                : "Sân đã có ca đặt lẻ nên không thể bao cả ngày."}
                            </span>
                          </span>
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Trang bị & Dịch vụ kèm theo (lưới 2 cột thoáng, ít chữ) */}
                  <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[15px] font-bold text-slate-900">Trang bị &amp; dịch vụ kèm theo</h3>
                      {selectedAddOns.length > 0 && (
                        <span className="text-[13px] font-mono font-semibold text-[#0369a1]">
                          +{addOnsTotal.toLocaleString("vi-VN")}đ
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {AVAILABLE_ADDONS.map((item) => {
                        const isChecked = selectedAddOns.includes(item.id);
                        return (
                          <label
                            key={item.id}
                            className={`flex items-start justify-between gap-3 p-3.5 rounded-lg border transition-colors cursor-pointer ${
                              isChecked
                                ? "bg-sky-50/70 border-[#0369a1] text-slate-900"
                                : "bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50/60"
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedAddOns((prev) => [...prev, item.id]);
                                  } else {
                                    setSelectedAddOns((prev) => prev.filter((id) => id !== item.id));
                                  }
                                }}
                                className="mt-0.5 accent-[#0369a1] rounded shrink-0"
                              />
                              <div className="min-w-0">
                                <span className="text-[14px] font-semibold text-slate-900 block leading-snug">
                                  {item.name}
                                </span>
                                <span className="text-[13px] text-slate-500 block mt-0.5">{item.desc}</span>
                              </div>
                            </div>
                            <span className="text-[13px] font-mono font-semibold text-[#0369a1] shrink-0">
                              +{item.price.toLocaleString("vi-VN")}đ
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Ghi chú & Mức thanh toán giữ chỗ */}
                  <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-5">
                    <div className="space-y-1.5">
                      <label className="text-[15px] font-bold text-slate-900 block">
                        Ghi chú cho chủ sân <span className="font-normal text-[13px] text-slate-500">(tùy chọn)</span>
                      </label>
                      <input
                        type="text"
                        placeholder="VD: Cần bóng số 5, bật đèn sớm 5 phút"
                        value={bookingNote}
                        onChange={(e) => setBookingNote(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-900 text-[14px] outline-none focus:border-[#0369a1]"
                      />
                    </div>

                    <div className="space-y-2.5 pt-4 border-t border-slate-100">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[15px] font-bold text-slate-900">Mức thanh toán giữ chỗ</span>
                        <span className="text-[13px] text-slate-500">Tối thiểu {minDepositPercent}%</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {[
                          { key: "30%" as const, pct: 30, label: "Cọc 30%" },
                          { key: "50%" as const, pct: 50, label: "Cọc 50%" },
                          { key: "100%" as const, pct: 100, label: "Trả đủ 100%" },
                        ].map((opt) => {
                          const disabled = opt.pct < minDepositPercent;
                          const active = effectiveDepositPct === opt.pct;
                          const amt = Math.round(totalPrice * (opt.pct / 100));
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              disabled={disabled}
                              onClick={() => setDepositOption(opt.key)}
                              className={`p-3.5 rounded-lg border text-left transition-colors ${
                                disabled
                                  ? "bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed opacity-60"
                                  : active
                                  ? "bg-sky-50 border-[#0369a1] text-slate-900 cursor-pointer"
                                  : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                              }`}
                            >
                              <div className="text-[13px] font-semibold">{opt.label}</div>
                              <div className={`font-mono font-bold text-[15px] mt-0.5 ${active ? "text-[#0369a1]" : "text-slate-900"}`}>
                                {amt.toLocaleString("vi-VN")}đ
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Khi đã đặt xong: hiển thị thêm thông tin liên hệ & bản đồ sân ở cột trái cho thoáng */}
              {showQrModal && bookingConfirmed && (
                <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[15px] font-bold text-slate-900 flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-[#0369a1]" />
                      Vị trí sân thi đấu
                    </span>
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${pitch?.latitude || 16.0544},${pitch?.longitude || 108.2022}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[13px] font-semibold text-[#0369a1] hover:underline flex items-center gap-1"
                    >
                      <span>Dẫn đường</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  <PitchInteractiveMap
                    pitches={[{
                      id: pitch?.id || 1,
                      name: venueData.name,
                      address: venueData.address,
                      latitude: pitch?.latitude || 16.0544,
                      longitude: pitch?.longitude || 108.2022,
                      priceOriginal: pitch?.priceOriginal || 350000,
                      imageUrl: pitch?.imageUrl,
                      districtName: pitch?.districtName || "Đà Nẵng",
                    }]}
                    singlePitchMode={true}
                    height="260px"
                  />
                </div>
              )}
            </div>

            {/* CỘT PHẢI: TÓM TẮT ĐƠN HÀNG CỐ ĐỊNH HOẶC THANH TOÁN VIETQR */}
            <aside className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
              {showQrModal && bookingConfirmed ? (() => {
                const pStatus = String(bookingConfirmed.paymentStatus || "UNPAID").toUpperCase();
                const isProofSubmitted = pStatus === "PROOF_SUBMITTED";
                const isConfirmed = pStatus === "CONFIRMED" || String(bookingConfirmed.status || "").toUpperCase() === "BOOKED";
                const isRejected = pStatus === "REJECTED";
                const activeBankCode = (showCustomTestQr && testBankCode.trim()) || pitchDetails?.bankCode || pitch?.bankCode || "970436";
                const bankNameMap: Record<string, string> = {
                  "970422": "MBBank",
                  "970436": "Vietcombank",
                  "970418": "BIDV",
                  "970407": "Techcombank",
                  "970416": "ACB",
                  "970432": "VPBank",
                  "970423": "TPBank",
                  "970415": "VietinBank",
                  "970405": "Agribank",
                  "970441": "VIB",
                  "970448": "OCB",
                };
                const activeBankLabel = bankNameMap[activeBankCode] || activeBankCode;
                const addOnsDisplay = Array.isArray(bookingConfirmed?.addOnsList) && bookingConfirmed.addOnsList.length > 0
                  ? bookingConfirmed.addOnsList.join(", ")
                  : typeof bookingConfirmed?.addOnsSummary === "string" && bookingConfirmed.addOnsSummary.trim()
                  ? bookingConfirmed.addOnsSummary.trim()
                  : "";
                const canTestCustomQr = user?.role === "ADMIN" || user?.role === "OWNER";
                const activeBankAccount = (showCustomTestQr && testBankAccount.trim()) || pitchDetails?.bankAccount || pitch?.bankAccount || "190020262026";
                const activeAccountName = (showCustomTestQr && testAccountName.trim()) || pitchDetails?.accountName || pitch?.accountName || venueData.name;
                const qrAmount = bookingConfirmed.depositPaid || depositAmount;
                const qrAddInfo = bookingConfirmed.code || `DATSAN-${pitchId}`;
                const vietQrImgUrl = `https://img.vietqr.io/image/${encodeURIComponent(activeBankCode)}-${encodeURIComponent(activeBankAccount)}-compact2.png?amount=${qrAmount}&addInfo=${encodeURIComponent(qrAddInfo)}&accountName=${encodeURIComponent(activeAccountName)}`;
                const mins = String(Math.floor(paymentCountdownSec / 60)).padStart(2, "0");
                const secs = String(paymentCountdownSec % 60).padStart(2, "0");

                return (
                  <div className="bg-white rounded-xl p-5 border border-[#0369a1]/40 shadow-sm space-y-4">
                    <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                      <div>
                        <span className={`text-[13px] font-semibold block ${
                          isConfirmed ? "text-emerald-700" : isRejected ? "text-rose-700" : isProofSubmitted ? "text-amber-700" : "text-[#0369a1]"
                        }`}>
                          {isConfirmed
                            ? "Đã xác nhận nhận cọc"
                            : isRejected
                            ? "Đối soát bị từ chối"
                            : isProofSubmitted
                            ? "Chờ chủ sân đối soát"
                            : "Đang giữ chỗ · Chờ thanh toán"}
                        </span>
                        <h3 className="text-lg font-bold text-slate-900">Thanh Toán &amp; Phiếu Giữ Chỗ</h3>
                      </div>
                      {!isConfirmed && !isProofSubmitted && (
                        <span className="font-mono font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg text-[14px] shrink-0">
                          {mins}:{secs}
                        </span>
                      )}
                    </div>

                    {isRejected && bookingConfirmed.paymentNote && (
                      <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-[13px] text-rose-800 font-medium">
                        Lý do từ chối: {bookingConfirmed.paymentNote}
                      </div>
                    )}

                    <div className="bg-slate-50 rounded-lg p-3.5 border border-slate-200 space-y-2 text-[14px]">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Mã đặt sân</span>
                        <strong className="font-mono text-[#0369a1]">{bookingConfirmed.code || "—"}</strong>
                      </div>
                      <div className="flex justify-between gap-2 pt-2 border-t border-slate-200">
                        <span className="font-semibold text-slate-800">Cần thanh toán ({depositOption})</span>
                        <strong className="font-mono text-[#0369a1] font-bold text-[17px]">
                          {qrAmount.toLocaleString("vi-VN")}đ
                        </strong>
                      </div>
                    </div>

                    {paymentMethod !== "CASH_AT_PITCH" && (
                      <div className="flex flex-col items-center p-4 bg-white rounded-lg border border-slate-200 space-y-3">
                        <img
                          src={vietQrImgUrl}
                          alt="Mã VietQR chuyển khoản"
                          className="w-56 h-auto rounded-md border border-slate-100 bg-white"
                        />
                        <div className="w-full text-[13px] bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-slate-500 shrink-0">Chủ TK</span>
                            <strong className="text-slate-900 text-right">{activeAccountName}</strong>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 shrink-0">Số TK ({activeBankLabel})</span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(activeBankAccount);
                                toastOk("Đã copy số tài khoản.");
                              }}
                              className="font-mono font-semibold text-[#0369a1] hover:underline cursor-pointer"
                            >
                              {activeBankAccount} · Sao chép
                            </button>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 shrink-0">Số tiền cọc</span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(String(qrAmount));
                                toastOk("Đã copy số tiền cần chuyển.");
                              }}
                              className="font-mono font-semibold text-[#0369a1] hover:underline cursor-pointer"
                            >
                              {qrAmount.toLocaleString("vi-VN")}đ · Sao chép
                            </button>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 shrink-0">Nội dung CK</span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(qrAddInfo);
                                toastOk("Đã copy nội dung chuyển khoản.");
                              }}
                              className="font-mono font-semibold text-slate-900 hover:underline cursor-pointer"
                            >
                              {qrAddInfo} · Sao chép
                            </button>
                          </div>
                        </div>

                        <a
                          href={vietQrImgUrl}
                          download={`VietQR-${qrAddInfo}.png`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full py-2 px-3 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold text-[13px] flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Download className="w-4 h-4 text-[#0369a1]" />
                          <span>Tải ảnh mã QR</span>
                        </a>

                        {canTestCustomQr && (
                          <>
                            <button
                              type="button"
                              onClick={() => setShowCustomTestQr((v) => !v)}
                              className="text-[13px] font-semibold text-[#0369a1] hover:underline cursor-pointer"
                            >
                              {showCustomTestQr ? "Đóng cấu hình QR thử nghiệm" : "Thử với STK ngân hàng thật"}
                            </button>
                            {showCustomTestQr && (
                              <div className="w-full p-3 rounded-lg bg-sky-50/70 border border-sky-200 space-y-2 text-[13px]">
                                <CustomSelect
                                  aria-label="Chọn ngân hàng"
                                  value={testBankCode}
                                  onChange={(e) => setTestBankCode(e.target.value)}
                                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white font-semibold text-slate-800"
                                >
                                  <option value="970422">MBBank (970422)</option>
                                  <option value="970436">Vietcombank (970436)</option>
                                  <option value="970418">BIDV (970418)</option>
                                  <option value="970407">Techcombank (970407)</option>
                                  <option value="970416">ACB (970416)</option>
                                  <option value="970432">VPBank (970432)</option>
                                  <option value="970423">TPBank (970423)</option>
                                  <option value="970415">VietinBank (970415)</option>
                                </CustomSelect>
                                <input
                                  type="text"
                                  value={testBankAccount}
                                  onChange={(e) => setTestBankAccount(e.target.value)}
                                  placeholder="Nhập số tài khoản thật để tạo QR"
                                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white font-mono text-slate-900"
                                />
                                <input
                                  type="text"
                                  value={testAccountName}
                                  onChange={(e) => setTestAccountName(e.target.value)}
                                  placeholder="Tên chủ tài khoản (không dấu)"
                                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-slate-900"
                                />
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {!isConfirmed && (!isProofSubmitted || isRejected) && (
                      <button
                        type="button"
                        disabled={submittingProof}
                        onClick={handleSubmitPaymentProof}
                        className="w-full py-3 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white font-semibold text-[14px] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{submittingProof ? "Đang xử lý thanh toán..." : "Hoàn tất thanh toán"}</span>
                      </button>
                    )}

                    {addOnsDisplay && (
                      <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 text-[13px]">
                        <span className="font-semibold text-sky-900 block">Trang bị chuẩn bị sẵn</span>
                        <span className="text-slate-700">{addOnsDisplay}</span>
                      </div>
                    )}

                    {/* Chia sẻ lịch đá */}
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5 text-[13px]">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800">Chia sẻ lịch đá &amp; chia tiền</span>
                        <div className="flex items-center gap-1">
                          <span className="text-slate-500">Chia:</span>
                          <input
                            type="number"
                            min={1}
                            max={40}
                            value={splitCount}
                            onChange={(e) => setSplitCount(Math.min(40, Math.max(1, Number(e.target.value) || 1)))}
                            className="w-12 px-1 py-0.5 rounded border border-slate-300 bg-white font-mono font-bold text-center text-[13px]"
                          />
                          <span className="text-slate-500">người</span>
                        </div>
                      </div>
                      <div className="p-2.5 rounded bg-white border border-slate-200 font-mono text-[13px] text-slate-700 whitespace-pre-line leading-relaxed max-h-28 overflow-y-auto select-all">
                        {generateZaloMessage()}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={sendingClubChat}
                          onClick={sendToClubChat}
                          className="flex-1 py-2 px-3 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white font-semibold text-[13px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{sendingClubChat ? "Đang gửi..." : myClubs.length > 0 ? "Gửi Chat CLB" : "Gửi Chat Kèo"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={copyZaloMessage}
                          className="py-2 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold text-[13px] flex items-center gap-1.5 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Sao chép</span>
                        </button>
                      </div>
                      {clubChatSentTarget && (
                        <div className="text-[13px] text-emerald-700 font-medium">
                          Đã gửi vào {clubChatSentTarget}.
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setShowQrModal(false);
                        setBookingConfirmed(null);
                        setSelectedSlot(null);
                        clearSavedBookingState();
                        backToSelectStep();
                      }}
                      className="w-full py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-[14px] cursor-pointer"
                    >
                      Đặt thêm ca khác
                    </button>
                  </div>
                );
              })() : (
                <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-sm">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <Receipt className="w-5 h-5 text-[#0369a1]" />
                      <h3 className="text-[16px] font-bold text-slate-900">Tóm tắt thanh toán</h3>
                    </div>
                    <span className="text-[13px] text-slate-500 font-medium">Giữ chỗ 15 phút</span>
                  </div>

                  {/* Bảng tiền 3 dòng minh bạch kiểu hóa đơn (Tổng -> Cọc -> Còn lại trả tại sân) */}
                  <div className="space-y-2.5 text-[14px]">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Tiền sân ({fullDayBooking ? "Cả ngày" : `${fixedSlotDuration} phút`})</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {Math.max(0, totalPrice - addOnsTotal).toLocaleString("vi-VN")}đ
                      </span>
                    </div>
                    {selectedAddOns.length > 0 && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Trang bị kèm ({selectedAddOns.length})</span>
                        <span className="font-mono font-semibold text-slate-900">
                          +{addOnsTotal.toLocaleString("vi-VN")}đ
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between items-baseline gap-2 pt-3 border-t border-dashed border-slate-200">
                      <span className="font-bold text-slate-900">Tổng cộng</span>
                      <strong className="font-mono text-xl font-bold text-slate-900">
                        {totalPrice.toLocaleString("vi-VN")}đ
                      </strong>
                    </div>

                    <div className="flex justify-between items-center gap-2 p-3 rounded-lg bg-sky-50 border border-sky-200">
                      <span className="font-semibold text-sky-900 text-[13px]">
                        Cọc giữ chỗ ngay ({effectiveDepositPct}%)
                      </span>
                      <strong className="font-mono font-bold text-[#0369a1] text-[16px]">
                        {depositAmount.toLocaleString("vi-VN")}đ
                      </strong>
                    </div>

                    <div className="flex justify-between gap-2 text-[13px] px-1">
                      <span className="text-slate-500">Còn lại trả tại sân</span>
                      <strong className="font-mono font-semibold text-slate-700">
                        {Math.max(0, totalPrice - depositAmount).toLocaleString("vi-VN")}đ
                      </strong>
                    </div>
                  </div>

                  {/* Ước tính chia tiền theo đầu người (cảm hứng Playtomic) */}
                  <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-[13px]">
                    <div>
                      <span className="text-slate-500 block">Ước tính chia đầu người</span>
                      <strong className="font-mono font-bold text-slate-900 text-[14px]">
                        ~{Math.ceil(totalPrice / Math.max(1, splitCount)).toLocaleString("vi-VN")}đ / người
                      </strong>
                    </div>
                    <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg p-1">
                      <button
                        type="button"
                        onClick={() => setSplitCount((n) => Math.max(1, n - 1))}
                        aria-label="Giảm số người"
                        className="w-7 h-7 rounded-md hover:bg-slate-100 text-slate-700 font-bold text-[15px] cursor-pointer"
                      >
                        −
                      </button>
                      <span className="min-w-[2.25rem] text-center font-mono font-semibold text-slate-900">
                        {splitCount}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSplitCount((n) => Math.min(40, n + 1))}
                        aria-label="Tăng số người"
                        className="w-7 h-7 rounded-md hover:bg-slate-100 text-slate-700 font-bold text-[15px] cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <p className="text-[13px] text-slate-500 leading-relaxed flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Hủy trước 24h hoàn 100%, trước 6h hoàn 50%. Hỗ trợ đổi lịch nếu mưa lớn.</span>
                  </p>

                  {!user ? (
                    <button
                      type="button"
                      onClick={() => onOpenAuth?.("login", "PLAYER")}
                      className="w-full py-3 px-4 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[14px] flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <Lock className="w-4 h-4" />
                      <span>Đăng nhập để đặt sân</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStartBooking}
                      disabled={isBooking}
                      className="w-full py-3 px-4 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white font-semibold text-[15px] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      {isBooking ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Đang xử lý...</span>
                        </>
                      ) : (
                        <>
                          <span>{fullDayBooking ? "Xác nhận bao sân cả ngày" : "Xác nhận đặt sân"}</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}

              <div className="p-4 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <span className="font-semibold text-[14px] text-slate-900 block">Chủ sân: {venueData.ownerName}</span>
                  <span className="text-[13px] text-slate-500 font-mono block">{venueData.phone}</span>
                </div>
                <a
                  href={`tel:${venueData.phone}`}
                  className="px-3.5 py-2 rounded-lg bg-slate-50 hover:bg-slate-100 text-[#0369a1] border border-slate-200 font-semibold text-[13px] flex items-center gap-1.5 shrink-0"
                >
                  <PhoneCall className="w-4 h-4" />
                  <span>Gọi điện</span>
                </a>
              </div>
            </aside>
          </div>
        </section>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start t-tab-enter">
        {/* CỘT TRÁI: CHỌN NGÀY & BẢNG GIỜ TRỐNG */}
        <main className="lg:col-span-8 space-y-4">
          <div className="bg-white rounded-lg p-4 border border-slate-300 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-[#0369a1]" />
                <span>Chọn Ngày &amp; Khung Giờ Đặt Sân</span>
              </h2>

              {/* Chú thích trạng thái */}
              <div className="flex items-center gap-3 text-[14px] font-semibold flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-slate-700">
                  <span className="w-3 h-3 rounded-sm bg-white border border-slate-400" />
                  Còn trống
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#0369a1]">
                  <span className="w-3 h-3 rounded-sm bg-[#0369a1]" />
                  Đang chọn
                </span>
                <span className="inline-flex items-center gap-1.5 text-amber-700">
                  <span className="w-3 h-3 rounded-sm bg-amber-400" />
                  Chờ khóa ca
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-500">
                  <span className="w-3 h-3 rounded-sm bg-slate-300" />
                  Đã đặt
                </span>
              </div>
            </div>

            {/* Thanh chọn 7 ngày */}
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
              {upcomingDays.map((d) => (
                <button
                  key={d.iso}
                  type="button"
                  onClick={() => {
                    setSelectedDate(d.iso);
                    setFullDayBooking(false);
                  }}
                  className={`py-2 px-2.5 rounded-md border text-center transition-colors cursor-pointer ${
                    selectedDate === d.iso
                      ? "bg-[#0369a1] text-white border-[#0369a1] font-bold"
                      : "bg-slate-50 hover:bg-slate-100 border-slate-300 text-slate-800"
                  }`}
                >
                  <div
                    className={`text-[14px] ${
                      selectedDate === d.iso ? "text-white font-bold" : "text-slate-600 font-semibold"
                    }`}
                  >
                    {d.label}
                  </div>
                  <div className="text-[14px] font-mono font-bold">{d.dateFormatted}</div>
                </button>
              ))}
            </div>

            {/* Dự báo thời tiết & Tình trạng mặt sân theo ngày */}
            <div className="p-3 rounded-lg bg-sky-50/80 border border-sky-200 flex flex-wrap items-center justify-between gap-2.5 text-[13px]">
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <span className="px-2 py-0.5 rounded bg-white border border-sky-300 text-sky-800 font-bold font-mono text-[13px] shrink-0">
                  {weatherHint.icon} {weatherHint.temp}
                </span>
                <span className="text-slate-800">
                  <strong>{selectedDayObj?.label} ({selectedDayObj?.dateFormatted}):</strong>{" "}
                  {weatherHint.badge} • {weatherHint.advice}
                </span>
              </div>
              <span className="text-slate-600 font-medium shrink-0 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse" />
                Hệ thống đèn &amp; thoát nước hoạt động 100%
              </span>
            </div>

            {/* Bộ lọc sân con & khung giờ */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { id: "ALL", label: "Tất cả sân con" },
                  { id: "Sân 7", label: "Sân 7 người" },
                  { id: "Sân 5", label: "Sân 5 người" },
                  { id: "Sân 11", label: "Sân 11 người" },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`px-3 py-1.5 rounded-md text-[14px] font-bold border transition-colors cursor-pointer ${
                      selectedCategory === cat.id
                        ? "bg-slate-800 text-white border-slate-800"
                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[14px] text-slate-600 font-semibold">Khung giờ:</span>
                <CustomSelect
                  aria-label="Lọc giờ đá"
                  value={selectedTimeFilter}
                  onChange={(e) => setSelectedTimeFilter(e.target.value)}
                  className="bg-white px-3 py-1.5 rounded-md border border-slate-300 text-[14px] font-semibold text-slate-800 cursor-pointer"
                >
                  <option value="ALL">Tất cả giờ</option>
                  <option value="PEAK">Giờ cao điểm (17:00 - 20:00)</option>
                  <option value="OFF_PEAK">Giờ thường</option>
                </CustomSelect>
              </div>
            </div>
          </div>

          {/* DANH SÁCH SÂN CON & CÁC CA TRONG NGÀY */}
          <div className="space-y-4">
            {isLoading ? (
              <div className="bg-white rounded-lg p-12 border border-slate-300 text-center space-y-2">
                <RefreshCw className="w-7 h-7 text-[#0369a1] animate-spin mx-auto" />
                <p className="text-[14px] font-semibold text-slate-600">Đang tải lịch ca sân...</p>
              </div>
            ) : matrixError ? (
              <div className="bg-white rounded-xl p-8 border border-rose-200 text-center space-y-3">
                <AlertCircle className="w-7 h-7 mx-auto text-rose-500" />
                <p className="font-semibold text-[15px] text-slate-900">Không thể tải lịch ca sân</p>
                <p className="text-[13px] text-slate-500 max-w-md mx-auto">{matrixError}</p>
                <button
                  type="button"
                  onClick={() => fetchPitchMatrix(selectedDate, fixedSlotDuration, false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-semibold cursor-pointer transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Tải lại lịch sân</span>
                </button>
              </div>
            ) : filteredCourts.length === 0 ? (
              <div className="bg-white rounded-lg p-10 border border-slate-300 text-center text-slate-600 space-y-2">
                <AlertCircle className="w-7 h-7 mx-auto text-slate-400" />
                <p className="font-bold text-[15px]">Không có sân con nào khớp với bộ lọc.</p>
              </div>
            ) : (
              filteredCourts.map((court) => {
                const courtSlots = (court.slots || []).filter((s: any) => {
                  if (selectedTimeFilter === "PEAK") return isPeakSlot(s.time);
                  if (selectedTimeFilter === "OFF_PEAK") return !isPeakSlot(s.time);
                  return true;
                });

                const courtVisual = getPitchVisual(court.type);
                const courtImages = Array.isArray(court.images) && court.images.length > 0
                  ? court.images
                  : [courtVisual.imageUrl];

                return (
                  <div
                    key={court.pitchId}
                    className="p-4 rounded-lg bg-white border border-slate-300 shadow-sm space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2.5 border-b border-slate-200">
                      <div className="flex items-center gap-3">
                        {/* Ảnh Thumbnail Sân Con */}
                        <PitchHoverPreview pitchType={court.type} customTitle={court.pitchName} images={courtImages}>
                          <div className="w-14 h-14 rounded-lg overflow-hidden border border-slate-200 relative shrink-0 cursor-pointer group shadow-2xs">
                            <SafeImage
                              src={courtImages[0] || courtVisual.imageUrl}
                              fallbackSrc={courtVisual.imageUrl}
                              priority
                              alt={court.pitchName}
                              className="w-full h-full object-cover transition-transform duration-300 group-"
                            />
                            <div className="absolute inset-0 bg-black/10 group-hover:bg-transparent transition-colors" />
                            <div className="absolute bottom-0 inset-x-0 bg-slate-900/80 text-center py-0.5 flex items-center justify-center gap-0.5">
                              <span className="text-[13px] font-bold text-white ">{courtVisual.shortLabel}</span>
                              {courtImages.length > 1 && (
                                <span className="text-[13px] text-sky-300 font-bold">({courtImages.length})</span>
                              )}
                            </div>
                          </div>
                        </PitchHoverPreview>

                        <div>
                          <div className="flex items-center gap-2">
                            <PitchHoverPreview pitchType={court.type} customTitle={court.pitchName} images={courtImages}>
                              <span className="font-bold text-base text-slate-900 flex items-center gap-1.5 cursor-pointer hover:text-[#0369a1] transition-colors">
                                <span>{court.pitchName}</span>
                                <Camera className="w-3.5 h-3.5 text-slate-400 hover:text-[#0369a1]" />
                              </span>
                            </PitchHoverPreview>
                            <PitchHoverPreview pitchType={court.type} customTitle={court.pitchName} images={courtImages}>
                              <span className="px-2.5 py-0.5 rounded bg-sky-50 text-[#0369a1] border border-sky-200 text-[13px] font-bold cursor-pointer hover:bg-sky-100 transition-colors">
                                {pitchTypeLabel(court.type)}
                              </span>
                            </PitchHoverPreview>
                            {courtImages.length > 1 && (
                              <span className="text-[13px] text-sky-700 font-bold bg-sky-50 px-2 py-0.5 rounded border border-sky-200 inline-flex items-center gap-1">
                                <Images className="w-3 h-3 text-sky-600" />
                                <span>{courtImages.length} ảnh</span>
                              </span>
                            )}
                          </div>
                          <p className="text-[13px] text-slate-500 mt-0.5">
                            Kích thước: <strong className="text-slate-700 font-mono">{courtVisual.dimensions}</strong> • {courtVisual.surface}
                          </p>
                        </div>
                      </div>
                      <div className="text-[14px] text-slate-600 sm:text-right">
                        <div>
                          Giờ thường:{" "}
                          <strong className="text-slate-900 font-mono">
                            {(court.basePrice / 1000).toLocaleString("vi-VN")}k/giờ
                          </strong>
                        </div>
                        <div>
                          Cao điểm:{" "}
                          <strong className="text-amber-700 font-mono">
                            {(court.peakPrice / 1000).toLocaleString("vi-VN")}k/giờ
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                      {courtSlots.map((slot: any, sIdx: number) => {
                        const isSelected =
                          selectedSlot?.courtName === court.pitchName &&
                          selectedSlot?.time === slot.time;
                        const sLower = String(slot.status || "").toLowerCase();
                        const isBooked =
                          sLower === "booked" ||
                          sLower === "playing" ||
                          sLower === "pending_payment";
                        const isPeak = isPeakSlot(slot.time);
                        const isExpired = isSlotExpired(slot.time, selectedDate);

                        if (isExpired) {
                          return (
                            <div
                              key={sIdx}
                              className="py-2.5 px-2 rounded-md flex flex-col items-center justify-center border bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60"
                              title="Ca này đã qua giờ trong ngày hôm nay"
                            >
                              <span className="font-semibold text-[14px] font-mono line-through">{slot.time}</span>
                              <div className="flex items-center gap-1 mt-0.5 text-[13px] font-medium text-slate-500">
                                <span>Đã qua giờ</span>
                              </div>
                            </div>
                          );
                        }

                        if (isSelected) {
                          return (
                            <button
                              key={sIdx}
                              type="button"
                              onClick={() => setSelectedSlot(null)}
                              className="py-3 px-2 rounded-md bg-[#0369a1] text-white border-2 border-[#0369a1] flex flex-col items-center justify-center cursor-pointer"
                            >
                              <span className="font-bold text-[14px] font-mono">{slot.time}</span>
                              <span className="font-bold text-[14px] mt-0.5">
                                {slot.price} • Đang chọn
                              </span>
                            </button>
                          );
                        }

                        if (isBooked) {
                          const isOwner = isCurrentPitchOwner;
                          const isClub = Boolean(slot.isClubBooking || slot.clubName);
                          const isPending = String(slot.status || "").toLowerCase() === "pending_payment";

                          if (isPending) {
                            const isMyBooking = Boolean(slot.isMyBooking);
                            const isThisActive =
                              pendingSlotItem?.court?.pitchName === court.pitchName &&
                              pendingSlotItem?.slot?.time === slot.time;
                            return (
                              <button
                                key={sIdx}
                                type="button"
                                onClick={() => handlePendingSlotClick(court, slot)}
                                className={`py-2.5 px-2 rounded-md flex flex-col items-center justify-center border cursor-pointer ${
                                  isThisActive
                                    ? "bg-amber-100 border-amber-500 text-amber-950"
                                    : "bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900"
                                }`}
                              >
                                <span className="font-bold text-[14px] font-mono">{slot.time}</span>
                                <span className="text-[14px] font-bold text-amber-800 mt-0.5">
                                  {isMyBooking ? "Đang giữ chỗ" : "Chờ khóa ca"}
                                </span>
                                <span className="text-[14px] text-slate-600">
                                  {isMyBooking
                                    ? "Bấm hủy / xem"
                                    : isOwner
                                    ? "Duyệt / Mở ca"
                                    : "Đăng ký chờ"}
                                </span>
                              </button>
                            );
                          }

                          return (
                            <div
                              key={sIdx}
                              className={`py-2.5 px-2 rounded-md flex flex-col items-center justify-center border cursor-not-allowed ${
                                isClub
                                  ? "bg-slate-100 text-slate-700 border-slate-300"
                                  : "bg-slate-100 text-slate-400 border-slate-200"
                              }`}
                            >
                              <span className="font-semibold text-[14px] font-mono">{slot.time}</span>
                              <div className="flex items-center gap-1 mt-0.5 text-[14px] font-bold">
                                <Lock className="w-3.5 h-3.5" />
                                <span>{isClub ? "CLB bao sân" : "Đã đặt"}</span>
                              </div>
                            </div>
                          );
                        }

                        return (
                          <button
                            key={sIdx}
                            type="button"
                            onClick={() => handleSelectSlot(court, slot)}
                            className="py-3 px-2 rounded-md bg-white hover:bg-sky-50 hover:border-[#0369a1] text-slate-900 border border-slate-300 flex flex-col items-center justify-center transition-colors cursor-pointer"
                          >
                            <span className="font-bold text-[14px] font-mono text-slate-800">
                              {slot.time}
                            </span>
                            <div className="flex items-center gap-1 mt-0.5">
                              <span className="font-bold text-[14px] text-[#0369a1] font-mono">
                                {slot.price}
                              </span>
                              {isPeak && (
                                <span className="text-[14px] text-amber-700 font-semibold">
                                  (Cao điểm)
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </main>

        {/* CỘT PHẢI (BƯỚC 1): TÓM TẮT GỌN — BẤM TIẾP TỤC ĐỂ MỞ TRANG PHIẾU ĐẶT SÂN */}
        <aside className="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
          {selectedSlot ? (
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Receipt className="w-5 h-5 text-[#0369a1]" />
                  <h3 className="font-bold text-[16px] text-slate-900">Phiếu Đặt Sân</h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSlot(null);
                    clearSavedBookingState();
                  }}
                  className="text-[13px] font-semibold text-rose-600 hover:underline cursor-pointer"
                >
                  Bỏ chọn
                </button>
              </div>

              <div className="space-y-2.5 text-[14px]">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Sân con</span>
                  <strong className="text-slate-900 font-semibold">
                    {pitchTypeLabel(selectedSlot.courtName) || selectedSlot.courtName}
                  </strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Ngày đặt</span>
                  <strong className="font-mono text-slate-900 font-semibold">{selectedDate}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Khung giờ</span>
                  <strong className="font-mono text-[#0369a1] font-semibold">
                    {fullDayBooking ? fullDayRange : selectedSlot.time}
                  </strong>
                </div>
                <div className="flex justify-between items-baseline gap-2 pt-3 border-t border-slate-100">
                  <span className="font-semibold text-slate-700">Tạm tính</span>
                  <strong className="text-xl font-bold text-slate-900 font-mono">
                    {totalPrice.toLocaleString("vi-VN")}đ
                  </strong>
                </div>
              </div>

              <button
                type="button"
                onClick={openCheckoutStep}
                className="w-full py-3 px-4 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white font-semibold text-[14px] flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-xs"
              >
                <span>Tiếp tục đặt sân</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <p className="text-[13px] text-slate-500 text-center">
                Chọn dịch vụ kèm theo và thanh toán giữ chỗ ở bước tiếp theo.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-xl p-6 border border-slate-200 text-center space-y-2">
              <Calendar className="w-8 h-8 text-[#0369a1] mx-auto" />
              <h3 className="font-bold text-[15px] text-slate-900">Chưa chọn khung giờ</h3>
              <p className="text-[13px] text-slate-500 leading-relaxed">
                Bấm chọn một khung giờ còn trống bên trái để tiếp tục đặt sân.
              </p>
            </div>
          )}

          {/* Thông tin liên hệ chủ sân */}
          <div className="p-4 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-3">
            <div>
              <span className="font-semibold text-[14px] text-slate-900 block">
                Chủ sân: {venueData.ownerName}
              </span>
              <span className="text-[13px] text-slate-500 font-mono block">
                {venueData.phone}
              </span>
            </div>
            <a
              href={`tel:${venueData.phone}`}
              className="px-3.5 py-2 rounded-lg bg-slate-50 hover:bg-slate-100 text-[#0369a1] border border-slate-200 font-semibold text-[13px] flex items-center gap-1.5 shrink-0"
            >
              <PhoneCall className="w-4 h-4" />
              <span>Gọi điện</span>
            </a>
          </div>
        </aside>
      </div>
      )}

      {/* 4. ĐÁNH GIÁ & NHẬN XÉT SÂN (INLINE) */}
      <section className="bg-white rounded-lg p-4 sm:p-5 border border-slate-300 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Star className="w-5 h-5 text-amber-500 fill-amber-500 shrink-0" />
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Đánh Giá &amp; Nhận Xét Sân
              </h2>
              <p className="text-[13px] text-slate-500">
                Điểm trung bình được tính trực tiếp từ phản hồi của người chơi tại sân
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200">
            <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
            {venueData.reviewsCount > 0 ? (
              <>
                <span className="text-[16px] font-bold text-slate-900">
                  {Number(venueData.rating || 0).toFixed(1)} / 5.0
                </span>
                <span className="text-[13px] font-semibold text-slate-600">
                  ({venueData.reviewsCount} đánh giá)
                </span>
              </>
            ) : (
              <span className="text-[14px] font-bold text-slate-600">
                Chưa có đánh giá
              </span>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmitReview} className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[14px] font-bold text-slate-800">Chấm điểm của bạn:</span>
            <div className="inline-flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setReviewStars(star)}
                  aria-label={`Chọn ${star} sao`}
                  className="p-1 rounded-md hover:bg-amber-50 transition-colors cursor-pointer"
                >
                  <Star
                    className={`w-5 h-5 transition-colors ${
                      star <= reviewStars
                        ? "text-amber-500 fill-amber-500"
                        : "text-slate-300"
                    }`}
                  />
                </button>
              ))}
              <span className="ml-2 text-[13px] font-bold text-amber-700">{reviewStars} sao</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              maxLength={1000}
              placeholder="Chia sẻ trải nghiệm về mặt cỏ, đèn, chỗ gửi xe, thái độ phục vụ"
              className="flex-1 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-[14px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0369a1]"
            />
            <button
              type="submit"
              disabled={submittingReview}
              className="px-4 py-2 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold transition-colors cursor-pointer disabled:opacity-60 shrink-0"
            >
              {submittingReview ? "Đang gửi..." : "Gửi đánh giá"}
            </button>
          </div>
        </form>

        {pitchReviews.length === 0 ? (
          <div className="text-[14px] text-slate-500 py-3 text-center">
            Chưa có nhận xét nào. Hãy là người đầu tiên chia sẻ cảm nhận về sân này
          </div>
        ) : (
          <div className="space-y-2.5">
            {pitchReviews.map((rv: any) => (
              <div
                key={rv.id}
                className="p-3.5 rounded-lg border border-slate-200 bg-white space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-bold text-slate-900">
                      {rv.reviewerName || "Người chơi"}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-amber-500">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`w-3.5 h-3.5 ${
                            s <= Number(rv.stars || 0) ? "fill-amber-500 text-amber-500" : "text-slate-200"
                          }`}
                        />
                      ))}
                    </span>
                  </div>
                  {rv.updatedAt && (
                    <span className="text-[13px] text-slate-400">
                      {new Date(rv.updatedAt).toLocaleDateString("vi-VN")}
                    </span>
                  )}
                </div>
                {rv.comment && (
                  <p className="text-[14px] text-slate-700 leading-relaxed">{rv.comment}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* POPUP XỬ LÝ CA ĐANG GIỮ CHỖ (PENDING_PAYMENT) */}
      {pendingSlotItem && (() => {
        const pCourt = pendingSlotItem.court;
        const pSlot = pendingSlotItem.slot;
        const isMyBooking = Boolean(pSlot.isMyBooking);
        const parsedRawPrice =
          Number(pSlot.totalPrice) ||
          Number(pSlot.rawPrice) ||
          Number(String(pSlot.price || "").replace(/[^\d]/g, "")) * (String(pSlot.price || "").toLowerCase().includes("k") ? 1000 : 1) ||
          0;
        const depositAmt =
          Number(pSlot.depositPaid) ||
          Math.round(parsedRawPrice * (minDepositPercent / 100));
        const closePopup = () => {
          setPendingSlotItem(null);
          setConfirmCancelHold(false);
        };

        return (
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4 t-backdrop-in"
            onClick={closePopup}
          >
            <div
              className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden t-modal-in"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 px-5 py-4 bg-amber-50 border-b border-amber-200">
                <div className="space-y-0.5">
                  <div className="inline-flex items-center gap-1.5 text-[12px] font-bold text-amber-800 uppercase tracking-wide">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{isMyBooking ? "Ca bạn đang giữ chỗ" : "Ca đang chờ xác nhận cọc"}</span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    {pCourt.pitchName} • <span className="font-mono">{pSlot.time}</span>
                  </h3>
                  <p className="text-[13px] text-slate-600">
                    Ngày đá: <strong className="font-mono">{selectedDate}</strong>
                    {pSlot.code ? <> • Mã đơn: <strong className="font-mono">{pSlot.code}</strong></> : null}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closePopup}
                  aria-label="Đóng"
                  className="p-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-amber-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 space-y-4">
                {(isMyBooking || isCurrentPitchOwner) && parsedRawPrice > 0 && (
                  <div className="grid grid-cols-2 gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-[13px]">
                    <div>
                      <span className="text-slate-500 block">Tổng tiền ca</span>
                      <strong className="font-mono text-slate-900 text-[14px]">
                        {parsedRawPrice.toLocaleString("vi-VN")}đ
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Tiền cọc giữ chỗ</span>
                      <strong className="font-mono text-[#0369a1] text-[14px]">
                        {depositAmt.toLocaleString("vi-VN")}đ
                      </strong>
                    </div>
                  </div>
                )}

                {isMyBooking ? (
                  <div className="space-y-3">
                    <p className="text-[14px] text-slate-600 leading-relaxed">
                      Ca này đang được giữ tối đa <strong>15 phút</strong> để chờ chuyển khoản cọc. Bạn có thể mở lại mã VietQR hoặc hủy chọn ca để nhường người khác.
                    </p>
                    {confirmCancelHold ? (
                      <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 space-y-2.5">
                        <p className="text-[13px] font-semibold text-rose-900">
                          Bạn chắc chắn muốn hủy giữ ca <span className="font-mono">{pSlot.time}</span> ({pCourt.pitchName})? Ca sẽ được mở lại cho người khác đặt ngay.
                        </p>
                        <div className="flex items-center gap-2 justify-end">
                          <button
                            type="button"
                            disabled={isProcessingPending}
                            onClick={() => setConfirmCancelHold(false)}
                            className="px-3.5 py-2 rounded-md border border-slate-300 bg-white text-slate-700 text-[13px] font-bold hover:bg-slate-50 cursor-pointer"
                          >
                            Giữ lại
                          </button>
                          <button
                            type="button"
                            disabled={isProcessingPending}
                            onClick={() => handleCustomerCancelHold(pSlot.bookingId)}
                            className="px-3.5 py-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[13px] font-bold disabled:opacity-50 cursor-pointer"
                          >
                            {isProcessingPending ? "Đang hủy..." : "Xác nhận hủy ca"}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() => setConfirmCancelHold(true)}
                          className="flex-1 py-2.5 px-3 rounded-md border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[14px] font-bold cursor-pointer"
                        >
                          Hủy Chọn Ca Này
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBookingConfirmed({
                              id: pSlot.bookingId,
                              code: pSlot.code || "",
                              courtName: pCourt.pitchName,
                              timeSlot: pSlot.time,
                              totalPrice: parsedRawPrice,
                              depositPaid: depositAmt,
                              paymentStatus: pSlot.paymentStatus || "UNPAID",
                            });
                            setTxRefInput("");
                            setProofImageInput("");
                            setProofNoteInput("");
                            setShowQrModal(true);
                            closePopup();
                          }}
                          className="flex-1 py-2.5 px-3 rounded-md bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold cursor-pointer"
                        >
                          Xem Mã Giữ Chỗ
                        </button>
                      </div>
                    )}
                  </div>
                ) : isCurrentPitchOwner ? (
                  <div className="space-y-3">
                    <div className="text-[14px] text-slate-700 space-y-1">
                      <p>Khách đặt: <strong>{pSlot.customer || "Khách"}</strong></p>
                      <p>SĐT: <strong className="font-mono">{pSlot.phone || "N/A"}</strong></p>
                    </div>
                    {confirmCancelHold ? (
                      <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 space-y-2.5">
                        <p className="text-[13px] font-semibold text-rose-900">
                          Xác nhận hủy giữ chỗ và mở lại ca <span className="font-mono">{pSlot.time}</span> cho khách khác?
                        </p>
                        <div className="flex items-center gap-2 justify-end">
                          <button
                            type="button"
                            disabled={isProcessingPending}
                            onClick={() => setConfirmCancelHold(false)}
                            className="px-3.5 py-2 rounded-md border border-slate-300 bg-white text-slate-700 text-[13px] font-bold cursor-pointer"
                          >
                            Quay lại
                          </button>
                          <button
                            type="button"
                            disabled={isProcessingPending}
                            onClick={() => handleOwnerCancelHold(pSlot.bookingId)}
                            className="px-3.5 py-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[13px] font-bold disabled:opacity-50 cursor-pointer"
                          >
                            {isProcessingPending ? "Đang xử lý..." : "Xác nhận mở lại ca"}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          disabled={isProcessingPending}
                          onClick={() => setConfirmCancelHold(true)}
                          className="flex-1 py-2.5 px-3 rounded-md bg-white border border-slate-300 hover:bg-rose-50 text-rose-700 text-[14px] font-bold disabled:opacity-50 cursor-pointer"
                        >
                          Hủy / Mở Lại Ca
                        </button>
                        <button
                          type="button"
                          disabled={isProcessingPending}
                          onClick={() => handleOwnerConfirmDeposit(pSlot.bookingId)}
                          className="flex-1 py-2.5 px-3 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[14px] font-bold disabled:opacity-50 cursor-pointer"
                        >
                          {isProcessingPending ? "Đang duyệt..." : "Xác Nhận Thu Cọc"}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-[14px] text-slate-600 leading-relaxed">
                      Ca này đang có khách giữ chỗ chờ chuyển khoản cọc. Bạn có thể đăng ký vào <strong>hàng chờ</strong> — nếu ca quá 15 phút hoặc khách hủy, hệ thống sẽ ưu tiên thông báo cho tài khoản của bạn.
                    </p>
                    {user ? (
                      <button
                        type="button"
                        disabled={isProcessingPending}
                        onClick={() => handleJoinWaitlistForPending(pCourt, pSlot)}
                        className="w-full py-2.5 px-4 rounded-md bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold disabled:opacity-50 cursor-pointer"
                      >
                        {isProcessingPending ? "Đang đăng ký..." : "Đăng Ký Hàng Chờ"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          closePopup();
                          onOpenAuth?.("login", "PLAYER");
                        }}
                        className="w-full py-2.5 px-4 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[14px] font-bold cursor-pointer"
                      >
                        Đăng Nhập Để Đăng Ký Hàng Chờ
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
