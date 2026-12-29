"use client";

import React, { useState, useEffect, useMemo } from "react";
import SafeImage from "@/components/SafeImage";
import {
  MapPin,
  Clock,
  Star,
  CheckCircle2,
  ChevronRight,
  ShieldCheck,
  ShieldAlert,
  Search,
  Camera,
  Loader2,
  PhoneCall,
  RefreshCw,
  AlertCircle,
  SlidersHorizontal,
  ChevronDown,
  Map,
  LayoutGrid,
  Columns,
  Navigation,
  Heart,
  Sparkles,
  LocateFixed,
} from "lucide-react";

import PitchDetail from "./PitchDetail";
import PitchInteractiveMap from "./PitchInteractiveMap";
import { getAllPitchesApi } from "@/lib/pitchService";
import { pitchTypeLabel, isPeakSlot } from "@/lib/pitchLabels";
import PitchHoverPreview from "@/components/PitchHoverPreview";
import { subscribeToBookingEvents } from "@/lib/realtimeService";
import {
  getFavoritePitchIds,
  toggleFavoritePitch,
  subscribeFavorites,
} from "@/lib/favoritePitchService";
import { toastOk, toastInfo, toastErr } from "@/lib/toast";
import { recommendPitches, AiPitchCluster } from "@/lib/aiService";
import { useSiteConfig } from "@/components/SiteConfigContext";
import CustomSelect from "@/components/CustomSelect";

interface PitchSearchProps {
  user?: any;
  onOpenAuth?: (mode: "login" | "register", role?: "PLAYER" | "OWNER" | "ORGANIZER") => void;
  initialQuickFilter?: { district?: string; sport?: string; timeSlot?: string } | null;
}

const SPORT_CODE_TO_TAB: Record<string, string> = {
  SAN_5: "SAN5",
  SAN_7: "SAN7",
  SAN_11: "SAN11",
  FUTSAL: "FUTSAL",
};

const toSportTabs = (types?: string[] | null): string[] =>
  (types ?? []).map(
    (t) => SPORT_CODE_TO_TAB[String(t).trim().toUpperCase()] ?? String(t).trim().toUpperCase()
  );

const DISTRICT_COORDS: Record<string, { lat: number; lng: number }> = {
  HAI_CHAU: { lat: 16.0544, lng: 108.2202 },
  THANH_KHE: { lat: 16.0620, lng: 108.1880 },
  SON_TRA: { lat: 16.0820, lng: 108.2430 },
  NGU_HANH_SON: { lat: 16.0230, lng: 108.2520 },
  CAM_LE: { lat: 16.0150, lng: 108.1950 },
  LIEN_CHIEU: { lat: 16.0850, lng: 108.1450 },
  HOA_VANG: { lat: 15.9850, lng: 108.1500 },
};

function calcDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function PitchSearch({ user, onOpenAuth, initialQuickFilter }: PitchSearchProps) {
  const { config } = useSiteConfig();
  const isGuest = !user;
  const canSeePrice = config.microUi.showPitchPrice && (!isGuest || config.roles.GUEST.canViewPrices);
  const canSeePhone = config.microUi.showPitchPhone && (!isGuest || config.roles.GUEST.canViewPhone);
  const canSeeMap = config.microUi.showPitchMapBtn && (!isGuest || config.roles.GUEST.canViewMap);
  const canSeeRating = config.microUi.showPitchRating && (!isGuest || config.roles.GUEST.canViewReviews);
  const canSeeAddress = config.microUi.showPitchAddress;
  const canSeeFavorite = config.microUi.showPitchFavorite;
  const showQuickSlots = config.microUi.showPitchQuickSlots;
  const showAmenities = config.microUi.showPitchAmenities;
  const showDistance = config.microUi.showPitchDistance;
  const showAiTag = config.microUi.showPitchAiTag;
  const perPage = config.microUi.pitchesPerPage || 8;
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSport, setSelectedSport] = useState("ALL");
  const [selectedDistrict, setSelectedDistrict] = useState("ALL");
  const [selectedTimeSlotFilter, setSelectedTimeSlotFilter] = useState("ALL");
  const [maxBudget, setMaxBudget] = useState(800000);
  const [minRating, setMinRating] = useState<number>(0);
  const [onlyAvailableTonight, setOnlyAvailableTonight] = useState(false);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [viewMode, setViewMode] = useState<"list" | "map" | "split">("list");
  const [customerGps, setCustomerGps] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [sortMode, setSortMode] = useState<"DEFAULT" | "NEAR_AND_RATED" | "NEAREST" | "TOP_RATED">("DEFAULT");

  // AI Recommender states
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiResultsMap, setAiResultsMap] = useState<Record<string, { score: number; distance: number }>>({});
  const [aiUserGps, setAiUserGps] = useState<{ lat: number; lng: number } | null>(null);
  const [aiDistrict, setAiDistrict] = useState("HAI_CHAU");
  const [aiTargetBudget, setAiTargetBudget] = useState(400000);
  const [aiPitchType, setAiPitchType] = useState("SAN_7");
  const [aiMaxRadiusKm, setAiMaxRadiusKm] = useState<number>(0);
  const [aiTimeSlot, setAiTimeSlot] = useState<"ALL" | "AFTERNOON" | "PEAK" | "NIGHT">("ALL");
  const [aiOnlyAvailable, setAiOnlyAvailable] = useState<boolean>(true);
  const [aiMinRating, setAiMinRating] = useState<number>(0);
  const [aiAmenities, setAiAmenities] = useState<string[]>([]);
  const [aiPriority, setAiPriority] = useState<"BALANCED" | "NEAREST" | "CHEAPEST" | "TOP_RATED">("BALANCED");
  const [aiTopN, setAiTopN] = useState<number>(5);
  const [aiGpsStatus, setAiGpsStatus] = useState<string | null>(null);

  useEffect(() => {
    setFavoriteIds(getFavoritePitchIds(user?.id));
    const unsub = subscribeFavorites((ids) => {
      setFavoriteIds(ids);
    }, user?.id);
    return unsub;
  }, [user?.id]);

  useEffect(() => {
    if (!initialQuickFilter) return;
    if (initialQuickFilter.sport) setSelectedSport(initialQuickFilter.sport);
    if (initialQuickFilter.district) setSelectedDistrict(initialQuickFilter.district);
    if (initialQuickFilter.timeSlot) setSelectedTimeSlotFilter(initialQuickFilter.timeSlot);
    if (
      (initialQuickFilter.district && initialQuickFilter.district !== "ALL") ||
      (initialQuickFilter.timeSlot && initialQuickFilter.timeSlot !== "ALL")
    ) {
      setShowAdvancedFilters(true);
    }
  }, [initialQuickFilter]);

  const hasAdvancedFilters =
    selectedDistrict !== "ALL" ||
    selectedTimeSlotFilter !== "ALL" ||
    maxBudget < 800000 ||
    minRating > 0 ||
    onlyAvailableTonight;

  const [selectedPitchForSlot, setSelectedPitchForSlot] = useState<any>(null);
  const [realPitches, setRealPitches] = useState<any[]>([]);
  const [loadingRealPitches, setLoadingRealPitches] = useState(false);
  const [pitchLoadError, setPitchLoadError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const PITCHES_PER_PAGE = 8;

  useEffect(() => {
    setSelectedPitchForSlot(null);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("pitchId")) {
        url.searchParams.delete("pitchId");
        window.history.replaceState({}, "", url.toString());
      }
    }
  }, [user?.email, user?.id]);

  const handleOpenPitch = (pitch: any) => {
    if (!pitch) return;
    setSelectedPitchForSlot(pitch);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("pitchId", String(pitch.id));
      window.history.pushState({ pitchId: pitch.id }, "", url.toString());
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleBackFromPitch = () => {
    setSelectedPitchForSlot(null);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("pitchId")) {
        url.searchParams.delete("pitchId");
        window.history.pushState({}, "", url.toString());
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      if (typeof window === "undefined") return;
      const params = new URLSearchParams(window.location.search);
      const pid = params.get("pitchId");
      if (!pid) {
        setSelectedPitchForSlot(null);
      } else if (realPitches.length > 0) {
        const found = realPitches.find((p) => String(p.id) === pid);
        if (found) setSelectedPitchForSlot(found);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [realPitches]);

  const fetchPitches = async (retry = true) => {
    setLoadingRealPitches(true);
    setPitchLoadError(null);
    try {
      const data = await getAllPitchesApi();
      if (Array.isArray(data) && data.length > 0) {
        const mapped = data.map((item: any, idx: number) => {
          const rawId = item.id ? item.id.toString().replace(/\D/g, "") : (idx + 1).toString();
          const basePrice = item.avgPricePerHour || item.pricePerHour || 350000;
          const peakPrice = item.peakPricePerHour || Math.round(basePrice * 1.3);
          const openTime = item.openTime || "14:00";
          const closeTime = item.closeTime || "22:30";
          const slotDur = item.slotDurationMinutes || 120;

          const address = item.address || item.area || "Chưa khai báo địa chỉ";
          const pitchName = item.name || "Cụm sân chưa đặt tên";

          const startH = parseInt(openTime.split(":")[0]) || 14;
          const endH = parseInt(closeTime.split(":")[0]) || 22;
          const dynamicSlots: any[] = [];
          const stepMin = slotDur > 0 ? slotDur : 120;
          const openMin = startH * 60;
          const closeMin = endH * 60;
          for (let m = openMin; m + stepMin <= closeMin; m += stepMin) {
            const h = Math.floor(m / 60);
            const mm = m % 60;
            const endTotal = m + stepMin;
            const timeLabel = `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")} - ${String(
              Math.floor(endTotal / 60)
            ).padStart(2, "0")}:${String(endTotal % 60).padStart(2, "0")}`;
            const isPeak = isPeakSlot(timeLabel);
            dynamicSlots.push({
              time: timeLabel,
              price: `${Math.round((isPeak ? peakPrice : basePrice) / 1000)}k`,
              status: "AVAILABLE",
              tag: isPeak ? "Ca Vàng" : "Ca Thường",
            });
          }
          if (dynamicSlots.length === 0) {
            dynamicSlots.push(
              { time: "14:00 - 16:00", price: `${Math.round(basePrice / 1000)}k`, status: "AVAILABLE", tag: "Chiều" },
              { time: "16:00 - 18:00", price: `${Math.round(peakPrice / 1000)}k`, status: "AVAILABLE", tag: "Thường" },
              { time: "18:00 - 20:00", price: `${Math.round(peakPrice / 1000)}k`, status: "AVAILABLE", tag: "Ca Vàng" },
              { time: "20:00 - 22:00", price: `${Math.round(basePrice / 1000)}k`, status: "AVAILABLE", tag: "Ca Tối" }
            );
          }

          const sportTabs: string[] = toSportTabs(item.pitchTypes);
          const sport: string =
            sportTabs.includes("FUTSAL") && /futsal/i.test(String(item.name || ""))
              ? "FUTSAL"
              : sportTabs.includes("SAN11") && /sân 11|11 người/i.test(String(item.name || ""))
              ? "SAN11"
              : sportTabs.includes("SAN7")
              ? "SAN7"
              : sportTabs.includes("SAN5")
              ? "SAN5"
              : sportTabs[0] || "SAN7";

          const districtCode = address.includes("Liên Chiểu")
            ? "LIEN_CHIEU"
            : address.includes("Hải Châu")
            ? "HAI_CHAU"
            : address.includes("Thanh Khê")
            ? "THANH_KHE"
            : address.includes("Sơn Trà")
            ? "SON_TRA"
            : address.includes("Cẩm Lệ")
            ? "CAM_LE"
            : "LIEN_CHIEU";

          const districtName = address.includes("Liên Chiểu")
            ? "Q. Liên Chiểu"
            : address.includes("Hải Châu")
            ? "Q. Hải Châu"
            : address.includes("Thanh Khê")
            ? "Q. Thanh Khê"
            : address.includes("Sơn Trà")
            ? "Q. Sơn Trà"
            : address.includes("Cẩm Lệ")
            ? "Q. Cẩm Lệ"
            : "Đà Nẵng";

          // Phân bổ tọa độ tự nhiên theo khu vực Đà Nẵng nếu cơ sở dữ liệu chưa có tọa độ GPS
          const districtCoords: Record<string, { lat: number; lng: number }> = {
            LIEN_CHIEU: { lat: 16.0688, lng: 108.1500 },
            HAI_CHAU: { lat: 16.0475, lng: 108.2195 },
            THANH_KHE: { lat: 16.0612, lng: 108.1908 },
            SON_TRA: { lat: 16.0715, lng: 108.2435 },
            CAM_LE: { lat: 16.0185, lng: 108.2050 },
          };
          const baseCoord = districtCoords[districtCode] || { lat: 16.0544, lng: 108.2022 };
          const computedLat = item.latitude ?? (baseCoord.lat + ((idx % 5) * 0.003 - 0.006));
          const computedLng = item.longitude ?? (baseCoord.lng + ((idx % 4) * 0.004 - 0.006));

          return {
            id: item.id || `pitch-db-${rawId}`,
            numericId: Number(rawId) || 1,
            name: pitchName,
            address: address,
            latitude: computedLat,
            longitude: computedLng,
            district: districtCode,
            districtName: districtName,
            phone: item.phone || "",
            ownerName: item.ownerName || "",
            openTime: openTime,
            closeTime: closeTime,
            slotDurationMinutes: slotDur,
            sport: sport,
            sportList: sportTabs,
            sportBadge:
              sportTabs.length > 1
                ? sportTabs.map((t) => pitchTypeLabel(t) || t).join(" · ")
                : pitchTypeLabel(sport) || "Sân 7 người",
            rating: Number(item.reviewCount ?? item.reviewsCount ?? 0) > 0 ? Number(item.rating || 0) : 0,
            reviewsCount: Number(item.reviewCount ?? item.reviewsCount ?? 0),
            priceOriginal: basePrice,
            priceDiscounted: basePrice,
            peakPrice: peakPrice,
            pitchTypes: item.pitchTypes && item.pitchTypes.length > 0 ? item.pitchTypes : [],
            amenities: item.amenities && item.amenities.length > 0 ? item.amenities : [],
            imageUrl:
              item.imageUrl ||
              (idx % 2 === 0
                ? "/images/pitch-7.jpg"
                : "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=1000&q=80"),
            timeSlots: dynamicSlots,
          };
        });
        setRealPitches(mapped);

        if (typeof window !== "undefined") {
          const params = new URLSearchParams(window.location.search);
          const pid = params.get("pitchId");
          if (pid) {
            const found = mapped.find((p: any) => String(p.id) === pid);
            if (found) setSelectedPitchForSlot(found);
          }
        }
      }
    } catch {
      if (retry) {
        window.setTimeout(() => fetchPitches(false), 2000);
        return;
      }
      setPitchLoadError("Máy chủ dữ liệu sân đang khởi động lại. Vui lòng bấm tải lại sau ít giây.");
    } finally {
      setLoadingRealPitches(false);
    }
  };

  useEffect(() => {
    fetchPitches();
    const unsubscribe = subscribeToBookingEvents(() => {
      fetchPitches();
    });
    return () => unsubscribe();
  }, []);

  const sportsTabs = [
    { id: "ALL", name: "Tất cả loại sân" },
    { id: "SAN7", name: "Sân 7 người" },
    { id: "SAN5", name: "Sân 5 người" },
    { id: "FUTSAL", name: "Sân Futsal" },
    { id: "SAN11", name: "Sân 11 người" },
  ];

  const districtList = [
    { id: "ALL", name: "Toàn TP. Đà Nẵng" },
    { id: "HAI_CHAU", name: "Quận Hải Châu" },
    { id: "LIEN_CHIEU", name: "Quận Liên Chiểu" },
    { id: "THANH_KHE", name: "Quận Thanh Khê" },
    { id: "CAM_LE", name: "Quận Cẩm Lệ" },
    { id: "SON_TRA", name: "Quận Sơn Trà" },
  ];

  const handleGetGpsLocation = () => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      toastErr("Trình duyệt không hỗ trợ định vị GPS.");
      return;
    }
    setAiGpsStatus("Đang lấy vị trí GPS...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setAiUserGps({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setAiGpsStatus(`Đã nhận GPS: ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`);
        toastOk("Đã xác định vị trí GPS của bạn thành công");
      },
      (err) => {
        console.warn("GPS error:", err);
        setAiGpsStatus("Không lấy được GPS (dùng tọa độ quận đã chọn)");
        toastInfo("Chưa cấp quyền GPS. Hệ thống sẽ dùng tâm vị trí Quận bạn chọn.");
      },
      { timeout: 8000 }
    );
  };

  const handleRunAiRecommendation = async () => {
    if (realPitches.length === 0) {
      toastErr("Chưa có dữ liệu sân để AI phân tích.");
      return;
    }
    try {
      setIsAiLoading(true);
      const targetCoords = aiUserGps || DISTRICT_COORDS[aiDistrict] || { lat: 16.0544, lng: 108.2202 };

      const filterPitches = (strictRadiusAndAmenities: boolean) =>
        realPitches.filter((p: any) => {
          if (aiPitchType !== "ALL") {
            const pTypes: string[] = Array.isArray(p.sportList) && p.sportList.length > 0
              ? p.sportList
              : Array.isArray(p.pitchTypes) && p.pitchTypes.length > 0
              ? p.pitchTypes
              : [p.sport || "SAN_7"];
            const matchesType = pTypes.some(
              (t) => String(t).trim().toUpperCase() === aiPitchType || (SPORT_CODE_TO_TAB[String(t).trim().toUpperCase()] ?? "") === aiPitchType
            );
            if (!matchesType) return false;
          }
          if (strictRadiusAndAmenities && aiMinRating > 0 && Number(p.rating || 0) < aiMinRating) return false;
          if (strictRadiusAndAmenities && aiMaxRadiusKm > 0 && p.latitude != null && p.longitude != null) {
            const d = calcDistanceKm(targetCoords.lat, targetCoords.lng, Number(p.latitude), Number(p.longitude));
            if (d > aiMaxRadiusKm) return false;
          }
          if (aiTimeSlot !== "ALL" || aiOnlyAvailable) {
            const slots: any[] = p.timeSlots ?? [];
            if (slots.length > 0) {
              const hasMatchingSlot = slots.some((s: any) => {
                if (aiOnlyAvailable && s.status !== "AVAILABLE") return false;
                if (aiTimeSlot === "PEAK") return isPeakSlot(s.time);
                if (aiTimeSlot === "AFTERNOON") return /^(14|15|16):/.test(s.time);
                if (aiTimeSlot === "NIGHT") return /^(20|21|22):/.test(s.time);
                return true;
              });
              if (!hasMatchingSlot) return false;
            }
          }
          if (strictRadiusAndAmenities && aiAmenities.length > 0) {
            const pAmenities = (p.amenities || []).map((a: string) => a.toLowerCase());
            const hasAll = aiAmenities.every((req) =>
              pAmenities.some((pa: string) => pa.includes(req.toLowerCase()))
            );
            if (!hasAll) return false;
          }
          return true;
        });

      let usedRelaxed = false;
      let rawCandidates = filterPitches(true);
      if (rawCandidates.length === 0) {
        usedRelaxed = true;
        rawCandidates = filterPitches(false);
      }
      if (rawCandidates.length === 0) {
        usedRelaxed = true;
        rawCandidates = [...realPitches];
      }

      // Khử trùng lặp cụm sân theo tên chuẩn hóa
      const seenNames = new Set<string>();
      const candidates = rawCandidates.filter((p: any) => {
        const key = String(p?.name || p?.id || "").trim().toLowerCase();
        if (!key || seenNames.has(key)) return false;
        seenNames.add(key);
        return true;
      });

      if (candidates.length === 0) {
        toastInfo("Hiện chưa có cụm sân phù hợp trên hệ thống.");
        return;
      }

      // Chuyển đổi dữ liệu sân sang định dạng cho AI Service
      const clusters: AiPitchCluster[] = candidates.map((p: any) => ({
        id: String(p.id),
        name: p.name,
        latitude: Number(p.latitude || targetCoords.lat),
        longitude: Number(p.longitude || targetCoords.lng),
        avg_price_per_hour: Number(p.priceDiscounted || p.priceOriginal || 300000),
        pitch_types: p.pitchTypes || [p.sport || "SAN_7"],
        rating: p.rating && Number(p.rating) > 0 ? Number(p.rating) : 3.5,
        address: p.address,
        image_url: p.imageUrl,
      }));

      // Score ALL candidates before applying aiPriority re-weighting and slicing to Top N
      // so the nearest / cheapest / highest-rated pitch is never dropped prematurely.
      const res = await recommendPitches(clusters, {
        latitude: targetCoords.lat,
        longitude: targetCoords.lng,
        max_budget: aiTargetBudget,
        pitch_type: aiPitchType,
        top_n: clusters.length,
      });

      const effectiveRecs =
        res && res.recommendations && res.recommendations.length > 0
          ? res.recommendations
          : clusters.map((c) => {
              const dist = calcDistanceKm(targetCoords.lat, targetCoords.lng, c.latitude, c.longitude);
              const distScore = Math.max(0, 100 * (1 - dist / 20));
              const price = c.avg_price_per_hour || 300000;
              const budgetScore =
                aiTargetBudget <= 0
                  ? 0
                  : price <= aiTargetBudget
                  ? 100
                  : Math.min(100, Math.max(0, 100 * (1 - (price - aiTargetBudget) / aiTargetBudget)));
              const normTypes = (c.pitch_types || []).map((t) => String(t).trim().toUpperCase());
              const typeScore =
                aiPitchType === "ALL"
                  ? 100
                  : normTypes[0] === aiPitchType
                  ? 100
                  : normTypes.includes(aiPitchType)
                  ? 82
                  : 0;
              const ratingScore = ((c.rating || 3.5) / 5) * 100;
              const total = Math.round(0.32 * distScore + 0.23 * budgetScore + 0.3 * typeScore + 0.15 * ratingScore);
              return { ...c, compatibility_score: total, distance_km: Math.round(dist * 100) / 100 };
            });

      if (effectiveRecs.length > 0) {
        const rankedRecs = effectiveRecs
          .map((item: any) => {
            const dist = Number(item.distance_km ?? 0);
            let score = Number(item.compatibility_score ?? 70);
            if (aiPriority === "NEAREST") {
              score = Math.round(score * 0.55 + Math.max(0, 100 - dist * 8) * 0.45);
            } else if (aiPriority === "CHEAPEST") {
              const priceRatio = Math.max(0, 1 - Number(item.avg_price_per_hour || 300000) / Math.max(aiTargetBudget, 200000));
              score = Math.round(score * 0.55 + (50 + priceRatio * 50) * 0.45);
            } else if (aiPriority === "TOP_RATED") {
              score = Math.round(score * 0.5 + (Number(item.rating || 3.5) / 5) * 100 * 0.5);
            } else {
              score = Math.round(score);
            }
            return {
              id: String(item.id),
              score: Math.min(99, Math.max(10, score)),
              distance: dist,
            };
          })
          .sort((a: { score: number }, b: { score: number }) => b.score - a.score)
          .slice(0, aiTopN);

        const map: Record<string, { score: number; distance: number }> = {};
        rankedRecs.forEach((r: { id: string; score: number; distance: number }) => {
          map[r.id] = { score: r.score, distance: r.distance };
        });
        setSortMode("DEFAULT");
        setAiResultsMap(map);
        toastOk(
          usedRelaxed
            ? `AI đã mở rộng tìm Top ${rankedRecs.length} sân phù hợp nhất.`
            : `AI đã phân tích ${candidates.length} sân và xếp hạng Top ${rankedRecs.length} sân tối ưu.`
        );
      } else {
        toastInfo("Hiện chưa có dữ liệu sân phù hợp.");
      }
    } catch (err) {
      console.error("AI recommend error:", err);
      toastErr("Không thể kết nối dịch vụ AI. Vui lòng kiểm tra lại");
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleFindNearMe = () => {
    if (customerGps && sortMode === "NEAR_AND_RATED") {
      setSortMode("DEFAULT");
      toastInfo("Đã trở về thứ tự hiển thị mặc định.");
      return;
    }
    if (typeof window === "undefined" || !navigator.geolocation) {
      toastErr("Trình duyệt không hỗ trợ định vị GPS.");
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCustomerGps(coords);
        setAiUserGps(coords);
        setSortMode("NEAR_AND_RATED");
        setLocatingGps(false);
        toastOk("Đã định vị GPS hiện tại và sắp xếp sân gần & đánh giá tốt");
      },
      () => {
        setLocatingGps(false);
        toastErr("Không lấy được vị trí GPS (vui lòng cấp quyền vị trí trên trình duyệt).");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleClearAi = () => {
    setAiResultsMap({});
    toastInfo("Đã tắt gợi ý AI, trở về thứ tự hiển thị thông thường.");
  };

  const filteredPitches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = realPitches.filter((p) => {
      if (onlyFavorites && !favoriteIds.includes(Number(p.id))) {
        return false;
      }
      if (q) {
        const matchName = String(p.name || "").toLowerCase().includes(q);
        const matchAddr = String(p.address || "").toLowerCase().includes(q);
        if (!matchName && !matchAddr) return false;
      }
      if (selectedSport !== "ALL" && !(p.sportList ?? [p.sport]).includes(selectedSport)) return false;
      if (selectedDistrict !== "ALL" && p.district !== selectedDistrict) return false;
      if (p.priceDiscounted > maxBudget) return false;
      if (minRating > 0 && Number(p.rating || 0) < minRating) return false;
      if (selectedTimeSlotFilter !== "ALL") {
        const slots: any[] = p.timeSlots ?? [];
        const hit = slots.some((s: any) => {
          if (selectedTimeSlotFilter === "PEAK") return isPeakSlot(s.time);
          if (selectedTimeSlotFilter === "AFTERNOON") return /^(14|15|16):/.test(s.time);
          if (selectedTimeSlotFilter === "NIGHT") return /^(20|21|22):/.test(s.time);
          return true;
        });
        if (!hit) return false;
      }
      if (onlyAvailableTonight) {
        const openTonight = (p.timeSlots ?? []).some(
          (s: any) => s.status === "AVAILABLE" && /^(17|18|19|20|21|22):/.test(s.time)
        );
        if (!openTonight) return false;
      }
      return true;
    });

    // Gắn khoảng cách thật (km) nếu đã định vị được GPS của khách
    const enriched = list.map((p) => {
      if (!customerGps || p.latitude == null || p.longitude == null) return p;
      return {
        ...p,
        distanceKm: calcDistanceKm(customerGps.lat, customerGps.lng, Number(p.latitude), Number(p.longitude)),
      };
    });

    if (sortMode === "NEAR_AND_RATED" && customerGps) {
      return [...enriched].sort((a, b) => {
        const distA = a.distanceKm ?? 999;
        const distB = b.distanceKm ?? 999;
        const scoreA = (Number(a.rating || 0) / 5) * 0.55 + Math.max(0, 1 - distA / 20) * 0.45;
        const scoreB = (Number(b.rating || 0) / 5) * 0.55 + Math.max(0, 1 - distB / 20) * 0.45;
        return scoreB - scoreA;
      });
    }
    if (sortMode === "NEAREST" && customerGps) {
      return [...enriched].sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
    }
    if (sortMode === "TOP_RATED") {
      return [...enriched].sort((a, b) => {
        const rDiff = Number(b.rating || 0) - Number(a.rating || 0);
        if (Math.abs(rDiff) > 0.05) return rDiff;
        if (customerGps) return (a.distanceKm ?? 999) - (b.distanceKm ?? 999);
        return (b.reviewsCount || 0) - (a.reviewsCount || 0);
      });
    }

    // Nếu có kết quả AI xếp hạng, chỉ giữ lại đúng các sân nằm trong Top N AI gợi ý
    if (Object.keys(aiResultsMap).length > 0) {
      return enriched
        .filter((p) => Boolean(aiResultsMap[String(p.id)]))
        .sort((a, b) => {
          const aiA = aiResultsMap[String(a.id)]?.score ?? 0;
          const aiB = aiResultsMap[String(b.id)]?.score ?? 0;
          if (aiB !== aiA) return aiB - aiA;
          const isFavA = favoriteIds.includes(Number(a.id)) ? 1 : 0;
          const isFavB = favoriteIds.includes(Number(b.id)) ? 1 : 0;
          return isFavB - isFavA;
        });
    }

    // Ưu tiên sân yêu thích (thả tim) được đưa lên đầu danh sách
    return [...enriched].sort((a, b) => {
      const isFavA = favoriteIds.includes(Number(a.id)) ? 1 : 0;
      const isFavB = favoriteIds.includes(Number(b.id)) ? 1 : 0;
      return isFavB - isFavA;
    });
  }, [realPitches, searchQuery, selectedSport, selectedDistrict, maxBudget, minRating, selectedTimeSlotFilter, onlyAvailableTonight, onlyFavorites, favoriteIds, aiResultsMap, customerGps, sortMode]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedSport, selectedDistrict, maxBudget, minRating, selectedTimeSlotFilter, onlyAvailableTonight, onlyFavorites, aiResultsMap]);

  const totalPages = Math.ceil(filteredPitches.length / perPage) || 1;
  const paginatedPitches = useMemo(() => {
    const start = (currentPage - 1) * perPage;
    return filteredPitches.slice(start, start + perPage);
  }, [filteredPitches, currentPage, perPage]);

  const resetFilters = () => {
    setSearchQuery("");
    setSelectedSport("ALL");
    setSelectedDistrict("ALL");
    setSelectedTimeSlotFilter("ALL");
    setMaxBudget(800000);
    setOnlyAvailableTonight(false);
    setOnlyFavorites(false);
  };

  if (selectedPitchForSlot) {
    return (
      <PitchDetail
        pitch={selectedPitchForSlot}
        user={user}
        onBack={handleBackFromPitch}
        onOpenAuth={onOpenAuth}
      />
    );
  }

  return (
    <div className="space-y-5 pb-12">
      {toastMsg && (
        <div className="fixed bottom-24 sm:bottom-6 left-3 right-3 sm:left-auto sm:right-6 z-50 flex items-center gap-2 bg-slate-900 text-white px-4 py-3 rounded-lg shadow-lg border border-slate-700">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span className="text-[14px] font-bold">{toastMsg}</span>
        </div>
      )}

      {/* 1. TIÊU ĐỀ TRANG & THANH CÔNG CỤ TRA CỨU SÂN TRUYỀN THỐNG */}
      <section className="bg-white rounded-lg border border-slate-300 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              Đặt Sân Bóng Đá Trực Tuyến
            </h1>
            <p className="text-[14px] text-slate-600 mt-0.5">
              Chọn cụm sân, xem bảng giờ trống thực tế và đặt giữ ca trực tiếp với chủ sân
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-[14px] font-semibold text-slate-600">
              <span>Hiển thị <strong className="text-slate-900">{filteredPitches.length}</strong> cụm sân</span>
            </div>

            {/* Chuyển đổi chế độ: Danh Sách / Bản Đồ / Chia Đôi */}
            <div className="flex items-center rounded-xl border border-slate-300 bg-slate-100 p-1 shadow-xs">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-bold transition-colors cursor-pointer ${
                  viewMode === "list"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Danh Sách</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode("map")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-bold transition-colors cursor-pointer ${
                  viewMode === "map"
                    ? "bg-[#0369a1] text-white shadow-sm font-semibold"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Map className="w-3.5 h-3.5" />
                <span>Bản Đồ</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode("split")}
                className={`hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-bold transition-colors cursor-pointer ${
                  viewMode === "split"
                    ? "bg-[#0369a1] text-white shadow-sm font-semibold"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Columns className="w-3.5 h-3.5" />
                <span>Chia Đôi</span>
              </button>
            </div>
          </div>
        </div>

        {/* HÀNG LỌC CỐT LÕI (GỌN GÀNG, THẤY NGAY SÂN BÓNG) */}
        <div className="space-y-3">
          {/* Hàng trên: Ô tìm kiếm + Nút AI Gợi Ý Sân dài nổi bật */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên sân hoặc tên đường, quận"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-[14px] font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0369a1]"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowAiPanel((v) => !v)}
              className={`sm:min-w-[260px] lg:min-w-[300px] px-4 py-2.5 rounded-lg text-[14px] font-bold border transition-colors flex items-center justify-center gap-2 cursor-pointer shrink-0 ${
                Object.keys(aiResultsMap).length > 0
                  ? "bg-amber-50 text-amber-900 border-amber-300 ring-1 ring-amber-200 shadow-xs"
                  : showAiPanel
                  ? "bg-sky-50 text-[#0369a1] border-sky-300 shadow-xs"
                  : "bg-amber-50/80 text-slate-800 border-amber-300 hover:border-[#0369a1] shadow-2xs"
              }`}
              title="AI Gợi ý cụm sân tối ưu theo nhiều tiêu chí"
            >
              <Sparkles className={`w-4 h-4 ${Object.keys(aiResultsMap).length > 0 ? "text-amber-600 fill-amber-500" : "text-amber-600"}`} />
              <span>AI Gợi Ý Sân {Object.keys(aiResultsMap).length > 0 ? `(${Object.keys(aiResultsMap).length})` : ""}</span>
              <ChevronDown className={`w-4 h-4 transition-transform ${showAiPanel ? "rotate-180" : ""}`} />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1.5 pb-1 max-w-full">
              {sportsTabs.map((tab) => (
                tab.id === "ALL" ? (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSelectedSport(tab.id)}
                    className={`px-3 py-1.5 rounded-md text-[13px] font-bold transition-colors cursor-pointer border shrink-0 whitespace-nowrap ${
                      selectedSport === tab.id
                        ? "bg-[#0369a1] text-white border-[#0369a1]"
                        : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    {tab.name}
                  </button>
                ) : (
                  <PitchHoverPreview key={tab.id} pitchType={tab.id} customTitle={tab.name}>
                    <button
                      type="button"
                      onClick={() => setSelectedSport(tab.id)}
                      className={`px-3 py-1.5 rounded-md text-[13px] font-bold transition-colors cursor-pointer border shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
                        selectedSport === tab.id
                          ? "bg-[#0369a1] text-white border-[#0369a1]"
                          : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
                      }`}
                    >
                      <span>{tab.name}</span>
                    </button>
                  </PitchHoverPreview>
                )
              ))}
            </div>

            <button
              type="button"
              onClick={() => setOnlyFavorites((prev) => !prev)}
              className={`px-3 py-1.5 rounded-md text-[13px] font-bold border transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
                onlyFavorites
                  ? "bg-rose-50 text-rose-700 border-rose-300 ring-1 ring-rose-200"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              }`}
              title="Lọc chỉ các cụm sân đã thả tim yêu thích"
            >
              <Heart className={`w-3.5 h-3.5 ${onlyFavorites ? "fill-rose-500 text-rose-500" : "text-rose-400"}`} />
              <span>Sân yêu thích {favoriteIds.length > 0 ? `(${favoriteIds.length})` : ""}</span>
            </button>

            <button
              type="button"
              onClick={handleFindNearMe}
              disabled={locatingGps}
              className={`px-3 py-1.5 rounded-md text-[13px] font-bold border transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
                sortMode === "NEAR_AND_RATED" && customerGps
                  ? "bg-emerald-50 text-emerald-800 border-emerald-300 ring-1 ring-emerald-200"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              }`}
              title="Định vị vị trí hiện tại để tìm sân gần và đánh giá tốt"
            >
              <Navigation className={`w-3.5 h-3.5 ${locatingGps ? "animate-spin text-[#0369a1]" : "text-[#0369a1]"}`} />
              <span>{locatingGps ? "Đang định vị..." : "Gần tôi · Đánh giá tốt"}</span>
            </button>

            <CustomSelect
              aria-label="Sắp xếp danh sách sân"
              value={sortMode}
              onChange={(e) => {
                const val = e.target.value as "DEFAULT" | "NEAR_AND_RATED" | "NEAREST" | "TOP_RATED";
                if ((val === "NEAR_AND_RATED" || val === "NEAREST") && !customerGps) {
                  handleFindNearMe();
                  return;
                }
                setSortMode(val);
              }}
              className="px-2.5 py-1.5 rounded-md text-[13px] font-bold border border-slate-300 bg-white text-slate-700 focus:outline-none focus:border-[#0369a1] cursor-pointer shrink-0"
            >
              <option value="DEFAULT">Sắp xếp: Mặc định</option>
              <option value="NEAR_AND_RATED">Gần &amp; Đánh giá tốt</option>
              <option value="NEAREST">Gần nhất</option>
              <option value="TOP_RATED">Đánh giá cao nhất</option>
            </CustomSelect>

            <button
              type="button"
              onClick={() => setShowAdvancedFilters((v) => !v)}
              className={`px-3 py-1.5 rounded-md text-[13px] font-bold border transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
                hasAdvancedFilters
                  ? "bg-sky-50 text-[#0369a1] border-sky-300"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Bộ lọc</span>
              {hasAdvancedFilters && (
                <span className="w-2 h-2 rounded-full bg-[#0369a1]" />
              )}
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  showAdvancedFilters ? "rotate-180" : ""
                }`}
              />
            </button>

            {(searchQuery || selectedSport !== "ALL" || hasAdvancedFilters) && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-[13px] font-bold text-rose-600 hover:underline cursor-pointer shrink-0 px-2"
              >
                Đặt lại
              </button>
            )}
          </div>
        </div>

        {/* BẢNG ĐIỀU KHIỂN AI GỢI Ý CỤM SÂN TỐI ƯU (INLINE ZERO-MODAL) */}
        {showAiPanel && (
          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4 t-tab-enter shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <span className="p-2 rounded-xl bg-sky-50 border border-sky-200 text-[#0369a1] shrink-0">
                  <Sparkles className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-[16px] font-bold text-slate-900">
                    AI Gợi Ý Cụm Sân
                  </h3>
                  <p className="text-[13px] text-slate-500">
                    Chấm điểm theo khoảng cách GPS, loại sân, ngân sách, đánh giá và tiện ích
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-center">
                {Object.keys(aiResultsMap).length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAi}
                    className="px-3 py-1.5 rounded-lg text-[13px] font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition-colors cursor-pointer"
                  >
                    ✕ Tắt chế độ AI
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowAiPanel(false)}
                  className="px-3 py-1.5 rounded-lg text-[13px] font-bold text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Thu gọn
                </button>
              </div>
            </div>

            {/* Hàng 1: Vị trí, Bán kính, Loại sân, Khung giờ */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-[13px]">
              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-700">
                  Vị trí của bạn
                </label>
                <button
                  type="button"
                  onClick={handleGetGpsLocation}
                  className="w-full px-3 py-2 rounded-lg border border-sky-300 bg-white hover:bg-sky-50 text-[#0369a1] font-bold flex items-center justify-center gap-1.5 cursor-pointer text-[13px] transition-colors"
                >
                  <LocateFixed className="w-4 h-4 text-[#0369a1]" />
                  <span>{aiUserGps ? "Cập nhật lại GPS" : "Dùng GPS hiện tại"}</span>
                </button>
                {aiGpsStatus && (
                  <p className="text-[13px] text-slate-600 truncate" title={aiGpsStatus}>
                    {aiGpsStatus}
                  </p>
                )}
                {!aiUserGps && (
                  <CustomSelect
                    aria-label="Quận trung tâm"
                    value={aiDistrict}
                    onChange={(e) => setAiDistrict(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-800 text-[13px]"
                  >
                    <option value="HAI_CHAU">Quận Hải Châu (Trung tâm)</option>
                    <option value="THANH_KHE">Quận Thanh Khê</option>
                    <option value="SON_TRA">Quận Sơn Trà</option>
                    <option value="NGU_HANH_SON">Quận Ngũ Hành Sơn</option>
                    <option value="CAM_LE">Quận Cẩm Lệ</option>
                    <option value="LIEN_CHIEU">Quận Liên Chiểu</option>
                  </CustomSelect>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-700">
                  Bán kính tìm kiếm
                </label>
                <CustomSelect
                  aria-label="Bán kính tối đa"
                  value={aiMaxRadiusKm}
                  onChange={(e) => setAiMaxRadiusKm(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-800 text-[13px] cursor-pointer"
                >
                  <option value={0}>Không giới hạn khoảng cách</option>
                  <option value={3}>Trong bán kính 3 km</option>
                  <option value={5}>Trong bán kính 5 km</option>
                  <option value={10}>Trong bán kính 10 km</option>
                </CustomSelect>
                <p className="text-[13px] text-slate-500">
                  Tính theo tọa độ GPS thực tế của từng sân
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-700">
                  Loại sân mong muốn
                </label>
                <CustomSelect
                  aria-label="Loại sân AI"
                  value={aiPitchType}
                  onChange={(e) => setAiPitchType(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-800 text-[13px] cursor-pointer"
                >
                  <option value="ALL">Tất cả loại sân</option>
                  <option value="SAN_5">Sân 5 người (Cỏ nhân tạo)</option>
                  <option value="SAN_7">Sân 7 người (Phổ biến)</option>
                  <option value="SAN_11">Sân 11 người (Tiêu chuẩn)</option>
                  <option value="FUTSAL">Sân Futsal trong nhà</option>
                </CustomSelect>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-700">
                  Khung giờ mong muốn
                </label>
                <CustomSelect
                  aria-label="Khung giờ AI"
                  value={aiTimeSlot}
                  onChange={(e) => setAiTimeSlot(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-800 text-[13px] cursor-pointer"
                >
                  <option value="ALL">Mọi khung giờ trong ngày</option>
                  <option value="AFTERNOON">Ca chiều (14:00 - 17:00)</option>
                  <option value="PEAK">Giờ vàng (17:00 - 20:00)</option>
                  <option value="NIGHT">Ca tối muộn (20:00 - 22:30)</option>
                </CustomSelect>
                <label className="inline-flex items-center gap-2 text-[13px] font-semibold text-slate-700 cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={aiOnlyAvailable}
                    onChange={(e) => setAiOnlyAvailable(e.target.checked)}
                    className="w-4 h-4 accent-[#0369a1] rounded cursor-pointer"
                  />
                  <span>Chỉ gợi ý sân còn ca trống</span>
                </label>
              </div>
            </div>

            {/* Hàng 2: Ngân sách, Số sao tối thiểu, Ưu tiên AI, Top N */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-[13px]">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[13px] font-semibold text-slate-700">
                    Ngân sách tối đa / giờ
                  </label>
                  <span className="font-mono font-bold text-[#0369a1] text-[13px]">
                    {aiTargetBudget.toLocaleString("vi-VN")}đ
                  </span>
                </div>
                <input
                  type="range"
                  min={200000}
                  max={800000}
                  step={50000}
                  value={aiTargetBudget}
                  onChange={(e) => setAiTargetBudget(Number(e.target.value))}
                  className="w-full accent-[#0369a1] cursor-pointer"
                />
                <div className="flex justify-between text-[13px] text-slate-600 font-mono">
                  <span>200k</span>
                  <span>500k</span>
                  <span>800k</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-700">
                  Đánh giá tối thiểu
                </label>
                <CustomSelect
                  aria-label="Số sao tối thiểu AI"
                  value={aiMinRating}
                  onChange={(e) => setAiMinRating(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-800 text-[13px] cursor-pointer"
                >
                  <option value={0}>Mọi mức sao</option>
                  <option value={4}>Từ 4.0★ trở lên</option>
                  <option value={4.5}>Từ 4.5★ trở lên</option>
                  <option value={4.8}>Từ 4.8★ trở lên</option>
                </CustomSelect>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-700">
                  Ưu tiên xếp hạng
                </label>
                <CustomSelect
                  aria-label="Ưu tiên xếp hạng AI"
                  value={aiPriority}
                  onChange={(e) => setAiPriority(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-800 text-[13px] cursor-pointer"
                >
                  <option value="BALANCED">Cân bằng mọi tiêu chí</option>
                  <option value="NEAREST">Ưu tiên gần vị trí nhất</option>
                  <option value="CHEAPEST">Ưu tiên giá tiết kiệm nhất</option>
                  <option value="TOP_RATED">Ưu tiên đánh giá cao nhất</option>
                </CustomSelect>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-700">
                  Số kết quả hiển thị
                </label>
                <CustomSelect
                  aria-label="Số lượng sân gợi ý"
                  value={aiTopN}
                  onChange={(e) => setAiTopN(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-800 text-[13px] cursor-pointer"
                >
                  <option value={3}>Top 3 sân phù hợp nhất</option>
                  <option value={5}>Top 5 sân phù hợp nhất</option>
                  <option value={8}>Top 8 sân phù hợp nhất</option>
                </CustomSelect>
              </div>
            </div>

            {/* Hàng 3: Tiện ích ưu tiên + Nút chạy AI lớn */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pt-3 border-t border-slate-100">
              <div className="space-y-2 flex-1">
                <label className="block text-[13px] font-semibold text-slate-700">
                  Tiện ích ưu tiên
                </label>
                <div className="flex flex-wrap gap-2">
                  {["Đèn chiếu sáng", "Bãi xe", "Phòng thay đồ", "Căng tin", "Nước uống", "WiFi"].map((am) => {
                    const active = aiAmenities.includes(am);
                    return (
                      <button
                        key={am}
                        type="button"
                        onClick={() =>
                          setAiAmenities((prev) =>
                            prev.includes(am) ? prev.filter((x) => x !== am) : [...prev, am]
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg text-[13px] font-semibold border transition-colors cursor-pointer ${
                          active
                            ? "bg-[#0369a1] text-white border-[#0369a1]"
                            : "bg-white text-slate-700 border-slate-300 hover:bg-sky-50"
                        }`}
                      >
                        {am}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setAiMaxRadiusKm(0);
                    setAiTimeSlot("ALL");
                    setAiOnlyAvailable(true);
                    setAiMinRating(0);
                    setAiAmenities([]);
                    setAiPriority("BALANCED");
                    setAiTopN(5);
                    setAiTargetBudget(400000);
                  }}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-[13px] cursor-pointer"
                >
                  Đặt lại tiêu chí
                </button>
                <button
                  type="button"
                  onClick={handleRunAiRecommendation}
                  disabled={isAiLoading}
                  className="px-6 py-2.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[14px] flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isAiLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Đang tính toán...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 text-white" />
                      <span>Phân Tích &amp; Gợi Ý Sân Ngay</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {Object.keys(aiResultsMap).length > 0 && (
              <div className="p-2.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-900 text-[13px] flex items-center justify-between gap-2">
                <span>
                  ✓ Đã xếp hạng theo điểm tương thích AI. Các sân phù hợp nhất đang hiển thị ở vị trí đầu tiên kèm huy hiệu điểm số.
                </span>
              </div>
            )}
          </div>
        )}

        {/* BỘ LỌC NÂNG CAO (CHỈ HIỆN KHI BẤM XEM THÊM - PROGRESSIVE DISCLOSURE) */}
        {showAdvancedFilters && (
          <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[13px] animate-fade-in">
            <div>
              <label className="block text-[13px] font-bold text-slate-600 mb-1">Khu Vực (Quận)</label>
              <CustomSelect
                aria-label="Khu vực"
                value={selectedDistrict}
                onChange={(e) => setSelectedDistrict(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#0369a1] cursor-pointer"
              >
                {districtList.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </CustomSelect>
            </div>

            <div>
              <label className="block text-[13px] font-bold text-slate-600 mb-1">Khung Giờ Thi Đấu</label>
              <CustomSelect
                aria-label="Khung giờ"
                value={selectedTimeSlotFilter}
                onChange={(e) => setSelectedTimeSlotFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#0369a1] cursor-pointer"
              >
                <option value="ALL">Tất cả khung giờ</option>
                <option value="PEAK">Giờ cao điểm (17:00 - 20:00)</option>
                <option value="AFTERNOON">Ca chiều (14:00 - 17:00)</option>
                <option value="NIGHT">Ca tối (20:00 - 22:30)</option>
              </CustomSelect>
            </div>

            <div>
              <label className="block text-[13px] font-bold text-slate-600 mb-1">Mức Giá Tối Đa</label>
              <CustomSelect
                aria-label="Mức giá tối đa"
                value={maxBudget}
                onChange={(e) => setMaxBudget(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-md border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#0369a1] cursor-pointer"
              >
                <option value={800000}>Mọi mức giá</option>
                <option value={300000}>Dưới 300.000đ/giờ</option>
                <option value={400000}>Dưới 400.000đ/giờ</option>
                <option value={500000}>Dưới 500.000đ/giờ</option>
              </CustomSelect>
            </div>

            <div>
              <label className="block text-[13px] font-bold text-slate-600 mb-1">Số Sao Tối Thiểu</label>
              <CustomSelect
                aria-label="Số sao tối thiểu"
                value={minRating}
                onChange={(e) => setMinRating(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-md border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#0369a1] cursor-pointer"
              >
                <option value={0}>Mọi mức sao</option>
                <option value={4}>Từ 4.0★ trở lên</option>
                <option value={4.5}>Từ 4.5★ trở lên</option>
                <option value={4.8}>Từ 4.8★ trở lên</option>
              </CustomSelect>
            </div>

            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-[13px] font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyAvailableTonight}
                  onChange={(e) => setOnlyAvailableTonight(e.target.checked)}
                  className="w-4 h-4 accent-[#0369a1] rounded cursor-pointer"
                />
                <span>Chỉ ca trống tối nay</span>
              </label>
            </div>
          </div>
        )}
      </section>

      {/* 2. THÔNG BÁO LỖI KẾT NỐI (NẾU CÓ) */}
      {pitchLoadError && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3.5">
          <div className="flex items-center gap-2 text-[14px] font-bold text-amber-900">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{pitchLoadError}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchPitches(false)}
            disabled={loadingRealPitches}
            className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0369a1] text-white text-[14px] font-bold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingRealPitches ? "animate-spin" : ""}`} />
            <span>Thử lại</span>
          </button>
        </div>
      )}

      {/* 3. DANH SÁCH CỤM SÂN (LƯỚI 2 CỘT RỘNG RÃI, 8 SÂN / TRANG) */}
      {loadingRealPitches ? (
        <div className="bg-white rounded-lg p-12 border border-slate-300 text-center space-y-2">
          <Loader2 className="w-7 h-7 text-[#0369a1] animate-spin mx-auto" />
          <p className="text-[15px] font-semibold text-slate-600">Đang tải danh sách cụm sân...</p>
        </div>
      ) : pitchLoadError && realPitches.length === 0 ? (
        <div className="bg-white rounded-xl p-10 border border-rose-200 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900">Không thể tải danh sách sân</h3>
            <p className="text-[14px] text-slate-600 max-w-md mx-auto">{pitchLoadError}</p>
          </div>
          <button
            type="button"
            onClick={() => fetchPitches(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-semibold cursor-pointer transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Tải lại danh sách sân</span>
          </button>
        </div>
      ) : filteredPitches.length === 0 ? (
        <div className="bg-white rounded-lg p-10 border border-slate-300 text-center space-y-3">
          <MapPin className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900">Không tìm thấy cụm sân phù hợp</h3>
            <p className="text-[14px] text-slate-600">
              Vui lòng thử chọn quận khác hoặc mở rộng bộ lọc tìm kiếm.
            </p>
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="px-4 py-2 rounded-md bg-[#0369a1] text-white text-[14px] font-bold cursor-pointer"
          >
            Xem tất cả sân
          </button>
        </div>
      ) : viewMode === "map" ? (
        <div className="space-y-4">
          <PitchInteractiveMap
            pitches={filteredPitches}
            onSelectPitch={(p) => {
              const matched = realPitches.find((rp) => String(rp.id) === String(p.id));
              if (matched) handleOpenPitch(matched);
            }}
            selectedPitchId={selectedPitchForSlot?.id}
            height="620px"
          />
        </div>
      ) : viewMode === "split" ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-5 space-y-3">
            {paginatedPitches.map((pitch) => {
              const isFav = favoriteIds.includes(Number(pitch.id));
              return (
              <article
                key={pitch.id}
                className={`bg-white rounded-xl overflow-hidden border transition-colors p-3.5 space-y-2.5 shadow-xs ${
                  isFav ? "border-rose-300 ring-1 ring-rose-200" : "border-slate-300 hover:border-[#0369a1]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded bg-sky-50 text-[#0369a1] font-bold text-[13px] border border-sky-200">
                        {pitch.districtName}
                      </span>
                      {aiResultsMap[String(pitch.id)] && (
                        <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-900 font-bold text-[13px] border border-amber-300 flex items-center gap-1 shadow-2xs">
                          <Sparkles className="w-3 h-3 text-amber-600 fill-amber-500" />
                          <span>AI: {aiResultsMap[String(pitch.id)].score}% ({aiResultsMap[String(pitch.id)].distance} km)</span>
                        </span>
                      )}
                      {isFav && (
                        <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-bold text-[13px] border border-rose-200 flex items-center gap-1">
                          <Heart className="w-3 h-3 fill-rose-500 text-rose-500" />
                          <span>Sân yêu thích</span>
                        </span>
                      )}
                    </div>
                    <PitchHoverPreview pitchType={pitch.pitchTypes?.[0] || pitch.sportBadge} customTitle={pitch.name} customImageUrl={pitch.imageUrl}>
                      <h3
                        onClick={() => handleOpenPitch(pitch)}
                        className="text-[15px] font-bold text-slate-900 hover:text-[#0369a1] cursor-pointer mt-1 truncate"
                      >
                        {pitch.name}
                      </h3>
                    </PitchHoverPreview>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const res = toggleFavoritePitch(pitch.id, user?.id);
                        if (res.isFavorite) {
                          toastOk(`Đã thêm "${pitch.name}" vào sân yêu thích!`);
                        } else {
                          toastInfo(`Đã bỏ "${pitch.name}" khỏi sân yêu thích.`);
                        }
                      }}
                      className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                        isFav
                          ? "bg-rose-50 text-rose-600 border-rose-200"
                          : "bg-white text-slate-400 hover:text-rose-500 border-slate-200"
                      }`}
                      title={isFav ? "Bỏ yêu thích sân này" : "Thêm vào sân yêu thích"}
                    >
                      <Heart className={`w-3.5 h-3.5 ${isFav ? "fill-rose-500 text-rose-500" : ""}`} />
                    </button>
                    {canSeeRating ? (
                      (pitch.reviewsCount || 0) > 0 && Number(pitch.rating || 0) > 0 ? (
                        <span
                          className="inline-flex items-center gap-1 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded text-[13px] font-bold text-slate-900 shrink-0"
                          title={`${Number(pitch.rating).toFixed(1)} sao (${pitch.reviewsCount} đánh giá)`}
                        >
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                          <span>{Number(pitch.rating).toFixed(1)}</span>
                          <span className="font-normal text-slate-500">({pitch.reviewsCount})</span>
                        </span>
                      ) : (
                        <span className="text-[13px] font-medium text-slate-400 shrink-0">
                          Mới
                        </span>
                      )
                    ) : null}
                  </div>
                </div>

                {canSeeAddress && (
                <p className="text-[13px] text-slate-600 truncate flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{pitch.address}</span>
                  {showDistance && typeof pitch.distanceKm === "number" && (
                    <span className="shrink-0 ml-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                      Cách {pitch.distanceKm.toFixed(1)} km
                    </span>
                  )}
                </p>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  {canSeePrice ? (
                    <span className="text-[14px] font-mono font-bold text-[#0369a1]">
                      {pitch.priceDiscounted.toLocaleString("vi-VN")}đ/h
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenAuth?.("login", "PLAYER")}
                      className="text-[13px] font-bold text-[#0369a1] hover:underline cursor-pointer"
                    >
                      Đăng nhập xem giá
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleOpenPitch(pitch)}
                    className="px-3 py-1.5 rounded-lg bg-[#0369a1] text-white font-bold text-[13px] hover:bg-[#075985] flex items-center gap-1 cursor-pointer"
                  >
                    <span>Chọn Ca</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
              );
            })}
          </div>

          {canSeeMap && (
          <div className="xl:col-span-7 sticky top-24">
            <PitchInteractiveMap
              pitches={filteredPitches}
              onSelectPitch={(p) => {
                const matched = realPitches.find((rp) => String(rp.id) === String(p.id));
                if (matched) handleOpenPitch(matched);
              }}
              selectedPitchId={selectedPitchForSlot?.id}
              height="620px"
            />
          </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {paginatedPitches.map((pitch) => {
            const isFav = favoriteIds.includes(Number(pitch.id));
            return (
            <article
              key={pitch.id}
              className={`bg-white rounded-lg overflow-hidden border transition-colors flex flex-col sm:flex-row ${
                isFav ? "border-rose-300 ring-1 ring-rose-200" : "border-slate-300 hover:border-[#0369a1]"
              }`}
            >
              {/* Cột Ảnh Sân - Hover toàn bộ ảnh để xem phóng to */}
              <PitchHoverPreview pitchType={pitch.pitchTypes?.[0] || pitch.sportBadge} customTitle={pitch.name} customImageUrl={pitch.imageUrl} className="sm:w-2/5 shrink-0 block">
                <div
                  onClick={() => handleOpenPitch(pitch)}
                  className="w-full relative min-h-[180px] sm:min-h-[210px] h-full bg-slate-900 cursor-pointer overflow-hidden group"
                >
                  <SafeImage
                    src={pitch.imageUrl}
                    alt={pitch.name}
                    className="w-full h-full object-cover transition-transform duration-300 group-"
                  />
                  <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1">
                    <span className="px-2.5 py-0.5 rounded bg-slate-900/90 text-white font-bold text-[13px] flex items-center gap-1.5 shadow-xs">
                      <Camera className="w-3.5 h-3.5 text-sky-400" />
                      <span>{pitch.pitchTypes?.[0] ? pitchTypeLabel(pitch.pitchTypes[0]) : pitch.sportBadge}</span>
                    </span>
                    {isFav && (
                      <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold text-[13px] flex items-center gap-1 shadow-xs">
                        <Heart className="w-3 h-3 fill-white text-white" />
                        <span>Sân yêu thích</span>
                      </span>
                    )}
                  </div>

                  {/* Nút thả tim sân yêu thích */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const res = toggleFavoritePitch(pitch.id, user?.id);
                      if (res.isFavorite) {
                        toastOk(`Đã thêm "${pitch.name}" vào sân yêu thích!`);
                      } else {
                        toastInfo(`Đã bỏ "${pitch.name}" khỏi sân yêu thích.`);
                      }
                    }}
                    className={`absolute top-2.5 right-2.5 z-10 p-1.5 rounded-lg backdrop-blur-md shadow-xs transition-transform active:scale-90 cursor-pointer ${
                      isFav
                        ? "bg-rose-50 text-rose-600 border border-rose-200"
                        : "bg-slate-900/80 text-white/80 hover:text-rose-400 border border-white/20"
                    }`}
                    title={isFav ? "Bỏ yêu thích sân này" : "Thêm vào sân yêu thích"}
                  >
                    <Heart className={`w-4 h-4 ${isFav ? "fill-rose-500 text-rose-500" : ""}`} />
                  </button>

                  <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between text-white text-[14px] font-semibold bg-slate-900/80 px-2.5 py-1 rounded">
                    <span className="truncate">{pitch.districtName}</span>
                    <span className="font-mono shrink-0">
                      {pitch.openTime} - {pitch.closeTime}
                    </span>
                  </div>
                </div>
              </PitchHoverPreview>

              {/* Cột Thông Tin & Chọn Giờ Nhanh */}
              <div className="sm:w-3/5 p-4 flex flex-col justify-between space-y-3 min-w-0">
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <PitchHoverPreview pitchType={pitch.pitchTypes?.[0] || pitch.sportBadge} customTitle={pitch.name} customImageUrl={pitch.imageUrl}>
                      <h2
                        onClick={() => handleOpenPitch(pitch)}
                        className="text-base sm:text-lg font-bold text-slate-900 hover:text-[#0369a1] cursor-pointer leading-snug line-clamp-2"
                      >
                        {pitch.name}
                      </h2>
                    </PitchHoverPreview>
                    {canSeeRating ? (
                      (pitch.reviewsCount || 0) > 0 && Number(pitch.rating || 0) > 0 ? (
                        <span
                          className="inline-flex items-center gap-1 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded text-[13px] font-bold text-slate-900 shrink-0"
                          title={`${Number(pitch.rating).toFixed(1)} sao (${pitch.reviewsCount} đánh giá)`}
                        >
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                          <span>{Number(pitch.rating).toFixed(1)}</span>
                          <span className="font-normal text-slate-500">({pitch.reviewsCount})</span>
                        </span>
                      ) : (
                        <span className="text-[13px] font-medium text-slate-400 shrink-0">
                          Mới
                        </span>
                      )
                    ) : null}
                  </div>

                  {showAiTag && aiResultsMap[String(pitch.id)] && (
                    <div className="inline-flex items-center gap-1.5 bg-amber-50 border border-amber-300 text-amber-900 px-2.5 py-0.5 rounded-full text-[13px] font-bold shadow-2xs self-start">
                      <Sparkles className="w-3.5 h-3.5 text-amber-600 fill-amber-500" />
                      <span>AI Khuyên Chọn • {aiResultsMap[String(pitch.id)].score}% phù hợp ({aiResultsMap[String(pitch.id)].distance} km)</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3">
                    {canSeeAddress && (
                    <p className="text-[14px] text-slate-600 flex items-center gap-1.5 min-w-0 flex-1 pr-1">
                      <MapPin className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="truncate">{pitch.address}</span>
                    </p>
                    )}
                    {showDistance && typeof pitch.distanceKm === "number" && (
                      <span className="shrink-0 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[13px] font-bold">
                        Cách {pitch.distanceKm.toFixed(1)} km
                      </span>
                    )}
                    {canSeeMap && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setViewMode("map");
                      }}
                      className="text-[13px] text-[#0369a1] font-bold hover:underline shrink-0 flex items-center gap-0.5 cursor-pointer"
                      title="Xem vị trí sân trên bản đồ"
                    >
                      <Map className="w-3.5 h-3.5" />
                      <span>Bản đồ</span>
                    </button>
                    )}
                  </div>

                  {canSeePhone && pitch.phone && (
                    <p className="text-[14px] text-slate-600 flex items-center gap-1.5">
                      <PhoneCall className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>Liên hệ: <strong className="text-slate-800 font-mono">{pitch.phone}</strong></span>
                    </p>
                  )}

                </div>

                {/* Giá tiền & Nút đặt sân */}
                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-200">
                  <div>
                    {canSeePrice ? (
                      <>
                        <span className="text-[14px] text-slate-500 block">Giá thuê từ</span>
                        <div className="flex items-baseline gap-1">
                          <span className="text-lg font-bold text-[#0369a1] font-mono">
                            {pitch.priceDiscounted.toLocaleString("vi-VN")}đ
                          </span>
                          <span className="text-[14px] text-slate-600">/giờ</span>
                        </div>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenAuth?.("login", "PLAYER")}
                        className="text-[14px] font-bold text-[#0369a1] hover:underline cursor-pointer"
                      >
                        Đăng nhập để xem giá thuê sân
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenPitch(pitch)}
                    className="px-4 py-2 rounded-md bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[14px] flex items-center gap-1 cursor-pointer"
                  >
                    <span>{config.microUi.pitchBookBtnText || "Chọn Ca Đặt Sân"}</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </article>
            );
          })}
        </div>
      )}

      {/* 4. PHÂN TRANG (8 SÂN / TRANG) */}
      {totalPages > 1 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-300 bg-white p-3.5 rounded-lg border">
          <span className="text-[14px] text-slate-600 font-semibold">
            Trang <strong>{currentPage}</strong> / {totalPages} (Tổng {filteredPitches.length} cụm sân)
          </span>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              disabled={currentPage === 1}
              onClick={() => {
                setCurrentPage((p) => Math.max(1, p - 1));
                window.scrollTo({ top: 150, behavior: "smooth" });
              }}
              className="px-3 py-1.5 rounded-md border border-slate-300 text-[14px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              Trang trước
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
              <button
                key={page}
                type="button"
                onClick={() => {
                  setCurrentPage(page);
                  window.scrollTo({ top: 150, behavior: "smooth" });
                }}
                className={`w-9 h-9 rounded-md text-[14px] font-bold cursor-pointer ${
                  currentPage === page
                    ? "bg-[#0369a1] text-white"
                    : "border border-slate-300 text-slate-700 hover:bg-slate-50"
                }`}
              >
                {page}
              </button>
            ))}
            <button
              type="button"
              disabled={currentPage === totalPages}
              onClick={() => {
                setCurrentPage((p) => Math.min(totalPages, p + 1));
                window.scrollTo({ top: 150, behavior: "smooth" });
              }}
              className="px-3 py-1.5 rounded-md border border-slate-300 text-[14px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              Trang sau
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
