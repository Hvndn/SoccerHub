package com.turfzone.model;

import jakarta.persistence.*;
import lombok.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "bookings")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Booking {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long pitchId;

    @Column(nullable = false)
    private String courtName;

    private String courtType;

    @Column(nullable = false)
    private String bookingDate; // YYYY-MM-DD

    @Column(nullable = false)
    private String timeSlot; // VD: "16:00 - 17:30"

    @Column(nullable = false)
    private String customerName;

    @Column(nullable = false)
    private String customerPhone;

    private Integer totalPrice;

    private Integer depositPaid;

    private Integer cashDue;
    /**
     * Tien mat da thu tai quay (khi check-in).
     * <p>Truoc day check-in gan cashDue = 0 nen PHAI TIEN con lai bi xoa khoi
     * doanh thu — chu san chi thay dung mot nua so tien thuoc ve.</p>
     */
    private Integer cashCollected;

    @Builder.Default
    private String status = "BOOKED"; // BOOKED, PLAYING, RESALE, CANCELLED

    @Builder.Default
    private String via = "Tạo Tại Quầy"; // "Đặt qua Website", "Tạo Tại Quầy" (giá trị cũ: "VietQR Online", "MoMo")

    @Column(unique = true)
    private String code; // VD: "VS-7829-01"

    private String cancelReason;

    private String cancelledBy; // "OWNER" hoặc "CUSTOMER"

    /** Đặt sân theo tư cách cá nhân hay đại diện CLB bao sân */
    @Builder.Default
    private Boolean isClubBooking = false;

    /** Tên CLB / Đội bóng được đại diện đặt bao sân */
    private String clubName;

    /** ID nhóm nếu là chuỗi đặt sân định kỳ theo tuần */
    private String recurringGroupId;

    /** Đặt sân định kỳ (true/false) */
    @Builder.Default
    private Boolean isRecurring = false;

    /** Phương thức thanh toán: VIETQR (Chuyển khoản), CASH_AT_PITCH (Tiền mặt) */
    @Builder.Default
    @Column(length = 30)
    private String paymentMethod = "VIETQR";

    /** Trạng thái đối soát cọc: UNPAID, PROOF_SUBMITTED, CONFIRMED, REJECTED, EXPIRED */
    @Builder.Default
    @Column(length = 30)
    private String paymentStatus = "UNPAID";

    /** Thời hạn giữ chỗ (15 phút cho đơn PENDING_PAYMENT) */
    private LocalDateTime paymentExpiresAt;

    /** Mã giao dịch ngân hàng hoặc mã tham chiếu */
    @Column(length = 120)
    private String transactionRef;

    /** Ảnh chụp biên lai chuyển khoản (URL hoặc base64 nhỏ) */
    @Column(columnDefinition = "TEXT")
    private String paymentProofUrl;

    /** Ghi chú minh chứng hoặc lý do từ chối đối soát */
    @Column(length = 500)
    private String paymentNote;

    private LocalDateTime paymentSubmittedAt;

    private LocalDateTime paymentConfirmedAt;

    /** Tỷ lệ đặt cọc đã chọn (30, 50, 100) */
    @Builder.Default
    private Integer depositPercent = 50;

    /** Số tiền hoàn cọc thực tế theo chính sách hủy */
    @Builder.Default
    private Integer refundAmount = 0;

    /** Trạng thái hoàn cọc: NONE, PENDING_REFUND, REFUNDED, FORFEITED */
    @Builder.Default
    @Column(length = 30)
    private String refundStatus = "NONE";

    /** Tóm tắt dịch vụ/trang bị kèm theo (áo bib, bóng, nước, găng tay) */
    @Column(columnDefinition = "TEXT")
    private String addOnsSummary;

    /** Tổng tiền dịch vụ/trang bị kèm theo */
    @Builder.Default
    private Integer addOnsTotal = 0;

    /** Ghi chú của khách hàng khi đặt sân */
    @Column(length = 500)
    private String customerNote;

    private LocalDateTime refundedAt;

    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Builder.Default
    private LocalDateTime updatedAt = LocalDateTime.now();

    @PreUpdate
    public void onUpdate() {
        this.updatedAt = LocalDateTime.now();
    }
}
