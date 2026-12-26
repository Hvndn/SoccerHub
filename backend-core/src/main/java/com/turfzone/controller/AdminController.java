package com.turfzone.controller;

import com.turfzone.util.RevenueUtil;
import com.turfzone.model.User;
import com.turfzone.model.UserRole;
import com.turfzone.repository.BookingRepository;
import com.turfzone.repository.GoalEventRepository;
import com.turfzone.repository.MatchResultRepository;
import com.turfzone.repository.MatchmakingPostRepository;
import com.turfzone.repository.PitchRepository;
import com.turfzone.repository.TournamentRepository;
import com.turfzone.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.*;

/**
 * API Quản trị hệ thống (Super Admin) — yêu cầu role ADMIN.
 * Tách riêng khỏi OwnerAdminController (dành cho Chủ sân).
 */
@RestController
@RequestMapping("/api/v1/admin")
@RequiredArgsConstructor
@Slf4j
@PreAuthorize("hasRole('ADMIN')")
public class AdminController {

    private final UserRepository userRepository;
    private final PitchRepository pitchRepository;
    private final TournamentRepository tournamentRepository;
    private final BookingRepository bookingRepository;
    private final MatchmakingPostRepository matchmakingPostRepository;
    private final MatchResultRepository matchResultRepository;
    private final GoalEventRepository goalEventRepository;
    private final com.turfzone.service.AdminAuditService auditService;
    private final com.turfzone.service.LogArchiveService logArchiveService;

    /** Ghi nhật ký thao tác của admin (không ném exception để không chặn thao tác chính). */
    private void audit(User me, String group, String action, String target, String detail) {
        if (me == null) return;
        auditService.log(me.getEmail(), me.getFullName(), group, action, target, detail);
    }

