package com.turfzone.controller;

import com.turfzone.dto.CreatePitchRequest;
import com.turfzone.util.RevenueUtil;
import com.turfzone.util.TimeSlotUtil;
import com.turfzone.model.Booking;
import com.turfzone.model.BookingAttendance;
import com.turfzone.model.Pitch;
import com.turfzone.model.User;
import com.turfzone.repository.BookingRepository;
import com.turfzone.repository.BookingAttendanceRepository;
import com.turfzone.repository.PitchRepository;
import com.turfzone.model.BookingWaitlist;
import com.turfzone.repository.BookingWaitlistRepository;
import com.turfzone.service.NotificationService;
import com.turfzone.service.EmailService;
import com.turfzone.service.PitchService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

@RestController
@RequestMapping("/api/v1/pitches")
@RequiredArgsConstructor
public class PitchBookingController {

    @org.springframework.beans.factory.annotation.Value("${payment.webhook-secret:turfzone-vietqr-webhook}")
    private String paymentWebhookSecret;

    private final PitchService pitchService;
    private final PitchRepository pitchRepository;
    private final BookingRepository bookingRepository;
    private final NotificationService notificationService;
    private final com.turfzone.service.ScopedActivityNotifyService scopedActivityNotifyService;
    private final com.turfzone.service.EmailService emailService;
    private final com.turfzone.repository.UserRepository userRepository;
    private final BookingWaitlistRepository bookingWaitlistRepository;
    private final BookingAttendanceRepository bookingAttendanceRepository;
    private final com.turfzone.repository.TournamentRepository tournamentRepository;
    private final com.fasterxml.jackson.databind.ObjectMapper objectMapper;

    @GetMapping
    public ResponseEntity<List<Pitch>> getAllPitches(
            @RequestParam(value = "includeInactive", required = false, defaultValue = "false") boolean includeInactive) {
        return ResponseEntity.ok(pitchService.getAllPitches(includeInactive));
    }

