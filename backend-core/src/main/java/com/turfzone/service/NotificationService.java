package com.turfzone.service;

import com.turfzone.model.Notification;
import com.turfzone.model.User;
import com.turfzone.repository.NotificationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.stream.Collectors;

/** Gửi + đọc thông báo hệ thống. Lọc theo vai trò và email đăng nhập. */
@Service
@RequiredArgsConstructor
public class NotificationService {

    private final NotificationRepository notificationRepository;

    public void notify(String targetRole, String title, String message, String type, String link) {
        notify(targetRole, null, title, message, type, link);
    }

    public void notify(String targetRole, String targetEmail, String title, String message, String type, String link) {
        try {
            String cleanEmail = (targetEmail != null && !targetEmail.isBlank())
                    ? targetEmail.trim().toLowerCase()
                    : null;
            notificationRepository.save(Notification.builder()
                    .targetRole(targetRole != null ? targetRole : "ALL")
                    .targetEmail(cleanEmail)
                    .title(title)
                    .message(message)
                    .type(type != null ? type : "SYSTEM")
                    .link(link)
                    .build());
        } catch (Exception e) {
            // Thông báo không được làm gãy nghiệp vụ chính
        }
    }

    /** Thông báo dành cho user đang đăng nhập: gửi cả nhóm role (hỗ trợ đa role phân tách dấu phẩy) + ALL + đích danh. */
    public List<Notification> mine(User me) {
        String role = me.getRole() != null ? me.getRole().name().toUpperCase() : "PLAYER";
        String email = me.getEmail() != null ? me.getEmail().toLowerCase() : "";
        return notificationRepository.findTop50ByOrderByIdDesc().stream()
                // CÓ đích danh email -> CHỈ người đó thấy
                .filter(n -> {
                    String target = n.getTargetEmail();
                    if (target != null && !target.isBlank()) {
                        return target.equalsIgnoreCase(email);
                    }
                    String targetRole = n.getTargetRole() != null ? n.getTargetRole().trim().toUpperCase() : "ALL";
                    if ("ALL".equals(targetRole)) {
                        // Thông báo tìm kèo / SOS chỉ hiện cho Cầu thủ, tránh làm phiền Chủ sân / BTC
                        String nType = n.getType() != null ? n.getType().toUpperCase() : "";
                        if (("ORGANIZER".equals(role) || "OWNER".equals(role))
                                && (nType.contains("MATCH_INVITE") || nType.contains("SOS"))) {
                            return false;
                        }
                        return true;
                    }
                    for (String r : targetRole.split(",")) {
                        if (role.equals(r.trim())) return true;
                    }
                    return false;
                })
                .limit(25)
                .collect(Collectors.toList());
    }
}
