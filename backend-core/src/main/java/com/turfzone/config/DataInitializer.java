package com.turfzone.config;

import com.turfzone.model.Booking;
import com.turfzone.repository.BookingRepository;
import com.turfzone.util.TimeSlotUtil;
import com.turfzone.model.MatchResult;
import com.turfzone.model.MatchmakingPost;
import com.turfzone.model.Notification;
import com.turfzone.model.Pitch;
import com.turfzone.model.Tournament;
import com.turfzone.model.TournamentTeamEntry;
import com.turfzone.model.User;
import com.turfzone.model.UserRole;
import com.turfzone.repository.BookingRepository;
import com.turfzone.repository.MatchResultRepository;
import com.turfzone.repository.MatchmakingPostRepository;
import com.turfzone.repository.NotificationRepository;
import com.turfzone.repository.PitchRepository;
import com.turfzone.repository.TournamentRepository;
import com.turfzone.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Component
@RequiredArgsConstructor
@Slf4j
public class DataInitializer implements CommandLineRunner {

    /** Số cụm sân seed gán cho tài khoản Chủ Sân demo (phần còn lại là sân công cộng). */
    private static final long DEMO_OWNER_PITCH_COUNT = 3L;

    private final UserRepository userRepository;
    private final PitchRepository pitchRepository;
    private final TournamentRepository tournamentRepository;
    private final MatchmakingPostRepository matchmakingPostRepository;
    private final MatchResultRepository matchResultRepository;
    private final BookingRepository bookingRepository;
    private final NotificationRepository notificationRepository;
    private final PasswordEncoder passwordEncoder;
    private final RichSampleDataSeeder richSampleDataSeeder;

    @Override
    public void run(String... args) {
        log.info("[DataInitializer] Kiểm tra và khởi tạo dữ liệu mẫu Turfzone...");
        try {
            seedUsers();
        } catch (Exception e) {
            log.warn("[DataInitializer] Bỏ qua seed tài khoản demo/admin do lỗi: {}", e.getMessage());
        }

        try {
            seedTournaments();
        } catch (Exception e) {
            log.warn("[DataInitializer] Bỏ qua seed giải đấu do lỗi: {}", e.getMessage());
        }

        try {
            seedCompletedTournamentWithResults();
        } catch (Exception e) {
            log.warn("[DataInitializer] Bỏ qua seed giải đã có kết quả do lỗi: {}", e.getMessage());
        }

        try {
            seedTournamentNotifications();
        } catch (Exception e) {
            log.warn("[DataInitializer] Bỏ qua seed thông báo giải đấu do lỗi: {}", e.getMessage());
        }

        try {
            seedPitches();
        } catch (Exception e) {
            log.warn("[DataInitializer] Bỏ qua seed cụm sân do lỗi: {}", e.getMessage());
        }

        try {
            assignDemoPitchesToOwner();
        } catch (Exception e) {
            log.warn("[DataInitializer] Bỏ qua gán cụm sân cho chủ sân demo do lỗi: {}", e.getMessage());
        }

        try {
            seedAdditionalPitchesAndOwners();
        } catch (Exception e) {
            log.warn("[DataInitializer] Bỏ qua seed cụm sân mở rộng do lỗi: {}", e.getMessage());
        }

        try {
            seedMatchmaking();
        } catch (Exception e) {
            log.warn("[DataInitializer] Bỏ qua seed bài đăng tìm đối do lỗi: {}", e.getMessage());
        }

        try {
            seedDemoBookings();
        } catch (Exception e) {
            log.warn("[DataInitializer] Bỏ qua seed đơn đặt sân mẫu do lỗi: {}", e.getMessage());
        }
        try {
            richSampleDataSeeder.seedRichData();
        } catch (Exception e) {
            log.warn("[DataInitializer] Bỏ qua seed dữ liệu mở rộng do lỗi: {}", e.getMessage());
        }
        log.info("[DataInitializer] Hoàn tất quá trình kiểm tra dữ liệu khởi tạo.");
    }

    private void seedUsers() {
        // Cập nhật tài khoản admin cũ sang admin@gmail.com nếu chưa chuyển
        userRepository.findByEmail("admin@Turfzone.vn").ifPresent(oldAdmin -> {
            if (userRepository.findByEmail("admin@gmail.com").isEmpty()) {
                oldAdmin.setEmail("admin@gmail.com");
                oldAdmin.setPassword(passwordEncoder.encode("admin123"));
                oldAdmin.setRole(UserRole.ADMIN);
                oldAdmin.setEnabled(true);
                userRepository.save(oldAdmin);
                log.info("Migrated default ADMIN account email to admin@gmail.com");
            }
        });

        // Đảm bảo tài khoản admin@gmail.com luôn tồn tại, đúng quyền ADMIN và mật khẩu admin123
        User adminAccount = userRepository.findByEmail("admin@gmail.com").orElse(null);
        if (adminAccount != null) {
            adminAccount.setPassword(passwordEncoder.encode("admin123"));
            adminAccount.setRole(UserRole.ADMIN);
            adminAccount.setEnabled(true);
            userRepository.save(adminAccount);
            log.info("Synced ADMIN account: admin@gmail.com / admin123");
        } else {
            User admin = User.builder()
                    .fullName("Quản Trị Hệ Thống")
                    .email("admin@gmail.com")
                    .phone("0900000001")
                    .password(passwordEncoder.encode("admin123"))
                    .role(UserRole.ADMIN)
                    .area("Đà Nẵng")
                    .level("Quản trị viên")
                    .enabled(true)
                    .build();
            userRepository.save(admin);
            log.info("Seeded default ADMIN account: admin@gmail.com / admin123");
        }

        // 0b. Tài khoản demo cho buổi bảo vệ / trình diễn (PLAYER - OWNER - ORGANIZER)
        if (!userRepository.existsByEmail("player@Turfzone.vn")) {
            userRepository.save(User.builder()
                    .fullName("Nguyễn Văn Cầu Thủ")
                    .email("player@Turfzone.vn")
                    .phone("0912345678")
                    .password(passwordEncoder.encode("player123"))
                    .role(UserRole.PLAYER)
                    .area("Quận Hải Châu, Đà Nẵng")
                    .level("Trung bình")
                    .position("Tiền đạo")
                    .enabled(true)
                    .build());
            log.info("Seeded demo PLAYER account: player@Turfzone.vn / player123");
        }

        if (!userRepository.existsByEmail("owner@Turfzone.vn")) {
            userRepository.save(User.builder()
                    .fullName("Trần Thị Chủ Sân")
                    .email("owner@Turfzone.vn")
                    .phone("0987654321")
                    .password(passwordEncoder.encode("owner123"))
                    .role(UserRole.OWNER)
                    .area("Quận Hải Châu, Đà Nẵng")
                    .level("Chủ cụm sân")
                    .enabled(true)
                    .build());
            log.info("Seeded demo OWNER account: owner@Turfzone.vn / owner123");
        }

        List<String[]> extraOwners = List.of(
                new String[]{"Phạm Minh Sơn", "owner2@Turfzone.vn", "0905222333", "Quận Sơn Trà, Đà Nẵng"},
                new String[]{"Nguyễn Quốc Khánh", "owner3@Turfzone.vn", "0905333444", "Quận Thanh Khê, Đà Nẵng"},
                new String[]{"Võ Thành Công", "owner4@Turfzone.vn", "0905444555", "Quận Cẩm Lệ, Đà Nẵng"},
                new String[]{"Hoàng Văn Tuấn", "owner5@Turfzone.vn", "0905555666", "Quận Liên Chiểu, Đà Nẵng"},
                new String[]{"Đặng Ngọc Hải", "owner6@Turfzone.vn", "0905666777", "Quận Ngũ Hành Sơn, Đà Nẵng"}
        );
        for (String[] o : extraOwners) {
            if (!userRepository.existsByEmail(o[1])) {
                userRepository.save(User.builder()
                        .fullName(o[0])
                        .email(o[1])
                        .phone(o[2])
                        .password(passwordEncoder.encode("owner123"))
                        .role(UserRole.OWNER)
                        .area(o[3])
                        .level("Chủ cụm sân")
                        .enabled(true)
                        .build());
                log.info("Seeded extra OWNER account: {} / owner123", o[1]);
            }
        }

        if (!userRepository.existsByEmail("organizer@Turfzone.vn")) {
            userRepository.save(User.builder()
                    .fullName("Lê Văn Ban Tổ Chức")
                    .email("organizer@Turfzone.vn")
                    .phone("0909876543")
                    .password(passwordEncoder.encode("organizer123"))
                    .role(UserRole.ORGANIZER)
                    .area("Quận Cẩm Lệ, Đà Nẵng")
                    .level("Trưởng BTC giải")
                    .enabled(true)
                    .build());
            log.info("Seeded demo ORGANIZER account: organizer@Turfzone.vn / organizer123");
        }

        if (!userRepository.existsByEmail("btc.danang@turfzone.vn")) {
            userRepository.save(User.builder()
                    .fullName("Ban Tổ Chức Giải Sân 7 Đà Nẵng")
                    .email("btc.danang@turfzone.vn")
                    .phone("0905123456")
                    .password(passwordEncoder.encode("btc123"))
                    .role(UserRole.ORGANIZER)
                    .area("Hải Châu, Đà Nẵng")
                    .level("Ban Tổ Chức Giải Đấu")
                    .enabled(true)
                    .build());
            log.info("Seeded demo ORGANIZER account: btc.danang@turfzone.vn / btc123");
        }

        if (!userRepository.existsByEmail("btc.vietnam@turfzone.vn")) {
            userRepository.save(User.builder()
                    .fullName("Liên Đoàn Bóng Đá Phong Trào Turfzone")
                    .email("btc.vietnam@turfzone.vn")
                    .phone("0905654321")
                    .password(passwordEncoder.encode("btc123"))
                    .role(UserRole.ORGANIZER)
                    .area("Toàn Quốc")
                    .level("Hiệp Hội Tổ Chức Giải")
                    .enabled(true)
                    .build());
            log.info("Seeded demo ORGANIZER account: btc.vietnam@turfzone.vn / btc123");
        }
    }

