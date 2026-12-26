package com.turfzone.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.turfzone.model.GoalEvent;
import com.turfzone.model.MatchResult;
import com.turfzone.model.Tournament;
import com.turfzone.model.TournamentReferee;
import com.turfzone.model.TournamentTeamEntry;
import com.turfzone.repository.GoalEventRepository;
import com.turfzone.repository.MatchResultRepository;
import com.turfzone.repository.TournamentRefereeRepository;
import com.turfzone.repository.TournamentRepository;
import com.turfzone.service.TeamFormService;
import com.turfzone.service.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import com.turfzone.model.User;
import org.springframework.web.bind.annotation.*;
import org.springframework.data.domain.Sort;
import java.time.LocalDate;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.ThreadLocalRandom;

@RestController
@RequestMapping("/api/v1/tournaments")
@RequiredArgsConstructor
public class TournamentController {
    /**
     * Kiem tra giai dau da ket thuc hoac het thoi han to chuc chua.
     * Neu da dong/ket thuc -> chi cho phep xem (read-only), khong the sua doi du lieu.
     */
    private boolean isTournamentClosed(Tournament t) {
        if (t == null) return false;
        String st = t.getStatus() != null ? t.getStatus().toUpperCase() : "";
        return "COMPLETED".equals(st) || "FINISHED".equals(st) || "CANCELLED".equals(st);
    }

    private static int parseMinutes(String hhmm) {
        if (hhmm == null || !hhmm.contains(":")) return -1;
        try {
            String[] p = hhmm.trim().split(":");
            return Integer.parseInt(p[0].trim()) * 60 + Integer.parseInt(p[1].trim());
        } catch (Exception e) { return -1; }
    }

    private static boolean isSlotOverlapping(String slot1, String slot2) {
        if (slot1 == null || slot2 == null) return false;
        String[] p1 = slot1.split("-");
        String[] p2 = slot2.split("-");
        if (p1.length < 2 || p2.length < 2) return slot1.trim().equalsIgnoreCase(slot2.trim());
        int s1 = parseMinutes(p1[0]), e1 = parseMinutes(p1[1]);
        int s2 = parseMinutes(p2[0]), e2 = parseMinutes(p2[1]);
        if (s1 < 0 || e1 < 0 || s2 < 0 || e2 < 0) return slot1.trim().equalsIgnoreCase(slot2.trim());
        return s1 < e2 && s2 < e1;
    }


    private final TournamentRepository tournamentRepository;
    private final MatchResultRepository matchResultRepository;
    private final GoalEventRepository goalEventRepository;
    private final TournamentRefereeRepository refereeRepository;
    private final com.turfzone.repository.PitchRepository pitchRepository;
    private final com.turfzone.repository.BookingRepository bookingRepository;
    private final com.turfzone.repository.UserRepository userRepository;
    private final TeamFormService teamFormService;
    private final NotificationService notificationService;
    private final com.turfzone.service.ScopedActivityNotifyService scopedActivityNotifyService;
    private final com.turfzone.service.EmailService emailService;
    private final ObjectMapper objectMapper;

    /**
     * Che thong tin ca nhan khi tra giai cho nguoi xem khong phai BTC.
     *
     * <p>GET /tournaments va GET /tournaments/{id} la endpoint CONG KHAI (permitAll) nhung
     * truoc day tra nguyen entity → lộ danh sách email được mời và email/SĐT của từng đội
     * trưởng. Nay:
     * - người có quyền (ORGANIZER/OWNER/ADMIN) thấy đầy đủ;
     * - người khác chỉ thấy email mời CỦA CHÍNH MÌNH (để giao diện biết mình có được
     *   mời hay không) và liên hệ đội trưởng đã che.</p>
     */
    private Map<String, Object> sanitizeTournament(Tournament t, com.turfzone.model.User me) {
        Map<String, Object> map = objectMapper.convertValue(t,
                new com.fasterxml.jackson.core.type.TypeReference<Map<String, Object>>() { });
        boolean privileged = me != null && me.getRole() != null
                && ("ADMIN".equals(me.getRole().name())
                || "ORGANIZER".equals(me.getRole().name())
                || "OWNER".equals(me.getRole().name()));
        if (privileged) return map;

        String myEmail = (me != null && me.getEmail() != null) ? me.getEmail().trim().toLowerCase() : "";
        List<String> mine = new ArrayList<>();
        if (t.getInvitedEmails() != null) {
            for (String e : t.getInvitedEmails()) {
                if (e != null && e.trim().toLowerCase().equals(myEmail)) mine.add(e);
            }
        }
        map.put("invitedEmails", mine);

        Object teamsObj = map.get("teams");
        if (teamsObj instanceof List) {
            String myPhone = (me != null && me.getPhone() != null) ? me.getPhone().trim() : "";
            for (Object o : (List<?>) teamsObj) {
                if (o instanceof Map) {
                    @SuppressWarnings("unchecked")
                    Map<String, Object> tm = (Map<String, Object>) o;
                    // Đội trưởng phải thấy SĐT/email CỦA CHÍNH MÌNH (để "Đội của tôi"
                    // nhận ra đội mình làm trưởng) — người khác vẫn được che.
                    boolean isMine = (!myPhone.isEmpty()
                            && myPhone.equalsIgnoreCase(String.valueOf(tm.get("captainPhone"))))
                            || (!myEmail.isEmpty()
                            && myEmail.equalsIgnoreCase(String.valueOf(tm.get("captainEmail"))));
                    if (!isMine) {
                        tm.put("captainEmail", maskEmail(tm.get("captainEmail")));
                        tm.put("captainPhone", maskPhone(tm.get("captainPhone")));
                        tm.put("subCaptainPhone", maskPhone(tm.get("subCaptainPhone")));
                    }
                }
            }
        }
        return map;
    }

    /** Che email: a***@d***.vn */
    private static String maskEmail(Object raw) {
        if (raw == null) return null;
        String s = String.valueOf(raw).trim();
        int at = s.indexOf('@');
        if (at <= 0 || at == s.length() - 1) return "***";
        String name = s.substring(0, at);
        String domain = s.substring(at + 1);
        int dot = domain.indexOf('.');
        String dHead = dot > 0 ? domain.substring(0, dot) : domain;
        String dTail = dot > 0 ? domain.substring(dot) : "";
        String maskedName = name.isEmpty() ? "***" : name.charAt(0) + "***";
        String maskedDomain = dHead.isEmpty() ? "***" : dHead.charAt(0) + "***";
        return maskedName + "@" + maskedDomain + dTail;
    }

    /** Che SĐT: 0912345678 -> 0912****678 */
    private static String maskPhone(Object raw) {
        if (raw == null) return null;
        String s = String.valueOf(raw).trim();
        if (s.length() <= 7) return "*******";
        return s.substring(0, 4) + "****" + s.substring(s.length() - 3);
    }

    /**
     * Kiểm tra quyền sở hữu / ủy quyền giải đấu (Strict Ownership Guard):
     * - ADMIN luôn có quyền điều hành toàn hệ thống.
     * - Ban Tổ Chức (ORGANIZER) / Chủ Sân (OWNER) chỉ quản lý giải do chính mình tạo ra
     *   HOẶC giải được BTC ủy quyền trực tiếp (delegatedOwnerId / delegatedOwnerEmail).
     * - Các giải khác Chủ sân chỉ xem như cầu thủ bình thường.
     */
    private boolean canManageTournament(Tournament t, com.turfzone.model.User me) {
        if (t == null) return false;
        if (me == null) return false;
        String role = me.getRole() != null ? me.getRole().name() : "";
        if ("ADMIN".equalsIgnoreCase(role)) {
            return true;
        }
        if (t.getOrganizerId() != null && t.getOrganizerId().equals(me.getId())) {
            return true;
        }
        if (t.getOrganizerEmail() != null && me.getEmail() != null
                && t.getOrganizerEmail().equalsIgnoreCase(me.getEmail())) {
            return true;
        }
        if (t.getDelegatedOwnerId() != null && t.getDelegatedOwnerId().equals(me.getId())) {
            return true;
        }
        if (t.getDelegatedOwnerEmail() != null && me.getEmail() != null
                && t.getDelegatedOwnerEmail().equalsIgnoreCase(me.getEmail())) {
            return true;
        }
        return false;
    }

    @GetMapping
    public ResponseEntity<List<Map<String, Object>>> getTournaments(@AuthenticationPrincipal com.turfzone.model.User me) {
        List<Tournament> tournaments = tournamentRepository.findAll(Sort.by(Sort.Direction.DESC, "id"));
        attachForms(tournaments); // 1 lần truy vấn phong độ cho toàn bộ đội, không N+1
        List<Map<String, Object>> out = new ArrayList<>();
        for (Tournament t : tournaments) {
            out.add(sanitizeTournament(t, me));
        }
        return ResponseEntity.ok(out);
    }

    private String validateTournamentDates(String startDate, String endDate, String deadline, boolean checkPast) {
        LocalDate start = null;
        LocalDate end = null;
        LocalDate dl = null;
        if (startDate != null && !startDate.isBlank()) {
            try {
                start = LocalDate.parse(startDate.trim().substring(0, Math.min(10, startDate.trim().length())));
            } catch (Exception e) {
                return "Ngày khai mạc không đúng định dạng (YYYY-MM-DD).";
            }
        }
        if (endDate != null && !endDate.isBlank()) {
            try {
                end = LocalDate.parse(endDate.trim().substring(0, Math.min(10, endDate.trim().length())));
            } catch (Exception e) {
                return "Ngày kết thúc giải không đúng định dạng (YYYY-MM-DD).";
            }
        }
        if (deadline != null && !deadline.isBlank()) {
            try {
                dl = LocalDate.parse(deadline.trim().substring(0, Math.min(10, deadline.trim().length())));
            } catch (Exception e) {
                return "Hạn chót đăng ký không đúng định dạng (YYYY-MM-DD).";
            }
        }
        if (checkPast && start != null && start.isBefore(LocalDate.now())) {
            return "Ngày khai mạc không thể ở quá khứ.";
        }
        if (start != null && end != null && end.isBefore(start)) {
            return "Ngày kết thúc giải không được nhỏ hơn ngày khai mạc.";
        }
        if (start != null && dl != null && dl.isAfter(start)) {
            return "Hạn chót đăng ký không được muộn hơn ngày khai mạc.";
        }
        return null;
    }

