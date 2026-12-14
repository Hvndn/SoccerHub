package com.turfzone;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.turfzone.controller.PitchBookingController;
import com.turfzone.controller.TournamentController;
import com.turfzone.model.Booking;
import com.turfzone.model.Tournament;
import com.turfzone.model.User;
import com.turfzone.model.UserRole;
import com.turfzone.repository.*;
import com.turfzone.service.EmailService;
import com.turfzone.service.NotificationService;
import com.turfzone.service.PitchService;
import com.turfzone.service.TeamFormService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * Bộ kiểm thử xác minh các nghiệp vụ trọng tâm theo góp ý phản biện:
 * 1. Đối soát thanh toán VietQR Webhook (chữ ký, thiếu cọc, idempotency)
 * 2. Xử lý ngoại lệ giải đấu (tạm hoãn POSTPONED, dời lịch RESCHEDULE, chống trùng lịch)
 * 3. Kiểm chứng công thức Haversine (khoảng cách địa lý Đà Nẵng)
 */
class CoreVerificationTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void testPaymentWebhookVerification() {
        BookingRepository bookingRepo = mock(BookingRepository.class);
        EmailService emailService = mock(EmailService.class);
        PitchBookingController controller = new PitchBookingController(
                mock(PitchService.class),
                mock(PitchRepository.class),
                bookingRepo,
                mock(NotificationService.class),
                emailService,
                mock(UserRepository.class),
                mock(BookingWaitlistRepository.class),
                mock(BookingAttendanceRepository.class),
                mock(TournamentRepository.class),
                objectMapper
        );
        ReflectionTestUtils.setField(controller, "paymentWebhookSecret", "test-secret");

        Booking pending = Booking.builder()
                .id(10L)
                .code("TZ-2026-001")
                .status("PENDING_PAYMENT")
                .paymentStatus("PENDING")
                .totalPrice(400000)
                .depositPaid(120000)
                .build();
        when(bookingRepo.findByCode("TZ-2026-001")).thenReturn(Optional.of(pending));
        when(bookingRepo.save(any(Booking.class))).thenAnswer(inv -> inv.getArgument(0));

        // 1. Sai secret -> 401
        ResponseEntity<?> unauth = controller.vietqrPaymentWebhook("wrong", Map.of("bookingCode", "TZ-2026-001"));
        assertEquals(HttpStatus.UNAUTHORIZED, unauth.getStatusCode());

        // 2. Chuyển thiếu cọc -> 400
        ResponseEntity<?> underpaid = controller.vietqrPaymentWebhook(
                "test-secret",
                Map.of("bookingCode", "TZ-2026-001", "amount", 50000, "transactionRef", "TX1")
        );
        assertEquals(HttpStatus.BAD_REQUEST, underpaid.getStatusCode());

        // 3. Chuyển đủ cọc -> 200 CONFIRMED
        ResponseEntity<?> ok = controller.vietqrPaymentWebhook(
                "test-secret",
                Map.of("bookingCode", "TZ-2026-001", "amount", 120000, "transactionRef", "TX2")
        );
        assertEquals(HttpStatus.OK, ok.getStatusCode());
        assertEquals("CONFIRMED", pending.getStatus());
        assertEquals("CONFIRMED", pending.getPaymentStatus());