    @GetMapping("/my-pitches")
    public ResponseEntity<?> getMyPitches(@AuthenticationPrincipal User currentUser) {
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Vui lòng đăng nhập với tài khoản Chủ Sân."));
        }
        return ResponseEntity.ok(pitchService.getPitchesByOwner(currentUser));
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
    public ResponseEntity<?> createPitch(@AuthenticationPrincipal User currentUser, @RequestBody CreatePitchRequest request) {
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Vui lòng đăng nhập với tài khoản Chủ Sân để tạo sân mới."));
        }
        try {
            Pitch createdPitch = pitchService.createPitch(request, currentUser);
            // Đã có cụm sân -> chủ sân hoàn tất bước khởi tạo (hết bị ép vào onboarding).
            if (currentUser.getProfileCompleted() == null || !currentUser.getProfileCompleted()) {
                currentUser.setProfileCompleted(true);
                userRepository.save(currentUser);
            }
            return ResponseEntity.status(HttpStatus.CREATED).body(createdPitch);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("message", "Lỗi tạo cụm sân: " + e.getMessage()));
        }
    }

    @PatchMapping("/{id}/active")
    @PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
    public ResponseEntity<?> setPitchActive(
            @AuthenticationPrincipal User currentUser,
            @PathVariable Long id,
            @RequestBody Map<String, Object> body) {
        try {
            Object raw = body != null ? body.get("active") : null;
            boolean active;
            if (raw instanceof Boolean b) {
                active = b;
            } else if (raw instanceof String s && ("true".equalsIgnoreCase(s.trim()) || "false".equalsIgnoreCase(s.trim()))) {
                active = Boolean.parseBoolean(s.trim());
            } else {
                return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng truyền trạng thái active hợp lệ (true/false)."));
            }
            Pitch updated = pitchService.setPitchActive(id, active, currentUser);
            scopedActivityNotifyService.notifyPitchUpcomingCustomers(
                    id, currentUser,
                    Boolean.TRUE.equals(updated.getActive())
                            ? ("Sân " + updated.getName() + " đã mở lại")
                            : ("Sân " + updated.getName() + " tạm ngừng hoạt động"),
                    Boolean.TRUE.equals(updated.getActive())
                            ? ("Cụm sân " + updated.getName() + " đã hoạt động bình thường trở lại.")
                            : ("Cụm sân " + updated.getName() + " tạm ngừng hoạt động. Vui lòng kiểm tra lại lịch đặt của bạn."),
                    "PITCH_STATUS"
            );
            return ResponseEntity.ok(Map.of(
                "pitch", updated,
                "active", Boolean.TRUE.equals(updated.getActive()),
                "message", Boolean.TRUE.equals(updated.getActive())
                    ? "Đã mở lại hoạt động cụm sân."
                    : "Đã chuyển cụm sân sang trạng thái Ngừng Hoạt Động."
            ));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", e.getMessage()));
        }
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
    public ResponseEntity<?> deletePitch(@AuthenticationPrincipal User currentUser, @PathVariable Long id) {
        try {
            pitchService.deletePitch(id, currentUser);
            return ResponseEntity.ok(Map.of("message", "Đã xóa cụm sân thành công."));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", e.getMessage()));
        }
    }

    @DeleteMapping("/clear-all")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<?> clearAllPitches() {
        pitchService.clearAllPitches();
        return ResponseEntity.ok(Map.of("message", "Đã xóa tất cả dữ liệu sân bóng mẫu thành công."));
    }

    @GetMapping("/{id}")
    public ResponseEntity<?> getPitchById(@PathVariable Long id) {
        try {
            Pitch pitch = pitchService.getPitchById(id);
            return ResponseEntity.ok(pitch);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", e.getMessage()));
        }
    }

    /**
     * Thuật toán sinh danh sách ca sân linh hoạt theo giờ mở cửa, đóng cửa và thời lượng ca (1h, 1.5h, 2h)
     */
    private List<String> generateTimeSlots(String openTime, String closeTime, int durationMinutes) {
        List<String> slots = new ArrayList<>();
        try {
            DateTimeFormatter fmt = DateTimeFormatter.ofPattern("HH:mm");
            String startStr = (openTime != null && !openTime.trim().isEmpty()) ? openTime.trim() : "14:00";
            String endStr = (closeTime != null && !closeTime.trim().isEmpty()) ? closeTime.trim() : "22:30";

            if (!startStr.contains(":")) startStr += ":00";
            if (!endStr.contains(":")) endStr += ":00";

            LocalTime current = LocalTime.parse(startStr, fmt);
            LocalTime end = LocalTime.parse(endStr, fmt);
            int duration = durationMinutes > 0 ? durationMinutes : 120;
            int maxIterations = 50;
            while (current.plusMinutes(duration).compareTo(end) <= 0 && maxIterations-- > 0) {
                LocalTime next = current.plusMinutes(duration);
                if (next.compareTo(current) <= 0) break; // qua nửa đêm thì dừng
                slots.add(current.format(fmt) + " - " + next.format(fmt));
                current = next;
            }
        } catch (Exception e) {
            return List.of("14:00 - 16:00", "16:00 - 18:00", "18:00 - 20:00", "20:00 - 22:00");
        }
        return slots.isEmpty() ? List.of("14:00 - 16:00", "16:00 - 18:00", "18:00 - 20:00", "20:00 - 22:00") : slots;
    }

    /**
     * Kiểm tra hai khoảng thời gian có bị giao nhau (overlap) hay không
     */
    private boolean isTimeOverlapping(String slot1, String slot2) {
        if (slot1 == null || slot2 == null) return false;
        try {
            String[] parts1 = slot1.split("-");
            String[] parts2 = slot2.split("-");
            if (parts1.length < 2 || parts2.length < 2) return slot1.trim().equalsIgnoreCase(slot2.trim());

            String s1 = parts1[0].trim();
            String e1 = parts1[1].trim();
            String s2 = parts2[0].trim();
            String e2 = parts2[1].trim();

            return s1.compareTo(e2) < 0 && s2.compareTo(e1) < 0;
        } catch (Exception e) {
            return slot1.trim().equalsIgnoreCase(slot2.trim());
        }
    }

    private int parseTimeToMinutes(String timeStr) {
        if (timeStr == null || !timeStr.contains(":")) return 0;
        try {
            String[] parts = timeStr.trim().split(":");
            return Integer.parseInt(parts[0].trim()) * 60 + Integer.parseInt(parts[1].trim());
        } catch (Exception e) {
            return 0;
        }
    }

    private String formatMinutesToTime(int totalMinutes) {
        int h = (totalMinutes / 60) % 24;
        int m = totalMinutes % 60;
        return String.format("%02d:%02d", h, m);
    }

/**
     * API Cập Nhật Giờ Mở Cửa & Đóng Cửa Cụm Sân
     */
    @PutMapping("/{id}/operating-hours")
    @PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
    public ResponseEntity<?> updateOperatingHours(
            @PathVariable Long id,
            @RequestBody Map<String, Object> req,
            @AuthenticationPrincipal com.turfzone.model.User me
    ) {
        String openTime = (String) req.get("openTime");
        String closeTime = (String) req.get("closeTime");
        // KHONG gui thieu -> GIU nguyen thoi luong hien tai (truoc day mac dinh 90 phut
        // => cap nhat gio mo cua don bi doi ca 120 phut thanh 90 phut, doi gia moi don).
        Integer duration = null;
        if (req.get("slotDurationMinutes") != null && !req.get("slotDurationMinutes").toString().isBlank()) {
            try {
                duration = Integer.valueOf(req.get("slotDurationMinutes").toString().trim());
                if (duration <= 0) {
                    return ResponseEntity.badRequest().body(Map.of("message", "Thời lượng ca phải lớn hơn 0 phút."));
                }
            } catch (NumberFormatException e) {
                return ResponseEntity.badRequest().body(Map.of("message", "Thời lượng ca không hợp lệ."));
            }
        }
        try {
            Pitch updated = pitchService.updateOperatingHours(id, openTime, closeTime, duration, me);
            // Sinh ca theo ĐÚNG slotDurationMinutes vừa lưu (trước đây hardcode 90)
            int slotMin = updated.getSlotDurationMinutes() != null && updated.getSlotDurationMinutes() > 0
                    ? updated.getSlotDurationMinutes() : 90;
            List<String> generatedSlots = generateTimeSlots(updated.getOpenTime(), updated.getCloseTime(), slotMin);
            scopedActivityNotifyService.notifyPitchUpcomingCustomers(
                    id, me,
                    "Cập nhật giờ mở cửa: " + updated.getName(),
                    "Chủ sân đã điều chỉnh giờ hoạt động sân " + updated.getName() + " (" + updated.getOpenTime() + " - " + updated.getCloseTime() + ").",
                    "PITCH_SCHEDULE"
            );

            return ResponseEntity.ok(Map.of(
                    "message", "Cập nhật thời gian hoạt động của cụm sân thành công!",
                    "openTime", updated.getOpenTime(),
                    "closeTime", updated.getCloseTime(),
                    "slotDurationMinutes", slotMin,
                    "generatedSlots", generatedSlots
            ));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError()
                    .body(Map.of("message", "Lỗi cập nhật giờ hoạt động: " + e.getMessage()));
        }
    }

    /**
     * API Cập Nhật Hồ Sơ Cụm Sân (tên, địa chỉ, SĐT, bộ môn, tiện ích, ảnh, mô tả).
     *
     * <p>Trước đây chủ sân tạo xong không sửa được gì: chỉ có API đổi giá
     * (PUT /{id}/price) và giờ mở cửa (PUT /{id}/operating-hours).</p>
     */
    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
    public ResponseEntity<?> updatePitchInfo(
            @PathVariable Long id,
            @RequestBody Map<String, Object> req,
            @AuthenticationPrincipal com.turfzone.model.User me
    ) {
        try {
            Pitch updated = pitchService.updatePitchInfo(id, req, me);
            scopedActivityNotifyService.notifyPitchUpcomingCustomers(
                    id, me,
                    "Cập nhật thông tin sân: " + updated.getName(),
                    "Chủ sân vừa cập nhật thông tin cụm sân " + updated.getName() + ".",
                    "PITCH_UPDATE"
            );
            return ResponseEntity.ok(Map.of(
                    "message", "Đã cập nhật hồ sơ cụm sân.",
                    "pitch", updated
            ));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError()
                    .body(Map.of("message", "Lỗi cập nhật hồ sơ cụm sân: " + e.getMessage()));
        }
    }

    /**
     * API cập nhật giá thuê sân (giá thường & giá giờ vàng) của một cụm sân.
     */
    @PutMapping("/{id}/price")
    @PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
    public ResponseEntity<?> updatePitchPrice(
            @PathVariable Long id,
            @RequestBody Map<String, Object> req,
            @AuthenticationPrincipal com.turfzone.model.User me
    ) {
        Integer avgPrice = null;
        Integer peakPrice = null;
        try {
            if (req.get("avgPricePerHour") != null && !req.get("avgPricePerHour").toString().isBlank()) {
                avgPrice = Integer.valueOf(req.get("avgPricePerHour").toString().trim());
            }
            if (req.get("peakPricePerHour") != null && !req.get("peakPricePerHour").toString().isBlank()) {
                peakPrice = Integer.valueOf(req.get("peakPricePerHour").toString().trim());
            }
        } catch (NumberFormatException e) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giá thuê sân không hợp lệ (cần là số nguyên)."));
        }

        try {
            Pitch updated = pitchService.updatePrice(id, avgPrice, peakPrice, me);
            scopedActivityNotifyService.notifyPitchUpcomingCustomers(
                    id, me,
                    "Cập nhật bảng giá: " + updated.getName(),
                    "Chủ sân vừa cập nhật giá thuê sân tại " + updated.getName() + ".",
                    "PITCH_PRICE"
            );
            return ResponseEntity.ok(Map.of(
                    "message", "Đã cập nhật giá sân thành công.",
                    "pitch", updated
            ));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError()
                    .body(Map.of("message", "Lỗi cập nhật giá sân: " + e.getMessage()));
        }
    }

    /**
     * API Lấy Ma Trận Ca Sân Thời Gian Thực (Hỗ Trợ Người Dùng Chọn Đá 60p, 90p hoặc 120p)
     */
    @GetMapping("/{id}/matrix")
    public ResponseEntity<?> getPitchMatrix(
            @PathVariable Long id,
            @RequestParam(required = false) String date,
            @RequestParam(required = false) Integer duration,
            @AuthenticationPrincipal com.turfzone.model.User me
    ) {
        Pitch pitch = pitchService.getPitchById(id);
        // Chỉ chủ sân của cụm sân này (hoặc ADMIN) mới xem được SĐT đầy đủ của khách.
        boolean fullAccess = me != null && ("ADMIN".equals(me.getRole().name())
                || (pitch.getOwnerId() != null && pitch.getOwnerId().equals(me.getId())));
        String targetDate = (date != null && !date.trim().isEmpty()) 
                ? date.trim() 
                : LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE);

        List<String> courtList = pitch.getPitchTypes();
        if (courtList == null || courtList.isEmpty()) {
            // Không ghi DB bên trong HTTP GET; chỉ dùng danh sách mặc định để hiển thị tạm
            courtList = new ArrayList<>(List.of("Sân 7A Cỏ Nhân Tạo", "Sân 5B Futsal"));
        }

        int base = pitch.getAvgPricePerHour() != null ? pitch.getAvgPricePerHour() : 350000;
        int peak = pitch.getPeakPricePerHour() != null ? pitch.getPeakPricePerHour() : 500000;

        // Thời lượng ca sân (Mặc định 2 tiếng = 120 phút, bao gồm thi đấu và giao/trả ca)
        int defaultDuration = (pitch.getSlotDurationMinutes() != null && pitch.getSlotDurationMinutes() > 0)
                ? pitch.getSlotDurationMinutes()
                : 120;
        int slotDuration = (duration != null && duration > 0) ? duration : defaultDuration;
        List<String> standardSlots = generateTimeSlots(pitch.getOpenTime(), pitch.getCloseTime(), slotDuration);

        // Lấy tất cả booking trong ngày để kiểm tra chống trùng giờ linh hoạt.
        // Loại bỏ cả đơn CANCELLED lẫn đơn PENDING_PAYMENT + UNPAID đã hết hạn giữ chỗ 15 phút.
        LocalDateTime nowCheck = LocalDateTime.now();
        List<Booking> dayBookings = bookingRepository.findByPitchIdAndBookingDate(id, targetDate).stream()
                .filter(b -> !"CANCELLED".equalsIgnoreCase(b.getStatus()))
                .filter(b -> {
                    boolean isExpiredPending = "PENDING_PAYMENT".equalsIgnoreCase(b.getStatus())
                            && "UNPAID".equalsIgnoreCase(b.getPaymentStatus() != null ? b.getPaymentStatus() : "UNPAID")
                            && b.getPaymentExpiresAt() != null
                            && b.getPaymentExpiresAt().isBefore(nowCheck);
                    return !isExpiredPending;
                })
                .collect(java.util.stream.Collectors.toList());

        List<Map<String, Object>> matrix = new ArrayList<>();

        for (int i = 0; i < courtList.size(); i++) {
            String courtName = courtList.get(i);
            boolean is7 = courtName.toLowerCase().contains("7");
            boolean is5 = courtName.toLowerCase().contains("5");
            boolean is11 = courtName.toLowerCase().contains("11");
            String courtType = is7 ? "Sân 7 Người" : is5 ? "Sân 5 Người" : is11 ? "Sân 11" : "Sân Tiêu Chuẩn";

            // Gia rieng cua chu san (neu co) thi dung gia do; khong co thi suy ra nhu cu.
            Integer ownBase = pitch.getCourtBasePrices() != null ? pitch.getCourtBasePrices().get(courtName) : null;
            Integer ownPeak = pitch.getCourtPeakPrices() != null ? pitch.getCourtPeakPrices().get(courtName) : null;
            int courtBase = ownBase != null ? ownBase
                    : (is11 ? Math.round(base * 2) : is7 ? base : Math.round(base * 0.75f));
            int courtPeak = ownPeak != null ? ownPeak
                    : (is11 ? Math.round(peak * 2) : is7 ? peak : Math.round(peak * 0.75f));

            // Tính giá theo thời lượng linh hoạt
            float hourMultiplier = slotDuration / 60.0f;
            int courtBaseForDuration = Math.round(courtBase * hourMultiplier);
            int courtPeakForDuration = Math.round(courtPeak * hourMultiplier);

            List<Map<String, Object>> slotsData = new ArrayList<>();

            for (int sIdx = 0; sIdx < standardSlots.size(); sIdx++) {
                String timeSlot = standardSlots.get(sIdx);
                boolean isPeakHour = isPeakStart(timeSlot);
                int slotPrice = isPeakHour ? courtPeakForDuration : courtBaseForDuration;

                // Kiểm tra xem khung giờ này có bị giao với booking nào đã đặt không
                Optional<Booking> optBooking = dayBookings.stream()
                        .filter(b -> b.getCourtName().equalsIgnoreCase(courtName) && isTimeOverlapping(timeSlot, b.getTimeSlot()))
                        .findFirst();

                Map<String, Object> slotObj = new HashMap<>();
                slotObj.put("time", timeSlot);
                slotObj.put("durationMinutes", slotDuration);

                if (optBooking.isPresent()) {
                    Booking b = optBooking.get();
                    boolean isContinuation = slotsData.stream()
                            .anyMatch(s -> s.get("bookingId") != null && s.get("bookingId").equals(b.getId()));

                    slotObj.put("bookingId", b.getId());
                    slotObj.put("bookingTimeSlot", b.getTimeSlot());
                    slotObj.put("isContinuation", isContinuation);
                    String bStatus = b.getStatus() != null ? b.getStatus().toUpperCase() : "BOOKED";
                    boolean isPending = "PENDING_PAYMENT".equals(bStatus);
                    slotObj.put("status", isPending ? "pending_payment" : bStatus.toLowerCase()); // pending_payment, booked, playing, resale
                    slotObj.put("isPendingPayment", isPending);
                    slotObj.put("paymentMethod", b.getPaymentMethod());
                    slotObj.put("paymentStatus", b.getPaymentStatus());
                    slotObj.put("paymentExpiresAt", b.getPaymentExpiresAt() != null ? b.getPaymentExpiresAt().toString() : null);
                    boolean isMyBooking = me != null && (
                            (me.getPhone() != null && !me.getPhone().isBlank() && b.getCustomerPhone() != null && me.getPhone().replaceAll("[\\s.-]", "").equals(b.getCustomerPhone().replaceAll("[\\s.-]", "")))
                            || (me.getFullName() != null && !me.getFullName().isBlank() && b.getCustomerName() != null && me.getFullName().trim().equalsIgnoreCase(b.getCustomerName().trim()))
                    );
                    boolean canSeePrivate = fullAccess || isMyBooking;
                    String displayCustomer = fullAccess ? b.getCustomerName() : maskName(b.getCustomerName());

                    slotObj.put("isMyBooking", isMyBooking);
                    slotObj.put("transactionRef", canSeePrivate ? b.getTransactionRef() : null);
                    slotObj.put("paymentProofUrl", canSeePrivate ? b.getPaymentProofUrl() : null);
                    slotObj.put("paymentNote", canSeePrivate ? b.getPaymentNote() : null);
                    slotObj.put("depositPaid", canSeePrivate ? b.getDepositPaid() : null);
                    slotObj.put("totalPrice", canSeePrivate ? b.getTotalPrice() : null);
                    // Ten khach / SDT / ma don la PII — an voi nguoi xem khong phai chu san hoac chu don.
                    slotObj.put("customer", displayCustomer);
                    slotObj.put("phone", canSeePrivate ? b.getCustomerPhone() : maskPhone(b.getCustomerPhone()));
                    slotObj.put("via", b.getVia());
                    slotObj.put("code", canSeePrivate ? b.getCode() : "ĐÃ ĐẶT");
                    slotObj.put("isClubBooking", Boolean.TRUE.equals(b.getIsClubBooking()));
                    slotObj.put("clubName", b.getClubName());
                    // Danh dau don BAO SAN CA NGAY (timeSlot phu kin gio mo -> dong cua)
                    boolean isFullDayBooking = false;
                    if (b.getTimeSlot() != null && b.getTimeSlot().contains("-")
                            && pitch.getOpenTime() != null && pitch.getCloseTime() != null) {
                        int bStart = parseTimeToMinutes(b.getTimeSlot().split("-")[0].trim());
                        int bEnd = parseTimeToMinutes(b.getTimeSlot().split("-")[1].trim());
                        int pOpen = parseTimeToMinutes(pitch.getOpenTime());
                        int pClose = parseTimeToMinutes(pitch.getCloseTime());
                        isFullDayBooking = bStart <= pOpen && bEnd >= pClose;
                    }
                    slotObj.put("isFullDayBooking", isFullDayBooking);

                    if (isContinuation) {
                        slotObj.put("id", "booking-" + b.getId() + "-cont-" + sIdx);
                        slotObj.put("price", "Đã gộp đơn");
                        slotObj.put("depositPaid", canSeePrivate ? "Đã thu ca trước" : null);
                        slotObj.put("cashDue", canSeePrivate ? "0k" : null);
                        slotObj.put("note", "Ca nối dài của " + displayCustomer + " (" + b.getTimeSlot() + ")");
                    } else {
                        slotObj.put("id", "booking-" + b.getId());
                        slotObj.put("price", canSeePrivate ? ((b.getTotalPrice() != null ? (b.getTotalPrice() / 1000) : (slotPrice / 1000)) + "k") : (slotPrice / 1000) + "k");
                        slotObj.put("priceValue", canSeePrivate ? (b.getTotalPrice() != null ? b.getTotalPrice() : slotPrice) : slotPrice);
                        slotObj.put("depositPaid", canSeePrivate ? ((b.getDepositPaid() != null ? (b.getDepositPaid() / 1000) : 0) + "k") : null);
                        slotObj.put("cashDue", canSeePrivate ? ((b.getCashDue() != null ? (b.getCashDue() / 1000) : 0) + "k") : null);
                        slotObj.put("note", isFullDayBooking
                                ? "Bao sân cả ngày (" + b.getTimeSlot() + ")"
                                : "Đơn chính (" + b.getTimeSlot() + ")");
                    }
                } else {
                    String tConflict = findTournamentSlotConflict(pitch, courtName, targetDate, timeSlot);
                    if (tConflict != null) {
                        slotObj.put("id", "tournament-" + id + "-" + i + "-" + sIdx);
                        slotObj.put("bookingId", null);
                        slotObj.put("bookingTimeSlot", timeSlot);
                        slotObj.put("isContinuation", false);
                        slotObj.put("status", "booked");
                        slotObj.put("customer", "Lịch Thi Đấu Giải");
                        slotObj.put("phone", "—");
                        slotObj.put("price", (slotPrice / 1000) + "k");
                        slotObj.put("priceValue", slotPrice);
                        slotObj.put("depositPaid", "0k");
                        slotObj.put("cashDue", "0k");
                        slotObj.put("via", "Giải đấu");
                        slotObj.put("code", "GIẢI");
                        slotObj.put("note", tConflict);
                        slotObj.put("tournamentMatch", tConflict);
                    } else {
                        // Ca trống thật sự
                        slotObj.put("id", "empty-" + id + "-" + i + "-" + sIdx);
                        slotObj.put("bookingId", null);
                        slotObj.put("bookingTimeSlot", null);
                        slotObj.put("isContinuation", false);
                        slotObj.put("status", "empty");
                        slotObj.put("customer", "Ca Trống");
                        slotObj.put("phone", "—");
                        slotObj.put("price", (slotPrice / 1000) + "k");
                        // Gia so chinh xac (khong lam tron ve "k") de FE bao gia khop thu phi.
                        slotObj.put("priceValue", slotPrice);
                        slotObj.put("depositPaid", "0k");
                        slotObj.put("cashDue", "0k");
                        slotObj.put("via", "Sẵn sàng nhận khách");
                        slotObj.put("code", "—");
                        slotObj.put("note", "Ca trống");
                    }
                }
                slotsData.add(slotObj);
            }

            // Sắp xếp slotsData theo thứ tự thời gian bắt đầu tăng dần (đã bỏ Gap Slots — ca cố định 2 tiếng)
            slotsData.sort(Comparator.comparingInt(s -> parseTimeToMinutes(((String) s.get("time")).split("-")[0].trim())));

            Map<String, Object> courtObj = new HashMap<>();
            courtObj.put("pitchId", "court-" + id + "-" + i);
            courtObj.put("courtCode", "P" + (i + 1));
            courtObj.put("pitchName", courtName);
            courtObj.put("type", courtType);
            courtObj.put("basePrice", courtBaseForDuration);
            courtObj.put("peakPrice", courtPeakForDuration);
            courtObj.put("status", Boolean.FALSE.equals(pitch.getActive()) ? "INACTIVE" : "ACTIVE");
            courtObj.put("slots", slotsData);

            matrix.add(courtObj);
        }

        return ResponseEntity.ok(matrix);
    }

    /**
     * API Thống Kê Doanh Thu & Công Suất Thực Tế (Real Live Stats)
     */
    /**
     * Tính giá một ca sân theo ĐÚNG công thức dùng ở ma trận:
     * giá giờ × hệ số loại sân con (Sân 11 ×2, Sân 7 ×1, Sân 5 ×0.75) × thời lượng ca.
     * Dùng chung để bảo đảm giá hiển thị và giá thực thu luôn khớp.
     */
    /** Đọc giá số từ request (bỏ qua giá trị rỗng / không hợp lệ). */
    private Integer readPrice(Object raw) {
        if (raw == null) return null;
        try {
            int v = (int) Math.round(Double.parseDouble(raw.toString().trim()));
            return v > 0 ? v : null;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * Kiem tra san con co thuoc cum san hay khong.
     * <p>Trước đây client tu do ten san con bat ky → khach bi tinh tien cho
     * "Sân 11" tren cum san chi co Sân 5/7, don khong hien thi trong ma tran
     * nhung van lam thay doanh thu.</p>
     */
    /** Che ten khach: "Nguyễn Văn A" -> "N*** A" (giu chu cai + ho). */
    private static String maskName(String name) {
        if (name == null || name.isBlank()) return "—";
        String[] parts = name.trim().split("\\s+");
        if (parts.length == 1) {
            String w = parts[0];
            return w.length() <= 1 ? w : w.charAt(0) + "***";
        }
        String first = parts[0];
        String last = parts[parts.length - 1];
        return (first.length() <= 1 ? first : first.charAt(0) + "***") + " " + last;
    }

    /**
     * Thoi luong cua mot khung gio "HH:mm - HH:mm" (phut). -1 neu khong phan tich duoc.
     * <p>Dung de tinh gia ca theo DUNG do dai cua ca khach chon: cac ca "ke"
     * (gap slot) trong ma tran co the ngan hon ca chuan (60 phut) va gia hien thi
     * cung theo do do — truoc day server luon tinh theo ca chuan 120 phut nen
     * khach bi thu 2 lan so voi gia nh tren man hinh.</p>
     */
    private int durationOfSlot(String timeSlot) {
        if (timeSlot == null || !timeSlot.contains("-")) return -1;
        String[] parts = timeSlot.split("-");
        if (parts.length < 2) return -1;
        int start = parseTimeToMinutes(parts[0].trim());
        int end = parseTimeToMinutes(parts[1].trim());
        if (start < 0 || end <= start) return -1;
        return end - start;
    }

    private String normalizeCourtName(String name) {
        if (name == null) return "";
        return name.trim().toUpperCase()
                .replace("SÂN", "SAN")
                .replace("NGƯỜI", "")
                .replace(" ", "")
                .replace("_", "")
                .replace("-", "");
    }

    private String resolveCourtName(Pitch pitch, String courtName) {
        List<String> courts = pitch.getPitchTypes();
        if (courts == null || courts.isEmpty() || courtName == null) return courtName;
        String want = courtName.trim();
        for (String c : courts) {
            if (c != null && c.trim().equalsIgnoreCase(want)) return c;
        }
        if (want.startsWith("court-")) {
            try {
                String[] parts = want.split("-");
                if (parts.length >= 3) {
                    int idx = Integer.parseInt(parts[2]);
                    if (idx >= 0 && idx < courts.size()) return courts.get(idx);
                }
            } catch (Exception ignored) {}
        }
        String normWant = normalizeCourtName(want);
        for (String c : courts) {
            if (c != null && normalizeCourtName(c).equalsIgnoreCase(normWant)) return c;
        }
        return courtName;
    }

    /** Kiểm tra sân con của cụm sân có đang bận trận đấu giải nào cùng ngày + trùng giờ không. */
    private String findTournamentSlotConflict(Pitch pitch, String courtName, String bookingDate, String timeSlot) {
        if (pitch == null || pitch.getName() == null || courtName == null || bookingDate == null || timeSlot == null) {
            return null;
        }
        String pName = pitch.getName().trim();
        String wantCourt = courtName.trim();
        String wantRaw = wantCourt.contains(" · ") ? wantCourt.substring(wantCourt.indexOf(" · ") + 3).trim() : wantCourt;
        String wantCode = "";
        if (pitch.getPitchTypes() != null) {
            for (int idx = 0; idx < pitch.getPitchTypes().size(); idx++) {
                String pt = pitch.getPitchTypes().get(idx);
                if (pt != null && (pt.trim().equalsIgnoreCase(wantCourt) || pt.trim().equalsIgnoreCase(wantRaw))) {
                    wantCode = "P" + (idx + 1);
                    break;
                }
            }
        }
        for (com.turfzone.model.Tournament t : tournamentRepository.findAll()) {
            if (t.getPitchName() == null || !t.getPitchName().trim().equalsIgnoreCase(pName)) continue;
            if (t.getBracketJson() == null || t.getBracketJson().isBlank()) continue;
            try {
                @SuppressWarnings("unchecked")
                Map<String, Object> bracket = objectMapper.readValue(t.getBracketJson(), Map.class);
                @SuppressWarnings("unchecked")
                List<Map<String, Object>> rounds = (List<Map<String, Object>>) bracket.get("rounds");
                if (rounds == null) continue;
                for (Map<String, Object> r : rounds) {
                    @SuppressWarnings("unchecked")
                    List<Map<String, Object>> matches = (List<Map<String, Object>>) r.get("matches");
                    if (matches == null) continue;
                    for (Map<String, Object> m : matches) {
                        if ("BYE".equals(m.get("status"))) continue;
                        String mDate = m.get("matchDate") != null ? String.valueOf(m.get("matchDate")).trim() : "";
                        String mTime = m.get("timeSlot") != null ? String.valueOf(m.get("timeSlot")).trim() : "";
                        if (!bookingDate.equals(mDate) || mTime.isEmpty()) continue;
                        String mSub = m.get("subPitch") != null ? String.valueOf(m.get("subPitch")).trim() : "";
                        if (mSub.isEmpty() && m.get("pitchName") != null) {
                            String rawP = String.valueOf(m.get("pitchName")).trim();
                            mSub = rawP.contains(" - ") ? rawP.substring(rawP.lastIndexOf(" - ") + 3).trim() : rawP;
                        }
                        String mRaw = mSub.contains(" · ") ? mSub.substring(mSub.indexOf(" · ") + 3).trim() : mSub;
                        String mCode = mSub.contains(" · ") ? mSub.substring(0, mSub.indexOf(" · ")).trim() : "";
                        boolean sameCourt = wantCourt.equalsIgnoreCase(mSub)
                                || wantRaw.equalsIgnoreCase(mRaw)
                                || (!wantCode.isEmpty() && wantCode.equalsIgnoreCase(mCode));
                        if (sameCourt && isTimeOverlapping(timeSlot, mTime)) {
                            return m.get("matchId") + " - " + t.getTitle();
                        }
                    }
                }
            } catch (Exception ignored) {}
        }
        return null;
    }

    private boolean isCourtOfPitch(Pitch pitch, String courtName) {
        List<String> courts = pitch.getPitchTypes();
        if (courts == null || courts.isEmpty() || courtName == null) return false;
        String resolved = resolveCourtName(pitch, courtName);
        return courts.stream().anyMatch(c -> c != null && c.trim().equalsIgnoreCase(resolved));
    }

    /** Ngay dat phai la hom nay hoac tuong lai (khong nhan dat cho ngay da qua). */
    private boolean isBookableDate(String bookingDate) {
        try {
            LocalDate d = LocalDate.parse(bookingDate.trim());
            return !d.isBefore(LocalDate.now());
        } catch (Exception e) {
            return false;
        }
    }

    /** Khung gio phai nam trong khoang gio mo cua cum san. */
    private boolean isWithinOpeningHours(Pitch pitch, String timeSlot) {
        if (pitch.getOpenTime() == null || pitch.getCloseTime() == null) return true;
        if (timeSlot == null || !timeSlot.contains("-")) return false;
        String[] parts = timeSlot.split("-");
        int start = parseTimeToMinutes(parts[0].trim());
        int end = parseTimeToMinutes(parts[1].trim());
        if (start < 0 || end < 0) return false;
        int open = parseTimeToMinutes(pitch.getOpenTime());
        int close = parseTimeToMinutes(pitch.getCloseTime());
        return start >= open && end <= close;
    }

    private int computeSlotPrice(Pitch pitch, String courtName, String timeSlot) {
        boolean isPeak = isPeakStart(timeSlot);
        int baseHour = (pitch.getAvgPricePerHour() != null)
                ? pitch.getAvgPricePerHour() : 350000;
        int peakHour = (pitch.getPeakPricePerHour() != null)
                ? pitch.getPeakPricePerHour() : 500000;
        String cn = courtName != null ? courtName.toLowerCase() : "";
        Integer ownBase = pitch.getCourtBasePrices() != null ? pitch.getCourtBasePrices().get(courtName) : null;
        Integer ownPeak = pitch.getCourtPeakPrices() != null ? pitch.getCourtPeakPrices().get(courtName) : null;
        int courtBase = ownBase != null ? ownBase
                : (cn.contains("11") ? Math.round(baseHour * 2f)
                : cn.contains("7") ? baseHour : Math.round(baseHour * 0.75f));
        int courtPeak = ownPeak != null ? ownPeak
                : (cn.contains("11") ? Math.round(peakHour * 2f)
                : cn.contains("7") ? peakHour : Math.round(peakHour * 0.75f));
        int hourPrice = isPeak ? courtPeak : courtBase;
        // Do dai ca: uu tien do dai cua chinh khung gio khach chon (ca "ke" ngan hon
        // ca chuan), fallback veo thoi luong ca chuan cua cum san.
        int durationMin = durationOfSlot(timeSlot);
        if (durationMin <= 0) {
            durationMin = (pitch.getSlotDurationMinutes() != null && pitch.getSlotDurationMinutes() > 0)
                    ? pitch.getSlotDurationMinutes() : 120;
        }
        return Math.round(hourPrice * (durationMin / 60.0f));
    }

    /**
     * Mức cọc do khách chọn (30%, 50% hoặc 100%) — server tự kiểm tra theo mức tối thiểu của cụm sân.
     */
    private int resolveDepositPercent(Object depositPercentRaw, Integer pitchMinDeposit) {
        int minPct = (pitchMinDeposit != null && (pitchMinDeposit == 30 || pitchMinDeposit == 50 || pitchMinDeposit == 100))
                ? pitchMinDeposit
                : 30;
        int pct = 50;
        if (depositPercentRaw != null) {
            try {
                pct = Integer.parseInt(depositPercentRaw.toString().trim());
            } catch (NumberFormatException ignored) {
                pct = 50;
            }
        }
        if (pct != 30 && pct != 50 && pct != 100) {
            pct = 50;
        }
        return Math.max(pct, minPct);
    }

    private int computeDeposit(int totalPrice, int effectivePct) {
        return Math.min(Math.round(totalPrice * (effectivePct / 100.0f)), totalPrice);
    }

    private long hoursUntilBookingStart(Booking b) {
        try {
            LocalDate d = LocalDate.parse(b.getBookingDate());
            String startStr = (b.getTimeSlot() != null && b.getTimeSlot().contains("-"))
                    ? b.getTimeSlot().split("-")[0].trim()
                    : "18:00";
            LocalTime t = LocalTime.parse(startStr.length() == 4 ? "0" + startStr : startStr);
            return java.time.Duration.between(LocalDateTime.now(), LocalDateTime.of(d, t)).toHours();
        } catch (Exception e) {
            return 24L;
        }
    }

    @GetMapping("/{id}/stats")
    public ResponseEntity<?> getPitchRealStats(
            @PathVariable Long id,
            @RequestParam(required = false) String date,
            @AuthenticationPrincipal com.turfzone.model.User me
    ) {
        Pitch pitch = pitchService.getPitchById(id);
        String targetDate = (date != null && !date.trim().isEmpty()) 
                ? date.trim() 
                : LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE);

        // Đơn CANCELLED không chiếm ca và không tính doanh thu
        List<Booking> allDayBookings = bookingRepository.findByPitchIdAndBookingDate(id, targetDate);
        List<Booking> bookings = allDayBookings.stream()
                .filter(b -> !"CANCELLED".equals(b.getStatus()))
                .collect(java.util.stream.Collectors.toList());

        int duration = (pitch.getSlotDurationMinutes() != null && pitch.getSlotDurationMinutes() > 0) ? pitch.getSlotDurationMinutes() : 120;
        int slotsPerCourt = generateTimeSlots(pitch.getOpenTime(), pitch.getCloseTime(), duration).size();
        int totalSlots = (pitch.getPitchTypes() != null ? pitch.getPitchTypes().size() : 2) * (slotsPerCourt > 0 ? slotsPerCourt : 4);
        int bookedSlots = bookings.size();

        int totalRevenue = 0;
        int onlineCount = 0;
        int offlineCounterCount = 0;

        for (Booking b : bookings) {
            // Dung chung cong thuc doanh thu (coc + tien mat da thu tai quay).
            totalRevenue += RevenueUtil.settledRevenue(b);

            // Ca đặt qua website ("Đặt qua Website") hoặc giá trị cũ (VietQR/Online/MoMo) — còn lại là tại quầy
            String via = b.getVia() != null ? b.getVia() : "";
            if (via.contains("Website") || via.contains("VietQR") || via.contains("Online") || via.contains("MoMo")) {
                onlineCount++;
            } else {
                offlineCounterCount++;
            }
        }

        int occupancyRate = totalSlots > 0 ? (int) Math.round((bookedSlots * 100.0) / totalSlots) : 0;

        Map<String, Object> stats = new HashMap<>();
        stats.put("pitchId", id);
        stats.put("pitchName", pitch.getName());
        stats.put("date", targetDate);
        // Doanh thu là dữ liệu nhạy cảm — chỉ chủ sân của cụm sân này (hoặc ADMIN) mới thấy.
        boolean isAdmin = me != null && "ADMIN".equals(me.getRole().name());
        boolean isOwner = me != null && pitch.getOwnerId() != null && pitch.getOwnerId().equals(me.getId());
        if (isAdmin || isOwner) {
            stats.put("totalRevenue", totalRevenue);
        }
        stats.put("occupancyRate", occupancyRate);
        stats.put("totalSlots", totalSlots);
        stats.put("bookedSlots", bookedSlots);
        stats.put("onlineBookings", onlineCount);
        stats.put("counterBookings", offlineCounterCount);
        stats.put("cancelledBookings", allDayBookings.size() - bookings.size());
        stats.put("openTime", pitch.getOpenTime());
        stats.put("closeTime", pitch.getCloseTime());
        stats.put("slotDurationMinutes", pitch.getSlotDurationMinutes());

        // Nhu cau theo khung gio trong ngay (dung cho bieu do "gio nao hot nhat" cua chu san).
        // Gom don theo gio bat dau cua ca, bo qua don da huy.
        Map<Integer, Integer> byHour = new java.util.TreeMap<>();
        for (Booking b : bookings) {
            Integer h = parseStartHour(b.getTimeSlot());
            if (h == null) continue;
            byHour.merge(h, 1, Integer::sum);
        }
        List<Map<String, Object>> hourlyBookings = new ArrayList<>();
        for (Map.Entry<Integer, Integer> e : byHour.entrySet()) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("hour", e.getKey());
            row.put("count", e.getValue());
            hourlyBookings.add(row);
        }
        stats.put("hourlyBookings", hourlyBookings);

        return ResponseEntity.ok(stats);
    }

    /**
     * Lay gio bat dau cua ca tu chuoi khoang gio trong CSDL.
     * VD: "17:00 - 19:00" -> 17 ; "16:00" -> 16 ; khong hieu -> null.
     */
    /**
     * Ca giờ vàng (cao điểm): xét theo GIỜ BẮT ĐẦU của ca.
     *
     * <p>Quy tắc dùng chung với toàn hệ thống: 17h/18h/19h — xem TimeSlotUtil.</p>
     */
    private static boolean isPeakStart(String timeSlot) {
        return TimeSlotUtil.isPeakStart(timeSlot);
    }

    private static Integer parseStartHour(String timeSlot) {
        if (timeSlot == null || timeSlot.trim().isEmpty()) return null;
        String head = timeSlot.trim().split("-")[0].trim();
        int colon = head.indexOf(':');
        if (colon <= 0) return null;
        try {
            int h = Integer.parseInt(head.substring(0, colon).trim());
            if (h < 0 || h > 23) return null;
            return h;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * API Lấy Danh Sách Booking Của Cụm Sân Trong Ngày
     */
/**
 * Che số điện thoại khi trả về cho người KHÔNG phải chủ sân.
 * VD: "0912345678" -> "0912****678" (giữ 4 số đầu + 3 số cuối).
 */
    private static String maskPhone(String phone) {
        if (phone == null || phone.isBlank()) return phone;
        String s = phone.trim();
        if (s.length() <= 7) return "*******";
        return s.substring(0, 4) + "****" + s.substring(s.length() - 3);
    }

    /** Bản sao đơn đặt đã che số điện thoại (không trả entity gốc ra ngoài). */
    private static Map<String, Object> maskedBooking(Booking b) {
        Map<String, Object> m = new java.util.LinkedHashMap<>();
        m.put("id", b.getId());
        m.put("pitchId", b.getPitchId());
        m.put("courtName", b.getCourtName());
        m.put("courtType", b.getCourtType());
        m.put("bookingDate", b.getBookingDate());
        m.put("timeSlot", b.getTimeSlot());
        m.put("customerName", maskName(b.getCustomerName()));
        m.put("customerPhone", maskPhone(b.getCustomerPhone()));
        m.put("status", b.getStatus());
        m.put("via", b.getVia());
        m.put("code", b.getCode());
        m.put("createdAt", b.getCreatedAt());
        return m;
    }

    /**
     * Danh sách đơn đặt của một cụm sân trong ngày.
     *
     * <p>Yêu cầu đăng nhập: trước đây endpoint công khai trả về TÊN + SỐ ĐIỆN THOẠI
     * của mọi khách, ai cũng gọi được.</p>
     */
    @GetMapping("/{id}/bookings")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> getPitchBookings(
            @PathVariable Long id,
            @RequestParam(required = false) String date,
            @AuthenticationPrincipal com.turfzone.model.User me
    ) {
        boolean privileged = me != null && me.getRole() != null
                && ("OWNER".equals(me.getRole().name()) || "ADMIN".equals(me.getRole().name()));
        Pitch pitch = pitchRepository.findById(id).orElse(null);
        boolean isOwnerOfPitch = pitch != null && pitch.getOwnerId() != null && me != null
                && pitch.getOwnerId().equals(me.getId());

        // Chủ sân của chính cụm sân này hoặc ADMIN được xem đầy đủ; người khác xem số đã che.
        boolean fullAccess = privileged && (isOwnerOfPitch
                || (me != null && me.getRole() != null && "ADMIN".equals(me.getRole().name())));

        List<Booking> bookings;
        if (date != null && "ALL".equalsIgnoreCase(date.trim()) && fullAccess) {
            bookings = bookingRepository.findByPitchId(id);
        } else {
            String targetDate = (date != null && !date.trim().isEmpty())
                    ? date.trim()
                    : LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE);
            bookings = bookingRepository.findByPitchIdAndBookingDate(id, targetDate);
        }

        List<Map<String, Object>> out = bookings.stream()
                .map(b -> fullAccess ? bookingToMap(b) : maskedBooking(b))
                .toList();
        return ResponseEntity.ok(out);
    }

    private static Map<String, Object> bookingToMap(Booking b) {
        Map<String, Object> m = maskedBooking(b);
        m.put("customerPhone", b.getCustomerPhone());
        m.put("cancelReason", b.getCancelReason());
        m.put("cancelledBy", b.getCancelledBy());
        m.put("refundAmount", b.getRefundAmount() != null ? b.getRefundAmount() : 0);
        m.put("refundStatus", b.getRefundStatus() != null ? b.getRefundStatus() : "NONE");
        return m;
    }

    /**
     * API Tạo Đặt Ca Tại Quầy hoặc Đặt Trực Tuyến (Lưu trực tiếp vào MySQL)
     */
    /**
     * API Đặt Sân Trực Tuyến của KHÁCH (khác với book-offline là chủ sân tạo đơn tại quầy).
     *
     * <p>QUAN TRỌNG: endpoint này KHÔNG yêu cầu là chủ sân — trước đây giao diện khách cũng
     * gọi /book-offline nên sau khi siết chống IDOR cho chủ sân, KHÁCH HÀNG KHÔNG ĐẶT ĐƯỢC SÂN.
     * Giá và mức cọc luôn do server tính lại, client không thể khai giá rẻ hơn thực tế.</p>
     */
    @PostMapping("/{id}/book")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> bookSlotOnline(
            @PathVariable Long id,
            @RequestBody Map<String, Object> req,
            @AuthenticationPrincipal com.turfzone.model.User me
    ) {
        String courtName = (String) req.get("courtName");
        String timeSlot = (String) req.get("timeSlot");
        String customerName = (String) req.get("customerName");
        String customerPhone = (String) req.get("customerPhone");
        String bookingDate = (String) req.getOrDefault("bookingDate",
                LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE));

        // Dat bao san CA NGAY (CLB thue tron 1 san con de tap luyen/thi dau ca ngay).
        // Khi fullDay=true, client khong can gui timeSlot: server tu tinh khung gio mo -> dong cua.
        boolean fullDay = Boolean.TRUE.equals(req.get("fullDay"))
                || "true".equalsIgnoreCase(String.valueOf(req.get("fullDay")));

        if (courtName == null || customerName == null || customerPhone == null
                || courtName.isBlank()
                || customerName.isBlank() || customerPhone.isBlank()
                || (!fullDay && (timeSlot == null || timeSlot.isBlank()))) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng nhập đầy đủ thông tin đặt sân."));
        }

        // Validate định dạng SĐT Việt Nam (10 chữ số bắt đầu bằng 03/05/07/08/09)
        final String normalizedPhone = customerPhone.replaceAll("[\\s.-]", "");
        if (!normalizedPhone.matches("^(0[35789])[0-9]{8}$")) {
            return ResponseEntity.badRequest().body(Map.of("message",
                    "Số điện thoại không hợp lệ (cần 10 chữ số, VD: 0912345678)."));
        }

        // KHOÁ dòng sân TRƯỚC khi nạp pitch: nếu nạp trước, JPA trả về entity đã cache
        // và KHÔNG chạy SELECT ... FOR UPDATE → không có khoá → vẫn bán trùng ca.
        pitchRepository.findByIdForUpdate(id);

        Pitch pitch = pitchService.getPitchById(id);

        // Kiểm tra ngày đặt, khung giờ đã qua & giờ mở cửa TRƯỚC khi tìm sân trống AUTO
        if (!isBookableDate(bookingDate)) {
            return ResponseEntity.badRequest().body(Map.of("message",
                    "Ngày đặt không hợp lệ hoặc đã qua. Vui lòng chọn ngày từ hôm nay trở đi."));
        }
        if (!fullDay && isPastSlotToday(bookingDate, timeSlot)) {
            return ResponseEntity.badRequest().body(Map.of("message",
                    "Khung giờ này đã bắt đầu hoặc đã qua. Vui lòng chọn ca tiếp theo hoặc ngày khác."));
        }
        if (fullDay) {
            String dayStart = (pitch.getOpenTime() != null && !pitch.getOpenTime().isBlank())
                    ? pitch.getOpenTime().trim() : "14:00";
            String dayEnd = (pitch.getCloseTime() != null && !pitch.getCloseTime().isBlank())
                    ? pitch.getCloseTime().trim() : "22:30";
            timeSlot = dayStart + " - " + dayEnd;
        }
        if (!isWithinOpeningHours(pitch, timeSlot)) {
            return ResponseEntity.badRequest().body(Map.of("message",
                    "Khung giờ nằm ngoài giờ mở cửa của cụm sân (" + pitch.getOpenTime() + " - " + pitch.getCloseTime() + ")."));
        }

        // Hủy các đơn PENDING_PAYMENT + UNPAID quá hạn 15 phút TRƯỚC khi chọn sân AUTO / check trùng
        List<Booking> rawCourtBookings = bookingRepository.findByPitchIdAndBookingDate(id, bookingDate);
        LocalDateTime nowExpireCheck = LocalDateTime.now();
        for (Booking b : rawCourtBookings) {
            if ("PENDING_PAYMENT".equalsIgnoreCase(b.getStatus())
                    && "UNPAID".equalsIgnoreCase(b.getPaymentStatus() != null ? b.getPaymentStatus() : "UNPAID")
                    && b.getPaymentExpiresAt() != null
                    && b.getPaymentExpiresAt().isBefore(nowExpireCheck)) {
                b.setStatus("CANCELLED");
                b.setPaymentStatus("EXPIRED");
                b.setCancelReason("Hết thời gian giữ chỗ 15 phút chưa thanh toán");
                b.setCancelledBy("SYSTEM");
                bookingRepository.save(b);
            }
        }
        List<Booking> courtBookings = rawCourtBookings.stream()
                .filter(b -> b.getStatus() == null || !"CANCELLED".equalsIgnoreCase(b.getStatus()))
                .collect(java.util.stream.Collectors.toList());

        // Nếu yêu cầu tự động xếp sân con trống ("AUTO"), tìm sân con đầu tiên còn trống
        String resolvedInputCourt = courtName.trim();
        if ("AUTO".equalsIgnoreCase(resolvedInputCourt)) {
            List<String> courts = pitch.getPitchTypes() != null ? pitch.getPitchTypes() : List.of();
            String checkSlot = timeSlot;
            String autoPicked = null;
            for (String candidate : courts) {
                if (candidate == null || candidate.isBlank()) continue;
                boolean busyBooking = courtBookings.stream().anyMatch(b ->
                        candidate.trim().equalsIgnoreCase(b.getCourtName() != null ? b.getCourtName().trim() : "")
                                && isTimeOverlapping(checkSlot, b.getTimeSlot()));
                if (busyBooking) continue;
                if (findTournamentSlotConflict(pitch, candidate.trim(), bookingDate, checkSlot) != null) continue;
                autoPicked = candidate.trim();
                break;
            }
            if (autoPicked == null) {
                return ResponseEntity.badRequest().body(Map.of(
                        "message", "Tất cả sân con của cụm sân đều đã kín vào khung giờ này! Vui lòng chọn giờ khác."));
            }
            resolvedInputCourt = autoPicked;
        }

        // San con phai thuoc dung cum san nao.
        if (!isCourtOfPitch(pitch, resolvedInputCourt)) {
            return ResponseEntity.badRequest().body(Map.of("message",
                    "Sân con không thuộc cụm sân này. Vui lòng chọn ca của sân trong cụm."));
        }
        final String effectiveCourtName = resolveCourtName(pitch, resolvedInputCourt);

        // Gia + muc coc luon do server tinh lai.
        // Bao san ca ngay: tong gia = tong gia cua TAT CA ca trong ngay (de khop dung
        // bang gia ma tran: ca thuong + ca vang), khong lay 1 ca roi nhan gio.
        int totalPrice;
        if (fullDay) {
            int slotDuration = (pitch.getSlotDurationMinutes() != null && pitch.getSlotDurationMinutes() > 0)
                    ? pitch.getSlotDurationMinutes() : 120;
            List<String> daySlots = generateTimeSlots(
                    pitch.getOpenTime() != null && !pitch.getOpenTime().isBlank() ? pitch.getOpenTime() : "14:00",
                    pitch.getCloseTime() != null && !pitch.getCloseTime().isBlank() ? pitch.getCloseTime() : "22:30",
                    slotDuration);
            totalPrice = 0;
            for (String daySlot : daySlots) {
                totalPrice += computeSlotPrice(pitch, effectiveCourtName, daySlot);
            }
            if (totalPrice <= 0) {
                return ResponseEntity.badRequest().body(Map.of("message",
                        "Không tính được giá bao sân cả ngày. Vui lòng kiểm tra giờ mở cửa của cụm sân."));
            }
        } else {
            totalPrice = computeSlotPrice(pitch, effectiveCourtName, timeSlot);
        }
        // Tinh tien dich vu/trang bi kem theo phia Server (khong tin gia tu client).
        Map<String, Integer> addonPrices = Map.of(
                "bib", 30000,
                "ball", 20000,
                "water", 60000,
                "gloves", 20000
        );
        Map<String, String> addonLabels = Map.of(
                "bib", "2 bộ áo bib phân đội",
                "ball", "Bóng thi đấu tiêu chuẩn",
                "water", "Thùng nước suối ướp lạnh (24 chai)",
                "gloves", "Găng tay thủ môn"
        );
        int addOnsTotal = 0;
        List<String> addOnsNames = new ArrayList<>();
        Object rawAddOns = req.get("addOns");
        if (rawAddOns instanceof List<?> listAddOns) {
            Set<String> seen = new LinkedHashSet<>();
            for (Object item : listAddOns) {
                if (item == null) continue;
                String key = String.valueOf(item).trim().toLowerCase();
                if (addonPrices.containsKey(key) && seen.add(key)) {
                    addOnsTotal += addonPrices.get(key);
                    addOnsNames.add(addonLabels.get(key));
                }
            }
        }
        String addOnsSummary = addOnsNames.isEmpty() ? null : String.join(", ", addOnsNames);
        String customerNote = req.get("note") != null ? String.valueOf(req.get("note")).trim() : null;
        if (customerNote != null && customerNote.isEmpty()) customerNote = null;
        if (customerNote != null && customerNote.length() > 500) customerNote = customerNote.substring(0, 500);

        totalPrice += addOnsTotal;
        int depositPercent = resolveDepositPercent(req.get("depositPercent"), pitch.getMinDepositPercent());
        int depositPaid = computeDeposit(totalPrice, depositPercent);
        int cashDue = totalPrice - depositPaid;

        // Kiểm tra trùng khung giờ dựa trên courtBookings đã lọc & hết hạn ở trên.
        final String effectiveTimeSlot = timeSlot; // fullDay co the da doi timeSlot -> lambda can bien final
        boolean isConflict = courtBookings.stream()
                .anyMatch(b -> b.getCourtName().equalsIgnoreCase(effectiveCourtName) && isTimeOverlapping(effectiveTimeSlot, b.getTimeSlot()));
        if (isConflict) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message",
                    "Khung giờ này đã có đội đặt hoặc bị trùng giờ với một ca thi đấu khác! Vui lòng chọn giờ khác."));
        }
        String tournamentConflict = findTournamentSlotConflict(pitch, effectiveCourtName, bookingDate, effectiveTimeSlot);
        if (tournamentConflict != null) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message",
                    "Sân " + effectiveCourtName + " đang bận lịch thi đấu giải (" + tournamentConflict + ") vào khung giờ này!"));
        }

        String code = "VS-" + id + "-" + java.util.UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        String via = (String) req.getOrDefault("via", "Đặt qua Website");
        boolean isClubBooking = Boolean.TRUE.equals(req.get("isClubBooking"))
                || "true".equalsIgnoreCase(String.valueOf(req.get("isClubBooking")));
        String clubName = req.get("clubName") != null ? String.valueOf(req.get("clubName")).trim() : null;
        if (isClubBooking && (clubName == null || clubName.isEmpty())) {
            clubName = "CLB Cầu Thủ";
        }
        if (isClubBooking) {
            via = "Đại diện " + clubName + " bao sân" + (fullDay ? " cả ngày" : "");
        } else if (fullDay) {
            via = "Bao sân cả ngày";
        }

        String paymentMethod = req.get("paymentMethod") != null
                ? String.valueOf(req.get("paymentMethod")).trim().toUpperCase()
                : "VIETQR";
        if (!Set.of("VIETQR", "CASH_AT_PITCH").contains(paymentMethod)) {
            paymentMethod = "VIETQR";
        }

        boolean isCashAtPitch = "CASH_AT_PITCH".equalsIgnoreCase(paymentMethod);
        Booking booking = Booking.builder()
                .pitchId(id)
                .courtName(effectiveCourtName)
                .courtType((String) req.getOrDefault("courtType", "Sân 7"))
                .bookingDate(bookingDate)
                .timeSlot(timeSlot)
                .customerName(customerName)
                .customerPhone(normalizedPhone)
                .totalPrice(totalPrice)
                .depositPercent(isCashAtPitch ? 0 : depositPercent)
                .depositPaid(isCashAtPitch ? 0 : depositPaid)
                .cashDue(isCashAtPitch ? totalPrice : cashDue)
                .status("PENDING_PAYMENT")
                .paymentMethod(paymentMethod)
                .paymentStatus("UNPAID")
                .paymentExpiresAt(isCashAtPitch ? null : LocalDateTime.now().plusMinutes(15))
                .via(via)
                .isClubBooking(isClubBooking)
                .clubName(isClubBooking ? clubName : null)
                .addOnsSummary(addOnsSummary)
                .addOnsTotal(addOnsTotal)
                .customerNote(customerNote)
                .code(code)
                .build();
        Booking saved;
        try {
            saved = bookingRepository.save(booking);
        } catch (org.springframework.dao.DataIntegrityViolationException e) {
            // Trùng ràng buộc (ca vừa được người khác đặt) → trả 400 thay vì lỗi 500.
            return ResponseEntity.badRequest().body(Map.of("message",
                    "Khung giờ này vừa được đặt. Vui lòng chọn giờ khác."));
        }

        // Chỉ gửi thông báo ngay cho đơn thanh toán tiền mặt tại sân.
        // Đơn VietQR sẽ gửi thông báo "Đã đặt sân thành công" khi khách bấm Hoàn tất thanh toán (tránh lặp thông báo "chờ cọc").
        if (isCashAtPitch) {
            if (pitch.getOwnerId() != null) {
                userRepository.findById(pitch.getOwnerId()).ifPresent(ownerUser -> {
                    if (ownerUser.getEmail() != null && !ownerUser.getEmail().isBlank()) {
                        notificationService.notify("OWNER", ownerUser.getEmail(),
                                "Đơn đặt sân mới: " + effectiveCourtName,
                                customerName + " (" + normalizedPhone + ") vừa đặt " + effectiveCourtName
                                        + " ngày " + bookingDate + " (" + effectiveTimeSlot + "). Mã đơn: " + code + ".",
                                "BOOKING", "/quan-tri-san?bookingCode=" + code);
                    }
                });
            }
            if (me != null && me.getEmail() != null && !me.getEmail().isBlank()) {
                notificationService.notify("PLAYER", me.getEmail(),
                        "Đã đặt sân: " + pitch.getName(),
                        "Đơn " + code + " (" + effectiveCourtName + " • " + bookingDate + " " + effectiveTimeSlot
                                + "). Thanh toán trực tiếp tại sân.",
                        "BOOKING", "/?tab=booking&bookingCode=" + code);
            }
        }

        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }

    private boolean isPastSlotToday(String bookingDate, String timeSlot) {
        if (bookingDate == null || timeSlot == null) return false;
        try {
            LocalDate date = LocalDate.parse(bookingDate.trim());
            if (!date.equals(LocalDate.now())) {
                return date.isBefore(LocalDate.now());
            }
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("(\\d{1,2}):(\\d{2})").matcher(timeSlot);
            if (!m.find()) return false;
            int hh = Integer.parseInt(m.group(1));
            int mm = Integer.parseInt(m.group(2));
            java.time.LocalTime start = java.time.LocalTime.of(hh, mm);
            return !start.isAfter(java.time.LocalTime.now());
        } catch (Exception ignored) {
            return false;
        }
    }

    @PostMapping(value = {"/{id}/book-offline", "/{id}/offline-book"})
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> bookOfflineSlot(
            @PathVariable Long id,
            @RequestBody Map<String, Object> req,
            @AuthenticationPrincipal com.turfzone.model.User me
    ) {
        String courtName = (String) req.get("courtName");
        String timeSlot = (String) req.get("timeSlot");
        String customerName = (String) req.get("customerName");
        String customerPhone = (String) req.get("customerPhone");
        String bookingDate = (String) req.getOrDefault("bookingDate", LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE));
        
        // Chỉ chủ sân của cụm sân này mới được tạo đơn tại quầy — trước đây mọi tài
        // khoản đăng nhập đều đặt được vào cụm sân của người khác (IDOR ghi).
        // KHOÁ dòng sân TRƯỚC khi nạp pitch: nếu nạp trước, JPA trả về entity đã cache
        // và KHÔNG chạy SELECT ... FOR UPDATE → không có khoá → vẫn bán trùng ca.
        pitchRepository.findByIdForUpdate(id);

        Pitch ownerPitch = pitchService.getPitchById(id);
        // San con phai thuoc dung cum san nao (chong dat lien san khong ton tai).
        if (!isCourtOfPitch(ownerPitch, courtName)) {
            return ResponseEntity.badRequest().body(Map.of("message",
                    "Sân con không thuộc cụm sân này. Vui lòng chọn ca của sân trong cụm."));
        }
        final String effectiveCourtName = resolveCourtName(ownerPitch, courtName);
        // Ngay dat & khung gio phai chua qua.
        if (!isBookableDate(bookingDate)) {
            return ResponseEntity.badRequest().body(Map.of("message",
                    "Ngày đặt không hợp lệ hoặc đã qua. Vui lòng chọn ngày từ hôm nay trở đi."));
        }
        if (isPastSlotToday(bookingDate, timeSlot)) {
            return ResponseEntity.badRequest().body(Map.of("message",
                    "Khung giờ này đã bắt đầu hoặc đã qua. Vui lòng chọn ca tiếp theo hoặc ngày khác."));
        }
        // Khung gio phai trong gio mo cua cum san.
        if (!isWithinOpeningHours(ownerPitch, timeSlot)) {
            return ResponseEntity.badRequest().body(Map.of("message",
                    "Khung giờ nằm ngoài giờ mở cửa của cụm sân (" + ownerPitch.getOpenTime() + " - " + ownerPitch.getCloseTime() + ")."));
        }

        try {
            assertOwnsPitch(ownerPitch, me);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", e.getMessage()));
        }

        // GIÁ LUÔN TÍNH Ở SERVER — không nhận totalPrice/depositPaid từ client
        // (client có thể tự khai giá 1đ làm sai số liệu doanh thu của chủ sân).
        // Riêng đơn tại quầy: cho phép chủ sân chọn "Giữ ca / TRUST" (0% cọc)
        // hoặc thu cọc tại quầy (30%/50%/100%).
        Integer totalPrice = computeSlotPrice(ownerPitch, effectiveCourtName, timeSlot);
        Object rawDepType = req.get("depositType");
        Object rawDepPct = req.get("depositPercent");
        boolean isTrustHold = (rawDepType != null && "TRUST".equalsIgnoreCase(String.valueOf(rawDepType).trim()))
                || (rawDepPct != null && "0".equals(String.valueOf(rawDepPct).trim()));
        int depositPercent = isTrustHold ? 0 : resolveDepositPercent(rawDepPct, ownerPitch.getMinDepositPercent());
        Integer depositPaid = isTrustHold ? 0 : computeDeposit(totalPrice, depositPercent);
        Integer cashDue = totalPrice - depositPaid;

        if (courtName == null || timeSlot == null || customerName == null || customerPhone == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng nhập đầy đủ thông tin đặt sân."));
        }

        // Kiểm tra xem ca đã có người đặt chưa (Kiểm tra trùng giờ linh hoạt).
        // Đơn đã hủy thì ca đã trống trở lại nên không tính trùng.
        // KHOÁ dòng sân trước khi kiểm tra trùng ca (xem /book).
        List<Booking> rawCourtBookings = bookingRepository.findByPitchIdAndBookingDate(id, bookingDate);
        LocalDateTime nowExpireCheck = LocalDateTime.now();
        for (Booking b : rawCourtBookings) {
            if ("PENDING_PAYMENT".equalsIgnoreCase(b.getStatus())
                    && "UNPAID".equalsIgnoreCase(b.getPaymentStatus() != null ? b.getPaymentStatus() : "UNPAID")
                    && b.getPaymentExpiresAt() != null
                    && b.getPaymentExpiresAt().isBefore(nowExpireCheck)) {
                b.setStatus("CANCELLED");
                b.setPaymentStatus("EXPIRED");
                b.setCancelReason("Hết thời gian giữ chỗ 15 phút chưa thanh toán");
                b.setCancelledBy("SYSTEM");
                bookingRepository.save(b);
            }
        }
        List<Booking> courtBookings = rawCourtBookings.stream()
                .filter(b -> b.getStatus() == null || !"CANCELLED".equals(b.getStatus()))
                .collect(java.util.stream.Collectors.toList());
        boolean isConflict = courtBookings.stream()
                .anyMatch(b -> b.getCourtName().equalsIgnoreCase(effectiveCourtName) && isTimeOverlapping(timeSlot, b.getTimeSlot()));
        if (isConflict) {
            return ResponseEntity.badRequest().body(Map.of("message", "Khung giờ này đã có đội đặt hoặc bị trùng giờ với một ca thi đấu khác! Vui lòng chọn giờ khác."));
        }
        String tConflictOffline = findTournamentSlotConflict(ownerPitch, effectiveCourtName, bookingDate, timeSlot);
        if (tConflictOffline != null) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Sân " + effectiveCourtName + " đang bận lịch thi đấu giải (" + tConflictOffline + ") vào khung giờ này!"));
        }

        String code = "VS-" + id + "-" + java.util.UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        String offlineVia = (String) req.getOrDefault("via", "Tạo Tại Quầy");
        boolean isClubBookingOffline = Boolean.TRUE.equals(req.get("isClubBooking"))
                || "true".equalsIgnoreCase(String.valueOf(req.get("isClubBooking")));
        String clubNameOffline = req.get("clubName") != null ? String.valueOf(req.get("clubName")).trim() : null;
        if (isClubBookingOffline && (clubNameOffline == null || clubNameOffline.isEmpty())) {
            clubNameOffline = "CLB Cầu Thủ";
        }
        if (isClubBookingOffline) {
            offlineVia = "Đại diện " + clubNameOffline + " bao sân";
        }

        Booking booking = Booking.builder()
                .pitchId(id)
                .courtName(effectiveCourtName)
                .courtType((String) req.getOrDefault("courtType", "Sân 7"))
                .bookingDate(bookingDate)
                .timeSlot(timeSlot)
                .customerName(customerName)
                .customerPhone(customerPhone)
                .totalPrice(totalPrice)
                .depositPercent(depositPercent)
                .depositPaid(depositPaid)
                .cashDue(cashDue)
                .status("BOOKED")
                .paymentMethod("CASH_AT_PITCH")
                .paymentStatus("CONFIRMED")
                .paymentConfirmedAt(LocalDateTime.now())
                .via(offlineVia)
                .isClubBooking(isClubBookingOffline)
                .clubName(isClubBookingOffline ? clubNameOffline : null)
                .code(code)
                .build();