    private void seedTournaments() {
        // 1. Khởi tạo giải đấu thật nếu chưa có
        if (tournamentRepository.count() == 0) {
            Tournament t1 = Tournament.builder()
                    .title("Turfzone Championship Cup 2026 - Cúp Bóng Đá Phủi Mở Rộng")
                    .description("Giải bóng đá sân 7 phủi uy tín nhất khu vực Đà Nẵng tranh Cúp Vàng, lưu lịch sử thi đấu và chuỗi phong độ.")
                    .sportType("SAN_7")
                    .format("KNOCKOUT")
                    .pitchName("Cụm Sân Bóng Đá Đại Nắng")
                    .location("Quận Hải Châu, Đà Nẵng")
                    .totalTeams(16)
                    .registeredTeams(14)
                    .prizePool(35000000L)
                    .entryFee(1500000L)
                    .startDate("2026-10-26")
                    .endDate("2026-10-28")
                    .registrationDeadline("2026-10-24")
                    .status("OPEN")
                    .bannerUrl("https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&w=1200&q=80")
                    .teams(new ArrayList<>(List.of(
                            TournamentTeamEntry.builder().teamName("FC Đà Nẵng Warriors").captainName("Nguyễn Văn Hùng").captainPhone("0909111222").memberCount(14).registrationStatus("CONFIRMED").registeredAt(LocalDateTime.now().minusDays(3)).build(),
                            TournamentTeamEntry.builder().teamName("FC Hoàng Nam Hải Châu").captainName("Trần Tuấn Anh").captainPhone("0909333444").memberCount(12).registrationStatus("CONFIRMED").registeredAt(LocalDateTime.now().minusDays(2)).build(),
                            TournamentTeamEntry.builder().teamName("FC Lộc Phát").captainName("Phạm Đăng Khoa").captainPhone("0908555666").memberCount(13).registrationStatus("CONFIRMED").registeredAt(LocalDateTime.now().minusDays(1)).build()
                    )))
                    .build();

            Tournament t2 = Tournament.builder()
                    .title("Cúp Bóng Đá Mini Sân 5 Sinh Viên Đà Nẵng 2026")
                    .description("Sân chơi giao lưu rèn luyện thể lực và kỹ chiến thuật cho các trường Đại học và Cao đẳng toàn thành phố.")
                    .sportType("SAN_5")
                    .format("KNOCKOUT")
                    .pitchName("Cụm Sân 5 Hòa Xuân")
                    .location("Quận Hải Châu, Đà Nẵng")
                    .totalTeams(8)
                    .registeredTeams(8)
                    .prizePool(20000000L)
                    .entryFee(800000L)
                    .startDate("2026-11-08")
                    .endDate("2026-11-09")
                    .registrationDeadline("2026-11-05")
                    .status("ONGOING")
                    .bannerUrl("https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=1200&q=80")
                    .teams(new ArrayList<>(List.of(
                            TournamentTeamEntry.builder().teamName("FC Bách Khoa").captainName("Lê Hoàng Minh").captainPhone("0912111333").memberCount(10).registrationStatus("CONFIRMED").registeredAt(LocalDateTime.now().minusDays(5)).build(),
                            TournamentTeamEntry.builder().teamName("FC Kinh Tế").captainName("Nguyễn Quốc Bảo").captainPhone("0913222444").memberCount(10).registrationStatus("CONFIRMED").registeredAt(LocalDateTime.now().minusDays(4)).build()
                    )))
                    .build();

            Tournament t3 = Tournament.builder()
                    .title("Super League Sân 11 Doanh Nghiệp Đà Nẵng")
                    .description("Giải đấu bóng đá sân 11 người mặt cỏ tự nhiên chuẩn quốc gia dành cho các tổ chức và doanh nghiệp lớn.")
                    .sportType("SAN_11")
                    .format("ROUND_ROBIN")
                    .pitchName("Sân Vận Động Hòa Xuân")
                    .location("Quận Cẩm Lệ, Đà Nẵng")
                    .totalTeams(6)
                    .registeredTeams(4)
                    .prizePool(50000000L)
                    .entryFee(3000000L)
                    .startDate("2026-11-15")
                    .endDate("2026-12-20")
                    .registrationDeadline("2026-11-10")
                    .status("OPEN")
                    .bannerUrl("https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&w=1200&q=80")
                    .teams(new ArrayList<>(List.of(
                            TournamentTeamEntry.builder().teamName("FC Tech Titans").captainName("Đặng Ngọc Long").captainPhone("0977888999").memberCount(18).registrationStatus("CONFIRMED").registeredAt(LocalDateTime.now().minusDays(1)).build()
                    )))
                    .build();

            Tournament t4 = Tournament.builder()
                    .title("Giải Futsal Giao Hữu Doanh Nghiệp Đà Nẵng 2026")
                    .description("Giải futsal trong nhà dành cho các đội văn phòng và doanh nghiệp, hình thức vòng tròn tính điểm nhanh gọn.")
                    .sportType("FUTSAL")
                    .format("ROUND_ROBIN")
                    .pitchName("Sân Cẩm Lệ Futsal & Sân 5")
                    .location("Quận Thanh Khê, Đà Nẵng")
                    .totalTeams(8)
                    .registeredTeams(6)
                    .prizePool(12000000L)
                    .entryFee(600000L)
                    .startDate("2026-11-22")
                    .endDate("2026-11-23")
                    .registrationDeadline("2026-11-19")
                    .status("OPEN")
                    .bannerUrl("https://images.unsplash.com/photo-1553778263-73a83bab9b0c?auto=format&fit=crop&w=1200&q=80")
                    .teams(new ArrayList<>(List.of(
                            TournamentTeamEntry.builder().teamName("FC FPT Software").captainName("Phan Quang Huy").captainPhone("0981222333").memberCount(9).registrationStatus("CONFIRMED").registeredAt(LocalDateTime.now().minusDays(2)).build(),
                            TournamentTeamEntry.builder().teamName("FC Viettel Pay").captainName("Đỗ Minh Châu").captainPhone("0982333444").memberCount(9).registrationStatus("CONFIRMED").registeredAt(LocalDateTime.now().minusDays(2)).build(),
                            TournamentTeamEntry.builder().teamName("FC Vinamilk").captainName("Lý Gia Hân").captainPhone("0983444555").memberCount(9).registrationStatus("CONFIRMED").registeredAt(LocalDateTime.now().minusDays(1)).build()
                    )))
                    .build();

            Tournament t5 = Tournament.builder()
                    .title("Giải Phủi Khu Vực Hải Châu - Mùa 2 (Đã Kết Thúc)")
                    .description("Giải phủi khu vực Hải Châu đã kết thúc, dùng để minh chứng tính năng lưu kết quả, BXH và chuỗi phong độ tự động.")
                    .sportType("SAN_7")
                    .format("KNOCKOUT")
                    .pitchName("Cụm Sân Bóng Đá Đại Nắng")
                    .location("Quận Hải Châu, Đà Nẵng")
                    .totalTeams(8)
                    .registeredTeams(8)
                    .prizePool(8000000L)
                    .entryFee(500000L)
                    .startDate("2026-08-01")
                    .endDate("2026-08-03")
                    .registrationDeadline("2026-07-28")
                    .status("COMPLETED")
                    .bannerUrl("https://images.unsplash.com/photo-1517927033932-b3d18e61fb3a?auto=format&fit=crop&w=1200&q=80")
                    .teams(new ArrayList<>(List.of(
                            TournamentTeamEntry.builder().teamName("FC Phù Đổng Hải Châu").captainName("Nguyễn Văn An").captainPhone("0908123456").memberCount(12).registrationStatus("CONFIRMED").registeredAt(LocalDateTime.now().minusDays(90)).build(),
                            TournamentTeamEntry.builder().teamName("FC Đại Nắng").captainName("Võ Thanh Tâm").captainPhone("0908777888").memberCount(12).registrationStatus("CONFIRMED").registeredAt(LocalDateTime.now().minusDays(88)).build()
                    )))
                    .build();

            tournamentRepository.saveAll(List.of(t1, t2, t3, t4, t5));
            log.info("Seeded 5 real football tournaments successfully.");
        }
    }

