package com.turfzone.config;

import com.turfzone.model.*;
import com.turfzone.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

/**
 * Bổ sung tập dữ liệu mẫu phong phú (~160+ bản ghi) trải đều mọi vai trò và chức năng
 * tại khu vực Đà Nẵng để phục vụ kiểm thử CRUD, gợi ý ELO/Haversine và AI Service.
 * Mọi bản ghi đều kiểm tra trùng lặp (idempotent) trước khi ghi xuống MySQL.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class RichSampleDataSeeder {

    private final UserRepository userRepository;
    private final PitchRepository pitchRepository;
    private final BookingRepository bookingRepository;
    private final MatchmakingPostRepository matchmakingPostRepository;
    private final MatchResultRepository matchResultRepository;
    private final TournamentRepository tournamentRepository;
    private final PasswordEncoder passwordEncoder;

    private static final String[] DN_AREAS = {
            "Quận Hải Châu, Đà Nẵng",
            "Quận Thanh Khê, Đà Nẵng",
            "Quận Sơn Trà, Đà Nẵng",
            "Quận Ngũ Hành Sơn, Đà Nẵng",
            "Quận Liên Chiểu, Đà Nẵng",
            "Quận Cẩm Lệ, Đà Nẵng",
            "Huyện Hòa Vang, Đà Nẵng"
    };

    private static final double[][] DN_COORDS = {
            {16.0544, 108.2208}, // Hải Châu
            {16.0680, 108.1870}, // Thanh Khê
            {16.0790, 108.2390}, // Sơn Trà
            {16.0210, 108.2510}, // Ngũ Hành Sơn
            {16.0740, 108.1490}, // Liên Chiểu
            {16.0170, 108.2040}, // Cẩm Lệ
            {15.9940, 108.1510}  // Hòa Vang
    };

    public void seedRichData() {
        String encodedPass = passwordEncoder.encode("123456");

        List<User> owners = seedExtraUsers(encodedPass);
        List<Pitch> allPitches = seedExtraPitches(owners);
        seedExtraBookings(allPitches);
        seedExtraMatchmakingPosts();
        seedExtraTournamentsAndResults(allPitches);

        log.info("[RichSampleDataSeeder] Hoàn tất kiểm tra & bổ sung dữ liệu mẫu đa dạng (Users={}, Pitches={}, Bookings={}, MatchPosts={}, Tournaments={}).",
                userRepository.count(), pitchRepository.count(), bookingRepository.count(),
                matchmakingPostRepository.count(), tournamentRepository.count());
    }

    /**
     * Tạo 50 tài khoản đa dạng: 36 PLAYER, 8 OWNER, 5 ORGANIZER, 1 ADMIN phụ.
     */
    private List<User> seedExtraUsers(String encodedPass) {
        String[] firstNames = {
                "Nguyễn Văn Hùng", "Trần Quốc Bảo", "Lê Minh Khoa", "Phạm Hoàng Nam",
                "Huỳnh Tấn Phát", "Võ Đức Anh", "Đặng Ngọc Sơn", "Bùi Quang Huy",
                "Đỗ Thanh Tùng", "Ngô Gia Khánh", "Dương Trọng Nhân", "Phan Nhật Minh",
                "Trương Công Vinh", "Lý Hoàng Long", "Vũ Đình Trọng", "Mai Tiến Dũng",
                "Hồ Tuấn Tài", "Nguyễn Quang Hải", "Trần Đình Bắc", "Phạm Tuấn Hải",
                "Lê Xuân Mạnh", "Võ Minh Trọng", "Đặng Văn Lâm", "Bùi Tiến Dũng",
                "Đỗ Hùng Dũng", "Ngô Hoàng Thịnh", "Dương Thanh Hào", "Phan Văn Đức",
                "Trương Văn Thiết", "Lý Công Hoàng Anh", "Vũ Văn Thanh", "Mai Xuân Quyết",
                "Hồ Khắc Ngọc", "Nguyễn Thành Chung", "Trần Minh Vương", "Phạm Đức Huy"
        };
        String[] positions = {"Tiền Đạo (ST)", "Tiền Vệ (CM)", "Hậu Vệ (CB)", "Thủ Môn (GK)"};
        String[] feet = {"Phải", "Trái", "Cả hai"};
        String[] levels = {"Phong trào", "Hạng Đồng", "Hạng Bạc", "Hạng Vàng", "Bán Chuyên"};
        String[] clubs = {
                "FC Sông Hàn", "Hải Châu United", "Sơn Trà FC", "Liên Chiểu Stars",
                "Ngũ Hành Sơn FC", "Cẩm Lệ Warriors", "Thanh Khê Young", "Hòa Vang Athletic"
        };

        List<User> createdOwners = new ArrayList<>();

        // 36 Cầu thủ (PLAYER)
        for (int i = 0; i < firstNames.length; i++) {
            String email = String.format("player.seed%02d@turfzone.vn", i + 1);
            if (userRepository.findByEmail(email).isPresent()) continue;

            int elo = 1050 + (i * 19) % 650;
            String level = levels[i % levels.length];
            String area = DN_AREAS[i % DN_AREAS.length];

            userRepository.save(User.builder()
                    .fullName(firstNames[i])
                    .email(email)
                    .phone(String.format("09051%05d", 100 + i))
                    .password(encodedPass)
                    .role(UserRole.PLAYER)
                    .level(level)
                    .area(area)
                    .position(positions[i % positions.length])
                    .dominantFoot(feet[i % feet.length])
                    .jerseyNumber(String.valueOf(1 + (i % 29)))
                    .eloRating(elo)
                    .currentClub(clubs[i % clubs.length])
                    .profileCompleted(true)
                    .approvalStatus("APPROVED")
                    .enabled(true)
                    .build());
        }

        // 8 Chủ sân (OWNER)
        String[] ownerNames = {
                "Nguyễn Hữu Phước", "Trần Thị Mỹ Linh", "Lê Văn Thắng", "Phạm Minh Đức",
                "Võ Thành Tâm", "Đặng Thị Hồng Nhung", "Bùi Quốc Cường", "Huỳnh Văn Kiên"
        };
        for (int i = 0; i < ownerNames.length; i++) {
            String email = String.format("owner.seed%02d@turfzone.vn", i + 1);
            User owner = userRepository.findByEmail(email).orElseGet(() -> userRepository.save(User.builder()
                    .fullName(ownerNames[i])
                    .email(email)
                    .phone(String.format("09052%05d", 200 + i))
                    .password(encodedPass)
                    .role(UserRole.OWNER)
                    .area(DN_AREAS[i % DN_AREAS.length])
                    .approvalStatus("APPROVED")
                    .enabled(true)
                    .build()));
            createdOwners.add(owner);
        }

        // 5 Ban Tổ Chức (ORGANIZER)
        String[] orgNames = {
                "BTC Giải Phủi Sông Hàn", "Liên Đoàn Bóng Đá Thanh Khê",
                "Hội Thao Doanh Nghiệp Đà Nẵng", "CLB Trọng Tài & Giải Đấu Miền Trung",
                "Ban Điều Hành Cup Sinh Viên ĐN"
        };
        for (int i = 0; i < orgNames.length; i++) {
            String email = String.format("organizer.seed%02d@turfzone.vn", i + 1);
            if (userRepository.findByEmail(email).isPresent()) continue;
            userRepository.save(User.builder()
                    .fullName(orgNames[i])
                    .email(email)
                    .phone(String.format("09053%05d", 300 + i))
                    .password(encodedPass)
                    .role(UserRole.ORGANIZER)
                    .area(DN_AREAS[i % DN_AREAS.length])
                    .approvalStatus("APPROVED")
                    .enabled(true)
                    .build());
        }

        // 1 Admin phụ kiểm thử
        String admin2Email = "admin.seed02@turfzone.vn";
        if (userRepository.findByEmail(admin2Email).isEmpty()) {
            userRepository.save(User.builder()
                    .fullName("Quản Trị Viên Hỗ Trợ")
                    .email(admin2Email)
                    .phone("0905999888")
                    .password(encodedPass)
                    .role(UserRole.ADMIN)
                    .area("Quận Hải Châu, Đà Nẵng")
                    .approvalStatus("APPROVED")
                    .enabled(true)
                    .build());
        }

        return createdOwners;
    }

    /**
     * Tạo thêm 12 cụm sân tại đủ 7 quận/huyện Đà Nẵng.
     */
    private List<Pitch> seedExtraPitches(List<User> owners) {
        String[][] pitchDefs = {
                {"Cụm Sân Tuyên Sơn Sport", "Đường 2/9, P. Hòa Cường Nam, Quận Hải Châu", "0", "280000", "380000", "SAN_5,SAN_7", "4.8"},
                {"Sân Bóng Công Viên Thanh Niên", "Xuân Thủy, P. Khuê Trung, Quận Cẩm Lệ", "5", "220000", "300000", "SAN_5,SAN_7", "4.6"},
                {"Cụm Sân Biển Mỹ Khê Arena", "Võ Nguyên Giáp, P. Phước Mỹ, Quận Sơn Trà", "2", "340000", "450000", "SAN_7,FUTSAL", "4.9"},
                {"Sân Cỏ Nhân Tạo Bách Khoa ĐN", "54 Nguyễn Lương Bằng, P. Hòa Khánh Bắc, Quận Liên Chiểu", "4", "200000", "270000", "SAN_5,SAN_7,SAN_11", "4.7"},
                {"Cụm Sân Làng Đại Học NHS", "Nam Kỳ Khởi Nghĩa, P. Hòa Hải, Quận Ngũ Hành Sơn", "3", "210000", "290000", "SAN_5,SAN_7", "4.5"},
                {"Sân Bóng Đá Kỳ Đồng", "68 Kỳ Đồng, P. Xuân Hà, Quận Thanh Khê", "1", "250000", "330000", "SAN_5,FUTSAL", "4.6"},
                {"Cụm Sân Hòa Xuân Riverside", "Nguyễn Phước Lan, P. Hòa Xuân, Quận Cẩm Lệ", "5", "300000", "410000", "SAN_7,SAN_11", "4.8"},
                {"Sân Futsal Cung Thể Thao Tiên Sơn", "Phan Đăng Lưu, P. Hòa Cường Bắc, Quận Hải Châu", "0", "360000", "480000", "FUTSAL,SAN_5", "4.9"},
                {"Cụm Sân Sơn Trà Marina", "Lê Văn Duyệt, P. Nại Hiên Đông, Quận Sơn Trà", "2", "230000", "310000", "SAN_5,SAN_7", "4.4"},
                {"Sân Bóng Đá Hòa Nhơn", "QL14B, Xã Hòa Nhơn, Huyện Hòa Vang", "6", "160000", "220000", "SAN_5,SAN_7", "4.5"},
                {"Cụm Sân Hoàng Thị Loan", "Hoàng Thị Loan, P. Hòa Minh, Quận Liên Chiểu", "4", "240000", "320000", "SAN_5,SAN_7", "4.7"},
                {"Sân Bóng Ngũ Hành Sơn Center", "Lê Văn Hiến, P. Khuê Mỹ, Quận Ngũ Hành Sơn", "3", "270000", "360000", "SAN_7,FUTSAL", "4.6"}
        };

        String[] images = {
                "https://images.unsplash.com/photo-1459865264687-595d652de67e?auto=format&fit=crop&w=1200&q=80",
                "https://images.unsplash.com/photo-1517927033932-b3d18e61fb3a?auto=format&fit=crop&w=1200&q=80",
                "https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&w=1200&q=80",
                "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=1200&q=80"
        };

        List<Pitch> existing = pitchRepository.findAll();
        Set<String> existingNames = new HashSet<>();
        for (Pitch p : existing) {
            if (p.getName() != null) existingNames.add(p.getName().trim().toLowerCase());
        }

        for (int i = 0; i < pitchDefs.length; i++) {
            String[] d = pitchDefs[i];
            if (existingNames.contains(d[0].toLowerCase())) continue;
            int areaIdx = Integer.parseInt(d[2]);
            User owner = owners.isEmpty() ? null : owners.get(i % owners.size());
            List<String> types = Arrays.asList(d[5].split(","));

            pitchRepository.save(Pitch.builder()
                    .name(d[0])
                    .address(d[1])
                    .area(DN_AREAS[areaIdx])
                    .phone(String.format("02363%05d", 100 + i))
                    .bankCode("970436")
                    .bankAccount(String.format("19002026%04d", 4000 + i))
                    .accountName("TURFZONE DA NANG")
                    .ownerId(owner != null ? owner.getId() : 1L)
                    .ownerName(owner != null ? owner.getFullName() : "Chủ Sân Đà Nẵng")
                    .latitude(DN_COORDS[areaIdx][0] + (i * 0.002))
                    .longitude(DN_COORDS[areaIdx][1] + (i * 0.002))
                    .avgPricePerHour(Integer.parseInt(d[3]))
                    .peakPricePerHour(Integer.parseInt(d[4]))
                    .rating(Double.parseDouble(d[6]))
                    .reviewCount(12 + i * 3)
                    .minDepositPercent(30)
                    .active(true)
                    .openTime("06:00")
                    .closeTime("23:00")
                    .slotDurationMinutes(120)
                    .pitchTypes(types)
                    .amenities(List.of("Đèn LED chống chói", "Bãi giữ xe", "Wifi", "Nước uống", "Phòng thay đồ"))
                    .imageUrl(images[i % images.length])
                    .description("Cụm sân cỏ nhân tạo đạt chuẩn tại " + DN_AREAS[areaIdx] + ", hỗ trợ đặt online VietQR và tổ chức giải.")
                    .build());
        }
        return pitchRepository.findAll();
    }

    /**
     * Tạo 40 đơn đặt sân đa dạng trạng thái FSM và ngày giờ để Chủ sân & AI tra cứu.
     */
    private void seedExtraBookings(List<Pitch> pitches) {
        if (pitches.isEmpty()) return;
        String[] slots = {"16:00 - 17:30", "17:30 - 19:00", "19:00 - 20:30", "20:30 - 22:00"};
        String[] statuses = {"CONFIRMED", "PENDING_PAYMENT", "COMPLETED", "IN_PROGRESS", "CANCELLED"};
        String[] names = {
                "Nguyễn Văn Hùng", "Trần Quốc Bảo", "Lê Minh Khoa", "Phạm Hoàng Nam",
                "FC Sông Hàn", "Hải Châu United", "Sơn Trà FC", "Liên Chiểu Stars"
        };

        for (int i = 0; i < 40; i++) {
            String code = String.format("TZ-SEED-%03d", i + 1);
            if (bookingRepository.findByCode(code).isPresent()) continue;

            Pitch pitch = pitches.get(i % pitches.size());
            String courtName = (pitch.getPitchTypes() != null && !pitch.getPitchTypes().isEmpty())
                    ? pitch.getPitchTypes().get(0) : "SAN_7";
            String status = statuses[i % statuses.length];
            int dayOffset = (i % 6) - 2; // từ -2 ngày trước tới +3 ngày tới
            String dateStr = LocalDate.now().plusDays(dayOffset).toString();
            String slot = slots[(i / 2) % slots.length];
            int total = pitch.getAvgPricePerHour() != null ? pitch.getAvgPricePerHour() : 250000;
            int deposit = (int) Math.round(total * 0.3);

            bookingRepository.save(Booking.builder()
                    .code(code)
                    .pitch(pitch)
                    .courtName(courtName)
                    .bookingDate(dateStr)
                    .timeSlot(slot)
                    .customerName(names[i % names.length])
                    .customerPhone(String.format("09058%05d", 500 + i))
                    .customerEmail(String.format("player.seed%02d@turfzone.vn", (i % 36) + 1))
                    .totalPrice(total)
                    .depositPaid("CANCELLED".equals(status) ? 0 : deposit)
                    .cashDue("COMPLETED".equals(status) ? 0 : (total - deposit))
                    .status(status)
                    .paymentMethod(i % 3 == 0 ? "CASH_AT_PITCH" : "VIETQR")
                    .paymentStatus("PENDING_PAYMENT".equals(status) ? "PENDING" : "CONFIRMED")
                    .notes("Đơn mẫu đa dạng trạng thái #" + (i + 1))
                    .build());
        }
    }

    /**
     * Tạo 24 tin cáp kèo (MATCH + SOS_GUEST) đa dạng trình độ & khu vực Đà Nẵng.
     */
    private void seedExtraMatchmakingPosts() {
        if (matchmakingPostRepository.count() >= 28) return;

        String[] teams = {
                "FC Rồng Sông Hàn", "Thanh Khê Legends", "Sơn Trà Wave", "Cẩm Lệ United",
                "Liên Chiểu Boys", "Ngũ Hành Sơn Stars", "Hải Châu Phoenix", "Hòa Vang FC",
                "FC Bưu Điện ĐN", "FC Kiến Trúc ĐN", "FC Bách Khoa 22", "FC Kinh Tế ĐN"
        };
        String[] pitches = {
                "Cụm Sân Tuyên Sơn Sport", "Sân Bóng Hải Châu Center", "Cụm Sân Biển Mỹ Khê Arena",
                "Sân Cỏ Nhân Tạo Bách Khoa ĐN", "Cụm Sân Hòa Xuân Riverside", "Sân Bóng Đá Kỳ Đồng"
        };
        String[] types = {"SAN_5", "SAN_7", "SAN_11", "FUTSAL"};
        String[] styles = {"DUONG_SINH", "NHIET_HUYET", "BAN_CHUYEN"};
        String[] payModels = {"SPLIT_EQUAL", "LOSER_PAYS", "HOST_COVER"};
        String[] times = {"18:00 Tối nay", "19:30 Tối nay", "17:30 Ngày mai", "20:00 Ngày mai", "07:30 Sáng CN"};

        for (int i = 0; i < 24; i++) {
            boolean isSos = i % 4 == 3;
            matchmakingPostRepository.save(MatchmakingPost.builder()
                    .teamName(teams[i % teams.length])
                    .captainName("Đội trưởng " + teams[i % teams.length])
                    .captainPhone(String.format("09141%05d", 100 + i))
                    .reputationScore(90 + (i % 10))
                    .pitchName(pitches[i % pitches.length])
                    .address(DN_AREAS[i % DN_AREAS.length])
                    .matchTime(times[i % times.length])
                    .pitchType(types[i % types.length])
                    .postType(isSos ? "SOS_GUEST" : "MATCH")
                    .neededPosition(isSos ? (i % 2 == 0 ? "THU_MON" : "TIEN_DAO") : "BAT_KY")
                    .neededCount(isSos ? 2 : 1)
                    .matchStyle(styles[i % styles.length])
                    .paymentModel(payModels[i % payModels.length])
                    .estimatedFee(isSos ? 40000L : 80000L)
                    .eloRating(1100 + (i * 25) % 500)
                    .note(isSos
                            ? "Thiếu người vị trí cần gấp tại " + DN_AREAS[i % DN_AREAS.length] + ", đá vui vẻ chia đều."
                            : "Tìm đối giao hữu cùng trình độ tại " + pitches[i % pitches.length] + ", ưu tiên fair-play.")
                    .status(i % 7 == 6 ? "MATCHED" : "OPEN")
                    .createdAt(LocalDateTime.now().minusHours(i + 1))
                    .build());
        }
    }

    /**
     * Tạo thêm 6 giải đấu mới đa thể thức + 24 kết quả trận đấu (MatchResult) để AI phân tích phong độ.
     */
    private void seedExtraTournamentsAndResults(List<Pitch> pitches) {
        String[][] tourDefs = {
                {"Giải Bóng Đá Cúp Mùa Đông Đà Nẵng 2026", "SAN_7", "KNOCKOUT", "ONGOING", "8", "15000000", "1200000"},
                {"Giải Futsal Sinh Viên Kiến Trúc Mở Rộng", "FUTSAL", "ROUND_ROBIN", "OPEN", "8", "10000000", "800000"},
                {"Cúp Tứ Hùng Doanh Nghiệp Hải Châu", "SAN_7", "ROUND_ROBIN", "COMPLETED", "4", "8000000", "1000000"},
                {"Giải Sân 5 Phong Trào Thanh Khê Cup", "SAN_5", "KNOCKOUT", "OPEN", "16", "20000000", "900000"},
                {"Giải Vô Địch Sân 11 Hòa Xuân League", "SAN_11", "ROUND_ROBIN", "ONGOING", "6", "30000000", "2500000"},
                {"Giải Giao Hữu Cộng Đồng Sơn Trà", "SAN_7", "KNOCKOUT", "COMPLETED", "8", "12000000", "1000000"}
        };

        List<Tournament> existing = tournamentRepository.findAll();
        Set<String> existingTitles = new HashSet<>();
        for (Tournament t : existing) {
            if (t.getTitle() != null) existingTitles.add(t.getTitle().trim().toLowerCase());
        }

        String[] teamPool = {
                "FC Sông Hàn", "Hải Châu United", "Sơn Trà FC", "Liên Chiểu Stars",
                "Ngũ Hành Sơn FC", "Cẩm Lệ Warriors", "Thanh Khê Young", "Hòa Vang Athletic",
                "FC Kiến Trúc ĐN", "FC Bách Khoa ĐN", "FC Kinh Tế ĐN", "FC Duy Tân",
                "FC Cầu Rồng", "FC Mỹ Khê", "FC Tiên Sơn", "FC Hòa Xuân"
        };

        for (int i = 0; i < tourDefs.length; i++) {
            String[] d = tourDefs[i];
            if (existingTitles.contains(d[0].toLowerCase())) continue;

            int totalTeams = Integer.parseInt(d[4]);
            List<TournamentTeamEntry> teams = new ArrayList<>();
            int regCount = "OPEN".equals(d[3]) ? Math.max(4, totalTeams - 2) : totalTeams;
            for (int k = 0; k < regCount; k++) {
                String tName = teamPool[(i * 3 + k) % teamPool.length];
                teams.add(TournamentTeamEntry.builder()
                        .teamName(tName)
                        .captainName("Đội trưởng " + tName)
                        .captainEmail(String.format("player.seed%02d@turfzone.vn", (k % 36) + 1))
                        .captainPhone(String.format("09056%05d", 100 + k))
                        .memberCount(10 + (k % 5))
                        .registrationStatus("CONFIRMED")
                        .simulated(false)
                        .build());
            }

            Pitch host = pitches.isEmpty() ? null : pitches.get(i % pitches.size());
            Tournament saved = tournamentRepository.save(Tournament.builder()
                    .title(d[0])
                    .description("Giải đấu phong trào quy mô tại Đà Nẵng do cộng đồng TurfZone phối hợp tổ chức.")
                    .sportType(d[1])
                    .format(d[2])
                    .pitchName(host != null ? host.getName() : "Cụm Sân Tuyên Sơn Sport")
                    .location(host != null ? host.getArea() : "Quận Hải Châu, Đà Nẵng")
                    .totalTeams(totalTeams)
                    .registeredTeams(teams.size())
                    .prizePool(Long.parseLong(d[5]))
                    .entryFee(Long.parseLong(d[6]))
                    .startDate(LocalDate.now().plusDays(i - 5).toString())
                    .endDate(LocalDate.now().plusDays(i + 15).toString())
                    .registrationDeadline(LocalDate.now().plusDays(i + 2).toString())
                    .status(d[3])
                    .bankCode("970436")
                    .bankAccount("190020269999")
                    .accountName("BTC TURFZONE DA NANG")
                    .teams(teams)
                    .build());

            // Tạo thêm 4 kết quả trận đấu (MatchResult) cho mỗi giải ONGOING/COMPLETED -> tổng 16–24 kết quả
            if (!"OPEN".equals(d[3])) {
                for (int m = 0; m < 4; m++) {
                    String tA = teams.get((m * 2) % teams.size()).getTeamName();
                    String tB = teams.get((m * 2 + 1) % teams.size()).getTeamName();
                    int sA = (i + m * 2) % 5;
                    int sB = (i + m + 1) % 4;
                    String winner = sA > sB ? tA : (sB > sA ? tB : "Hòa");
                    matchResultRepository.save(MatchResult.builder()
                            .tournamentId(saved.getId())
                            .matchId("SEED-M" + (m + 1))
                            .roundName(m < 2 ? "Vòng Bảng" : "Bán Kết")
                            .teamA(tA)
                            .teamB(tB)
                            .scoreA(sA)
                            .scoreB(sB)
                            .winner(winner)
                            .yellowCardsA(m % 3)
                            .yellowCardsB((m + 1) % 3)
                            .mvpPlayer("Nguyễn Văn Hùng")
                            .notes("Kết quả trận đấu giải " + saved.getTitle())
                            .playedAt(LocalDateTime.now().minusDays(m + 1))
                            .build());
                }
            }
        }
    }
}
