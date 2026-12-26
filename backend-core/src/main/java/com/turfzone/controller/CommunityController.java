package com.turfzone.controller;

import com.turfzone.model.MatchmakingPost;
import com.turfzone.model.TeamReview;
import com.turfzone.repository.UserRepository;
import com.turfzone.service.NotificationService;
import com.turfzone.repository.MatchmakingPostRepository;
import com.turfzone.repository.TeamReviewRepository;
import com.turfzone.repository.TournamentRepository;
import com.turfzone.service.TeamFormService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import java.time.LocalDateTime;
import java.util.*;

/**
 * API Cộng đồng: Chợ kèo giao hữu, Chợ kèo khẩn cấp, BXH phong độ và Đánh giá Fair-play.
 *
 * <p>Hệ thống KHÔNG dùng điểm Elo. Mọi xếp hạng đều tính trực tiếp từ lịch sử
 * thi đấu thật ({@link TeamFormService}) và điểm uy tín Fair-play
 * ({@code reputationScore}).</p>
 */
@RestController
@RequestMapping("/api/v1/community")
@RequiredArgsConstructor
public class CommunityController {

    private final MatchmakingPostRepository matchmakingPostRepository;
    private final TeamReviewRepository teamReviewRepository;
    private final TournamentRepository tournamentRepository;
    private final TeamFormService teamFormService;
    private final NotificationService notificationService;
    private final UserRepository userRepository;
    private final com.turfzone.repository.MatchResultRepository matchResultRepository;

    // =====================================================================
    // CHỢ KẸO GIAO HỮU
    // =====================================================================

    /** Tra cứu hồ sơ người đại diện & lịch sử thi đấu gần nhất theo SĐT hoặc tên đội. */
    @GetMapping("/captain-profile")
    public ResponseEntity<Map<String, Object>> getCaptainProfile(
            @RequestParam(required = false) String phone,
            @RequestParam(required = false) String teamName,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        String cleanPhone = phone != null ? phone.replaceAll("[\\s.-]", "").trim() : "";
        com.turfzone.model.User foundUser = null;
        if (!cleanPhone.isEmpty()) {
            List<com.turfzone.model.User> list = userRepository.findUsersByPhone(cleanPhone);
            if (list.isEmpty() && phone != null) {
                list = userRepository.findUsersByPhone(phone.trim());
            }
            if (!list.isEmpty()) {
                foundUser = list.get(0);
            }
        }

        String lookupTeam = (teamName != null && !teamName.isBlank())
                ? teamName.trim()
                : (foundUser != null && foundUser.getCurrentClub() != null ? foundUser.getCurrentClub() : "");

        boolean isPrivilegedOrSelf = me != null && (
                (me.getRole() != null && "ADMIN".equalsIgnoreCase(me.getRole().name()))
                        || (foundUser != null && foundUser.getId() != null && foundUser.getId().equals(me.getId()))
        );
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("found", foundUser != null);
        if (foundUser != null) {
            out.put("fullName", foundUser.getFullName());
            String rawPhone = foundUser.getPhone();
            String maskedPhone = (rawPhone != null && rawPhone.length() > 7)
                    ? rawPhone.substring(0, 4) + "****" + rawPhone.substring(rawPhone.length() - 3)
                    : "***";
            out.put("phone", (me != null || isPrivilegedOrSelf) ? rawPhone : maskedPhone);
            out.put("role", foundUser.getRole() != null ? foundUser.getRole().name() : "PLAYER");
            out.put("area", foundUser.getArea());
            out.put("position", foundUser.getPosition());
            out.put("level", foundUser.getLevel());
            out.put("dominantFoot", foundUser.getDominantFoot());
            out.put("jerseyNumber", foundUser.getJerseyNumber());
            out.put("eloRating", foundUser.getEloRating() != null ? foundUser.getEloRating() : 1200);
            out.put("currentClub", foundUser.getCurrentClub());
        } else {
            out.put("phone", phone);
            out.put("eloRating", 1200);
            out.put("currentClub", lookupTeam);
        }

        if (!lookupTeam.isBlank()) {
            TeamFormService.FormRecord f = teamFormService.formOf(lookupTeam);
            out.put("form", f.form());
            out.put("record", f.record());
            out.put("winRate", f.winRate());

            List<Map<String, Object>> recent = matchResultRepository
                    .findByTeamAIgnoreCaseOrTeamBIgnoreCaseOrderByPlayedAtDesc(lookupTeam, lookupTeam)
                    .stream()
                    .limit(5)
                    .map(mr -> {
                        Map<String, Object> row = new LinkedHashMap<>();
                        row.put("teamA", mr.getTeamA());
                        row.put("teamB", mr.getTeamB());
                        row.put("scoreA", mr.getScoreA());
                        row.put("scoreB", mr.getScoreB());
                        row.put("winner", mr.getWinner());
                        row.put("roundName", mr.getRoundName());
                        row.put("playedAt", mr.getPlayedAt());
                        return row;
                    })
                    .toList();
            out.put("recentMatches", recent);
        } else {
            out.put("recentMatches", List.of());
        }

        return ResponseEntity.ok(out);
    }

    @GetMapping("/matchmaking-posts")
    public ResponseEntity<List<MatchmakingPost>> getMatchmakingPosts() {
        List<MatchmakingPost> posts = matchmakingPostRepository.findAllByOrderByCreatedAtDesc();
        // Batch load team form in a single query to avoid N+1 latency on cloud MySQL
        Set<String> uniqueNames = new LinkedHashSet<>();
        for (MatchmakingPost p : posts) {
            if (p != null && p.getTeamName() != null && !p.getTeamName().isBlank()) {
                uniqueNames.add(p.getTeamName().trim());
            }
        }
        Map<String, TeamFormService.FormRecord> formsByTeam = teamFormService.formsOf(uniqueNames);
        for (MatchmakingPost p : posts) {
            if (p == null || p.getTeamName() == null) continue;
            TeamFormService.FormRecord f = formsByTeam.getOrDefault(
                    p.getTeamName().trim().toLowerCase(),
                    TeamFormService.FormRecord.empty()
            );
            p.setForm(f.form());
            p.setRecord(f.record());
            p.setWinRate(f.winRate());
        }
        return ResponseEntity.ok(posts);
    }