    /**
     * Tạo thêm MỘT giải đấu đã kết thúc, có sẵn nhánh đấu + kết quả thi đấu thật.
     *
     * <p>Lý do: các giải seed ở trên đều chưa bốc thăm nên bảng xếp hạng phong độ và
     * màn nhánh đấu mở ra trống trơn, rất bất lợi khi demo. Giải này có sẵn
     * {@code bracketJson} và các dòng trong {@code match_results} — đúng nguồn dữ liệu
     * mà {@code TeamFormService} dùng để tính chuỗi W/D/L — nên phong độ hiển thị
     * đúng ngay khi mở app.</p>
     */
    private void seedCompletedTournamentWithResults() {
        boolean alreadySeeded = tournamentRepository.findAll().stream()
                .anyMatch(t -> t.getTitle() != null
                        && t.getTitle().contains("Grandmaster")
                        && t.getBracketJson() != null
                        && !t.getBracketJson().isBlank());
        if (alreadySeeded) {
            return;
        }

        final String A = "FC Đại Nắng";
        final String B = "FC Phù Đổng Hải Châu";
        final String C = "FC Thanh Đa";
        final String D = "FC Bình Hiên";

        String pitch = "Cụm Sân 11 Ngôi Sao, Hải Châu";

        // ---- Nhánh đấu: bán kết + chung kết, tất cả đã có tỷ số ----
        Map<String, Object> semi1 = new LinkedHashMap<>();
        semi1.put("matchId", "R1-M1");
        semi1.put("teamA", node(A, 1));
        semi1.put("teamB", node(B, 4));
        semi1.put("scoreA", 3);
        semi1.put("scoreB", 2);
        semi1.put("status", "DONE");
        semi1.put("winner", A);
        semi1.put("matchDate", LocalDate.now().minusDays(21).toString());
        semi1.put("timeSlot", "17:00 - 19:00");
        semi1.put("pitchName", pitch);

        Map<String, Object> semi2 = new LinkedHashMap<>();
        semi2.put("matchId", "R1-M2");
        semi2.put("teamA", node(C, 2));
        semi2.put("teamB", node(D, 3));
        semi2.put("scoreA", 1);
        semi2.put("scoreB", 4);
        semi2.put("status", "DONE");
        semi2.put("winner", D);
        semi2.put("matchDate", LocalDate.now().minusDays(21).toString());
        semi2.put("timeSlot", "19:00 - 21:00");
        semi2.put("pitchName", pitch);

        Map<String, Object> finalMatch = new LinkedHashMap<>();
        finalMatch.put("matchId", "R2-M1");
        finalMatch.put("teamA", node(A, 1));
        finalMatch.put("teamB", node(D, 3));
        finalMatch.put("scoreA", 2);
        finalMatch.put("scoreB", 2);
        finalMatch.put("status", "DONE");
        finalMatch.put("winner", A);
        finalMatch.put("matchDate", LocalDate.now().minusDays(14).toString());
        finalMatch.put("timeSlot", "18:00 - 20:00");
        finalMatch.put("pitchName", pitch);

        Map<String, Object> round1 = new LinkedHashMap<>();
        round1.put("name", "Bán kết");
        round1.put("matches", List.of(semi1, semi2));

        Map<String, Object> round2 = new LinkedHashMap<>();
        round2.put("name", "Chung kết");
        round2.put("matches", List.of(finalMatch));

        Map<String, Object> bracket = new LinkedHashMap<>();
        bracket.put("tournamentId", 0); // sẽ ghi đè bằng id thật sau khi lưu
        bracket.put("title", "Turfzone Grandmaster Series 2026");
        bracket.put("drawnAt", LocalDateTime.now().minusDays(22).toString());
        bracket.put("method", "SEED_BY_REGISTERED_AT");
        bracket.put("teamCount", 4);
        bracket.put("rounds", List.of(round1, round2));

        Tournament cup = Tournament.builder()
                .title("Turfzone Grandmaster Series 2026")
                .description("Giải đấu bốc tháng đã kết thúc — kèm nhánh đấu và lịch sử thi đấu thật để xem ngay bảng xếp hạng phong độ.")
                .sportType("SAN_7")
                .format("KNOCKOUT")
                .pitchName(pitch)
                .location("Quận Hải Châu, Đà Nẵng")
                .totalTeams(4)
                .registeredTeams(4)
                .prizePool(12000000L)
                .entryFee(600000L)
                .startDate(LocalDate.now().minusDays(22).toString())
                .endDate(LocalDate.now().minusDays(14).toString())
                .registrationDeadline(LocalDate.now().minusDays(24).toString())
                .status("COMPLETED")
                .bannerUrl("https://images.unsplash.com/photo-1526232761682-d26e03ac148e?auto=format&fit=crop&w=1200&q=80")
                .teams(new ArrayList<>(List.of(
                        TournamentTeamEntry.builder().teamName(A).captainName("Võ Thanh Tâm").captainPhone("0908777888").memberCount(12).registrationStatus("CONFIRMED").registeredAt(LocalDateTime.now().minusDays(40)).build(),
                        TournamentTeamEntry.builder().teamName(C).captainName("Lê Minh Khoa").captainPhone("0903123456").memberCount(12).registrationStatus("CONFIRMED").registeredAt(LocalDateTime.now().minusDays(39)).build(),
                        TournamentTeamEntry.builder().teamName(D).captainName("Phạm Gia Bảo").captainPhone("0907654321").memberCount(12).registrationStatus("CONFIRMED").registeredAt(LocalDateTime.now().minusDays(38)).build(),
                        TournamentTeamEntry.builder().teamName(B).captainName("Đỗ Hoàng Long").captainPhone("0909988776").memberCount(12).registrationStatus("CONFIRMED").registeredAt(LocalDateTime.now().minusDays(37)).build()
                )))
                .build();

        Tournament saved = tournamentRepository.save(cup);

        bracket.put("tournamentId", saved.getId());
        saved.setBracketJson(bracketJsonOf(bracket));
        tournamentRepository.save(saved);

        // ---- Lịch sử thi đấu thật: nguồn tính phong độ (chuỗi W/D/L) ----
        matchResultRepository.saveAll(List.of(
                result(saved.getId(), "R1-M1", "Bán kết", A, B, 3, 2, A, LocalDateTime.now().minusDays(21).withHour(17)),
                result(saved.getId(), "R1-M2", "Bán kết", C, D, 1, 4, D, LocalDateTime.now().minusDays(21).withHour(19)),
                result(saved.getId(), "R2-M1", "Chung kết", A, D, 2, 2, A, LocalDateTime.now().minusDays(14).withHour(18))
        ));

        log.info("Seeded a COMPLETED tournament with bracket + 3 real match results.");
    }

