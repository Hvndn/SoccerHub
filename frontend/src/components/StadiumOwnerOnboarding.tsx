import React, { useState, useEffect } from "react";
import { toastErr } from "@/lib/toast";
import { pitchTypeLabel } from "@/lib/pitchLabels";
import {
 ShieldCheck,
 CheckCircle2,
 MapPin,
 Plus,
 ArrowRight,
 ArrowLeft,
 QrCode,
 DollarSign,
 Sliders,
 Upload,
 Building,
 Calendar,
 Zap,
 Check,
 Sparkles,
 Info,
 ChevronRight,
 Clock,
 Layers,
 PhoneCall,
 Trash2,
 Loader2
} from "lucide-react";
import { createPitchApi, getMyPitchesApi, deletePitchApi, updatePitchApi } from "@/lib/pitchService";
import CustomSelect from "@/components/CustomSelect";
import { triggerRouteLoading } from "@/components/GlobalRouteTransition";

interface StadiumOwnerOnboardingProps {
 onComplete?: () => void;
 onBackToHome?: () => void;
}

export default function StadiumOwnerOnboarding({
 onComplete,
 onBackToHome
}: StadiumOwnerOnboardingProps) {
 const [currentStep, setCurrentStep] = useState(1); // Step 1 is active by default

 // Form States — để trống, chủ sân tự khai báo (không điền sẵn dữ liệu mẫu)
 const [stadiumProfile, setStadiumProfile] = useState({
 name: "",
 address: "",
 lat: "",
 lng: "",
 openHours: "14:00 - 22:30",
 phone: ""
 });

 const [pitches, setPitches] = useState<any[]>([]);

 const [loadingPitches, setLoadingPitches] = useState(false);
 const [submittingPitch, setSubmittingPitch] = useState(false);
 const [step1Errors, setStep1Errors] = useState<Record<string, string>>({});
 const [pitchErrors, setPitchErrors] = useState<Record<string, string>>({});
 const [step2Error, setStep2Error] = useState<string>("");
 const [policyAccepted, setPolicyAccepted] = useState<boolean>(false);
 const [step3Error, setStep3Error] = useState<string>("");

 const validateStep1 = (): boolean => {
   const errs: Record<string, string> = {};
   const name = stadiumProfile.name.trim();
   const cleanPhone = stadiumProfile.phone.replace(/\s+/g, "");
   const address = stadiumProfile.address.trim();
   const latStr = stadiumProfile.lat.trim();
   const lngStr = stadiumProfile.lng.trim();

   if (!name) errs.name = "Vui lòng nhập tên cụm sân.";
   else if (name.length < 3 || name.length > 100) errs.name = "Tên cụm sân phải từ 3 đến 100 ký tự.";

   if (!cleanPhone) errs.phone = "Vui lòng nhập số điện thoại quản lý / hotline.";
   else if (!/^0\d{9,10}$/.test(cleanPhone)) errs.phone = "Số điện thoại phải gồm 10–11 chữ số và bắt đầu bằng 0.";

   if (!address) errs.address = "Vui lòng nhập địa chỉ chi tiết của cụm sân.";
   else if (address.length < 6) errs.address = "Địa chỉ quá ngắn (tối thiểu 6 ký tự).";

   if (latStr || lngStr) {
     if (!latStr) errs.lat = "Vui lòng nhập cả Vĩ độ (Lat) khi đã nhập Kinh độ.";
     if (!lngStr) errs.lng = "Vui lòng nhập cả Kinh độ (Lng) khi đã nhập Vĩ độ.";
     if (latStr) {
       const latNum = Number(latStr);
       if (!Number.isFinite(latNum) || latNum < -90 || latNum > 90) {
         errs.lat = "Vĩ độ phải là số hợp lệ trong khoảng -90 đến 90.";
       }
     }
     if (lngStr) {
       const lngNum = Number(lngStr);
       if (!Number.isFinite(lngNum) || lngNum < -180 || lngNum > 180) {
         errs.lng = "Kinh độ phải là số hợp lệ trong khoảng -180 đến 180.";
       }
     }
   }

   setStep1Errors(errs);
   return Object.keys(errs).length === 0;
 };

 const validateNewPitch = (): boolean => {
   const errs: Record<string, string> = {};
   const name = newPitchName.trim();
   if (!name) errs.name = "Vui lòng nhập tên sân con.";
   else if (name.length < 2) errs.name = "Tên sân con tối thiểu 2 ký tự.";
   else if (pitches.some((p) => String(p.name || "").trim().toLowerCase() === name.toLowerCase())) {
     errs.name = "Tên sân này đã tồn tại trong danh sách.";
   }

   if (!Number.isFinite(newNormalPrice) || newNormalPrice < 50000) {
     errs.normalPrice = "Giá giờ thường tối thiểu 50.000đ.";
   }
   if (!Number.isFinite(newPeakPrice) || newPeakPrice < 50000) {
     errs.peakPrice = "Giá giờ vàng tối thiểu 50.000đ.";
   } else if (newPeakPrice < newNormalPrice) {
     errs.peakPrice = "Giá giờ vàng phải lớn hơn hoặc bằng giá giờ thường.";
   }

   setPitchErrors(errs);
   return Object.keys(errs).length === 0;
 };

 const validateStep2 = (): boolean => {
   if (pitches.length === 0) {
     setStep2Error("Vui lòng khai báo ít nhất 1 sân trước khi sang bước tiếp theo.");
     return false;
   }
   setStep2Error("");
   return true;
 };

 const validateStep3 = (): boolean => {
   if (!policyAccepted) {
     setStep3Error("Vui lòng tích xác nhận đã nắm rõ cơ chế thanh toán & tiền cọc.");
     return false;
   }
   setStep3Error("");
   return true;
 };

 const goToStep = (targetStep: number) => {
   if (targetStep <= currentStep) {
     setCurrentStep(targetStep);
     return;
   }
   for (let s = 1; s < targetStep; s++) {
     if (s === 1 && !validateStep1()) {
       setCurrentStep(1);
       toastErr("Vui lòng hoàn thiện đầy đủ & đúng định dạng ở Bước 1.");
       return;
     }
     if (s === 2 && !validateStep2()) {
       setCurrentStep(2);
       toastErr("Vui lòng thêm ít nhất 1 sân ở Bước 2.");
       return;
     }
     if (s === 3 && !validateStep3()) {
       setCurrentStep(3);
       toastErr("Vui lòng xác nhận cơ chế thanh toán ở Bước 3.");
       return;
     }
   }
   setCurrentStep(targetStep);
 };

 // Fetch real pitches from API on mount
 useEffect(() => {
 fetchMyPitches();
 }, []);

 const fetchMyPitches = async () => {
 setLoadingPitches(true);
 try {
 const data = await getMyPitchesApi();
 if (Array.isArray(data)) {
 const mapped = data.map((item: any) => ({
 id: item.id,
 name: item.name,
 sport: item.pitchTypes?.[0] ? pitchTypeLabel(item.pitchTypes[0]) : "Chưa khai báo bộ môn",
 surface: item.amenities?.[0] ? `Tiện ích: ${item.amenities[0]}` : "Chưa khai báo mặt sân",
 normalPrice: item.avgPricePerHour || item.pricePerHour || 0,
 peakPrice: item.peakPricePerHour || item.avgPricePerHour || 0,
 status: item.status || "Ready"
 }));
 setPitches(mapped);
 }
 } catch (err) {
 // Không có sân hoặc chưa đăng nhập chủ sân → để trống, không bịa dữ liệu mẫu
 setPitches([]);
 } finally {
 setLoadingPitches(false);
 }
 };

 // Bước 3 không còn form tài khoản giả — xem nội dung "Chính Sách Thanh Toán" bên dưới

 // New Pitch Modal state
 const [showAddModal, setShowAddModal] = useState(false);

 // Mở trang con thêm sân kèm hiệu ứng loading chuyển trang.
 const openAddPitchSubPage = (open: boolean) => {
  triggerRouteLoading(open ? "Đang mở trang thêm sân mới…" : "Đang quay lại danh sách sân…");
  window.setTimeout(() => setShowAddModal(open), 220);
 };
 const [newPitchName, setNewPitchName] = useState("");
 const [newSport, setNewSport] = useState("Bóng đá 7 người");
  // Backend luu ma loai san chuan (SAN_5/SAN_7/SAN_11/FUTSAL) — chuyen de "Bong da 7 nguoi" thanh ma dung, nguoc lai se khong co san con nao.
  const newSportCode = (() => {
    const s = newSport.toLowerCase();
    if (s.includes("11")) return "SAN_11";
    if (s.includes("5")) return "SAN_5";
    if (s.includes("futsal")) return "FUTSAL";
    return "SAN_7";
  })();
 const [newNormalPrice, setNewNormalPrice] = useState(350000);
 const [newPeakPrice, setNewPeakPrice] = useState(600000);

 const handleAddPitch = async () => {
 if (!validateNewPitch()) {
 toastErr("Vui lòng kiểm tra lại thông tin sân con.");
 return;
 }
 setSubmittingPitch(true);
 try {
 const created = await createPitchApi({
  // PHẢI gửi bộ môn: trước đây payload không có pitchTypes nên backend tạo
  // cụm sân KHÔNG có sân con nào (bảng hiện "Chưa khai báo bộ môn").
  pitchTypes: [newSportCode],
 name: newPitchName,
 avgPricePerHour: newNormalPrice,
 peakPricePerHour: newPeakPrice,
 address: stadiumProfile.address || undefined,
 phone: stadiumProfile.phone || undefined
 });

 setPitches((prev) => [
 ...prev,
 {
 id: created.id || Date.now(),
 name: created.name,
 sport: created.pitchTypes?.[0] ? pitchTypeLabel(created.pitchTypes[0]) : "Chưa khai báo bộ môn",
 surface: "Tiện ích: Chưa khai báo",
 normalPrice: created.avgPricePerHour || created.pricePerHour || newNormalPrice,
 peakPrice: created.peakPricePerHour || newPeakPrice,
 status: "Ready"
 }
 ]);
 setNewPitchName("");
 setPitchErrors({});
 setStep2Error("");
 setShowAddModal(false);
 } catch (err: any) {
 toastErr(
 "Không thêm được sân vào hệ thống: " +
 (err?.message || "kiểm tra lại đăng nhập chủ sân và kết nối máy chủ")
 );
 } finally {
 setSubmittingPitch(false);
 }
 };

 const [isFinalSubmitting, setIsFinalSubmitting] = useState(false);

 const handleFinalSubmit = async () => {
 if (!validateStep1()) {
 toastErr("Vui lòng kiểm tra lại thông tin cụm sân ở Bước 1.");
 setCurrentStep(1);
 return;
 }
 if (!validateStep2()) {
 toastErr("Vui lòng thêm ít nhất 1 sân ở Bước 2.");
 setCurrentStep(2);
 return;
 }
 if (!validateStep3()) {
 toastErr("Vui lòng xác nhận cơ chế thanh toán ở Bước 3.");
 setCurrentStep(3);
 return;
 }
 setIsFinalSubmitting(true);
 let ok = false;
 try {
 const [openT, closeT] = (stadiumProfile.openHours || "").split("-").map((s) => s.trim());
  // Đã tạo cụm sân ở Bước 2 thì BƯỚC CUỐI chỉ cập nhật thông tin cụm sân đó —
  // trước đây tạo thêm 1 cụm sân thứ 2 cho cùng một sân vật.
  if (pitches.length > 0 && pitches[0]?.id) {
  const [openT2, closeT2] = (stadiumProfile.openHours || "").split("-").map((s) => s.trim());
  await updatePitchApi(pitches[0].id, {
  name: stadiumProfile.name,
  address: stadiumProfile.address,
  phone: stadiumProfile.phone || undefined,
  latitude: stadiumProfile.lat ? Number(stadiumProfile.lat) : undefined,
  longitude: stadiumProfile.lng ? Number(stadiumProfile.lng) : undefined,
  openTime: openT2 || undefined,
  closeTime: closeT2 || undefined,
  });
  ok = true;
  await fetchMyPitches();
  return;
  }
 const created = await createPitchApi({
 name: stadiumProfile.name,
 address: stadiumProfile.address,
 phone: stadiumProfile.phone || undefined,
 latitude: stadiumProfile.lat ? Number(stadiumProfile.lat) : undefined,
 longitude: stadiumProfile.lng ? Number(stadiumProfile.lng) : undefined,
 openTime: openT || undefined,
 closeTime: closeT || undefined,
 description: stadiumProfile.address
 ? `Cụm sân mở cửa ${stadiumProfile.openHours}.`
 : undefined
 });
 ok = true;
 // Nạp lại danh sách sân thật sau khi tạo
 await fetchMyPitches();
 } catch (err: any) {
 toastErr("Không lưu được cụm sân vào hệ thống: " + (err?.message || "lỗi máy chủ"));
 } finally {
 setIsFinalSubmitting(false);
 if (ok && onComplete) onComplete();
 }
 };

 const handleDeletePitch = async (id: number) => {
 try {
 await deletePitchApi(id);
 } catch (e) {
 // ignore
 }
 setPitches((prev) => prev.filter((p) => p.id !== id));
 };

 if (showAddModal) {
  return (
   <div className="max-w-xl mx-auto py-4 space-y-4 animate-fade-in">
    <div className="flex items-center justify-between bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
     <button
      type="button"
      onClick={() => openAddPitchSubPage(false)}
      className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
     >
      <ArrowLeft className="w-4 h-4" />
      <span>Quay lại danh sách sân</span>
     </button>
     <span className="text-[13px] font-semibold text-slate-500">Bước 2: Cấu hình sân con</span>
    </div>
    <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl w-full border border-slate-200 space-y-4 shadow-sm">
     <h3 className="font-semibold text-lg text-slate-900">Thêm Sân Mới Vào Cụm</h3>
     <div className="space-y-3 text-[14px]">
      <div className="space-y-1">
       <label className="font-bold text-slate-700">Tên Sân Con:</label>
       <input
        type="text"
        value={newPitchName}
        onChange={(e) => {
          setNewPitchName(e.target.value);
          if (pitchErrors.name) setPitchErrors((prev) => ({ ...prev, name: "" }));
        }}
        placeholder="VD: Sân 7C, Sân PB-03"
        className={`w-full p-2.5 rounded-xl border bg-slate-50 font-bold text-slate-900 ${pitchErrors.name ? "border-rose-500 ring-1 ring-rose-300" : "border-slate-200"}`}
       />
       {pitchErrors.name && <p className="text-[13px] text-rose-600 font-semibold">{pitchErrors.name}</p>}
      </div>
      <div className="space-y-1">
       <label className="font-bold text-slate-700">Bộ Môn Thể Thao:</label>
       <CustomSelect
        value={newSport}
        onChange={(e) => setNewSport(e.target.value)}
        className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900"
       >
        <option>Bóng đá 7 người (Sân Cỏ Nhân Tạo)</option>
        <option>Bóng đá 5 người (Sân Cỏ Nhân Tạo)</option>
        <option>Bóng đá 11 người (Sân Cỏ Tự Nhiên)</option>
        <option>Bóng đá Futsal (Sân Trong Nhà)</option>
       </CustomSelect>
      </div>
      <div className="grid grid-cols-2 gap-3">
       <div className="space-y-1">
        <label className="font-bold text-slate-700">Giá Giờ Thường:</label>
        <input
         type="number"
         min={50000}
         value={newNormalPrice}
         onChange={(e) => {
           setNewNormalPrice(Number(e.target.value));
           if (pitchErrors.normalPrice) setPitchErrors((prev) => ({ ...prev, normalPrice: "" }));
         }}
         className={`w-full p-2.5 rounded-xl border bg-slate-50 font-mono font-bold text-slate-900 ${pitchErrors.normalPrice ? "border-rose-500 ring-1 ring-rose-300" : "border-slate-200"}`}
        />
        {pitchErrors.normalPrice && <p className="text-[13px] text-rose-600 font-semibold">{pitchErrors.normalPrice}</p>}
       </div>
       <div className="space-y-1">
        <label className="font-bold text-slate-700">Giá Giờ Vàng:</label>
        <input
         type="number"
         min={50000}
         value={newPeakPrice}
         onChange={(e) => {
           setNewPeakPrice(Number(e.target.value));
           if (pitchErrors.peakPrice) setPitchErrors((prev) => ({ ...prev, peakPrice: "" }));
         }}
         className={`w-full p-2.5 rounded-xl border bg-slate-50 font-mono font-bold text-emerald-600 ${pitchErrors.peakPrice ? "border-rose-500 ring-1 ring-rose-300" : "border-slate-200"}`}
        />
        {pitchErrors.peakPrice && <p className="text-[13px] text-rose-600 font-semibold">{pitchErrors.peakPrice}</p>}
       </div>
      </div>
     </div>
     <div className="flex space-x-2 pt-2">
      <button
       type="button"
       onClick={() => openAddPitchSubPage(false)}
       className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[14px] cursor-pointer"
      >
       Quay lại
      </button>
      <button
       type="button"
       disabled={submittingPitch}
       onClick={handleAddPitch}
       className="flex-1 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-semibold text-[14px] shadow-md disabled:opacity-50 flex items-center justify-center space-x-1 cursor-pointer"
      >
       {submittingPitch && <Loader2 className="w-4 h-4 animate-spin" />}
       <span>{submittingPitch ? "Đang Lưu..." : "Xác Nhận Thêm"}</span>
      </button>
     </div>
    </div>
   </div>
  );
 }

 return (
 <div className="space-y-4 sm:space-y-8 animate-fade-in-up">
 {/* TOP NAV BAR HEADER */}
 <div className="glass-panel p-4 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
 <div>
 <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-[#0369a1]/10 border border-[#0369a1]/20 text-[#0b4f6c] text-[14px] font-bold mb-2">
 <ShieldCheck className="w-4 h-4" />
 <span>Turfzone • Quy Trình Onboarding Chủ Sân</span>
 </div>
 <h1 className="text-lg sm:text-3xl font-bold text-slate-900 tracking-tight">
 Khởi Tạo & Cấu Hình Cụm Sân (Stadium Setup Wizard)
 </h1>
 <p className="text-[14px] sm:text-sm text-slate-500 font-medium mt-0.5">
 Khai báo hồ sơ, tọa độ GPS, danh mục sân và mở ca nhận khách — dữ liệu lưu thẳng vào hệ thống.
 </p>
 </div>

 <div className="flex items-center space-x-3 shrink-0">
 <div className="text-right hidden sm:block text-[14px]">
 <span className="font-semibold text-slate-900 block">Hỗ trợ chủ sân</span>
 <span className="text-slate-500 font-medium">Xem tab "Quản Lý Cụm Sân & Doanh Thu"</span>
 </div>
 <button
 type="button"
 onClick={onBackToHome}
 className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[14px] border border-slate-200 "
 >
 Lưu Nháp & Thoát
 </button>
 </div>
 </div>

 {/* STEPPER BAR (4 BƯỚC NỔI BẬT) */}
 <div className="glass-panel p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 space-y-3 sm:space-y-4">
 <div className="flex items-center justify-between text-[14px] font-bold text-slate-500">
 <span>Tiến trình hoàn tất: <strong className="text-emerald-500 font-mono text-sm">{currentStep * 25}% HOÀN TẤT</strong></span>
 <span>Bước {currentStep} / 4</span>
 </div>

 {/* Progress Bar Track */}
 <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden border border-slate-200 ">
 <div
 className="bg-[#0369a1] h-full rounded-full transition-colors duration-500"
 style={{ width: `${currentStep * 25}%` }}
 />
 </div>

 {/* Stepper Buttons */}
 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
 <button
 type="button"
 onClick={() => goToStep(1)}
 className={`p-3.5 rounded-2xl border text-left transition-colors flex items-center space-x-3 ${
 currentStep === 1
 ? "bg-[#0369a1] text-white border-[#0369a1] shadow-md"
 : currentStep > 1
 ? "bg-[#0369a1]/10 border-sky-400 text-sky-700 "
 : "bg-slate-50 border-slate-200 text-slate-500"
 }`}
 >
 <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-[14px] shrink-0 ${
 currentStep > 1 ? "bg-[#0369a1] text-white" : "bg-slate-200 "
 }`}>
 {currentStep > 1 ? <Check className="w-4 h-4 stroke-[3]" /> : "1"}
 </div>
 <div>
 <span className="text-[14px] font-bold block opacity-80">Bước 1</span>
 <span className="text-[14px] font-semibold block leading-tight">Hồ Sơ &amp; Địa Chỉ</span>
 </div>
 </button>

 <button
 type="button"
 onClick={() => goToStep(2)}
 className={`p-3.5 rounded-2xl border text-left transition-colors flex items-center space-x-3 ${
 currentStep === 2
 ? "bg-[#0369a1] text-white border-[#0369a1] shadow-md"
 : currentStep > 2
 ? "bg-[#0369a1]/10 border-sky-400 text-sky-700 "
 : "bg-slate-50 border-slate-200 text-slate-500"
 }`}
 >
 <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-[14px] shrink-0 ${
 currentStep > 2 ? "bg-[#0369a1] text-white" : currentStep === 2 ? "bg-white text-slate-900" : "bg-slate-200 "
 }`}>
 {currentStep > 2 ? <Check className="w-4 h-4 stroke-[3]" /> : "2"}
 </div>
 <div>
 <span className="text-[14px] font-bold block opacity-80">Bước 2</span>
 <span className="text-[14px] font-semibold block leading-tight">Khai Báo Sân & Biểu Giá</span>
 </div>
 </button>

 <button
 type="button"
 onClick={() => goToStep(3)}
 className={`p-3.5 rounded-2xl border text-left transition-colors flex items-center space-x-3 ${
 currentStep === 3
 ? "bg-[#0369a1] text-white border-[#0369a1] shadow-md"
 : currentStep > 3
 ? "bg-[#0369a1]/10 border-sky-400 text-sky-700 "
 : "bg-slate-50 border-slate-200 text-slate-500"
 }`}
 >
 <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-[14px] shrink-0 ${
 currentStep > 3 ? "bg-[#0369a1] text-white" : currentStep === 3 ? "bg-white text-slate-900" : "bg-slate-200 "
 }`}>
 {currentStep > 3 ? <Check className="w-4 h-4 stroke-[3]" /> : "3"}
 </div>
 <div>
 <span className="text-[14px] font-bold block opacity-80">Bước 3</span>
 <span className="text-[14px] font-semibold block leading-tight">Chính Sách Thanh Toán</span>
 </div>
 </button>

 <button
 type="button"
 onClick={() => goToStep(4)}
 className={`p-3.5 rounded-2xl border text-left transition-colors flex items-center space-x-3 ${
 currentStep === 4
 ? "bg-[#0369a1] text-white border-[#0369a1] shadow-md"
 : "bg-slate-50 border-slate-200 text-slate-500"
 }`}
 >
 <div className="w-8 h-8 rounded-xl bg-slate-200 flex items-center justify-center font-bold text-[14px] shrink-0">
 4
 </div>
 <div>
 <span className="text-[14px] font-bold block opacity-80">Bước 4</span>
 <span className="text-[14px] font-semibold block leading-tight">Kiểm Tra &amp; Mở Cửa</span>
 </div>
 </button>
 </div>
 </div>

 {/* STEP 1 CONTENT: STADIUM PROFILE & GPS POSTGIS */}
 {currentStep === 1 && (
 <div className="glass-panel p-4 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 space-y-3 sm:space-y-6">
 <div className="flex items-center space-x-2 border-b border-slate-100 pb-3">
 <Building className="w-5 h-5 text-[#0b4f6c] " />
 <h2 className="font-semibold text-lg text-slate-900 ">Bước 1/4: Hồ Sơ Cụm Sân &amp; Tọa Độ GPS</h2>
 </div>

 <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-6 text-[14px]">
 <div className="space-y-1.5">
 <label className="font-semibold text-slate-700 ">Tên Cụm Sân Thể Thao: <span className="text-rose-500">*</span></label>
 <input
 type="text"
 value={stadiumProfile.name}
 onChange={(e) => {
 setStadiumProfile({ ...stadiumProfile, name: e.target.value });
 if (step1Errors.name) setStep1Errors((prev) => ({ ...prev, name: "" }));
 }}
 placeholder="VD: Cụm Sân Thể Thao Hải Châu"
 className={`w-full p-3 rounded-xl border bg-white text-slate-900 font-bold focus:ring-2 focus:ring-[#0369a1] ${step1Errors.name ? "border-rose-500 ring-1 ring-rose-300" : "border-slate-200"}`}
 />
 {step1Errors.name && <p className="text-[13px] text-rose-600 font-semibold">{step1Errors.name}</p>}
 </div>

 <div className="space-y-1.5">
 <label className="font-semibold text-slate-700 ">Số Điện Thoại Quản Lý / Hotline: <span className="text-rose-500">*</span></label>
 <input
 type="text"
 value={stadiumProfile.phone}
 onChange={(e) => {
 setStadiumProfile({ ...stadiumProfile, phone: e.target.value });
 if (step1Errors.phone) setStep1Errors((prev) => ({ ...prev, phone: "" }));
 }}
 placeholder="VD: 0905123456"
 className={`w-full p-3 rounded-xl border bg-white text-slate-900 font-bold focus:ring-2 focus:ring-[#0369a1] ${step1Errors.phone ? "border-rose-500 ring-1 ring-rose-300" : "border-slate-200"}`}
 />
 {step1Errors.phone && <p className="text-[13px] text-rose-600 font-semibold">{step1Errors.phone}</p>}
 </div>

 <div className="md:col-span-2 space-y-1.5">
 <label className="font-semibold text-slate-700 ">Địa Chỉ Địa Lý Chi Tiết: <span className="text-rose-500">*</span></label>
 <input
 type="text"
 value={stadiumProfile.address}
 onChange={(e) => {
 setStadiumProfile({ ...stadiumProfile, address: e.target.value });
 if (step1Errors.address) setStep1Errors((prev) => ({ ...prev, address: "" }));
 }}
 placeholder="VD: 12 Phan Đăng Lưu, Hòa Cường Nam, Hải Châu, Đà Nẵng"
 className={`w-full p-3 rounded-xl border bg-white text-slate-900 font-bold focus:ring-2 focus:ring-[#0369a1] ${step1Errors.address ? "border-rose-500 ring-1 ring-rose-300" : "border-slate-200"}`}
 />
 {step1Errors.address && <p className="text-[13px] text-rose-600 font-semibold">{step1Errors.address}</p>}
 </div>

 <div className="space-y-1.5">
 <label className="font-semibold text-slate-700 flex items-center justify-between">
 <span>Tọa Độ GPS (Vĩ Độ - Lat):</span>
 <span className="text-[13px] text-slate-500 font-semibold">Tùy chọn</span>
 </label>
 <input
 type="text"
 value={stadiumProfile.lat}
 onChange={(e) => {
 setStadiumProfile({ ...stadiumProfile, lat: e.target.value });
 if (step1Errors.lat) setStep1Errors((prev) => ({ ...prev, lat: "" }));
 }}
 placeholder="VD: 16.0544"
 className={`w-full p-3 rounded-xl border bg-white font-mono font-bold text-slate-900 ${step1Errors.lat ? "border-rose-500 ring-1 ring-rose-300" : "border-slate-200"}`}
 />
 {step1Errors.lat && <p className="text-[13px] text-rose-600 font-semibold">{step1Errors.lat}</p>}
 </div>

 <div className="space-y-1.5">
 <label className="font-semibold text-slate-700 flex items-center justify-between">
 <span>Tọa Độ GPS (Kinh Độ - Lng):</span>
 <span className="text-[13px] text-slate-500 font-semibold">Tùy chọn</span>
 </label>
 <input
 type="text"
 value={stadiumProfile.lng}
 onChange={(e) => {
 setStadiumProfile({ ...stadiumProfile, lng: e.target.value });
 if (step1Errors.lng) setStep1Errors((prev) => ({ ...prev, lng: "" }));
 }}
 placeholder="VD: 108.2022"
 className={`w-full p-3 rounded-xl border bg-white font-mono font-bold text-slate-900 ${step1Errors.lng ? "border-rose-500 ring-1 ring-rose-300" : "border-slate-200"}`}
 />
 {step1Errors.lng && <p className="text-[13px] text-rose-600 font-semibold">{step1Errors.lng}</p>}
 </div>
 </div>
 </div>
 )}

 {/* STEP 2 CONTENT: PITCH MATRIX & CA CONFIG (STITCH EXACT SPEC) */}
 {currentStep === 2 && (
 <div className="glass-panel p-4 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 space-y-3 sm:space-y-6">
 <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
 <div>
 <h2 className="font-semibold text-lg text-slate-900 ">Bước 2/4: Khai Báo Danh Mục Sân & Cấu Hình Biểu Giá Ca</h2>
 <p className="text-[14px] text-slate-500">
 {stadiumProfile.lat && stadiumProfile.lng
 ? `Tọa độ đã khai báo: ${stadiumProfile.lat}, ${stadiumProfile.lng}`
 : "Chưa khai báo tọa độ GPS — có thể bỏ trống."}
 </p>
 </div>

 <button
 type="button"
 onClick={() => openAddPitchSubPage(true)}
 className="px-4 py-2 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-semibold text-[14px] shadow-md flex items-center space-x-1.5 transition-colors shrink-0 cursor-pointer"
 >
 <Plus className="w-4 h-4" />
 <span>+ Thêm Sân Mới</span>
 </button>
 </div>

 {/* COURT MATRIX TABLE */}
 {step2Error && (
 <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[13px] font-semibold">
 {step2Error}
 </div>
 )}
 <div className="overflow-x-auto">
 <table className="w-full text-left text-[14px] divide-y divide-slate-100 ">
 <thead>
 <tr className="bg-slate-50 font-semibold text-slate-700 ">
 <th className="p-3">Tên Sân Con</th>
 <th className="p-3">Bộ Môn</th>
 <th className="p-3">Mặt Sân / Thảm</th>
 <th className="p-3">Giá Giờ Thường</th>
 <th className="p-3">Giá Giờ Vàng (17:30 - 20:30)</th>
 <th className="p-3">Trạng Thái</th>
 <th className="p-3 text-right">Thao Tác</th>
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-100 ">
 {loadingPitches ? (
 <tr>
 <td colSpan={7} className="p-4 sm:p-6 text-center text-slate-500 font-bold">
 <div className="flex items-center justify-center space-x-2">
 <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
 <span>Đang tải danh sách sân từ hệ thống database...</span>
 </div>
 </td>
 </tr>
 ) : pitches.length === 0 ? (
 <tr>
 <td colSpan={7} className="p-4 sm:p-6 text-center text-slate-500 font-bold">
 Chưa có sân bóng nào. Hãy bấm "+ Thêm Sân Mới" để tạo sân đầu tiên.
 </td>
 </tr>
 ) : (
 pitches.map((p) => (
 <tr key={p.id} className="hover:bg-slate-50 font-medium">
 <td className="p-3 font-semibold text-slate-900 ">{p.name}</td>
 <td className="p-3 text-slate-600 ">{p.sport}</td>
 <td className="p-3 text-slate-500">{p.surface}</td>
 <td className="p-3 font-mono font-bold text-slate-900 ">{p.normalPrice.toLocaleString()}đ</td>
 <td className="p-3 font-mono font-semibold text-emerald-500">{p.peakPrice.toLocaleString()}đ</td>
 <td className="p-3">
 <span className="px-2 py-0.5 rounded-full text-[14px] font-bold bg-[#0369a1]/10 text-emerald-500 border border-sky-400/20">
 Sẵn Sàng
 </span>
 </td>
 <td className="p-3 text-right">
 <button
 type="button"
 onClick={() => handleDeletePitch(p.id)}
 className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-500/10 transition-colors"
 title="Xóa sân"
 >
 <Trash2 className="w-4 h-4" />
 </button>
 </td>
 </tr>
 ))
 )}
 </tbody>
 </table>
 </div>
 </div>
 )}

 {/* STEP 3 CONTENT: CHÍNH SÁCH THANH TOÁN */}
 {currentStep === 3 && (
 <div className="glass-panel p-4 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 space-y-3 sm:space-y-6">
 <div className="flex items-center space-x-2 border-b border-slate-100 pb-3">
 <QrCode className="w-5 h-5 text-[#0b4f6c] " />
 <h2 className="font-semibold text-lg text-slate-900 ">Bước 3/4: Chính Sách Thanh Toán &amp; Tiền Cọc</h2>
 </div>

 <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-6 text-[14px]">
 <div className="space-y-3">
 <p className="text-[14px] text-slate-500">
 Hệ thống không giữ tiền giúp bạn — luồng thanh toán trong Turfzone chạy như sau:
 </p>
 {[
 { t: "1. Khách đặt ca", d: "Khách chọn khung giờ trống, hệ thống sinh đơn giữ chỗ , ca đó chuyển sang trạng thái Đã Đặt." },
 { t: "2. Thu tiền theo quy định của sân", d: "Khách trả trực tiếp tại quầy hoặc chuyển khoản theo thông tin tài khoản chủ sân tự công bố. Turfzone không can thiệp số tiền này." },
 { t: "3. Check-in khi khách tới", d: "Chủ sân mở mã đơn ở tab Quản Lý Cụm Sân để xác nhận khách đã tới và bàn giao ca." },
 { t: "4. Hủy ca", d: "Nếu khách không tới, chủ sân hủy đơn để ca trở lại trạng thái trống cho người khác đặt." }
 ].map((s) => (
 <div key={s.t} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 ">
 <p className="font-semibold text-slate-900 ">{s.t}</p>
 <p className="text-[14px] text-slate-500 mt-1">{s.d}</p>
 </div>
 ))}
 </div>

 <div className="glass-panel p-4 sm:p-6 rounded-2xl border border-slate-200 space-y-3 text-left">
 <span className="text-[14px] font-bold text-slate-500 block">Gợi ý khai báo cho khách hàng</span>
 <div className="space-y-2 text-[14px] text-slate-600 ">
 <p>• Ghi rõ mức cọc (nếu có) và chính sách hoàn cọc trong phần <strong>Mô tả sân</strong> ở Bước 1 hoặc tab quản lý.</p>
 <p>• Đăng số tài khoản nhận tiền ở phần mô tả sân.</p>
 <p>• Ca giờ vàng nên để giá cao hơn giờ thường.</p>
 </div>
 <p className="text-[14px] text-sky-700 font-bold pt-2 border-t border-slate-100 ">
 Mọi thay đổi giá và cọc được lưu ngay vào hệ thống.
 </p>
 <label className="flex items-start gap-2.5 pt-2 cursor-pointer text-[14px] text-slate-800 font-semibold">
 <input
 type="checkbox"
 checked={policyAccepted}
 onChange={(e) => {
 setPolicyAccepted(e.target.checked);
 if (e.target.checked) setStep3Error("");
 }}
 className="w-4 h-4 mt-0.5 accent-[#0369a1] shrink-0"
 />
 <span>Tôi đã đọc và nắm rõ cơ chế thanh toán &amp; tiền cọc của Turfzone. <span className="text-rose-500">*</span></span>
 </label>
 {step3Error && <p className="text-[13px] text-rose-600 font-semibold">{step3Error}</p>}
 </div>
 </div>
 </div>
 )}

 {/* STEP 4 CONTENT: KIỂM TRA & MỞ CỬA NHẬN KHÁCH */}
 {currentStep === 4 && (
 <div className="glass-panel p-4 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 space-y-3 sm:space-y-6 text-center">
 <div className="w-16 h-16 rounded-2xl sm:rounded-3xl bg-[#0369a1]/10 text-emerald-500 flex items-center justify-center mx-auto text-3xl border border-sky-400/30">
 </div>
 <div className="space-y-2 max-w-xl mx-auto">
 <h2 className="text-lg sm:text-2xl font-bold text-slate-900 ">Sẵn Sàng Mở Cửa Nhận Khách</h2>
 <p className="text-[14px] text-slate-500 font-medium">
 Bấm nút bên dưới để lưu cụm sân vào hệ thống. Sau đó thêm sân con và biểu giá ở tab
 "Quản Lý Cụm Sân &amp; Doanh Thu".
 </p>
 </div>

 <div className="p-3 sm:p-4 rounded-2xl bg-slate-50 border border-slate-100 max-w-md mx-auto text-[14px] text-left space-y-2">
 {[
 ["Tên cụm sân", stadiumProfile.name || "Chưa nhập (bắt buộc)"],
 ["Địa chỉ", stadiumProfile.address || "Chưa khai báo"],
 ["Số điện thoại", stadiumProfile.phone || "Chưa khai báo"],
 ["Giờ mở cửa", stadiumProfile.openHours || "14:00 - 22:30"],
 ["Sân đã khai báo", `${pitches.length} sân`]
 ].map(([k, v]) => (
 <div key={k} className="flex items-center justify-between gap-3">
 <span className="font-semibold text-slate-900 ">{k}:</span>
 <span className="text-slate-500 truncate">{v}</span>
 </div>
 ))}
 </div>

 <button
 type="button"
 onClick={handleFinalSubmit}
 disabled={isFinalSubmitting}
 className="px-5 py-3 sm:px-8 sm:py-3.5 rounded-2xl bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-sm transition-colors shadow-xl active:scale-95 flex items-center justify-center space-x-2 mx-auto disabled:opacity-50"
 >
 {isFinalSubmitting ? (
 <>
 <Loader2 className="w-4 h-4 animate-spin" />
 <span>Đang Lưu Cụm Sân Vào CSDL...</span>
 </>
 ) : (
 <span>Mở Cửa Nhận Khách & Chuyển Tới Dashboard Quản Lý →</span>
 )}
 </button>
 </div>
 )}

 {/* BOTTOM STICKY ACTION BAR (STITCH SPEC) */}
 <div className="glass-panel p-3 sm:p-4 rounded-2xl border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
 <button
 type="button"
 onClick={() => setCurrentStep(Math.max(1, currentStep - 1))}
 disabled={currentStep === 1}
 className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[14px] disabled:opacity-40"
 >
 ← Quay Lại Bước {Math.max(1, currentStep - 1)}
 </button>

 <span className="text-[14px] text-slate-500 font-medium hidden sm:inline">Dữ liệu được lưu khi bạn bấm "Lưu &amp; Tiếp Tục"</span>

 <button
 type="button"
 onClick={() => {
 if (currentStep < 4) goToStep(currentStep + 1);
 else handleFinalSubmit();
 }}
 disabled={isFinalSubmitting}
 className="px-4 py-2.5 sm:px-6 sm:py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[14px] transition-colors shadow-md active:scale-95 flex items-center space-x-1.5 disabled:opacity-50"
 >
 {isFinalSubmitting ? (
 <>
 <Loader2 className="w-3.5 h-3.5 animate-spin" />
 <span>Đang Lưu CSDL...</span>
 </>
 ) : (
 <>
 <span className="sm:hidden">
 {currentStep === 4 ? "Hoàn Tất & Mở Cửa" : `Tiếp Tục Sang Bước ${currentStep + 1} →`}
 </span>
 <span className="hidden sm:inline">
 {currentStep === 4 ? "Hoàn Tất & Mở Cửa Nhận Khách Ngay" : `Lưu & Tiếp Tục Sang Bước ${currentStep + 1} →`}
 </span>
 </>
 )}
 </button>
 </div>

 </div>
 );
}