    /** Gắn phong độ live của đội đăng kèo (không lưu DB). */
    private void attachForm(MatchmakingPost p) {
        if (p == null || p.getTeamName() == null) return;
        TeamFormService.FormRecord f = teamFormService.formOf(p.getTeamName());
        p.setForm(f.form());
        p.setRecord(f.record());
        p.setWinRate(f.winRate());
    }

    @PostMapping("/matchmaking-posts")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> createMatchmakingPost(@RequestBody Map<String, Object> req) {
        String teamName = str(req.get("teamName"));
        String captainName = str(req.get("captainName"));
        String captainPhone = str(req.get("captainPhone"));
        String pitchName = str(req.get("pitchName"));
        String address = str(req.get("address"));
        String matchTime = str(req.get("matchTime"));

        // Không bịt lỗi luồng UI thiếu thông tin bắt buộc
        if (teamName == null || captainPhone == null || matchTime == null || pitchName == null) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "Thiếu thông tin: cần teamName, captainPhone, matchTime và pitchName để đăng kèo."));
        }
        String normalizedCapPhone = captainPhone.replaceAll("[\\s.-]", "");
        if (!normalizedCapPhone.matches("^(0[35789])[0-9]{8}$")) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "Số điện thoại đội trưởng không hợp lệ (cần 10 chữ số, VD: 0912345678)."));
        }
        captainPhone = normalizedCapPhone;

        String pitchType = str(req.get("pitchType"));
        String paymentModel = str(req.get("paymentModel"));
        Long estimatedFee = null;
        if (req.get("estimatedFee") != null) {
            try {
                estimatedFee = Long.parseLong(req.get("estimatedFee").toString().trim());
                if (estimatedFee < 0) {
                    return ResponseEntity.badRequest().body(Map.of("error", "Phí dự kiến không thể âm."));
                }
            } catch (NumberFormatException e) {
                // Trước đây NumberFormatException nổi lên -> HTTP 500 thay vì 400.
                return ResponseEntity.badRequest().body(Map.of("error", "Phí dự kiến không hợp lệ."));
            }
        }
        String note = str(req.get("note"));

        String postType = str(req.get("postType"));
        postType = (postType == null || postType.isBlank()) ? "MATCH" : postType.trim().toUpperCase();
        if (!java.util.Set.of("MATCH", "SOS_GUEST").contains(postType)) {
            postType = "MATCH";
        }

        String neededPosition = str(req.get("neededPosition"));
        if (neededPosition == null || neededPosition.isBlank()) neededPosition = "BAT_KY";

        Integer neededCount = 1;
        if (req.get("neededCount") != null) {
            try {
                neededCount = Math.max(1, Integer.parseInt(req.get("neededCount").toString().trim()));
            } catch (NumberFormatException ignored) {}
        }

        String matchStyle = str(req.get("matchStyle"));
        if (matchStyle == null || matchStyle.isBlank()) matchStyle = "DUONG_SINH";

        String ageGroup = str(req.get("ageGroup"));
        if (ageGroup == null || ageGroup.isBlank()) ageGroup = "U25_U35";

        String homeKitColor = str(req.get("homeKitColor"));
        if (homeKitColor == null || homeKitColor.isBlank()) homeKitColor = "Đỏ";

        String refereeOption = str(req.get("refereeOption"));
        if (refereeOption == null || refereeOption.isBlank()) refereeOption = "TU_BAT";

        String waterOption = str(req.get("waterOption"));
        if (waterOption == null || waterOption.isBlank()) waterOption = "CAM_THUNG";

        Boolean isDirectInvite = Boolean.TRUE.equals(req.get("isDirectInvite")) || "true".equalsIgnoreCase(str(req.get("isDirectInvite")));
        String invitedContact = str(req.get("invitedContact"));
        Integer eloRating = 1200;
        if (req.get("eloRating") != null) {
            try {
                eloRating = Integer.parseInt(req.get("eloRating").toString().trim());
            } catch (NumberFormatException ignored) {}
        }

        MatchmakingPost post = MatchmakingPost.builder()
                .teamName(teamName)
                .captainName(captainName != null ? captainName : captainPhone)
                .captainPhone(captainPhone)
                .pitchName(pitchName)
                .address(address)
                .matchTime(matchTime)
                .pitchType(pitchType)
                .paymentModel(paymentModel)
                .estimatedFee(estimatedFee)
                .note(note)
                .postType(postType)
                .neededPosition(neededPosition)
                .neededCount(neededCount)
                .joinedCount(0)
                .matchStyle(matchStyle)
                .ageGroup(ageGroup)
                .homeKitColor(homeKitColor)
                .refereeOption(refereeOption)
                .waterOption(waterOption)
                .isDirectInvite(isDirectInvite)
                .invitedContact(invitedContact)
                .eloRating(eloRating)
                .status("OPEN")
                .createdAt(LocalDateTime.now())
                .build();

        MatchmakingPost saved = matchmakingPostRepository.save(post);
        attachForm(saved);

        // Gửi thông báo đến đối thủ nếu là kèo mời đích danh (SĐT hoặc Email)
        if (Boolean.TRUE.equals(saved.getIsDirectInvite()) && saved.getInvitedContact() != null) {
            String contact = saved.getInvitedContact().trim();
            String targetEmail = null;
            if (contact.contains("@")) {
                targetEmail = contact.toLowerCase();
            } else {
                String cleanPhone = contact.replaceAll("\\s+", "");
                targetEmail = userRepository.findByPhone(cleanPhone).map(com.turfzone.model.User::getEmail).orElse(null);
            }

            if (targetEmail != null) {
                notificationService.notify(
                        "PLAYER",
                        targetEmail,
                        "🎯 Lời mời thi đấu giao hữu từ " + saved.getTeamName(),
                        saved.getTeamName() + " đã gửi lời mời giao hữu đích danh cho bạn tại " 
                                + saved.getPitchName() + " (" + saved.getMatchTime() + "). Bấm để xem chi tiết và nhận kèo!",
                        "MATCH_INVITE",
                        "/?tab=matchmaking&matchId=" + saved.getId()
                );
            }
        }

        return ResponseEntity.ok(saved);
    }

    @PostMapping("/matchmaking-posts/{id}/accept")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> acceptMatchmakingPost(@PathVariable Long id, @RequestBody Map<String, Object> req, @AuthenticationPrincipal com.turfzone.model.User me) {
        MatchmakingPost post = matchmakingPostRepository.findByIdForUpdate(id).orElse(null);
        if (post == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Kèo giao lưu không tồn tại hoặc đã hủy"));
        }

        if (!"OPEN".equalsIgnoreCase(post.getStatus())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Kèo này đã có đối thủ nhận!"));
        }

        // Chặn: người tạo kèo không tự nhận kèo của chính mình.
        if (me != null && post.getCaptainPhone() != null) {
            String myPhone = me.getPhone() == null ? "" : me.getPhone().replaceAll("[\\s.-]", "");
            String postPhone = post.getCaptainPhone().replaceAll("[\\s.-]", "");
            if (!myPhone.isEmpty() && myPhone.equals(postPhone)) {
                return ResponseEntity.badRequest().body(Map.of("error", "Bạn không thể tự nhận kèo của đội mình."));
            }
        }

        // Chặn người thứ 3 nhận kèo mời đích danh (isDirectInvite = true)
        if (Boolean.TRUE.equals(post.getIsDirectInvite()) && post.getInvitedContact() != null && !post.getInvitedContact().isBlank()) {
            String invited = post.getInvitedContact().trim();
            boolean isAdmin = me != null && me.getRole() != null && "ADMIN".equalsIgnoreCase(me.getRole().name());
            boolean allowed = isAdmin;
            if (!allowed && me != null) {
                if (invited.contains("@")) {
                    allowed = me.getEmail() != null && me.getEmail().trim().equalsIgnoreCase(invited);
                } else {
                    String invPhone = invited.replaceAll("[\\s.-]", "");
                    String myPhone = me.getPhone() == null ? "" : me.getPhone().replaceAll("[\\s.-]", "");
                    String reqPhone = str(req.get("opponentCaptainPhone"));
                    String normReqPhone = reqPhone == null ? "" : reqPhone.replaceAll("[\\s.-]", "");
                    allowed = (!myPhone.isEmpty() && myPhone.equals(invPhone))
                            || (!normReqPhone.isEmpty() && normReqPhone.equals(invPhone));
                }
            }
            if (!allowed) {
                return ResponseEntity.status(403).body(Map.of(
                        "error", "Đây là kèo mời đích danh. Chỉ đội bóng được mời mới có thể nhận kèo này."));
            }
        }

        String opponentTeamName = str(req.get("opponentTeamName"));
        String opponentCaptainName = str(req.get("opponentCaptainName"));
        String opponentCaptainPhone = str(req.get("opponentCaptainPhone"));

        if (opponentCaptainPhone == null) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "Thiếu số điện thoại liên hệ để nhận kèo / nhận chân."));
        }
        String normalizedOppPhone = opponentCaptainPhone.replaceAll("[\\s.-]", "");
        if (!normalizedOppPhone.matches("^(0[35789])[0-9]{8}$")) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "Số điện thoại liên hệ không hợp lệ (cần 10 chữ số, VD: 0912345678)."));
        }
        opponentCaptainPhone = normalizedOppPhone;

        if ("SOS_GUEST".equalsIgnoreCase(post.getPostType())) {
            String cleanOppPhone = opponentCaptainPhone.replaceAll("\\s+", "");
            List<String> entries = new ArrayList<>();
            if (post.getSosParticipants() != null && !post.getSosParticipants().isBlank()) {
                for (String item : post.getSosParticipants().split(";")) {
                    if (!item.isBlank()) entries.add(item.trim());
                }
            }
            boolean alreadyJoined = entries.stream().anyMatch(entry -> {
                String[] parts = entry.split("\\|");
                return parts.length >= 2 && parts[1].replaceAll("\\s+", "").equals(cleanOppPhone);
            });
            if (alreadyJoined) {
                return ResponseEntity.badRequest().body(Map.of("error", "Bạn đã nhận chân ở tin SOS này rồi."));
            }

            String safeName = (opponentCaptainName != null && !opponentCaptainName.isBlank()
                    ? opponentCaptainName
                    : opponentCaptainPhone).replace("|", " ").replace(";", " ").trim();
            entries.add(safeName + "|" + cleanOppPhone);
            post.setSosParticipants(String.join(";", entries));

            int currentJoined = entries.size();
            post.setJoinedCount(currentJoined);
            int needed = post.getNeededCount() != null ? post.getNeededCount() : 1;
            if (currentJoined >= needed) {
                post.setStatus("MATCHED");
            }
            post.setOpponentTeamName(opponentTeamName != null && !opponentTeamName.isBlank() ? opponentTeamName : "Viện Binh");
            post.setOpponentCaptainName(safeName);
            post.setOpponentCaptainPhone(opponentCaptainPhone);
            post.setMatchedAt(LocalDateTime.now());
            matchmakingPostRepository.save(post);

            String ownerMail = post.getCaptainPhone() != null
                    ? userRepository.findByPhone(post.getCaptainPhone().replaceAll("\\s+", ""))
                            .map(u -> u.getEmail())
                            .orElse(null)
                    : null;
            if (ownerMail != null) {
                notificationService.notify("PLAYER", ownerMail,
                        "Viện binh đã nhận lời đá ké: " + post.getTeamName(),
                        safeName + " (" + post.getOpponentCaptainPhone() + ") đã nhận lời (" + currentJoined + "/" + needed + ") tại "
                                + post.getPitchName() + " lúc " + post.getMatchTime() + ".",
                        "SOS_GUEST", null);
            }
            if (me != null && me.getEmail() != null && !me.getEmail().isBlank()) {
                notificationService.notify("PLAYER", me.getEmail(),
                        "Xác nhận nhận chân SOS: " + post.getTeamName(),
                        "Bạn đã đăng ký đá ké tại " + post.getPitchName() + " lúc " + post.getMatchTime()
                                + ". SĐT đội trưởng: " + (post.getCaptainPhone() != null ? post.getCaptainPhone() : "Đang cập nhật") + ".",
                        "SOS_GUEST", null);
            }

            return ResponseEntity.ok(Map.of(
                    "message", "Nhận chân thành công (" + currentJoined + "/" + needed + ")! Vui lòng liên hệ đội trưởng (" + post.getCaptainPhone() + ").",
                    "post", post));
        }

        if (opponentTeamName == null) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "Thiếu tên đội nhận kèo: cần opponentTeamName."));
        }

        String awayKitColor = str(req.get("awayKitColor"));
        if (awayKitColor != null && !awayKitColor.isBlank()) {
            post.setAwayKitColor(awayKitColor);
        }

        post.setStatus("MATCHED");
        post.setOpponentTeamName(opponentTeamName);
        post.setOpponentCaptainName(opponentCaptainName != null ? opponentCaptainName : opponentCaptainPhone);
        post.setOpponentCaptainPhone(opponentCaptainPhone);
        post.setMatchedAt(LocalDateTime.now());

        matchmakingPostRepository.save(post);

        // Báo cho chủ kèo biết có đội đã nhận kèo của mình (tra email từ SĐT trong bài đăng).
        String ownerMail = post.getCaptainPhone() != null
                ? userRepository.findByPhone(post.getCaptainPhone().replaceAll("\\s+", ""))
                        .map(u -> u.getEmail())
                        .orElse(null)
                : null;
        if (ownerMail != null) {
            notificationService.notify("PLAYER", ownerMail,
                    "Có đội đã nhận kèo của bạn: " + post.getTeamName(),
                    opponentTeamName + " (Đội trưởng: " + post.getOpponentCaptainName() + ") đã nhận kèo "
                            + post.getPitchName() + " lúc " + post.getMatchTime() + ".",
                    "MATCHMAKING", null);
        }
        // Báo xác nhận ngược lại cho người nhận kèo.
        if (me != null && me.getEmail() != null && !me.getEmail().isBlank()) {
            notificationService.notify("PLAYER", me.getEmail(),
                    "Xác nhận nhận kèo: " + post.getTeamName(),
                    "Đội " + opponentTeamName + " đã chốt kèo tại " + post.getPitchName() + " lúc " + post.getMatchTime()
                            + ". SĐT đối thủ: " + (post.getCaptainPhone() != null ? post.getCaptainPhone() : "Đang cập nhật") + ".",
                    "MATCHMAKING", null);
        }

        return ResponseEntity.ok(Map.of(
                "message", "Ghép kèo thành công! Chúc hai đội thi đấu Fairplay.",
                "post", post
        ));
    }

    @PostMapping("/matchmaking-posts/{id}/cancel")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> cancelMatchmakingPost(
            @PathVariable Long id,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        MatchmakingPost post = matchmakingPostRepository.findByIdForUpdate(id).orElse(null);
        if (post == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Kèo giao lưu không tồn tại."));
        }
        if ("COMPLETED".equalsIgnoreCase(post.getStatus()) || Boolean.TRUE.equals(post.getIsCompleted())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Trận đấu đã kết thúc, không thể hủy hoặc rút kèo."));
        }
        if ("CANCELLED".equalsIgnoreCase(post.getStatus())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Kèo này đã được hủy trước đó."));
        }

        String myPhone = (me != null && me.getPhone() != null) ? me.getPhone().replaceAll("\\s+", "") : "";
        String capPhone = post.getCaptainPhone() != null ? post.getCaptainPhone().replaceAll("\\s+", "") : "";
        String oppPhone = post.getOpponentCaptainPhone() != null ? post.getOpponentCaptainPhone().replaceAll("\\s+", "") : "";
        boolean isAdmin = me != null && me.getRole() != null && "ADMIN".equalsIgnoreCase(me.getRole().name());
        boolean isCreator = !myPhone.isEmpty() && myPhone.equals(capPhone);
        boolean isOpponent = !myPhone.isEmpty() && myPhone.equals(oppPhone);

        if ("SOS_GUEST".equalsIgnoreCase(post.getPostType()) && !isCreator && !isAdmin) {
            List<String> entries = new ArrayList<>();
            boolean removed = false;
            if (post.getSosParticipants() != null && !post.getSosParticipants().isBlank()) {
                for (String item : post.getSosParticipants().split(";")) {
                    if (item.isBlank()) continue;
                    String[] parts = item.split("\\|");
                    if (parts.length >= 2 && !myPhone.isEmpty() && parts[1].replaceAll("\\s+", "").equals(myPhone)) {
                        removed = true;
                        continue;
                    }
                    entries.add(item.trim());
                }
            }
            if (!removed && !isOpponent) {
                return ResponseEntity.status(403).body(Map.of("error", "Bạn không nằm trong danh sách nhận chân của kèo SOS này."));
            }
            post.setSosParticipants(String.join(";", entries));
            post.setJoinedCount(entries.size());
            int needed = post.getNeededCount() != null ? post.getNeededCount() : 1;
            if (entries.size() < needed) {
                post.setStatus("OPEN");
            }
            if (!entries.isEmpty()) {
                String[] last = entries.get(entries.size() - 1).split("\\|");
                post.setOpponentCaptainName(last[0]);
                post.setOpponentCaptainPhone(last.length >= 2 ? last[1] : null);
            } else {
                post.setOpponentTeamName(null);
                post.setOpponentCaptainName(null);
                post.setOpponentCaptainPhone(null);
                post.setMatchedAt(null);
            }
            MatchmakingPost saved = matchmakingPostRepository.save(post);
            attachForm(saved);
            if (!capPhone.isEmpty()) {
                userRepository.findByPhone(capPhone).ifPresent(u -> notificationService.notify("PLAYER", u.getEmail(),
                        "Viện binh rút khỏi kèo SOS: " + post.getTeamName(),
                        (me != null ? me.getFullName() : "Người chơi") + " đã rút khỏi ca đá lúc " + post.getMatchTime() + ". Tin SOS đã mở lại vị trí trống.",
                        "SOS_GUEST", null));
            }
            return ResponseEntity.ok(Map.of("message", "Đã rút khỏi kèo SOS và mở lại vị trí trống.", "post", saved));
        }

        if (isCreator || isAdmin) {
            post.setStatus("CANCELLED");
            MatchmakingPost saved = matchmakingPostRepository.save(post);
            attachForm(saved);
            if (!oppPhone.isEmpty()) {
                userRepository.findByPhone(oppPhone).ifPresent(u -> notificationService.notify("PLAYER", u.getEmail(),
                        "Chủ kèo đã hủy kèo: " + post.getTeamName(),
                        "Kèo tại " + post.getPitchName() + " lúc " + post.getMatchTime() + " đã bị chủ kèo hủy.",
                        "MATCHMAKING", null));
            }
            return ResponseEntity.ok(Map.of("message", "Đã hủy bài đăng kèo thành công.", "post", saved));
        }

        if (isOpponent && "MATCHED".equalsIgnoreCase(post.getStatus())) {
            String prevTeam = post.getOpponentTeamName();
            post.setStatus("OPEN");
            post.setOpponentTeamName(null);
            post.setOpponentCaptainName(null);
            post.setOpponentCaptainPhone(null);
            post.setAwayKitColor(null);
            post.setMatchedAt(null);
            MatchmakingPost saved = matchmakingPostRepository.save(post);
            attachForm(saved);
            if (!capPhone.isEmpty()) {
                userRepository.findByPhone(capPhone).ifPresent(u -> notificationService.notify("PLAYER", u.getEmail(),
                        "Đối thủ đã rút kèo: " + post.getTeamName(),
                        (prevTeam != null ? prevTeam : "Đối thủ") + " đã rút khỏi kèo lúc " + post.getMatchTime() + ". Kèo đã tự mở lại cho đội khác.",
                        "MATCHMAKING", null));
            }
            return ResponseEntity.ok(Map.of("message", "Đã rút khỏi kèo. Kèo đã được mở lại trên chợ.", "post", saved));
        }

        return ResponseEntity.status(403).body(Map.of("error", "Bạn không có quyền hủy hoặc rút khỏi kèo này."));
    }

    @PostMapping("/matchmaking-posts/{id}/complete")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> completeMatchmakingPost(
            @PathVariable Long id,
            @RequestBody Map<String, Object> req,
            @AuthenticationPrincipal com.turfzone.model.User me) {
        MatchmakingPost post = matchmakingPostRepository.findByIdForUpdate(id).orElse(null);
        if (post == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Kèo giao lưu không tồn tại hoặc đã bị xóa."));
        }
        if ("SOS_GUEST".equalsIgnoreCase(post.getPostType())) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "Tin tìm viện binh đá ké (SOS) không hỗ trợ nhập tỷ số và tính điểm ELO."));
        }
        if (Boolean.TRUE.equals(post.getIsCompleted()) || "COMPLETED".equalsIgnoreCase(post.getStatus())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Trận đấu này đã được chốt kết quả trước đó, không thể kết toán ELO lần hai."));
        }
        if (!"MATCHED".equalsIgnoreCase(post.getStatus())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Chỉ có thể nhập tỷ số khi kèo đã chốt đối thủ."));
        }

        String myPhone = (me != null && me.getPhone() != null) ? me.getPhone().replaceAll("[\\s.-]", "") : "";
        String capPhone = post.getCaptainPhone() != null ? post.getCaptainPhone().replaceAll("[\\s.-]", "") : "";
        String oppPhone = post.getOpponentCaptainPhone() != null ? post.getOpponentCaptainPhone().replaceAll("[\\s.-]", "") : "";
        boolean isAdmin = me != null && me.getRole() != null && "ADMIN".equalsIgnoreCase(me.getRole().name());
        boolean isParticipant = !myPhone.isEmpty() && (myPhone.equals(capPhone) || myPhone.equals(oppPhone));
        if (!isParticipant && !isAdmin) {
            return ResponseEntity.status(403).body(Map.of("error", "Chỉ đội trưởng của 2 đội trong kèo mới được nhập kết quả trận đấu."));
        }

        int scoreA;
        int scoreB;
        try {
            if (req.get("scoreA") == null || req.get("scoreB") == null) {
                return ResponseEntity.badRequest().body(Map.of("error", "Vui lòng nhập đầy đủ tỷ số 2 đội."));
            }
            scoreA = Integer.parseInt(req.get("scoreA").toString().trim());
            scoreB = Integer.parseInt(req.get("scoreB").toString().trim());
            if (scoreA < 0 || scoreB < 0) {
                return ResponseEntity.badRequest().body(Map.of("error", "Tỷ số trận đấu không thể âm."));
            }
        } catch (NumberFormatException e) {
            return ResponseEntity.badRequest().body(Map.of("error", "Tỷ số trận đấu phải là số nguyên không âm."));
        }

        post.setScoreA(scoreA);
        post.setScoreB(scoreB);
        post.setIsCompleted(true);
        post.setStatus("COMPLETED");
        post.setCompletedAt(LocalDateTime.now());

        // Tính biến động ELO: Thắng +25, Thua -18, Hòa +5
        int eloChangeA;
        int eloChangeB;
        String teamBName = (post.getOpponentTeamName() != null && !post.getOpponentTeamName().isBlank())
                ? post.getOpponentTeamName()
                : "Đối thủ";
        String winner = null;
        if (scoreA > scoreB) {
            eloChangeA = 25;
            eloChangeB = -18;
            winner = post.getTeamName();
        } else if (scoreB > scoreA) {
            eloChangeA = -18;
            eloChangeB = 25;
            winner = teamBName;
        } else {
            eloChangeA = 5;
            eloChangeB = 5;
            winner = "DRAW";
        }
        post.setEloChangeA(eloChangeA);
        post.setEloChangeB(eloChangeB);

        // Ghi vào bảng match_results để chuỗi phong độ (T-H-B) và hồ sơ tự cập nhật.
        com.turfzone.model.MatchResult mr = com.turfzone.model.MatchResult.builder()
                .tournamentId(0L)
                .matchId("MM-" + post.getId())
                .roundName("Giao hữu")
                .teamA(post.getTeamName())
                .teamB(teamBName)
                .scoreA(scoreA)
                .scoreB(scoreB)
                .winner(winner)
                .playedAt(LocalDateTime.now())
                .build();
        matchResultRepository.save(mr);

        // Cập nhật ELO và gửi thông báo cho đội đăng kèo nếu có tài khoản
        final int finalScoreA = scoreA;
        final int finalScoreB = scoreB;
        if (!capPhone.isEmpty()) {
            final int deltaA = eloChangeA;
            userRepository.findByPhone(capPhone).ifPresent(u -> {
                int currentElo = u.getEloRating() != null ? u.getEloRating() : 1200;
                u.setEloRating(Math.max(800, currentElo + deltaA));
                userRepository.save(u);
                notificationService.notify("PLAYER", u.getEmail(),
                        "Kết quả kèo: " + post.getTeamName() + " " + finalScoreA + "-" + finalScoreB + " " + teamBName,
                        "Trận giao hữu đã kết toán ELO (" + (deltaA >= 0 ? "+" + deltaA : deltaA) + " ELO). Bạn có thể đánh giá Fair-play đối thủ.",
                        "MATCHMAKING", null);
            });
        }

        // Cập nhật ELO và gửi thông báo cho đội nhận kèo nếu có tài khoản
        if (!oppPhone.isEmpty()) {
            final int deltaB = eloChangeB;
            userRepository.findByPhone(oppPhone).ifPresent(u -> {
                int currentElo = u.getEloRating() != null ? u.getEloRating() : 1200;
                u.setEloRating(Math.max(800, currentElo + deltaB));
                userRepository.save(u);
                notificationService.notify("PLAYER", u.getEmail(),
                        "Kết quả kèo: " + post.getTeamName() + " " + finalScoreA + "-" + finalScoreB + " " + teamBName,
                        "Trận giao hữu đã kết toán ELO (" + (deltaB >= 0 ? "+" + deltaB : deltaB) + " ELO). Bạn có thể đánh giá Fair-play đối thủ.",
                        "MATCHMAKING", null);
            });
        }

        MatchmakingPost saved = matchmakingPostRepository.save(post);
        attachForm(saved);

        return ResponseEntity.ok(Map.of(
                "message", "Xác nhận kết quả trận đấu thành công! Đã lưu lịch sử và kết toán điểm ELO cho 2 đội.",
                "post", saved,
                "eloChangeA", eloChangeA,
                "eloChangeB", eloChangeB
        ));
    }

    /** Chuỗi rỗng/khoảng trắng coi như null. */
    private static String str(Object v) {
        if (v == null) return null;
        String s = v.toString().trim();
        return s.isEmpty() ? null : s;
    }

    // =====================================================================
    // CHỢ KẸO KHẨN CẤP
    // =====================================================================

    /** Chợ kèo khẩn cấp: lấy thật từ các bài đăng trong bảng matchmaking_posts có trạng thái OPEN. */
    @GetMapping("/urgent-market")
    public ResponseEntity<List<Map<String, Object>>> getUrgentMarket() {
        List<Map<String, Object>> market = new ArrayList<>();
        for (MatchmakingPost p : matchmakingPostRepository.findAllByOrderByCreatedAtDesc()) {
            if (!"OPEN".equalsIgnoreCase(p.getStatus())) continue;
            Map<String, Object> item = new LinkedHashMap<>();
            boolean isSos = "SOS_GUEST".equalsIgnoreCase(p.getPostType());
            item.put("id", p.getId());
            item.put("postType", isSos ? "SOS_GUEST" : "MATCH");
            item.put("matchTitle", isSos
                    ? p.getTeamName() + " tìm viện binh đá ké"
                    : p.getTeamName() + " cần đối thủ");
            item.put("teamName", p.getTeamName());
            item.put("captainName", p.getCaptainName());
            item.put("time", p.getMatchTime());
            item.put("location", p.getPitchName() + (p.getAddress() != null ? " • " + p.getAddress() : ""));
            if (isSos) {
                item.put("neededPosition", p.getNeededPosition());
                item.put("neededCount", p.getNeededCount());
                item.put("joinedCount", p.getJoinedCount());
            }
            TeamFormService.FormRecord f = teamFormService.formOf(p.getTeamName());
            item.put("form", f.form());
            item.put("record", f.record());
            item.put("winRate", f.winRate());
            item.put("fee", p.getEstimatedFee());
            item.put("note", p.getNote());
            item.put("createdAt", p.getCreatedAt());
            market.add(item);
        }
        return ResponseEntity.ok(market);
    }

    // =====================================================================
    // BẢNG XẾP HẠNG PHONG ĐỘ (không dùng Elo)
    // =====================================================================

    /**
     * BXH phong độ đội bóng: gom mọi tên đội từ giải đăng ký, tính thành tích
     * + chuỗi 5 trận gần nhất từ lịch sử thi đấu thật, xếp theo tỷ lệ thắng.
     */
    @GetMapping("/players/leaderboard")
    public ResponseEntity<List<Map<String, Object>>> getFormLeaderboard() {
        Set<String> teamNames = new LinkedHashSet<>();
        for (com.turfzone.model.Tournament t : tournamentRepository.findAll()) {
            if (t.getTeams() == null) continue;
            for (com.turfzone.model.TournamentTeamEntry e : t.getTeams()) {
                if (e.getTeamName() != null && !e.getTeamName().isBlank()) {
                    teamNames.add(e.getTeamName());
                }
            }
        }
        // Gom thêm các đội có lịch sử thi đấu giao hữu trong match_results (Chợ Kèo)
        for (com.turfzone.model.MatchResult mr : matchResultRepository.findAll()) {
            if (mr.getTeamA() != null && !mr.getTeamA().isBlank()) teamNames.add(mr.getTeamA().trim());
            if (mr.getTeamB() != null && !mr.getTeamB().isBlank()) teamNames.add(mr.getTeamB().trim());
        }

        List<Map<String, Object>> rows = new ArrayList<>();
        for (String name : teamNames) {
            TeamFormService.FormRecord f = teamFormService.formOf(name);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("teamName", name);
            row.putAll(f.toMap());
            rows.add(row);
        }
        rows.sort((a, b) -> {
            int c = Integer.compare((int) b.get("winRate"), (int) a.get("winRate"));
            if (c != 0) return c;
            c = Integer.compare((int) b.get("played"), (int) a.get("played"));
            if (c != 0) return c;
            return String.valueOf(a.get("teamName")).compareTo(String.valueOf(b.get("teamName")));
        });

        List<Map<String, Object>> board = new ArrayList<>();
        int rank = 1;
        for (Map<String, Object> r : rows) {
            if (rank > 10) break;
            r.put("rank", rank++);
            board.add(r);
        }
        return ResponseEntity.ok(board);
    }

    // =====================================================================
    // ĐÁNH GIÁ UY TÍN / FAIR-PLAY
    // =====================================================================

    /**
     * Chấm điểm Fair-play cho một đội sau trận giao hữu.
     * Mỗi đội chỉ được chấm 1 lần cho mỗi bài đăng (matchmakingPostId).
     * Sau khi chấm, reputationScore của đội bị đánh giá được tính lại và cập nhật.
     */
    @PostMapping("/reviews")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> submitReview(@RequestBody Map<String, Object> req, @AuthenticationPrincipal com.turfzone.model.User me) {
        String reviewedTeam = str(req.get("reviewedTeamName"));
        // Danh tinh nguoi danh gia LAY TU TAI KHOAN dang dang nhap — trước day client tu
        // gui ten doi → doi ten la cham 5* vo han lan de tu nang uy tin doi.
        String reviewerTeam = (me != null && me.getFullName() != null && !me.getFullName().isBlank())
                ? me.getFullName().trim()
                : str(req.get("reviewerTeamName"));
        if (reviewedTeam == null || reviewerTeam == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Thiếu tên đội bị đánh giá / đội đánh giá."));
        }
        if (reviewedTeam.equalsIgnoreCase(reviewerTeam)) {
            return ResponseEntity.badRequest().body(Map.of("error", "Không thể tự đánh giá đội của mình."));
        }

        Long postId = null;
        if (req.get("matchmakingPostId") != null) {
            try { postId = Long.parseLong(req.get("matchmakingPostId").toString().trim()); } catch (NumberFormatException ignored) { }
        }
        // Bắt buộc gắn với 1 bài đăng thực tế đã hoàn tất để chặn spam review ảo.
        if (postId == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Thiếu mã bài đăng kèo giao lưu."));
        }
        MatchmakingPost post = matchmakingPostRepository.findById(postId).orElse(null);
        if (post == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Bài đăng kèo giao lưu không tồn tại."));
        }
        if ("SOS_GUEST".equalsIgnoreCase(post.getPostType())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Tin tìm viện binh đá ké (SOS) không áp dụng đánh giá đội đối thủ."));
        }
        if (!"COMPLETED".equalsIgnoreCase(post.getStatus()) && !Boolean.TRUE.equals(post.getIsCompleted())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Chỉ có thể đánh giá Fair-play sau khi trận đấu đã hoàn thành."));
        }
        boolean isAdmin = me != null && me.getRole() != null && "ADMIN".equalsIgnoreCase(me.getRole().name());
        String myPhone = (me != null && me.getPhone() != null) ? me.getPhone().replaceAll("[\\s.-]", "") : "";
        String capPhone = post.getCaptainPhone() != null ? post.getCaptainPhone().replaceAll("[\\s.-]", "") : "";
        String oppPhone = post.getOpponentCaptainPhone() != null ? post.getOpponentCaptainPhone().replaceAll("[\\s.-]", "") : "";
        boolean isCap = !myPhone.isEmpty() && myPhone.equals(capPhone);
        boolean isOpp = !myPhone.isEmpty() && myPhone.equals(oppPhone);
        if (!isAdmin && !isCap && !isOpp) {
            return ResponseEntity.status(403).body(Map.of("error", "Chỉ 2 đội trưởng tham gia trận đấu này mới được gửi đánh giá Fair-play."));
        }
        if (!isAdmin) {
            String expectedTarget = isCap ? post.getOpponentTeamName() : post.getTeamName();
            if (expectedTarget != null && !expectedTarget.isBlank() && !expectedTarget.equalsIgnoreCase(reviewedTeam)) {
                return ResponseEntity.badRequest().body(Map.of("error", "Bạn chỉ có thể đánh giá đội đối thủ của trận đấu này (" + expectedTarget + ")."));
            }
        }

        // Mỗi đội chỉ chấm 1 lần cho mỗi bài đăng
        if (teamReviewRepository.existsByMatchmakingPostIdAndReviewerTeamName(postId, reviewerTeam)) {
            return ResponseEntity.badRequest().body(Map.of("error", "Bạn đã đánh giá bài đăng này rồi."));
        }

        int stars;
        try {
            if (req.get("stars") == null) {
                stars = 5;
            } else {
                stars = Integer.parseInt(req.get("stars").toString().trim());
                if (stars < 1 || stars > 5) {
                    return ResponseEntity.badRequest().body(Map.of("error", "Số sao đánh giá phải từ 1 đến 5."));
                }
            }
        } catch (NumberFormatException e) {
            return ResponseEntity.badRequest().body(Map.of("error", "Số sao đánh giá không hợp lệ (1–5)."));
        }
        boolean onTime = parseBool(req.get("onTime"), true);
        boolean fairPlay = parseBool(req.get("fairPlay"), true);
        boolean sportsmanship = parseBool(req.get("sportsmanship"), true);
        String comment = str(req.get("comment"));

        TeamReview review = TeamReview.builder()
                .reviewedTeamName(reviewedTeam)
                .reviewerTeamName(reviewerTeam)
                .matchmakingPostId(postId)
                .stars(stars)
                .onTime(onTime)
                .fairPlay(fairPlay)
                .sportsmanship(sportsmanship)
                .comment(comment)
                .build();
        teamReviewRepository.save(review);

        // Cập nhật reputationScore của đội bị đánh giá
        updateReputationScore(reviewedTeam);

        return ResponseEntity.ok(Map.of(
                "message", "Đã gửi đánh giá Fair-play cho đội " + reviewedTeam + ".",
                "review", review
        ));
    }

    /** Lấy danh sách đánh giá của một đội (mới nhất trước). */
    @GetMapping("/reviews/{teamName}")
    public ResponseEntity<Map<String, Object>> getReviews(@PathVariable String teamName) {
        List<TeamReview> reviews = teamReviewRepository.findByReviewedTeamNameOrderByCreatedAtDesc(teamName);
        Double avg = teamReviewRepository.findAvgStarsByReviewedTeamName(teamName);
        long count = teamReviewRepository.countByReviewedTeamName(teamName);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("teamName", teamName);
        result.put("avgStars", avg == null ? 0 : Math.round(avg * 10.0) / 10.0);
        result.put("reviewCount", count);
        result.put("reviews", reviews);
        return ResponseEntity.ok(result);
    }

    /** Tính lại reputationScore của đội từ tất cả đánh giá Fair-play. */
    private void updateReputationScore(String teamName) {
        Double avg = teamReviewRepository.findAvgStarsByReviewedTeamName(teamName);
        if (avg == null) return;

        // Tỷ lệ Fair-play = (onTime + fairPlay + sportsmanship) / (số đánh giá * 3)
        List<TeamReview> reviews = teamReviewRepository.findByReviewedTeamNameOrderByCreatedAtDesc(teamName);
        double fairRate = 0;
        if (!reviews.isEmpty()) {
            int fairCount = 0;
            for (TeamReview r : reviews) {
                if (Boolean.TRUE.equals(r.getOnTime())) fairCount++;
                if (Boolean.TRUE.equals(r.getFairPlay())) fairCount++;
                if (Boolean.TRUE.equals(r.getSportsmanship())) fairCount++;
            }
            fairRate = fairCount / (double) (reviews.size() * 3);
        }

        // reputationScore = 0.6 * (avgStars/5 * 100) + 0.4 * (fairRate * 100), clamp 0-100
        int score = (int) Math.round(0.6 * (avg / 5.0 * 100) + 0.4 * (fairRate * 100));
        score = Math.max(0, Math.min(100, score));

        // Cập nhật reputationScore theo lô (saveAll) cho các bài đăng của đội
        List<MatchmakingPost> toUpdate = new ArrayList<>();
        for (MatchmakingPost p : matchmakingPostRepository.findAll()) {
            if (p.getTeamName() != null && p.getTeamName().equalsIgnoreCase(teamName)) {
                p.setReputationScore(score);
                toUpdate.add(p);
            }
        }
        if (!toUpdate.isEmpty()) {
            matchmakingPostRepository.saveAll(toUpdate);
        }
    }

    private static boolean parseBool(Object v, boolean def) {
        if (v == null) return def;
        if (v instanceof Boolean) return (Boolean) v;
        String s = v.toString().trim().toLowerCase();
        if (s.equals("true") || s.equals("1") || s.equals("yes")) return true;
        if (s.equals("false") || s.equals("0") || s.equals("no")) return false;
        return def;
    }
}