    private void seedTournamentNotifications() {
        boolean hasTournamentNotifs = notificationRepository.findAll().stream()
                .anyMatch(n -> "TOURNAMENT".equals(n.getType()) || "MATCH".equals(n.getType()) || (n.getTitle() != null && n.getTitle().toLowerCase().contains("giải")));
        if (hasTournamentNotifs) {
            return;
        }

        List<Tournament> allTournaments = tournamentRepository.findAll();
        if (allTournaments.isEmpty()) {
            return;
        }

        List<Notification> notifsToSave = new ArrayList<>();
        for (Tournament t : allTournaments) {
            if ("COMPLETED".equals(t.getStatus())) {
                notifsToSave.add(Notification.builder()
                        .targetRole("ALL")
                        .title("🏆 Kết quả giải đấu: " + t.getTitle())
                        .message("Giải đấu \"" + t.getTitle() + "\" đã kết thúc tốt đẹp. Toàn bộ kết quả và tỷ số các vòng đã được lưu trữ chính thức. Nhấp để xem lại nhánh đấu!")
                        .type("MATCH")
                        .link("/?tab=tournaments&tournamentId=" + t.getId())
                        .build());
            } else {
                String pitch = t.getPitchName() != null ? t.getPitchName() : "Đà Nẵng";
                int teams = t.getTotalTeams() != null ? t.getTotalTeams() : 8;
                notifsToSave.add(Notification.builder()
                        .targetRole("ALL")
                        .title("🏆 Khởi tranh giải đấu: " + t.getTitle())
                        .message("Giải đấu \"" + t.getTitle() + "\" (" + teams + " đội tại " + pitch + ") đang mở cổng đăng ký. Nhấp để xem chi tiết và đăng ký tham gia ngay!")
                        .type("TOURNAMENT")
                        .link("/?tab=tournaments&tournamentId=" + t.getId())
                        .build());
            }
            if (notifsToSave.size() >= 4) break;
        }

        if (!notifsToSave.isEmpty()) {
            notificationRepository.saveAll(notifsToSave);
            log.info("Seeded {} real tournament notifications.", notifsToSave.size());
        }
    }

