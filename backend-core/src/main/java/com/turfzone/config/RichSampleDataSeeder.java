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
 * Dọn sạch dữ liệu mẫu ngoài Đà Nẵng và bổ sung tập dữ liệu mẫu phong phú (~190+ bản ghi)
 * trải đều mọi vai trò và chức năng tại Đà Nẵng để phục vụ kiểm thử CRUD và AI Service.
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
    private final CanteenItemRepository canteenItemRepository;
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

    private static final List<String> NON_DN_KEYWORDS = List.of(
            "tp.hcm", "hcm", "sài gòn", "sai gon", "phú nhuận", "phu nhuan",
            "quận 7", "quan 7", "nhà bè", "nha be", "hà nội", "ha noi",
            "nha trang", "bình thạnh", "binh thanh", "tân bình", "tan binh"
    );

    private static boolean containsNonDaNang(String text) {
        if (text == null || text.isBlank()) return false;
        String lower = text.toLowerCase();
        for (String kw : NON_DN_KEYWORDS) {
            if (lower.contains(kw)) return true;
        }
        return false;
    }

    public void seedRichData() {
        cleanupNonDaNangData();

        String encodedPass = passwordEncoder.encode("123456");
        List<User> owners = seedExtraUsers(encodedPass);
        List<Pitch> allPitches = seedExtraPitches(owners);
        seedExtraBookings(allPitches);
        seedExtraMatchmakingPosts();
        seedExtraTournamentsAndResults(allPitches);
        seedExtraCanteenItems(allPitches);

        log.info("[RichSampleDataSeeder] Hoàn tất dữ liệu mẫu Đà Nẵng (Users={}, Pitches={}, Bookings={}, MatchPosts={}, Tournaments={}, CanteenItems={}).",
                userRepository.count(), pitchRepository.count(), bookingRepository.count(),
                matchmakingPostRepository.count(), tournamentRepository.count(), canteenItemRepository.count());
    }

    /**
     * Dọn sạch dữ liệu cũ ngoài Đà Nẵng (TP.HCM, Quận 7, Phú Nhuận, Nhà Bè, Hà Nội...).
     */
    private void cleanupNonDaNangData() {
        // 1. Cụm sân
        List<Pitch> pitches = pitchRepository.findAll();
        int dnIdx = 0;
        for (Pitch p : pitches) {
            String combined = (p.getName() + " " + p.getAddress() + " " + p.getArea());
            if (containsNonDaNang(combined)) {
                boolean hasBookings = !bookingRepository.findByPitchId(p.getId()).isEmpty();
                if (!hasBookings) {
                    pitchRepository.delete(p);
                } else {
                    int idx = dnIdx % DN_AREAS.length;
                    dnIdx++;
                    p.setName("Cụm Sân Phong Trào " + DN_AREAS[idx].replace(", Đà Nẵng", ""));
                    p.setAddress("Đường trung tâm, " + DN_AREAS[idx]);
                    p.setArea(DN_AREAS[idx]);
                    p.setLatitude(DN_COORDS[idx][0]);
                    p.setLongitude(DN_COORDS[idx][1]);
                    pitchRepository.save(p);
                }
            }
        }

        // 2. Giải đấu ngoài Đà Nẵng
        for (Tournament t : tournamentRepository.findAll()) {
            String combined = (t.getTitle() + " " + t.getLocation() + " " + t.getPitchName());
            if (containsNonDaNang(combined)) {
                tournamentRepository.delete(t);
            }
        }

        // 3. Tin cáp kèo ngoài Đà Nẵng
        for (MatchmakingPost m : matchmakingPostRepository.findAll()) {
            String combined = (m.getAddress() + " " + m.getPitchName());
            if (containsNonDaNang(combined)) {
                matchmakingPostRepository.delete(m);
            }
        }

        // 4. Người dùng có khu vực ngoài Đà Nẵng
        for (User u : userRepository.findAll()) {
            if (containsNonDaNang(u.getArea())) {
                u.setArea("Quận Hải Châu, Đà Nẵng");
                userRepository.save(u);
            }
        }
    }

    /**
     * Tạo ~70 tài khoản đa dạng: 52 PLAYER, 10 OWNER, 7 ORGANIZER, 1 ADMIN phụ.
     */
    private List<User> seedExtraUsers(String encodedPass) {
        String[] playerLastFirst = {
                "Nguyễn Văn Hùng", "Trần Quốc Bảo", "Lê Minh Khoa", "Phạm Hoàng Nam",
                "Huỳnh Tấn Phát", "Võ Đức Anh", "Đặng Ngọc Sơn", "Bùi Quang Huy",
                "Đỗ Thanh Tùng", "Ngô Gia Khánh", "Dương Trọng Nhân", "Phan Nhật Minh",
                "Trương Công Vinh", "Lý Hoàng Long", "Vũ Đình Trọng", "Mai Tiến Dũng",
                "Hồ Tuấn Tài", "Nguyễn Quang Hải", "Trần Đình Bắc", "Phạm Tuấn Hải",
                "Lê Xuân Mạnh", "Võ Minh Trọng", "Đặng Văn Lâm", "Bùi Tiến Dũng",
                "Đỗ Hùng Dũng", "Ngô Hoàng Thịnh", "Dương Thanh Hào", "Phan Văn Đức",
                "Trương Văn Thiết", "Lý Công Hoàng Anh", "Vũ Văn Thanh", "Mai Xuân Quyết",
                "Hồ Khắc Ngọc", "Nguyễn Thành Chung", "Trần Minh Vương", "Phạm Đức Huy",
                "Nguyễn Xuân Son", "Trần Gia Hưng", "Lê Văn Đô", "Phạm Lý Đức",
                "Võ Hoàng Minh Khoa", "Đặng Tuấn Phong", "Bùi Vĩ Hào", "Đỗ Duy Mạnh",
                "Ngô Tùng Quốc", "Dương Văn Khoa", "Phan Tuấn Tài", "Trương Tiến Anh",
                "Lý Minh Quân", "Vũ Tiến Long", "Mai Sỹ Hoàng", "Hồ Thanh Minh"
        };
        String[] extraSuffixes = {"A", "B"};
        List<String> allPlayerNames = new ArrayList<>(Arrays.asList(playerLastFirst));
        String[] extraFirst = {
                "Nguyễn Hữu Thắng", "Trần Bảo Toàn", "Lê Văn Xuân", "Phạm Văn Luân",
                "Huỳnh Công Đến", "Võ Nguyên Hoàng", "Đặng Văn Tới", "Bùi Ngọc Long",
                "Đỗ Sỹ Huy", "Ngô Đức Huy", "Dương Văn Lợi", "Phan Du Học",
                "Trương Dũ Đạt", "Lý Trung Hiếu", "Vũ Hồng Quân", "Mai Quốc Tú",
                "Hồ Văn Cường", "Nguyễn Thái Sơn", "Trần Ngọc Sơn", "Phạm Đình Duy",
                "Lê Quốc Nhật Nam", "Võ Đình Lâm", "Đặng Quang Tú", "Bùi Văn Hoàng",
                "Đỗ Văn Trung", "Ngô Văn Lương", "Dương Quang Nho", "Phan Bá Quyền",
                "Trương Nhựt Huy", "Lý Văn Đạt", "Vũ Minh Hiếu", "Mai Thế Vương",
                "Hồ Minh Dĩ", "Nguyễn Văn Vĩ", "Trần Hữu Đông Triều", "Phạm Mạnh Hùng",
                "Lê Phạm Thành Long", "Võ Huy Toàn", "Đặng Anh Tuấn", "Bùi Xuân Lộc"
        };
        allPlayerNames.addAll(Arrays.asList(extraFirst));
        String[] playerNames = allPlayerNames.toArray(new String[0]);
        String[] positions = {"Tiền Đạo (ST)", "Tiền Vệ (CM)", "Hậu Vệ (CB)", "Thủ Môn (GK)"};
        String[] feet = {"Phải", "Trái", "Cả hai"};
        String[] levels = {"Phong trào", "Hạng Đồng", "Hạng Bạc", "Hạng Vàng", "Bán Chuyên"};
        String[] clubs = {
                "FC Sông Hàn", "Hải Châu United", "Sơn Trà FC", "Liên Chiểu Stars",
                "Ngũ Hành Sơn FC", "Cẩm Lệ Warriors", "Thanh Khê Young", "Hòa Vang Athletic",
                "FC Cầu Rồng", "FC Mỹ Khê", "FC Tiên Sơn", "FC Hòa Xuân"
        };

        List<User> createdOwners = new ArrayList<>();

        for (int i = 0; i < playerNames.length; i++) {
            String email = String.format("player.seed%02d@turfzone.vn", i + 1);
            int elo = 980 + (i * 23) % 940; // Trải đều 5 hạng: Đồng (<1200), Bạc (1200-1399), Vàng (1400-1599), Kim Cương (1600-1799), Cao Thủ (>=1800)
            String tierLevel = elo >= 1800 ? "Cao Thủ" : elo >= 1600 ? "Kim Cương" : elo >= 1400 ? "Hạng Vàng" : elo >= 1200 ? "Hạng Bạc" : "Hạng Đồng";

            User existing = userRepository.findByEmail(email).orElse(null);
            if (existing != null) {
                if (existing.getEloRating() == null || existing.getEloRating() == 1200) {
                    existing.setEloRating(elo);
                    existing.setLevel(tierLevel);
                    userRepository.save(existing);
                }
                continue;
            }

            userRepository.save(User.builder()
                    .fullName(playerNames[i])
                    .email(email)
                    .phone(String.format("09051%05d", 100 + i))
                    .password(encodedPass)
                    .role(UserRole.PLAYER)
                    .level(tierLevel)
                    .area(DN_AREAS[i % DN_AREAS.length])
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

        // Bảo đảm 5 đội trưởng mặc định của Chợ Kèo cũng có hồ sơ thật đủ 5 thứ hạng
        Object[][] featuredCaptains = {
                {"Nguyễn Văn An", "an.nguyenvan@turfzone.vn", "0908123456", 1320, "Hạng Bạc", "Tiền Vệ (CM)", "FC Phù Đổng Hải Châu", "Quận Hải Châu, Đà Nẵng", "Phải", "8"},
                {"Trần Tuấn Anh", "tuananh.tran@turfzone.vn", "0912345678", 1140, "Hạng Đồng", "Thủ Môn (GK)", "FC Bách Khoa Nam", "Quận Hải Châu, Đà Nẵng", "Phải", "1"},
                {"Vũ Minh Tuấn", "minhtuan.vu@turfzone.vn", "0933888999", 1845, "Cao Thủ", "Tiền Đạo (ST)", "FC Đà Nẵng Warriors", "Quận Ngũ Hành Sơn, Đà Nẵng", "Cả hai", "10"},
                {"Bùi Trọng Nhân", "trongnhan.bui@turfzone.vn", "0901222333", 1485, "Hạng Vàng", "Hậu Vệ (CB)", "FC Thanh Khê Brothers", "Quận Thanh Khê, Đà Nẵng", "Trái", "4"},
                {"Ngô Thành Đạt", "thanhdat.ngo@turfzone.vn", "0902333444", 1680, "Kim Cương", "Tiền Đạo (ST)", "FC Đà Nẵng Phủi", "Quận Sơn Trà, Đà Nẵng", "Phải", "9"}
        };
        for (Object[] fc : featuredCaptains) {
            String em = (String) fc[1];
            if (userRepository.findByEmail(em).isPresent()) continue;
            userRepository.save(User.builder()
                    .fullName((String) fc[0])
                    .email(em)
                    .phone((String) fc[2])
                    .password(encodedPass)
                    .role(UserRole.PLAYER)
                    .eloRating((Integer) fc[3])
                    .level((String) fc[4])
                    .position((String) fc[5])
                    .currentClub((String) fc[6])
                    .area((String) fc[7])
                    .dominantFoot((String) fc[8])
                    .jerseyNumber((String) fc[9])
                    .profileCompleted(true)
                    .approvalStatus("APPROVED")
                    .enabled(true)
                    .build());
        }

        String[] ownerNames = {
                "Nguyễn Hữu Phước", "Trần Thị Mỹ Linh", "Lê Văn Thắng", "Phạm Minh Đức",
                "Võ Thành Tâm", "Đặng Thị Hồng Nhung", "Bùi Quốc Cường", "Huỳnh Văn Kiên",
                "Trương Quốc Việt", "Phan Thị Thu Hà"
        };
        for (int i = 0; i < ownerNames.length; i++) {
            final int idx = i;
            String email = String.format("owner.seed%02d@turfzone.vn", idx + 1);
            User owner = userRepository.findByEmail(email).orElseGet(() -> userRepository.save(User.builder()
                    .fullName(ownerNames[idx])
                    .email(email)
                    .phone(String.format("09052%05d", 200 + idx))
                    .password(encodedPass)
                    .role(UserRole.OWNER)
                    .area(DN_AREAS[idx % DN_AREAS.length])
                    .approvalStatus("APPROVED")
                    .enabled(true)
                    .build()));
            createdOwners.add(owner);
        }

        String[] orgNames = {
                "BTC Giải Phủi Sông Hàn", "Liên Đoàn Bóng Đá Thanh Khê",
                "Hội Thao Doanh Nghiệp Đà Nẵng", "CLB Trọng Tài & Giải Đấu Miền Trung",
                "Ban Điều Hành Cup Sinh Viên ĐN", "Hội Bóng Đá Phong Trào Sơn Trà",
                "Liên Chiểu Football League"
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
     * Tạo thêm 20 cụm sân cực đa dạng tại đủ 7 quận/huyện Đà Nẵng.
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
                {"Sân Bóng Ngũ Hành Sơn Center", "Lê Văn Hiến, P. Khuê Mỹ, Quận Ngũ Hành Sơn", "3", "270000", "360000", "SAN_7,FUTSAL", "4.6"},
                {"Cụm Sân Mái Che Thuận Phước", "Lê Đức Thọ, P. Thuận Phước, Quận Hải Châu", "0", "290000", "390000", "SAN_5,FUTSAL", "4.7"},
                {"Sân Bóng Đá Công Viên 29/3", "Điện Biên Phủ, P. Chính Gián, Quận Thanh Khê", "1", "230000", "310000", "SAN_5,SAN_7", "4.5"},
                {"Cụm Sân Biển Phạm Văn Đồng", "Phạm Văn Đồng, P. An Hải Bắc, Quận Sơn Trà", "2", "320000", "430000", "SAN_7", "4.8"},
                {"Sân Vận Động Hòa Vang Mới", "Trung tâm hành chính Hòa Phong, Huyện Hòa Vang", "6", "350000", "460000", "SAN_11,SAN_7", "4.7"},
                {"Cụm Sân Đô Thị FPT City", "Võ Chí Công, P. Hòa Hải, Quận Ngũ Hành Sơn", "3", "310000", "420000", "SAN_5,SAN_7,FUTSAL", "4.9"},
                {"Sân Bóng Đá Bến Xe Trung Tâm", "Tôn Đức Thắng, P. Hòa An, Quận Cẩm Lệ", "5", "190000", "260000", "SAN_5,SAN_7", "4.4"},
                {"Cụm Sân Nam Ô Beach", "Nguyễn Lương Bằng, P. Hòa Hiệp Nam, Quận Liên Chiểu", "4", "180000", "250000", "SAN_5,SAN_7", "4.5"},
                {"Sân Futsal Sàn Gỗ Hải Châu", "30 Tháng 4, P. Hòa Cường Bắc, Quận Hải Châu", "0", "400000", "520000", "FUTSAL", "4.9"}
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
                    .latitude(DN_COORDS[areaIdx][0] + ((i % 5) * 0.0025))
                    .longitude(DN_COORDS[areaIdx][1] + ((i % 5) * 0.0025))
                    .avgPricePerHour(Integer.parseInt(d[3]))
                    .peakPricePerHour(Integer.parseInt(d[4]))
                    .rating(Double.parseDouble(d[6]))
                    .reviewCount(14 + i * 3)
                    .minDepositPercent(30)
                    .active(true)
                    .openTime("06:00")
                    .closeTime("23:00")
                    .slotDurationMinutes(120)
                    .pitchTypes(types)
                    .amenities(List.of("Đèn LED chống chói", "Bãi giữ xe", "Wifi", "Nước uống", "Phòng thay đồ"))
                    .imageUrl(images[i % images.length])
                    .description("Cụm sân đạt chuẩn tại " + DN_AREAS[areaIdx] + ", hỗ trợ đặt online VietQR và tổ chức giải.")
                    .build());
        }
        return pitchRepository.findAll();
    }

    /**
     * Tạo 40 đơn đặt sân đa dạng trạng thái FSM và ngày giờ tại Đà Nẵng.
     */
    private void seedExtraBookings(List<Pitch> pitches) {
        if (pitches.isEmpty()) return;
        String[] slots = {"16:00 - 17:30", "17:30 - 19:00", "19:00 - 20:30", "20:30 - 22:00"};
        String[] statuses = {"CONFIRMED", "PENDING_PAYMENT", "COMPLETED", "IN_PROGRESS", "CANCELLED"};
        String[] names = {
                "Nguyễn Văn Hùng", "Trần Quốc Bảo", "Lê Minh Khoa", "Phạm Hoàng Nam",
                "FC Sông Hàn", "Hải Châu United", "Sơn Trà FC", "Liên Chiểu Stars"
        };

        List<User> bookingUsers = userRepository.findAll().stream()
                .filter(u -> u.getRole() == UserRole.PLAYER && u.getPhone() != null && !u.getPhone().isBlank())
                .toList();

        for (int i = 0; i < 40; i++) {
            String code = String.format("TZ-SEED-%03d", i + 1);
            if (bookingRepository.findByCode(code).isPresent()) continue;

            Pitch pitch = pitches.get(i % pitches.size());
            String courtName = (pitch.getPitchTypes() != null && !pitch.getPitchTypes().isEmpty())
                    ? pitch.getPitchTypes().get(0) : "SAN_7";
            String status = statuses[i % statuses.length];
            int dayOffset = (i % 6) - 2;
            String dateStr = LocalDate.now().plusDays(dayOffset).toString();
            String slot = slots[(i / 2) % slots.length];
            int total = pitch.getAvgPricePerHour() != null ? pitch.getAvgPricePerHour() : 250000;
            int deposit = (int) Math.round(total * 0.3);
            User bUser = bookingUsers.isEmpty() ? null : bookingUsers.get(i % bookingUsers.size());

            bookingRepository.save(Booking.builder()
                    .code(code)
                    .pitchId(pitch.getId())
                    .courtName(courtName)
                    .courtType(courtName)
                    .bookingDate(dateStr)
                    .timeSlot(slot)
                    .customerName(bUser != null ? bUser.getFullName() : names[i % names.length])
                    .customerPhone(bUser != null ? bUser.getPhone() : String.format("09051%05d", 100 + (i % 52)))
                    .totalPrice(total)
                    .depositPaid("CANCELLED".equals(status) ? 0 : deposit)
                    .cashDue("COMPLETED".equals(status) ? 0 : (total - deposit))
                    .status(status)
                    .via(i % 3 == 0 ? "Tạo Tại Quầy" : "Đặt qua Website")
                    .paymentMethod(i % 3 == 0 ? "CASH_AT_PITCH" : "VIETQR")
                    .paymentStatus("PENDING_PAYMENT".equals(status) ? "PENDING" : "CONFIRMED")
                    .paymentNote("Đơn mẫu Đà Nẵng #" + (i + 1))
                    .build());
        }
    }

    /**
     * Tạo 24 tin cáp kèo (MATCH + SOS_GUEST) đa dạng trình độ & 7 quận/huyện Đà Nẵng.
     */
    private void seedExtraMatchmakingPosts() {
        List<User> seededPlayers = userRepository.findAll().stream()
                .filter(u -> u.getRole() == UserRole.PLAYER && u.getPhone() != null && !u.getPhone().isBlank())
                .toList();

        // Đồng bộ lại các bài Chợ Kèo cũ đang mang tên "Đội trưởng ..." hoặc ELO mặc định 1200
        if (!seededPlayers.isEmpty()) {
            List<MatchmakingPost> existingPosts = matchmakingPostRepository.findAll();
            int idx = 0;
            for (MatchmakingPost ep : existingPosts) {
                boolean hasGenericCaptain = ep.getCaptainName() != null && ep.getCaptainName().startsWith("Đội trưởng ");
                boolean defaultElo = ep.getEloRating() == null || ep.getEloRating() == 1200;
                if (hasGenericCaptain || defaultElo) {
                    User matched = null;
                    if (ep.getCaptainPhone() != null) {
                        String cleanPhone = ep.getCaptainPhone().replaceAll("\\s+", "");
                        matched = seededPlayers.stream()
                                .filter(u -> u.getPhone().replaceAll("\\s+", "").equals(cleanPhone))
                                .findFirst().orElse(null);
                    }
                    if (matched == null) {
                        matched = seededPlayers.get(idx % seededPlayers.size());
                        idx++;
                    }
                    if (hasGenericCaptain) {
                        ep.setCaptainName(matched.getFullName());
                        ep.setCaptainPhone(matched.getPhone());
                    }
                    if (defaultElo) {
                        ep.setEloRating(matched.getEloRating() != null ? matched.getEloRating() : (1050 + (idx * 115) % 850));
                    }
                    matchmakingPostRepository.save(ep);
                }
            }
        }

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
            User capUser = seededPlayers.isEmpty() ? null : seededPlayers.get(i % seededPlayers.size());
            String capName = capUser != null ? capUser.getFullName() : "Nguyễn Văn Minh";
            String capPhone = capUser != null ? capUser.getPhone() : String.format("09051%05d", 100 + i);
            String postTeam = (capUser != null && capUser.getCurrentClub() != null && !capUser.getCurrentClub().isBlank())
                    ? capUser.getCurrentClub()
                    : teams[i % teams.length];
            int postElo = capUser != null && capUser.getEloRating() != null ? capUser.getEloRating() : (990 + (i * 43) % 920);
            matchmakingPostRepository.save(MatchmakingPost.builder()
                    .teamName(postTeam)
                    .captainName(capName)
                    .captainPhone(capPhone)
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
                    .eloRating(postElo)
                    .note(isSos
                            ? "Thiếu người vị trí cần gấp tại " + DN_AREAS[i % DN_AREAS.length] + ", đá vui vẻ chia đều."
                            : "Tìm đối giao hữu cùng trình độ tại " + pitches[i % pitches.length] + ", ưu tiên fair-play.")
                    .status(i % 7 == 6 ? "MATCHED" : "OPEN")
                    .createdAt(LocalDateTime.now().minusHours(i + 1))
                    .build());
        }
    }

    /**
     * Tạo 12 giải đấu mới đa thể thức (4/6/8/16 đội, sân 5/7/11/Futsal) + kết quả trận đấu.
     */
    private void seedExtraTournamentsAndResults(List<Pitch> pitches) {
        String[][] tourDefs = {
                {"Giải Bóng Đá Cúp Mùa Đông Đà Nẵng 2026", "SAN_7", "KNOCKOUT", "ONGOING", "8", "15000000", "1200000"},
                {"Giải Futsal Sinh Viên Kiến Trúc Mở Rộng", "FUTSAL", "ROUND_ROBIN", "OPEN", "8", "10000000", "800000"},
                {"Cúp Tứ Hùng Doanh Nghiệp Hải Châu", "SAN_7", "ROUND_ROBIN", "COMPLETED", "4", "8000000", "1000000"},
                {"Giải Sân 5 Phong Trào Thanh Khê Cup", "SAN_5", "KNOCKOUT", "OPEN", "16", "20000000", "900000"},
                {"Giải Vô Địch Sân 11 Hòa Xuân League", "SAN_11", "ROUND_ROBIN", "ONGOING", "6", "30000000", "2500000"},
                {"Giải Giao Hữu Cộng Đồng Sơn Trà", "SAN_7", "KNOCKOUT", "COMPLETED", "8", "12000000", "1000000"},
                {"Cúp Futsal Đêm Đà Nẵng Series A", "FUTSAL", "KNOCKOUT", "OPEN", "8", "14000000", "1000000"},
                {"Giải Tứ Hùng Làng Đại Học Ngũ Hành Sơn", "SAN_5", "ROUND_ROBIN", "ONGOING", "4", "6000000", "600000"},
                {"Giải Bóng Đá Liên Chiểu Open 2026", "SAN_7", "GROUP_STAGE", "OPEN", "12", "22000000", "1500000"},
                {"Siêu Cúp Cẩm Lệ Champions", "SAN_7", "KNOCKOUT", "COMPLETED", "8", "16000000", "1200000"},
                {"Giải Sân 5 Văn Phòng FPT & IT Đà Nẵng", "SAN_5", "GROUP_STAGE", "OPEN", "12", "18000000", "1100000"},
                {"Cúp Hòa Vang Nông Thôn Mới", "SAN_11", "KNOCKOUT", "OPEN", "8", "15000000", "1000000"}
        };

        List<Tournament> existing = tournamentRepository.findAll();
        Set<String> existingTitles = new HashSet<>();
        User defaultOrganizer = userRepository.findByEmail("organizer@Turfzone.vn")
                .or(() -> userRepository.findByEmail("organizer@turfzone.vn"))
                .or(() -> userRepository.findByEmail("btc.danang@turfzone.vn"))
                .orElseGet(() -> userRepository.findAll().stream()
                        .filter(u -> u.getRole() == UserRole.ORGANIZER)
                        .findFirst()
                        .orElse(null));
        for (Tournament t : existing) {
            if (t.getTitle() != null) existingTitles.add(t.getTitle().trim().toLowerCase());
            // Backfill legacy sample tournaments with no organizer so the demo BTC owns them under strict RBAC
            if (defaultOrganizer != null
                    && t.getOrganizerId() == null
                    && (t.getOrganizerEmail() == null || t.getOrganizerEmail().isBlank())) {
                t.setOrganizerId(defaultOrganizer.getId());
                t.setOrganizerEmail(defaultOrganizer.getEmail());
                tournamentRepository.save(t);
            }
        }

        String[] teamPool = {
                "FC Sông Hàn", "Hải Châu United", "Sơn Trà FC", "Liên Chiểu Stars",
                "Ngũ Hành Sơn FC", "Cẩm Lệ Warriors", "Thanh Khê Young", "Hòa Vang Athletic",
                "FC Cầu Rồng", "FC Mỹ Khê", "FC Tiên Sơn", "FC Hòa Xuân",
                "FC Phù Đổng Hải Châu", "FC Bách Khoa Nam", "FC Đà Nẵng Warriors",
                "FC Thanh Khê Brothers", "FC Đà Nẵng Phủi"
        };
        List<User> allPlayers = userRepository.findAll().stream()
                .filter(u -> u.getRole() == UserRole.PLAYER)
                .toList();

        for (int i = 0; i < tourDefs.length; i++) {
            String[] d = tourDefs[i];
            if (existingTitles.contains(d[0].toLowerCase())) continue;

            int totalTeams = Integer.parseInt(d[4]);
            List<TournamentTeamEntry> teams = new ArrayList<>();
            int regCount = "OPEN".equals(d[3]) ? Math.max(4, totalTeams - 2) : totalTeams;
            for (int k = 0; k < regCount; k++) {
                String tName = teamPool[(i * 3 + k) % teamPool.length];
                User clubCap = allPlayers.stream()
                        .filter(u -> u.getCurrentClub() != null && u.getCurrentClub().equalsIgnoreCase(tName))
                        .findFirst()
                        .orElse(allPlayers.isEmpty() ? null : allPlayers.get((i + k) % allPlayers.size()));
                teams.add(TournamentTeamEntry.builder()
                        .teamName(tName)
                        .captainName(clubCap != null ? clubCap.getFullName() : "Nguyễn Văn Minh")
                        .captainEmail(clubCap != null ? clubCap.getEmail() : String.format("player.seed%02d@turfzone.vn", (k % 52) + 1))
                        .captainPhone(clubCap != null && clubCap.getPhone() != null ? clubCap.getPhone() : String.format("09051%05d", 100 + k))
                        .memberCount(10 + (k % 5))
                        .registrationStatus("CONFIRMED")
                        .simulated(false)
                        .build());
            }

            Pitch host = pitches.isEmpty() ? null : pitches.get(i % pitches.size());
            Tournament saved = tournamentRepository.save(Tournament.builder()
                    .title(d[0])
                    .description("Giải đấu phong trào tại Đà Nẵng do cộng đồng TurfZone phối hợp tổ chức.")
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
                    .organizerId(defaultOrganizer != null ? defaultOrganizer.getId() : null)
                    .organizerEmail(defaultOrganizer != null ? defaultOrganizer.getEmail() : null)
                    .teams(teams)
                    .build());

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

    /**
     * Tự động khởi tạo dữ liệu mẫu Kho vật tư & Canteen (8 mặt hàng đủ 3 nhóm)
     * cho mọi cụm sân chưa có mặt hàng nào. Idempotent — không bao giờ ghi đè dữ liệu thật.
     */
    private void seedExtraCanteenItems(List<Pitch> pitches) {
        if (pitches == null || pitches.isEmpty()) return;
        // Fallback owner if a legacy pitch has ownerId == null
        Long fallbackOwnerId = userRepository.findByEmail("owner@Turfzone.vn")
                .or(() -> userRepository.findByEmail("owner@turfzone.vn"))
                .map(User::getId)
                .orElse(null);

        // {name, unit, price, stock, soldToday}
        Object[][] templates = {
                {"Nước điện giải Revive chanh muối 500ml", "chai", 15000, 48, 12},
                {"Nước suối Dasani 500ml", "chai", 10000, 60, 18},
                {"Nước tăng lực Redbull Thái 250ml", "lon", 20000, 4, 9},
                {"Bóng đá Động Lực số 5", "quả", 35000, 8, 2},
                {"Bộ áo bib phân đội (7 áo)", "bộ", 30000, 6, 3},
                {"Thuê giày đinh TF", "đôi", 40000, 3, 1},
                {"Lưới khung thành sân 7", "cái", 650000, 4, 0},
                {"Bao hạt cao su bảo trì sân (25kg)", "bao", 220000, 14, 0}
        };

        LocalDateTime now = LocalDateTime.now();
        for (Pitch p : pitches) {
            if (p == null || p.getId() == null) continue;
            if (!canteenItemRepository.findByPitchIdOrderByNameAsc(p.getId()).isEmpty()) continue;
            Long ownerId = p.getOwnerId() != null ? p.getOwnerId() : fallbackOwnerId;
            if (ownerId == null) continue;

            for (Object[] tpl : templates) {
                canteenItemRepository.save(CanteenItem.builder()
                        .pitchId(p.getId())
                        .ownerId(ownerId)
                        .name((String) tpl[0])
                        .unit((String) tpl[1])
                        .price((Integer) tpl[2])
                        .stock((Integer) tpl[3])
                        .soldToday((Integer) tpl[4])
                        .soldDate(now)
                        .build());
            }
        }
    }
}
