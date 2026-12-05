package com.turfzone.controller;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import jakarta.servlet.http.HttpServletRequest;
import com.turfzone.dto.AuthResponse;
import com.turfzone.dto.LoginRequest;
import com.turfzone.dto.RegisterRequest;
import com.turfzone.dto.UpdateProfileRequest;
import com.turfzone.dto.UserDto;
import com.turfzone.model.User;
import com.turfzone.repository.UserRepository;
import com.turfzone.service.AuthService;
import com.turfzone.service.EmailService;
import com.turfzone.service.GoogleAuthService;
import com.turfzone.security.JwtTokenProvider;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private final GoogleAuthService googleAuthService;
    private final JwtTokenProvider tokenProvider;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final EmailService emailService;
    private static final SecureRandom OTP_RANDOM = new SecureRandom();

    // ---- Chống brute-force đăng nhập ----
    // Đếm số lần đăng nhập SAI theo (email + IP) trong cửa sổ 5 phút.
    // Quá 5 lần -> trả 429 để kẻ xấu không thể dò mật khẩu bằng vũ lực.
    private static final int MAX_LOGIN_FAILS = 5;
    private static final long LOGIN_WINDOW_MS = 5 * 60 * 1000L;
    private final Map<String, int[]> loginFails = new ConcurrentHashMap<>();
    private final Map<String, Long> loginFailAt = new ConcurrentHashMap<>();

    private String loginAttemptKey(LoginRequest request, HttpServletRequest httpReq) {
        String email = request.getEmail() == null ? "" : request.getEmail().trim().toLowerCase();
        String ip = "";
        if (httpReq != null) {
            String fwd = httpReq.getHeader("X-Forwarded-For");
            ip = (fwd != null && !fwd.isBlank()) ? fwd.split(",")[0].trim() : httpReq.getRemoteAddr();
        }
        return email + "|" + ip;
    }

    private boolean isLoginBlocked(String key) {
        Long at = loginFailAt.get(key);
        if (at == null) return false;
        if (System.currentTimeMillis() - at > LOGIN_WINDOW_MS) {
            loginFails.remove(key);
            loginFailAt.remove(key);
            return false;
        }
        int[] counter = loginFails.get(key);
        return counter != null && counter[0] >= MAX_LOGIN_FAILS;
    }

    private void recordLoginFail(String key) {
        long now = System.currentTimeMillis();
        Long at = loginFailAt.get(key);
        if (at == null || now - at > LOGIN_WINDOW_MS) {
            loginFailAt.put(key, now);
            loginFails.put(key, new int[] { 1 });
            return;
        }
        loginFails.computeIfAbsent(key, k -> new int[] { 0 })[0]++;
    }

    private void clearLoginFails(String key) {
        loginFails.remove(key);
        loginFailAt.remove(key);
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RegisterRequest request) {
        try {
            AuthResponse response = authService.register(request);
            return ResponseEntity.status(HttpStatus.CREATED).body(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("message", "Đã xảy ra lỗi hệ thống: " + e.getMessage()));
        }
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest request, HttpServletRequest httpReq) {
        String attemptKey = loginAttemptKey(request, httpReq);
        try {
            AuthResponse response = authService.login(request);
            clearLoginFails(attemptKey);
            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException e) {
            recordLoginFail(attemptKey);
            if (isLoginBlocked(attemptKey)) {
                // Đã sai quá nhiều lần -> chặn, nhưng vẫn trả cùng một thông báo chung
                // để không tiết lộ thông tin (người dùng thật gõ đúng vẫn vào được ở nhánh try).
                return ResponseEntity.status(429).body(Map.of(
                        "message", "Bạn đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 5 phút."
                ));
            }
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("message", "Đã xảy ra lỗi hệ thống: " + e.getMessage()));
        }
    }

    @PostMapping("/google")
    public ResponseEntity<?> googleLogin(@RequestBody Map<String, String> body) {
        try {
            String idToken = body.get("idToken");
            if (idToken == null || idToken.isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("message", "Thiếu ID token Google."));
            }
            com.google.api.client.googleapis.auth.oauth2.GoogleIdToken.Payload payload =
                    googleAuthService.verify(idToken);
            com.turfzone.model.User user = googleAuthService.findOrCreateUser(payload);

            String token = tokenProvider.generateToken(user.getEmail(), user.getRole().name());
            com.turfzone.dto.UserDto userDto = authService.mapToDto(user);

            return ResponseEntity.ok(Map.of(
                    "token", token,
                    "user", userDto,
                    "message", "Đăng nhập Google thành công! Chào mừng " + user.getFullName()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("message", "Đã xảy ra lỗi hệ thống: " + e.getMessage()));
        }
    }

    @GetMapping("/me")
    public ResponseEntity<?> me(@AuthenticationPrincipal User currentUser) {
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."));
        }
        UserDto userDto = authService.mapToDto(currentUser);
        return ResponseEntity.ok(userDto);
    }

    @PutMapping("/me")
    public ResponseEntity<?> updateProfile(@AuthenticationPrincipal User currentUser, @RequestBody UpdateProfileRequest request) {
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."));
        }
        try {
            UserDto updatedUser = authService.updateUserProfile(currentUser, request);
            return ResponseEntity.ok(updatedUser);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("message", "Đã xảy ra lỗi hệ thống: " + e.getMessage()));
        }
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<?> forgotPassword(@RequestBody Map<String, String> body) {
        String email = body != null && body.get("email") != null ? body.get("email").trim().toLowerCase() : "";
        if (email.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng nhập email tài khoản."));
        }
        User user = userRepository.findByEmail(email).orElse(null);
        if (user == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Không tìm thấy tài khoản nào gắn với email này."));
        }

        String otp = String.valueOf(100000 + OTP_RANDOM.nextInt(900000));
        user.setResetOtpCode(otp);
        user.setResetOtpExpiresAt(LocalDateTime.now().plusMinutes(10));
        userRepository.save(user);

        String html = "<div style='font-family:Arial,sans-serif;line-height:1.6'>"
                + "<h3>Khôi phục mật khẩu Turfzone</h3>"
                + "<p>Xin chào <strong>" + (user.getFullName() != null ? user.getFullName() : email) + "</strong>,</p>"
                + "<p>Mã xác thực OTP đặt lại mật khẩu của bạn là:</p>"
                + "<p style='font-size:24px;font-weight:bold;letter-spacing:4px;color:#0369a1'>" + otp + "</p>"
                + "<p>Mã có hiệu lực trong <strong>10 phút</strong>. Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>"
                + "</div>";
        boolean emailSent = emailService.sendHtmlDirect(email, "[Turfzone] Mã OTP đặt lại mật khẩu", html);

        if (emailSent) {
            return ResponseEntity.ok(Map.of(
                    "message", "Đã gửi mã OTP 6 số đến email " + email + " (có hiệu lực 10 phút).",
                    "emailSent", true
            ));
        }
        return ResponseEntity.ok(Map.of(
                "message", "Hệ thống chưa bật gửi Email SMTP. Bạn có thể dùng mã OTP bên dưới để kiểm thử đặt lại mật khẩu.",
                "emailSent", false,
                "devOtp", otp
        ));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<?> resetPassword(@RequestBody Map<String, String> body) {
        String email = body != null && body.get("email") != null ? body.get("email").trim().toLowerCase() : "";
        String otp = body != null && body.get("otp") != null ? body.get("otp").trim() : "";
        String newPassword = body != null && body.get("newPassword") != null ? body.get("newPassword") : "";

        if (email.isEmpty() || otp.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng nhập đầy đủ email và mã OTP."));
        }
        if (newPassword.length() < 6) {
            return ResponseEntity.badRequest().body(Map.of("message", "Mật khẩu mới phải có ít nhất 6 ký tự."));
        }
        User user = userRepository.findByEmail(email).orElse(null);
        if (user == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Không tìm thấy tài khoản với email này."));
        }
        if (user.getResetOtpCode() == null || !user.getResetOtpCode().equals(otp)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Mã OTP không chính xác."));
        }
        if (user.getResetOtpExpiresAt() == null || user.getResetOtpExpiresAt().isBefore(LocalDateTime.now())) {
            return ResponseEntity.badRequest().body(Map.of("message", "Mã OTP đã hết hạn. Vui lòng gửi lại mã mới."));
        }

        user.setPassword(passwordEncoder.encode(newPassword));
        user.setResetOtpCode(null);
        user.setResetOtpExpiresAt(null);
        userRepository.save(user);

        return ResponseEntity.ok(Map.of("message", "Đặt lại mật khẩu thành công! Vui lòng đăng nhập bằng mật khẩu mới."));
    }
}