    /** Node đội trong bracketJson. Phong độ để trống — sẽ được TeamFormService gắn live khi đọc. */
    private static Map<String, Object> node(String teamName, int seed) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", teamName);
        m.put("seed", seed);
        return m;
    }

    private static MatchResult result(Long tournamentId, String matchId, String roundName,
                                      String teamA, String teamB, int scoreA, int scoreB,
                                      String winner, LocalDateTime playedAt) {
        return MatchResult.builder()
                .tournamentId(tournamentId)
                .matchId(matchId)
                .roundName(roundName)
                .teamA(teamA)
                .teamB(teamB)
                .scoreA(scoreA)
                .scoreB(scoreB)
                .winner(winner)
                .playedAt(playedAt)
                .build();
    }

    /** Bọc Map thành chuỗi JSON cho bracketJson. */
    private static String bracketJsonOf(Object value) {
        try {
            return new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(value);
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Gán một phần cụm sân cho tài khoản Chủ Sân demo.
     *
     * <p>Bắt buộc: {@code PitchService.assertCanManage} chỉ cho phép sửa cụm sân
     * khi {@code ownerId} khớp với chủ sân đang đăng nhập. Các cụm sân seed mặc
     * định có {@code owner_id = NULL}, nên nếu không gán thì tài khoản OWNER demo
     * sẽ không sửa được cụm sân nào — tính năng "Sửa hồ sơ cụm sân" trở nên vô
     * dụng khi trình diễn.</p>
     *
     * <p>Chỉ gán {@value #DEMO_OWNER_PITCH_COUNT} cụm sân đầu, phần còn lại giữ
     * nguyên làm sân công cộng cho Chợ Kèo và Cộng đồng. Method chạy độc lập với
     * {@code seedPitches()} nên áp dụng được cả với database đã có sẵn dữ liệu.</p>
     */
    private void assignDemoPitchesToOwner() {
        User owner = userRepository.findByEmail("owner@Turfzone.vn")
                .filter(u -> u.getRole() == UserRole.OWNER)
                .orElse(null);
        if (owner == null) {
            log.warn("[DataInitializer] Chưa có tài khoản owner@Turfzone.vn nên bỏ qua gán cụm sân.");
            return;
        }

        // Idempotent: chỉ gán cho tài khoản demo khi họ chưa đủ số cụm sân
        // (trước đây mỗi lần khởi động lại lại chiếm thêm 3 cụm sân, dần dần nuốt hết sân công cộng).
        List<Pitch> unowned = pitchRepository.findAll().stream()
                .filter(p -> p.getOwnerId() == null)
                .toList();
        if (unowned.size() > DEMO_OWNER_PITCH_COUNT) {
            unowned = unowned.stream()
                    .limit(DEMO_OWNER_PITCH_COUNT)
                    .toList();
        }

        if (unowned.isEmpty()) {
            return;
        }
        for (Pitch p : unowned) {
            p.setOwnerId(owner.getId());
            p.setOwnerName(owner.getFullName() != null ? owner.getFullName() : owner.getEmail());
            pitchRepository.save(p);
        }
        log.info("Assigned {} seed pitches to the demo OWNER account ({}).",
                unowned.size(), owner.getEmail());
    }

    private void seedPitches() {
        // 1b. Khởi tạo cụm sân thật nếu chưa có (màn Tìm Sân, Lịch Hoạt Động & thống kê lấy từ đây)
        if (pitchRepository.count() == 0) {
            Pitch s1 = Pitch.builder()
                    .name("Cụm Sân Bóng Đá Đại Nắng")
                    .address("12 Phan Đăng Lưu, P. Hòa Cường Nam, Quận Hải Châu")
                    .area("Quận Hải Châu, Đà Nẵng")
                    .phone("0908123456")
                    .ownerName("Sân Đại Nắng")
                    .bankCode("970436")
                    .bankAccount("190020262026")
                    .accountName("SÂN ĐẠI NẮNG")
                    .latitude(16.0350).longitude(108.2180)
                    .avgPricePerHour(280000).peakPricePerHour(360000)
                    .rating(0.0).openTime("14:00").closeTime("23:00")
                    .pitchTypes(new ArrayList<>(List.of("SAN_5", "SAN_7")))
                    .amenities(new ArrayList<>(List.of("Giữ xe", "Wifi", "Nước uống", "Áo bib", "Đèn LED")))
                    .imageUrl("https://images.unsplash.com/photo-1459865264687-595d652de67e?auto=format&fit=crop&w=1200&q=80")
                    .description("Cụm 3 sân 5 và 2 sân 7 cỏ nhân tạo có mái che, phù hợp giao lưu và tổ chức giải phủi.")
                    .build();

            Pitch s2 = Pitch.builder()
                    .name("Sân Mini Hải Châu Arena")
                    .address("12 Phan Đăng Lưu, P. 2, Quận Hải Châu")
                    .area("Q. Hải Châu, Đà Nẵng")
                    .phone("0912345678")
                    .ownerName("Arena Hải Châu")
                    .bankCode("970436")
                    .bankAccount("190020262027")
                    .accountName("ARENA HẢI CHÂU")
                    .latitude(16.0390).longitude(108.2140)
                    .avgPricePerHour(240000).peakPricePerHour(300000)
                    .rating(0.0).openTime("06:00").closeTime("22:30")
                    .pitchTypes(new ArrayList<>(List.of("SAN_5")))
                    .amenities(new ArrayList<>(List.of("Giữ xe", "Nước uống", "Căn tin")))
                    .imageUrl("https://images.unsplash.com/photo-1517927033932-b3d18e61fb3a?auto=format&fit=crop&w=1200&q=80")
                    .description("Sân 5 người trong nhà, mặt cỏ mới, thích hợp đá tối và dưỡng sinh sau giờ làm.")
                    .build();

            Pitch s3 = Pitch.builder()
                    .name("Cụm Sân Đà Nẵng")
                    .address("Khu dân cư Đà Nẵng, Quận Hải Châu")
                    .area("Huyện Ngũ Hành Sơn, Đà Nẵng")
                    .phone("0933888999")
                    .ownerName("Đà Nẵng Sport")
                    .bankCode("970436")
                    .bankAccount("190020262028")
                    .accountName("ĐÀ NẴNG SPORT")
                    .latitude(16.0120).longitude(108.2280)
                    .avgPricePerHour(320000).peakPricePerHour(420000)
                    .rating(0.0).openTime("15:00").closeTime("23:30")
                    .pitchTypes(new ArrayList<>(List.of("SAN_7", "SAN_11")))
                    .amenities(new ArrayList<>(List.of("Giữ xe", "Wifi", "Nước uống", "Áo bib", "Đèn LED", "Phòng thay đồ")))
                    .imageUrl("https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&w=1200&q=80")
                    .description("Cụm sân 7 FIFA và 1 sân 11 chuẩn thi đấu, có khán đài nhỏ, đăng cai giải phủi.")
                    .build();

            Pitch s4 = Pitch.builder()
                    .name("Sân Bóng Hải Châu Center")
                    .address("88 Nguyễn Văn Linh, Q. Hải Châu")
                    .area("Q. Hải Châu, Đà Nẵng")
                    .phone("0905111222")
                    .ownerName("Hải Châu Center")
                    .bankCode("970436")
                    .bankAccount("190020262029")
                    .accountName("HẢI CHÂU CENTER")
                    .latitude(16.0540).longitude(108.2020)
                    .avgPricePerHour(200000).peakPricePerHour(260000)
                    .rating(0.0).openTime("06:00").closeTime("22:00")
                    .pitchTypes(new ArrayList<>(List.of("SAN_5", "SAN_7")))
                    .amenities(new ArrayList<>(List.of("Giữ xe", "Nước uống", "Đèn LED")))
                    .imageUrl("https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=1200&q=80")
                    .description("Sân trung tâm Đà Nẵng, vị trí đắc địa, khung giờ vàng thường kín nên đặt sớm.")
                    .build();

            Pitch s5 = Pitch.builder()
                    .name("Sân Cẩm Lệ Futsal & Sân 5")
                    .address("Đường Nguyễn Hữu Thọ, Q. Cẩm Lệ")
                    .area("Q. Cẩm Lệ, Đà Nẵng")
                    .phone("0905333444")
                    .ownerName("Cẩm Lệ Futsal")
                    .bankCode("970436")
                    .bankAccount("190020262030")
                    .accountName("CẨM LỆ FUTSAL")
                    .latitude(16.0180).longitude(108.2050)
                    .avgPricePerHour(180000).peakPricePerHour(230000)
                    .rating(0.0).openTime("07:00").closeTime("22:30")
                    .pitchTypes(new ArrayList<>(List.of("FUTSAL", "SAN_5")))
                    .amenities(new ArrayList<>(List.of("Giữ xe", "Nước uống", "Áo bib", "Căn tin")))
                    .imageUrl("https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=1200&q=80")
                    .description("Sân futsal trong nhà mát mẻ quanh năm, kèm 2 sân 5 ngoài trời cho giao lưu.")
                    .build();

            Pitch s6 = Pitch.builder()
                    .name("Sân 11 Hải Châu Sport Complex")
                    .address("Số 1 Nguyễn Kim, Quận Hải Châu")
                    .area("Quận Hải Châu, Đà Nẵng")
                    .phone("0977888999")
                    .ownerName("Hải Châu Complex")
                    .bankCode("970436")
                    .bankAccount("190020262031")
                    .accountName("HẢI CHÂU COMPLEX")
                    .latitude(16.0620).longitude(108.1950)
                    .avgPricePerHour(450000).peakPricePerHour(600000)
                    .rating(0.0).openTime("06:00").closeTime("22:00")
                    .pitchTypes(new ArrayList<>(List.of("SAN_11")))
                    .amenities(new ArrayList<>(List.of("Giữ xe", "Wifi", "Nước uống", "Phòng thay đồ", "Khán đài", "Đèn LED")))
                    .imageUrl("https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&w=1200&q=80")
                    .description("Sân 11 người cỏ tự nhiên chuẩn quốc gia, sân khấu tổ chức các giải doanh nghiệp.")
                    .build();

            Pitch s7 = Pitch.builder()
                    .name("Sân Futsal Ngũ Hành Sơn")
                    .address("Khu liên hợp Thể thao Ngũ Hành Sơn, Đà Nẵng")
                    .area("Quận Ngũ Hành Sơn, Đà Nẵng")
                    .phone("0988111222")
                    .ownerName("Futsal Ngũ Hành Sơn")
                    .bankCode("970436")
                    .bankAccount("190020262032")
                    .accountName("FUTSAL NGŨ HÀNH SƠN")
                    .latitude(16.0530).longitude(108.2530)
                    .avgPricePerHour(300000).peakPricePerHour(400000)
                    .rating(0.0).openTime("06:00").closeTime("23:00")
                    .pitchTypes(new ArrayList<>(List.of("FUTSAL", "SAN_5")))
                    .amenities(new ArrayList<>(List.of("Giữ xe", "Wifi", "Nước uống", "Phòng thay đồ", "Căn tin")))
                    .imageUrl("https://images.unsplash.com/photo-1560272564-c83b66b1ad12?auto=format&fit=crop&w=1200&q=80")
                    .description("Cụm futsal chuẩn Đà Nẵng, hệ thống đèn LED hiện đại, mở cửa sáng sớm đến khuya.")
                    .build();

            Pitch s8 = Pitch.builder()
                    .name("Sân Bóng Trung Tâm Hải Châu")
                    .address("200 Đường 3 Tháng 2, Quận Hải Châu")
                    .area("Quận Hải Châu, Đà Nẵng")
                    .phone("0979333444")
                    .ownerName("Hải Châu Sport Arena")
                    .bankCode("970436")
                    .bankAccount("190020262033")
                    .accountName("HẢI CHÂU SPORT ARENA")
                    .latitude(16.0544).longitude(108.2022)
                    .avgPricePerHour(220000).peakPricePerHour(280000)
                    .rating(0.0).openTime("05:30").closeTime("22:30")
                    .pitchTypes(new ArrayList<>(List.of("SAN_5", "SAN_7")))
                    .amenities(new ArrayList<>(List.of("Giữ xe", "Nước uống", "Áo bib", "Đèn LED")))
                    .imageUrl("https://images.unsplash.com/photo-1522778119026-d647f0596c20?auto=format&fit=crop&w=1200&q=80")
                    .description("Sân cỏ nhân tạo ngay trung tâm Ninh Kiều, phù hợp đá sớm và giải phong trào miền Tây.")
                    .build();

            Pitch s9 = Pitch.builder()
                    .name("Sân Đà Nẵng Beachside Futsal")
                    .address("12 Trần Phú, Quận Sơn Trà")
                    .area("Quận Sơn Trà, Đà Nẵng")
                    .phone("0984555666")
                    .ownerName("Beachside Futsal")
                    .bankCode("970436")
                    .bankAccount("190020262034")
                    .accountName("BEACHSIDE FUTSAL")
                    .latitude(16.0760).longitude(108.2280)
                    .avgPricePerHour(260000).peakPricePerHour(340000)
                    .rating(0.0).openTime("07:00").closeTime("23:00")
                    .pitchTypes(new ArrayList<>(List.of("FUTSAL", "SAN_7")))
                    .amenities(new ArrayList<>(List.of("Giữ xe", "Wifi", "Nước uống", "Phòng thay đồ")))
                    .imageUrl("https://images.unsplash.com/photo-1486286701208-1d58e9338013?auto=format&fit=crop&w=1200&q=80")
                    .description("Sân futsal ven biển Đà Nẵng, mát mẻ quanh năm, thường xuyên tổ chức giải tourist-friendly.")
                    .build();

            pitchRepository.saveAll(List.of(s1, s2, s3, s4, s5, s6, s7, s8, s9));
            log.info("Seeded 9 real football pitches successfully.");
        }
    }

    /**
     * Bổ sung thêm 9 cụm sân mới ở các quận Đà Nẵng (idempotent theo tên) và
     * phân bổ đều cho 5 tài khoản Chủ Sân mở rộng (owner2..owner6), đồng thời
     * gán chủ sở hữu cho các sân cũ chưa có ownerId để AI & Chat hoạt động đầy đủ.
     */
    private void seedAdditionalPitchesAndOwners() {
        List<String> extraOwnerEmails = List.of(
                "owner2@Turfzone.vn",
                "owner3@Turfzone.vn",
                "owner4@Turfzone.vn",
                "owner5@Turfzone.vn",
                "owner6@Turfzone.vn"
        );
        List<User> extraOwners = new ArrayList<>();
        for (String email : extraOwnerEmails) {
            userRepository.findByEmail(email)
                    .filter(u -> u.getRole() == UserRole.OWNER)
                    .ifPresent(extraOwners::add);
        }
        if (extraOwners.isEmpty()) {
            return;
        }

        List<Pitch> allExisting = pitchRepository.findAll();
        java.util.Set<String> existingNames = allExisting.stream()
                .map(p -> p.getName() != null ? p.getName().trim().toLowerCase() : "")
                .collect(java.util.stream.Collectors.toSet());

        List<Pitch> candidates = List.of(
                Pitch.builder()
                        .name("Cụm Sân Mỹ Khê Ocean")
                        .address("45 Võ Nguyên Giáp, P. Phước Mỹ, Quận Sơn Trà")
                        .area("Quận Sơn Trà, Đà Nẵng")
                        .phone("0905222333")
                        .bankCode("970436").bankAccount("190020263001").accountName("MY KHE OCEAN")
                        .latitude(16.0604).longitude(108.2452)
                        .avgPricePerHour(320000).peakPricePerHour(420000)
                        .rating(0.0).openTime("06:00").closeTime("23:00")
                        .pitchTypes(new ArrayList<>(List.of("SAN_5", "SAN_7")))
                        .amenities(new ArrayList<>(List.of("Đèn chiếu sáng", "Bãi xe", "Phòng thay đồ", "Nước uống", "WiFi")))
                        .imageUrl("https://images.unsplash.com/photo-1518605368461-1ee7e53f91e7?auto=format&fit=crop&w=1200&q=80")
                        .description("Cụm sân gần biển Mỹ Khê, gió mát quanh năm, mặt cỏ mới đạt chuẩn FIFA.")
                        .build(),
                Pitch.builder()
                        .name("Sân Bóng Thanh Khê Arena")
                        .address("182 Điện Biên Phủ, P. Chính Gián, Quận Thanh Khê")
                        .area("Quận Thanh Khê, Đà Nẵng")
                        .phone("0905333444")
                        .bankCode("970436").bankAccount("190020263002").accountName("THANH KHE ARENA")
                        .latitude(16.0658).longitude(108.1895)
                        .avgPricePerHour(250000).peakPricePerHour(330000)
                        .rating(0.0).openTime("14:00").closeTime("22:30")
                        .pitchTypes(new ArrayList<>(List.of("SAN_5", "SAN_7")))
                        .amenities(new ArrayList<>(List.of("Đèn chiếu sáng", "Bãi xe", "Căng tin", "Nước uống")))
                        .imageUrl("https://images.unsplash.com/photo-1529900241452-f47268d87ec9?auto=format&fit=crop&w=1200&q=80")
                        .description("Khu sân rộng rãi ngay trục Điện Biên Phủ, bãi đậu xe ô tô thoải mái.")
                        .build(),
                Pitch.builder()
                        .name("Cụm Sân Hòa Xuân Riverside")
                        .address("28 Nguyễn Phước Lan, P. Hòa Xuân, Quận Cẩm Lệ")
                        .area("Quận Cẩm Lệ, Đà Nẵng")
                        .phone("0905444555")
                        .bankCode("970436").bankAccount("190020263003").accountName("HOA XUAN RIVERSIDE")
                        .latitude(16.0085).longitude(108.2215)
                        .avgPricePerHour(290000).peakPricePerHour(390000)
                        .rating(0.0).openTime("06:00").closeTime("23:00")
                        .pitchTypes(new ArrayList<>(List.of("SAN_7", "SAN_11")))
                        .amenities(new ArrayList<>(List.of("Đèn chiếu sáng", "Bãi xe", "Phòng thay đồ", "Căng tin", "WiFi", "Nước uống")))
                        .imageUrl("https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=1200&q=80")
                        .description("Tổ hợp sân 7 và sân 11 người tại khu đô thị Hòa Xuân, chuyên tổ chức giải phủi lớn.")
                        .build(),
                Pitch.builder()
                        .name("Sân Bóng Hòa Khánh Sport")
                        .address("96 Ngô Sĩ Liên, P. Hòa Khánh Bắc, Quận Liên Chiểu")
                        .area("Quận Liên Chiểu, Đà Nẵng")
                        .phone("0905555666")
                        .bankCode("970436").bankAccount("190020263004").accountName("HOA KHANH SPORT")
                        .latitude(16.0772).longitude(108.1518)
                        .avgPricePerHour(190000).peakPricePerHour(260000)
                        .rating(0.0).openTime("14:00").closeTime("22:30")
                        .pitchTypes(new ArrayList<>(List.of("SAN_5", "SAN_7")))
                        .amenities(new ArrayList<>(List.of("Đèn chiếu sáng", "Bãi xe", "Nước uống")))
                        .imageUrl("https://images.unsplash.com/photo-1551958219-acbc608c6377?auto=format&fit=crop&w=1200&q=80")
                        .description("Sân giá sinh viên gần Bách Khoa Đà Nẵng, đông đội phủi giao hữu mỗi tối.")
                        .build(),
                Pitch.builder()
                        .name("Sân Ngũ Hành Sơn Premier")
                        .address("120 Lê Văn Hiến, P. Khuê Mỹ, Quận Ngũ Hành Sơn")
                        .area("Quận Ngũ Hành Sơn, Đà Nẵng")
                        .phone("0905666777")
                        .bankCode("970436").bankAccount("190020263005").accountName("NHS PREMIER")
                        .latitude(16.0265).longitude(108.2485)
                        .avgPricePerHour(280000).peakPricePerHour(370000)
                        .rating(0.0).openTime("14:00").closeTime("23:00")
                        .pitchTypes(new ArrayList<>(List.of("SAN_5", "SAN_7", "FUTSAL")))
                        .amenities(new ArrayList<>(List.of("Đèn chiếu sáng", "Bãi xe", "Phòng thay đồ", "WiFi", "Nước uống")))
                        .imageUrl("https://images.unsplash.com/photo-1486286701208-1d58e9338013?auto=format&fit=crop&w=1200&q=80")
                        .description("Cụm sân đa năng có cả sân futsal mái che và sân 7 ngoài trời.")
                        .build(),
                Pitch.builder()
                        .name("Sân Bóng Cầu Rồng Center")
                        .address("64 Trần Hưng Đạo, P. An Hải Tây, Quận Sơn Trà")
                        .area("Quận Sơn Trà, Đà Nẵng")
                        .phone("0905222333")
                        .bankCode("970436").bankAccount("190020263006").accountName("CAU RONG CENTER")
                        .latitude(16.0612).longitude(108.2305)
                        .avgPricePerHour(360000).peakPricePerHour(480000)
                        .rating(0.0).openTime("14:00").closeTime("23:00")
                        .pitchTypes(new ArrayList<>(List.of("SAN_5", "SAN_7")))
                        .amenities(new ArrayList<>(List.of("Đèn chiếu sáng", "Bãi xe", "Phòng thay đồ", "Căng tin", "WiFi")))
                        .imageUrl("https://images.unsplash.com/photo-1522778119026-d647f0596c20?auto=format&fit=crop&w=1200&q=80")
                        .description("Vị trí đắc địa ngay bờ Đông Cầu Rồng, đèn LED chống chói ban đêm.")
                        .build(),
                Pitch.builder()
                        .name("Cụm Sân Nguyễn Tất Thành")
                        .address("310 Nguyễn Tất Thành, P. Xuân Hà, Quận Thanh Khê")
                        .area("Quận Thanh Khê, Đà Nẵng")
                        .phone("0905333444")
                        .bankCode("970436").bankAccount("190020263007").accountName("NGUYEN TAT THANH")
                        .latitude(16.0715).longitude(108.1942)
                        .avgPricePerHour(240000).peakPricePerHour(320000)
                        .rating(0.0).openTime("06:00").closeTime("22:30")
                        .pitchTypes(new ArrayList<>(List.of("SAN_5", "SAN_7")))
                        .amenities(new ArrayList<>(List.of("Đèn chiếu sáng", "Bãi xe", "Nước uống", "WiFi")))
                        .imageUrl("https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&w=1200&q=80")
                        .description("Sân thoáng gió ven vịnh Đà Nẵng, giá hợp lý, dễ đặt ca giờ vàng.")
                        .build(),
                Pitch.builder()
                        .name("Sân Bóng Cẩm Lệ Green")
                        .address("78 Cách Mạng Tháng 8, P. Khuê Trung, Quận Cẩm Lệ")
                        .area("Quận Cẩm Lệ, Đà Nẵng")
                        .phone("0905444555")
                        .bankCode("970436").bankAccount("190020263008").accountName("CAM LE GREEN")
                        .latitude(16.0242).longitude(108.2045)
                        .avgPricePerHour(270000).peakPricePerHour(360000)
                        .rating(0.0).openTime("14:00").closeTime("22:30")
                        .pitchTypes(new ArrayList<>(List.of("SAN_7", "SAN_11")))
                        .amenities(new ArrayList<>(List.of("Đèn chiếu sáng", "Bãi xe", "Phòng thay đồ", "Căng tin", "Nước uống")))
                        .imageUrl("https://images.unsplash.com/photo-1518605368461-1ee7e53f91e7?auto=format&fit=crop&w=1200&q=80")
                        .description("Mặt cỏ êm, hệ thống thoát nước tốt, hỗ trợ tổ chức giải doanh nghiệp.")
                        .build(),
                Pitch.builder()
                        .name("Cụm Sân Hòa Vang Stadium")
                        .address("QL14B, Xã Hòa Phong, Huyện Hòa Vang")
                        .area("Huyện Hòa Vang, Đà Nẵng")
                        .phone("0905666777")
                        .bankCode("970436").bankAccount("190020263009").accountName("HOA VANG STADIUM")
                        .latitude(15.9912).longitude(108.1520)
                        .avgPricePerHour(180000).peakPricePerHour(250000)
                        .rating(0.0).openTime("06:00").closeTime("22:00")
                        .pitchTypes(new ArrayList<>(List.of("SAN_5", "SAN_7", "SAN_11")))
                        .amenities(new ArrayList<>(List.of("Đèn chiếu sáng", "Bãi xe", "Căng tin", "Nước uống")))
                        .imageUrl("https://images.unsplash.com/photo-1431324155629-1a6deb1dec8d?auto=format&fit=crop&w=1200&q=80")
                        .description("Khu liên hợp thể thao rộng rãi tại Hòa Vang, giá mềm cho các đội phong trào.")
                        .build()
        );

        int createdCount = 0;
        for (int i = 0; i < candidates.size(); i++) {
            Pitch cand = candidates.get(i);
            String key = cand.getName().trim().toLowerCase();
            if (existingNames.contains(key)) {
                continue;
            }
            User assignedOwner = extraOwners.get(i % extraOwners.size());
            cand.setOwnerId(assignedOwner.getId());
            cand.setOwnerName(assignedOwner.getFullName());
            pitchRepository.save(cand);
            createdCount++;
        }

        // Gán chủ sở hữu cho bất kỳ sân cũ nào còn thiếu ownerId
        int assignedLegacy = 0;
        List<Pitch> unowned = pitchRepository.findAll().stream()
                .filter(p -> p.getOwnerId() == null)
                .toList();
        for (int i = 0; i < unowned.size(); i++) {
            Pitch p = unowned.get(i);
            User assignedOwner = extraOwners.get(i % extraOwners.size());
            p.setOwnerId(assignedOwner.getId());
            p.setOwnerName(assignedOwner.getFullName());
            pitchRepository.save(p);
            assignedLegacy++;
        }

        if (createdCount > 0 || assignedLegacy > 0) {
            log.info("[DataInitializer] Seeded {} extra pitches and assigned {} unowned pitches to extra OWNER accounts.",
                    createdCount, assignedLegacy);
        }
    }

    /**
     * Seed đơn đặt sân mẫu cho MỌI cụm sân (14 ngày trước + 7 ngày sau).
     *
     * <p>Trước đây bảng điều khiển chủ sân, báo cáo doanh thu và biểu đồ của cụm sân
     * thứ 2 trở đi đều trống vì dữ liệu mẫu chỉ có ở 1 cụm sân. Giá tính đúng
     * công thức ma trận (giờ × hệ số loại sân × thời lượng ca) và mã đơn bắt đầu bằng
     * "SIM-" để nút "Xoá đơn giả lập" dọn được.</p>
     */
    private void seedDemoBookings() {
        if (bookingRepository.count() > 0) {
            return; // đã có dữ liệu -> không seed trùng
        }
        List<Pitch> pitches = pitchRepository.findAll();
        if (pitches.isEmpty()) {
            return;
        }
        String[] families = { "Nguyễn Văn A", "Trần Quốc B", "Lê Hoàng C", "Phạm Quốc D",
                "Vũ Thị E", "Đặng Minh F", "Hoàng Gia G", "Bùi Đức H", "Đỗ Thu Hà I", "Trịnh Bảo K" };
        String[] givens = { "An", "Bình", "Cường", "Dũng", "Giang", "Hà", "Hùng", "Khánh", "Long", "Nam" };
        String[] vias = { "Đặt qua Website", "Tạo Tại Quầy (Đã Cọc)", "VietQR" };
        java.util.Random rnd = new java.util.Random(20261022L);
        LocalDate today = LocalDate.now();
        int created = 0;
        List<Booking> batch = new ArrayList<>();
        for (Pitch pitch : pitches) {
            List<String> courts = (pitch.getPitchTypes() != null && !pitch.getPitchTypes().isEmpty())
                    ? pitch.getPitchTypes() : List.of("Sân 1", "Sân 2");
            int duration = (pitch.getSlotDurationMinutes() != null && pitch.getSlotDurationMinutes() > 0)
                    ? pitch.getSlotDurationMinutes() : 120;
            List<String> slots = TimeSlotUtil.generate(pitch.getOpenTime(), pitch.getCloseTime(), duration);
            if (slots.isEmpty()) {
                continue;
            }
            int basePrice = (pitch.getAvgPricePerHour() != null && pitch.getAvgPricePerHour() > 0)
                    ? pitch.getAvgPricePerHour() : 180000;
            int peakPrice = (pitch.getPeakPricePerHour() != null && pitch.getPeakPricePerHour() > 0)
                    ? pitch.getPeakPricePerHour() : (int) Math.round(basePrice * 1.3);

            for (int offset = -4; offset <= 4; offset++) {
                LocalDate day = today.plusDays(offset);
                String dateStr = day.format(java.time.format.DateTimeFormatter.ISO_LOCAL_DATE);
                int wanted = 2 + rnd.nextInt(3);
                List<String> used = new ArrayList<>();
                for (int i = 0; i < wanted; i++) {
                    String court = courts.get(rnd.nextInt(courts.size()));
                    String slot = slots.get(rnd.nextInt(slots.size()));
                    String key = court + "|" + slot;
                    if (used.contains(key)) {
                        continue;
                    }
                    used.add(key);

                    boolean peak = TimeSlotUtil.isPeakStart(slot);
                    int hourPrice = peak ? peakPrice : basePrice;
                    String cn = court.toLowerCase();
                    double courtFactor = cn.contains("11") ? 2.0 : cn.contains("7") ? 1.0 : 0.75;
                    int total = (int) Math.round(hourPrice * courtFactor * (duration / 60.0));
                    int deposit = (int) Math.round(total * 0.5 / 1000.0) * 1000;
                    int cash = total - deposit;

                    String status;
                    if (offset < 0) {
                        int roll = rnd.nextInt(100);
                        status = roll < 80 ? "COMPLETED" : (roll < 92 ? "BOOKED" : "CANCELLED");
                    } else if (offset == 0) {
                        int roll = rnd.nextInt(100);
                        status = roll < 30 ? "COMPLETED" : (roll < 55 ? "PLAYING" : (roll < 94 ? "BOOKED" : "CANCELLED"));
                    } else {
                        status = rnd.nextInt(100) < 80 ? "BOOKED" : "CANCELLED";
                    }

                    String family = families[rnd.nextInt(families.length)];
                    String given = givens[rnd.nextInt(givens.length)];
                    batch.add(Booking.builder()
                            .pitchId(pitch.getId())
                            .courtName(court)
                            .courtType(court)
                            .bookingDate(dateStr)
                            .timeSlot(slot)
                            .customerName(family + " " + given)
                            .customerPhone("09" + String.format("%08d", rnd.nextInt(100_000_000)))
                            .totalPrice(total)
                            .depositPaid(deposit)
                            .cashDue(cash)
                            .status(status)
                            .via(vias[rnd.nextInt(vias.length)])
                            .code("SIM-" + pitch.getId() + "-" + String.format("%05d", created++))
                            .build());
                }
            }
        }
        if (!batch.isEmpty()) {
            bookingRepository.saveAll(batch);
        }
        log.info("[DataInitializer] Đã seed {} đơn đặt sân mẫu cho {} cụm sân.", created, pitches.size());
    }

    private void seedMatchmaking() {
        // 2. Khởi tạo các bài đăng tìm đối giao lưu bóng đá thật nếu chưa có
        if (matchmakingPostRepository.count() == 0) {
            MatchmakingPost p1 = MatchmakingPost.builder()
                    .teamName("FC Phù Đổng Hải Châu")
                    .captainName("Nguyễn Văn An")
                    .captainPhone("0908 123 456")
                    .reputationScore(98)
                    .pitchName("Cụm Sân Bóng Đá Đại Nắng (Sân 7A)")
                    .address("Số 12 Phan Đăng Lưu, Phường Hòa Cường Nam, Quận Hải Châu")
                    .matchTime("20:00 Tối nay")
                    .pitchType("SAN_7")
                    .paymentModel("SPLIT_EQUAL")
                    .estimatedFee(45000L)
                    .note("Cần tìm đối đá bắt cọc tiền sân 50/50, fairplay không quạu, có trọng tài bắt.")
                    .status("OPEN")
                    .createdAt(LocalDateTime.now().minusMinutes(25))
                    .build();

            MatchmakingPost p2 = MatchmakingPost.builder()
                    .teamName("FC Bách Khoa Nam")
                    .captainName("Trần Tuấn Anh")
                    .captainPhone("0912 345 678")
                    .reputationScore(95)
                    .pitchName("Sân Mini Hải Châu Arena")
                    .address("Quận Hải Châu, Đà Nẵng")
                    .matchTime("18:30 Ngày mai")
                    .pitchType("SAN_5")
                    .paymentModel("SPLIT_EQUAL")
                    .estimatedFee(50000L)
                    .note("Tìm kèo cọ xát cho đội phong độ tương đương, anh em văn phòng đá dưỡng sinh.")
                    .status("OPEN")
                    .createdAt(LocalDateTime.now().minusHours(2))
                    .build();

            MatchmakingPost p3 = MatchmakingPost.builder()
                    .teamName("FC Đà Nẵng Warriors")
                    .captainName("Vũ Minh Tuấn")
                    .captainPhone("0933 888 999")
                    .reputationScore(99)
                    .pitchName("Cụm Sân Đà Nẵng (Sân 7 FIFA)")
                    .address("Huyện Ngũ Hành Sơn, Đà Nẵng")
                    .matchTime("21:00 Tối mai")
                    .pitchType("SAN_7")
                    .paymentModel("LOSER_PAYS")
                    .estimatedFee(60000L)
                    .note("Kèo căng cọ xát chuẩn bị giải Cup, đội thua chịu tiền sân, mời giao lưu các đội phong độ cao.")
                    .status("OPEN")
                    .createdAt(LocalDateTime.now().minusHours(5))
                    .build();

            MatchmakingPost p4 = MatchmakingPost.builder()
                    .teamName("FC Thanh Khê Brothers")
                    .captainName("Bùi Trọng Nhân")
                    .captainPhone("0901 222 333")
                    .reputationScore(92)
                    .pitchName("Sân Bóng Hải Châu Center")
                    .address("Quận Thanh Khê, Đà Nẵng")
                    .matchTime("19:00 Thứ Sáu tuần này")
                    .pitchType("SAN_5")
                    .paymentModel("SPLIT_EQUAL")
                    .estimatedFee(40000L)
                    .note("Đội mình 8 người, cần ghép thêm vài anh em để đủ 10 đá 5 người. Vui vẻ, fairplay.")
                    .status("OPEN")
                    .createdAt(LocalDateTime.now().minusMinutes(10))
                    .build();

            MatchmakingPost p5 = MatchmakingPost.builder()
                    .teamName("FC Đà Nẵng Phủi")
                    .captainName("Ngô Thành Đạt")
                    .captainPhone("0902 333 444")
                    .reputationScore(96)
                    .pitchName("Sân Futsal Ngũ Hành Sơn")
                    .address("Quận Liên Chiểu, Đà Nẵng")
                    .matchTime("20:30 Tối nay")
                    .pitchType("FUTSAL")
                    .paymentModel("HOST_COVER")
                    .estimatedFee(0L)
                    .note("Kèo giao lưu futsal thường niên, đội nhà bao sân. Mời anh em Đà Nẵng ghé chơi.")
                    .status("OPEN")
                    .createdAt(LocalDateTime.now().minusHours(1))
                    .build();

            MatchmakingPost p6 = MatchmakingPost.builder()
                    .teamName("FC Hải Châu Bình Minh")
                    .captainName("Hoàng Minh Tuấn")
                    .captainPhone("0903 444 555")
                    .reputationScore(94)
                    .pitchName("Sân Bóng Trung Tâm Hải Châu")
                    .address("Quận Hải Châu, Đà Nẵng")
                    .matchTime("07:00 Sáng Chủ Nhật")
                    .pitchType("SAN_7")
                    .paymentModel("LOSER_PAYS")
                    .estimatedFee(70000L)
                    .note("Đá sáng Chủ Nhật cho mát, đội thua chịu tiền sân trọn gói. Cần đối 1300+.")
                    .status("OPEN")
                    .createdAt(LocalDateTime.now().minusHours(3))
                    .build();

            matchmakingPostRepository.saveAll(List.of(p1, p2, p3, p4, p5, p6));
            log.info("Seeded 6 real football matchmaking posts successfully.");
        }
    }
}