    /**
     * Nhật ký quản trị: liệt kê thao tác gần đây của các admin.
     * Có thể lọc theo nhóm (USER / TOURNAMENT / BOOKING / CHAT / NOTIFICATION...).
     */
    @GetMapping("/audit-logs")
    public ResponseEntity<List<Map<String, Object>>> listAuditLogs(
            @RequestParam(required = false) String group,
            @RequestParam(defaultValue = "100") int limit) {
        List<Map<String, Object>> rows = auditService.recent(group, limit).stream().map(l -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", l.getId());
            m.put("adminEmail", l.getAdminEmail());
            m.put("adminName", l.getAdminName());
            m.put("actionGroup", l.getActionGroup());
            m.put("action", l.getAction());
            m.put("target", l.getTarget());
            m.put("detail", l.getDetail());
            m.put("createdAt", l.getCreatedAt());
            return m;
        }).toList();
        return ResponseEntity.ok(rows);
    }

    /** Trạng thái & lịch sử đẩy log quá 30 ngày lên Cloud Storage (Supabase miễn phí). */
    @GetMapping("/audit-logs/archives")
    public ResponseEntity<Map<String, Object>> listLogArchives() {
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("pendingOlderThan30Days", logArchiveService.countPendingLogs());
        res.put("cloudConfigured", logArchiveService.isCloudConfigured());
        res.put("bucket", logArchiveService.getBucketName());
        res.put("records", logArchiveService.recentArchives());
        return ResponseEntity.ok(res);
    }

    /** Kích hoạt nén & đẩy log quá 30 ngày lên Cloud ngay lập tức. */
    @PostMapping("/audit-logs/archive-now")
    public ResponseEntity<?> archiveOldLogsNow(@AuthenticationPrincipal User me) {
        try {
            com.turfzone.model.LogArchiveRecord record = logArchiveService.archiveOldLogs(30);
            if (record == null) {
                return ResponseEntity.ok(Map.of(
                        "archived", false,
                        "message", "Hiện chưa có log nào quá 30 ngày cần đẩy lên Cloud."
                ));
            }
            audit(me, "SYSTEM", "ARCHIVE_LOGS", record.getFileName(),
                    "Đã lưu trữ " + record.getRecordCount() + " log quá 30 ngày lên " + record.getStorageProvider());
            return ResponseEntity.ok(Map.of(
                    "archived", true,
                    "record", record
            ));
        } catch (Exception e) {
            return ResponseEntity.status(500).body(Map.of("message", "Không archive được log: " + e.getMessage()));
        }
    }

    /** Tổng quan: các con số KPI cho dashboard admin. */
    @GetMapping("/overview")
    public ResponseEntity<Map<String, Object>> getOverview() {
        // Dung CHUNG cong thuc doanh thu voi cac endpoint khac (truoc day overview chi
        // tinh tien coc nen bao loi so khac voi /admin/revenue-report).
        long totalRevenue = bookingRepository.findAll().stream()
                .mapToLong(RevenueUtil::settledRevenue)
                .sum();
        long openTournaments = tournamentRepository.findAll().stream()
                .filter(t -> "OPEN".equals(t.getStatus()))
                .count();

        // Cơ cấu người dùng theo vai trò — dùng cho biểu đồ tròn trong dashboard.
        Map<String, Long> countByRole = new LinkedHashMap<>();
        for (UserRole r : UserRole.values()) {
            countByRole.put(r.name(), userRepository.findAll().stream()
                    .filter(u -> u.getRole() == r)
                    .count());
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("totalUsers", userRepository.count());
        result.put("totalPitches", pitchRepository.count());
        result.put("totalTournaments", tournamentRepository.count());
        result.put("openTournaments", openTournaments);
        result.put("totalBookings", bookingRepository.count());
        result.put("totalMatchmakingPosts", matchmakingPostRepository.count());
        result.put("totalRevenue", totalRevenue);
        result.put("countByRole", countByRole);
        return ResponseEntity.ok(result);
    }

/** Danh sách người dùng (KHÔNG bao giờ trả về mật khẩu).
 *  Endpoint phân trang + tìm kiếm nằm ở AdminManageController#listUsersPaged. */
    @GetMapping("/users/legacy")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<Map<String, Object>>> listUsersLegacy() {
        List<Map<String, Object>> result = new ArrayList<>();
        for (User u : userRepository.findAll()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", u.getId());
            m.put("fullName", u.getFullName());
            m.put("email", u.getEmail());
            m.put("phone", u.getPhone());
            m.put("role", u.getRole() != null ? u.getRole().name() : null);
            m.put("area", u.getArea());
            m.put("level", u.getLevel());
            m.put("enabled", u.getEnabled() == null || u.getEnabled());
            m.put("createdAt", u.getCreatedAt() != null ? u.getCreatedAt().toString() : null);
            result.add(m);
        }
        result.sort((a, b) -> ((Long) b.get("id")).compareTo((Long) a.get("id")));
        return ResponseEntity.ok(result);
    }

    /** Khóa / mở khóa tài khoản. Không được tự khóa chính mình. */
    @PatchMapping("/users/{id}/status")
    public ResponseEntity<?> setUserStatus(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            @AuthenticationPrincipal User me) {
        User user = userRepository.findById(id).orElse(null);
        if (user == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy người dùng."));
        }
        if (me != null && me.getId().equals(id)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không thể tự khóa tài khoản của chính mình."));
        }
        Object raw = body.get("enabled");
        if (raw == null) {
            // Thiếu trường "enabled" -> KHÔNG tự mặc định thành false (sẽ vô tình khóa tài khoản).
            return ResponseEntity.badRequest().body(Map.of("message", "Thiếu trường 'enabled' (true = mở khóa, false = khóa)."));
        }
        boolean enabled = raw instanceof Boolean b ? b : Boolean.parseBoolean(String.valueOf(raw));
        user.setEnabled(enabled);
        userRepository.save(user);
        audit(me, "USER", enabled ? "UNLOCK_USER" : "LOCK_USER", user.getEmail(),
                (enabled ? "Mở khóa tài khoản " : "Khóa tài khoản ") + user.getEmail()
                        + " (" + user.getFullName() + ")");
        return ResponseEntity.ok(Map.of(
                "message", enabled ? "Đã mở khóa tài khoản." : "Đã khóa tài khoản.",
                "id", user.getId(),
                "enabled", user.getEnabled()
        ));
    }

    /** Đổi vai trò. Không được tự đổi role của chính mình (tránh tự lockout). */
    @PatchMapping("/users/{id}/role")
    public ResponseEntity<?> setUserRole(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            @AuthenticationPrincipal User me) {
        User user = userRepository.findById(id).orElse(null);
        if (user == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy người dùng."));
        }
        if (me != null && me.getId().equals(id)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không thể tự đổi vai trò của chính mình."));
        }
        String roleName = String.valueOf(body.getOrDefault("role", "")).trim().toUpperCase();
        UserRole role;
        try {
            role = UserRole.valueOf(roleName);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vai trò không hợp lệ: " + roleName));
        }
        user.setRole(role);
        // Chủ sân MỚI (vừa được nâng role) phải khai tạo cụm sân của mình.
        // Dùng chung cờ profileCompleted: false = chưa hoàn tất onboarding.
        if (role == UserRole.OWNER) {
            user.setProfileCompleted(false);
            if (user.getApprovalStatus() == null || "REJECTED".equals(user.getApprovalStatus())) {
                user.setApprovalStatus("PENDING_APPROVAL");
            }
        } else if (role == UserRole.PLAYER) {
            // Chuyển về cầu thủ: hồ sơ đã có, không bị ép khởi tạo lại.
            user.setProfileCompleted(true);
            user.setApprovalStatus("APPROVED");
        }
        userRepository.save(user);
        audit(me, "USER", "CHANGE_ROLE", user.getEmail(),
                "Đổi vai trò " + user.getEmail() + ": " + (me == null ? "?" : me.getEmail())
                        + " đổi sang " + role.name());
        return ResponseEntity.ok(Map.of(
                "message", "Đã cập nhật vai trò thành " + role.name(),
                "id", user.getId(),
                "role", role.name()
        ));
    }

    /**
     * Danh sách chủ sân chờ duyệt hoặc cần quản lý kiểm duyệt chống clone/spam.
     */
    @GetMapping("/pending-owners")
    public ResponseEntity<List<Map<String, Object>>> listPendingOwners() {
        List<User> owners = userRepository.findAll().stream()
                .filter(u -> u.getRole() == UserRole.OWNER)
                .sorted(Comparator.comparing(User::getId).reversed())
                .toList();

        List<Map<String, Object>> result = new ArrayList<>();
        for (User u : owners) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", u.getId());
            m.put("fullName", u.getFullName());
            m.put("email", u.getEmail());
            m.put("phone", u.getPhone());
            m.put("area", u.getArea());
            m.put("approvalStatus", u.getApprovalStatus() != null ? u.getApprovalStatus() : "APPROVED");
            m.put("approvalReason", u.getApprovalReason());
            m.put("profileCompleted", u.getProfileCompleted());
            m.put("createdAt", u.getCreatedAt() != null ? u.getCreatedAt().toString() : null);

            List<com.turfzone.model.Pitch> pitches = pitchRepository.findByOwnerId(u.getId());
            m.put("pitchCount", pitches.size());
            if (!pitches.isEmpty()) {
                com.turfzone.model.Pitch p = pitches.get(0);
                m.put("pitchName", p.getName());
                m.put("pitchAddress", p.getAddress());
                m.put("pitchPhone", p.getPhone());
                m.put("courtTypes", p.getPitchTypes());
                m.put("avgPrice", p.getAvgPricePerHour());
            }
            result.add(m);
        }
        return ResponseEntity.ok(result);
    }

    /**
     * Phê duyệt hoặc từ chối chủ sân thủ công bởi Super Admin.
     */
    @PatchMapping("/owners/{id}/approval")
    public ResponseEntity<?> setOwnerApproval(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            @AuthenticationPrincipal User me) {
        User user = userRepository.findById(id).orElse(null);
        if (user == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy người dùng."));
        }
        if (user.getRole() != UserRole.OWNER) {
            return ResponseEntity.badRequest().body(Map.of("message", "Người dùng không mang vai trò Chủ Sân."));
        }

        String status = String.valueOf(body.getOrDefault("status", "APPROVED")).trim().toUpperCase();
        if (!"APPROVED".equals(status) && !"REJECTED".equals(status) && !"PENDING_APPROVAL".equals(status)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Trạng thái không hợp lệ: " + status));
        }

        String reason = body.containsKey("reason") && body.get("reason") != null
                ? String.valueOf(body.get("reason")).trim()
                : ("APPROVED".equals(status) ? "Được Super Admin phê duyệt thủ công." : "Từ chối bởi Super Admin.");

        user.setApprovalStatus(status);
        user.setApprovalReason(reason);
        if ("APPROVED".equals(status)) {
            user.setProfileCompleted(true);
        }
        userRepository.save(user);

        audit(me, "USER", "OWNER_APPROVAL", user.getEmail(),
                "Phê duyệt chủ sân " + user.getEmail() + " -> " + status + " (" + reason + ")");

        return ResponseEntity.ok(Map.of(
                "message", "Cập nhật trạng thái duyệt chủ sân thành công!",
                "id", user.getId(),
                "approvalStatus", user.getApprovalStatus(),
                "approvalReason", user.getApprovalReason()
        ));
    }

    /** Danh sách đơn đặt sân mới nhất (giới hạn, mặc định 100). */
    @GetMapping("/bookings")
    public ResponseEntity<List<?>> listBookings(@RequestParam(defaultValue = "100") int limit) {
        List<?> all = bookingRepository.findAll();
        all.sort((a, b) -> ((com.turfzone.model.Booking) b).getId()
                .compareTo(((com.turfzone.model.Booking) a).getId()));
        int safeLimit = Math.max(1, Math.min(limit, 500));
        return ResponseEntity.ok(all.subList(0, Math.min(safeLimit, all.size())));
    }