Booking saved = bookingRepository.save(booking);
        // Gửi cho CHÍNH chủ sân của cụm sân này. Trước đây targetRole="OWNER" khiến
        // mọi chủ sân trong hệ thống đều thấy SĐT + tên khách của cụm sân khác.
        String ownerEmail = ownerPitch.getOwnerId() != null
                ? userRepository.findById(ownerPitch.getOwnerId()).map(u -> u.getEmail()).orElse(null)
                : null;
        if (ownerEmail != null) {
            notificationService.notify("OWNER", ownerEmail,
                    "Đơn đặt sân mới: " + customerName,
                    customerName + " vừa đặt " + courtName + " ca " + timeSlot + " ngày " + bookingDate + ". Mã: " + code + ".",
                    "BOOKING", null);
        }

        // Gửi email xác nhận cho KHÁCH + báo cho CHỦ SÂN (nếu đã bật SMTP).
        // Lỗi email KHÔNG làm hỏng việc tạo đơn — đơn đã lưu ở trên.
        sendBookingEmails(saved);

        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }

    /**
     * Gửi email cho khách đặt sân và cho chủ sân của cụm sân.
     * Toàn bộ lỗi đều bị nuốt bên trong EmailService.
     */
    private void sendBookingEmails(Booking b) {
        Pitch pitch = b.getPitchId() != null
                ? pitchRepository.findById(b.getPitchId()).orElse(null) : null;

        // 1) Khách: dùng SĐT nếu là email hợp lệ, không thì thử tìm user theo SĐT.
// (khai báo final ở dưới để dùng được trong lambda của Thread)

        // 2) Chủ sân: tìm theo ownerId -> email trong bảng users.
        String ownerMailTmp = null;
        if (pitch != null && pitch.getOwnerId() != null) {
            ownerMailTmp = userRepository.findById(pitch.getOwnerId())
                    .map(u -> u.getEmail())
                    .orElse(null);
        }
        final String ownerMail = ownerMailTmp;
        final String customerMail = resolveCustomerEmail(b.getCustomerPhone());

        // Chạy nền để không làm chậm phản hồi cho người đặt.
        Thread t = new Thread(() -> {
            if (customerMail != null) emailService.sendBookingConfirmationToCustomer(b, pitch, customerMail);
            if (ownerMail != null) emailService.sendNewBookingToOwner(b, pitch, ownerMail);
        }, "Turfzone-mail-booking-" + b.getId());
        t.setDaemon(true);
        t.start();
    }

    /**
     * Tìm email của khách: nếu SĐT để dạng email thì dùng luôn,
     * ngược lại tra bảng users theo số điện thoại.
     */
    private String resolveCustomerEmail(String phoneOrEmail) {
        if (phoneOrEmail == null || phoneOrEmail.isBlank()) return null;
        String s = phoneOrEmail.trim();
        if (EmailService.isValidEmail(s)) return s;
        String digits = s.replaceAll("\\s+", "");
        // Dung tim nhom (findUsersByPhone) thay findByPhone (Optional) de tranh
        // NonUniqueResultException khi tim thay nhieu user cung cung mot so dien thoai.
        return userRepository.findUsersByPhone(digits)
                .stream()
                .map(com.turfzone.model.User::getEmail)
                .filter(EmailService::isValidEmail)
                .findFirst()
                .orElse(null);
    }

    /**
     * Chống IDOR: người gọi phải là chủ sân của đơn đặt đó, hoặc ADMIN.
     * Trước đây chỉ kiểm tra role OWNER/ADMIN nên bất kỳ chủ sân nào cũng check-in /
     * huỷ / xóa được đơn của cụm sân khác — thậm chí đặt cashDue = 0 (mất tiền thật).
     */
    /** Định dạng số tiền kiểu Việt Nam: 175000 -> "175.000đ". */
    private String formatVnd(Number amount) {
        if (amount == null) return "0đ";
        java.text.DecimalFormat df = new java.text.DecimalFormat("#,##0",
                new java.text.DecimalFormatSymbols(new java.util.Locale("vi", "VN")));
        return df.format(amount) + "đ";
    }

    private void assertOwnsBooking(Booking b, com.turfzone.model.User me) {
        if (me == null) {
            throw new IllegalArgumentException("Cần đăng nhập để quản lý đơn đặt sân.");
        }
        boolean isAdmin = me.getRole() != null && "ADMIN".equals(me.getRole().name());
        if (isAdmin) return;

        Pitch pitch = b.getPitchId() != null
                ? pitchRepository.findById(b.getPitchId()).orElse(null)
                : null;
        if (pitch == null || pitch.getOwnerId() == null) {
            throw new IllegalArgumentException("Không xác định được chủ sân của đơn này, chỉ Quản Trị viên được phép thao tác.");
        }
        if (!pitch.getOwnerId().equals(me.getId())) {
            throw new IllegalArgumentException("Bạn không phải chủ sân của đơn đặt này.");
        }
    }

    /** Chặn OWNER sửa cụm sân không thuộc sở hữu của họ. */
    private void assertOwnsPitch(Pitch pitch, com.turfzone.model.User me) {
        if (me == null) {
            throw new IllegalArgumentException("Cần đăng nhập để quản lý cụm sân.");
        }
        boolean isAdmin = me.getRole() != null && "ADMIN".equals(me.getRole().name());
        if (isAdmin) return;
        if (pitch.getOwnerId() == null) {
            throw new IllegalArgumentException("Cụm sân này chưa có chủ sở hữu, chỉ Quản Trị viên được phép cập nhật.");
        }
        if (!pitch.getOwnerId().equals(me.getId())) {
            throw new IllegalArgumentException("Bạn không phải chủ sân của cụm sân này.");
        }
    }

    /**
     * API Thêm Sân Con Mới Vào Cụm Sân (Lưu trực tiếp vào MySQL)
     */
    @PostMapping("/{id}/add-court")
    @PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
    public ResponseEntity<?> addCourtToPitch(
            @PathVariable Long id,
            @RequestBody Map<String, Object> req,
            @AuthenticationPrincipal com.turfzone.model.User me
    ) {
        String courtName = (String) req.get("courtName");
        if (courtName == null || courtName.trim().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Tên sân con không được để trống."));
        }

        Pitch pitch;
        try {
            pitch = pitchService.getPitchById(id);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
        try {
            assertOwnsPitch(pitch, me);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", e.getMessage()));
        }

        String trimmedCourt = courtName.trim();
        List<String> types = pitch.getPitchTypes();
        if (types == null) {
            types = new ArrayList<>();
        } else {
            types = new ArrayList<>(types);
        }

        boolean dupCourt = types.stream().anyMatch(t -> t != null && t.trim().equalsIgnoreCase(trimmedCourt));
        if (dupCourt) {
            return ResponseEntity.badRequest().body(Map.of("message", "Sân con \"" + trimmedCourt + "\" đã tồn tại trong cụm sân."));
        }

        types.add(trimmedCourt);
        pitch.setPitchTypes(types);

        // Luu gia rieng cua san con (chu san nhap) — chan gia am hoac <= 0 neu co truyen.
        Integer courtBasePrice = readPrice(req.get("basePrice"));
        Integer courtPeakPrice = readPrice(req.get("peakPrice"));
        if (req.get("basePrice") != null && !req.get("basePrice").toString().isBlank()
                && (courtBasePrice == null || courtBasePrice <= 0)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giá thường của sân con phải lớn hơn 0."));
        }
        if (req.get("peakPrice") != null && !req.get("peakPrice").toString().isBlank()
                && (courtPeakPrice == null || courtPeakPrice <= 0)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giá giờ vàng của sân con phải lớn hơn 0."));
        }
        if (courtBasePrice != null) {
            Map<String, Integer> baseMap = new HashMap<>(pitch.getCourtBasePrices());
            baseMap.put(trimmedCourt, courtBasePrice);
            pitch.setCourtBasePrices(baseMap);
        }
        if (courtPeakPrice != null) {
            Map<String, Integer> peakMap = new HashMap<>(pitch.getCourtPeakPrices());
            peakMap.put(trimmedCourt, courtPeakPrice);
            pitch.setCourtPeakPrices(peakMap);
        }
        Pitch updated = pitchRepository.save(pitch);
        if (me != null) {
            pitchService.checkAndAutoApproveOwner(updated, me);
        }

        return ResponseEntity.ok(Map.of(
                "message", "Thêm sân con mới thành công!",
                "pitchTypes", updated.getPitchTypes()
        ));
    }

    /**
     * API Check-in Khách Vào Sân
     */
    /**
     * Khách gửi minh chứng chuyển khoản / thanh toán cọc (PENDING_PAYMENT -> giữ chỗ chờ chủ sân đối soát).
     */
    @PostMapping("/bookings/{bookingId}/submit-payment-proof")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> submitPaymentProof(
            @PathVariable Long bookingId,
            @RequestBody Map<String, Object> req,
            @AuthenticationPrincipal com.turfzone.model.User me
    ) {
        return bookingRepository.findById(bookingId).map(b -> {
            if ("CANCELLED".equalsIgnoreCase(b.getStatus())) {
                return ResponseEntity.badRequest().body(Map.of("message", "Đơn đặt sân đã bị hủy hoặc hết hạn giữ chỗ."));
            }
            if ("BOOKED".equalsIgnoreCase(b.getStatus()) || "PLAYING".equalsIgnoreCase(b.getStatus()) || "COMPLETED".equalsIgnoreCase(b.getStatus())) {
                return ResponseEntity.ok(Map.of("message", "Đơn này đã được xác nhận thanh toán.", "booking", b));
            }
            if (req.get("paymentMethod") != null) {
                String pm = String.valueOf(req.get("paymentMethod")).trim().toUpperCase();
                if (!Set.of("VIETQR", "CASH_AT_PITCH").contains(pm)) {
                    pm = "VIETQR";
                }
                b.setPaymentMethod(pm);
            }
            String txRef = req.get("transactionRef") != null ? String.valueOf(req.get("transactionRef")).trim() : "";
            String proofUrl = req.get("paymentProofUrl") != null ? String.valueOf(req.get("paymentProofUrl")).trim() : "";
            String note = req.get("paymentNote") != null ? String.valueOf(req.get("paymentNote")).trim() : "";

            boolean autoConfirm = !"false".equalsIgnoreCase(
                    System.getenv().getOrDefault("PAYMENT_AUTO_CONFIRM", "true"));
            String effectiveTxRef = txRef.isEmpty()
                    ? (autoConfirm ? "AUTO-VIETQR-" + b.getCode() : null)
                    : txRef;

            b.setTransactionRef(effectiveTxRef);
            b.setPaymentProofUrl(proofUrl.isEmpty() ? null : proofUrl);
            b.setPaymentNote(note.isEmpty()
                    ? (autoConfirm ? "Tự động đối soát thanh toán VietQR (chế độ demo)" : null)
                    : note);
            b.setPaymentSubmittedAt(LocalDateTime.now());
            if (autoConfirm) {
                b.setStatus("BOOKED");
                b.setPaymentStatus("CONFIRMED");
                b.setPaymentExpiresAt(null);
            } else {
                b.setPaymentStatus("PROOF_SUBMITTED");
            }
            Booking saved = bookingRepository.save(b);

            if (b.getPitchId() != null) {
                String bookingCodeParam = b.getCode() != null ? b.getCode() : "";
                pitchRepository.findById(b.getPitchId()).ifPresent(pitch -> {
                    if (pitch.getOwnerId() != null) {
                        userRepository.findById(pitch.getOwnerId()).ifPresent(owner -> {
                            if (owner.getEmail() != null) {
                                notificationService.notify(
                                        "OWNER",
                                        owner.getEmail(),
                                        autoConfirm
                                                ? "Đã tự động nhận cọc: " + bookingCodeParam
                                                : "Khách đã gửi minh chứng cọc: " + bookingCodeParam,
                                        autoConfirm
                                                ? b.getCustomerName() + " đã thanh toán cọc ca " + b.getTimeSlot()
                                                        + " tại " + b.getCourtName() + " (Mã GD: " + effectiveTxRef + "). Hệ thống đã tự động xác nhận ca."
                                                : b.getCustomerName() + " vừa báo đã thanh toán cọc ca " + b.getTimeSlot()
                                                        + (txRef.isEmpty() ? "" : " (Mã GD: " + txRef + ")") + ". Vui lòng kiểm tra và xác nhận.",
                                        "BOOKING",
                                        "/quan-tri-san?bookingCode=" + bookingCodeParam
                                );
                            }
                        });
                    }
                });
            }

            if (autoConfirm && me != null && me.getEmail() != null) {
                try {
                    String bookingCodeParam = b.getCode() != null ? b.getCode() : "";
                    notificationService.notify(
                            "PLAYER",
                            me.getEmail(),
                            "Đặt Sân Thành Công: " + bookingCodeParam,
                            "Ca " + b.getTimeSlot() + " tại " + b.getCourtName()
                                    + " đã được đối soát tự động và xác nhận. Mã vé: " + bookingCodeParam + ".",
                            "BOOKING",
                            "/?tab=booking&bookingCode=" + bookingCodeParam
                    );
                } catch (Exception ignored) {
                }
            }

            return ResponseEntity.ok(Map.of(
                    "message", autoConfirm
                            ? "Đã đối soát tự động thành công! Ca sân của bạn đã được xác nhận."
                            : "Đã gửi minh chứng thanh toán thành công! Đơn đang chờ chủ sân đối soát.",
                    "autoConfirmed", autoConfirm,
                    "booking", saved
            ));
        }).orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Không tìm thấy đơn đặt sân.")));
    }

    /**
     * Chủ sân từ chối minh chứng chuyển khoản nếu chưa nhận được tiền.
     */
    @PostMapping("/bookings/{bookingId}/reject-payment")
    @PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
    public ResponseEntity<?> rejectBookingPayment(
            @PathVariable Long bookingId,
            @RequestBody(required = false) Map<String, Object> req,
            @AuthenticationPrincipal com.turfzone.model.User me
    ) {
        return bookingRepository.findById(bookingId).map(b -> {
            try {
                assertOwnsBooking(b, me);
            } catch (IllegalArgumentException e) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", e.getMessage()));
            }
            if (!"PENDING_PAYMENT".equalsIgnoreCase(b.getStatus())) {
                return ResponseEntity.badRequest().body(Map.of("message", "Chỉ từ chối đối soát với đơn đang chờ thanh toán."));
            }
            String reason = req != null && req.get("reason") != null && !String.valueOf(req.get("reason")).trim().isEmpty()
                    ? String.valueOf(req.get("reason")).trim()
                    : "Chủ sân chưa nhận được tiền chuyển khoản, vui lòng kiểm tra lại và gửi lại minh chứng.";
            b.setPaymentStatus("REJECTED");
            b.setPaymentNote(reason);
            b.setPaymentExpiresAt(LocalDateTime.now().plusMinutes(10));
            Booking saved = bookingRepository.save(b);
            return ResponseEntity.ok(Map.of(
                    "message", "Đã ghi nhận từ chối đối soát cọc.",
                    "booking", saved
            ));
        }).orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Không tìm thấy đơn đặt sân.")));
    }

    /**
     * API Xác Nhận Thanh Toán Cọc (chuyển PENDING_PAYMENT -> BOOKED)
     */
    @PutMapping("/bookings/{bookingId}/confirm-payment")
    @PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
    public ResponseEntity<?> confirmBookingPayment(
            @PathVariable Long bookingId,
            @AuthenticationPrincipal com.turfzone.model.User me
    ) {
        return bookingRepository.findById(bookingId).map(b -> {
            // Chong IDOR: chi chu san cua don nay (hoac ADMIN) duoc xac nhan coc.
            try {
                assertOwnsBooking(b, me);
            } catch (IllegalArgumentException e) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", e.getMessage()));
            }
            if ("CANCELLED".equalsIgnoreCase(b.getStatus())) {
                return ResponseEntity.badRequest().body(Map.of("message", "Đơn đã hủy, không thể xác nhận thanh toán."));
            }
            if ("PLAYING".equalsIgnoreCase(b.getStatus()) || "COMPLETED".equalsIgnoreCase(b.getStatus())) {
                return ResponseEntity.badRequest().body(Map.of("message", "Đơn đã diễn ra/đang thi đấu rồi, không cần xác nhận cọc."));
            }
            // Xac nhan coc online: PENDING_PAYMENT -> BOOKED (da thu coc -> cho chu san mo cua luong check-in).
            // Idempotent voi BOOKED -> giu nguyen, khong tao them/cu nhan.
            boolean transitioned = !"BOOKED".equalsIgnoreCase(b.getStatus());
            if (transitioned) {
                b.setStatus("BOOKED");
            }
            b.setPaymentStatus("CONFIRMED");
            b.setPaymentConfirmedAt(LocalDateTime.now());
            b.setPaymentNote(null);
            Booking saved = bookingRepository.save(b);
            return ResponseEntity.ok(Map.of(
                    "message", transitioned
                            ? "Xác nhận cọc thành công! Sân đã có chủ chính thức."
                            : "Đơn đã ở trạng thái BOOKED từ trước.",
                    "booking", saved));
        }).orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Không tìm thấy đơn đặt này.")));
    }

    @PutMapping("/bookings/{bookingId}/check-in")
    @PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
    public ResponseEntity<?> checkInBooking(
            @PathVariable Long bookingId,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        return bookingRepository.findById(bookingId).map(b -> {
            try {
                assertOwnsBooking(b, me);
            } catch (IllegalArgumentException e) {
                return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
            }
            // Đơn đã hủy không được check-in lại (làm sai dấu vết huỷ + cộng sai doanh thu).
            if ("CANCELLED".equalsIgnoreCase(b.getStatus())) {
                return ResponseEntity.badRequest().body(Map.of("message", "Đơn này đã hủy, không thể check-in."));
            }
            // Sau khi sửa luồng đặt online (PENDING_PAYMENT -> BOOKED), check-in chỉ hợp lệ khi chủ ca
            // đã được xác nhận cọc (BOOKED). Cho check-in sớm trên PENDING_PAYMENT sẽ mất tiền cọc.
            if (!"BOOKED".equalsIgnoreCase(b.getStatus())) {
                return ResponseEntity.badRequest().body(Map.of(
                        "message", "Đơn chưa được xác nhận cọc cho ca này. Vui lòng xác nhận thanh toán cọc trước khi check-in."));
            }
            b.setStatus("PLAYING");
            // Giu so tien da thu tai quay thay vi xoa cashDue — doanh thu phai
            // tinh ca phan coc online + phan mat tai quay.
            b.setCashCollected(b.getCashDue() != null ? b.getCashDue() : 0);
            b.setCashDue(0); // Đã thu đủ tại quầy
            bookingRepository.save(b);
            return ResponseEntity.ok(Map.of("message", "Check-in thành công! Khách đã vào sân.", "booking", b));
        }).orElse(ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Không tìm thấy đơn đặt này.")));
    }

    /**
     * API Tất Toán & Hoàn Tất Trả Ca Sân (PLAYING -> COMPLETED)
     */
    @PutMapping("/bookings/{bookingId}/complete")
    @PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
    public ResponseEntity<?> completeBooking(
            @PathVariable Long bookingId,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        return bookingRepository.findById(bookingId).map(b -> {
            try {
                assertOwnsBooking(b, me);
            } catch (IllegalArgumentException e) {
                return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
            }
            if ("CANCELLED".equalsIgnoreCase(b.getStatus())) {
                return ResponseEntity.badRequest().body(Map.of("message", "Đơn này đã hủy, không thể tất toán."));
            }
            b.setStatus("COMPLETED");
            if (b.getCashCollected() == null || b.getCashCollected() == 0) {
                b.setCashCollected(b.getCashDue() != null ? b.getCashDue() : 0);
            }
            b.setCashDue(0);
            bookingRepository.save(b);
            return ResponseEntity.ok(Map.of("message", "Tất toán và hoàn thành ca đặt sân thành công!", "booking", b));
        }).orElse(ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Không tìm thấy đơn đặt này.")));
    }

    /**
     * API Hủy Ca Đặt (Có Lý Do Hủy và Gửi Thông Báo Tới Người Đặt Sân)
     */
@PostMapping("/bookings/{bookingId}/reschedule")
@PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
public ResponseEntity<?> rescheduleBooking(
        @PathVariable Long bookingId,
        @RequestBody(required = false) Map<String, Object> req,
        @AuthenticationPrincipal com.turfzone.model.User me
) {
    return bookingRepository.findById(bookingId).map(b -> {
        try {
            assertOwnsBooking(b, me);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
        if ("CANCELLED".equalsIgnoreCase(b.getStatus())) {
            return ResponseEntity.badRequest().body(Map.of("message", "Don da huy, khong the dat lai lich."));
        }
        if (!"BOOKED".equalsIgnoreCase(b.getStatus()) && !"PENDING_PAYMENT".equalsIgnoreCase(b.getStatus())) {
            return ResponseEntity.badRequest().body(Map.of("message", "Chỉ cho phép chuyển sân/đổi lịch cho đơn chờ cọc hoặc đã giữ ca."));
        }
        String newTimeSlot = b.getTimeSlot();
        String newBookingDate = b.getBookingDate();
        String newCourtName = b.getCourtName();
        if (req != null) {
            if (req.get("newTimeSlot") != null) newTimeSlot = String.valueOf(req.get("newTimeSlot"));
            if (req.get("newBookingDate") != null) newBookingDate = String.valueOf(req.get("newBookingDate"));
            if (req.get("newCourtName") != null && !String.valueOf(req.get("newCourtName")).isBlank()) {
                newCourtName = String.valueOf(req.get("newCourtName")).trim();
            }
        }
        if (newTimeSlot == null || newTimeSlot.isBlank() || newBookingDate == null || newBookingDate.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Thieu newTimeSlot/newBookingDate de dat lai lich."));
        }
        Pitch pitchObj = pitchRepository.findById(b.getPitchId()).orElse(null);
        if (pitchObj != null && !newCourtName.equalsIgnoreCase(b.getCourtName())) {
            if (!isCourtOfPitch(pitchObj, newCourtName)) {
                return ResponseEntity.badRequest().body(Map.of("message", "Sân con " + newCourtName + " không thuộc cụm sân này."));
            }
            newCourtName = resolveCourtName(pitchObj, newCourtName);
        }
        final String checkCourt = newCourtName;
        final String checkSlot = newTimeSlot;
        boolean hasClash = bookingRepository.findByPitchIdAndBookingDate(b.getPitchId(), newBookingDate).stream()
                .filter(other -> !other.getId().equals(b.getId()) && (other.getStatus() == null || !"CANCELLED".equalsIgnoreCase(other.getStatus())))
                .anyMatch(other -> checkCourt.equalsIgnoreCase(other.getCourtName()) && isTimeOverlapping(checkSlot, other.getTimeSlot()));
        if (hasClash) {
            return ResponseEntity.badRequest().body(Map.of("message", "Sân " + checkCourt + " khung giờ " + checkSlot + " đã có khách đặt!"));
        }
        String tConflict = pitchObj != null ? findTournamentSlotConflict(pitchObj, checkCourt, newBookingDate, checkSlot) : null;
        if (tConflict != null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Sân " + checkCourt + " đang bận lịch giải (" + tConflict + ")!"));
        }
        triggerWaitlistNotification(b.getPitchId(), b.getCourtName(), b.getBookingDate(), b.getTimeSlot());
        String oldCourt = b.getCourtName();
        b.setCourtName(newCourtName);
        b.setBookingDate(newBookingDate);
        b.setTimeSlot(newTimeSlot);
        Booking saved = bookingRepository.save(b);
        scopedActivityNotifyService.notifyBookingCustomer(
                saved, null,
                "Cập nhật sân/lịch ca " + (b.getCode() != null ? b.getCode() : ""),
                "Chủ sân đã chuyển ca từ " + oldCourt + " sang " + newCourtName + " (" + newBookingDate + " · " + newTimeSlot + ").",
                "BOOKING_RESCHEDULED"
        );
            return ResponseEntity.ok(Map.of("message", "Da dat lai lich thanh cong!", "booking", saved));
        }).orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Khong tim thay don dat nay.")));
    }

    @PostMapping("/bookings/{bookingId}/cancel")
    @PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
    public ResponseEntity<?> cancelBookingWithReason(
            @PathVariable Long bookingId,
            @RequestBody(required = false) Map<String, Object> req,
            @AuthenticationPrincipal com.turfzone.model.User me
    ) {
        String reason = (req != null && req.get("reason") != null && !req.get("reason").toString().trim().isEmpty())
                ? req.get("reason").toString().trim()
                : "Chủ sân thông báo bảo trì hoặc thời tiết không đảm bảo";
        // Server quyết định ai hủy — không tin giá trị từ client (trước đây client tự khai "ADMIN").
        String cancelledBy = (me != null && "ADMIN".equals(me.getRole().name())) ? "ADMIN" : "OWNER";

        return bookingRepository.findById(bookingId).map(b -> {
            // Chống IDOR: chỉ chủ sân của đơn này (hoặc ADMIN) mới được huỷ.
            try {
                assertOwnsBooking(b, me);
            } catch (IllegalArgumentException e) {
                return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
            }
            boolean wasPaid = !"PENDING_PAYMENT".equalsIgnoreCase(b.getStatus())
                    || "CONFIRMED".equalsIgnoreCase(b.getPaymentStatus());
            int paid = b.getDepositPaid() != null ? b.getDepositPaid() : 0;
            int refund = wasPaid ? paid : 0;
            b.setStatus("CANCELLED");
            triggerWaitlistNotification(b.getPitchId(), b.getCourtName(), b.getBookingDate(), b.getTimeSlot());
            b.setCancelReason(reason);
            b.setCancelledBy(cancelledBy);
            b.setRefundAmount(refund);
            b.setRefundStatus(refund > 0 ? "PENDING_REFUND" : "NONE");

            bookingRepository.save(b);

            // Gửi thông báo (Chuông + Chat DM) cho khách đặt sân (kèm email nếu tra được tài khoản).
            String customerMail = resolveCustomerEmail(b.getCustomerPhone());
            boolean notified = customerMail != null;
            if (notified) {
                scopedActivityNotifyService.notifyBookingCustomer(
                        b, null,
                        "Ca đặt " + (b.getCode() != null ? b.getCode() : "") + " đã bị hủy",
                        "Cụm sân đã hủy ca " + b.getTimeSlot() + " ngày " + b.getBookingDate()
                                + ". Lý do: " + reason
                                + (refund > 0
                                        ? ". Tiền cọc " + formatVnd(refund) + " đang chờ chủ sân hoàn lại."
                                        : "."),
                        "BOOKING"
                );
            }

            Map<String, Object> resp = new HashMap<>();
            resp.put("message", "Đã hủy ca đặt"
                    + (notified ? " và đã gửi thông báo cho khách."
                            : " (khách chưa có tài khoản để nhận thông báo)."));
            resp.put("bookingId", bookingId);
            resp.put("code", b.getCode() != null ? b.getCode() : "—");
            resp.put("customerName", b.getCustomerName());
            resp.put("customerPhone", b.getCustomerPhone());
            resp.put("courtName", b.getCourtName());
            resp.put("timeSlot", b.getTimeSlot());
            resp.put("bookingDate", b.getBookingDate());
            resp.put("cancelReason", reason);
            resp.put("cancelledBy", cancelledBy);
            resp.put("refundDeposit", refund);
            resp.put("refundStatus", b.getRefundStatus());
            resp.put("notified", notified);

            return ResponseEntity.ok((Object) resp);
        }).orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Không tìm thấy đơn đặt này.")));
    }

    /**
     * API Người Đặt Tự Hủy Vé Của Mình.
     * - Chỉ chủ vé được hủy (đối chiếu SĐT trong tài khoản với SĐT trên đơn)
     * - Chỉ hủy được khi ca CHƯA BẮT ĐẦU (đã đá / đang đá thì không đổi)
     * - Giữ lại đơn ở trạng thái CANCELLED để khách còn xem được lịch sử,
     *   các API ma trận/thống kê đã loại đơn CANCELLED nên ca trống lại cho người khác đặt.
     */
    @PostMapping("/bookings/{bookingId}/cancel-by-customer")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> cancelBookingByCustomer(
            @AuthenticationPrincipal User currentUser,
            @PathVariable Long bookingId,
            @RequestBody(required = false) Map<String, Object> req
    ) {
        String rawReason = (req != null && req.get("reason") != null && !req.get("reason").toString().trim().isEmpty())
                ? req.get("reason").toString().trim()
                : "Người đặt tự hủy";
        String reason = rawReason.length() > 300 ? rawReason.substring(0, 300) : rawReason;

        return bookingRepository.findById(bookingId).map(b -> {
            String ownerPhone = currentUser != null && currentUser.getPhone() != null
                      ? currentUser.getPhone().replaceAll("\s", "")
                      : "";
              String bookingPhone = b.getCustomerPhone() != null ? b.getCustomerPhone().replaceAll("\s", "") : "";
              String ownerName = currentUser != null && currentUser.getFullName() != null ? currentUser.getFullName().trim().toLowerCase() : "";
              String bookingName = b.getCustomerName() != null ? b.getCustomerName().trim().toLowerCase() : "";

              boolean isAuthorizedUser = (!ownerPhone.isEmpty() && ownerPhone.equals(bookingPhone))
                      || (!ownerName.isEmpty() && ownerName.equals(bookingName));

              if (!isAuthorizedUser) {
                  return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                          "message", "Bạn chỉ có thể hủy vé đặt bằng chính tài khoản hoặc số điện thoại của mình."));
              }
            if ("CANCELLED".equals(b.getStatus())) {
                return ResponseEntity.badRequest().body(Map.of("message", "Vé này đã được hủy trước đó."));
            }
            if ("PLAYING".equals(b.getStatus()) || "COMPLETED".equals(b.getStatus())) {
                return ResponseEntity.badRequest().body(Map.of(
                        "message", "Ca đã bắt đầu hoặc đã diễn ra nên không thể tự hủy. Vui lòng trao đổi với chủ sân."));
            }
            try {
                if (LocalDate.parse(b.getBookingDate()).isBefore(LocalDate.now())
                        || isPastSlotToday(b.getBookingDate(), b.getTimeSlot())) {
                    return ResponseEntity.badRequest().body(Map.of(
                            "message", "Ca đã bắt đầu hoặc đã qua giờ nên không thể tự hủy trực tuyến. Vui lòng liên hệ chủ sân."));
                }
            } catch (Exception parseErr) {
                // Ngày lưu không đúng định dạng thì cho qua, không chặn người dùng
            }

            boolean wasPaid = !"PENDING_PAYMENT".equalsIgnoreCase(b.getStatus())
                    || "CONFIRMED".equalsIgnoreCase(b.getPaymentStatus());
            int paid = b.getDepositPaid() != null ? b.getDepositPaid() : 0;
            int refund = 0;
            String refundStatus = "NONE";
            if (wasPaid && paid > 0) {
                long hoursLeft = hoursUntilBookingStart(b);
                if (hoursLeft >= 24) {
                    refund = paid;
                    refundStatus = "PENDING_REFUND";
                } else if (hoursLeft >= 6) {
                    refund = Math.round(paid * 0.5f);
                    refundStatus = "PENDING_REFUND";
                } else {
                    refund = 0;
                    refundStatus = "FORFEITED";
                }
            }

            b.setStatus("CANCELLED");
            triggerWaitlistNotification(b.getPitchId(), b.getCourtName(), b.getBookingDate(), b.getTimeSlot());
            b.setCancelReason(reason);
            b.setCancelledBy("CUSTOMER");
            b.setRefundAmount(refund);
            b.setRefundStatus(refundStatus);
            bookingRepository.save(b);

            // Chi thong bao cho CHU SAN cua cum san nay — trước đây gửi role "OWNER"
            // khiến MỌI chủ sân trong hệ thống đều thấy tên + SĐT của khách.
            String cancelOwnerEmail = null;
            if (b.getPitchId() != null) {
                Pitch cp = pitchRepository.findById(b.getPitchId()).orElse(null);
                if (cp != null && cp.getOwnerId() != null) {
                    cancelOwnerEmail = userRepository.findById(cp.getOwnerId())
                            .map(com.turfzone.model.User::getEmail).orElse(null);
                }
            }

            if (cancelOwnerEmail != null && !cancelOwnerEmail.isBlank()) {
                String codeParam = b.getCode() != null ? b.getCode() : "";
                notificationService.notify("OWNER", cancelOwnerEmail,
                        "Khách hủy ca: " + b.getCustomerName(),
                        b.getCustomerName() + " (" + b.getCustomerPhone() + ") vừa hủy " + b.getCourtName()
                                + " ca " + b.getTimeSlot() + " ngày " + b.getBookingDate()
                                + ". Lý do: " + reason
                                + (refund > 0
                                    ? " (Cần hoàn cọc " + formatVnd(refund) + ")."
                                    : ("FORFEITED".equals(refundStatus) ? " (Hủy sát giờ < 6h, không hoàn cọc)." : ".")),
                        "BOOKING", "/quan-tri-san?bookingCode=" + codeParam);
            }

            Map<String, Object> resp = new HashMap<>();
            resp.put("message", refund > 0
                    ? "Đã hủy vé thành công. Số tiền cọc được hoàn theo chính sách: " + formatVnd(refund) + "."
                    : ("FORFEITED".equals(refundStatus)
                        ? "Đã hủy vé thành công. Do hủy sát giờ (< 6 tiếng) nên không được hoàn tiền cọc."
                        : "Đã hủy vé thành công. Khung giờ đã mở lại cho khách khác đặt."));
            resp.put("bookingId", bookingId);
            resp.put("code", b.getCode() != null ? b.getCode() : "—");
            resp.put("refundDeposit", refund);
            resp.put("refundStatus", refundStatus);
            return ResponseEntity.ok((Object) resp);
        }).orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Không tìm thấy vé đặt này.")));
    }

    /**
     * Chủ sân đánh dấu đã hoàn trả tiền cọc cho khách sau khi hủy ca.
     */
    @PostMapping("/bookings/{bookingId}/mark-refunded")
    @PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
    public ResponseEntity<?> markBookingRefunded(
            @PathVariable Long bookingId,
            @AuthenticationPrincipal com.turfzone.model.User me
    ) {
        return bookingRepository.findById(bookingId).map(b -> {
            try {
                assertOwnsBooking(b, me);
            } catch (IllegalArgumentException e) {
                return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
            }
            if (!"CANCELLED".equalsIgnoreCase(b.getStatus())) {
                return ResponseEntity.badRequest().body(Map.of("message", "Chỉ xác nhận hoàn cọc cho đơn đã hủy."));
            }
            b.setRefundStatus("REFUNDED");
            b.setRefundedAt(LocalDateTime.now());
            Booking saved = bookingRepository.save(b);
            return ResponseEntity.ok(Map.of(
                    "message", "Đã xác nhận hoàn trả tiền cọc cho khách.",
                    "booking", saved
            ));
        }).orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Không tìm thấy đơn đặt sân.")));
    }

    /**
     * Gửi Lời Nhắc Nhở Trả Sân Văn Minh.
     * Cho phép đội ca sau hoặc chủ sân gửi thông báo lịch sự, văn minh nhắc nhở ca đang đá sắp hết giờ.
     */
    @PostMapping("/bookings/{bookingId}/remind-handover")
    public ResponseEntity<?> remindHandover(
            @PathVariable Long bookingId,
            @RequestBody(required = false) Map<String, Object> req,
            @AuthenticationPrincipal User me
    ) {
        return bookingRepository.findById(bookingId).map(b -> {
            String court = b.getCourtName();
            String slot = b.getTimeSlot();
            String senderName = me != null && me.getFullName() != null ? me.getFullName() : "Đội ca kế tiếp";
            String customMessage = req != null && req.get("message") != null ? req.get("message").toString().trim() : "";

            String reminderText = customMessage.isEmpty()
                    ? "⚽ Lời nhắc bàn giao sân văn minh: Ca thi đấu [" + slot + "] tại sân [" + court + "] sắp kết thúc. "
                      + senderName + " đã có mặt sẵn sàng, xin mời anh em hoàn tất bàn giao sân nhé! Cảm ơn anh em! 🤝"
                    : customMessage;

            // Gửi thông báo đến người đặt vé
            String customerPhone = b.getCustomerPhone() != null ? b.getCustomerPhone().replaceAll("\\s+", "") : "";
            if (!customerPhone.isEmpty()) {
                userRepository.findByPhone(customerPhone).ifPresent(u -> {
                    notificationService.notify("PLAYER", u.getEmail(),
                            "📢 Lời nhắc bàn giao sân: " + court,
                            reminderText,
                            "HANDOVER_REMINDER", "/pitches/" + b.getPitchId());
                });
            }

            // Gửi thông báo đến chủ sân
            pitchRepository.findById(b.getPitchId()).ifPresent(p -> {
                if (p.getOwnerId() != null) {
                    userRepository.findById(p.getOwnerId()).ifPresent(owner -> {
                        notificationService.notify("OWNER", owner.getEmail(),
                                "Báo nhắc trả sân ca " + slot + " (" + court + ")",
                                reminderText,
                                "HANDOVER_REMINDER", "/pitches/" + b.getPitchId());
                    });
                }
            });

            return ResponseEntity.ok(Map.of(
                    "success", true,
                    "message", "Đã gửi lời nhắc bàn giao sân văn minh thành công!",
                    "reminderText", reminderText
            ));
        }).orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Không tìm thấy vé đặt sân")));
    }

@DeleteMapping("/bookings/{bookingId}")
    @PreAuthorize("hasAnyRole('OWNER', 'ADMIN')")
    public ResponseEntity<?> cancelBooking(
            @PathVariable Long bookingId,
            @RequestParam(required = false) String reason,
            @AuthenticationPrincipal com.turfzone.model.User me
    ) {
        String cancelReason = (reason != null && !reason.trim().isEmpty())
                ? reason.trim()
                : "Chủ sân hủy ca đặt";

        return bookingRepository.findById(bookingId).map(b -> {
            // Chống IDOR: chỉ chủ sân của đơn này (hoặc ADMIN) mới được xóa.
            try {
                assertOwnsBooking(b, me);
            } catch (IllegalArgumentException e) {
                return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
            }
            // Giữ đơn ở trạng thái CANCELLED (không xóa hẳn) để khách còn xem lịch sử
            // và chủ sân đối chiếu được tiền cọc đã hoàn.
            b.setStatus("CANCELLED");
            triggerWaitlistNotification(b.getPitchId(), b.getCourtName(), b.getBookingDate(), b.getTimeSlot());
            b.setCancelReason(cancelReason);
            b.setCancelledBy("OWNER");
            bookingRepository.save(b);

            String customerMail = resolveCustomerEmail(b.getCustomerPhone());
            if (customerMail != null) {
                notificationService.notify("PLAYER", customerMail,
                        "Ca đặt " + (b.getCode() != null ? b.getCode() : "") + " đã bị hủy",
                        "Cụm sân đã hủy ca " + b.getTimeSlot() + " ngày " + b.getBookingDate()
                                + ". Lý do: " + cancelReason
                                + (b.getDepositPaid() != null && b.getDepositPaid() > 0
                                        ? ". Tiền cọc " + formatVnd(b.getDepositPaid()) + " đã được hoàn lại."
                                        : "."),
                        "BOOKING", null);
            }
            return ResponseEntity.ok(Map.of(
                    "message", "Đã hủy ca đặt thành công. Khung giờ đã sẵn sàng cho khách khác.",
                    "bookingId", bookingId,
                    "customerName", b.getCustomerName(),
                    "cancelReason", cancelReason
            ));
        }).orElse(ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Không tìm thấy đơn đặt này.")));
    }

    /**
     * API Tra Cứu Mã Vé Hoặc Số Điện Thoại
     */
    @GetMapping("/bookings/search")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> searchBooking(@RequestParam String query,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        if (query == null || query.trim().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng nhập mã vé hoặc số điện thoại."));
        }
        String clean = query.trim();
        // Chỉ trả đơn thuộc cụm sân của chủ sân này (ADMIN thấy tất cả).
        // Trả entity thô sẽ lộ SĐT + tiền của khách cho bất kỳ ai gọi endpoint.
        // Chỉ trả đơn mà người gọi có quyền xem:
        //  - ADMIN: tất cả.
        //  - Chủ sân: đơn trong cụm sân của họ.
        //  - Cầu thủ: đơn có SĐT khớp chính mình.
        // Trước đây endpoint công khai nên ai cũng dò được SĐT + tiền của khách.
        String myPhone = me != null && me.getPhone() != null
                ? me.getPhone().replaceAll("\\s+", "") : "";
        boolean isAdmin = me != null && "ADMIN".equals(me.getRole().name());
        java.util.function.Predicate<Booking> mine = b -> {
            if (isAdmin) return true;
            if (!myPhone.isEmpty() && b.getCustomerPhone() != null
                    && myPhone.equals(b.getCustomerPhone().replaceAll("\\s+", ""))) return true;
            if (b.getPitchId() == null || me == null) return false;
            Pitch p = pitchRepository.findById(b.getPitchId()).orElse(null);
            return p != null && p.getOwnerId() != null && p.getOwnerId().equals(me.getId());
        };
        Optional<Booking> byCode = bookingRepository.findByCode(clean);
        if (byCode.isPresent() && mine.test(byCode.get())) {
            return ResponseEntity.ok(List.of(byCode.get()));
        }
        List<Booking> byPhone = bookingRepository.findByCustomerPhoneContaining(clean).stream()
                .filter(mine)
                .collect(java.util.stream.Collectors.toList());
        return ResponseEntity.ok(byPhone);
    }

    // =========================================================================
    //  KHU VỰC GIẢ LẬP DỮ LIỆU (DEMO) — chỉ ADMIN / OWNER
    //  Mã đơn sinh ra luôn bắt đầu bằng "SIM-" để tiện dọn dẹp, không lẫn
    //  với đơn thật của khách.
    // =========================================================================

    private static final String SIM_PREFIX = "SIM-";

    private static final String[] SIM_FAMILY = {
            "Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Vũ", "Đặng", "Bùi",
            "Đỗ", "Hồ", "Ngô", "Dương", "Lý", "Phan", "Võ", "Đinh"
    };
    private static final String[] SIM_GIVEN = {
            "Văn Hùng", "Thị Mai", "Quốc Bảo", "Thu Trang", "Minh Tuấn", "Ngọc Ánh",
            "Đức Thành", "Thanh Hà", "Gia Huy", "Phương Linh", "Trọng Nghĩa", "Bích Ngọc",
            "Xuân Sơn", "Hải Đăng", "Khánh Vy", "Tuấn Kiệt", "Mỹ Duyên", "Anh Khoa",
            "Yến Nhi", "Đình Trọng", "Kim Ngân", "Quang Huy", "Thùy Dung", "Hữu Phước"
    };
    private static final String[] SIM_TEAMS = {
            "FC Đại Nắng United", "FC Hoàng Ngọc Hải Châu", "FC Lộc Thủy", "Đội bóng Hải Châu",
            "Team Đà Nẵng", "Đà Nẵng United", "Đà Nẵng City FC", "Đà Nẵng Đông Á",
            "Đại Việt Youth", "Hải Châu Football", "Thanh Khê FC", "Quận 8 Đà Nẵng"
    };

    /**
     * Sinh đơn đặt sân giả lập để demo dashboard chủ sân có doanh thu, tỉ lệ lấp đầy.
     * - Quá khứ: chủ yếu COMPLETED (đã thu tiền mặt) → doanh thu về đúng thực tế
     * - Hôm nay: trộn PLAYING / COMPLETED / BOOKED
     * - Tương lai: chủ yếu BOOKED (đã cọc) → lịch sân đầy đặn
     */
    @PostMapping("/simulate-bookings")
    @PreAuthorize("hasAnyRole('ADMIN', 'OWNER')")
    public ResponseEntity<?> simulateBookings(
            @RequestParam(required = false) Long pitchId,
            @RequestParam(required = false, defaultValue = "14") int pastDays,
            @RequestParam(required = false, defaultValue = "7") int futureDays,
            @RequestParam(required = false, defaultValue = "5") int perDay,
            @AuthenticationPrincipal com.turfzone.model.User me
    ) {
        int past = Math.max(0, Math.min(60, pastDays));
        int future = Math.max(0, Math.min(60, futureDays));
        int per = Math.max(1, Math.min(30, perDay));

        // CHI ghi don gia lap tren cum san CUA CHINH chu san (truoc day bat ky chu san
        // nao cung ghi/xoa duoc don cua cum san khac).
        boolean isAdmin = me != null && me.getRole() != null && "ADMIN".equals(me.getRole().name());
        List<Pitch> pitches;
        if (pitchId != null) {
            Pitch target = pitchService.getPitchById(pitchId);
            if (!isAdmin) {
                try {
                    assertOwnsPitch(target, me);
                } catch (IllegalArgumentException e) {
                    return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
                }
            }
            pitches = List.of(target);
        } else {
            pitches = isAdmin ? pitchRepository.findAll()
                    : pitchRepository.findByOwnerId(me != null ? me.getId() : -1L);
        }

        Random rnd = new Random();
        LocalDate today = LocalDate.now();
        List<Booking> created = new ArrayList<>();

        for (Pitch pitch : pitches) {
            List<String> courts = (pitch.getPitchTypes() != null && !pitch.getPitchTypes().isEmpty())
                    ? pitch.getPitchTypes()
                    : new ArrayList<>(List.of("Sân 1", "Sân 2"));

            int duration = (pitch.getSlotDurationMinutes() != null && pitch.getSlotDurationMinutes() > 0)
                    ? pitch.getSlotDurationMinutes() : 120;
            List<String> slots = generateTimeSlots(pitch.getOpenTime(), pitch.getCloseTime(), duration);
            if (slots.isEmpty()) {
                continue;
            }

            int basePrice = (pitch.getAvgPricePerHour() != null && pitch.getAvgPricePerHour() > 0)
                    ? pitch.getAvgPricePerHour() : 180000;

            for (int offset = -past; offset <= future; offset++) {
                LocalDate day = today.plusDays(offset);
                String dateStr = day.format(DateTimeFormatter.ISO_LOCAL_DATE);

                // Ca đã khai trong ngày này (để không trùng sân/giờ)
                List<Booking> sameDay = new ArrayList<>(bookingRepository.findByPitchIdAndBookingDate(pitch.getId(), dateStr));

                int wanted = per + rnd.nextInt(Math.max(1, per / 2 + 1)); // biến thiên nhẹ cho tự nhiên
                for (int i = 0; i < wanted; i++) {
                    String court = courts.get(rnd.nextInt(courts.size()));
                    String slot = slots.get(rnd.nextInt(slots.size()));

                    boolean conflict = sameDay.stream()
                            .anyMatch(b -> b.getCourtName().equalsIgnoreCase(court) && isTimeOverlapping(slot, b.getTimeSlot()));
                    if (conflict) {
                        continue;
                    }

                    // Ca chiều tối (sau 17:00) đắt hơn — phản ánh thực tế giờ vàng
                    boolean peak = TimeSlotUtil.isPeakStart(slot);
                    int hourPrice = peak && pitch.getPeakPricePerHour() != null && pitch.getPeakPricePerHour() > 0
                            ? pitch.getPeakPricePerHour() : basePrice;
                    // Chia nguyên duration/60 => ca 90 phut bi tinh 1 gio (thieu 50%), ca 45 phut bi tinh 2 gio.
                    int total = (int) Math.round(hourPrice * (duration / 60.0));
                    int deposit = (int) Math.round(total * 0.5 / 1000.0) * 1000;
                    int cash = total - deposit;

                    String status;
                    if (day.isBefore(today)) {
                        int roll = rnd.nextInt(100);
                        status = roll < 82 ? "COMPLETED" : (roll < 92 ? "BOOKED" : "CANCELLED");
                    } else if (day.isEqual(today)) {
                        int roll = rnd.nextInt(100);
                        status = roll < 30 ? "COMPLETED" : (roll < 55 ? "PLAYING" : (roll < 95 ? "BOOKED" : "CANCELLED"));
                    } else {
                        status = rnd.nextInt(100) < 82 ? "BOOKED" : "CANCELLED";
                    }

                    boolean settled = "COMPLETED".equals(status) || "PLAYING".equals(status);

                    Booking booking = Booking.builder()
                            .pitchId(pitch.getId())
                            .courtName(court)
                            .courtType(court)
                            .bookingDate(dateStr)
                            .timeSlot(slot)
                            .customerName(SIM_FAMILY[rnd.nextInt(SIM_FAMILY.length)] + " "
                                    + SIM_GIVEN[rnd.nextInt(SIM_GIVEN.length)])
                            .customerPhone("09" + String.format("%08d", rnd.nextInt(100000000)))
                            .totalPrice(total)
                            .depositPaid(deposit)
                            .cashDue(cash)
                            .status(status)
                            .via(simulateVia(rnd))
                            .code(generateSimCode(pitch.getId()))
                            .build();

                    if ("CANCELLED".equals(status)) {
                        booking.setCancelledBy(rnd.nextBoolean() ? "CUSTOMER" : "OWNER");
                        booking.setCancelReason("Khách đổi lịch / hủy tự do");
                    }

                    Booking saved = bookingRepository.save(booking);
                    sameDay.add(saved);
                    created.add(saved);
                }
            }
        }

        long revenue = created.stream()
                .filter(b -> "COMPLETED".equals(b.getStatus()) || "PLAYING".equals(b.getStatus()))
                .mapToLong(b -> (b.getDepositPaid() == null ? 0 : b.getDepositPaid())
                        + (b.getCashDue() == null ? 0 : b.getCashDue()))
                .sum();

        Map<String, Object> result = new HashMap<>();
        result.put("created", created.size());
        result.put("pitches", pitches.size());
        result.put("pastDays", past);
        result.put("futureDays", future);
        result.put("perDay", per);
        result.put("settledRevenue", revenue);
        result.put("message", "Đã tạo " + created.size() + " đơn giả lập (mã bắt đầu bằng \"SIM-\").");
        return ResponseEntity.ok(result);
    }

    /** Xóa toàn bộ đơn giả lập (mã bắt đầu bằng "SIM-") — đơn thật của khách giữ nguyên. */
    @DeleteMapping("/simulate-bookings")
    @PreAuthorize("hasAnyRole('ADMIN', 'OWNER')")
    public ResponseEntity<?> clearSimulatedBookings(@AuthenticationPrincipal com.turfzone.model.User me) {
        // CHI xoa don gia lap cua cum san cua chu san (truoc day xoa don gia lap cua MOI cum san).
        List<Long> myPitchIds = pitchRepository.findByOwnerId(me != null ? me.getId() : -1L).stream()
                .map(Pitch::getId).collect(java.util.stream.Collectors.toList());
        boolean isAdmin = me != null && me.getRole() != null && "ADMIN".equals(me.getRole().name());
        List<Booking> sims = bookingRepository.findByCodeStartingWith(SIM_PREFIX).stream()
                .filter(b -> isAdmin || (b.getPitchId() != null && myPitchIds.contains(b.getPitchId())))
                .collect(java.util.stream.Collectors.toList());
        bookingRepository.deleteAll(sims);
        return ResponseEntity.ok(Map.of(
                "deleted", sims.size(),
                "message", "Đã xóa " + sims.size() + " đơn giả lập."));
    }

    private String simulateVia(Random rnd) {
        int roll = rnd.nextInt(100);
        if (roll < 50) return "Đặt qua Website";
        if (roll < 85) return "Tạo Tại Quầy";
        return "VietQR";
    }

    /** Mã đơn giả lập: SIM-{pitchId}-{5 chữ số}.
     *  Dùng bộ đếm tăng dần thay vì tra CSDL mỗi lần — sinh ~1500 đơn mà mỗi đơn
     *  một lượt query findByCode sẽ chậm và vô nghĩa. Số ngẫu nhiên 5 chữ số đảm bảo
     *  không trùng với dữ liệu cũ. */
    private String generateSimCode(Long pitchId) {
        simCodeSeq.incrementAndGet();
        return SIM_PREFIX + pitchId + "-" + String.format("%05d", simCodeSeq.get() % 100000);
    }

    /** Bộ đếm mã dùng chung — AtomicInteger để an toàn khi 2 request chạy song song
     *  (nếu không, hai lệnh sinh cùng mã sẽ đụng ràng buộc unique của cột `code`). */
    private final java.util.concurrent.atomic.AtomicInteger simCodeSeq =
            new java.util.concurrent.atomic.AtomicInteger(
                    new java.util.Random().nextInt(1000, 99999));

    /**
     * Kích hoạt thông báo Realtime tới danh sách chờ (Waitlist) khi 1 ca đặt bị hủy hoặc đổi giờ.
     */
    private void triggerWaitlistNotification(Long pitchId, String courtName, String bookingDate, String timeSlot) {
        try {
            if (pitchId == null || courtName == null || bookingDate == null || timeSlot == null) return;
            List<BookingWaitlist> waitlists = bookingWaitlistRepository
                    .findByPitchIdAndCourtNameAndBookingDateAndTimeSlotAndStatus(
                            pitchId, courtName, bookingDate, timeSlot, "WAITING");
            if (waitlists.isEmpty()) return;

            Pitch p = pitchRepository.findById(pitchId).orElse(null);
            String pitchTitle = p != null ? p.getName() : "Sân bóng";

            for (BookingWaitlist w : waitlists) {
                w.setStatus("NOTIFIED");
                w.setNotifiedAt(java.time.LocalDateTime.now());
                bookingWaitlistRepository.save(w);

                if (w.getCustomerEmail() != null && !w.getCustomerEmail().isBlank()) {
                    notificationService.notify("PLAYER", w.getCustomerEmail(),
                            "Slot trống vừa mở: " + pitchTitle,
                            "Sân " + courtName + " khung giờ " + timeSlot + " ngày " + bookingDate + " vừa có người hủy lịch! Đặt ngay kẻo lỡ.",
                            "WAITLIST_AVAILABLE", "/pitches/" + pitchId);
                }
            }
        } catch (Exception e) {
            // Không để lỗi waitlist ảnh hưởng luồng chính
        }
    }

    /**
     * API Người chơi đăng ký vào Danh Sách Chờ (Waitlist) khi slot bị kín.
     */
    @PostMapping("/bookings/waitlist")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> joinWaitlist(
            @RequestBody Map<String, Object> req,
            @AuthenticationPrincipal User currentUser
    ) {
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Vui lòng đăng nhập để đăng ký danh sách chờ."));
        }
        Long pitchId = req.get("pitchId") != null ? Long.parseLong(req.get("pitchId").toString()) : null;
        String courtName = req.get("courtName") != null ? req.get("courtName").toString().trim() : null;
        String bookingDate = req.get("bookingDate") != null ? req.get("bookingDate").toString().trim() : null;
        String timeSlot = req.get("timeSlot") != null ? req.get("timeSlot").toString().trim() : null;

        if (pitchId == null || courtName == null || bookingDate == null || timeSlot == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Thiếu thông tin sân, ca đấu hoặc ngày muốn chờ."));
        }

        Pitch pitch = pitchRepository.findById(pitchId).orElse(null);
        if (pitch == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy sân bóng."));
        }

        Optional<BookingWaitlist> existing = bookingWaitlistRepository
                .findByPitchIdAndCourtNameAndBookingDateAndTimeSlotAndCustomerEmailAndStatus(
                        pitchId, courtName, bookingDate, timeSlot, currentUser.getEmail(), "WAITING");
        if (existing.isPresent()) {
            return ResponseEntity.ok(Map.of("message", "Bạn đã có trong danh sách chờ của khung giờ này rồi!", "waitlist", existing.get()));
        }

        BookingWaitlist wl = BookingWaitlist.builder()
                .pitchId(pitchId)
                .pitchName(pitch.getName())
                .courtName(courtName)
                .bookingDate(bookingDate)
                .timeSlot(timeSlot)
                .customerName(currentUser.getFullName() != null ? currentUser.getFullName() : currentUser.getEmail())
                .customerPhone(currentUser.getPhone())
                .customerEmail(currentUser.getEmail())
                .status("WAITING")
                .build();
        BookingWaitlist saved = bookingWaitlistRepository.save(wl);

        return ResponseEntity.ok(Map.of(
                "message", "Đã lưu vào danh sách chờ! Hệ thống sẽ thông báo ngay khi có người hủy lịch.",
                "waitlist", saved
        ));
    }

    /**
     * API Lấy danh sách các ca đang chờ (Waitlist) của tôi (Cầu thủ)
     */
    @GetMapping("/bookings/my-waitlists")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> getMyWaitlists(@AuthenticationPrincipal User currentUser) {
        if (currentUser == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        List<BookingWaitlist> list = bookingWaitlistRepository.findByCustomerEmailOrderByCreatedAtDesc(currentUser.getEmail());
        return ResponseEntity.ok(list);
    }

    /**
     * API Hủy yêu cầu chờ của tôi (Waitlist)
     */
    @DeleteMapping("/bookings/waitlist/{waitlistId}")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> cancelMyWaitlist(
            @PathVariable Long waitlistId,
            @AuthenticationPrincipal User currentUser
    ) {
        return bookingWaitlistRepository.findById(waitlistId).map(wl -> {
            if (!currentUser.getEmail().equalsIgnoreCase(wl.getCustomerEmail())) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Bạn không có quyền hủy mục này."));
            }
            wl.setStatus("CANCELLED");
            bookingWaitlistRepository.save(wl);
            return ResponseEntity.ok(Map.of("message", "Đã hủy theo dõi khung giờ này."));
        }).orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Không tìm thấy yêu cầu chờ.")));
    }

    /**
     * API Cầu thủ tự đổi lịch (Reschedule) cho đơn đã cọc của mình.
     */
    @PostMapping("/bookings/{bookingId}/customer-reschedule")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> customerRescheduleBooking(
            @PathVariable Long bookingId,
            @RequestBody Map<String, Object> req,
            @AuthenticationPrincipal User currentUser
    ) {
        return bookingRepository.findById(bookingId).map(b -> {
            String ownerPhone = currentUser.getPhone() != null ? currentUser.getPhone().replaceAll("\\s", "") : "";
            String bPhone = b.getCustomerPhone() != null ? b.getCustomerPhone().replaceAll("\\s", "") : "";
            boolean isMine = (!ownerPhone.isEmpty() && ownerPhone.equals(bPhone));
            if (!isMine) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Bạn chỉ có thể đổi lịch cho đơn của mình."));
            }
            if (!"BOOKED".equalsIgnoreCase(b.getStatus())) {
                return ResponseEntity.badRequest().body(Map.of("message", "Chỉ đơn đã xác nhận cọc mới có thể đổi lịch."));
            }

            String newBookingDate = req.get("newBookingDate") != null ? req.get("newBookingDate").toString().trim() : null;
            String newTimeSlot = req.get("newTimeSlot") != null ? req.get("newTimeSlot").toString().trim() : null;
            if (newBookingDate == null || newBookingDate.isBlank() || newTimeSlot == null || newTimeSlot.isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng chọn ngày và giờ mới."));
            }

            try {
                if (LocalDate.parse(newBookingDate).isBefore(LocalDate.now())) {
                    return ResponseEntity.badRequest().body(Map.of("message", "Ngày đặt mới phải từ hôm nay trở đi."));
                }
            } catch (Exception e) {}

            Optional<Booking> clash = bookingRepository.findByPitchIdAndCourtNameAndBookingDateAndTimeSlot(
                    b.getPitchId(), b.getCourtName(), newBookingDate, newTimeSlot);
            if (clash.isPresent() && !clash.get().getId().equals(b.getId())) {
                return ResponseEntity.badRequest().body(Map.of("message", "Khung giờ mới này đã có đội khác đặt."));
            }

            String oldDate = b.getBookingDate();
            String oldSlot = b.getTimeSlot();

            b.setBookingDate(newBookingDate);
            b.setTimeSlot(newTimeSlot);
            Booking saved = bookingRepository.save(b);

            // Thông báo cho chủ sân
            Pitch pitch = pitchRepository.findById(b.getPitchId()).orElse(null);
            if (pitch != null && pitch.getOwnerId() != null) {
                userRepository.findById(pitch.getOwnerId()).ifPresent(owner -> {
                    notificationService.notify("OWNER", owner.getEmail(),
                            "Khách đổi lịch đặt sân: " + b.getCustomerName(),
                            "Khách đổi từ " + oldDate + " (" + oldSlot + ") sang " + newBookingDate + " (" + newTimeSlot + "). Đơn: " + b.getCode(),
                            "BOOKING_RESCHEDULED", "/pitches/" + b.getPitchId());
                });
            }

            // Kích hoạt waitlist cho slot cũ vừa trống
            triggerWaitlistNotification(b.getPitchId(), b.getCourtName(), oldDate, oldSlot);

            return ResponseEntity.ok(Map.of("message", "Đổi lịch đặt sân thành công!", "booking", saved));
        }).orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Không tìm thấy đơn đặt.")));
    }

    /**
     * API Đặt sân định kỳ cho CLB (Recurring Booking)
     */
    @PostMapping("/bookings/recurring")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> createRecurringBooking(
            @RequestBody Map<String, Object> req,
            @AuthenticationPrincipal User currentUser
    ) {
        Long pitchId = req.get("pitchId") != null ? Long.parseLong(req.get("pitchId").toString()) : null;
        String courtName = req.get("courtName") != null ? req.get("courtName").toString().trim() : null;
        String timeSlot = req.get("timeSlot") != null ? req.get("timeSlot").toString().trim() : null;
        String startDateStr = req.get("startDate") != null ? req.get("startDate").toString().trim() : null;
        String endDateStr = req.get("endDate") != null ? req.get("endDate").toString().trim() : null;
        String clubName = req.get("clubName") != null ? req.get("clubName").toString().trim() : "CLB";
        List<?> daysOfWeekObj = req.get("daysOfWeek") instanceof List ? (List<?>) req.get("daysOfWeek") : List.of();

        if (pitchId == null || courtName == null || timeSlot == null || startDateStr == null || endDateStr == null || daysOfWeekObj.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Thiếu thông tin bắt buộc (sân, ca, ngày bắt đầu, ngày kết thúc, thứ trong tuần)."));
        }

        Pitch pitch = pitchRepository.findById(pitchId).orElse(null);
        if (pitch == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy sân bóng."));
        }

        LocalDate startDate = LocalDate.parse(startDateStr);
        LocalDate endDate = LocalDate.parse(endDateStr);
        if (endDate.isBefore(startDate)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Ngày kết thúc phải sau ngày bắt đầu."));
        }

        List<Integer> targetDays = new ArrayList<>();
        for (Object d : daysOfWeekObj) {
            targetDays.add(Integer.parseInt(d.toString()));
        }

        List<LocalDate> datesToBook = new ArrayList<>();
        LocalDate curr = startDate;
        while (!curr.isAfter(endDate)) {
            if (targetDays.contains(curr.getDayOfWeek().getValue())) {
                datesToBook.add(curr);
            }
            curr = curr.plusDays(1);
        }

        if (datesToBook.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không có ngày nào phù hợp trong khoảng thời gian đã chọn."));
        }

        // Kiểm tra xung đột lịch
        List<String> conflicts = new ArrayList<>();
        for (LocalDate d : datesToBook) {
            String dStr = d.toString();
            Optional<Booking> clash = bookingRepository.findByPitchIdAndCourtNameAndBookingDateAndTimeSlot(
                    pitchId, courtName, dStr, timeSlot);
            if (clash.isPresent() && !"CANCELLED".equalsIgnoreCase(clash.get().getStatus())) {
                conflicts.add(dStr);
            }
        }

        if (!conflicts.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Có " + conflicts.size() + " ngày bị trùng lịch: " + String.join(", ", conflicts),
                    "conflictDates", conflicts
            ));
        }

        int pricePerSlot = 300000;
        try {
            if (pitch.getAvgPricePerHour() != null) {
                pricePerSlot = pitch.getAvgPricePerHour();
            }
        } catch (Exception e) {}

        String recurringGroupId = "REC-" + System.currentTimeMillis();
        String customerName = currentUser.getFullName() != null ? currentUser.getFullName() : currentUser.getEmail();
        String customerPhone = currentUser.getPhone() != null ? currentUser.getPhone() : "";

        List<Booking> createdList = new ArrayList<>();
        for (LocalDate d : datesToBook) {
            String code = "REC-" + (int)(Math.random() * 9000 + 1000) + "-" + d.getDayOfMonth();
            Booking b = Booking.builder()
                    .pitchId(pitchId)
                    .courtName(courtName)
                    .bookingDate(d.toString())
                    .timeSlot(timeSlot)
                    .customerName(customerName)
                    .customerPhone(customerPhone)
                    .totalPrice(pricePerSlot)
                    .depositPaid(pricePerSlot / 2)
                    .cashDue(pricePerSlot - (pricePerSlot / 2))
                    .status("BOOKED")
                    .via("CLB Định Kỳ")
                    .code(code)
                    .isClubBooking(true)
                    .clubName(clubName)
                    .isRecurring(true)
                    .recurringGroupId(recurringGroupId)
                    .build();
            createdList.add(bookingRepository.save(b));
        }

        if (pitch.getOwnerId() != null) {
            userRepository.findById(pitch.getOwnerId()).ifPresent(owner -> {
                notificationService.notify("OWNER", owner.getEmail(),
                        "Lịch đặt định kỳ CLB: " + clubName,
                        "CLB " + clubName + " vừa đặt lịch cố định " + datesToBook.size() + " buổi tại " + courtName + " (" + timeSlot + ").",
                        "BOOKING_RECURRING", "/pitches/" + pitchId);
            });
        }

        return ResponseEntity.ok(Map.of(
                "message", "Đã tạo thành công chuỗi " + createdList.size() + " buổi đặt sân cố định cho CLB!",
                "recurringGroupId", recurringGroupId,
                "totalSessions", createdList.size(),
                "bookings", createdList
        ));
    }


    /**
     * API Cầu thủ xem danh sách các đơn đặt sân của chính mình (đối chiếu SĐT hoặc tìm các đơn của mình)
     */
    /**
     * API Lay danh sach diem danh quan so cho ca da.
     */
    @GetMapping("/bookings/{bookingId}/attendance")
    public ResponseEntity<?> getBookingAttendance(@PathVariable Long bookingId) {
        List<BookingAttendance> list = bookingAttendanceRepository.findByBookingIdOrderByVotedAtAsc(bookingId);
        return ResponseEntity.ok(list);
    }

    /**
     * API Cau thu hoac doi truong diem danh ca da (Di / Chua chac / Vang).
     */
    @PostMapping("/bookings/{bookingId}/attendance")
    public ResponseEntity<?> voteBookingAttendance(
            @PathVariable Long bookingId,
            @RequestBody Map<String, Object> req,
            @AuthenticationPrincipal User currentUser) {
        String playerName = req.get("playerName") != null ? req.get("playerName").toString().trim() : null;
        if (playerName == null || playerName.isBlank()) {
            if (currentUser != null && currentUser.getFullName() != null && !currentUser.getFullName().isBlank()) {
                playerName = currentUser.getFullName().trim();
            } else {
                return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng nhập họ tên cầu thủ để điểm danh."));
            }
        }

        String playerPhone = req.get("playerPhone") != null ? req.get("playerPhone").toString().trim() : null;
        if ((playerPhone == null || playerPhone.isBlank()) && currentUser != null && currentUser.getPhone() != null) {
            playerPhone = currentUser.getPhone().trim();
        }

        String status = req.get("status") != null ? req.get("status").toString().trim().toUpperCase() : "GOING";
        if (!"GOING".equals(status) && !"MAYBE".equals(status) && !"ABSENT".equals(status)) {
            status = "GOING";
        }

        final String finalPlayerName = playerName;
        final String finalPlayerPhone = playerPhone;
        final String finalStatus = status;

        BookingAttendance record = bookingAttendanceRepository
                .findByBookingIdAndPlayerName(bookingId, finalPlayerName)
                .map(existing -> {
                    existing.setStatus(finalStatus);
                    if (finalPlayerPhone != null && !finalPlayerPhone.isBlank()) {
                        existing.setPlayerPhone(finalPlayerPhone);
                    }
                    existing.setVotedAt(java.time.LocalDateTime.now());
                    return existing;
                })
                .orElseGet(() -> BookingAttendance.builder()
                        .bookingId(bookingId)
                        .playerName(finalPlayerName)
                        .playerPhone(finalPlayerPhone)
                        .status(finalStatus)
                        .votedAt(java.time.LocalDateTime.now())
                        .build());

        bookingAttendanceRepository.save(record);
        List<BookingAttendance> updatedList = bookingAttendanceRepository.findByBookingIdOrderByVotedAtAsc(bookingId);
        return ResponseEntity.ok(Map.of(
                "message", "Điểm danh thành công!",
                "record", record,
                "attendance", updatedList
        ));
    }

    /**
     * API Xoa cau thu khoi danh sach diem danh ca da.
     */
    @DeleteMapping("/bookings/{bookingId}/attendance")
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> removeBookingAttendance(
            @PathVariable Long bookingId,
            @RequestParam String playerName) {
        if (playerName == null || playerName.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Thiếu tên cầu thủ cần xóa."));
        }
        bookingAttendanceRepository.deleteByBookingIdAndPlayerName(bookingId, playerName.trim());
        List<BookingAttendance> updatedList = bookingAttendanceRepository.findByBookingIdOrderByVotedAtAsc(bookingId);
        return ResponseEntity.ok(Map.of(
                "message", "Đã xóa cầu thủ khỏi danh sách điểm danh.",
                "attendance", updatedList
        ));
    }

    @GetMapping("/bookings/my-bookings")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> getMyBookings(@AuthenticationPrincipal User currentUser) {
        if (currentUser == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        String phone = currentUser.getPhone() != null ? currentUser.getPhone().trim() : "";
        if (phone.isEmpty()) {
            return ResponseEntity.ok(List.of());
        }
        String clean = phone.replaceAll("\\s", "");
        List<Booking> list = bookingRepository.findByCustomerPhoneContaining(clean);
        return ResponseEntity.ok(list);
    }

    /**
     * Webhook đối soát thanh toán VietQR tự động (cổng 443).
     * Xác thực qua header X-Webhook-Secret, hỗ trợ idempotency (gọi lại không bị trùng).
     */
    @PostMapping("/bookings/payment-webhook")
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> vietqrPaymentWebhook(
            @RequestHeader(value = "X-Webhook-Secret", required = false) String secretHeader,
            @RequestBody Map<String, Object> body) {
        if (paymentWebhookSecret == null || paymentWebhookSecret.isBlank()
                || !paymentWebhookSecret.equals(secretHeader)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("message", "Sai chữ ký X-Webhook-Secret."));
        }
        String bookingCode = body.get("bookingCode") != null ? String.valueOf(body.get("bookingCode")).trim() : "";
        Long bookingId = body.get("bookingId") != null ? Long.valueOf(String.valueOf(body.get("bookingId"))) : null;
        String txRef = body.get("transactionRef") != null ? String.valueOf(body.get("transactionRef")).trim() : "AUTO-WEBHOOK";
        Integer amount = body.get("amount") != null ? Integer.valueOf(String.valueOf(body.get("amount"))) : null;

        Optional<Booking> opt = !bookingCode.isEmpty()
                ? bookingRepository.findByCode(bookingCode)
                : (bookingId != null ? bookingRepository.findById(bookingId) : Optional.empty());
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Không tìm thấy đơn đặt sân cần đối soát."));
        }

        Booking b = opt.get();
        if ("CONFIRMED".equalsIgnoreCase(b.getStatus()) && "CONFIRMED".equalsIgnoreCase(b.getPaymentStatus())) {
            return ResponseEntity.ok(Map.of(
                    "message", "Đơn đã được đối soát trước đó (idempotent).",
                    "bookingCode", b.getCode() != null ? b.getCode() : String.valueOf(b.getId()),
                    "status", b.getStatus()
            ));
        }
        if ("CANCELLED".equalsIgnoreCase(b.getStatus())) {
            return ResponseEntity.badRequest().body(Map.of("message", "Đơn đặt sân đã bị hủy, không thể đối soát."));
        }

        int expectedDeposit = b.getDepositPaid() != null && b.getDepositPaid() > 0 ? b.getDepositPaid() : 0;
        if (amount != null && expectedDeposit > 0 && amount < expectedDeposit) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Số tiền chuyển khoản (" + amount + "đ) nhỏ hơn mức cọc yêu cầu (" + expectedDeposit + "đ)."
            ));
        }

        b.setStatus("CONFIRMED");
        b.setPaymentStatus("CONFIRMED");
        b.setPaymentConfirmedAt(LocalDateTime.now());
        b.setTransactionRef(txRef);
        if (amount != null && amount > 0) {
            b.setDepositPaid(amount);
            if (b.getTotalPrice() != null) {
                b.setCashDue(Math.max(0, b.getTotalPrice() - amount));
            }
        }
        String existingNote = b.getPaymentNote() != null ? b.getPaymentNote().trim() : "";
        b.setPaymentNote(existingNote.isEmpty() ? ("Đối soát VietQR #" + txRef) : (existingNote + " | Đối soát VietQR #" + txRef));
        bookingRepository.save(b);

        if (b.getPitchId() != null && b.getCustomerPhone() != null && !b.getCustomerPhone().isBlank()) {
            Pitch pitch = pitchRepository.findById(b.getPitchId()).orElse(null);
            User customer = userRepository.findAll().stream()
                    .filter(u -> b.getCustomerPhone().equals(u.getPhone()) && u.getEmail() != null)
                    .findFirst().orElse(null);
            if (pitch != null && customer != null) {
                emailService.sendBookingConfirmationToCustomer(b, pitch, customer.getEmail());
            }
        }

        return ResponseEntity.ok(Map.of(
                "message", "Đối soát thanh toán VietQR thành công! Đơn đã chuyển sang CONFIRMED.",
                "bookingCode", b.getCode() != null ? b.getCode() : String.valueOf(b.getId()),
                "transactionRef", txRef,
                "status", b.getStatus()
        ));
    }

}
