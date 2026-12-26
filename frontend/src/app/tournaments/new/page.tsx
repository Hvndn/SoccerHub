"use client";
import CustomSelect from "@/components/CustomSelect";

import React, { Suspense, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import WizardStepper from "@/components/WizardStepper";
import WizardPageShell from "@/components/WizardPageShell";
import { createTournament, sportLabel, formatLabel } from "@/lib/tournamentService";
import { useAuth } from "@/context/AuthContext";
import { useSiteConfig } from "@/components/SiteConfigContext";
import { getMyPitchesApi, getAllPitchesApi, type PitchModel } from "@/lib/pitchService";
import AvatarUploader from "@/components/AvatarUploader";
import SafeImage from "@/components/SafeImage";
import {
 ArrowLeft,
 ArrowRight,
 CheckCircle2,
 ChevronRight,
 RefreshCw,
 Trophy,
} from "lucide-react";

const STEPS = [
 { label: "Thông tin cơ bản", hint: "Tên giải & môn thi đấu" },
 { label: "Thể thức & quy mô", hint: "Loại trực tiếp / vòng tròn" },
 { label: "Thời gian & địa điểm", hint: "Ngày đấu & sân đăng cai" },
 { label: "Giải thưởng & xác nhận", hint: "Duyệt & công bố" },
];

const SPORT_OPTIONS = ["SAN_7", "SAN_5", "SAN_11", "FUTSAL"] as const;
const inputCls =
 "w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm outline-none focus:ring-2 focus:ring-[#0369a1] focus:border-emerald-500";
const labelCls = "block text-[14px] font-bold text-slate-700 mb-1.5";
const errCls = "mt-1 text-[14px] font-semibold text-rose-600 ";

/** "2026-11-28" -> "28/11/2026" (định dạng ngày kiểu Việt Nam). */
/** "190020262035" -> "1900 2026 2035" (nhóm 4 số kiểu Việt Nam). */
function formatAccountNumber(v?: string) {
  const d = (v ?? "").replace(/\D/g, "");
  if (!d) return "";
  return d.replace(/(\d{4})(?=\d)/g, "$1 ").trim();
}

function fmtDate(iso?: string) {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

function isValidDate(s: string) {
 return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(s + "T00:00:00").getTime());
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDays(iso: string, days: number): string {
  try {
    const d = new Date(iso + "T00:00:00");
    d.setDate(d.getDate() + days);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  } catch {
    return "";
  }
}

export default function NewTournamentPage() {
 return (
  <Suspense fallback={<div className="p-4 sm:p-8 text-sm text-slate-500">Đang tải…</div>}>
  <main>
 <NewTournamentWizard />
  </main>
  </Suspense>
 );
}

function NewTournamentWizard() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [maxReached, setMaxReached] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<number | null>(null);
  const { user, isLoading: authLoading } = useAuth();
  const { config: siteConfig } = useSiteConfig();
  const [pitches, setPitches] = useState<PitchModel[]>([]);
  const [loadingPitches, setLoadingPitches] = useState(false);
  const isOwner = user?.role === "OWNER";
  const isAdmin = user?.role === "ADMIN";
  const isOrganizer = user?.role === "ORGANIZER";
  const canCreateTournament = isOwner || isAdmin || (isOrganizer && siteConfig.roles.ORGANIZER.canCreateTournament);
  const todayStr = useMemo(() => getTodayIso(), []);

  const handleStartDateChange = (val: string) => {
    setForm((f) => {
      const next = { ...f, startDate: val };
      if (isValidDate(val)) {
        // Gợi ý hạn đăng ký: trước 3 ngày (hoặc hôm nay) nếu chưa nhập hoặc vượt quá ngày khởi tranh
        if (!f.registrationDeadline || f.registrationDeadline > val) {
          const suggestedDeadline = addDays(val, -3);
          next.registrationDeadline = suggestedDeadline >= todayStr ? suggestedDeadline : todayStr;
        }
        // Gợi ý ngày bế mạc: sau 7 ngày nếu chưa nhập hoặc trước ngày khởi tranh
        if (!f.endDate || f.endDate < val) {
          next.endDate = addDays(val, 7);
        }
      }
      return next;
    });
    setErrors((errs) => {
      const next = { ...errs };
      delete next.startDate;
      delete next.endDate;
      delete next.registrationDeadline;
      return next;
    });
  };

 React.useEffect(() => {
    let isMounted = true;
    setLoadingPitches(true);
    // Nếu là chủ sân (OWNER) -> chỉ lấy cụm sân của chính chủ sân đó
    // Nếu là ORGANIZER hoặc vai trò khác -> lấy tất cả các sân công khai trên hệ thống
    const fetcher = isOwner ? getMyPitchesApi() : getAllPitchesApi();
    fetcher
      .then((data) => {
        if (!isMounted) return;
        const list = Array.isArray(data) ? data : [];
        setPitches(list);
        if (list.length > 0) {
          const primaryPitch = list[0];
          setForm((f) => ({
            ...f,
            pitchName: f.pitchName || primaryPitch.name || "",
            location: f.location || primaryPitch.area || primaryPitch.address || "",
            bankCode: f.bankCode || (primaryPitch as any).bankCode || "",
            bankAccount: f.bankAccount || (primaryPitch as any).bankAccount || "",
            accountName: f.accountName || (primaryPitch as any).accountName || "",
          }));
        }
      })
      .catch((err) => {
        console.error("Lỗi nạp danh sách sân cho giải:", err);
      })
      .finally(() => {
        if (isMounted) setLoadingPitches(false);
      });
    return () => {
      isMounted = false;
    };
  }, [isOwner, user?.id]);

 const [form, setForm] = useState({
 title: "",
 description: "",
 sportType: "SAN_7",
 format: "KNOCKOUT",
 totalTeams: 8,
 pitchName: "",
 location: "",
 startDate: "",
 endDate: "",
 registrationDeadline: "",
 prizePool: 30000000,
 entryFee: 1500000,
 bankCode: "",
 bankAccount: "",
 accountName: "",
 bannerUrl: "/images/copa-action.png",
  // Quyền tham gia: PUBLIC (ai cũng đăng ký được) | INVITE_ONLY (chỉ email được mời)
  joinMode: "PUBLIC" as "PUBLIC" | "INVITE_ONLY",
 });

 const set = (k: keyof typeof form, v: string | number) => {
 setForm((f) => ({ ...f, [k]: v }));
 setErrors((e) => {
 if (!e[k]) return e;
 const next = { ...e };
 delete next[k];
 return next;
 });
 };

 const validateStep = (s: number): boolean => {
 const e: Record<string, string> = {};
 if (s === 0) {
 if (form.title.trim().length < 6) e.title = "Tên giải phải có ít nhất 6 ký tự.";
 }
 if (s === 1) {
    if (isOwner && Number(form.totalTeams) > 16) {
      e.totalTeams = "Tài khoản Chủ Sân hỗ trợ tạo giải tối đa 16 đội.";
    }
 }
 if (s === 2) {
    if (!form.pitchName.trim()) {
      e.pitchName = isOwner && pitches.length === 0
        ? "Bạn chưa có cụm sân nào. Vui lòng tạo cụm sân trước khi mở giải."
        : "Vui lòng chọn cụm sân đăng cai.";
    }
    if (!form.location.trim()) {
      e.location = "Vui lòng nhập khu vực tổ chức.";
    }
    // Validation ngày khởi tranh
    if (!form.startDate) {
      e.startDate = "Vui lòng chọn ngày khởi tranh.";
    } else if (!isValidDate(form.startDate)) {
      e.startDate = "Ngày khởi tranh không hợp lệ.";
    } else if (form.startDate < todayStr) {
      e.startDate = "Ngày khởi tranh không thể ở quá khứ (tối thiểu từ hôm nay).";
    }

    // Validation ngày bế mạc
    if (form.endDate) {
      if (!isValidDate(form.endDate)) {
        e.endDate = "Ngày bế mạc chưa hợp lệ.";
      } else if (isValidDate(form.startDate) && form.endDate < form.startDate) {
        e.endDate = "Ngày bế mạc phải bằng hoặc sau ngày khởi tranh.";
      } else if (isValidDate(form.startDate) && addDays(form.startDate, 365) < form.endDate) {
        e.endDate = "Thời gian giải đấu kéo dài tối đa là 1 năm.";
      }
    }

    // Validation hạn đăng ký
    if (form.registrationDeadline) {
      if (!isValidDate(form.registrationDeadline)) {
        e.registrationDeadline = "Hạn đăng ký chưa hợp lệ.";
      } else if (form.registrationDeadline < todayStr) {
        e.registrationDeadline = "Hạn đăng ký không thể ở quá khứ.";
      } else if (isValidDate(form.startDate) && form.registrationDeadline > form.startDate) {
        e.registrationDeadline = "Hạn đăng ký phải trước hoặc bằng ngày khởi tranh.";
      }
    }
  }
 if (s === 3) {
 if (Number(form.prizePool) < 0) e.prizePool = "Quỹ thưởng không được âm.";
 if (Number(form.entryFee) < 0) e.entryFee = "Lệ phí không được âm.";
 if (form.bankCode && !form.bankAccount.trim()) e.bankAccount = "Nhập số tài khoản.";
 }
 setErrors(e);
 return Object.keys(e).length === 0;
 };

 const goNext = () => {
 if (!validateStep(step)) return;
 const next = Math.min(step + 1, STEPS.length - 1);
 setStep(next);
 setMaxReached((m) => Math.max(m, next));
 window.scrollTo({ top: 0, behavior: "smooth" });
 };

 const goBack = () => {
 setStep((s) => Math.max(0, s - 1));
 window.scrollTo({ top: 0, behavior: "smooth" });
 };

 const handleSubmit = async () => {
  // Validate TUNG BUOC theo thu tu va nhay ve DUNG buoc dang loi — truoc day goi
  // nhieu validateStep() lien nhau nen setErrors bi ghi de va buoc nhay sai
  // (buoc 3 loi nhung nhay ve buoc 2) => nguoi dung khong thay thong bao loi nao.
  if (!validateStep(0)) {
  setStep(0);
  return;
  }
  if (!validateStep(1)) {
  setStep(1);
  return;
  }
  if (!validateStep(2)) {
  setStep(2);
  return;
  }
  if (!validateStep(3)) {
  setStep(3);
  return;
  }
 try {
 setSubmitting(true);
 setSubmitError(null);
 const created = await createTournament({
 title: form.title.trim(),
 description:
 form.description.trim() ||
 `Giải đấu bóng đá phong trào ${sportLabel(form.sportType)} tổ chức tại ${form.pitchName.trim()}.`,
 sportType: form.sportType,
 format: form.format,
 pitchName: form.pitchName.trim(),
 location: form.location.trim(),
 totalTeams: Number(form.totalTeams),
 prizePool: Number(form.prizePool),
 entryFee: Number(form.entryFee),
 bankCode: form.bankCode.trim() || undefined,
 bankAccount: form.bankAccount.trim() || undefined,
 accountName: form.accountName.trim() || undefined,
 startDate: form.startDate,
 endDate: form.endDate || form.startDate,
 registrationDeadline: form.registrationDeadline || form.startDate,
 bannerUrl: form.bannerUrl,
  joinMode: form.joinMode,
 status: "OPEN",
 });
 setCreatedId(created?.id ?? null);
 } catch (err: any) {
 setSubmitError(err?.message || "Tạo giải đấu không thành công, vui lòng thử lại.");
 } finally {
 setSubmitting(false);
 }
 };

 if (!authLoading && !canCreateTournament) {
   return (
     <WizardPageShell
       onBack={() => router.push("/?tab=tournaments")}
       backLabel="Về danh sách giải"
       crumb="Tạo giải đấu mới"
       title="Không có quyền tạo giải đấu"
       subtitle="Chức năng khởi tạo giải đấu chỉ dành cho Chủ Sân (OWNER), Ban Tổ Chức (BTC) và Quản trị viên (ADMIN)."
     >
       <div className="p-6 sm:p-8 rounded-2xl bg-white border border-amber-200 text-center space-y-3">
         <Trophy className="w-10 h-10 text-amber-600 mx-auto" />
         <h2 className="text-lg font-bold text-slate-900">
           {!user ? "Vui lòng đăng nhập để tạo giải đấu" : "Tài khoản hiện tại không có quyền mở giải"}
         </h2>
         <p className="text-sm text-slate-600 max-w-md mx-auto">
           {!user
             ? "Hãy đăng nhập bằng tài khoản Chủ Sân hoặc Ban Tổ Chức (BTC) để khởi tạo và điều hành giải đấu."
             : isOrganizer
             ? "Quản trị viên hiện đang tạm khóa quyền tạo giải mới của Ban Tổ Chức."
             : "Tài khoản Cầu Thủ chỉ hỗ trợ đăng ký tham gia giải. Vui lòng chuyển sang tài khoản Chủ Sân hoặc BTC."}
         </p>
         <div className="flex flex-wrap justify-center gap-2.5 pt-2">
           <a
             href="/?tab=tournaments"
             className="px-5 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white text-sm font-bold transition-colors"
           >
             Xem danh sách giải đấu
           </a>
         </div>
       </div>
     </WizardPageShell>
   );
 }

 return (
 <WizardPageShell
 onBack={() => {
   if (typeof window !== "undefined" && window.history.length > 1) {
     router.back();
   } else {
     router.push(isOwner ? "/?tab=admin" : user?.role === "ORGANIZER" ? "/?tab=organizer" : "/?tab=tournaments");
   }
 }}
 backLabel="Quay lại"
 crumb="Tạo giải đấu mới"
 title="Khởi tạo giải đấu bóng đá mới"
 subtitle="Hoàn tất 4 bước để công bố giải lên hệ thống Turfzone & CSDL thật."
 >
 <WizardStepper
 steps={STEPS}
 current={step}
 maxReached={maxReached}
 onGo={(i) => {
 setStep(i);
 window.scrollTo({ top: 0, behavior: "smooth" });
 }}
 />

 {/* Success state */}
        {createdId !== null ? (
          <div className="p-4 sm:p-8 rounded-2xl bg-white border border-sky-200 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-sky-700 mx-auto" />
            <h2 className="text-lg font-bold text-slate-900 ">
              Công bố giải đấu thành công
            </h2>
            <p className="text-[14px] sm:text-sm text-slate-500">
              Giải <strong className="text-slate-900 ">“{form.title}”</strong> đã được
              lưu vào hệ thống và sẵn sàng tiếp nhận các đội bóng đăng ký.
            </p>
            <div className="flex flex-wrap justify-center gap-2.5 pt-2">
              {isOwner || isOrganizer || isAdmin ? (
                <>
                  <a
                    href={`/?tab=organizer&tournamentId=${createdId}`}
                    className="px-5 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold transition-colors active:scale-95 shadow-sm"
                  >
                    Vào Điều Hành Giải Vừa Tạo
                  </a>
                  <a
                    href={`/?tab=tournaments&tournamentId=${createdId}`}
                    className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[14px] font-bold transition-colors border border-slate-200"
                  >
                    Xem Trang Công Khai (Cầu Thủ)
                  </a>
                </>
              ) : (
                <a
                  href={`/?tab=tournaments&tournamentId=${createdId}`}
                  className="px-5 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold transition-colors active:scale-95 shadow-sm"
                >
                  Xem Danh Sách Giải Đấu
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  setCreatedId(null);
                  setForm((f) => ({ ...f, title: "", description: "" }));
                  setStep(0);
                  setMaxReached(0);
                }}
                className="px-5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-[14px] font-bold transition-colors border border-slate-200"
              >
                Tạo giải khác
              </button>
            </div>
          </div>
        ) : (
 <div className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-7">
 {/* key={step} để replay animation fade mỗi lần sang bước mới */}
 <div key={step} className="animate-fade-in-up">
 {/* STEP 1 */}
 {step === 0 && (
 <div className="space-y-4">
 <div>
 <label htmlFor="t-title" className={labelCls}>Tên Giải Đấu *</label>
 <input
 id="t-title"
 type="text"
 value={form.title}
 onChange={(e) => set("title", e.target.value)}
 placeholder="Ví dụ: Cúp Tứ Hùng Phủi Hòa Xuân Mùa Hè 2026"
 className={inputCls}
 />
 {errors.title && <p className={errCls}>{errors.title}</p>}
 </div>
 <div>
 <label htmlFor="t-desc" className={labelCls}>Mô Tả Giải Đấu</label>
 <textarea
 id="t-desc"
 rows={3}
 value={form.description}
 onChange={(e) => set("description", e.target.value)}
 placeholder="Thể lệ nổi bật, đối tượng tham dự, điểm nhấn của giải"
 className={inputCls}
 />
 </div>
 <div>
 <label htmlFor="t-sport" className={labelCls}>Môn / Thể Thức Sân *</label>
 <CustomSelect
 id="t-sport"
 value={form.sportType}
 onChange={(e) => set("sportType", e.target.value)}
 className={inputCls}
 >
 {SPORT_OPTIONS.map((s) => (
 <option key={s} value={s}>{sportLabel(s)}</option>
 ))}
 </CustomSelect>
 </div>

 <div>
 <label className={labelCls}>Ảnh Bìa / Banner Giải Đấu</label>
 <div className="space-y-3">
   <div className="relative h-44 sm:h-52 w-full rounded-2xl bg-slate-900 overflow-hidden border border-slate-200 shadow-xs">
     <SafeImage
       src={form.bannerUrl || "/images/copa-action.png"}
       alt="Ảnh bìa giải đấu"
       className="w-full h-full object-cover brightness-90"
     />
     <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />
     <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between pointer-events-none">
       <span className="text-white font-bold text-[14px]">
         {form.title || "Tên giải đấu của bạn"}
       </span>
       <span className="px-2.5 py-1 rounded bg-black/60 backdrop-blur text-white text-[13px] font-bold border border-white/20">
         Xem trước ảnh bìa
       </span>
     </div>
   </div>

   <div className="flex flex-wrap items-center justify-between gap-2.5">
     <div className="flex items-center gap-2">
       <AvatarUploader
         compact
         onUploaded={(url) => set("bannerUrl", url)}
         label="Tải ảnh bìa từ máy"
       />
       {form.bannerUrl && (
         <button
           type="button"
           onClick={() => set("bannerUrl", "/images/copa-action.png")}
           className="px-3 py-1.5 rounded-xl border border-slate-300 text-slate-600 text-[13px] font-bold hover:bg-slate-100 cursor-pointer"
         >
           Đặt lại mặc định
         </button>
       )}
     </div>

     <div className="flex items-center gap-1.5">
       <span className="text-[13px] text-slate-500 font-semibold">Gợi ý ảnh đẹp:</span>
       <button
         type="button"
         onClick={() => set("bannerUrl", "/images/copa-action.png")}
         className={`px-2.5 py-1 rounded-lg text-[13px] font-bold border cursor-pointer ${
           form.bannerUrl === "/images/copa-action.png"
             ? "bg-[#0369a1] text-white border-[#0369a1]"
             : "bg-slate-50 text-slate-700 border-slate-200"
         }`}
       >
         Tranh chấp
       </button>
       <button
         type="button"
         onClick={() => set("bannerUrl", "/images/epic-goal-player.png")}
         className={`px-2.5 py-1 rounded-lg text-[13px] font-bold border cursor-pointer ${
           form.bannerUrl === "/images/epic-goal-player.png"
             ? "bg-[#0369a1] text-white border-[#0369a1]"
             : "bg-slate-50 text-slate-700 border-slate-200"
         }`}
       >
         Vô địch
       </button>
       <button
         type="button"
         onClick={() => set("bannerUrl", "/images/pitch-7.jpg")}
         className={`px-2.5 py-1 rounded-lg text-[13px] font-bold border cursor-pointer ${
           form.bannerUrl === "/images/pitch-7.jpg"
             ? "bg-[#0369a1] text-white border-[#0369a1]"
             : "bg-slate-50 text-slate-700 border-slate-200"
         }`}
       >
         Sân đêm
       </button>
     </div>
   </div>
 </div>
 </div>
 </div>
 )}

 {/* STEP 2 */}
 {step === 1 && (
 <div className="space-y-4">
 <div>
 <span className={labelCls}>Hình Thức Thi Đấu *</span>
 <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
 {["KNOCKOUT", "GROUP_STAGE", "ROUND_ROBIN"].map((f) => (
 <button
 key={f}
 type="button"
 onClick={() => set("format", f)}
 aria-pressed={form.format === f}
 className={`p-4 rounded-xl border-2 text-left transition-colors ${
 form.format === f
 ? "border-emerald-600 bg-sky-50 "
 : "border-slate-200 hover:border-slate-300"
 }`}
 >
 <span className="block text-sm font-bold text-slate-900 ">
 {f === "KNOCKOUT"
 ? "Loại trực tiếp"
 : f === "GROUP_STAGE"
 ? "Chia bảng & Loại trực tiếp"
 : "Vòng tròn tính điểm"}
 </span>
 <span className="block mt-1 text-[14px] text-slate-500">
 {f === "KNOCKOUT"
 ? "Thua là loại — kịch tính, phù hợp cúp ngắn ngày."
 : f === "GROUP_STAGE"
 ? "Chia bảng A, B... đá vòng tròn chọn đội vào Bán kết / Chung kết."
 : "Đá vòng tròn 1 lượt — công bằng, phù hợp league dài hơi."}
 </span>
 </button>
 ))}
 </div>
 </div>
 <div>
 <label htmlFor="t-total" className={labelCls}>Quy Mô Số Đội *</label>
 <CustomSelect
 id="t-total"
 value={isOwner && form.totalTeams > 16 ? 16 : form.totalTeams}
 onChange={(e) => set("totalTeams", Number(e.target.value))}
 className={inputCls}
 >
 <option value={4}>4 đội (Giải giao hữu tứ hùng)</option>
 <option value={6}>6 đội (Vòng tròn / 2 bảng 3 đội)</option>
 <option value={8}>8 đội (Tứ kết loại trực tiếp / 2 bảng)</option>
 <option value={12}>12 đội (3 bảng hoặc 4 bảng 3 đội)</option>
 <option value={16}>16 đội (Vòng bảng + loại trực tiếp)</option>
 {!isOwner && (
  <>
   <option value={24}>24 đội (Giải liên cụm sân • Đặc quyền BTC)</option>
   <option value={32}>32 đội (Giải mở rộng quy mô • Đặc quyền BTC)</option>
  </>
 )}
 </CustomSelect>
 {isOwner && (
  <p className="mt-1.5 text-[13px] text-amber-700 font-medium">
   Tài khoản Chủ Sân hỗ trợ mở giải tối đa 16 đội tại cụm sân nhà. Quy mô 24–32 đội đa sân dành riêng cho Ban Tổ Chức (BTC).
  </p>
 )}
 {form.format === "KNOCKOUT" && ![4, 8, 16, 32].includes(Number(form.totalTeams)) && (
  <p className="mt-1.5 text-[13px] text-sky-800 bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-1.5 font-medium">
   Lưu ý thể thức loại trực tiếp: với {form.totalTeams} đội (không phải lũy thừa của 2), khi bốc thăm hệ thống sẽ tự tạo suất miễn đấu (BYE) ở vòng 1.
  </p>
 )}
 </div>

  <div>
  <label className={labelCls}>Quyền Tham Gia *</label>
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
  <button
  type="button"
  onClick={() => set("joinMode", "PUBLIC")}
  aria-pressed={form.joinMode === "PUBLIC"}
  className={`p-3.5 rounded-xl border-2 text-left transition-colors ${
  form.joinMode === "PUBLIC"
   ? "border-emerald-500 bg-emerald-50"
   : "border-slate-200 bg-white hover:border-emerald-300"
  }`}
  >
  <span className="block text-[14px] font-bold text-slate-900">Ai cũng có thể tham gia</span>
  <span className="block text-[14px] text-slate-500 mt-1 leading-relaxed">
  Mọi người có tài khoản đều đăng ký đội thi được.
  </span>
  </button>
  <button
  type="button"
  onClick={() => set("joinMode", "INVITE_ONLY")}
  aria-pressed={form.joinMode === "INVITE_ONLY"}
  className={`p-3.5 rounded-xl border-2 text-left transition-colors ${
  form.joinMode === "INVITE_ONLY"
   ? "border-amber-500 bg-amber-50"
   : "border-slate-200 bg-white hover:border-amber-300"
  }`}
  >
  <span className="block text-[14px] font-bold text-slate-900">Chỉ ai được mời qua email</span>
  <span className="block text-[14px] text-slate-500 mt-1 leading-relaxed">
  Giải kín — BTC sẽ mời từng email sau khi tạo giải.
  </span>
  </button>
  </div>
  {form.joinMode === "INVITE_ONLY" && (
  <p className="text-[14px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-2 leading-relaxed">
  Sau khi tạo giải, mở tab “Điều Hành Giải Đấu › Quyền Tham Gia” để thêm danh sách email được mời.
  </p>
  )}
  </div>
  </div>
  )}
 {/* STEP 3 */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {true && (
                <div>
                  <label htmlFor="t-pitch" className={labelCls}>
                    {isOwner ? "Chọn Cụm Sân Của Bạn Đăng Cai *" : "Chọn Cụm Sân Đối Tác Đăng Cai *"}
                  </label>
                  {pitches.length > 0 ? (
                    <CustomSelect
                      id="t-pitch"
                      value={form.pitchName}
                      onChange={(e) => {
                        const val = e.target.value;
                        const selectedPitch = pitches.find((p) => p.name === val);
                        setForm((f) => ({
                          ...f,
                          pitchName: val,
                          location: selectedPitch ? (selectedPitch.area || selectedPitch.address || f.location) : f.location,
                          bankCode: (selectedPitch as any)?.bankCode || f.bankCode,
                          bankAccount: (selectedPitch as any)?.bankAccount || f.bankAccount,
                          accountName: (selectedPitch as any)?.accountName || f.accountName,
                        }));
                        setErrors((errs) => {
                          const next = { ...errs };
                          delete next.pitchName;
                          return next;
                        });
                      }}
                      className={inputCls}
                    >
                      <option value="">{isOwner ? "-- Chọn cụm sân của bạn --" : "-- Chọn cụm sân đối tác đăng cai --"}</option>
                      {pitches.map((p) => (
                        <option key={p.id} value={p.name}>
                          {p.name} {p.area ? `(${p.area})` : p.address ? `(${p.address})` : ""}
                        </option>
                      ))}
                    </CustomSelect>
                  ) : (
                    <input
                      id="t-pitch"
                      type="text"
                      value={form.pitchName}
                      onChange={(e) => set("pitchName", e.target.value)}
                      placeholder={loadingPitches ? "Đang tải danh sách sân..." : "Ví dụ: Cụm Sân Chuyên Việt"}
                      className={inputCls}
                    />
                  )}
                  {errors.pitchName && <p className={errCls}>{errors.pitchName}</p>}
                </div>
              )}

              <div>
                <label htmlFor="t-loc" className={labelCls}>Địa Điểm Khu Vực *</label>
                <input
                  id="t-loc"
                  type="text"
                  value={form.location}
                  onChange={(e) => set("location", e.target.value)}
                  placeholder="Ví dụ: Q. Hải Châu, Đà Nẵng"
                  className={inputCls}
                />
                {errors.location && <p className={errCls}>{errors.location}</p>}
              </div>
            </div>
 <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
 <div>
                  <label htmlFor="t-start" className={labelCls}>Ngày Khởi Tranh *</label>
                  <input
                    id="t-start"
                    type="date"
                    min={todayStr}
                    value={form.startDate}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    className={inputCls}
                  />
                  {errors.startDate && <p className={errCls}>{errors.startDate}</p>}
                </div>
                <div>
                  <label htmlFor="t-end" className={labelCls}>Ngày Bế Mạc</label>
                  <input
                    id="t-end"
                    type="date"
                    min={form.startDate || todayStr}
                    value={form.endDate}
                    onChange={(e) => set("endDate", e.target.value)}
                    className={inputCls}
                  />
                  {errors.endDate && <p className={errCls}>{errors.endDate}</p>}
                </div>
                <div>
                  <label htmlFor="t-deadline" className={labelCls}>Hạn Đăng Ký</label>
                  <input
                    id="t-deadline"
                    type="date"
                    min={todayStr}
                    max={form.startDate || undefined}
                    value={form.registrationDeadline}
                    onChange={(e) => set("registrationDeadline", e.target.value)}
                    className={inputCls}
                  />
                  {errors.registrationDeadline && <p className={errCls}>{errors.registrationDeadline}</p>}
                </div>
 </div>
 </div>
 )}

 {/* STEP 4 */}
 {step === 3 && (
 <div className="space-y-4">
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div>
 <label htmlFor="t-prize" className={labelCls}>Tổng Quỹ Thưởng (VNĐ)</label>
 <input
 id="t-prize"
 type="number"
 min={0}
 step={1000000}
 value={form.prizePool}
 onChange={(e) => set("prizePool", Number(e.target.value))}
 className={`${inputCls} font-mono font-bold`}
 />
 {errors.prizePool && <p className={errCls}>{errors.prizePool}</p>}
 </div>
 <div>
 <label htmlFor="t-fee" className={labelCls}>Lệ Phí Mỗi Đội (VNĐ)</label>
 <input
 id="t-fee"
 type="number"
 min={0}
 step={100000}
 value={form.entryFee}
 onChange={(e) => set("entryFee", Number(e.target.value))}
 className={`${inputCls} font-mono font-bold`}
 />
 {errors.entryFee && <p className={errCls}>{errors.entryFee}</p>}
 </div>
 </div>

 {/* Tài khoản nhận lệ phí (tùy chọn — để hiện QR thu phí khi đội đăng ký) */}
 <div className="rounded-xl border border-dashed border-slate-300 p-3 sm:p-3.5 space-y-3">
 <p className="text-[14px] font-bold text-slate-700 ">
 Tài khoản nhận lệ phí <span className="font-medium text-slate-500">(tùy chọn)</span>
 </p>
 <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
 <div>
 <label htmlFor="t-bank" className={labelCls}>Ngân hàng</label>
 <CustomSelect
 id="t-bank"
 value={form.bankCode}
 onChange={(e) => set("bankCode", e.target.value)}
 className={inputCls}
 >
 <option value="">— Không thu online —</option>
 <option value="970422">MBBank</option>
 <option value="970415">VietinBank</option>
 <option value="970418">BIDV</option>
 <option value="970436">Vietcombank</option>
 <option value="970432">VPBank</option>
 <option value="970423">TPBank</option>
 <option value="970407">Techcombank</option>
 <option value="970405">Agribank</option>
 <option value="970441">VIB</option>
 <option value="970448">OCB</option>
 </CustomSelect>
 </div>
 <div>
 <label htmlFor="t-acc" className={labelCls}>Số tài khoản</label>
 <input
 id="t-acc"
 type="text"
 inputMode="numeric"
 value={form.bankAccount}
  onChange={(e) => set("bankAccount", e.target.value.replace(/[^\d\s]/g, ""))}
  onBlur={() => set("bankAccount", formatAccountNumber(form.bankAccount))}
 placeholder="VD: 0909123456"
 className={`${inputCls} font-mono`}
 />
 {errors.bankAccount && <p className={errCls}>{errors.bankAccount}</p>}
 </div>
 <div>
 <label htmlFor="t-accname" className={labelCls}>Tên chủ TK</label>
 <input
 id="t-accname"
 type="text"
 value={form.accountName}
 onChange={(e) => set("accountName", e.target.value)}
 placeholder="VD: Nguyễn Văn A"
 className={inputCls}
 />
 </div>
 </div>
 {form.bankCode && !form.bankAccount && (
 <p className={errCls}>Đã chọn ngân hàng thì nhập thêm số tài khoản.</p>
 )}
 </div>

 {/* Review */}
 <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-[14px]">
 <p className="flex items-center gap-2 font-bold text-slate-900 text-sm">
 <Trophy className="w-4 h-4 text-sky-700" />
 {form.title || "(Chưa đặt tên giải)"}
 </p>
 <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-slate-600 ">
 <div><dt className="inline text-slate-500">Thể thức: </dt><dd className="inline font-bold">{sportLabel(form.sportType)} • {formatLabel(form.format)}</dd></div>
 <div><dt className="inline text-slate-500">Quy mô: </dt><dd className="inline font-bold">{form.totalTeams} đội</dd></div>
 <div><dt className="inline text-slate-500">Địa điểm: </dt><dd className="inline font-bold">{form.pitchName || "—"} — {form.location || "—"}</dd></div>
  <div><dt className="inline text-slate-500">Thời gian: </dt><dd className="inline font-bold">{fmtDate(form.startDate)} → {fmtDate(form.endDate || form.startDate)}</dd></div>
 <div><dt className="inline text-slate-500">Quỹ thưởng: </dt><dd className="inline font-mono font-bold text-sky-800 ">{Number(form.prizePool).toLocaleString("vi-VN")}đ</dd></div>
 <div><dt className="inline text-slate-500">Lệ phí: </dt><dd className="inline font-mono font-bold">{Number(form.entryFee).toLocaleString("vi-VN")}đ/đội</dd></div>
  <div><dt className="inline text-slate-500">Hạn đăng ký: </dt><dd className="inline font-bold">{fmtDate(form.registrationDeadline)}</dd></div>
 </dl>
 </div>

 {submitError && (
 <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-[14px] font-bold text-rose-700 ">
 {submitError}
 </p>
 )}
 </div>
 )}

 </div>

 {/* Footer nav */}
 <div className="flex items-center justify-between gap-3 pt-4 mt-4 sm:pt-6 sm:mt-6 border-t border-slate-200 ">
 <button
 type="button"
 onClick={goBack}
 disabled={step === 0}
 className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 text-[14px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 transition-colors"
 >
 <ArrowLeft className="w-4 h-4" />
 <span>Quay lại</span>
 </button>
 <span className="text-[14px] font-mono text-slate-600 ">Bước {step + 1}/{STEPS.length}</span>
 {step < STEPS.length - 1 ? (
 <button
 type="button"
 onClick={goNext}
 className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold transition-colors active:scale-95"
 >
 <span>Tiếp tục</span>
 <ArrowRight className="w-4 h-4" />
 </button>
 ) : (
 <button
 type="button"
 onClick={handleSubmit}
 disabled={submitting}
 className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold transition-colors active:scale-95 disabled:opacity-50"
 >
 {submitting && <RefreshCw className="w-4 h-4 animate-spin" />}
 <span>{submitting ? "Đang công bố…" : "Xác nhận & Công bố giải"}</span>
 {!submitting && <ChevronRight className="w-4 h-4" />}
 </button>
 )}
 </div>
 </div>
 )}
 </WizardPageShell>
 );
}
