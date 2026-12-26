package com.turfzone.service;

import com.turfzone.dto.*;
import com.turfzone.model.Pitch;
import com.turfzone.model.User;
import com.turfzone.model.UserRole;
import com.turfzone.repository.PitchRepository;
import com.turfzone.repository.UserRepository;
import com.turfzone.security.JwtTokenProvider;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final PitchRepository pitchRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider tokenProvider;

    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,6}$");
    private static final Pattern PHONE_PATTERN = Pattern.compile("^(0|\\+84)[0-9]{8,10}$|^[0-9]{9,11}$");

    public AuthResponse register(RegisterRequest req) {
        if (req.getFullName() == null || req.getFullName().trim().isEmpty()) {
            throw new IllegalArgumentException("Vui lòng nhập Họ và Tên đầy đủ.");
        }

        String rawIdentifier = req.getEmail() != null && !req.getEmail().trim().isEmpty() 
                ? req.getEmail().trim() 
                : (req.getPhone() != null ? req.getPhone().trim() : "");

        if (rawIdentifier.isEmpty()) {
            throw new IllegalArgumentException("Vui lòng nhập Email hoặc Số điện thoại.");
        }

        boolean isEmail = EMAIL_PATTERN.matcher(rawIdentifier).matches();
        boolean isPhone = PHONE_PATTERN.matcher(rawIdentifier.replaceAll("\\s+", "")).matches();

        if (!isEmail && !isPhone) {
            throw new IllegalArgumentException("Định dạng không hợp lệ. Vui lòng nhập Email (ví dụ: name@domain.com) hoặc Số điện thoại (ví dụ: 0914578037).");
        }

        String email;
        String phone;

        if (isEmail) {
            email = rawIdentifier.toLowerCase();
            phone = req.getPhone() != null ? req.getPhone().trim() : null;
            if (userRepository.existsByEmail(email)) {
                throw new IllegalArgumentException("Email '" + email + "' đã tồn tại trong hệ thống. Vui lòng chuyển sang tab Đăng Nhập.");
            }
        } else {
            phone = rawIdentifier.replaceAll("\\s+", "");
            if (userRepository.existsByPhone(phone)) {
                throw new IllegalArgumentException("Số điện thoại '" + phone + "' đã được đăng ký. Vui lòng chuyển sang tab Đăng Nhập.");
            }
            email = req.getEmail() != null && EMAIL_PATTERN.matcher(req.getEmail().trim()).matches()
                    ? req.getEmail().trim().toLowerCase()
                    : phone + "@phone.Turfzone.vn";
            if (userRepository.existsByEmail(email)) {
                throw new IllegalArgumentException("Tài khoản với số điện thoại này đã tồn tại trong hệ thống. Vui lòng chuyển sang tab Đăng Nhập.");
            }
        }

        if (req.getPassword() == null || req.getPassword().length() < 6) {
            throw new IllegalArgumentException("Mật khẩu quá ngắn. Mật khẩu phải có ít nhất 6 ký tự.");
        }

        UserRole requested = req.getRole() != null ? req.getRole() : UserRole.PLAYER;
        // KHÔNG BAO GIỜ cho phép tự đăng ký role ADMIN (leo thang đặc quyền).
        // Cả OWNER (Chủ Sân) lẫn ORGANIZER (Ban Tổ Chức) khi đăng ký mới đều vào
        // PENDING_APPROVAL chờ Quản trị viên xét duyệt trước khi cấp quyền chính thức.
        UserRole role = UserRole.PLAYER;
        String approvalStatus = "APPROVED";
        if (requested == UserRole.OWNER) {
            role = UserRole.OWNER;
            approvalStatus = "PENDING_APPROVAL";
        } else if (requested == UserRole.ORGANIZER) {
            role = UserRole.ORGANIZER;
            approvalStatus = "PENDING_APPROVAL";
            if (phone == null || !phone.replaceAll("[\\s.-]", "").matches("^(0[35789])[0-9]{8}$")) {
                throw new IllegalArgumentException("Đăng ký tài khoản Ban Tổ Chức (BTC) bắt buộc có số điện thoại Việt Nam hợp lệ (10 số).");
            }
        }

        String position = req.getPosition() != null ? req.getPosition() : 
                (role == UserRole.PLAYER ? "Cầu Thủ Pro" : role == UserRole.OWNER ? "Chủ Cụm Sân" : "Ban Tổ Chức");

        User user = User.builder()
                .fullName(req.getFullName().trim())
                .email(email)
                .password(passwordEncoder.encode(req.getPassword()))
                .phone(phone)
                .role(role)
                .position(position)
                .area(req.getArea() != null ? req.getArea() : null)
                .favoriteSport(req.getFavoriteSport() != null ? req.getFavoriteSport() : "football")
                .level(req.getLevel() != null ? req.getLevel() : (role == UserRole.ORGANIZER ? "Ban tổ chức" : "Nghiệp dư"))
                .avatar(getInitials(req.getFullName()))
                // Tài khoản mới cần hoàn tất hồ sơ / chờ duyệt nếu là OWNER hoặc ORGANIZER.
                .profileCompleted(false)
                .approvalStatus(approvalStatus)
                .build();

        userRepository.save(user);

        String token = tokenProvider.generateToken(user.getEmail(), user.getRole().name());

        String successMsg = role == UserRole.ORGANIZER
                ? "Đăng ký tài khoản Ban Tổ Chức (BTC) thành công! Hồ sơ đang chờ Quản trị viên xét duyệt."
                : role == UserRole.OWNER
                ? "Đăng ký tài khoản Chủ Sân thành công! Hồ sơ đang chờ Quản trị viên xét duyệt."
                : "Đăng ký tài khoản Turfzone cho '" + user.getFullName() + "' thành công!";

        return AuthResponse.builder()
                .token(token)
                .user(mapToDto(user))
                .message(successMsg)
                .build();
    }

    public AuthResponse login(LoginRequest req) {
        if (req.getEmail() == null || req.getEmail().trim().isEmpty()) {
            throw new IllegalArgumentException("Vui lòng nhập Email hoặc Số điện thoại.");
        }

        if (req.getPassword() == null || req.getPassword().trim().isEmpty()) {
            throw new IllegalArgumentException("Vui lòng nhập Mật khẩu.");
        }

        String input = req.getEmail().trim();
        String cleanedInput = input.toLowerCase();

        Optional<User> userOpt = userRepository.findByEmail(cleanedInput)
                .or(() -> userRepository.findByPhone(input))
                .or(() -> userRepository.findByEmail(input + "@phone.Turfzone.vn"));

        if (userOpt.isEmpty()) {
            // Trả CHUNG một thông báo cho cả "chưa đăng ký" lẫn "sai mật khẩu" —
            // phân biệt hai trường hợp giúp kẻ xấu dò email nào đã có tài khoản.
            throw new IllegalArgumentException("Email hoặc số điện thoại không đúng, hoặc mật khẩu chưa chính xác.");
        }

        User user = userOpt.get();

        if (Boolean.FALSE.equals(user.getEnabled())) {
            throw new IllegalArgumentException("Tài khoản đã bị quản trị viên khóa. Vui lòng liên hệ BTC để được hỗ trợ.");
        }

        if (!passwordEncoder.matches(req.getPassword(), user.getPassword())) {
            throw new IllegalArgumentException("Email hoặc số điện thoại không đúng, hoặc mật khẩu chưa chính xác.");
        }

        String token = tokenProvider.generateToken(user.getEmail(), user.getRole().name());

        return AuthResponse.builder()
                .token(token)
                .user(mapToDto(user))
                .message("Đăng nhập thành công! Chào mừng " + user.getFullName())
                .build();
    }

    public UserDto getCurrentUser(String email) {
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new IllegalArgumentException("Không tìm thấy thông tin người dùng cho email: " + email));
        return mapToDto(user);
    }

    public UserDto updateUserProfile(User currentUser, UpdateProfileRequest req) {
        if (currentUser == null) {
            throw new IllegalArgumentException("Vui lòng đăng nhập để cập nhật hồ sơ.");
        }

        User user = userRepository.findById(currentUser.getId())
                .orElseThrow(() -> new IllegalArgumentException("Người dùng không tồn tại."));

        String previousFullName = user.getFullName();

        // Đổi email = đổi luôn "tên đăng nhập" (JWT đặt subject = email), nên phải
        // kiểm tra định dạng + chống trùng trước khi ghi, và cấp lại token ở cuối.
        boolean emailChanging = false;
        if (req.getEmail() != null && !req.getEmail().trim().isEmpty()) {
            String newEmail = req.getEmail().trim();
            if (!newEmail.equalsIgnoreCase(user.getEmail())) {
                if (!EMAIL_PATTERN.matcher(newEmail).matches()) {
                    throw new IllegalArgumentException("Email không hợp lệ. Ví dụ hợp lệ: tenban@gmail.com");
                }
                userRepository.findByEmail(newEmail).ifPresent(other -> {
                    if (!other.getId().equals(user.getId())) {
                        throw new IllegalArgumentException("Email " + newEmail + " đã được dùng cho một tài khoản khác.");
                    }
                });
                user.setEmail(newEmail);
                emailChanging = true;
            }
        }

        if (req.getFullName() != null && !req.getFullName().trim().isEmpty()) {
            user.setFullName(req.getFullName().trim());
        }
        if (req.getPhone() != null) {
            user.setPhone(req.getPhone().trim());
        }
        if (req.getPosition() != null) {
            user.setPosition(req.getPosition().trim());
        }
        if (req.getArea() != null) {
        // Client danh dau "da hoan tat khoi tao ho so" (chi cho phep TRUE, khong cho false).
        if (Boolean.TRUE.equals(req.getProfileCompleted())) {
            user.setProfileCompleted(true);
        }
            user.setArea(req.getArea().trim());
        }
        if (req.getFavoriteSport() != null) {
            user.setFavoriteSport(req.getFavoriteSport().trim());
        }
        if (req.getLevel() != null) {
            user.setLevel(req.getLevel().trim());
        }
        if (req.getAvatar() != null && !req.getAvatar().trim().isEmpty()) {
            user.setAvatar(req.getAvatar().trim());
        }
        // Chỉ số hồ sơ cầu thủ (null = không sửa, chuỗi rỗng = xóa để trống)
        if (req.getDominantFoot() != null) user.setDominantFoot(req.getDominantFoot().trim());
        if (req.getJerseyNumber() != null) user.setJerseyNumber(req.getJerseyNumber().trim());
        if (req.getHeight() != null) user.setHeight(req.getHeight().trim());
        if (req.getWeight() != null) user.setWeight(req.getWeight().trim());
        if (req.getPreferredTime() != null) user.setPreferredTime(req.getPreferredTime().trim());
        if (req.getCurrentClub() != null) user.setCurrentClub(req.getCurrentClub().trim());
        if (req.getEloRating() != null) {
            int clampedElo = Math.max(800, Math.min(2500, req.getEloRating()));
            user.setEloRating(clampedElo);
        }

        userRepository.save(user);

        // Đồng bộ tên chủ sân lên toàn bộ cụm sân họ đang sở hữu.
        // Giao diện không có chỗ sửa riêng "tên chủ sân" của từng cụm sân, nên tên
        // hiển thị công khai phải bám theo hồ sơ cá nhân — trước đây đổi tên xong
        // các cụm sân vẫn hiển thị tên cũ đã chụp lại lúc tạo sân.
        boolean ownerRenamed = user.getRole() == UserRole.OWNER
                && user.getFullName() != null
                && !user.getFullName().equals(previousFullName);
        if (ownerRenamed) {
            List<Pitch> ownedPitches = pitchRepository.findByOwnerId(user.getId());
            if (!ownedPitches.isEmpty()) {
                ownedPitches.forEach(p -> p.setOwnerName(user.getFullName()));
                pitchRepository.saveAll(ownedPitches);
            }
        }

        UserDto dto = mapToDto(user);
        if (emailChanging) {
            // Token cũ gắn với email cũ nên vô hiệu ngay sau khi đổi email;
            // trả token mới trong cùng response để client thay thế, không phải đăng nhập lại.
            dto.setToken(tokenProvider.generateToken(user.getEmail(), user.getRole().name()));
        }
        return dto;
    }

    public UserDto mapToDto(User user) {
        return UserDto.builder()
                .id(user.getId())
                .fullName(user.getFullName())
                .email(user.getEmail())
                .phone(user.getPhone())
                .role(user.getRole())
                .position(user.getPosition())
                .area(user.getArea())
                .favoriteSport(user.getFavoriteSport())
                .level(user.getLevel())
                .avatar(user.getAvatar() != null ? user.getAvatar() : getInitials(user.getFullName()))
                .dominantFoot(user.getDominantFoot())
                .jerseyNumber(user.getJerseyNumber())
                .height(user.getHeight())
                .weight(user.getWeight())
                .preferredTime(user.getPreferredTime())
                .currentClub(user.getCurrentClub())
                .isClubRep(user.getIsClubRep() != null && user.getIsClubRep())
                .profileCompleted(user.getProfileCompleted())
                .approvalStatus(user.getApprovalStatus() != null ? user.getApprovalStatus() : "APPROVED")
                .approvalReason(user.getApprovalReason())
                .eloRating(user.getEloRating() != null ? user.getEloRating() : 1200)
                .build();
    }

    private String getInitials(String name) {
        if (name == null || name.isBlank()) return "SH";
        String[] parts = name.trim().split("\\s+");
        if (parts.length == 1) return parts[0].substring(0, Math.min(2, parts[0].length())).toUpperCase();
        return (parts[0].substring(0, 1) + parts[parts.length - 1].substring(0, 1)).toUpperCase();
    }
}