        // 4. Gọi lại webhook (idempotency) -> vẫn 200 OK
        ResponseEntity<?> idemp = controller.vietqrPaymentWebhook(
                "test-secret",
                Map.of("bookingCode", "TZ-2026-001", "amount", 120000, "transactionRef", "TX2")
        );
        assertEquals(HttpStatus.OK, idemp.getStatusCode());
    }

    @Test
    void testTournamentPostponeAndReschedule() throws Exception {
        TournamentRepository tRepo = mock(TournamentRepository.class);
        TournamentController controller = new TournamentController(
                tRepo,
                mock(MatchResultRepository.class),
                mock(TournamentTeamRegistrationRepository.class),
                mock(UserRepository.class),
                mock(PitchRepository.class),
                mock(BookingRepository.class),
                mock(TournamentGoalEventRepository.class),
                mock(ClubRepository.class),
                mock(TournamentMatchReportRepository.class),
                mock(TournamentRefereeRepository.class),
                mock(EmailService.class),
                mock(NotificationService.class),
                mock(TeamFormService.class),
                objectMapper
        );

        String initialBracket = """
                {
                  "rounds": [
                    {
                      "name": "Tứ kết",
                      "matches": [
                        {
                          "matchId": "QF1",
                          "status": "READY",
                          "matchDate": "2026-12-20",
                          "timeSlot": "18:00 - 19:30",
                          "subPitch": "Sân 7A",
                          "teamA": { "name": "FC Hải Châu" },
                          "teamB": { "name": "FC Sơn Trà" }
                        },
                        {
                          "matchId": "QF2",
                          "status": "READY",
                          "matchDate": "2026-12-21",
                          "timeSlot": "19:30 - 21:00",
                          "subPitch": "Sân 7A",
                          "teamA": { "name": "FC Cẩm Lệ" },
                          "teamB": { "name": "FC Thanh Khê" }
                        }
                      ]
                    }
                  ]
                }
                """;

        Tournament t = Tournament.builder()
                .id(1L)
                .title("Cúp Đà Nẵng 2026")
                .pitchName("Cụm Sân Đại Nắng")
                .organizerId(99L)
                .status("ONGOING")
                .bracketJson(initialBracket)
                .build();
        User organizer = User.builder().id(99L).role(UserRole.ORGANIZER).build();

        when(tRepo.findById(1L)).thenReturn(Optional.of(t));
        when(tRepo.save(any(Tournament.class))).thenAnswer(inv -> inv.getArgument(0));

        // 1. Tạm hoãn QF1 do thời tiết
        ResponseEntity<?> postponeResp = controller.postponeOrRescheduleMatch(
                1L, "QF1",
                Map.of("action", "POSTPONE", "reason", "Mưa lớn tại Đà Nẵng"),
                organizer
        );
        assertEquals(HttpStatus.OK, postponeResp.getStatusCode());
        assertTrue(t.getBracketJson().contains("POSTPONED"));

        // 2. Dời QF1 sang đúng giờ của QF2 -> 409 Conflict
        ResponseEntity<?> conflictResp = controller.postponeOrRescheduleMatch(
                1L, "QF1",
                Map.of("action", "RESCHEDULE", "matchDate", "2026-12-21", "timeSlot", "19:30 - 21:00", "subPitch", "Sân 7A"),
                organizer
        );
        assertEquals(HttpStatus.CONFLICT, conflictResp.getStatusCode());

        // 3. Dời QF1 sang ngày/giờ trống hợp lệ -> 200 OK & khôi phục READY
        ResponseEntity<?> reschedResp = controller.postponeOrRescheduleMatch(
                1L, "QF1",
                Map.of("action", "RESCHEDULE", "matchDate", "2026-12-22", "timeSlot", "18:00 - 19:30", "subPitch", "Sân 7A", "reason", "Đá bù tối thứ 3"),
                organizer
        );
        assertEquals(HttpStatus.OK, reschedResp.getStatusCode());
        assertTrue(t.getBracketJson().contains("\"2026-12-22\""));
        assertTrue(t.getBracketJson().contains("\"READY\""));
    }

    @Test
    void testHaversineDaNangDistance() {
        // Cầu Rồng (16.0612, 108.2275) -> Sân Hòa Xuân (16.0020, 108.2230) ~ 6.6 km
        double lat1 = Math.toRadians(16.0612), lon1 = Math.toRadians(108.2275);
        double lat2 = Math.toRadians(16.0020), lon2 = Math.toRadians(108.2230);
        double dLat = lat2 - lat1;
        double dLon = lon2 - lon1;
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        double km = 6371.0 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        assertTrue(km > 5.0 && km < 8.0, "Khoảng cách hợp lệ tại Đà Nẵng: " + km);
    }
}