    private String validateTournamentDates(String startDate, String endDate, String deadline) {
        return validateTournamentDates(startDate, endDate, deadline, false);
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('ORGANIZER', 'OWNER', 'ADMIN')")
    public ResponseEntity<?> createTournament(
            @RequestBody Tournament tournament,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        if (me != null) {
            // Chặn BTC mới đăng ký (PENDING_APPROVAL / REJECTED) tạo giải trước khi Admin xét duyệt
            if (me.getRole() != null
                    && "ORGANIZER".equalsIgnoreCase(me.getRole().name())
                    && me.getApprovalStatus() != null
                    && !"APPROVED".equalsIgnoreCase(me.getApprovalStatus())) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                        "message", "Tài khoản Ban Tổ Chức (BTC) của bạn đang chờ Quản trị viên xét duyệt, chưa thể khởi tạo giải đấu mới."));
            }
            tournament.setOrganizerId(me.getId());
            tournament.setOrganizerEmail(me.getEmail());
        }
        if (tournament.getRegisteredTeams() == null) {
            tournament.setRegisteredTeams(0);
        }
        if (tournament.getStatus() == null) {
            tournament.setStatus("OPEN");
        }
        if (tournament.getCreatedAt() == null) {
            tournament.setCreatedAt(LocalDateTime.now());
        }
        // Quyền tham gia: chỉ nhận PUBLIC / INVITE_ONLY, mặc định PUBLIC.
        String joinMode = tournament.getJoinMode() != null
                ? tournament.getJoinMode().trim().toUpperCase()
                : "PUBLIC";
        if (!Set.of("PUBLIC", "INVITE_ONLY").contains(joinMode)) {
            joinMode = "PUBLIC";
        }
        tournament.setJoinMode(joinMode);

        // Chính sách duyệt đội: AUTO_APPROVE, MANUAL_REVIEW, LEVEL_BASED, INVITE_ONLY
        String policy = tournament.getApprovalPolicy() != null
                ? tournament.getApprovalPolicy().trim().toUpperCase()
                : null;
        if (policy == null || !Set.of("AUTO_APPROVE", "MANUAL_REVIEW", "LEVEL_BASED", "INVITE_ONLY").contains(policy)) {
            policy = "INVITE_ONLY".equalsIgnoreCase(joinMode) ? "INVITE_ONLY" : "MANUAL_REVIEW";
        }
        tournament.setApprovalPolicy(policy);
        if ("INVITE_ONLY".equals(policy)) {
            tournament.setJoinMode("INVITE_ONLY");
        }
        if (tournament.getInvitedEmails() == null) {
            tournament.setInvitedEmails(new ArrayList<>());
        }
        // KHÔNG cho client gửi id: nếu không, save() sẽ MERGE (ghi đè) giải đấu
        // của người khác — xoá cả danh sách đội, kết quả và trạng thái.
        tournament.setId(null);
        tournament.setRegisteredTeams(0);
        tournament.setBracketJson(null);
        tournament.setTeams(new ArrayList<>());
        // Thể thức phải hợp lệ (trước đây create không kiểm tra, update thì có).
        String fmt = tournament.getFormat() != null ? tournament.getFormat().trim().toUpperCase() : "KNOCKOUT";
        if (!Set.of("KNOCKOUT", "ROUND_ROBIN", "GROUP_STAGE").contains(fmt)) {
            fmt = "KNOCKOUT";
        }
        tournament.setFormat(fmt);

        if (tournament.getTitle() == null || tournament.getTitle().trim().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Tên giải đấu không được để trống."));
        }
        if (tournament.getTotalTeams() != null && tournament.getTotalTeams() < 2) {
            return ResponseEntity.badRequest().body(Map.of("message", "Số đội tham gia tối thiểu là 2."));
        }
        if (me != null && me.getRole() != null
                && "OWNER".equalsIgnoreCase(me.getRole().name())
                && tournament.getTotalTeams() != null
                && tournament.getTotalTeams() > 16) {
            return ResponseEntity.badRequest().body(Map.of("message",
                    "Tài khoản Chủ Sân hỗ trợ tạo giải tối đa 16 đội. Quy mô lớn hơn (24–32 đội) dành cho Ban Tổ Chức (BTC)."));
        }
        if (tournament.getEntryFee() != null && tournament.getEntryFee() < 0) {
            return ResponseEntity.badRequest().body(Map.of("message", "Lệ phí giải không thể âm."));
        }
        if (tournament.getPrizePool() != null && tournament.getPrizePool() < 0) {
            return ResponseEntity.badRequest().body(Map.of("message", "Tiền thưởng giải không thể âm."));
        }
        String dateErr = validateTournamentDates(tournament.getStartDate(), tournament.getEndDate(), tournament.getRegistrationDeadline(), true);
        if (dateErr != null) {
            return ResponseEntity.badRequest().body(Map.of("message", dateErr));
        }

        Tournament saved = tournamentRepository.save(tournament);
        try {
            String pitch = saved.getPitchName() != null ? saved.getPitchName() : "Đà Nẵng";
            int teams = saved.getTotalTeams() != null ? saved.getTotalTeams() : 8;
            notificationService.notify(
                    "ALL",
                    "🏆 Khởi tranh giải đấu: " + saved.getTitle(),
                    "Giải đấu \"" + saved.getTitle() + "\" (" + teams + " đội tại " + pitch + ") đã chính thức mở cổng đăng ký. Nhấp để xem chi tiết và đăng ký tham gia ngay!",
                    "TOURNAMENT",
                    "/?tab=tournaments&tournamentId=" + saved.getId()
            );
        } catch (Exception ignored) {}
        return ResponseEntity.ok(saved);
    }

    @GetMapping("/{id}")
    public ResponseEntity<?> getTournamentById(@PathVariable Long id, @AuthenticationPrincipal com.turfzone.model.User me) {
        return tournamentRepository.findById(id)
                .map(t -> {
                    attachForm(t);
                    return ResponseEntity.ok(sanitizeTournament(t, me));
                })
                .orElse(ResponseEntity.notFound().build());
    }

    /**
     * Ban tổ chức sửa giải sau khi đã đăng.
     *
     * <p>Trước đây chỉ có POST (tạo) và DELETE (xóa) — BTC tạo giải xong không đổi được
     * tên, thể thức, thưởng, lệ phí, hạn đăng ký hay sân thi đấu. Chỉ nhận các field có mặt
     * trong body (null = giữ nguyên), và cố tình KHÔNG cho sửa các field do hệ thống quản lý:
     * registeredTeams, teams, bracketJson, status, createdAt.</p>
     */
    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('ORGANIZER', 'OWNER', 'ADMIN')")
    public ResponseEntity<?> updateTournament(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        Tournament t = tournamentRepository.findById(id).orElse(null);
        if (t == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(t, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "🚫 Bạn không có quyền chỉnh sửa giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(t)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }

        String title = str(body.get("title"));
        if (title != null) {
            if (title.isEmpty()) return ResponseEntity.badRequest().body(Map.of("message", "Tên giải không được để trống."));
            t.setTitle(title);
        }

        if (body.containsKey("description")) t.setDescription(str(body.get("description")));

        String sportType = str(body.get("sportType"));
        if (sportType != null && !sportType.isEmpty()) {
            if (!Set.of("SAN_7", "SAN_5", "SAN_11", "FUTSAL").contains(sportType)) {
                return ResponseEntity.badRequest().body(Map.of("message", "Thể thức không hợp lệ: " + sportType));
            }
            // Đã có đội đăng ký thì không đổi môn (bracket + bảng xếp hạng sẽ lệch)
            if (t.getTeams() != null && !t.getTeams().isEmpty()
                    && t.getSportType() != null && !t.getSportType().equals(sportType)) {
                return ResponseEntity.badRequest().body(Map.of(
                        "message", "Giải đã có đội đăng ký nên không thể đổi thể thức thi đấu."));
            }
            t.setSportType(sportType);
        }

        String format = str(body.get("format"));
        if (format != null && !format.isEmpty()) {
            if (!Set.of("KNOCKOUT", "ROUND_ROBIN", "GROUP_STAGE").contains(format)) {
                return ResponseEntity.badRequest().body(Map.of("message", "Thể thức giải không hợp lệ: " + format));
            }
            // Chỉ khóa đổi thể thức sau khi đã bốc thăm chia nhánh (trước bốc thăm BTC vẫn đổi được).
            boolean hasBracket = t.getBracketJson() != null && !t.getBracketJson().isBlank();
            if (hasBracket) {
                return ResponseEntity.badRequest().body(Map.of(
                        "message", "Giải đã bốc thăm chia nhánh nên không thể đổi thể thức."));
            }
            t.setFormat(format);
        }

        if (body.containsKey("pitchName")) t.setPitchName(str(body.get("pitchName")));
        if (body.containsKey("location")) t.setLocation(str(body.get("location")));
        if (body.containsKey("startDate")) t.setStartDate(str(body.get("startDate")));
        if (body.containsKey("endDate")) t.setEndDate(str(body.get("endDate")));
        if (body.containsKey("registrationDeadline")) t.setRegistrationDeadline(str(body.get("registrationDeadline")));
        String dateErr = validateTournamentDates(t.getStartDate(), t.getEndDate(), t.getRegistrationDeadline());
        if (dateErr != null) {
            return ResponseEntity.badRequest().body(Map.of("message", dateErr));
        }
        if (body.containsKey("bannerUrl")) t.setBannerUrl(str(body.get("bannerUrl")));
        if (body.containsKey("bankCode")) t.setBankCode(str(body.get("bankCode")));
        if (body.containsKey("bankAccount")) t.setBankAccount(str(body.get("bankAccount")));
        if (body.containsKey("accountName")) t.setAccountName(str(body.get("accountName")));

        Long totalTeams = longOf(body.get("totalTeams"));
        if (totalTeams != null) {
            int current = t.getRegisteredTeams() != null ? t.getRegisteredTeams()
                    : (t.getTeams() != null ? t.getTeams().size() : 0);
            if (totalTeams < 2) {
                return ResponseEntity.badRequest().body(Map.of("message", "Số đội tối thiểu là 2."));
            }
            if (totalTeams < current) {
                return ResponseEntity.badRequest().body(Map.of(
                        "message", "Đã có " + current + " đội đăng ký, không thể giảm quy mô giải xuống " + totalTeams + " đội."));
            }
            t.setTotalTeams(totalTeams.intValue());
        }

        Long prizePool = longOf(body.get("prizePool"));
        if (prizePool != null) {
            if (prizePool < 0) return ResponseEntity.badRequest().body(Map.of("message", "Tiền thưởng không thể âm."));
            t.setPrizePool(prizePool);
        }

        Long entryFee = longOf(body.get("entryFee"));
        if (entryFee != null) {
            if (entryFee < 0) return ResponseEntity.badRequest().body(Map.of("message", "Lệ phí không thể âm."));
            t.setEntryFee(entryFee);
        }

        String approvalPolicy = str(body.get("approvalPolicy"));
        if (approvalPolicy != null && Set.of("AUTO_APPROVE", "MANUAL_REVIEW", "LEVEL_BASED", "INVITE_ONLY").contains(approvalPolicy.toUpperCase())) {
            t.setApprovalPolicy(approvalPolicy.toUpperCase());
            if ("INVITE_ONLY".equalsIgnoreCase(approvalPolicy)) {
                t.setJoinMode("INVITE_ONLY");
            }
        }

        Tournament saved = tournamentRepository.save(t);
        attachForm(saved);
        scopedActivityNotifyService.notifyTournamentParticipants(
                saved, me,
                "Cập nhật giải: " + saved.getTitle(),
                "Ban Tổ Chức vừa cập nhật thông tin giải đấu \"" + saved.getTitle() + "\".",
                "TOURNAMENT"
        );
        return ResponseEntity.ok(saved);
    }

    /** Cập nhật chính sách duyệt đội (AUTO_APPROVE, MANUAL_REVIEW, LEVEL_BASED, INVITE_ONLY). */
    @PatchMapping("/{id}/approval-policy")
    @PreAuthorize("hasAnyRole('ADMIN', 'ORGANIZER', 'OWNER')")
    public ResponseEntity<?> updateApprovalPolicy(@PathVariable Long id, @RequestBody Map<String, Object> body, @AuthenticationPrincipal User me) {
        Tournament t = tournamentRepository.findById(id).orElse(null);
        if (t == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(t, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(t)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc, không thể chỉnh sửa."));

        String policy = str(body.get("approvalPolicy"));
        if (policy == null || !Set.of("AUTO_APPROVE", "MANUAL_REVIEW", "LEVEL_BASED", "INVITE_ONLY").contains(policy.toUpperCase())) {
            return ResponseEntity.badRequest().body(Map.of("message", "Chính sách duyệt không hợp lệ."));
        }
        policy = policy.toUpperCase();
        t.setApprovalPolicy(policy);
        if ("INVITE_ONLY".equals(policy)) {
            t.setJoinMode("INVITE_ONLY");
        } else {
            t.setJoinMode("PUBLIC");
        }
        tournamentRepository.save(t);
        return ResponseEntity.ok(Map.of(
                "message", "Đã cập nhật chính sách duyệt đội thành công.",
                "id", t.getId(),
                "approvalPolicy", t.getApprovalPolicy()
        ));
    }

    /** BTC duyệt nhanh hàng loạt đội đạt chuẩn cấp độ (hoặc tất cả các đội chờ duyệt). */
    @PostMapping("/{id}/teams/batch-approve-level")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("hasAnyRole('ORGANIZER', 'OWNER', 'ADMIN')")
    public ResponseEntity<?> batchApproveByLevel(@PathVariable Long id, @RequestBody(required = false) Map<String, Object> body, @AuthenticationPrincipal User me) {
        Tournament t = tournamentRepository.findById(id).orElse(null);
        if (t == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(t, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(t)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc, không thể chỉnh sửa."));

        int minWinRate = 0;
        if (body != null && body.get("minWinRate") != null) {
            try {
                minWinRate = Integer.parseInt(body.get("minWinRate").toString());
            } catch (Exception ignored) {}
        }
        int approvedCount = 0;
        int cap = t.getTotalTeams() != null ? t.getTotalTeams() : 0;
        long currentConfirmed = t.getTeams().stream()
                .filter(x -> "CONFIRMED".equalsIgnoreCase(x.getRegistrationStatus()) || "SIMULATED".equalsIgnoreCase(x.getRegistrationStatus()) || Boolean.TRUE.equals(x.getSimulated()))
                .count();

        for (TournamentTeamEntry team : t.getTeams()) {
            if ("PENDING_PAYMENT".equalsIgnoreCase(team.getRegistrationStatus())) {
                if (cap > 0 && currentConfirmed >= cap) break;
                var form = teamFormService.formOf(team.getTeamName());
                int wr = form != null ? form.winRate() : 0;
                int played = form != null ? form.played() : 0;
                if (minWinRate == 0 || wr >= minWinRate || played >= 3) {
                    team.setRegistrationStatus("CONFIRMED");
                    currentConfirmed++;
                    approvedCount++;
                }
            }
        }
        t.setRegisteredTeams((int) currentConfirmed);
        tournamentRepository.save(t);
        return ResponseEntity.ok(Map.of(
                "message", "Đã duyệt nhanh " + approvedCount + " đội vào giải đấu theo tiêu chuẩn cấp độ.",
                "approvedCount", approvedCount,
                "registeredTeams", t.getRegisteredTeams()
        ));
    }

    /**
     * Thống kê tài chính giải cho Ban tổ chức: tổng lệ phí dự kiến, đã thu (đội đã chuyển khoản),
     * đang chờ, giải thưởng còn phải chi và tỉ lệ lấp đầy.
     */
    @GetMapping("/{id}/finance")
    @PreAuthorize("hasAnyRole('ORGANIZER', 'OWNER', 'ADMIN')")
    public ResponseEntity<?> tournamentFinance(@PathVariable Long id) {
        Tournament t = tournamentRepository.findById(id).orElse(null);
        if (t == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (isTournamentClosed(t)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }

        long fee = t.getEntryFee() != null ? t.getEntryFee() : 0L;
        List<TournamentTeamEntry> teams = t.getTeams() != null ? t.getTeams() : List.of();

        int confirmed = 0, pending = 0, simulated = 0;
        for (TournamentTeamEntry e : teams) {
            String st = e.getRegistrationStatus();
            if ("CONFIRMED".equals(st)) confirmed++;
            else if ("PENDING_PAYMENT".equals(st)) pending++;
            else if ("SIMULATED".equals(st)) simulated++;
        }
        // Đội do hệ thống sinh ra (nút "Giả lập đội") không phải tiền thật nên không tính vào doanh thu.
        long collected = (long) confirmed * fee;
        long awaiting = (long) pending * fee;
        long prizePool = t.getPrizePool() != null ? t.getPrizePool() : 0L;

        int capacity = t.getTotalTeams() != null ? t.getTotalTeams() : 0;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("tournamentId", t.getId());
        out.put("tournamentTitle", t.getTitle());
        out.put("status", t.getStatus());
        out.put("entryFee", fee);
        out.put("prizePool", prizePool);
        out.put("totalTeams", teams.size());
        out.put("capacity", capacity);
        out.put("confirmedTeams", confirmed);
        out.put("pendingTeams", pending);
        out.put("simulatedTeams", simulated);
        out.put("totalCollected", collected);
        out.put("totalAwaiting", awaiting);
        // Tiền thưởng chỉ bỏ ra sau khi giải kết thúc và có người thắng, nên hiển thị
        // "còn phải chi" cho tới lúc đó.
        out.put("prizeToPay", "COMPLETED".equals(t.getStatus()) ? prizePool : 0L);
        out.put("netAfterPrize", "COMPLETED".equals(t.getStatus()) ? collected - prizePool : collected);
        out.put("fillPercent", capacity > 0 ? Math.min(100, Math.round((teams.size() * 100.0) / capacity)) : 0);
        return ResponseEntity.ok(out);
    }

    /** Đọc chuỗi cắt khoảng trắng, null nếu thiếu. */
    private String str(Object v) {
        if (v == null) return null;
        return String.valueOf(v).trim();
    }

    /** Đọc số nguyên an toàn (form gửi string cũng parse được). */
    private Long longOf(Object v) {
        if (v == null) return null;
        if (v instanceof Number n) return n.longValue();
        try {
            return Long.valueOf(String.valueOf(v).trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * Gắn phong độ live (tính từ match_results) vào từng đội — field @Transient,
     * không lưu DB. Frontend hiển thị chuỗi 5 trận + thành tích.
     */
    private void attachForm(Tournament t) {
        if (t.getTeams() == null) return;
        enrichEntries(t.getTeams());
    }

    /**
     * Gắn phong độ cho DANH SÁCH nhiều giải cùng lúc — 1 lần truy vấn cho tất cả đội.
     *
     * <p>Trước đây {@code getTournaments()} gọi {@code attachForm()} cho từng giải, mà mỗi
     * đội lại 1 query → ~224 query DB cho 14 giải × 16 đội. Bản này gom tên đội của tất cả
     * giải rồi query 1 lần, nên thao tác tạo giải / thêm đội không còn phải chờ lâu.</p>
     */
    private void attachForms(List<Tournament> tournaments) {
        List<String> allNames = new ArrayList<>();
        for (Tournament t : tournaments) {
            if (t.getTeams() == null) continue;
            for (TournamentTeamEntry e : t.getTeams()) {
                if (e.getTeamName() != null) allNames.add(e.getTeamName());
            }
        }
        Map<String, TeamFormService.FormRecord> forms = teamFormService.formsOf(allNames);
        for (Tournament t : tournaments) {
            if (t.getTeams() == null) continue;
            applyForms(t.getTeams(), forms);
        }
    }

    /** Tính phong độ live cho danh sách đội (dùng khi bốc thăm + response) — 1 lần truy vấn. */
    private void enrichEntries(List<TournamentTeamEntry> entries) {
        if (entries == null || entries.isEmpty()) return;
        List<String> names = new ArrayList<>();
        for (TournamentTeamEntry e : entries) {
            if (e.getTeamName() != null) names.add(e.getTeamName());
        }
        applyForms(entries, teamFormService.formsOf(names));
    }

    /** Gán phong độ đã tính sẵn vào từng đội (không query thêm). */
    private void applyForms(List<TournamentTeamEntry> entries,
                            Map<String, TeamFormService.FormRecord> forms) {
        for (TournamentTeamEntry e : entries) {
            // Tra cua theo key lowercase (giong phia ghi trong TeamFormService).
            String formKey = e.getTeamName() == null ? "" : e.getTeamName().trim().toLowerCase();
            TeamFormService.FormRecord f = forms.get(formKey);
            if (f == null) f = TeamFormService.FormRecord.empty();
            e.setForm(f.form());
            e.setRecord(f.record());
            e.setWinRate(f.winRate());
            e.setPlayed(f.played());
            e.setWon(f.won());
            e.setDrawn(f.drawn());
            e.setLost(f.lost());
        }
    }

    /** Ban tổ chức / Chủ sân / Admin: đóng / mở / khởi tranh / kết thúc giải đấu. */
    @PatchMapping("/{id}/status")
    @PreAuthorize("hasAnyRole('ADMIN', 'ORGANIZER', 'OWNER')")
    public ResponseEntity<?> setTournamentStatus(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(tournament, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "🚫 Bạn không có quyền thay đổi trạng thái giải đấu do Ban Tổ Chức khác quản lý."));
        }
        String status = String.valueOf(body.getOrDefault("status", "")).trim().toUpperCase();
        if (!Set.of("OPEN", "ONGOING", "COMPLETED").contains(status)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Trạng thái không hợp lệ: " + status));
        }
        tournament.setStatus(status);
        tournamentRepository.save(tournament);
        String label = switch (status) {
            case "ONGOING" -> "Đang diễn ra";
            case "COMPLETED" -> "Đã kết thúc";
            default -> "Đang mở đăng ký";
        };
        scopedActivityNotifyService.notifyTournamentParticipants(
                tournament, me,
                "Cập nhật trạng thái giải: " + tournament.getTitle(),
                "Ban Tổ Chức đã chuyển trạng thái giải \"" + tournament.getTitle() + "\" sang: " + label + ".",
                "TOURNAMENT"
        );
        return ResponseEntity.ok(Map.of(
                "message", "Đã cập nhật trạng thái giải đấu thành: " + label,
                "id", tournament.getId(),
                "status", tournament.getStatus()
        ));
    }

    /** Admin: xóa giải đấu (kèm đội đăng ký, kết quả trận và bàn thắng liên quan). */
    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<?> deleteTournament(@PathVariable Long id) {
        return tournamentRepository.findById(id)
                .map(tournament -> {
                    matchResultRepository.deleteAll(matchResultRepository.findByTournamentIdOrderByPlayedAtAsc(id));
                    goalEventRepository.deleteAll(goalEventRepository.findByTournamentId(id));
                    tournamentRepository.delete(tournament);
                    return ResponseEntity.ok(Map.of("message", "Đã xóa giải đấu cùng kết quả và bàn thắng liên quan.", "id", id));
                })
                .orElse(ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại")));
    }

    // ------------------------------------------------------------------
    // GIẢ LẬP + BỐC THĂM THẬT (BTC / ADMIN)
    // ------------------------------------------------------------------
    private static final List<String> SIM_TEAM_POOL = List.of(
            "FC Sông Hàn", "FC Hải Châu", "FC Cẩm Lệ", "FC Ngũ Hành Sơn",
        "FC Liên Chiểu", "FC Thanh Khê", "FC Sơn Trà", "FC Hòa Vang",
        "FC Điện Bàn", "FC Đà Nẵng", "FC Tam Kỳ", "FC An Hương",
        "FC Mỹ Khê", "FC Đồng Sơn", "FC Bình Thạnh ĐN", "FC Thanh Khê",
        "FC Hải Châu", "FC Quận Hai", "FC Tân Bình ĐN", "FC Bình Tân ĐN",
        "FC Ngũ Hành Sơn", "FC Cẩm Lệ", "FC Sơn Trà", "FC Hòa Cưng",
        "FC Thanh Hưng", "FC Dương Kinh", "FC Nam Sơn Trà", "FC Hòa Vang");

    private static final List<String> SIM_FAMILY = List.of(
            "Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Phan", "Vũ",
            "Võ", "Đặng", "Bùi", "Đỗ", "Hồ", "Ngô", "Dương", "Lý",
            "Trịnh", "Cao", "Lưu", "Tô");

    private static final List<String> SIM_MIDDLE = List.of(
            "Văn", "Thị", "Hữu", "Đức", "Minh", "Quang", "Thành", "Công",
            "Xuân", "Đình", "Mạnh", "Tuấn", "Hải", "Bá", "Ngọc", "Gia");

    private static final List<String> SIM_GIVEN = List.of(
            "An", "Anh", "Bảo", "Bình", "Cường", "Dũng", "Giang", "Hải",
            "Hiếu", "Hoàng", "Hùng", "Huy", "Khánh", "Khoa", "Long",
            "Minh", "Nam", "Nhân", "Phong", "Phúc", "Quân", "Tài",
            "Tâm", "Thắng", "Thanh", "Thiện", "Toàn", "Trung", "Tuấn",
            "Tùng", "Việt", "Vinh", "Hưng", "Lộc", "Phát", "Sang",
            "Sơn", "Tân", "Tiến", "Kiệt", "Khang", "Duy", "Hậu", "Lâm");

    /**
     * Sinh đội hình gồm đúng quân số theo thể thức sân, bốc hoàn toàn ngẫu nhiên
     * (cho phép trùng tên — đúng bản chất random).
     * Đội trưởng = thành viên đầu tiên.
     */
    private static List<String> generateRoster(String sportType, ThreadLocalRandom rnd) {
        int size;
        if (sportType != null && (sportType.contains("11"))) size = 16 + rnd.nextInt(5);
        else if (sportType != null && (sportType.contains("FUTSAL") || sportType.contains("5"))) size = 8 + rnd.nextInt(3);
        else size = 12 + rnd.nextInt(3);
        List<String> roster = new ArrayList<>();
        for (int i = 0; i < size; i++) {
            roster.add(SIM_FAMILY.get(rnd.nextInt(SIM_FAMILY.size())) + " "
                    + SIM_MIDDLE.get(rnd.nextInt(SIM_MIDDLE.size())) + " "
                    + SIM_GIVEN.get(rnd.nextInt(SIM_GIVEN.size())));
        }
        return roster;
    }

    /**
     * Nút "Giả lập đủ đội (Test)": sinh đội ảo cho đủ sức chứa (8/12/16 đội
     * tùy cấu hình giải) để demo bốc thăm khi số đội đăng ký thật chưa đủ.
     * Mỗi đội có đủ quân số + danh sách thành viên, lưu thật vào CSDL.
     * Body tuỳ chọn {"count": n} để chỉ thêm đúng n đội thay vì lấp đầy.
     */
    @org.springframework.transaction.annotation.Transactional
    @PostMapping("/{id}/fill-teams")
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZER','OWNER')")
    public ResponseEntity<?> fillTeams(@PathVariable Long id, @RequestBody(required = false) Map<String, Object> body, @AuthenticationPrincipal User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(tournament, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(tournament)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }
        int cap = tournament.getTotalTeams() != null ? tournament.getTotalTeams() : 8;
        List<TournamentTeamEntry> teams = tournament.getTeams();
        if (teams == null) {
            teams = new ArrayList<>();
            tournament.setTeams(teams);
        }
        int target = cap;
        if (body != null && body.get("count") != null) {
            try {
                int want = Integer.parseInt(body.get("count").toString());
                if (want > 0) target = Math.min(cap, teams.size() + want);
            } catch (NumberFormatException ignored) {
            }
        }
        if (teams.size() >= target) {
            return ResponseEntity.ok(Map.of(
                    "message", "Giải đã đủ " + target + " đội, không cần giả lập thêm.",
                    "added", 0,
                    "registeredTeams", teams.size()));
        }
        Set<String> existing = new HashSet<>();
        for (TournamentTeamEntry t : teams) {
            if (t.getTeamName() != null) existing.add(t.getTeamName().toLowerCase());
        }
        List<String> pool = new ArrayList<>(SIM_TEAM_POOL);
        Collections.shuffle(pool);
        ThreadLocalRandom rnd = ThreadLocalRandom.current();
        int added = 0;
        int autoIdx = 1;
        while (teams.size() < target) {
            String name = null;
            while (!pool.isEmpty()) {
                String cand = pool.remove(0);
                if (!existing.contains(cand.toLowerCase())) {
                    name = cand;
                    break;
                }
            }
            if (name == null) {
                name = "FC Sân Phủi " + String.format("%02d", autoIdx++);
                if (existing.contains(name.toLowerCase())) continue;
            }
            existing.add(name.toLowerCase());
            List<String> roster = generateRoster(tournament.getSportType(), rnd);
            teams.add(TournamentTeamEntry.builder()
                    .teamName(name)
                    .captainName(roster.isEmpty() ? "Trần Hoàng Long" : roster.get(0))
                    .captainPhone("09" + String.format("%08d", rnd.nextInt(100_000_000)))
                    .memberCount(roster.size())
                    .memberNames(String.join(",", roster))
                    .registrationStatus("SIMULATED")
                    .simulated(true)
                    .registeredAt(LocalDateTime.now())
                    .build());
            added++;
        }
        tournament.setRegisteredTeams(teams.size());
        tournament.setBracketJson(null); // danh sách đổi -> cần bốc thăm lại
        tournamentRepository.save(tournament);
        return ResponseEntity.ok(Map.of(
                "message", "Đã giả lập thêm " + added + " đội ngẫu nhiên (giải có " + teams.size() + "/" + cap + " đội). "
                        + "Các đội bạn đã nhập thủ công được giữ nguyên.",
                "added", added,
                "registeredTeams", tournament.getRegisteredTeams()));
    }

    private static String roundName(int teamsInRound) {
        return switch (teamsInRound) {
            case 2 -> "Chung kết";
            case 4 -> "Bán kết";
            case 8 -> "Tứ kết";
            case 16 -> "Vòng 1/16";
            case 32 -> "Vòng 1/32";
            default -> "Vòng loại";
        };
    }

    private static Map<String, Object> teamNode(String name, TournamentTeamEntry entry, Integer seed) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", name);
        if (entry != null) {
            m.put("form", entry.getForm());
            m.put("record", entry.getRecord());
            m.put("winRate", entry.getWinRate());
        }
        if (seed != null) m.put("seed", seed);
        return m;
    }

    /**
     * Vòng tròn 1 lượt (circle method): mỗi cặp gặp nhau đúng 1 lần.
     * Số đội lẻ → mỗi vòng 1 đội nghỉ (ghi nhận BYE, không điểm).
     */
    private ResponseEntity<?> drawRoundRobin(Tournament tournament, List<TournamentTeamEntry> teams, Map<String, Object> aiSeedingMeta) {
        int n = teams.size();
        List<TournamentTeamEntry> circle = new ArrayList<>(teams);
        if (n % 2 == 1) circle.add(null); // đội nghỉ mỗi vòng
        boolean hasBye = (n % 2 == 1);
        int roundsCount = hasBye ? n : n - 1;

        List<Map<String, Object>> rounds = new ArrayList<>();
        for (int r = 0; r < roundsCount; r++) {
            List<Map<String, Object>> matches = new ArrayList<>();
            int m = 0;
            for (int i = 0; i < circle.size() / 2; i++) {
                TournamentTeamEntry a = circle.get(i);
                TournamentTeamEntry b = circle.get(circle.size() - 1 - i);
                if (a == null || b == null) {
                    TournamentTeamEntry present = a != null ? a : b;
                    if (present == null) continue;
                    Map<String, Object> match = new LinkedHashMap<>();
                    match.put("matchId", "R" + (r + 1) + "-BYE" + (++m));
                    match.put("bye", teamNode(present.getTeamName(), present, null));
                    match.put("status", "BYE");
                    match.put("winner", present.getTeamName());
                    matches.add(match);
                    continue;
                }
                String matchId = "R" + (r + 1) + "-M" + (++m);
                Map<String, Object> match = new LinkedHashMap<>();
                match.put("matchId", matchId);
                match.put("teamA", teamNode(a.getTeamName(), a, null));
                match.put("teamB", teamNode(b.getTeamName(), b, null));
                match.put("scoreA", 0);
                match.put("scoreB", 0);
                match.put("status", "SCHEDULED");
                match.put("winner", null);
                matches.add(match);
            }
            // Xoay vòng tròn: giữ cố định đội đầu, xoay phần còn lại
            if (circle.size() > 2) {
                TournamentTeamEntry last = circle.remove(circle.size() - 1);
                circle.add(1, last);
            }
            Map<String, Object> round = new LinkedHashMap<>();
            round.put("name", "Vòng " + (r + 1));
            round.put("matches", matches);
            rounds.add(round);
        }

        Map<String, Object> bracket = new LinkedHashMap<>();
        bracket.put("tournamentId", tournament.getId());
        bracket.put("title", tournament.getTitle());
        bracket.put("drawnAt", LocalDateTime.now().toString());
        bracket.put("method", aiSeedingMeta != null ? "AI_ELO_SEEDING" : "ROUND_ROBIN");
        bracket.put("teamCount", n);
        bracket.put("rounds", rounds);
        if (aiSeedingMeta != null) {
            bracket.put("aiSeeding", aiSeedingMeta);
        }

        try {
            tournament.setBracketJson(objectMapper.writeValueAsString(bracket));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Lỗi lưu lịch vòng tròn."));
        }
        if (tournament.getStatus() == null || "OPEN".equalsIgnoreCase(tournament.getStatus()) || "FULL".equalsIgnoreCase(tournament.getStatus())) {
            tournament.setStatus("ONGOING");
        }
        tournamentRepository.save(tournament);
        notificationService.notify("ALL",
                "Đã xếp lịch vòng tròn giải " + tournament.getTitle(),
                "Lịch " + roundsCount + " vòng cho " + n + " đội đã được BTC công bố. Mở tab Nhánh đấu để xem!",
                "TOURNAMENT", "/?tab=tournaments&tournamentId=" + tournament.getId());
        String byeInfo = hasBye ? " (mỗi vòng 1 đội nghỉ BYE)" : "";
        Integer cap = tournament.getTotalTeams();
        String countInfo = (cap != null && n < cap) ? (n + "/" + cap + " đội") : (n + " đội");
        return ResponseEntity.ok(Map.of(
                "message", "Xếp lịch vòng tròn thành công cho " + countInfo + " (" + roundsCount + " vòng" + byeInfo + ")!",
                "bracket", bracket));
    }

    /**
     * Chia bảng & Loại trực tiếp (GROUP_STAGE):
     * - 4–11 đội -> 2 bảng (A, B)
     * - 12–23 đội -> 4 bảng (A..D)
     * - 24–32 đội -> 8 bảng (A..H)
     * Nếu thiếu đội (vd 7/8 hoặc 31/32), tự động phân bổ đều (có bảng 3 đội, bảng 4 đội).
     */
    private ResponseEntity<?> drawGroupStage(Tournament tournament, List<TournamentTeamEntry> teams, Integer preferredGroupSize, Map<String, Object> aiSeedingMeta) {
        int n = teams.size();
        int numGroups;
        if (preferredGroupSize != null && (preferredGroupSize == 3 || preferredGroupSize == 4)) {
            numGroups = Math.max(1, Math.min(8, (int) Math.round((double) n / preferredGroupSize)));
            if (n >= 4 && numGroups < 2) numGroups = 2;
        } else {
            numGroups = n >= 24 ? 8 : (n >= 12 ? 4 : (n >= 4 ? 2 : 1));
        }
        String[] letters = {"A", "B", "C", "D", "E", "F", "G", "H"};

        // Chia đội theo Snake Draft (A->B->C->D rồi D->C->B->A) để cân bằng thực lực các bảng
        List<List<TournamentTeamEntry>> groupLists = new ArrayList<>();
        for (int g = 0; g < numGroups; g++) groupLists.add(new ArrayList<>());
        for (int i = 0; i < n; i++) {
            int row = i / numGroups;
            int col = i % numGroups;
            int targetGroup = (row % 2 == 0) ? col : (numGroups - 1 - col);
            groupLists.get(targetGroup).add(teams.get(i));
        }

        List<Map<String, Object>> groupsMeta = new ArrayList<>();
        int maxGroupRounds = 0;
        List<List<List<Map<String, Object>>>> perGroupRounds = new ArrayList<>();

        for (int g = 0; g < numGroups; g++) {
            String letter = letters[g];
            String groupName = "Bảng " + letter;
            List<TournamentTeamEntry> gTeams = groupLists.get(g);

            List<Map<String, Object>> gTeamNodes = new ArrayList<>();
            for (int idx = 0; idx < gTeams.size(); idx++) {
                gTeamNodes.add(teamNode(gTeams.get(idx).getTeamName(), gTeams.get(idx), idx + 1));
            }
            Map<String, Object> gInfo = new LinkedHashMap<>();
            gInfo.put("name", groupName);
            gInfo.put("letter", letter);
            gInfo.put("teams", gTeamNodes);
            groupsMeta.add(gInfo);

            // Sinh vòng tròn 1 lượt trong bảng
            List<TournamentTeamEntry> circle = new ArrayList<>(gTeams);
            if (circle.size() % 2 == 1) circle.add(null);
            int gRounds = Math.max(0, circle.size() - 1);
            if (gRounds > maxGroupRounds) maxGroupRounds = gRounds;

            List<List<Map<String, Object>>> roundsForGroup = new ArrayList<>();
            for (int r = 0; r < gRounds; r++) {
                List<Map<String, Object>> matches = new ArrayList<>();
                int m = 0;
                for (int i = 0; i < circle.size() / 2; i++) {
                    TournamentTeamEntry a = circle.get(i);
                    TournamentTeamEntry b = circle.get(circle.size() - 1 - i);
                    if (a == null || b == null) continue;
                    Map<String, Object> match = new LinkedHashMap<>();
                    match.put("matchId", "G" + letter + "-R" + (r + 1) + "-M" + (++m));
                    match.put("groupName", groupName);
                    match.put("teamA", teamNode(a.getTeamName(), a, null));
                    match.put("teamB", teamNode(b.getTeamName(), b, null));
                    match.put("scoreA", 0);
                    match.put("scoreB", 0);
                    match.put("status", "SCHEDULED");
                    match.put("winner", null);
                    matches.add(match);
                }
                if (circle.size() > 2) {
                    TournamentTeamEntry last = circle.remove(circle.size() - 1);
                    circle.add(1, last);
                }
                roundsForGroup.add(matches);
            }
            perGroupRounds.add(roundsForGroup);
        }

        List<Map<String, Object>> rounds = new ArrayList<>();
        for (int r = 0; r < maxGroupRounds; r++) {
            List<Map<String, Object>> combined = new ArrayList<>();
            for (int g = 0; g < numGroups; g++) {
                if (r < perGroupRounds.get(g).size()) {
                    combined.addAll(perGroupRounds.get(g).get(r));
                }
            }
            Map<String, Object> round = new LinkedHashMap<>();
            round.put("name", "Vòng Bảng - Lượt " + (r + 1));
            round.put("groupStage", true);
            round.put("matches", combined);
            rounds.add(round);
        }

        // Thêm vòng Knockout chờ sau vòng bảng
        if (numGroups == 2) {
            List<Map<String, Object>> sfMatches = new ArrayList<>();
            sfMatches.add(tbdMatch("BK1", "Nhất Bảng A", "Nhì Bảng B"));
            sfMatches.add(tbdMatch("BK2", "Nhất Bảng B", "Nhì Bảng A"));
            Map<String, Object> sf = new LinkedHashMap<>();
            sf.put("name", "Bán Kết");
            sf.put("matches", sfMatches);
            rounds.add(sf);

            Map<String, Object> fn = new LinkedHashMap<>();
            fn.put("name", "Chung Kết");
            fn.put("matches", List.of(tbdMatch("CK", "Thắng BK1", "Thắng BK2")));
            rounds.add(fn);
        } else if (numGroups == 3) {
            List<Map<String, Object>> sfMatches = new ArrayList<>();
            sfMatches.add(tbdMatch("BK1", "Nhất Bảng A", "Nhì Xuất Sắc"));
            sfMatches.add(tbdMatch("BK2", "Nhất Bảng B", "Nhất Bảng C"));
            Map<String, Object> sf = new LinkedHashMap<>();
            sf.put("name", "Bán Kết");
            sf.put("matches", sfMatches);
            rounds.add(sf);

            Map<String, Object> fn = new LinkedHashMap<>();
            fn.put("name", "Chung Kết");
            fn.put("matches", List.of(tbdMatch("CK", "Thắng BK1", "Thắng BK2")));
            rounds.add(fn);
        } else if (numGroups >= 4) {
            List<Map<String, Object>> qfMatches = new ArrayList<>();
            qfMatches.add(tbdMatch("TK1", "Nhất Bảng A", "Nhì Bảng B"));
            qfMatches.add(tbdMatch("TK2", "Nhất Bảng C", "Nhì Bảng D"));
            qfMatches.add(tbdMatch("TK3", "Nhất Bảng B", "Nhì Bảng A"));
            qfMatches.add(tbdMatch("TK4", "Nhất Bảng D", "Nhì Bảng C"));
            Map<String, Object> qf = new LinkedHashMap<>();
            qf.put("name", "Tứ Kết");
            qf.put("matches", qfMatches);
            rounds.add(qf);

            List<Map<String, Object>> sfMatches = new ArrayList<>();
            sfMatches.add(tbdMatch("BK1", "Thắng TK1", "Thắng TK2"));
            sfMatches.add(tbdMatch("BK2", "Thắng TK3", "Thắng TK4"));
            Map<String, Object> sf = new LinkedHashMap<>();
            sf.put("name", "Bán Kết");
            sf.put("matches", sfMatches);
            rounds.add(sf);

            Map<String, Object> fn = new LinkedHashMap<>();
            fn.put("name", "Chung Kết");
            fn.put("matches", List.of(tbdMatch("CK", "Thắng BK1", "Thắng BK2")));
            rounds.add(fn);
        }

        Map<String, Object> bracket = new LinkedHashMap<>();
        bracket.put("tournamentId", tournament.getId());
        bracket.put("title", tournament.getTitle());
        bracket.put("drawnAt", LocalDateTime.now().toString());
        bracket.put("method", aiSeedingMeta != null ? "AI_GROUP_BALANCING" : "GROUP_STAGE");
        bracket.put("teamCount", n);
        bracket.put("groupCount", numGroups);
        bracket.put("groups", groupsMeta);
        bracket.put("rounds", rounds);
        if (aiSeedingMeta != null) {
            bracket.put("aiSeeding", aiSeedingMeta);
        }

        try {
            tournament.setBracketJson(objectMapper.writeValueAsString(bracket));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Lỗi lưu lịch chia bảng."));
        }
        if (tournament.getStatus() == null || "OPEN".equalsIgnoreCase(tournament.getStatus()) || "FULL".equalsIgnoreCase(tournament.getStatus())) {
            tournament.setStatus("ONGOING");
        }
        tournamentRepository.save(tournament);
        notificationService.notify("ALL",
                "Đã bốc thăm chia " + numGroups + " bảng giải " + tournament.getTitle(),
                n + " đội đã được phân vào " + numGroups + " bảng đấu. Mở tab Nhánh đấu để xem chi tiết!",
                "TOURNAMENT", "/?tab=tournaments&tournamentId=" + tournament.getId());
        Integer cap = tournament.getTotalTeams();
        String countInfo = (cap != null && n < cap) ? (n + "/" + cap + " đội") : (n + " đội");
        return ResponseEntity.ok(Map.of(
                "message", "Bốc thăm chia " + numGroups + " bảng thành công cho " + countInfo + "!",
                "bracket", bracket));
    }

    private boolean isPlaceholderTeam(Map<String, Object> node) {
        if (node == null) return true;
        if (Boolean.TRUE.equals(node.get("tbd"))) return true;
        String name = String.valueOf(node.getOrDefault("name", "")).trim();
        return name.isEmpty()
                || name.startsWith("Thắng ")
                || name.startsWith("Nhất ")
                || name.startsWith("Nhì ");
    }

    private Map<String, Object> tbdMatch(String matchId, String labelA, String labelB) {
        Map<String, Object> nodeA = teamNode(labelA, null, null);
        nodeA.put("tbd", true);
        Map<String, Object> nodeB = teamNode(labelB, null, null);
        nodeB.put("tbd", true);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("matchId", matchId);
        m.put("teamA", nodeA);
        m.put("teamB", nodeB);
        m.put("scoreA", 0);
        m.put("scoreB", 0);
        m.put("status", "WAITING");
        m.put("winner", null);
        return m;
    }

    /** Nếu toàn bộ trận Vòng Bảng đã DONE, tự động tính BXH từng bảng và điền Nhất/Nhì bảng vào vòng Knock-out. */
    private void promoteGroupStageWinnersIfReady(Map<String, Object> bracket, List<Map<String, Object>> rounds) {
        if (bracket == null || rounds == null) return;
        Object rawGroups = bracket.get("groups");
        if (!(rawGroups instanceof List<?> groupList) || groupList.isEmpty()) return;

        boolean hasGroupRound = false;
        for (Map<String, Object> r : rounds) {
            if (!Boolean.TRUE.equals(r.get("groupStage")) && !String.valueOf(r.getOrDefault("name", "")).startsWith("Vòng Bảng")) continue;
            hasGroupRound = true;
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> ms = (List<Map<String, Object>>) r.get("matches");
            if (ms == null) continue;
            for (Map<String, Object> m : ms) {
                String st = String.valueOf(m.getOrDefault("status", ""));
                if (!"DONE".equals(st) && !"BYE".equals(st)) return;
            }
        }
        if (!hasGroupRound) return;

        Map<String, Map<String, int[]>> statsByGroup = new LinkedHashMap<>();
        for (Object gObj : groupList) {
            if (!(gObj instanceof Map<?, ?> gm)) continue;
            String gName = String.valueOf(gm.get("name"));
            Map<String, int[]> teamStats = new LinkedHashMap<>();
            if (gm.get("teams") instanceof List<?> gTeams) {
                for (Object tObj : gTeams) {
                    if (tObj instanceof Map<?, ?> tm && tm.get("name") != null) {
                        teamStats.put(String.valueOf(tm.get("name")), new int[]{0, 0, 0}); // pts, gd, gf
                    }
                }
            }
            statsByGroup.put(gName, teamStats);
        }

        for (Map<String, Object> r : rounds) {
            if (!Boolean.TRUE.equals(r.get("groupStage")) && !String.valueOf(r.getOrDefault("name", "")).startsWith("Vòng Bảng")) continue;
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> ms = (List<Map<String, Object>>) r.get("matches");
            if (ms == null) continue;
            for (Map<String, Object> m : ms) {
                if (!"DONE".equals(m.get("status"))) continue;
                String gName = m.get("groupName") != null ? String.valueOf(m.get("groupName")) : null;
                @SuppressWarnings("unchecked")
                Map<String, Object> ta = m.get("teamA") instanceof Map ? (Map<String, Object>) m.get("teamA") : null;
                @SuppressWarnings("unchecked")
                Map<String, Object> tb = m.get("teamB") instanceof Map ? (Map<String, Object>) m.get("teamB") : null;
                if (ta == null || tb == null) continue;
                String nA = String.valueOf(ta.get("name"));
                String nB = String.valueOf(tb.get("name"));
                int sA = parseInt(m.get("scoreA"));
                int sB = parseInt(m.get("scoreB"));
                Map<String, int[]> stMap = gName != null ? statsByGroup.get(gName) : null;
                if (stMap == null) continue;
                int[] aStat = stMap.computeIfAbsent(nA, k -> new int[]{0, 0, 0});
                int[] bStat = stMap.computeIfAbsent(nB, k -> new int[]{0, 0, 0});
                aStat[1] += (sA - sB); aStat[2] += sA;
                bStat[1] += (sB - sA); bStat[2] += sB;
                if (sA > sB) aStat[0] += 3;
                else if (sB > sA) bStat[0] += 3;
                else { aStat[0] += 1; bStat[0] += 1; }
            }
        }

        Map<String, String> qualifiers = new LinkedHashMap<>();
        List<Map.Entry<String, int[]>> runnerUps = new ArrayList<>();
        for (Map.Entry<String, Map<String, int[]>> entry : statsByGroup.entrySet()) {
            String gName = entry.getKey();
            List<Map.Entry<String, int[]>> ranked = new ArrayList<>(entry.getValue().entrySet());
            ranked.sort((x, y) -> {
                if (y.getValue()[0] != x.getValue()[0]) return Integer.compare(y.getValue()[0], x.getValue()[0]);
                if (y.getValue()[1] != x.getValue()[1]) return Integer.compare(y.getValue()[1], x.getValue()[1]);
                return Integer.compare(y.getValue()[2], x.getValue()[2]);
            });
            if (ranked.size() >= 1) qualifiers.put("Nhất " + gName, ranked.get(0).getKey());
            if (ranked.size() >= 2) {
                qualifiers.put("Nhì " + gName, ranked.get(1).getKey());
                runnerUps.add(ranked.get(1));
            }
        }
        if (!runnerUps.isEmpty()) {
            runnerUps.sort((x, y) -> Integer.compare(y.getValue()[0], x.getValue()[0]));
            qualifiers.put("Nhì Xuất Sắc", runnerUps.get(0).getKey());
        }

        for (Map<String, Object> r : rounds) {
            if (Boolean.TRUE.equals(r.get("groupStage")) || String.valueOf(r.getOrDefault("name", "")).startsWith("Vòng Bảng")) continue;
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> ms = (List<Map<String, Object>>) r.get("matches");
            if (ms == null) continue;
            for (Map<String, Object> m : ms) {
                for (String side : List.of("teamA", "teamB")) {
                    @SuppressWarnings("unchecked")
                    Map<String, Object> node = m.get(side) instanceof Map ? (Map<String, Object>) m.get(side) : null;
                    if (node == null) continue;
                    String label = String.valueOf(node.getOrDefault("name", "")).trim();
                    String realTeam = qualifiers.get(label);
                    if (realTeam != null) {
                        node.put("name", realTeam);
                        node.remove("tbd");
                        TeamFormService.FormRecord wf = teamFormService.formOf(realTeam);
                        node.put("form", wf.form());
                        node.put("record", wf.record());
                        node.put("winRate", wf.winRate());
                        promoteMatchIfReady(m, side);
                    }
                }
                if ("WAITING".equals(m.get("status"))) {
                    @SuppressWarnings("unchecked")
                    Map<String, Object> taCheck = m.get("teamA") instanceof Map ? (Map<String, Object>) m.get("teamA") : null;
                    @SuppressWarnings("unchecked")
                    Map<String, Object> tbCheck = m.get("teamB") instanceof Map ? (Map<String, Object>) m.get("teamB") : null;
                    if (taCheck != null && tbCheck != null && !Boolean.TRUE.equals(taCheck.get("tbd")) && !Boolean.TRUE.equals(tbCheck.get("tbd"))) {
                        m.put("status", "SCHEDULED");
                    }
                }
            }
        }
    }

    /**
     * Bốc thăm thật từ đội đã đăng ký:
     * - KNOCKOUT: xếp hạt giống theo THỨ TỰ ĐĂNG KÝ (đội đóng phí trước xếp trên),
     *   đội top được miễn khi lẻ lũy thừa 2.
     * - ROUND_ROBIN: vòng tròn 1 lượt (circle method), cho phép hòa.
     * Kết quả lưu vào bracketJson. Phong độ mỗi đội lấy live từ lịch sử thi đấu.
     */
    @PostMapping("/{id}/draw")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZER','OWNER')")
    public ResponseEntity<?> drawBracket(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, Object> body,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(tournament, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "🚫 Bạn không có quyền bốc thăm giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(tournament)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }
        List<TournamentTeamEntry> teams = tournament.getTeams() != null
                ? new ArrayList<>(tournament.getTeams())
                : new ArrayList<>();
        // Chỉ đội đã đóng phí (CONFIRMED) và đội Test (SIMULATED) được bốc thăm
        teams.removeIf(t -> "PENDING_PAYMENT".equals(t.getRegistrationStatus()));
        if (teams.size() < 2) {
            return ResponseEntity.badRequest().body(Map.of("message", "Cần ít nhất 2 đội đã đóng lệ phí mới bốc thăm được."));
        }
        // Hạt giống = thứ tự đăng ký (registeredAt tăng dần, null xếp cuối)
        teams.sort(Comparator.comparing(
                TournamentTeamEntry::getRegisteredAt,
                Comparator.nullsLast(Comparator.naturalOrder())));
        // Gắn phong độ live để hiển thị cùng hạt giống trong nhánh đấu
        enrichEntries(teams);

        Integer preferredGroupSize = null;
        if (body != null && body.get("groupSize") != null) {
            int gs = parseInt(body.get("groupSize"));
            if (gs == 3 || gs == 4) preferredGroupSize = gs;
        }
        boolean useAiSeeding = body == null || !Boolean.FALSE.equals(body.get("aiSeeding"));
        String seedingCriteria = body != null && body.get("seedingCriteria") != null
                ? String.valueOf(body.get("seedingCriteria")).trim().toUpperCase()
                : "AI_COMBINED";
        Map<String, Object> aiSeedingMeta = applyAiSeedingIfEnabled(
                teams, tournament.getFormat(), preferredGroupSize, useAiSeeding, seedingCriteria);

        if ("ROUND_ROBIN".equals(tournament.getFormat())) {
            return drawRoundRobin(tournament, teams, aiSeedingMeta);
        }
        if ("GROUP_STAGE".equals(tournament.getFormat())) {
            return drawGroupStage(tournament, teams, preferredGroupSize, aiSeedingMeta);
        }

        int n = teams.size();
        int p = 2;
        while (p < n) p *= 2;
        int byes = p - n;

        List<Map<String, Object>> rounds = new ArrayList<>();
        List<String> advancers = new ArrayList<>();
        List<Map<String, Object>> round1 = new ArrayList<>();

        for (int i = 0; i < byes; i++) {
            TournamentTeamEntry t = teams.get(i);
            Map<String, Object> byeTeam = teamNode(t.getTeamName(), t, i + 1);
            Map<String, Object> match = new LinkedHashMap<>();
            match.put("matchId", "R1-BYE" + (i + 1));
            match.put("bye", byeTeam);
            match.put("status", "BYE");
            match.put("winner", t.getTeamName());
            round1.add(match);
            advancers.add(t.getTeamName());
        }
        List<TournamentTeamEntry> rest = teams.subList(byes, n);
        int pairs = rest.size() / 2;
        for (int i = 0; i < pairs; i++) {
            TournamentTeamEntry a = rest.get(i);
            TournamentTeamEntry b = rest.get(rest.size() - 1 - i);
            String matchId = "R1-M" + (i + 1);
            Map<String, Object> match = new LinkedHashMap<>();
            match.put("matchId", matchId);
            match.put("teamA", teamNode(a.getTeamName(), a, byes + i + 1));
            match.put("teamB", teamNode(b.getTeamName(), b, n - i));
            match.put("scoreA", 0);
            match.put("scoreB", 0);
            match.put("status", "SCHEDULED");
            match.put("winner", null);
            round1.add(match);
            advancers.add("Thắng " + matchId);
        }
        // Trường hợp lẻ đội (không thể xảy ra với công thức trên, nhưng phòng thủ)
        if (rest.size() % 2 == 1) {
            TournamentTeamEntry leftover = rest.get(pairs);
            Map<String, Object> match = new LinkedHashMap<>();
            match.put("matchId", "R1-BYE" + (byes + 1));
            match.put("bye", teamNode(leftover.getTeamName(), leftover, null));
            match.put("status", "BYE");
            match.put("winner", leftover.getTeamName());
            round1.add(match);
            advancers.add(leftover.getTeamName());
        }

        Map<String, Object> r1 = new LinkedHashMap<>();
        r1.put("name", roundName(p));
        r1.put("matches", round1);
        rounds.add(r1);

        int remaining = p / 2;
        int roundIdx = 2;
        List<String> slots = advancers;
        while (remaining >= 2) {
            List<Map<String, Object>> matches = new ArrayList<>();
            List<String> next = new ArrayList<>();
            for (int i = 0; i + 1 < slots.size(); i += 2) {
                String matchId = "R" + roundIdx + "-M" + (i / 2 + 1);
                Map<String, Object> teamA = new LinkedHashMap<>();
                teamA.put("name", slots.get(i));
                teamA.put("tbd", true);
                Map<String, Object> teamB = new LinkedHashMap<>();
                teamB.put("name", slots.get(i + 1));
                teamB.put("tbd", true);
                Map<String, Object> match = new LinkedHashMap<>();
                match.put("matchId", matchId);
                match.put("teamA", teamA);
                match.put("teamB", teamB);
                match.put("scoreA", 0);
                match.put("scoreB", 0);
                match.put("status", "TBD");
                match.put("winner", null);
                matches.add(match);
                next.add("Thắng " + matchId);
            }
            Map<String, Object> round = new LinkedHashMap<>();
            round.put("name", roundName(remaining));
            round.put("matches", matches);
            rounds.add(round);
            slots = next;
            remaining /= 2;
            roundIdx++;
        }

        Map<String, Object> bracket = new LinkedHashMap<>();
        bracket.put("tournamentId", tournament.getId());
        bracket.put("title", tournament.getTitle());
        bracket.put("drawnAt", LocalDateTime.now().toString());
        bracket.put("method", aiSeedingMeta != null ? "AI_ELO_SEEDING" : "SEEDED_REGISTRATION");
        bracket.put("teamCount", n);
        bracket.put("rounds", rounds);
        if (aiSeedingMeta != null) {
            bracket.put("aiSeeding", aiSeedingMeta);
        }

        try {
            tournament.setBracketJson(objectMapper.writeValueAsString(bracket));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Lỗi lưu kết quả bốc thăm."));
        }
        if (tournament.getStatus() == null || "OPEN".equalsIgnoreCase(tournament.getStatus()) || "FULL".equalsIgnoreCase(tournament.getStatus())) {
            tournament.setStatus("ONGOING");
        }
        tournamentRepository.save(tournament);
        scopedActivityNotifyService.notifyTournamentParticipants(
                tournament, me,
                "Đã bốc thăm giải " + tournament.getTitle(),
                "Nhánh đấu " + n + " đội đã được BTC bốc thăm. Mở tab Nhánh đấu để xem các cặp đấu.",
                "TOURNAMENT"
        );
        Integer cap = tournament.getTotalTeams();
        String countInfo = (cap != null && n < cap) ? (n + "/" + cap + " đội") : (n + " đội");
        String byeInfo = byes > 0 ? (" (" + byes + " đội hạt giống được miễn vòng 1 - BYE)") : "";
        return ResponseEntity.ok(Map.of(
                "message", "Bốc thăm thành công cho " + countInfo + byeInfo + "!",
                "bracket", bracket));
    }

    /**
     * Gọi AI Service (/api/v1/ai/tournament-seeding) để phân nhóm hạt giống theo ELO & phong độ.
     * Có cơ chế fallback an toàn về thứ tự đăng ký nếu AI Service không khả dụng.
     */
    private Map<String, Object> applyAiSeedingIfEnabled(
            List<TournamentTeamEntry> teams,
            String format,
            Integer preferredGroupSize,
            boolean aiEnabled,
            String seedingCriteria) {
        if (!aiEnabled || teams == null || teams.size() < 2) return null;
        try {
            String aiBase = System.getenv("AI_SERVICE_URL");
            if (aiBase == null || aiBase.isBlank()) {
                aiBase = "http://localhost:8000";
            }
            aiBase = aiBase.replaceAll("/+$", "");

            List<Map<String, Object>> payloadTeams = new ArrayList<>();
            for (int idx = 0; idx < teams.size(); idx++) {
                TournamentTeamEntry t = teams.get(idx);
                TeamFormService.FormRecord wf = teamFormService.formOf(t.getTeamName());
                int wins = 0;
                int losses = 0;
                if (wf.record() != null && wf.record().contains("-")) {
                    String[] parts = wf.record().split("-");
                    if (parts.length >= 3) {
                        wins = parseInt(parts[0].replaceAll("\\D", ""));
                        losses = parseInt(parts[2].replaceAll("\\D", ""));
                    }
                }
                int estElo = 1200 + (wins - losses) * 25 + (t.getSimulated() != null && t.getSimulated() ? 0 : 15);
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("name", t.getTeamName());
                item.put("elo_rating", estElo);
                item.put("win_rate", wf.winRate());
                item.put("played", wf.played());
                item.put("wins", wins);
                item.put("recent_form", wf.form() != null ? wf.form() : "");
                payloadTeams.add(item);
            }

            Map<String, Object> reqBody = new LinkedHashMap<>();
            reqBody.put("tournament_format", format != null ? format : "KNOCKOUT");
            reqBody.put("seeding_criteria", seedingCriteria != null ? seedingCriteria : "AI_COMBINED");
            if ("GROUP_STAGE".equalsIgnoreCase(format)) {
                int n = teams.size();
                int numG = (preferredGroupSize != null && (preferredGroupSize == 3 || preferredGroupSize == 4))
                        ? Math.max(n >= 4 ? 2 : 1, Math.min(8, (int) Math.round((double) n / preferredGroupSize)))
                        : (n >= 24 ? 8 : (n >= 12 ? 4 : (n >= 4 ? 2 : 1)));
                reqBody.put("num_groups", numG);
            }
            reqBody.put("teams", payloadTeams);

            java.net.http.HttpClient client = java.net.http.HttpClient.newBuilder()
                    .connectTimeout(java.time.Duration.ofSeconds(2))
                    .build();
            java.net.http.HttpRequest httpReq = java.net.http.HttpRequest.newBuilder()
                    .uri(java.net.URI.create(aiBase + "/api/v1/ai/tournament-seeding"))
                    .timeout(java.time.Duration.ofSeconds(3))
                    .header("Content-Type", "application/json")
                    .POST(java.net.http.HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(reqBody)))
                    .build();

            java.net.http.HttpResponse<String> resp = client.send(httpReq, java.net.http.HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) return null;

            @SuppressWarnings("unchecked")
            Map<String, Object> parsed = objectMapper.readValue(resp.body(), Map.class);
            @SuppressWarnings("unchecked")
            List<String> orderedNames = (List<String>) parsed.get("ordered_names");
            if (orderedNames != null && !orderedNames.isEmpty()) {
                Map<String, Integer> rankOrder = new HashMap<>();
                for (int i = 0; i < orderedNames.size(); i++) {
                    rankOrder.put(orderedNames.get(i), i);
                }
                teams.sort(Comparator.comparingInt(t -> rankOrder.getOrDefault(t.getTeamName(), Integer.MAX_VALUE)));
            }

            Map<String, Object> meta = new LinkedHashMap<>();
            meta.put("enabled", true);
            meta.put("method", "AI_ELO_FORM");
            meta.put("seedingCriteria", seedingCriteria);
            meta.put("balanceScore", parsed.get("balance_score"));
            meta.put("potCount", parsed.get("pot_count"));
            meta.put("summary", parsed.get("summary"));
            return meta;
        } catch (Exception ignored) {
            return null;
        }
    }

    /**
     * Xóa toàn bộ đội Test đã giả lập (giữ nguyên đội đăng ký thật).
     * Dùng để dọn sau demo. Kèm reset nhánh đấu vì danh sách đã đổi.
     */
    @org.springframework.transaction.annotation.Transactional
    @DeleteMapping("/{id}/simulated-teams")
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZER','OWNER')")
    public ResponseEntity<?> clearSimulatedTeams(@PathVariable Long id, @AuthenticationPrincipal User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(tournament, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(tournament)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }
        List<TournamentTeamEntry> teams = tournament.getTeams() != null
                ? tournament.getTeams()
                : new ArrayList<>();
        int before = teams.size();
        teams.removeIf(t -> Boolean.TRUE.equals(t.getSimulated())
                || "SIMULATED".equals(t.getRegistrationStatus()));
        int removed = before - teams.size();
        tournament.setRegisteredTeams(teams.size());
        // Đội đã đổi -> xoá kết quả cũ trước khi bốc thăm lại.
        clearTournamentResults(tournament.getId());
        tournament.setBracketJson(null);
        tournamentRepository.save(tournament);
        return ResponseEntity.ok(Map.of(
                "message", "Đã xóa " + removed + " đội Test, giữ lại " + teams.size() + " đội thật.",
                "removed", removed,
                "registeredTeams", tournament.getRegisteredTeams()));
    }

    /**
     * Rút 1 đội khỏi giải TRƯỚC khi bốc thăm.
     * Nếu giải đã bốc thăm chia nhánh, chặn xóa thẳng và hướng dẫn Thế chỗ hoặc Xử thua 0-3.
     */
    @org.springframework.transaction.annotation.Transactional
    @DeleteMapping("/{id}/teams")
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZER','OWNER')")
    public ResponseEntity<?> withdrawTeamBeforeDraw(
            @PathVariable Long id,
            @RequestParam String teamName,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        Tournament t = tournamentRepository.findById(id).orElse(null);
        if (t == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(t, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "🚫 Bạn không có quyền rút đội của giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(t)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc, không thể chỉnh sửa."));
        }
        if (t.getBracketJson() != null && !t.getBracketJson().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Giải đã bốc thăm chia nhánh. Không thể rút đội trực tiếp — hãy chọn Thế chỗ đội hoặc Xử thua 0-3."));
        }
        List<TournamentTeamEntry> currentList = t.getTeams() != null ? new ArrayList<>(t.getTeams()) : new ArrayList<>();
        boolean removed = currentList.removeIf(team ->
                team.getTeamName() != null && team.getTeamName().equalsIgnoreCase(teamName.trim()));
        if (!removed) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy đội: " + teamName));
        }
        t.setTeams(currentList);
        int confirmedCount = (int) currentList.stream()
                .filter(x -> !"PENDING_PAYMENT".equalsIgnoreCase(x.getRegistrationStatus()))
                .count();
        t.setRegisteredTeams(confirmedCount);
        if ("FULL".equalsIgnoreCase(t.getStatus()) || "CLOSED".equalsIgnoreCase(t.getStatus())) {
            t.setStatus("OPEN");
        }
        tournamentRepository.save(t);
        notificationService.notify("ALL",
                "Đội " + teamName + " rút khỏi giải " + t.getTitle(),
                "Giải hiện còn " + confirmedCount + "/" + t.getTotalTeams() + " đội. Cổng đăng ký đang mở lại để nhận đội bổ sung.",
                "TOURNAMENT", "/?tab=tournaments&tournamentId=" + t.getId());
        return ResponseEntity.ok(Map.of(
                "message", "Đã rút đội " + teamName + " khỏi giải. Hiện có " + confirmedCount + "/" + t.getTotalTeams() + " đội.",
                "registeredTeams", confirmedCount,
                "status", t.getStatus()));
    }

    /**
     * Thế chỗ một đội đã đăng ký (hoạt động cả trước và sau khi bốc thăm).
     * Nếu đã bốc thăm, tự động cập nhật tên đội mới vào toàn bộ nhánh đấu và lịch thi đấu.
     */
    @org.springframework.transaction.annotation.Transactional
    @PutMapping("/{id}/teams/replace")
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZER','OWNER')")
    public ResponseEntity<?> replaceTeam(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        Tournament t = tournamentRepository.findById(id).orElse(null);
        if (t == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(t, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "🚫 Bạn không có quyền thế chỗ đội trong giải đấu này."));
        }
        if (isTournamentClosed(t)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu đã kết thúc, không thể chỉnh sửa."));
        }
        String oldName = String.valueOf(body.getOrDefault("oldTeamName", "")).trim();
        String newName = String.valueOf(body.getOrDefault("newTeamName", "")).trim();
        if (oldName.isEmpty() || newName.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng nhập đầy đủ tên đội cũ và tên đội thế chỗ."));
        }
        List<TournamentTeamEntry> currentList = t.getTeams() != null ? new ArrayList<>(t.getTeams()) : new ArrayList<>();
        TournamentTeamEntry target = currentList.stream()
                .filter(team -> team.getTeamName() != null && team.getTeamName().equalsIgnoreCase(oldName))
                .findFirst().orElse(null);
        if (target == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy đội: " + oldName));
        }
        boolean duplicate = currentList.stream().anyMatch(team ->
                team != target && team.getTeamName() != null && team.getTeamName().equalsIgnoreCase(newName));
        if (duplicate) {
            return ResponseEntity.badRequest().body(Map.of("message", "Tên đội \"" + newName + "\" đã tồn tại trong giải."));
        }
        String actualOldName = target.getTeamName();
        target.setTeamName(newName);
        if (body.get("captainName") != null && !String.valueOf(body.get("captainName")).trim().isEmpty()) {
            target.setCaptainName(String.valueOf(body.get("captainName")).trim());
        }
        if (body.get("captainPhone") != null) {
            target.setCaptainPhone(String.valueOf(body.get("captainPhone")).trim());
        }
        if (body.get("memberCount") != null) {
            int mc = parseInt(body.get("memberCount"));
            if (mc > 0) target.setMemberCount(mc);
        }
        if (body.get("memberNames") != null) {
            target.setMemberNames(String.valueOf(body.get("memberNames")).trim());
        }
        target.setSimulated(false);
        target.setRegistrationStatus("CONFIRMED");
        t.setTeams(currentList);

        if (t.getBracketJson() != null && !t.getBracketJson().isBlank()) {
            try {
                Map<String, Object> bracket = objectMapper.readValue(
                        t.getBracketJson(),
                        new com.fasterxml.jackson.core.type.TypeReference<Map<String, Object>>() {});
                @SuppressWarnings("unchecked")
                List<Map<String, Object>> rounds = (List<Map<String, Object>>) bracket.get("rounds");
                if (rounds != null) {
                    for (Map<String, Object> round : rounds) {
                        @SuppressWarnings("unchecked")
                        List<Map<String, Object>> matches = (List<Map<String, Object>>) round.get("matches");
                        if (matches == null) continue;
                        for (Map<String, Object> m : matches) {
                            for (String key : List.of("teamA", "teamB", "bye")) {
                                Object rawNode = m.get(key);
                                if (rawNode instanceof Map) {
                                    @SuppressWarnings("unchecked")
                                    Map<String, Object> node = (Map<String, Object>) rawNode;
                                    if (actualOldName.equals(node.get("name"))) {
                                        node.put("name", newName);
                                    }
                                }
                            }
                            if (actualOldName.equals(m.get("winner"))) {
                                m.put("winner", newName);
                            }
                        }
                    }
                }
                t.setBracketJson(objectMapper.writeValueAsString(bracket));
            } catch (Exception e) {
                return ResponseEntity.internalServerError().body(Map.of("message", "Lỗi cập nhật nhánh đấu khi thế chỗ."));
            }
        }
        tournamentRepository.save(t);
        notificationService.notify("ALL",
                "Thế chỗ đội giải " + t.getTitle(),
                "Đội \"" + newName + "\" đã thế chỗ \"" + actualOldName + "\" trong nhánh đấu.",
                "TOURNAMENT", "/?tab=tournaments&tournamentId=" + t.getId());
        return ResponseEntity.ok(Map.of(
                "message", "Đã thế chỗ đội \"" + actualOldName + "\" bằng \"" + newName + "\" thành công!",
                "oldTeamName", actualOldName,
                "newTeamName", newName));
    }

    /**
     * Xử thua bỏ cuộc (Walkover 0-3) cho một đội sau khi đã bốc thăm chia nhánh.
     * Tất cả các trận chưa đá của đội này sẽ bị xử thua 0-3 và tự động đẩy đối thủ đi tiếp (nếu là Knockout).
     */
    @org.springframework.transaction.annotation.Transactional
    @PostMapping("/{id}/teams/forfeit")
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZER','OWNER')")
    public ResponseEntity<?> forfeitTeam(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        Tournament t = tournamentRepository.findById(id).orElse(null);
        if (t == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(t, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "🚫 Bạn không có quyền xử thua đội trong giải đấu này."));
        }
        if (isTournamentClosed(t)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu đã kết thúc, không thể chỉnh sửa."));
        }
        if (t.getBracketJson() == null || t.getBracketJson().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải chưa bốc thăm, hãy dùng chức năng Rút đội."));
        }
        String teamName = String.valueOf(body.getOrDefault("teamName", "")).trim();
        if (teamName.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Thiếu tên đội cần xử thua."));
        }
        List<TournamentTeamEntry> currentList = t.getTeams() != null ? new ArrayList<>(t.getTeams()) : new ArrayList<>();
        TournamentTeamEntry target = currentList.stream()
                .filter(team -> team.getTeamName() != null && team.getTeamName().equalsIgnoreCase(teamName))
                .findFirst().orElse(null);
        if (target == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy đội: " + teamName));
        }
        String actualName = target.getTeamName();
        target.setRegistrationStatus("FORFEITED");

        int forfeitedMatches = 0;
        boolean isRoundRobin = "ROUND_ROBIN".equalsIgnoreCase(t.getFormat());
        try {
            Map<String, Object> bracket = objectMapper.readValue(
                    t.getBracketJson(),
                    new com.fasterxml.jackson.core.type.TypeReference<Map<String, Object>>() {});
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> rounds = (List<Map<String, Object>>) bracket.get("rounds");
            if (rounds != null) {
                for (Map<String, Object> round : rounds) {
                    String roundName = String.valueOf(round.getOrDefault("name", "Vòng đấu"));
                    @SuppressWarnings("unchecked")
                    List<Map<String, Object>> matches = (List<Map<String, Object>>) round.get("matches");
                    if (matches == null) continue;
                    for (Map<String, Object> m : matches) {
                        String st = String.valueOf(m.getOrDefault("status", ""));
                        if ("DONE".equals(st) || "BYE".equals(st)) continue;
                        @SuppressWarnings("unchecked")
                        Map<String, Object> teamA = m.get("teamA") instanceof Map ? (Map<String, Object>) m.get("teamA") : null;
                        @SuppressWarnings("unchecked")
                        Map<String, Object> teamB = m.get("teamB") instanceof Map ? (Map<String, Object>) m.get("teamB") : null;
                        if (teamA == null || teamB == null) continue;
                        String nameA = String.valueOf(teamA.getOrDefault("name", ""));
                        String nameB = String.valueOf(teamB.getOrDefault("name", ""));
                        boolean isA = actualName.equals(nameA);
                        boolean isB = actualName.equals(nameB);
                        if (!isA && !isB) continue;
                        if ((isA && Boolean.TRUE.equals(teamB.get("tbd"))) || (isB && Boolean.TRUE.equals(teamA.get("tbd")))) {
                            continue;
                        }
                        int scoreA = isA ? 0 : 3;
                        int scoreB = isB ? 0 : 3;
                        String winner = isA ? nameB : nameA;
                        String matchId = String.valueOf(m.get("matchId"));

                        m.put("scoreA", scoreA);
                        m.put("scoreB", scoreB);
                        m.put("winner", winner);
                        m.put("status", "DONE");
                        m.put("forfeitedTeam", actualName);
                        forfeitedMatches++;

                        matchResultRepository.save(MatchResult.builder()
                                .tournamentId(t.getId())
                                .matchId(matchId)
                                .roundName(roundName)
                                .teamA(nameA)
                                .teamB(nameB)
                                .scoreA(scoreA)
                                .scoreB(scoreB)
                                .winner(winner)
                                .notes("Xử thua bỏ cuộc 0-3 (Walkover)")
                                .build());

                        if (!isRoundRobin && winner != null) {
                            String slot = "Thắng " + matchId;
                            TeamFormService.FormRecord wf = teamFormService.formOf(winner);
                            for (Map<String, Object> rNext : rounds) {
                                @SuppressWarnings("unchecked")
                                List<Map<String, Object>> nextMatches = (List<Map<String, Object>>) rNext.get("matches");
                                if (nextMatches == null) continue;
                                for (Map<String, Object> nm : nextMatches) {
                                    for (String side : List.of("teamA", "teamB")) {
                                        @SuppressWarnings("unchecked")
                                        Map<String, Object> node = nm.get(side) instanceof Map ? (Map<String, Object>) nm.get(side) : null;
                                        if (node != null && Boolean.TRUE.equals(node.get("tbd")) && slot.equals(node.get("name"))) {
                                            node.put("fromMatchId", matchId);
                                            node.put("name", winner);
                                            node.put("form", wf.form());
                                            node.put("record", wf.record());
                                            node.put("winRate", wf.winRate());
                                            node.remove("tbd");
                                            promoteMatchIfReady(nm, side);
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            t.setBracketJson(objectMapper.writeValueAsString(bracket));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Lỗi xử lý bỏ cuộc trên nhánh đấu."));
        }
        t.setTeams(currentList);
        tournamentRepository.save(t);
        notificationService.notify("ALL",
                "Đội " + actualName + " bỏ cuộc tại " + t.getTitle(),
                "BTC đã xử thua 0-3 cho " + forfeitedMatches + " trận chưa đấu của " + actualName + ".",
                "TOURNAMENT", "/?tab=tournaments&tournamentId=" + t.getId());
        return ResponseEntity.ok(Map.of(
                "message", "Đã xử thua bỏ cuộc (0-3) cho \"" + actualName + "\" ở " + forfeitedMatches + " trận chưa đấu!",
                "forfeitedMatches", forfeitedMatches));
    }

    private static Integer parseInt(Object raw) {
        if (raw == null) return 0;
        try { return Math.max(0, Integer.parseInt(String.valueOf(raw).trim())); }
        catch (NumberFormatException e) { return 0; }
    }

    private static Integer parseScore(Object raw) {        if (raw == null) return null;
        try {
            int v = Integer.parseInt(String.valueOf(raw).trim());
            return v >= 0 ? v : null;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * Nhập kết quả một trận (BTC/ADMIN): lưu MatchResult, cập nhật nhánh đấu
     * (đẩy đội thắng vào vòng sau). Phong độ hai đội tự cập nhật từ lịch sử.
     */
    @PostMapping("/{id}/matches")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZER','OWNER')")
    public ResponseEntity<?> saveMatchResult(@PathVariable Long id, @RequestBody Map<String, Object> body, @AuthenticationPrincipal User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(tournament, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(tournament)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }
        if (tournament.getBracketJson() == null || tournament.getBracketJson().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải chưa bốc thăm nên chưa thể nhập kết quả."));
        }
        String matchId = String.valueOf(body.getOrDefault("matchId", "")).trim();
        Integer scoreA = parseScore(body.get("scoreA"));
        Integer scoreB = parseScore(body.get("scoreB"));
        if (matchId.isEmpty() || scoreA == null || scoreB == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Thiếu mã trận hoặc tỷ số không hợp lệ (số nguyên >= 0)."));
        }

        // Thống kê chi tiết trận (thẻ, thay người, MVP) — không bắt buộc
        int yca = parseInt(body.get("yellowCardsA"));
        int ycb = parseInt(body.get("yellowCardsB"));
        int rca = parseInt(body.get("redCardsA"));
        int rcb = parseInt(body.get("redCardsB"));
        int suba = parseInt(body.get("substitutionsA"));
        int subb = parseInt(body.get("substitutionsB"));
        String mvp = body.get("mvpPlayer") == null ? null : String.valueOf(body.get("mvpPlayer")).trim();
        if (mvp != null && mvp.isEmpty()) mvp = null;
        String notes = body.get("notes") == null ? null : String.valueOf(body.get("notes")).trim();
        if (notes != null && notes.isEmpty()) notes = null;
        boolean isGroupMatch = matchId != null && matchId.startsWith("G");
        if (scoreA.equals(scoreB) && !"ROUND_ROBIN".equals(tournament.getFormat()) && !isGroupMatch) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vòng Knockout cần phân thắng bại, không nhận tỷ số hòa."));
        }

        Map<String, Object> bracket;
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> parsed = objectMapper.readValue(tournament.getBracketJson(), Map.class);
            bracket = parsed;
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Dữ liệu nhánh đấu bị lỗi."));
        }

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rounds = (List<Map<String, Object>>) bracket.get("rounds");
        Map<String, Object> target = null;
        String roundName = null;
        outer:
        for (Map<String, Object> round : rounds) {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> matches = (List<Map<String, Object>>) round.get("matches");
            for (Map<String, Object> m : matches) {
                if (matchId.equals(m.get("matchId"))) {
                    target = m;
                    roundName = String.valueOf(round.get("name"));
                    break outer;
                }
            }
        }
        if (target == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy trận " + matchId + " trong nhánh đấu."));
        }
        String targetSt = String.valueOf(target.get("status"));
        if (!"SCHEDULED".equals(targetSt) && !"WAITING".equals(targetSt) && !"TBD".equals(targetSt)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Trận này không thể nhập điểm (đã đá hoặc miễn vòng)."));
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> teamA = (Map<String, Object>) target.get("teamA");
        @SuppressWarnings("unchecked")
        Map<String, Object> teamB = (Map<String, Object>) target.get("teamB");
        if (isPlaceholderTeam(teamA) || isPlaceholderTeam(teamB)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Cặp đấu chưa đủ 2 đội thật."));
        }
        String nameA = String.valueOf(teamA.get("name"));
        String nameB = String.valueOf(teamB.get("name"));
        // Phong độ TRƯỚC trận: tính từ các kết quả đã lưu (trận này chưa lưu nên chưa tính vào).
        TeamFormService.FormRecord beforeA = teamFormService.formOf(nameA);
        TeamFormService.FormRecord beforeB = teamFormService.formOf(nameB);
        String winner = scoreA.equals(scoreB) ? null : (scoreA > scoreB ? nameA : nameB);

        // 0. Ghi nhận cầu thủ ghi bàn/kiến tạo (optional) + đối chiếu tổng bàn
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> scorers = body.get("scorers") instanceof List
                ? (List<Map<String, Object>>) body.get("scorers")
                : List.of();
        int sumA = 0;
        int sumB = 0;
        List<GoalEvent> goalEvents = new ArrayList<>();
        for (Map<String, Object> s : scorers) {
            String player = String.valueOf(s.getOrDefault("playerName", "")).trim();
            String team = String.valueOf(s.getOrDefault("teamName", "")).trim();
            if (player.isEmpty() || team.isEmpty()) continue;
            int g = parseScore(s.get("goals")) != null ? parseScore(s.get("goals")) : 0;
            int ast = parseScore(s.get("assists")) != null ? parseScore(s.get("assists")) : 0;
            if (g < 0 || ast < 0 || (g == 0 && ast == 0)) continue;
            if (!team.equals(nameA) && !team.equals(nameB)) {
                return ResponseEntity.badRequest().body(Map.of("message", "Cầu thủ " + player + " thuộc đội lạ (" + team + "), không có trong trận này."));
            }
            if (team.equals(nameA)) sumA += g;
            else sumB += g;
            goalEvents.add(GoalEvent.builder()
                    .tournamentId(tournament.getId())
                    .matchId(matchId)
                    .playerName(player)
                    .teamName(team)
                    .goals(g)
                    .assists(ast)
                    .build());
        }
        if (!goalEvents.isEmpty() && (sumA != scoreA || sumB != scoreB)) {
            return ResponseEntity.badRequest().body(Map.of("message",
                    "Tổng bàn cầu thủ (" + nameA + " " + sumA + ", " + nameB + " " + sumB
                            + ") lệch tỷ số đội (" + scoreA + "-" + scoreB + "). Kiểm tra lại."));
        }

        // 1. Cập nhật trận trong nhánh
        target.put("scoreA", scoreA);
        target.put("scoreB", scoreB);
        target.put("winner", winner);
        target.put("status", "DONE");

        // 2. Đẩy đội thắng vào vòng sau (ô "Thắng {matchId}") — không áp dụng trận hòa
        String slot = "Thắng " + matchId;
        if (winner != null) {
        for (Map<String, Object> round : rounds) {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> matches = (List<Map<String, Object>>) round.get("matches");
            for (Map<String, Object> m : matches) {
                for (String side : List.of("teamA", "teamB")) {
                    @SuppressWarnings("unchecked")
                    Map<String, Object> node = (Map<String, Object>) m.get(side);
                    if (node != null && slot.equals(String.valueOf(node.getOrDefault("name", "")).trim())) {
                        node.put("fromMatchId", matchId); // để "Huỷ kết quả" tìm lại được ô này
                        node.put("name", winner);
                        // Danh dau o nay den tu tran nao -> undo tim lai duoc o (truoc day
                        // undo tim theo ten "Thang {matchId}" nhung ten da bi ghi de
                        // bang ten doi thang -> o vong sau giu nguyen doi cu, bang chinh sai).
                        node.put("fromMatchId", matchId);
                        // Trận cha đã đủ 2 đội thì phải chuyển sang SCHEDULED để BTC nhập
                        // tỷ số được — trước đây nó kẹt ở TBD nên bán chung kết KHÔNG
                        // bao giờ nhập tay được (chỉ mở nút "Giả lập kết quả").
                        TeamFormService.FormRecord wf = winner.equals(nameA) ? beforeA : beforeB;
                        node.put("form", wf.form());
                        node.put("record", wf.record());
                        node.put("winRate", wf.winRate());
                        node.remove("tbd");
                        promoteMatchIfReady(m, side); // sau khi xoa tbd => ca 2 doi da xac dinh
                    }
                }
            }
        }
        }

        // Lưu lịch sử + nhánh đấu + cầu thủ ghi bàn. Hệ thống không dùng điểm Elo:
        // phong độ luôn được tính live từ các bản ghi này nên không cần cộng dồn.
        matchResultRepository.save(MatchResult.builder()
                .tournamentId(tournament.getId())
                .matchId(matchId)
                .roundName(roundName)
                .teamA(nameA)
                .teamB(nameB)
                .scoreA(scoreA)
                .scoreB(scoreB)
                .winner(winner)
                .yellowCardsA(yca)
                .yellowCardsB(ycb)
                .redCardsA(rca)
                .redCardsB(rcb)
                .substitutionsA(suba)
                .substitutionsB(subb)
                .mvpPlayer(mvp)
                .notes(notes)
                .build());
        if (!goalEvents.isEmpty()) {
            goalEventRepository.saveAll(goalEvents);
        }
        promoteGroupStageWinnersIfReady(bracket, rounds);
        if (rounds != null && !rounds.isEmpty()) {
            Map<String, Object> lastRound = rounds.get(rounds.size() - 1);
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> lastMatches = (List<Map<String, Object>>) lastRound.get("matches");
            if (lastMatches != null && lastMatches.size() == 1) {
                Map<String, Object> finalMatch = lastMatches.get(0);
                if ("DONE".equals(finalMatch.get("status")) && finalMatch.get("winner") != null) {
                    tournament.setStatus("COMPLETED");
                }
            }
        }
        try {
            tournament.setBracketJson(objectMapper.writeValueAsString(bracket));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Lỗi lưu nhánh đấu."));
        }
        tournamentRepository.save(tournament);

        // Phong độ SAU trận (vừa lưu xong nên đã tính trận này vào)
        TeamFormService.FormRecord afterA = teamFormService.formOf(nameA);
        TeamFormService.FormRecord afterB = teamFormService.formOf(nameB);
        List<Map<String, Object>> formChanges = List.of(
                Map.of("team", (Object) nameA, "before", (Object) beforeA.toMap(), "after", (Object) afterA.toMap()),
                Map.of("team", (Object) nameB, "before", (Object) beforeB.toMap(), "after", (Object) afterB.toMap()));
        String resultTitle = winner != null
                ? "Kết quả " + matchId + ": " + winner + " thắng " + scoreA + "-" + scoreB
                : "Kết quả " + matchId + ": hòa " + scoreA + "-" + scoreB;
        notificationService.notify("ALL",
                resultTitle,
                nameA + " " + scoreA + "-" + scoreB + " " + nameB + " (" + tournament.getTitle() + "). Lịch sử thi đấu đã cập nhật!",
                "MATCH", "/?tab=tournaments&tournamentId=" + tournament.getId());
        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("message", "Đã lưu kết quả " + nameA + " " + scoreA + "-" + scoreB + " " + nameB + "!");
        resp.put("winner", winner);
        resp.put("formChanges", formChanges);
        resp.put("bracket", bracket);
        return ResponseEntity.ok(resp);
    }

    /**
     * Huỷ kết quả một trận đã đánh: xóa bản ghi kết quả và cầu thủ ghi bàn,
     * đưa trận về trạng thái SCHEDULED để BTC nhập lại. Phong độ tính live từ
     * các trận còn lại nên tự đúng, không cần hoàn điểm.
     * Chỉ cho phép khi các trận vòng sau chưa có kết quả (để không phá nhánh đấu).
     */
    @DeleteMapping("/{id}/matches/{matchId}")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZER','OWNER')")
    public ResponseEntity<?> undoMatchResult(@PathVariable Long id, @PathVariable String matchId, @AuthenticationPrincipal User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(tournament, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(tournament)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }
        if (tournament.getBracketJson() == null || tournament.getBracketJson().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải chưa bốc thăm nên chưa có kết quả nào."));
        }
        Map<String, Object> bracket;
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> parsed = objectMapper.readValue(tournament.getBracketJson(), Map.class);
            bracket = parsed;
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Dữ liệu nhánh đấu bị lỗi."));
        }

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rounds = (List<Map<String, Object>>) bracket.get("rounds");
        Map<String, Object> target = null;
        int targetRoundIdx = -1;
        outer:
        for (int ri = 0; ri < rounds.size(); ri++) {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> matches = (List<Map<String, Object>>) rounds.get(ri).get("matches");
            for (Map<String, Object> m : matches) {
                if (matchId.equals(m.get("matchId"))) {
                    target = m;
                    targetRoundIdx = ri;
                    break outer;
                }
            }
        }
        if (target == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy trận " + matchId + " trong nhánh đấu."));
        }
        if (!"DONE".equals(target.get("status"))) {
            return ResponseEntity.badRequest().body(Map.of("message", "Trận này chưa có kết quả để huỷ."));
        }
        // Chặn huỷ khi vòng sau đã có kết quả — nhánh đấu đã đi tiếp thì không tháo ngược an toàn.
        // Vòng tròn: các vòng độc lập nhau nên vẫn sửa được kết quả vòng trước.
        if (!"ROUND_ROBIN".equals(tournament.getFormat())) {
            for (int ri = targetRoundIdx + 1; ri < rounds.size(); ri++) {
                @SuppressWarnings("unchecked")
                List<Map<String, Object>> laterMatches = (List<Map<String, Object>>) rounds.get(ri).get("matches");
                for (Map<String, Object> m : laterMatches) {
                    if ("DONE".equals(m.get("status"))) {
                        return ResponseEntity.badRequest().body(Map.of("message",
                                "Không thể huỷ vì trận " + m.get("matchId")
                                        + " ở vòng sau đã có kết quả. Hãy huỷ từ vòng sau trở đi trước."));
                    }
                }
            }
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> teamA = (Map<String, Object>) target.get("teamA");
        @SuppressWarnings("unchecked")
        Map<String, Object> teamB = (Map<String, Object>) target.get("teamB");
        String nameA = teamA != null ? String.valueOf(teamA.get("name")) : "?";
        String nameB = teamB != null ? String.valueOf(teamB.get("name")) : "?";
        String oldScore = target.get("scoreA") + "-" + target.get("scoreB");

        // 1. Xóa bản ghi kết quả trận này (nếu có). Phong độ tính live nên tự đúng.
        matchResultRepository
                .findFirstByTournamentIdAndMatchIdOrderByPlayedAtDesc(tournament.getId(), matchId)
                .ifPresent(matchResultRepository::delete);

        // 2. Xóa cầu thủ ghi bàn của trận này.
        int goalsRemoved = goalEventRepository.findByTournamentIdAndMatchId(tournament.getId(), matchId).size();
        goalEventRepository.deleteAll(goalEventRepository.findByTournamentIdAndMatchId(tournament.getId(), matchId));

        // 3. Knockout: trả ô "Thắng {matchId}" ở vòng sau về trạng thái chờ.
        String slot = "Thắng " + matchId;
        for (Map<String, Object> round : rounds) {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> matches = (List<Map<String, Object>>) round.get("matches");
            for (Map<String, Object> m : matches) {
                for (String side : List.of("teamA", "teamB")) {
                    @SuppressWarnings("unchecked")
                    Map<String, Object> node = (Map<String, Object>) m.get(side);
                    // Tim o theo danh dau fromMatchId (fallback ve ten "Thang ...").
                    if (node != null && (matchId.equals(node.get("fromMatchId"))
                            || slot.equals(node.get("name")))) {
                        node.put("name", slot);
                        node.put("tbd", true);
                        node.remove("fromMatchId");
                        node.remove("form");
                        node.remove("record");
                        node.remove("winRate");
                    }
                }
            }
        }

        // 4. Đưa trận về SCHEDULED, giữ nguyên lịch đã xếp (ngày/giờ/sân).
        target.remove("scoreA");
        target.remove("scoreB");
        target.remove("winner");
        target.put("status", "SCHEDULED");

        try {
            tournament.setBracketJson(objectMapper.writeValueAsString(bracket));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Lỗi lưu nhánh đấu."));
        }
        tournamentRepository.save(tournament);

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("message", "Đã huỷ kết quả " + nameA + " " + oldScore
                + " " + nameB + ". Trận mở lại để nhập kết quả mới.");
        resp.put("matchId", matchId);
        resp.put("goalEventsRemoved", goalsRemoved);
        resp.put("bracket", bracket);
        return ResponseEntity.ok(resp);
    }

    /**
     * Hoãn hoặc dời lịch một trận đấu lẻ trong nhánh đấu / lịch thi đấu.
     * - action = "POSTPONE": đánh dấu trận ở trạng thái POSTPONED kèm lý do.
     * - action = "RESCHEDULE": cập nhật ngày/giờ/sân mới (kiểm tra chống trùng lịch trong giải)
     *   và khôi phục trạng thái READY/PENDING để tiếp tục thi đấu.
     */
    @PostMapping("/{id}/matches/{matchId}/postpone")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZER','OWNER')")
    public ResponseEntity<?> postponeOrRescheduleMatch(
            @PathVariable Long id,
            @PathVariable String matchId,
            @RequestBody(required = false) Map<String, Object> body,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }
        if (!canManageTournament(tournament, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền điều chỉnh lịch giải đấu này."));
        }
        if (isTournamentClosed(tournament)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu đã kết thúc, không thể chỉnh sửa."));
        }
        if (tournament.getBracketJson() == null || tournament.getBracketJson().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải chưa bốc thăm nên chưa có trận đấu."));
        }

        Map<String, Object> bracket;
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> parsed = objectMapper.readValue(tournament.getBracketJson(), Map.class);
            bracket = parsed;
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Dữ liệu nhánh đấu bị lỗi."));
        }

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rounds = (List<Map<String, Object>>) bracket.get("rounds");
        if (rounds == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Nhánh đấu không có dữ liệu vòng đấu."));
        }

        Map<String, Object> target = null;
        outerFind:
        for (Map<String, Object> r : rounds) {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> matches = (List<Map<String, Object>>) r.get("matches");
            if (matches == null) continue;
            for (Map<String, Object> m : matches) {
                if (matchId.equals(m.get("matchId"))) {
                    target = m;
                    break outerFind;
                }
            }
        }
        if (target == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy trận " + matchId + "."));
        }
        String currentStatus = String.valueOf(target.getOrDefault("status", ""));
        if ("DONE".equals(currentStatus) || "BYE".equals(currentStatus)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không thể hoãn hoặc dời lịch trận đã hoàn tất."));
        }

        Map<String, Object> req = body != null ? body : Map.of();
        String newDate = req.get("matchDate") != null ? String.valueOf(req.get("matchDate")).trim() : "";
        String newSlot = req.get("timeSlot") != null ? String.valueOf(req.get("timeSlot")).trim() : "";
        String newSub = req.get("subPitch") != null ? String.valueOf(req.get("subPitch")).trim() : "";
        String reason = req.get("reason") != null ? String.valueOf(req.get("reason")).trim() : "";
        String action = req.get("action") != null ? String.valueOf(req.get("action")).trim().toUpperCase() : "";

        boolean isReschedule = "RESCHEDULE".equals(action) || (!newDate.isEmpty() && !newSlot.isEmpty());
        if (isReschedule) {
            if (newDate.isEmpty() || newSlot.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng chọn đầy đủ ngày và khung giờ mới."));
            }
            String checkSub = !newSub.isEmpty()
                    ? newSub
                    : String.valueOf(target.getOrDefault("subPitch", ""));

            for (Map<String, Object> r : rounds) {
                @SuppressWarnings("unchecked")
                List<Map<String, Object>> matches = (List<Map<String, Object>>) r.get("matches");
                if (matches == null) continue;
                for (Map<String, Object> m : matches) {
                    if (matchId.equals(m.get("matchId")) || "BYE".equals(m.get("status")) || "POSTPONED".equals(m.get("status"))) {
                        continue;
                    }
                    String mDate = String.valueOf(m.getOrDefault("matchDate", ""));
                    String mSlot = String.valueOf(m.getOrDefault("timeSlot", ""));
                    String mSub = String.valueOf(m.getOrDefault("subPitch", ""));
                    if (newDate.equals(mDate) && checkSub.equalsIgnoreCase(mSub) && isSlotOverlapping(newSlot, mSlot)) {
                        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                                "message", "Khung giờ " + newSlot + " ngày " + newDate + " (" + checkSub + ") đã trùng với trận " + m.get("matchId") + "."
                        ));
                    }
                }
            }

            target.put("matchDate", newDate);
            target.put("timeSlot", newSlot);
            if (!newSub.isEmpty()) {
                target.put("subPitch", newSub);
                String basePitch = tournament.getPitchName() != null ? tournament.getPitchName() : "";
                target.put("pitchName", basePitch.isEmpty() ? newSub : (basePitch + " - " + newSub));
            }
            @SuppressWarnings("unchecked")
            Map<String, Object> teamA = (Map<String, Object>) target.get("teamA");
            @SuppressWarnings("unchecked")
            Map<String, Object> teamB = (Map<String, Object>) target.get("teamB");
            boolean ready = teamA != null && teamB != null
                    && !Boolean.TRUE.equals(teamA.get("tbd"))
                    && !Boolean.TRUE.equals(teamB.get("tbd"));
            String prev = target.get("previousStatus") != null ? String.valueOf(target.get("previousStatus")) : "";
            target.put("status", (!prev.isEmpty() && !"POSTPONED".equals(prev)) ? prev : (ready ? "READY" : "PENDING"));
            target.remove("previousStatus");
            if (!reason.isEmpty()) {
                target.put("postponeReason", "Đã dời lịch: " + reason);
            } else {
                target.remove("postponeReason");
            }
        } else {
            if (!"POSTPONED".equals(currentStatus)) {
                target.put("previousStatus", currentStatus.isEmpty() ? "READY" : currentStatus);
            }
            target.put("status", "POSTPONED");
            target.put("postponeReason", reason.isEmpty() ? "Tạm hoãn theo quyết định Ban Tổ Chức" : reason);
            target.put("postponedAt", java.time.LocalDateTime.now().toString());
        }

        try {
            tournament.setBracketJson(objectMapper.writeValueAsString(bracket));
            tournamentRepository.save(tournament);
            scopedActivityNotifyService.notifyTournamentParticipants(
                    tournament, me,
                    isReschedule ? ("Dời lịch trận " + matchId) : ("Tạm hoãn trận " + matchId),
                    isReschedule
                            ? ("Trận " + matchId + " giải \"" + tournament.getTitle() + "\" đã dời sang " + newDate + " (" + newSlot + ").")
                            : ("Trận " + matchId + " giải \"" + tournament.getTitle() + "\" đã tạm hoãn" + (reason.isEmpty() ? "." : ": " + reason)),
                    "MATCH"
            );
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Không lưu được lịch trận đấu."));
        }

        return ResponseEntity.ok(Map.of(
                "message", isReschedule
                        ? ("Đã dời lịch trận " + matchId + " sang " + newDate + " (" + newSlot + ").")
                        : ("Đã chuyển trận " + matchId + " sang trạng thái Tạm hoãn."),
                "matchId", matchId,
                "match", target,
                "bracket", bracket
        ));
    }

    /**
     * Nút "Giả lập kết quả (Test)": tự random tỷ số cho mọi trận đang SCHEDULED
     * (đi đúng thứ tự vòng để đội thắng đi tiếp), ghi MatchResult + cầu thủ ghi
     * bàn ngẫu nhiên từ đội hình thật, lưu nhánh đấu. Demo BXH, phong độ, vua phá
     * lưới mà không cần nhập tay. Trận đã DONE giữ nguyên. Vô địch → giải COMPLETED.
     */
    @org.springframework.transaction.annotation.Transactional
    @PostMapping("/{id}/simulate-results")
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZER','OWNER')")
    public ResponseEntity<?> simulateResults(
            @PathVariable Long id,
            @RequestParam(required = false, defaultValue = "false") boolean nextStageOnly,
            @AuthenticationPrincipal User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(tournament, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(tournament)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));

        // 1. Kiểm tra quân số & danh sách đội
        if (tournament.getTeams() == null || tournament.getTeams().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu chưa có đội bóng nào tham gia để giả lập kết quả."));
        }

        // 2. Kiểm tra lệ phí thi đấu: không được còn đội nợ lệ phí
        long pendingPaymentCount = tournament.getTeams().stream()
                .filter(t -> "PENDING_PAYMENT".equalsIgnoreCase(t.getRegistrationStatus()))
                .count();
        if (pendingPaymentCount > 0) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Giải đấu còn " + pendingPaymentCount + " đội chưa xác nhận hoàn tất lệ phí. Vui lòng xác nhận lệ phí trước khi thi đấu."
            ));
        }

        // 3. Kiểm tra số lượng đội theo điều lệ
        int confirmedCount = countConfirmedTeams(tournament);
        int requiredTeams = tournament.getTotalTeams() != null && tournament.getTotalTeams() > 0 ? tournament.getTotalTeams() : 2;
        if (confirmedCount < requiredTeams && confirmedCount < 2) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Giải đấu chưa đủ số lượng đội theo điều lệ (" + confirmedCount + "/" + requiredTeams + " đội)."
            ));
        }

        if (tournament.getBracketJson() == null || tournament.getBracketJson().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải chưa bốc thăm nên chưa có trận nào để giả lập."));
        }
        Map<String, Object> bracket;
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> parsed = objectMapper.readValue(tournament.getBracketJson(), Map.class);
            bracket = parsed;
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Dữ liệu nhánh đấu bị lỗi."));
        }

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rounds = (List<Map<String, Object>>) bracket.get("rounds");
        if (rounds == null || rounds.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Nhánh đấu chưa có vòng nào."));
        }

        boolean isLeague = "ROUND_ROBIN".equals(tournament.getFormat());
        promoteGroupStageWinnersIfReady(bracket, rounds);

        // 4. Kiểm tra tính tuần tự: vòng trước phải hoàn tất 100% trước khi giả lập vòng kế tiếp
        if (nextStageOnly) {
            int targetRoundIdx = -1;
            for (int rIdx = 0; rIdx < rounds.size(); rIdx++) {
                Map<String, Object> r = rounds.get(rIdx);
                @SuppressWarnings("unchecked")
                List<Map<String, Object>> ms = (List<Map<String, Object>>) r.get("matches");
                if (ms == null) continue;
                boolean hasPlayable = false;
                for (Map<String, Object> checkM : ms) {
                    String checkSt = String.valueOf(checkM.get("status"));
                    if (!"SCHEDULED".equals(checkSt) && !"TBD".equals(checkSt) && !"WAITING".equals(checkSt)) continue;
                    @SuppressWarnings("unchecked")
                    Map<String, Object> ta = (Map<String, Object>) checkM.get("teamA");
                    @SuppressWarnings("unchecked")
                    Map<String, Object> tb = (Map<String, Object>) checkM.get("teamB");
                    if (!isPlaceholderTeam(ta) && !isPlaceholderTeam(tb)) {
                        hasPlayable = true;
                        break;
                    }
                }
                if (hasPlayable) {
                    targetRoundIdx = rIdx;
                    break;
                }
            }

            if (targetRoundIdx > 0) {
                for (int prevIdx = 0; prevIdx < targetRoundIdx; prevIdx++) {
                    Map<String, Object> prevRound = rounds.get(prevIdx);
                    @SuppressWarnings("unchecked")
                    List<Map<String, Object>> prevMatches = (List<Map<String, Object>>) prevRound.get("matches");
                    if (prevMatches == null) continue;
                    for (Map<String, Object> pm : prevMatches) {
                        String st = String.valueOf(pm.get("status"));
                        if (!"DONE".equals(st) && !"BYE".equals(st)) {
                            String prevName = String.valueOf(prevRound.getOrDefault("name", "Vòng " + (prevIdx + 1)));
                            return ResponseEntity.badRequest().body(Map.of(
                                    "message", "Không thể giả lập vòng tiếp theo vì " + prevName + " vẫn còn trận đấu chưa hoàn thành kết quả."
                            ));
                        }
                    }
                }
            }
        }

        // Đội hình thật (nếu đội chưa khai) để ghi bàn ngẫu nhiên cho vua phá lưới
        Map<String, List<String>> rosters = new HashMap<>();
        if (tournament.getTeams() != null) {
            for (TournamentTeamEntry t : tournament.getTeams()) {
                if (t.getTeamName() == null) continue;
                List<String> members = new ArrayList<>();
                if (t.getMemberNames() != null) {
                    for (String m : t.getMemberNames().split(",")) {
                        String n = m.trim();
                        if (!n.isEmpty()) members.add(n);
                    }
                }
                rosters.put(t.getTeamName(), members);
            }
        }

        ThreadLocalRandom rnd = ThreadLocalRandom.current();
        int simulated = 0;
        List<GoalEvent> goalEvents = new ArrayList<>();
        String currentSimulatedStage = null;

        LocalDate simBaseDate = LocalDate.now();
        if (tournament.getStartDate() != null && !tournament.getStartDate().isBlank()) {
            try {
                simBaseDate = LocalDate.parse(tournament.getStartDate().trim().substring(0, 10));
            } catch (Exception ignored) {
            }
        }
        String defaultPitch = (tournament.getPitchName() != null && !tournament.getPitchName().isBlank())
                ? tournament.getPitchName()
                : (tournament.getLocation() != null && !tournament.getLocation().isBlank() ? tournament.getLocation() : "Sân Trung Tâm");
        String[][] simSlots = {
            {"17:00", "18:30"},
            {"18:30", "20:00"},
            {"20:00", "21:30"}
        };

        for (int roundIdx = 0; roundIdx < rounds.size(); roundIdx++) {
            Map<String, Object> round = rounds.get(roundIdx);
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> matches = (List<Map<String, Object>>) round.get("matches");
            if (matches == null) continue;

            // Kiem tra xem vong nay co tran nao san sang da khong
            boolean hasPlayableInThisRound = false;
            for (Map<String, Object> checkM : matches) {
                String checkSt = String.valueOf(checkM.get("status"));
                if (!"SCHEDULED".equals(checkSt) && !"TBD".equals(checkSt) && !"WAITING".equals(checkSt)) continue;
                @SuppressWarnings("unchecked")
                Map<String, Object> ta = (Map<String, Object>) checkM.get("teamA");
                @SuppressWarnings("unchecked")
                Map<String, Object> tb = (Map<String, Object>) checkM.get("teamB");
                if (!isPlaceholderTeam(ta) && !isPlaceholderTeam(tb)) {
                    hasPlayableInThisRound = true;
                    break;
                }
            }

            if (!hasPlayableInThisRound) {
                continue; // Vong nay da thi dau xong hoac chua co doi
            }

            currentSimulatedStage = String.valueOf(round.getOrDefault("name", "Vòng đấu"));
            int simulatedInThisRound = 0;

            for (Map<String, Object> m : matches) {
                // Trận chờ (TBD/WAITING) nhưng đã đủ 2 đội (do vòng trước điền vào) vẫn đá được
                String mSt = String.valueOf(m.get("status"));
                if (!"SCHEDULED".equals(mSt) && !"TBD".equals(mSt) && !"WAITING".equals(mSt)) continue;
                @SuppressWarnings("unchecked")
                Map<String, Object> teamA = (Map<String, Object>) m.get("teamA");
                @SuppressWarnings("unchecked")
                Map<String, Object> teamB = (Map<String, Object>) m.get("teamB");
                if (isPlaceholderTeam(teamA) || isPlaceholderTeam(teamB)) {
                    continue;
                }
                String nameA = String.valueOf(teamA.get("name"));
                String nameB = String.valueOf(teamB.get("name"));
                int scoreA = rnd.nextInt(5);
                int scoreB = rnd.nextInt(5);
                boolean allowDraw = isLeague || Boolean.TRUE.equals(round.get("groupStage"))
                        || String.valueOf(round.getOrDefault("name", "")).startsWith("Vòng Bảng");
                if (!allowDraw) {
                    int guard = 0;
                    while (scoreA == scoreB && guard++ < 10) {
                        scoreA = rnd.nextInt(5);
                        scoreB = rnd.nextInt(5);
                    }
                    if (scoreA == scoreB) scoreA++;
                }
                String winner = scoreA > scoreB ? nameA : (scoreB > scoreA ? nameB : null);
                String matchId = String.valueOf(m.get("matchId"));

                m.put("scoreA", scoreA);
                m.put("scoreB", scoreB);
                m.put("winner", winner);
                m.put("status", "DONE");

                // Tự động gán ngày, giờ & sân cho trận chưa có lịch khi giả lập
                Object existingDate = m.get("matchDate");
                Object existingStart = m.get("startTime");
                if (existingDate == null || String.valueOf(existingDate).isBlank() || "null".equals(String.valueOf(existingDate))) {
                    int dayOffset = (roundIdx * 2) + (simulatedInThisRound / simSlots.length);
                    m.put("matchDate", simBaseDate.plusDays(dayOffset).toString());
                }
                if (existingStart == null || String.valueOf(existingStart).isBlank() || "null".equals(String.valueOf(existingStart))) {
                    String[] slot = simSlots[simulatedInThisRound % simSlots.length];
                    m.put("startTime", slot[0]);
                    m.put("endTime", slot[1]);
                    m.put("timeSlot", slot[0] + " - " + slot[1]);
                } else if (m.get("timeSlot") == null || String.valueOf(m.get("timeSlot")).isBlank()) {
                    Object existingEnd = m.get("endTime");
                    m.put("timeSlot", existingEnd != null ? existingStart + " - " + existingEnd : String.valueOf(existingStart));
                }
                Object existingPitch = m.get("pitchName");
                if (existingPitch == null || String.valueOf(existingPitch).isBlank() || "null".equals(String.valueOf(existingPitch))) {
                    m.put("pitchName", defaultPitch);
                }

                // Đẩy đội thắng vào vòng sau (khớp logic nhập tay)
                if (winner != null) {
                    String slot = "Thắng " + matchId;
                    for (Map<String, Object> r2 : rounds) {
                        @SuppressWarnings("unchecked")
                        List<Map<String, Object>> ms2 = (List<Map<String, Object>>) r2.get("matches");
                        if (ms2 == null) continue;
                        for (Map<String, Object> mm : ms2) {
                            for (String side : List.of("teamA", "teamB")) {
                                @SuppressWarnings("unchecked")
                                Map<String, Object> node = (Map<String, Object>) mm.get(side);
                                if (node != null && slot.equals(String.valueOf(node.getOrDefault("name", "")).trim())) {
                                    node.put("name", winner);
                                    TeamFormService.FormRecord wf = teamFormService.formOf(winner);
                                    node.put("form", wf.form());
                                    node.put("record", wf.record());
                                    node.put("winRate", wf.winRate());
                                    node.remove("tbd");
                                    promoteMatchIfReady(mm, side); // sau khi xoa tbd => ca 2 doi da xac dinh
                                }
                            }
                        }
                    }
                }

                matchResultRepository.save(MatchResult.builder()
                        .tournamentId(tournament.getId())
                        .matchId(matchId)
                        .roundName(String.valueOf(round.getOrDefault("name", "")))
                        .teamA(nameA)
                        .teamB(nameB)
                        .scoreA(scoreA)
                        .scoreB(scoreB)
                        .winner(winner)
                        .build());

                // Ghi bàn ngẫu nhiên từ đội hình để demo vua phá lưới
                Map<String, Integer> scorersA = randomScorers(nameA, rosters.getOrDefault(nameA, List.of()), scoreA, rnd);
                Map<String, Integer> scorersB = randomScorers(nameB, rosters.getOrDefault(nameB, List.of()), scoreB, rnd);
                List<Map<String, Object>> matchScorers = new ArrayList<>();
                for (Map.Entry<String, Integer> e : scorersA.entrySet()) {
                    goalEvents.add(GoalEvent.builder()
                            .tournamentId(tournament.getId()).matchId(matchId)
                            .teamName(nameA).playerName(e.getKey())
                            .goals(e.getValue()).assists(0).build());
                    matchScorers.add(Map.of("teamName", nameA, "playerName", e.getKey(), "goals", e.getValue()));
                }
                for (Map.Entry<String, Integer> e : scorersB.entrySet()) {
                    goalEvents.add(GoalEvent.builder()
                            .tournamentId(tournament.getId()).matchId(matchId)
                            .teamName(nameB).playerName(e.getKey())
                            .goals(e.getValue()).assists(0).build());
                    matchScorers.add(Map.of("teamName", nameB, "playerName", e.getKey(), "goals", e.getValue()));
                }
                m.put("scorers", matchScorers);
                simulated++;
                simulatedInThisRound++;
            }

            promoteGroupStageWinnersIfReady(bracket, rounds);

            // Neu chi gia lap tung giai doan (nextStageOnly) va vong nay da gia lap tran -> dung ngay de BTC xem ket qua
            if (nextStageOnly && simulatedInThisRound > 0) {
                break;
            }
        }
        if (!goalEvents.isEmpty()) {
            goalEventRepository.saveAll(goalEvents);
        }
        promoteGroupStageWinnersIfReady(bracket, rounds);
        if (rounds != null && !rounds.isEmpty()) {
            Map<String, Object> lastRound = rounds.get(rounds.size() - 1);
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> lastMatches = (List<Map<String, Object>>) lastRound.get("matches");
            if (lastMatches != null && lastMatches.size() == 1) {
                Map<String, Object> finalMatch = lastMatches.get(0);
                if ("DONE".equals(finalMatch.get("status")) && finalMatch.get("winner") != null) {
                    tournament.setStatus("COMPLETED");
                }
            }
        }
        try {
            tournament.setBracketJson(objectMapper.writeValueAsString(bracket));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Lỗi lưu nhánh đấu."));
        }

        // Vô địch: trận duy nhất vòng cuối đã xong và có đội thắng
        String champion = null;
        Map<String, Object> lastRound = rounds.get(rounds.size() - 1);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> lastMatches = (List<Map<String, Object>>) lastRound.get("matches");
        if (lastMatches != null && lastMatches.size() == 1) {
            Map<String, Object> finalMatch = lastMatches.get(0);
            if ("DONE".equals(finalMatch.get("status")) && finalMatch.get("winner") != null) {
                champion = String.valueOf(finalMatch.get("winner"));
                tournament.setStatus("COMPLETED");
            }
        }
        if (champion == null && simulated > 0 && "OPEN".equalsIgnoreCase(tournament.getStatus())) {
            tournament.setStatus("ONGOING");
        }
        tournamentRepository.save(tournament);

        if (simulated == 0) {
            return ResponseEntity.ok(Map.of(
                    "message", "Tất cả các trận đấu của giải đã hoàn tất (hoặc chưa đủ đội xếp cặp).",
                    "simulated", 0,
                    "champion", champion != null ? champion : "",
                    "completed", champion != null,
                    "bracket", bracket));
        }
        String msg;
        if (nextStageOnly && currentSimulatedStage != null) {
            msg = "Đã giả lập xong " + currentSimulatedStage + " (" + simulated + " trận)."
                    + (champion != null ? " Vô địch: " + champion + "!" : " Các đội thắng đã tiến vào vòng tiếp theo!");
        } else {
            msg = "Đã giả lập toàn giải (" + simulated + " trận)."
                    + (champion != null ? " Vô địch: " + champion + "!" : "");
        }
        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("message", msg);
        resp.put("simulated", simulated);
        resp.put("stage", currentSimulatedStage != null ? currentSimulatedStage : "");
        resp.put("champion", champion != null ? champion : "");
        resp.put("completed", champion != null);
        resp.put("bracket", bracket);
        return ResponseEntity.ok(resp);
    }

    /** Lấy danh sách thành viên đăng ký của từng đội trong giải. */
    private Map<String, List<String>> extractRosters(Tournament tournament) {
        Map<String, List<String>> rosters = new HashMap<>();
        if (tournament != null && tournament.getTeams() != null) {
            for (TournamentTeamEntry t : tournament.getTeams()) {
                if (t.getTeamName() == null) continue;
                List<String> members = new ArrayList<>();
                if (t.getMemberNames() != null) {
                    for (String m : t.getMemberNames().split(",")) {
                        String n = m.trim();
                        if (!n.isEmpty()) members.add(n);
                    }
                }
                rosters.put(t.getTeamName(), members);
            }
        }
        return rosters;
    }

    /** Chia ngẫu nhiên số bàn cho các thành viên (không đội hình thì dùng số áo). */
    private static Map<String, Integer> randomScorers(
            String teamName, List<String> roster, int goals, ThreadLocalRandom rnd) {
        Map<String, Integer> out = new LinkedHashMap<>();
        int[] shirts = {7, 9, 10, 11, 8, 19, 20, 4};
        for (int i = 0; i < goals; i++) {
            String scorer;
            if (roster != null && !roster.isEmpty()) {
                scorer = roster.get(rnd.nextInt(roster.size()));
            } else {
                scorer = SIM_FAMILY.get(rnd.nextInt(SIM_FAMILY.size())) + " "
                        + SIM_MIDDLE.get(rnd.nextInt(SIM_MIDDLE.size())) + " "
                        + SIM_GIVEN.get(rnd.nextInt(SIM_GIVEN.size()));
            }
            out.put(scorer, out.getOrDefault(scorer, 0) + 1);
        }
        return out;
    }

    /**
     * BXH Vua phá lưới của một giải (gộp bàn + kiến tạo theo cầu thủ).
     */
    @GetMapping("/{id}/scorers")
    public ResponseEntity<?> getScorers(@PathVariable Long id) {
        if (!tournamentRepository.existsById(id)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }
        return ResponseEntity.ok(aggregateScorers(goalEventRepository.findByTournamentId(id)));
    }

    /**
     * Top Vua phá lưới toàn hệ thống (dùng cho widget trang chủ).
     */
    @GetMapping("/scorers/top")
    public ResponseEntity<?> topScorers(@RequestParam(defaultValue = "5") int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 20));
        List<Map<String, Object>> all = aggregateScorers(goalEventRepository.findAll());
        return ResponseEntity.ok(all.subList(0, Math.min(safeLimit, all.size())));
    }

    private List<Map<String, Object>> aggregateScorers(List<GoalEvent> events) {
        Map<String, Map<String, Object>> byPlayer = new LinkedHashMap<>();
        for (GoalEvent e : events) {
            String key = e.getPlayerName() + "||" + e.getTeamName();
            Map<String, Object> row = byPlayer.computeIfAbsent(key, k -> {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("playerName", e.getPlayerName());
                m.put("teamName", e.getTeamName());
                m.put("goals", 0);
                m.put("assists", 0);
                return m;
            });
            row.put("goals", (Integer) row.get("goals") + (e.getGoals() != null ? e.getGoals() : 0));
            row.put("assists", (Integer) row.get("assists") + (e.getAssists() != null ? e.getAssists() : 0));
        }
        List<Map<String, Object>> list = new ArrayList<>(byPlayer.values());
        list.sort((a, b) -> {
            int c = Integer.compare((Integer) b.get("goals"), (Integer) a.get("goals"));
            if (c != 0) return c;
            return Integer.compare((Integer) b.get("assists"), (Integer) a.get("assists"));
        });
        int rank = 1;
        for (Map<String, Object> row : list) {
            row.put("rank", rank++);
        }
        return list;
    }

    /**
     * Xếp lịch thi đấu tự động cho nhánh đã bốc thăm: mỗi trận có ngày,
     * giờ và sân; các vòng cách nhau số ngày cấu hình. Body optional:
     * { startDate, matchesPerDay (mặc định 2), daysBetweenRounds (mặc định 2),
     *   startHour (mặc định 17), matchMinutes (mặc định 120) }.
     */
    @PostMapping("/{id}/schedule")
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZER','OWNER')")
    public ResponseEntity<?> generateSchedule(@PathVariable Long id, @RequestBody(required = false) Map<String, Object> body, @AuthenticationPrincipal User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(tournament, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(tournament)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }
        if (tournament.getBracketJson() == null || tournament.getBracketJson().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải chưa bốc thăm nên chưa thể xếp lịch."));
        }
        Map<String, Object> req = body != null ? body : Map.of();
        String startStr = String.valueOf(req.getOrDefault("startDate",
                tournament.getStartDate() != null ? tournament.getStartDate() : "")).trim();
        LocalDate day;
        try {
            day = LocalDate.parse(startStr);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("message", "Ngày bắt đầu không hợp lệ (cần yyyy-MM-dd)."));
        }
        int perDay = toPositiveInt(req.get("matchesPerDay"), 2);
        int gapDays = toNonNegativeInt(req.get("daysBetweenRounds"), 2);
        int startHour = toPositiveInt(req.get("startHour"), 17);
        int minutes = toPositiveInt(req.get("matchMinutes"), 120);
        String pitch = tournament.getPitchName() != null && !tournament.getPitchName().isBlank()
                ? tournament.getPitchName() : (tournament.getLocation() != null ? tournament.getLocation() : "Sân BTC");

        // Lấy danh sách sân con (A1, A2...) của cụm sân đăng cai để xoay vòng và tránh trùng lịch đặt sân
        com.turfzone.model.Pitch hostPitch = pitchRepository.findAll().stream()
                .filter(p -> p.getName() != null && tournament.getPitchName() != null
                        && p.getName().trim().equalsIgnoreCase(tournament.getPitchName().trim()))
                .findFirst().orElse(null);

        List<String> subPitches = new ArrayList<>();
        if (req.get("subPitches") instanceof List<?> rawSubs) {
            for (Object o : rawSubs) {
                if (o != null && !String.valueOf(o).trim().isEmpty()) {
                    subPitches.add(String.valueOf(o).trim());
                }
            }
        }
        if (subPitches.isEmpty() && hostPitch != null && hostPitch.getPitchTypes() != null) {
            List<String> pts = hostPitch.getPitchTypes();
            for (int idx = 0; idx < pts.size(); idx++) {
                String pt = pts.get(idx);
                if (pt != null && !pt.trim().isEmpty()) {
                    String clean = pt.trim();
                    subPitches.add(clean.matches("(?i)^P\\d+.*") ? clean : ("P" + (idx + 1) + " · " + clean));
                }
            }
        }
        if (subPitches.isEmpty()) {
            subPitches.add("P1 · " + pitch);
        }

        List<com.turfzone.model.Booking> activeBookings = hostPitch != null
                ? bookingRepository.findByPitchId(hostPitch.getId()).stream()
                        .filter(b -> b.getStatus() == null || !"CANCELLED".equalsIgnoreCase(b.getStatus()))
                        .toList()
                : List.of();

        Map<String, Object> bracket;
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> parsed = objectMapper.readValue(tournament.getBracketJson(), Map.class);
            bracket = parsed;
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Dữ liệu nhánh đấu bị lỗi."));
        }

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rounds = (List<Map<String, Object>>) bracket.get("rounds");
        int scheduled = 0;
        DateTimeFormatter fmt = DateTimeFormatter.ofPattern("HH:mm");
        List<String[]> usedMatchSlots = new ArrayList<>(); // [date, timeSlot, subPitch]

        for (Map<String, Object> round : rounds) {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> matches = (List<Map<String, Object>>) round.get("matches");
            int roundDayOffset = 0;
            int maxDayOffsetInRound = 0;

            for (Map<String, Object> m : matches) {
                if ("BYE".equals(m.get("status"))) continue;
                String chosenDate = null;
                String chosenTime = null;
                String chosenSub = subPitches.get(0);

                outerSearch:
                for (int dOff = roundDayOffset; dOff < roundDayOffset + 14; dOff++) {
                    LocalDate candidateDate = day.plusDays(dOff);
                    String dateStr = candidateDate.toString();
                    for (int sIdx = 0; sIdx < perDay; sIdx++) {
                        LocalTime from = LocalTime.of(startHour % 24, 0).plusMinutes((long) sIdx * minutes);
                        LocalTime to = from.plusMinutes(minutes);
                        String timeStr = fmt.format(from) + " - " + fmt.format(to);
                        for (int pIdx = 0; pIdx < subPitches.size(); pIdx++) {
                            String sub = subPitches.get((scheduled + pIdx) % subPitches.size());
                            boolean matchConflict = usedMatchSlots.stream().anyMatch(u ->
                                    dateStr.equals(u[0]) && sub.equalsIgnoreCase(u[2])
                                            && isSlotOverlapping(timeStr, u[1]));
                            if (matchConflict) continue;

                            String rawSub = sub.contains(" · ") ? sub.substring(sub.indexOf(" · ") + 3).trim() : sub;
                            boolean bookingConflict = activeBookings.stream().anyMatch(b -> {
                                String bCourt = b.getCourtName() != null ? b.getCourtName().trim() : "";
                                return dateStr.equals(b.getBookingDate())
                                        && (sub.equalsIgnoreCase(bCourt) || rawSub.equalsIgnoreCase(bCourt))
                                        && isSlotOverlapping(timeStr, b.getTimeSlot());
                            });
                            if (bookingConflict) continue;

                            chosenDate = dateStr;
                            chosenTime = timeStr;
                            chosenSub = sub;
                            maxDayOffsetInRound = Math.max(maxDayOffsetInRound, dOff);
                            break outerSearch;
                        }
                    }
                }

                if (chosenDate == null) {
                    chosenDate = day.plusDays(roundDayOffset).toString();
                    LocalTime from = LocalTime.of(startHour % 24, 0);
                    chosenTime = fmt.format(from) + " - " + fmt.format(from.plusMinutes(minutes));
                }
                usedMatchSlots.add(new String[]{chosenDate, chosenTime, chosenSub});
                String displayPitch = chosenSub.equalsIgnoreCase(pitch) ? pitch : (pitch + " - " + chosenSub);
                m.put("matchDate", chosenDate);
                m.put("timeSlot", chosenTime);
                m.put("pitchName", displayPitch);
                m.put("subPitch", chosenSub);
                scheduled++;
            }
            day = day.plusDays(maxDayOffsetInRound + 1 + gapDays);
        }

        try {
            tournament.setBracketJson(objectMapper.writeValueAsString(bracket));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Lỗi lưu lịch thi đấu."));
        }
        tournamentRepository.save(tournament);
        scopedActivityNotifyService.notifyTournamentParticipants(
                tournament, null,
                "Đã xếp lịch giải " + tournament.getTitle(),
                "BTC vừa xếp lịch cho " + scheduled + " trận. Mở tab Nhánh đấu để xem giờ và sân.",
                "MATCH"
        );
        return ResponseEntity.ok(Map.of(
                "message", "Đã xếp lịch cho " + scheduled + " trận đấu!",
                "scheduled", scheduled,
                "bracket", bracket));
    }

    private static int toPositiveInt(Object raw, int fallback) {        try {
            int v = Integer.parseInt(String.valueOf(raw));
            return v > 0 ? v : fallback;
        } catch (Exception e) {
            return fallback;
        }
    }

    private static int toNonNegativeInt(Object raw, int fallback) {
        try {
            int v = Integer.parseInt(String.valueOf(raw));
            return v >= 0 ? v : fallback;
        } catch (Exception e) {
            return fallback;
        }
    }

    /** Lấy nhánh đấu đã bốc thăm (public — FE render cây nhánh từ đây). */
    @GetMapping("/{id}/bracket")
    public ResponseEntity<?> getBracket(@PathVariable Long id) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (tournament.getBracketJson() == null || tournament.getBracketJson().isBlank()) {
            return ResponseEntity.status(404).body(Map.of("message", "Giải chưa bốc thăm chia cặp."));
        }
        try {
            return ResponseEntity.ok()
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(objectMapper.readValue(tournament.getBracketJson(), Map.class));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Dữ liệu nhánh đấu bị lỗi."));
        }
    }

    /**
     * Chi tiết một trận đấu trong giải:
     * - Kết quả trận đấu (MatchResult: tỷ số, thẻ phạt, MVP, ghi chú)
     * - Danh sách bàn thắng (GoalEvent)
     * - Thông tin 2 đội thi đấu
     * - Lịch sử đối đầu trực tiếp giữa 2 đội (Head to Head)
     */
    @GetMapping("/{id}/matches/{matchId}")
    public ResponseEntity<?> getMatchDetail(@PathVariable Long id, @PathVariable String matchId) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }

        // 1. Tìm trận trong nhánh đấu (bracketJson)
        Map<String, Object> bracketMatch = null;
        String roundName = null;
        if (tournament.getBracketJson() != null && !tournament.getBracketJson().isBlank()) {
            try {
                Map<String, Object> bracket = objectMapper.readValue(tournament.getBracketJson(), Map.class);
                @SuppressWarnings("unchecked")
                List<Map<String, Object>> rounds = (List<Map<String, Object>>) bracket.get("rounds");
                if (rounds != null) {
                    for (Map<String, Object> r : rounds) {
                        @SuppressWarnings("unchecked")
                        List<Map<String, Object>> matches = (List<Map<String, Object>>) r.get("matches");
                        if (matches != null) {
                            for (Map<String, Object> m : matches) {
                                if (matchId.equals(m.get("matchId"))) {
                                    bracketMatch = m;
                                    roundName = (String) r.get("name");
                                    break;
                                }
                            }
                        }
                        if (bracketMatch != null) break;
                    }
                }
            } catch (Exception ignored) {}
        }

        // 2. Tìm kết quả trận từ match_results
        MatchResult result = matchResultRepository
                .findFirstByTournamentIdAndMatchIdOrderByPlayedAtDesc(id, matchId)
                .orElse(null);

        // 3. Lấy danh sách bàn thắng của trận này
        List<GoalEvent> goals = goalEventRepository.findByTournamentIdAndMatchId(id, matchId);

        // 4. Lấy lịch sử đối đầu (Head-to-head) nếu xác định được 2 đội
        String teamAName = null;
        String teamBName = null;
        if (result != null) {
            teamAName = result.getTeamA();
            teamBName = result.getTeamB();
        } else if (bracketMatch != null) {
            @SuppressWarnings("unchecked")
            Map<String, Object> tA = (Map<String, Object>) bracketMatch.get("teamA");
            @SuppressWarnings("unchecked")
            Map<String, Object> tB = (Map<String, Object>) bracketMatch.get("teamB");
            if (tA != null) teamAName = (String) tA.get("name");
            if (tB != null) teamBName = (String) tB.get("name");
        }

        // Tự động sinh danh sách bàn thắng nếu trận đã có tỷ số nhưng chưa có GoalEvent
        if (goals.isEmpty() && teamAName != null && teamBName != null) {
            int scA = result != null && result.getScoreA() != null ? result.getScoreA() : 0;
            int scB = result != null && result.getScoreB() != null ? result.getScoreB() : 0;
            if (scA == 0 && scB == 0 && bracketMatch != null) {
                if (bracketMatch.get("scoreA") instanceof Number) scA = ((Number) bracketMatch.get("scoreA")).intValue();
                if (bracketMatch.get("scoreB") instanceof Number) scB = ((Number) bracketMatch.get("scoreB")).intValue();
            }
            if (scA > 0 || scB > 0) {
                ThreadLocalRandom rnd = ThreadLocalRandom.current();
                Map<String, List<String>> rosters = extractRosters(tournament);
                List<String> rA = rosters.getOrDefault(teamAName, List.of());
                List<String> rB = rosters.getOrDefault(teamBName, List.of());
                Map<String, Integer> sa = randomScorers(teamAName, rA, scA, rnd);
                Map<String, Integer> sb = randomScorers(teamBName, rB, scB, rnd);
                List<GoalEvent> autoList = new ArrayList<>();
                for (Map.Entry<String, Integer> e : sa.entrySet()) {
                    autoList.add(GoalEvent.builder().tournamentId(id).matchId(matchId).teamName(teamAName).playerName(e.getKey()).goals(e.getValue()).assists(0).build());
                }
                for (Map.Entry<String, Integer> e : sb.entrySet()) {
                    autoList.add(GoalEvent.builder().tournamentId(id).matchId(matchId).teamName(teamBName).playerName(e.getKey()).goals(e.getValue()).assists(0).build());
                }
                if (!autoList.isEmpty()) {
                    try {
                        goalEventRepository.saveAll(autoList);
                    } catch (Exception ignored) {}
                    goals = autoList;
                }
            }
        }

        List<MatchResult> headToHead = new ArrayList<>();
        if (teamAName != null && teamBName != null) {
            final String fA = teamAName;
            final String fB = teamBName;
            headToHead = matchResultRepository.findByTeamAIgnoreCaseOrTeamBIgnoreCaseOrderByPlayedAtDesc(fA, fA)
                    .stream()
                    .filter(m -> (m.getTeamA().equalsIgnoreCase(fA) && m.getTeamB().equalsIgnoreCase(fB))
                              || (m.getTeamA().equalsIgnoreCase(fB) && m.getTeamB().equalsIgnoreCase(fA)))
                    .limit(5)
                    .toList();
        }

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("tournamentId", id);
        res.put("tournamentTitle", tournament.getTitle());
        res.put("sportType", tournament.getSportType());
        res.put("matchId", matchId);
        res.put("roundName", roundName != null ? roundName : (result != null ? result.getRoundName() : ""));
        res.put("bracketMatch", bracketMatch);
        res.put("result", result);
        res.put("goals", goals);
        res.put("headToHead", headToHead);

        return ResponseEntity.ok(res);
    }

    /**
     * Đội đăng ký giải. Bắt buộc đăng nhập và tự lấy danh tính đội trưởng từ token,
     * không tin tên/SĐT do client gửi lên - tránh việc khách vãng lai đăng ký hộ
     * và đẩy dữ liệu rác vào giải.
     */
    @org.springframework.transaction.annotation.Transactional
    @PostMapping("/{id}/register")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> registerTeam(@PathVariable Long id,
                                          @RequestBody Map<String, Object> req,
                                          @AuthenticationPrincipal User me) {
        if (me == null || me.getEmail() == null || me.getEmail().isBlank()) {
            return ResponseEntity.status(401).body(Map.of("error", "Vui lòng đăng nhập để đăng ký đội."));
        }
        Tournament tournament = tournamentRepository.findByIdForUpdate(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (isTournamentClosed(tournament)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));

        // Sức chứa tính theo DANH SÁCH đội (trường registeredTeams có thể lệch với list do seed).
        int totalTeams = tournament.getTotalTeams() != null ? tournament.getTotalTeams() : 0;
        if (totalTeams > 0 && countConfirmedTeams(tournament) >= totalTeams) {
            return ResponseEntity.badRequest().body(Map.of("error", "Giải đấu đã đủ số lượng đội đăng ký"));
        }
        // Chặn spam hàng chờ quá lớn đối với giải duyệt tay (tối đa 2x quy mô giải)
        int totalEntries = tournament.getTeams() != null ? tournament.getTeams().size() : 0;
        if (totalTeams > 0 && totalEntries >= totalTeams * 2) {
            return ResponseEntity.badRequest().body(Map.of("error", "Danh sách chờ duyệt của giải đấu hiện đã đầy. Vui lòng liên hệ BTC."));
        }

        // Chỉ giải đang mở đăng ký mới nhận đội — trước đây đăng ký vào giải đã
        // COMPLETED vẫn được (đội 'ma' lọt vào giải đã bốc thăm/nhập kết quả).
        String st = tournament.getStatus() == null ? "OPEN" : tournament.getStatus().toUpperCase();
        if (!"OPEN".equals(st)) {
            return ResponseEntity.badRequest().body(Map.of("error", "Giải đấu không còn mở đăng ký."));
        }

        // Hạn đăng ký có lưu trong CSDL nhưng trước đây KHÔNG nơi nào đọc tới.
        String deadline = tournament.getRegistrationDeadline();
        if (deadline != null && !deadline.isBlank()) {
            try {
                if (LocalDate.parse(deadline.trim()).isBefore(LocalDate.now())) {
                    return ResponseEntity.badRequest().body(Map.of("error", "Đã qua hạn đăng ký của giải đấu."));
                }
            } catch (Exception ignored) {
                // Ngày không đọc được thì bỏ qua kiểm tra hạn.
            }
        }

        // Giải kín (chỉ mời qua email): tài khoản đăng nhập phải nằm trong danh sách mời.
        if ("INVITE_ONLY".equalsIgnoreCase(tournament.getJoinMode())) {
            String myEmailLower = me.getEmail().trim().toLowerCase();
            boolean invited = false;
            for (String invitedEmail : tournament.getInvitedEmails()) {
                if (invitedEmail != null && invitedEmail.trim().toLowerCase().equals(myEmailLower)) {
                    invited = true;
                    break;
                }
            }
            if (!invited) {
                return ResponseEntity.status(403).body(Map.of(
                        "error", "Giải đấu này chỉ mời tham gia qua email. Bạn cần được BTC mời trước khi đăng ký đội."));
            }
        }

        String teamName = req.get("teamName") != null ? req.get("teamName").toString().trim() : "";
        if (teamName.length() < 3 || teamName.length() > 60) {
            return ResponseEntity.badRequest().body(Map.of("error", "Tên đội phải từ 3 đến 60 ký tự."));
        }

        // Chặn trùng tên đội trong cùng giải
        for (TournamentTeamEntry existing : tournament.getTeams()) {
            if (existing.getTeamName() != null
                    && existing.getTeamName().trim().equalsIgnoreCase(teamName)) {
                return ResponseEntity.badRequest().body(Map.of("error", "Tên đội đã tồn tại trong giải này."));
            }
        }

        // Chặn một tài khoản đăng ký nhiều đội trong cùng giải (chuẩn hóa SĐT)
        String captainPhone = me.getPhone() != null ? me.getPhone().replaceAll("[\\s.-]", "").trim() : "";
        String myEmail = me.getEmail().toLowerCase();
        for (TournamentTeamEntry existing : tournament.getTeams()) {
            boolean sameCaptain = existing.getCaptainEmail() != null
                    && existing.getCaptainEmail().toLowerCase().equals(myEmail);
            String existingPhone = existing.getCaptainPhone() != null
                    ? existing.getCaptainPhone().replaceAll("[\\s.-]", "").trim() : "";
            boolean samePhone = !captainPhone.isEmpty() && captainPhone.equalsIgnoreCase(existingPhone);
            if (sameCaptain || samePhone) {
                return ResponseEntity.badRequest().body(Map.of("error", "Bạn đã đăng ký đội trong giải này rồi."));
            }
        }

        // Danh tính đội trưởng lấy từ tài khoản đang đăng nhập
        String captainName = me.getFullName() != null && !me.getFullName().isBlank()
                ? me.getFullName().trim()
                : myEmail;
        if (captainPhone.isEmpty()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "Vui lòng cập nhật số điện thoại trong hồ sơ trước khi đăng ký."));
        }
        String subCaptainPhone = req.get("subCaptainPhone") != null
                ? req.get("subCaptainPhone").toString().trim() : "";
        int memberCount = 12;
        if (req.get("memberCount") != null) {
            try {
                memberCount = Integer.parseInt(req.get("memberCount").toString());
            } catch (NumberFormatException ignored) {
                memberCount = 12;
            }
        }
        memberCount = Math.max(5, Math.min(25, memberCount));

        // Xử lý trạng thái theo Chính sách duyệt đội của chủ giải / chủ sân
        String policy = tournament.getApprovalPolicy() != null
                ? tournament.getApprovalPolicy().toUpperCase()
                : "MANUAL_REVIEW";

        String initStatus = "PENDING_PAYMENT";
        String statusNote = "Vui lòng thanh toán lệ phí và chờ BTC duyệt.";

        if ("AUTO_APPROVE".equals(policy)) {
            initStatus = "CONFIRMED";
            statusNote = "Chủ giải áp dụng chính sách Tự Động Duyệt. Đội của bạn đã được xác nhận vào giải chính thức!";
        } else if ("LEVEL_BASED".equals(policy)) {
            // Xét duyệt theo cấp độ / phong độ (Win rate >= 50% hoặc đã thi đấu >= 3 trận)
            var form = teamFormService.formOf(teamName);
            int wr = form != null ? form.winRate() : 0;
            int played = form != null ? form.played() : 0;
            if (wr >= 50 || played >= 3) {
                initStatus = "CONFIRMED";
                statusNote = "Đội đạt chuẩn cấp độ thi đấu và đã được hệ thống tự động xác nhận vào giải!";
            } else {
                initStatus = "PENDING_PAYMENT";
                statusNote = "Đội đang chờ BTC xem xét thẩm định cấp độ phong độ trước khi xác nhận.";
            }
        }

        String memberNames = req.get("memberNames") != null ? req.get("memberNames").toString().trim() : null;

        TournamentTeamEntry entry = TournamentTeamEntry.builder()
                .teamName(teamName)
                .captainName(captainName)
                .captainEmail(myEmail)
                .captainPhone(captainPhone)
                .subCaptainPhone(subCaptainPhone)
                .memberCount(memberCount)
                .memberNames(memberNames)
                .registrationStatus(initStatus)
                .registeredAt(LocalDateTime.now())
                .build();

        tournament.getTeams().add(entry);
        tournament.setRegisteredTeams(countConfirmedTeams(tournament));
        tournamentRepository.save(tournament);

        String notifyTitle = "CONFIRMED".equals(initStatus)
                ? "Đội mới được duyệt: " + teamName
                : "Đội mới đăng ký: " + teamName;
        notificationService.notify("ORGANIZER",
                notifyTitle,
                teamName + " tham gia giải “" + tournament.getTitle() + "”. Trạng thái: " + ("CONFIRMED".equals(initStatus) ? "Đã duyệt chính thức." : "Chờ duyệt."),
                "TOURNAMENT", "/?tab=tournaments&tournamentId=" + tournament.getId());
        notificationService.notify("ADMIN",
                notifyTitle,
                teamName + " tham gia giải “" + tournament.getTitle() + "”. Trạng thái: " + ("CONFIRMED".equals(initStatus) ? "Đã duyệt chính thức." : "Chờ duyệt."),
                "TOURNAMENT", "/admin");

        return ResponseEntity.ok(Map.of(
                "message", statusNote,
                "tournamentId", tournament.getId(),
                "registeredTeams", tournament.getRegisteredTeams(),
                "paymentStatus", initStatus,
                "team", entry
        ));
    }

    /** Đọc cấu hình quyền tham gia + danh sách email mời của 1 giải. */
    /**
     * So doi da XAC NHAN (CONFIRMED/SIMULATED) cua mot giai.
     * <p>Trước đây nơi này dùng teams.size() (đếm cả đội PENDING_PAYMENT) trong khi
     * confirm/approve lại đếm đội đã xác nhận → giao diện hiện "0% đầy" nhưng API lại báo
     * "đã đủ số đội", và BTC vẫn duyệt thêm được đội vượt chỉ tiêu.</p>
     */
    /**
     * Khi cả hai đội của một trận đã xác định thì chuyển trận đó sang SCHEDULED
     * để BTC nhập tỷ số tay (nếu không, trận kẹt ở TBD vô ích).
     */
    @SuppressWarnings("unchecked")
    private void promoteMatchIfReady(Map<String, Object> match, String side) {
        Map<String, Object> na = (Map<String, Object>) match.get("teamA");
        Map<String, Object> nb = (Map<String, Object>) match.get("teamB");
        boolean aReady = na != null && !Boolean.TRUE.equals(na.get("tbd")) && na.get("name") != null;
        boolean bReady = nb != null && !Boolean.TRUE.equals(nb.get("tbd")) && nb.get("name") != null;
        if (aReady && bReady && "TBD".equals(match.get("status"))) {
            match.put("status", "SCHEDULED");
        }
    }

    /**
     * Xoá toàn bộ kết quả trận + bàn ghi cầu thủ ghi bàn của một giải đấu.
     * Dùng khi bốc thăm lại hoặc thay đổi danh sách đội — nếu không, các đội vẫn
     * mang thành tích thắng/thua của những trận không còn nằm trong nhánh đấu
     * (khiến BXH và phong độ bị mâu thuẫn với nhánh đấu).
     */
    private void clearTournamentResults(Long tournamentId) {
        try {
            goalEventRepository.deleteAll(goalEventRepository.findByTournamentId(tournamentId));
        } catch (Exception ignored) {
            // bảng goal_events có thể chưa tồn tại -> bỏ qua
        }
        try {
            matchResultRepository.deleteAll(matchResultRepository.findByTournamentIdOrderByPlayedAtAsc(tournamentId));
        } catch (Exception ignored) {
            // bỏ qua
        }
    }

    private int countConfirmedTeams(Tournament tournament) {
        if (tournament == null || tournament.getTeams() == null) return 0;
        return (int) tournament.getTeams().stream()
                .filter(t -> t.getRegistrationStatus() != null
                        && ("CONFIRMED".equals(t.getRegistrationStatus()) || "SIMULATED".equals(t.getRegistrationStatus())))
                .count();
    }

    @GetMapping("/{id}/access")
    public ResponseEntity<?> getJoinAccess(@PathVariable Long id, @AuthenticationPrincipal com.turfzone.model.User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (isTournamentClosed(tournament)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }
        boolean isAdmin = me != null && me.getRole() != null && "ADMIN".equals(me.getRole().name());
        boolean isOrganizer = me != null && me.getRole() != null
                && ("ORGANIZER".equals(me.getRole().name()) || "OWNER".equals(me.getRole().name()));
        // Danh sach email moi la PII — chi BTC/Admin/ Chu san moi duoc xem.
        // Nguoi la danh thuong chi thay che do mo (de man hinh dang ky khong loi).
        List<String> invited = (isAdmin || isOrganizer) && tournament.getInvitedEmails() != null
                ? tournament.getInvitedEmails() : List.of();
        return ResponseEntity.ok(Map.of(
                "joinMode", tournament.getJoinMode() != null ? tournament.getJoinMode() : "PUBLIC",
                "invitedEmails", invited));
    }

    /**
     * BTC / chủ sân ĐẶT QUYỀN THAM GIA cho giải + danh sách email được mời.
     *
     * <p>Body: {@code {"joinMode": "PUBLIC"|"INVITE_ONLY", "invitedEmails": ["a@b.vn", ...]}}
     * — truyền {@code invitedEmails} sẽ GHI ĐÈ toàn bộ danh sách mời hiện có.</p>
     */
    @PutMapping("/{id}/access")
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZER','OWNER')")
    public ResponseEntity<?> setJoinAccess(@PathVariable Long id, @RequestBody Map<String, Object> body, @AuthenticationPrincipal User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(tournament, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(tournament)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }
        String mode = String.valueOf(body.getOrDefault("joinMode", "PUBLIC")).trim().toUpperCase();
        if (!Set.of("PUBLIC", "INVITE_ONLY").contains(mode)) {
            return ResponseEntity.badRequest()
                    .body(Map.of("message", "Quyền tham gia không hợp lệ (PUBLIC hoặc INVITE_ONLY)."));
        }
        tournament.setJoinMode(mode);
        if (body.containsKey("invitedEmails")) {
            Object raw = body.get("invitedEmails");
            List<String> cleaned = new ArrayList<>();
            if (raw instanceof List<?> list) {
                for (Object o : list) {
                    if (o == null) continue;
                    String email = o.toString().trim().toLowerCase();
                    if (email.isEmpty() || !email.contains("@")) continue;
                    if (!cleaned.contains(email)) cleaned.add(email);
                }
            }
            tournament.setInvitedEmails(cleaned);
        }
        tournamentRepository.save(tournament);
        return ResponseEntity.ok(Map.of(
                "message", mode.equals("INVITE_ONLY")
                        ? "Đã chuyển giải sang chế độ chỉ mời qua email."
                        : "Đã mở quyền tham gia cho mọi người.",
                "joinMode", tournament.getJoinMode(),
                "invitedEmails", tournament.getInvitedEmails()));
    }

    /** BTC / chủ sân thêm 1 email vào danh sách mời của giải. */
    @PostMapping("/{id}/invites")
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZER','OWNER')")
    public ResponseEntity<?> addInvite(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(tournament, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(tournament)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        }
        if (!"INVITE_ONLY".equalsIgnoreCase(tournament.getJoinMode())) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đang mở tự do (PUBLIC). Chỉ những giải có thiết lập ràng buộc 'Chỉ mời qua email' (INVITE_ONLY) mới gửi thư mời email."));
        }

        String rawEmail = body.get("email") != null ? body.get("email").toString() : "";
        String customMsg = body.get("message") != null ? body.get("message").toString().trim() : "";

        // Tách danh sách email theo dấu phẩy, chấm phẩy, khoảng trắng hoặc xuống dòng
        String[] parts = rawEmail.split("[,;\\s\\n\\r]+");
        List<String> validEmails = new ArrayList<>();
        for (String p : parts) {
            String clean = p.trim().toLowerCase();
            if (com.turfzone.service.EmailService.isValidEmail(clean) && !validEmails.contains(clean)) {
                validEmails.add(clean);
            }
        }

        if (validEmails.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng nhập ít nhất một địa chỉ email hợp lệ."));
        }

        List<String> emails = new ArrayList<>(
                tournament.getInvitedEmails() != null ? tournament.getInvitedEmails() : List.of());
        for (String em : validEmails) {
            if (!emails.contains(em)) {
                emails.add(em);
            }
        }
        tournament.setInvitedEmails(emails);
        tournamentRepository.save(tournament);

        // Gửi email HTML lời mời giải đấu cho từng email
        int sentCount = 0;
        String subject = "[Turfzone] Lời Mời Tham Gia Giải Đấu: " + tournament.getTitle();
        String regUrl = "http://localhost:3000/tournaments/register?tournamentId=" + tournament.getId();

        String htmlContent = "<div style=\"font-family:Segoe UI,Arial,sans-serif;max-width:620px;margin:0 auto;border:1px solid #e2e8f0;border-radius:18px;overflow:hidden;background:#ffffff\">"
                + "  <div style=\"background:linear-gradient(135deg,#0369a1,#0284c7);color:#ffffff;padding:24px 28px;text-align:center\">"
                + "    <h1 style=\"margin:0;font-size:20px;font-weight:800;letter-spacing:0.5px\">🏆 THƯ MỜI THAM GIA GIẢI ĐẤU</h1>"
                + "    <p style=\"margin:6px 0 0;font-size:14px;opacity:0.9\">Nền tảng quản lý giải đấu bóng đá Turfzone</p>"
                + "  </div>"
                + "  <div style=\"padding:26px 28px;color:#0f172a;font-size:14px;line-height:1.7\">"
                + "    <p style=\"font-size:15px;margin-top:0\">Kính gửi <strong>Đội trưởng / Cầu thủ</strong>,</p>"
                + "    <p>Ban Tổ Chức trân trọng kính mời bạn và đội bóng của mình đăng ký tham dự giải đấu bóng đá phong trào:</p>"
                + "    <div style=\"background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #0369a1;border-radius:12px;padding:16px 20px;margin:18px 0\">"
                + "      <h3 style=\"margin:0 0 10px;font-size:16px;color:#0369a1;font-weight:800\">" + tournament.getTitle() + "</h3>"
                + "      <ul style=\"margin:0;padding-left:20px;color:#334155;line-height:1.8\">"
                + "        <li><strong>Sân thi đấu:</strong> " + (tournament.getPitchName() != null ? tournament.getPitchName() : "Đà Nẵng") + "</li>"
                + "        <li><strong>Thời gian:</strong> " + (tournament.getStartDate() != null ? tournament.getStartDate() : "Sắp diễn ra") + " đến " + (tournament.getEndDate() != null ? tournament.getEndDate() : "Đang cập nhật") + "</li>"
                + "        <li><strong>Quy mô giải:</strong> " + (tournament.getTotalTeams() != null ? tournament.getTotalTeams() : 16) + " đội tranh tài (" + (tournament.getSportType() != null ? tournament.getSportType() : "SÂN 7") + ")</li>"
                + "        <li><strong>Tổng giải thưởng:</strong> <span style=\"color:#059669;font-weight:bold\">" + (tournament.getPrizePool() != null ? String.format("%,d VNĐ", tournament.getPrizePool()) : "35.000.000 VNĐ") + "</span></li>"
                + "      </ul>"
                + "    </div>"
                + (!customMsg.isEmpty() ? "<div style=\"background:#fefce8;border:1px solid #fef08a;border-radius:12px;padding:12px 16px;margin:16px 0;font-size:13.5px;color:#854d0e\"><strong>Lời nhắn từ BTC:</strong> " + customMsg + "</div>" : "")
                + "    <div style=\"text-align:center;margin:28px 0 20px\">"
                + "      <a href=\"" + regUrl + "\" style=\"display:inline-block;background:#0369a1;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:14px 32px;border-radius:12px;box-shadow:0 4px 12px rgba(3,105,161,0.25)\">"
                + "        ⚽ ĐĂNG KÝ ĐỘI THAM GIA NGAY"
                + "      </a>"
                + "    </div>"
                + "    <p style=\"font-size:12.5px;color:#64748b;text-align:center;margin:0\">Email này được gửi tự động từ hệ thống quản lý giải đấu Turfzone.</p>"
                + "  </div>"
                + "</div>";

        for (String toEmail : validEmails) {
            if (emailService.sendHtmlDirect(toEmail, subject, htmlContent)) {
                sentCount++;
            }
            // Tạo thông báo hệ thống cho tài khoản có email này (hiển thị ở chuông thông báo khi cầu thủ đăng nhập)
            try {
                String pitch = tournament.getPitchName() != null ? tournament.getPitchName() : "Sân bóng Turfzone";
                notificationService.notify(
                        "PLAYER",
                        toEmail,
                        "🏆 Lời mời tham gia giải " + tournament.getTitle(),
                        "Ban Tổ Chức trân trọng mời bạn và đội bóng tham gia giải \""
                                + tournament.getTitle() + "\" (" + pitch + "). Nhấp vào để xem chi tiết giải đấu!",
                        "TOURNAMENT_INVITE",
                        "/?tab=tournaments&tournamentId=" + tournament.getId()
                );
            } catch (Exception ex) {
                // Không để lỗi thông báo làm gián đoạn
            }
        }

        return ResponseEntity.ok(Map.of(
                "message", "Đã thêm và gửi thư mời tới " + validEmails.size() + " email (" + sentCount + " email đã gửi thành công).",
                "sentCount", sentCount,
                "joinMode", tournament.getJoinMode(),
                "invitedEmails", tournament.getInvitedEmails()));
    }

    /** BTC / chủ sân xóa 1 email khỏi danh sách mời. */
    @DeleteMapping("/{id}/invites/{email}")
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZER','OWNER')")
    public ResponseEntity<?> removeInvite(@PathVariable Long id, @PathVariable String email, @AuthenticationPrincipal User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(tournament, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(tournament)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }
        String target = email.trim().toLowerCase();
        List<String> emails = new ArrayList<>(
                tournament.getInvitedEmails() != null ? tournament.getInvitedEmails() : List.of());
        emails.removeIf(e -> e != null && e.trim().toLowerCase().equals(target));
        tournament.setInvitedEmails(emails);
        tournamentRepository.save(tournament);
        return ResponseEntity.ok(Map.of(
                "message", "Đã gỡ lời mời của " + target + ".",
                "invitedEmails", tournament.getInvitedEmails()));
    }

    /**
     * BTC / chủ tổ chức THÊM ĐỘI THỦ CÔNG vào giải (không qua form đăng ký của cầu thủ).
     *
     * <p>Khác với {@code POST /{id}/register} (cầu thủ tự đăng ký, bị chặn trùng
     * captainEmail/captainPhone và bắt buộc đã đóng phí), endpoint này dành cho BTC:
     * nhập tay tên đội + đội trưởng + SĐT, đội được đánh dấu CONFIRMED ngay nên
     * sẵn sàng bốc thăm.</p>
     */
    @PostMapping("/{id}/teams/manual")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZER','OWNER')")
    public ResponseEntity<?> addManualTeam(@PathVariable Long id, @RequestBody Map<String, Object> body, @AuthenticationPrincipal User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(tournament, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(tournament)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }
        String teamName = body.get("teamName") != null ? body.get("teamName").toString().trim() : "";
        if (teamName.length() < 3 || teamName.length() > 60) {
            return ResponseEntity.badRequest().body(Map.of("message", "Tên đội phải từ 3 đến 60 ký tự."));
        }
        List<TournamentTeamEntry> teams = tournament.getTeams() != null
                ? new ArrayList<>(tournament.getTeams())
                : new ArrayList<>();
        for (TournamentTeamEntry existing : teams) {
            if (teamName.equalsIgnoreCase(existing.getTeamName())) {
                return ResponseEntity.badRequest().body(Map.of("message", "Tên đội đã tồn tại trong giải này."));
            }
        }
        Integer cap = tournament.getTotalTeams();
        if (cap != null && cap > 0 && teams.size() >= cap) {
            return ResponseEntity.badRequest()
                    .body(Map.of("message", "Giải đã đủ số lượng đội (" + cap + " đội)."));
        }
        String captainName = body.get("captainName") != null
                ? body.get("captainName").toString().trim()
                : "";
        String captainPhone = body.get("captainPhone") != null
                ? body.get("captainPhone").toString().trim()
                : "";
        String memberNames = body.get("memberNames") != null
                ? body.get("memberNames").toString().trim()
                : "";
        int memberCount = 12;
        if (body.get("memberCount") != null) {
            try {
                memberCount = Integer.parseInt(body.get("memberCount").toString());
            } catch (NumberFormatException ignored) {
                memberCount = 12;
            }
        }
        memberCount = Math.max(5, Math.min(25, memberCount));
        // Không có danh sách cầu thủ thì suy ra từ số người để BTC không phải gõ tay
        if (memberNames.isEmpty()) {
            List<String> names = new ArrayList<>();
            for (int i = 1; i <= memberCount; i++) {
                ThreadLocalRandom mRnd = ThreadLocalRandom.current();
                names.add(SIM_FAMILY.get(mRnd.nextInt(SIM_FAMILY.size())) + " "
                        + SIM_MIDDLE.get(mRnd.nextInt(SIM_MIDDLE.size())) + " "
                        + SIM_GIVEN.get(mRnd.nextInt(SIM_GIVEN.size())));
            }
            memberNames = String.join(",", names);
        }
        String captainEmail = body.get("captainEmail") != null ? body.get("captainEmail").toString().trim().toLowerCase() : null;
        if (captainEmail != null && captainEmail.isEmpty()) captainEmail = null;

        TournamentTeamEntry entry = TournamentTeamEntry.builder()
                .teamName(teamName)
                .captainName(captainName.isEmpty() ? "Đội trưởng " + teamName : captainName)
                .captainEmail(captainEmail)
                .captainPhone(captainPhone)
                .subCaptainPhone(body.get("subCaptainPhone") != null
                        ? body.get("subCaptainPhone").toString().trim() : "")
                .memberCount(memberCount)
                .memberNames(memberNames)
                .registrationStatus("CONFIRMED") // BTC thêm tay -> đã xác nhận, sẵn sàng bốc thăm
                .simulated(false)
                .registeredAt(LocalDateTime.now())
                .build();
        teams.add(entry);
        tournament.setTeams(teams);
        tournament.setRegisteredTeams(teams.size());
        // Đội mới làm danh sách đổi -> cần bốc thăm lại
        clearTournamentResults(tournament.getId());
        tournament.setBracketJson(null);
        tournamentRepository.save(tournament);
        return ResponseEntity.ok(Map.of(
                "message", "Đã thêm đội \"" + teamName + "\" vào giải.",
                "team", entry,
                "registeredTeams", teams.size()));
    }

    /**
     * BTC xác nhận đã thu lệ phí của một đội → CONFIRMED (mới được bốc thăm).
     */
    @PostMapping("/{id}/teams/confirm-payment")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZER','OWNER')")
    public ResponseEntity<?> confirmTeamPayment(@PathVariable Long id, @RequestBody Map<String, Object> body, @AuthenticationPrincipal User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(tournament, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(tournament)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }
        String teamName = String.valueOf(body.getOrDefault("teamName", "")).trim();
        if (teamName.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Thiếu tên đội."));
        }
        TournamentTeamEntry found = null;
        for (TournamentTeamEntry t : tournament.getTeams()) {
            if (teamName.equalsIgnoreCase(t.getTeamName())) {
                found = t;
                break;
            }
        }
        if (found == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy đội " + teamName + " trong giải."));
        }
        // Khong cho duyet them khi giai da du cho (truoc day co the vuot suc chua -> "9/8 doi")
        int cap = tournament.getTotalTeams() != null ? tournament.getTotalTeams() : 0;
        if (cap > 0) {
            int daVaoGiai = 0;
            for (TournamentTeamEntry t : tournament.getTeams()) {
                if (t == found) continue;
                String st = t.getRegistrationStatus() == null ? "CONFIRMED" : t.getRegistrationStatus().toUpperCase();
                if ("CONFIRMED".equals(st) || "SIMULATED".equals(st) || Boolean.TRUE.equals(t.getSimulated())) daVaoGiai++;
            }
            if (daVaoGiai >= cap) {
                return ResponseEntity.badRequest().body(Map.of(
                        "message", "Giải đã đủ " + cap + " đội. Hãy tăng sức chứa hoặc bỏ bớt đội trước khi duyệt thêm."));
            }
        }
        found.setRegistrationStatus("CONFIRMED");
        tournament.setTeams(new ArrayList<>(tournament.getTeams()));
        tournament.setRegisteredTeams((int) tournament.getTeams().stream()
                .filter(x -> "CONFIRMED".equalsIgnoreCase(x.getRegistrationStatus()) || "SIMULATED".equalsIgnoreCase(x.getRegistrationStatus()) || Boolean.TRUE.equals(x.getSimulated()))
                .count());
        tournamentRepository.save(tournament);
        return ResponseEntity.ok(Map.of(
                "message", "Đã xác nhận lệ phí của " + found.getTeamName() + ".",
                "team", found.getTeamName()));
    }
    // Endpoint POST /generate-bracket cũ (trả bracket + bảng xếp hạng giả, không ghi CSDL)
    // đã bị gỡ: luồng thật dùng POST /{id}/draw (bốc thăm theo thứ tự đăng ký) và
    // POST /{id}/simulate-results. Giữ lại sẽ gây hiểu nhầm khi đối chiếu dữ liệu.
    // ============================================================
    // DUYỆT ĐỘI ĐĂNG KÝ (BTC / ADMIN)
    // ============================================================

    /** Danh sách đội chờ duyệt (PENDING_PAYMENT) của một giải. */
    @GetMapping("/{id}/teams/pending")
    @PreAuthorize("hasAnyRole('ORGANIZER', 'OWNER', 'ADMIN')")
    public ResponseEntity<?> pendingTeams(@PathVariable Long id) {
        Tournament t = tournamentRepository.findById(id).orElse(null);
        if (t == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (isTournamentClosed(t)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));

        List<Map<String, Object>> out = new ArrayList<>();
        for (TournamentTeamEntry team : t.getTeams()) {
            if (!"PENDING_PAYMENT".equals(team.getRegistrationStatus())) continue;
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("teamName", team.getTeamName());
            row.put("captainName", team.getCaptainName());
            row.put("captainPhone", team.getCaptainPhone());
            row.put("captainEmail", team.getCaptainEmail());
            row.put("memberCount", team.getMemberCount());
            row.put("registeredAt", team.getRegisteredAt());
            out.add(row);
        }
        return ResponseEntity.ok(out);
    }

    /** Duyệt đội vào giải (chuyển PENDING_PAYMENT → CONFIRMED). */
    @PostMapping("/{id}/teams/{teamName}/approve")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("hasAnyRole('ORGANIZER', 'OWNER', 'ADMIN')")
    public ResponseEntity<?> approveTeam(
            @PathVariable Long id,
            @PathVariable String teamName,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        Tournament t = tournamentRepository.findById(id).orElse(null);
        if (t == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(t, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "🚫 Bạn không có quyền duyệt đội cho giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(t)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));

        for (TournamentTeamEntry team : t.getTeams()) {
            if (team.getTeamName() != null && team.getTeamName().equalsIgnoreCase(teamName)) {
                int cap = t.getTotalTeams() != null ? t.getTotalTeams() : 0;
                long confirmed = t.getTeams().stream()
                        .filter(x -> "CONFIRMED".equalsIgnoreCase(x.getRegistrationStatus()) || "SIMULATED".equalsIgnoreCase(x.getRegistrationStatus()) || Boolean.TRUE.equals(x.getSimulated()))
                        .count();
                if (cap > 0 && confirmed >= cap) {
                    return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu đã đủ số đội (" + cap + ")."));
                }
                team.setRegistrationStatus("CONFIRMED");
                t.setTeams(new ArrayList<>(t.getTeams()));
                t.setRegisteredTeams((int) t.getTeams().stream()
                        .filter(x -> "CONFIRMED".equalsIgnoreCase(x.getRegistrationStatus()) || "SIMULATED".equalsIgnoreCase(x.getRegistrationStatus()) || Boolean.TRUE.equals(x.getSimulated()))
                        .count());
                tournamentRepository.save(t);
                scopedActivityNotifyService.notifyTournamentTeam(
                        t, me, teamName,
                        "Đã duyệt đội " + teamName,
                        "Đội \"" + teamName + "\" đã được BTC duyệt vào giải \"" + t.getTitle() + "\".",
                        "TOURNAMENT"
                );
                return ResponseEntity.ok(Map.of("message", "Đã duyệt đội " + teamName + " vào giải.", "team", teamName));
            }
        }
        return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy đội chờ duyệt: " + teamName));
    }

    /** Từ chối hoặc rút đội khỏi giải (xóa khỏi danh sách đăng ký). */
    @PostMapping("/{id}/teams/{teamName}/reject")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("hasAnyRole('ORGANIZER', 'OWNER', 'ADMIN')")
    public ResponseEntity<?> rejectTeam(
            @PathVariable Long id,
            @PathVariable String teamName,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        Tournament t = tournamentRepository.findById(id).orElse(null);
        if (t == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(t, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "🚫 Bạn không có quyền từ chối đội của giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(t)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));

        List<TournamentTeamEntry> currentList = new ArrayList<>(t.getTeams());
        boolean wasConfirmed = currentList.stream().anyMatch(team ->
                team.getTeamName() != null && team.getTeamName().equalsIgnoreCase(teamName)
                        && !"PENDING_PAYMENT".equals(team.getRegistrationStatus()));
        boolean removed = currentList.removeIf(team ->
                team.getTeamName() != null && team.getTeamName().equalsIgnoreCase(teamName));
        if (!removed) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy đội: " + teamName));
        }
        if (wasConfirmed && t.getBracketJson() != null && !t.getBracketJson().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Giải đã bốc thăm chia nhánh nên không thể xoá thẳng đội. Vui lòng chọn Thế chỗ đội hoặc Xử thua 0-3 (Bỏ cuộc)."));
        }
        t.setTeams(currentList);
        t.setRegisteredTeams((int) currentList.stream()
                .filter(x -> "CONFIRMED".equalsIgnoreCase(x.getRegistrationStatus()) || "SIMULATED".equalsIgnoreCase(x.getRegistrationStatus()) || Boolean.TRUE.equals(x.getSimulated()))
                .count());
        if (wasConfirmed && ("FULL".equalsIgnoreCase(t.getStatus()) || "CLOSED".equalsIgnoreCase(t.getStatus()))) {
            t.setStatus("OPEN");
        }
        tournamentRepository.save(t);
        return ResponseEntity.ok(Map.of("message", "Đã gỡ đội " + teamName + " khỏi giải."));
    }

    /** Đội trưởng tự rút đơn / hủy đăng ký đội của mình khỏi giải trước khi bốc thăm. */
    @PostMapping(value = {"/{id}/cancel-registration", "/{id}/teams/{teamName}/cancel"})
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> cancelMyRegistration(
            @PathVariable Long id,
            @PathVariable(required = false) String teamName,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        if (me == null || me.getEmail() == null || me.getEmail().isBlank()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("message", "Vui lòng đăng nhập để thực hiện hủy đăng ký."));
        }
        Tournament t = tournamentRepository.findById(id).orElse(null);
        if (t == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        }
        if (isTournamentClosed(t)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc đóng, không thể hủy đăng ký."));
        }
        if (t.getBracketJson() != null && !t.getBracketJson().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu đã tiến hành bốc thăm chia nhánh. Vui lòng liên hệ trực tiếp Ban Tổ Chức để được hỗ trợ điều chỉnh."));
        }
        String myEmail = me.getEmail().trim().toLowerCase();
        String myPhone = me.getPhone() != null ? me.getPhone().trim() : "";

        List<TournamentTeamEntry> currentList = new ArrayList<>(t.getTeams());
        TournamentTeamEntry target = null;
        for (TournamentTeamEntry entry : currentList) {
            boolean matchesName = (teamName == null || teamName.isBlank() || 
                    (entry.getTeamName() != null && entry.getTeamName().trim().equalsIgnoreCase(teamName.trim())));
            boolean sameEmail = entry.getCaptainEmail() != null && entry.getCaptainEmail().trim().toLowerCase().equals(myEmail);
            boolean samePhone = !myPhone.isEmpty() && entry.getCaptainPhone() != null && entry.getCaptainPhone().trim().equalsIgnoreCase(myPhone);

            if (matchesName && (sameEmail || samePhone)) {
                target = entry;
                break;
            }
        }
        if (target == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy hồ sơ đăng ký đội bóng của bạn trong giải này."));
        }

        final String removedName = target.getTeamName();
        currentList.remove(target);
        t.setTeams(currentList);
        t.setRegisteredTeams((int) currentList.stream()
                .filter(x -> "CONFIRMED".equalsIgnoreCase(x.getRegistrationStatus()) || "SIMULATED".equalsIgnoreCase(x.getRegistrationStatus()) || Boolean.TRUE.equals(x.getSimulated()))
                .count());
        tournamentRepository.save(t);
        // Báo cho Ban Tổ Chức biết có đội trưởng vừa tự rút đơn trước bốc thăm.
        if (t.getOrganizerEmail() != null && !t.getOrganizerEmail().isBlank()) {
            notificationService.notify(
                    "ORGANIZER",
                    t.getOrganizerEmail().trim().toLowerCase(),
                    "Đội rút khỏi giải: " + removedName,
                    "Đội trưởng " + (me.getFullName() != null ? me.getFullName() : myEmail)
                            + " đã hủy đăng ký đội " + removedName + " khỏi giải \"" + t.getTitle() + "\".",
                    "TOURNAMENT",
                    "/giai-dau"
            );
        }
        return ResponseEntity.ok(Map.of(
                "message", "Đã hủy đăng ký thành công cho đội " + removedName + ".",
                "cancelledTeam", removedName
        ));
    }

    /** BTC cập nhật danh sách cầu thủ (Roster) và thông tin đội trưởng của một đội trong giải. */
    @PutMapping("/{id}/teams/{teamName}/roster")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("hasAnyRole('ORGANIZER', 'OWNER', 'ADMIN')")
    public ResponseEntity<?> updateTeamRoster(
            @PathVariable Long id,
            @PathVariable String teamName,
            @RequestBody Map<String, Object> body,
            @AuthenticationPrincipal User me) {
        Tournament t = tournamentRepository.findById(id).orElse(null);
        if (t == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(t, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(t)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu đã kết thúc, không thể sửa danh sách cầu thủ."));
        }
        if (t.getTeams() == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải chưa có đội nào."));
        }
        TournamentTeamEntry found = null;
        for (TournamentTeamEntry entry : t.getTeams()) {
            if (entry.getTeamName() != null && entry.getTeamName().equalsIgnoreCase(teamName.trim())) {
                found = entry;
                break;
            }
        }
        if (found == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy đội " + teamName + " trong giải."));
        }
        if (body.get("captainName") != null) {
            String cn = body.get("captainName").toString().trim();
            if (!cn.isEmpty()) found.setCaptainName(cn);
        }
        if (body.get("captainPhone") != null) {
            found.setCaptainPhone(body.get("captainPhone").toString().trim());
        }
        if (body.get("memberNames") != null) {
            String rawMembers = body.get("memberNames").toString().trim();
            List<String> cleaned = new ArrayList<>();
            for (String part : rawMembers.split("[,\\n\\r;]+")) {
                String p = part.trim();
                if (!p.isEmpty()) cleaned.add(p);
            }
            found.setMemberNames(String.join(", ", cleaned));
            if (!cleaned.isEmpty()) {
                found.setMemberCount(cleaned.size());
            }
        }
        t.setTeams(new ArrayList<>(t.getTeams()));
        tournamentRepository.save(t);
        return ResponseEntity.ok(Map.of(
                "message", "Đã cập nhật danh sách cầu thủ cho đội " + found.getTeamName() + ".",
                "teamName", found.getTeamName(),
                "memberCount", found.getMemberCount() != null ? found.getMemberCount() : 0,
                "memberNames", found.getMemberNames() != null ? found.getMemberNames() : ""
        ));
    }

    /** BTC tinh chỉnh lịch thi đấu (ngày, giờ, sân, trọng tài) cho từng trận lẻ trong nhánh đấu. */
    @PatchMapping("/{id}/matches/{matchId}/schedule")
    @PreAuthorize("hasAnyRole('ORGANIZER', 'OWNER', 'ADMIN')")
    public ResponseEntity<?> updateSingleMatchSchedule(
            @PathVariable Long id,
            @PathVariable String matchId,
            @RequestBody Map<String, Object> body,
            @AuthenticationPrincipal User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(tournament, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(tournament)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu đã kết thúc, không thể đổi lịch trận đấu."));
        }
        if (tournament.getBracketJson() == null || tournament.getBracketJson().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Giải chưa bốc thăm nhánh đấu."));
        }
        Map<String, Object> bracket;
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> parsed = objectMapper.readValue(tournament.getBracketJson(), Map.class);
            bracket = parsed;
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Dữ liệu nhánh đấu bị lỗi."));
        }
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rounds = (List<Map<String, Object>>) bracket.get("rounds");
        Map<String, Object> target = null;
        if (rounds != null) {
            outer:
            for (Map<String, Object> r : rounds) {
                @SuppressWarnings("unchecked")
                List<Map<String, Object>> matches = (List<Map<String, Object>>) r.get("matches");
                if (matches == null) continue;
                for (Map<String, Object> m : matches) {
                    if (matchId.equals(m.get("matchId"))) {
                        target = m;
                        break outer;
                    }
                }
            }
        }
        if (target == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy trận " + matchId + "."));
        }
        if (body.containsKey("matchDate")) {
            target.put("matchDate", str(body.get("matchDate")));
        }
        if (body.containsKey("timeSlot")) {
            target.put("timeSlot", str(body.get("timeSlot")));
        }
        if (body.containsKey("pitchName")) {
            target.put("pitchName", str(body.get("pitchName")));
            target.put("subPitch", str(body.get("pitchName")));
        }
        if (body.containsKey("refereeName")) {
            target.put("refereeName", str(body.get("refereeName")));
        }

        // Chống trùng sân con với các trận khác trong giải hoặc đơn đặt sân của khách
        String checkDate = target.get("matchDate") != null ? String.valueOf(target.get("matchDate")).trim() : "";
        String checkTime = target.get("timeSlot") != null ? String.valueOf(target.get("timeSlot")).trim() : "";
        String checkPitch = target.get("pitchName") != null ? String.valueOf(target.get("pitchName")).trim() : "";
        if (!checkDate.isEmpty() && !checkTime.isEmpty() && !checkPitch.isEmpty()) {
            String checkSub = checkPitch.contains(" - ") ? checkPitch.substring(checkPitch.lastIndexOf(" - ") + 3).trim() : checkPitch;
            if (rounds != null) {
                for (Map<String, Object> r : rounds) {
                    @SuppressWarnings("unchecked")
                    List<Map<String, Object>> matches = (List<Map<String, Object>>) r.get("matches");
                    if (matches == null) continue;
                    for (Map<String, Object> m : matches) {
                        if (matchId.equals(m.get("matchId"))) continue;
                        String mDate = m.get("matchDate") != null ? String.valueOf(m.get("matchDate")).trim() : "";
                        String mTime = m.get("timeSlot") != null ? String.valueOf(m.get("timeSlot")).trim() : "";
                        String mPitch = m.get("pitchName") != null ? String.valueOf(m.get("pitchName")).trim() : "";
                        String mSub = mPitch.contains(" - ") ? mPitch.substring(mPitch.lastIndexOf(" - ") + 3).trim() : mPitch;
                        if (checkDate.equals(mDate) && checkSub.equalsIgnoreCase(mSub)
                                && isSlotOverlapping(checkTime, mTime)) {
                            return ResponseEntity.badRequest().body(Map.of(
                                    "message", "Trùng lịch với trận " + m.get("matchId") + " trên " + checkPitch + " lúc " + mTime + "!"));
                        }
                    }
                }
            }
            com.turfzone.model.Pitch hostPitch = pitchRepository.findAll().stream()
                    .filter(p -> p.getName() != null && tournament.getPitchName() != null
                            && p.getName().trim().equalsIgnoreCase(tournament.getPitchName().trim()))
                    .findFirst().orElse(null);
            if (hostPitch != null) {
                boolean conflictBooking = bookingRepository.findByPitchIdAndBookingDate(hostPitch.getId(), checkDate).stream()
                        .filter(b -> b.getStatus() == null || !"CANCELLED".equalsIgnoreCase(b.getStatus()))
                        .anyMatch(b -> checkSub.equalsIgnoreCase(b.getCourtName() != null ? b.getCourtName().trim() : "")
                                && isSlotOverlapping(checkTime, b.getTimeSlot()));
                if (conflictBooking) {
                    return ResponseEntity.badRequest().body(Map.of(
                            "message", "Sân " + checkSub + " đã có khách đặt/cọc vào khung giờ " + checkTime + " ngày " + checkDate + "!"));
                }
            }
        }
        try {
            tournament.setBracketJson(objectMapper.writeValueAsString(bracket));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Lỗi lưu lịch trận đấu."));
        }
        tournamentRepository.save(tournament);
        scopedActivityNotifyService.notifyTournamentParticipants(
                tournament, null,
                "Cập nhật lịch trận " + matchId,
                "BTC vừa cập nhật lịch thi đấu cho trận " + matchId + " của giải \"" + tournament.getTitle() + "\".",
                "MATCH"
        );
        return ResponseEntity.ok(Map.of(
                "message", "Đã cập nhật lịch thi đấu cho trận " + matchId + ".",
                "match", target,
                "bracket", bracket
        ));
    }

    /** BTC phát thông báo điều hành giải đấu tới toàn bộ đội bóng tham gia & danh sách mời. */
    @PostMapping("/{id}/announce")
    @PreAuthorize("hasAnyRole('ORGANIZER', 'OWNER', 'ADMIN')")
    public ResponseEntity<?> broadcastAnnouncement(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            @AuthenticationPrincipal User me) {
        Tournament tournament = tournamentRepository.findById(id).orElse(null);
        if (tournament == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(tournament, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }

        String title = body.get("title") != null ? body.get("title").toString().trim() : "";
        String content = body.get("content") != null ? body.get("content").toString().trim() : "";
        boolean sendEmail = Boolean.TRUE.equals(body.get("sendEmail"));

        if (title.isEmpty() || content.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng nhập đầy đủ tiêu đề và nội dung thông báo."));
        }

        String link = "/?tab=tournaments&tournamentId=" + tournament.getId();
        Set<String> targetEmails = new LinkedHashSet<>();
        if (tournament.getTeams() != null) {
            for (TournamentTeamEntry tm : tournament.getTeams()) {
                if (tm.getCaptainEmail() != null && !tm.getCaptainEmail().isBlank()) {
                    targetEmails.add(tm.getCaptainEmail().trim().toLowerCase());
                }
            }
        }
        if (tournament.getInvitedEmails() != null) {
            for (String em : tournament.getInvitedEmails()) {
                if (em != null && !em.isBlank()) {
                    targetEmails.add(em.trim().toLowerCase());
                }
            }
        }

        int notifiedCount = 0;
        int emailedCount = 0;
        for (String email : targetEmails) {
            try {
                notificationService.notify(
                        "PLAYER",
                        email,
                        "📢 [BTC " + tournament.getTitle() + "] " + title,
                        content,
                        "TOURNAMENT_ANNOUNCEMENT",
                        link
                );
                notifiedCount++;
            } catch (Exception ignored) {}

            if (sendEmail && com.turfzone.service.EmailService.isValidEmail(email)) {
                String html = "<div style=\"font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:14px;padding:24px;background:#ffffff\">"
                        + "<h2 style=\"margin:0 0 12px;color:#0369a1;font-size:18px\">📢 Thông Báo Từ Ban Tổ Chức: " + tournament.getTitle() + "</h2>"
                        + "<h3 style=\"margin:0 0 10px;color:#0f172a;font-size:16px\">" + title + "</h3>"
                        + "<p style=\"color:#334155;font-size:14px;line-height:1.6;white-space:pre-line\">" + content + "</p>"
                        + "<hr style=\"border:none;border-top:1px solid #e2e8f0;margin:20px 0\"/>"
                        + "<p style=\"font-size:12px;color:#64748b;margin:0\">Hệ thống điều hành giải đấu Turfzone • Sân: "
                        + (tournament.getPitchName() != null ? tournament.getPitchName() : "Đà Nẵng") + "</p>"
                        + "</div>";
                if (emailService.sendHtmlDirect(email, "[BTC " + tournament.getTitle() + "] " + title, html)) {
                    emailedCount++;
                }
            }
        }

        // Gửi thêm 1 thông báo chung lên hệ thống nếu giải chưa có email đội trưởng riêng
        notificationService.notify(
                "ALL",
                "📢 [BTC " + tournament.getTitle() + "] " + title,
                content,
                "TOURNAMENT",
                link
        );

        return ResponseEntity.ok(Map.of(
                "message", "Đã phát thông báo tới toàn giải (" + notifiedCount + " tài khoản nhận thông báo"
                        + (sendEmail ? ", " + emailedCount + " email đã gửi" : "") + ").",
                "notifiedCount", notifiedCount,
                "emailedCount", emailedCount
        ));
    }

    // ============================================================
    // TRỌNG TÀI (BTC / ADMIN)
    // ============================================================

    /** Danh sách trọng tài của một giải. */
    @GetMapping("/{id}/referees")
    @PreAuthorize("hasAnyRole('ORGANIZER', 'OWNER', 'ADMIN')")
    public ResponseEntity<?> listReferees(@PathVariable Long id) {
        Tournament t = tournamentRepository.findById(id).orElse(null);
        if (t == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (isTournamentClosed(t)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));

        List<Map<String, Object>> out = new ArrayList<>();
        for (TournamentReferee r : refereeRepository.findByTournamentIdOrderByNameAsc(id)) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", r.getId());
            row.put("name", r.getName());
            row.put("email", r.getEmail());
            row.put("phone", r.getPhone());
            row.put("status", r.getStatus());
            row.put("notes", r.getNotes());
            row.put("assignedAt", r.getAssignedAt());
            out.add(row);
        }
        return ResponseEntity.ok(out);
    }

    /** Thêm trọng tài vào giải. */
    @PostMapping("/{id}/referees")
    @PreAuthorize("hasAnyRole('ORGANIZER', 'OWNER', 'ADMIN')")
    public ResponseEntity<?> addReferee(@PathVariable Long id, @RequestBody Map<String, Object> req, @AuthenticationPrincipal User me) {
        Tournament t = tournamentRepository.findById(id).orElse(null);
        if (t == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(t, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(t)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));

        String name = req.get("name") != null ? req.get("name").toString().trim() : "";
        if (name.length() < 2 || name.length() > 80) {
            return ResponseEntity.badRequest().body(Map.of("message", "Tên trọng tài phải từ 2 đến 80 ký tự."));
        }
        String email = req.get("email") != null ? req.get("email").toString().trim().toLowerCase() : "";
        String phone = req.get("phone") != null ? req.get("phone").toString().trim() : "";
        String notes = req.get("notes") != null ? req.get("notes").toString().trim() : null;

        if (!email.isEmpty() && refereeRepository.existsByTournamentIdAndEmail(id, email)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Trọng tài này đã có trong giải."));
        }
        if (!phone.isEmpty() && refereeRepository.existsByTournamentIdAndPhone(id, phone)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Số điện thoại này đã được dùng."));
        }

        TournamentReferee saved = refereeRepository.save(TournamentReferee.builder()
                .tournamentId(id)
                .name(name)
                .email(email.isEmpty() ? null : email)
                .phone(phone.isEmpty() ? null : phone)
                .notes(notes)
                .build());

        return ResponseEntity.ok(Map.of("message", "Đã thêm trọng tài " + name + ".", "id", saved.getId()));
    }

    /** Xóa trọng tài khỏi giải. */
    @DeleteMapping("/{id}/referees/{refId}")
    @PreAuthorize("hasAnyRole('ORGANIZER', 'OWNER', 'ADMIN')")
    public ResponseEntity<?> removeReferee(@PathVariable Long id, @PathVariable Long refId, @AuthenticationPrincipal User me) {
        Tournament t = tournamentRepository.findById(id).orElse(null);
        if (t == null) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));
        if (!canManageTournament(t, me)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Bạn không có quyền thao tác trên giải đấu do Ban Tổ Chức khác quản lý."));
        }
        if (isTournamentClosed(t)) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu này đã kết thúc hoặc hết thời gian tổ chức, chỉ có thể xem dữ liệu và không thể chỉnh sửa thêm."));
        if (false) return ResponseEntity.badRequest().body(Map.of("message", "Giải đấu không tồn tại"));

        refereeRepository.deleteByIdAndTournamentId(refId, id);
        return ResponseEntity.ok(Map.of("message", "Đã xóa trọng tài.", "id", refId));
    }

    /** BTC hoặc ADMIN ủy quyền (hoặc gỡ ủy quyền) cho một Chủ sân quản lý giải đấu này. */
    @PutMapping("/{id}/delegate")
    @PreAuthorize("hasAnyRole('ORGANIZER', 'ADMIN')")
    public ResponseEntity<?> delegateTournament(
            @PathVariable Long id,
            @RequestBody Map<String, Object> req,
            @AuthenticationPrincipal User me) {
        Tournament t = tournamentRepository.findById(id).orElse(null);
        if (t == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Giải đấu không tồn tại."));
        }
        boolean isAdmin = me != null && me.getRole() != null && "ADMIN".equalsIgnoreCase(me.getRole().name());
        boolean isCreator = me != null
                && ((t.getOrganizerId() != null && t.getOrganizerId().equals(me.getId()))
                || (t.getOrganizerEmail() != null && me.getEmail() != null
                && t.getOrganizerEmail().equalsIgnoreCase(me.getEmail())));
        if (!isAdmin && !isCreator) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Chỉ người tạo giải hoặc Quản trị viên mới có quyền ủy quyền giải đấu."));
        }

        String email = req.get("email") == null ? "" : String.valueOf(req.get("email")).trim().toLowerCase();
        if (email.isEmpty()) {
            t.setDelegatedOwnerId(null);
            t.setDelegatedOwnerEmail(null);
            tournamentRepository.save(t);
            return ResponseEntity.ok(Map.of("message", "Đã gỡ ủy quyền quản lý giải đấu."));
        }

        User target = userRepository.findByEmail(email).orElse(null);
        if (target == null) {
            return ResponseEntity.badRequest()
                    .body(Map.of("message", "Không tìm thấy tài khoản Chủ sân với email: " + email));
        }
        String targetRole = target.getRole() != null ? target.getRole().name() : "";
        if (!"OWNER".equalsIgnoreCase(targetRole) && !"ORGANIZER".equalsIgnoreCase(targetRole) && !"ADMIN".equalsIgnoreCase(targetRole)) {
            return ResponseEntity.badRequest()
                    .body(Map.of("message", "Tài khoản này không phải Chủ sân hoặc Ban Tổ Chức."));
        }

        t.setDelegatedOwnerId(target.getId());
        t.setDelegatedOwnerEmail(target.getEmail());
        tournamentRepository.save(t);

        notificationService.notify(target.getEmail(),
                "Bạn được ủy quyền quản lý giải " + t.getTitle(),
                "Ban Tổ Chức đã ủy quyền cho bạn quản lý giải đấu " + t.getTitle() + ".",
                "TOURNAMENT", "/?tab=tournaments&tournamentId=" + t.getId());

        return ResponseEntity.ok(Map.of(
                "message", "Đã ủy quyền giải đấu cho " + target.getFullName() + " (" + target.getEmail() + ").",
                "delegatedOwnerId", target.getId(),
                "delegatedOwnerEmail", target.getEmail()));
    }
}
