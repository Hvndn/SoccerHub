package com.turfzone.service;

import com.turfzone.model.User;
import com.turfzone.model.UserRole;
import com.turfzone.repository.UserRepository;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier;
import com.google.api.client.http.javanet.NetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.Collections;

/**
 * Xác thực Google ID token (Sign in with Google).
 *
 * <p>Khách hàng gửi ID token từ Google Identity Services; backend kiểm tra chữ ký
 * với public key của Google, lấy email + tên + ảnh, sau đó tạo/tìm tài khoản
 * Turfzone và cấp JWT của riêng mình (giữ nguyên cơ chế auth hiện tại).</p>
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class GoogleAuthService {

    private final UserRepository userRepository;

    @Value("${google.client-id:}")
    private String clientId;

    /** Có bật đăng nhập Google không (cần GOOGLE_CLIENT_ID). */
    public boolean isEnabled() {
        return clientId != null && !clientId.isBlank();
    }

    /**
     * Xác minh ID token Google và trả về payload đã kiểm tra.
     * @throws IllegalArgumentException nếu token không hợp lệ
     */
    public GoogleIdToken.Payload verify(String idToken) {
        if (!isEnabled()) {
            throw new IllegalArgumentException("Đăng nhập Google chưa được cấu hình (thiếu GOOGLE_CLIENT_ID).");
        }
        if (idToken == null || idToken.isBlank()) {
            throw new IllegalArgumentException("Thiếu ID token Google.");
        }
        try {
            GoogleIdTokenVerifier verifier = new GoogleIdTokenVerifier.Builder(
                    new NetHttpTransport(), GsonFactory.getDefaultInstance())
                    .setAudience(Collections.singletonList(clientId))
                    .build();
            GoogleIdToken token = verifier.verify(idToken);
            if (token == null) {
                throw new IllegalArgumentException("ID token Google không hợp lệ hoặc đã hết hạn.");
            }
            GoogleIdToken.Payload payload = token.getPayload();
            if (!Boolean.TRUE.equals(payload.getEmailVerified())) {
                throw new IllegalArgumentException("Email Google chưa được xác minh.");
            }
            return payload;
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            log.warn("[GoogleAuth] Lỗi xác minh ID token: {}", e.getMessage());
            throw new IllegalArgumentException("Không xác minh được ID token Google.");
        }
    }

    /**
     * Đăng nhập/đăng ký bằng Google.
     * - Nếu email đã có tài khoản → trả về user đó (role giữ nguyên)
     * - Nếu chưa có → tạo tài khoản mới với role PLAYER, password ngẫu nhiên
     */
    public User findOrCreateUser(GoogleIdToken.Payload payload) {
        return findOrCreateUser(payload, null);
    }

    public User findOrCreateUser(GoogleIdToken.Payload payload, String requestedRole) {
        return findOrCreateUser(payload, requestedRole, "login");
    }

    /**
     * Đăng nhập/đăng ký bằng Google kèm kiểm tra chế độ (login / register) và vai trò lựa chọn.
     * - Nếu mode = "register" và email đã tồn tại -> báo rõ tài khoản đã có và đang mang role nào.
     * - Nếu mode = "login" và email đã tồn tại -> trả về user hiện có (giữ nguyên role).
     * - Nếu chưa có -> tạo tài khoản mới với role hợp lệ (PLAYER / OWNER / ORGANIZER).
     */
    public User findOrCreateUser(GoogleIdToken.Payload payload, String requestedRole, String mode) {
        String email = payload.getEmail();
        if (email == null || email.isBlank()) {
            throw new IllegalArgumentException("Google không trả về email.");
        }
        String emailLower = email.trim().toLowerCase();

        User existing = userRepository.findByEmail(emailLower).orElse(null);
        if (existing != null) {
            if (Boolean.FALSE.equals(existing.getEnabled())) {
                throw new IllegalArgumentException("Tài khoản đã bị quản trị viên khóa.");
            }
            if ("register".equalsIgnoreCase(mode)) {
                String roleLabel = switch (existing.getRole()) {
                    case OWNER -> "Chủ Sân";
                    case ORGANIZER -> "Ban Tổ Chức";
                    case ADMIN -> "Quản Trị Viên";
                    default -> "Cầu Thủ";
                };
                throw new IllegalArgumentException(
                        "Email " + emailLower + " đã có tài khoản với vai trò " + roleLabel
                                + ". Vui lòng chuyển sang tab Đăng nhập để tiếp tục."
                );
            }
            return existing;
        }

        UserRole targetRole = UserRole.PLAYER;
        if (requestedRole != null && !requestedRole.isBlank()) {
            String normalized = requestedRole.trim().toUpperCase();
            if ("OWNER".equals(normalized)) targetRole = UserRole.OWNER;
            else if ("ORGANIZER".equals(normalized)) targetRole = UserRole.ORGANIZER;
        }

        // Tạo mới
        String name = payload.get("name") != null
                ? String.valueOf(payload.get("name")).trim()
                : emailLower;
        String picture = payload.get("picture") != null ? String.valueOf(payload.get("picture")) : null;

        // Password ngẫu nhiên — user đăng nhập Google không dùng password thường
        String randomPass = java.util.UUID.randomUUID().toString() + java.util.UUID.randomUUID();

        // OWNER & ORGANIZER đăng ký mới qua Google đều phải ở PENDING_APPROVAL chờ Admin xét duyệt.
        boolean needsApproval = (targetRole == UserRole.OWNER || targetRole == UserRole.ORGANIZER);
        String approvalStatus = needsApproval ? "PENDING_APPROVAL" : "APPROVED";

        User user = User.builder()
                .fullName(name.isEmpty() ? emailLower : name)
                .email(emailLower)
                .password(new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().encode(randomPass))
                .phone(null)
                .role(targetRole)
                .position(targetRole == UserRole.ORGANIZER ? "Ban Tổ Chức" : targetRole == UserRole.OWNER ? "Chủ Cụm Sân" : null)
                .area(null)
                .favoriteSport("football")
                .level(targetRole == UserRole.PLAYER ? "Nghiệp dư" : targetRole == UserRole.ORGANIZER ? "Ban tổ chức" : null)
                .profileCompleted(false)
                .approvalStatus(approvalStatus)
                .avatar(picture != null ? picture : name.substring(0, Math.min(2, name.length())).toUpperCase())
                .enabled(true)
                .build();
        userRepository.save(user);
        log.info("[GoogleAuth] Tao tai khoan moi tu Google: {} (role={}, approval={})", emailLower, targetRole, approvalStatus);
        return user;
    }
}