/** Gỡ bài đăng chợ kèo vi phạm (kiểm duyệt). */
    @DeleteMapping("/matchmaking-posts/{id}")
    public ResponseEntity<?> deleteMatchmakingPost(
            @PathVariable Long id,
            @AuthenticationPrincipal User me) {
return matchmakingPostRepository.findById(id)
                .map(post -> {
                    matchmakingPostRepository.delete(post);
                    audit(me, "MATCHMAKING", "DELETE_POST", "id=" + id,
                            "Gỡ bài đăng chợ kèo #" + id + " của đội " + post.getTeamName());
                    return ResponseEntity.ok(Map.of("message", "Đã gỡ bài đăng khỏi chợ kèo.", "id", id));
                })
                .orElse(ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy bài đăng.")));
    }

    /**
     * Xóa tài khoản (không tự xóa mình, không xóa admin cuối cùng).
     * Dùng dọn acc test / acc vi phạm.
     */
    @DeleteMapping("/users/{id}")
    public ResponseEntity<?> deleteUser(
            @PathVariable Long id,
            @AuthenticationPrincipal User me) {
        User user = userRepository.findById(id).orElse(null);
        if (user == null) {
            log.warn("[AdminDeleteUser] Không tìm thấy user id={} trong CSDL (tổng hiện có: {})", id, userRepository.count());
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Không tìm thấy người dùng #" + id + " (có thể đã bị xóa hoặc danh sách chưa làm mới)."
            ));
        }
        if (me != null && me.getId().equals(id)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không thể tự xóa tài khoản của chính mình."));
        }
        if (user.getRole() == UserRole.ADMIN) {
            long adminCount = userRepository.findAll().stream()
                    .filter(x -> x.getRole() == UserRole.ADMIN).count();
            if (adminCount <= 1) {
                return ResponseEntity.badRequest().body(Map.of("message", "Không thể xóa quản trị viên cuối cùng."));
            }
        }
        try {
            userRepository.delete(user);
            userRepository.flush();
        } catch (DataIntegrityViolationException ex) {
            log.warn("[AdminDeleteUser] User id={} bị ràng buộc khóa ngoại: {}", id, ex.getMessage());
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Không thể xóa tài khoản " + user.getEmail() + " vì đang liên kết với dữ liệu sân, đơn đặt hoặc giải đấu. Hãy chọn Khóa tài khoản."
            ));
        }
        audit(me, "USER", "DELETE_USER", user.getEmail(),
                "Xóa tài khoản " + user.getEmail() + " (" + user.getFullName()
                        + ", vai trò " + user.getRole() + ")");
        return ResponseEntity.ok(Map.of("message", "Đã xóa tài khoản " + user.getEmail() + ".", "id", id));
    }

    /**
     * Dọn kết quả trận + bàn thắng mồ côi (giải đã bị xóa).
     * Chạy sau khi xóa giải ở bản cũ hoặc dọn dữ liệu test.
     */
    @DeleteMapping("/maintenance/orphans")
    public ResponseEntity<?> cleanOrphans() {
        java.util.Set<Long> alive = new java.util.HashSet<>();
        tournamentRepository.findAll().forEach(t -> alive.add(t.getId()));
        List<com.turfzone.model.MatchResult> orphanMatches = matchResultRepository.findAll()
                .stream().filter(m -> !alive.contains(m.getTournamentId())).toList();
        List<com.turfzone.model.GoalEvent> orphanGoals = goalEventRepository.findAll()
                .stream().filter(g -> !alive.contains(g.getTournamentId())).toList();
        matchResultRepository.deleteAll(orphanMatches);
        goalEventRepository.deleteAll(orphanGoals);
        return ResponseEntity.ok(Map.of(
                "message", "Đã dọn " + orphanMatches.size() + " kết quả và " + orphanGoals.size() + " bàn thắng mồ côi.",
                "matchResults", orphanMatches.size(),
                "goalEvents", orphanGoals.size()));
    }
}
