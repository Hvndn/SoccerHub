package com.turfzone.controller;

import com.turfzone.model.Club;
import com.turfzone.model.ClubMember;
import com.turfzone.model.User;
import com.turfzone.repository.ClubMemberRepository;
import com.turfzone.repository.ClubRepository;
import com.turfzone.repository.UserRepository;
import com.turfzone.service.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.text.Normalizer;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * CLB bóng đá — người dùng đại diện CLB quản lý CLB và thành viên.
 *
 * <p>Phân quyền: giữ nguyên role của tài khoản (PLAYER/OWNER/...), chỉ gắn thêm cờ
 * {@code isClubRep} trong hồ sơ. Người tạo CLB là đại diện; đại diện có thể thêm/gỡ
 * thành viên và bổ nhiệm thành viên khác làm đại diện.</p>
 */
@RestController
@RequestMapping("/api/v1/clubs")
@RequiredArgsConstructor
public class ClubController {

    private final ClubRepository clubRepository;
    private final ClubMemberRepository clubMemberRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;

    // ---------------- Helpers ----------------

    private long countApprovedMembers(Long clubId) {
        return clubMemberRepository.findByClubId(clubId).stream()
                .filter(m -> !"PENDING".equalsIgnoreCase(m.getStatus()) && !Boolean.FALSE.equals(m.getIsActive()))
                .count();
    }

    /** Chuẩn hoá email về chữ thường để so khớp không phân biệt hoa thường. */
    private static String norm(String email) {
        return email == null ? "" : email.trim().toLowerCase();
    }

    /** Tạo slug từ tên CLB, bỏ dấu tiếng Việt. */
    private static String slugify(String name) {
        String s = Normalizer.normalize(name == null ? "" : name, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .replaceAll("[^a-zA-Z0-9]+", "-")
                .replaceAll("^-+|-+$", "")
                .toLowerCase();
        return s.isEmpty() ? "clb" : s;
    }

    /** Sinh slug duy nhất (thêm hậu tố -2, -3... nếu trùng). */
    private String uniqueSlug(String base) {
        return uniqueSlug(base, null);
    }

    /** Sinh slug duy nhất, bỏ qua CLB có id = excludeId (dùng khi sửa CLB). */
    private String uniqueSlug(String base, Long excludeId) {
        String slug = base;
        int i = 2;
        while (excludeId == null
                ? clubRepository.existsBySlug(slug)
                : clubRepository.existsBySlugAndIdNot(slug, excludeId)) {
            slug = base + "-" + i++;
        }
        return slug;
    }

    /** Sinh mã mời CLB 6 ký tự duy nhất. */
    private String uniqueInviteCode() {
        String chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        java.security.SecureRandom rnd = new java.security.SecureRandom();
        for (int attempt = 0; attempt < 20; attempt++) {
            StringBuilder sb = new StringBuilder(6);
            for (int i = 0; i < 6; i++) {
                sb.append(chars.charAt(rnd.nextInt(chars.length())));
            }
            String code = sb.toString();
            if (!clubRepository.existsByInviteCode(code)) {
                return code;
            }
        }
        return "TZ" + Long.toString(System.currentTimeMillis() % 10000, 36).toUpperCase();
    }

    /** Số thành viên tối đa (0 = không giới hạn). Parse an toàn, giá trị rác -> 0. */
    private static int parseMaxMembers(Object raw) {
        if (raw == null) return 0;
        try {
            int v = Integer.parseInt(raw.toString().trim());
            return v < 0 ? 0 : Math.min(v, 500);
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    /** Tài khoản đang đăng nhập (bắt buộc). */
    private User require(User me) {
        if (me == null || me.getEmail() == null || me.getEmail().isBlank()) {
            throw new IllegalStateException("Vui lòng đăng nhập.");
        }
        return me;
    }

    /** CLB có tồn tại không. */
    private Club findClub(Long id) {
        return clubRepository.findById(id).orElse(null);
    }

    /** Người đang đăng nhập có phải đại diện của CLB không. */
    private boolean isRepresentative(Long clubId, String email) {
        return clubMemberRepository.findByClubIdAndMemberEmail(clubId, email)
                .map(m -> Boolean.TRUE.equals(m.getIsRepresentative()))
                .orElse(false);
    }

    /** Gán lại cờ isClubRep của tài khoản (true nếu còn đại diện ít nhất 1 CLB). */
    private void refreshClubRepFlag(String email) {
        String e = norm(email);
        userRepository.findByEmail(e).ifPresent(u -> {
            boolean rep = clubMemberRepository.findByMemberEmailOrderByJoinedAtDesc(e).stream()
                    .anyMatch(m -> Boolean.TRUE.equals(m.getIsRepresentative()));
            if (Boolean.TRUE.equals(u.getIsClubRep()) != rep) {
                u.setIsClubRep(rep);
                userRepository.save(u);
            }
        });
    }

    /** DTO trả về cho client. */
    private Map<String, Object> toDto(Club club, String viewerEmail) {
        if (club.getInviteCode() == null || club.getInviteCode().isBlank()) {
            club.setInviteCode(String.format("TZ%04d", club.getId()));
            clubRepository.save(club);
        }
        List<ClubMember> allMembers = clubMemberRepository.findByClubIdOrderByIsRepresentativeDescJoinedAtAsc(club.getId());
        List<ClubMember> approvedMembers = allMembers.stream()
                .filter(x -> x.getStatus() == null || "APPROVED".equalsIgnoreCase(x.getStatus()))
                .toList();
        List<ClubMember> pendingMembers = allMembers.stream()
                .filter(x -> "PENDING".equalsIgnoreCase(x.getStatus()))
                .toList();
        boolean rep = isRepresentative(club.getId(), viewerEmail);
        // Danh sách thành viên (email + SĐT) chỉ trả cho thành viên đã duyệt / đại diện của CLB.
        boolean isMember = viewerEmail != null && !viewerEmail.isBlank()
                && approvedMembers.stream().anyMatch(x -> viewerEmail.equalsIgnoreCase(x.getMemberEmail()));
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", club.getId());
        m.put("name", club.getName());
        m.put("slug", club.getSlug());
        m.put("inviteCode", (isMember || rep) ? club.getInviteCode() : null);
        m.put("description", club.getDescription());
        m.put("area", club.getArea());
        m.put("phone", (isMember || rep) ? club.getPhone() : null);
        m.put("logoUrl", club.getLogoUrl());
        m.put("coverUrl", club.getCoverUrl());
        List<String> gallery = new ArrayList<>();
        List<Map<String, Object>> galleryItems = new ArrayList<>();
        if (club.getGalleryJson() != null && !club.getGalleryJson().isBlank()) {
            try {
                com.fasterxml.jackson.databind.ObjectMapper om = new com.fasterxml.jackson.databind.ObjectMapper();
                @SuppressWarnings("unchecked")
                List<Object> parsed = om.readValue(club.getGalleryJson(), List.class);
                if (parsed != null) {
                    for (Object item : parsed) {
                        if (item instanceof String str && !str.isBlank()) {
                            gallery.add(str);
                            Map<String, Object> gi = new LinkedHashMap<>();
                            gi.put("url", str);
                            gi.put("uploadedBy", club.getOwnerName() != null ? club.getOwnerName() : "Ban quản lý CLB");
                            gi.put("uploadedAt", club.getCreatedAt() != null ? club.getCreatedAt().toString() : LocalDateTime.now().toString());
                            galleryItems.add(gi);
                        } else if (item instanceof Map<?, ?> rawMap) {
                            Object urlObj = rawMap.get("url");
                            String uStr = urlObj != null ? urlObj.toString().trim() : "";
                            if (!uStr.isEmpty()) {
                                gallery.add(uStr);
                                Map<String, Object> gi = new LinkedHashMap<>();
                                gi.put("url", uStr);
                                gi.put("uploadedBy", rawMap.get("uploadedBy") != null ? rawMap.get("uploadedBy").toString() : (club.getOwnerName() != null ? club.getOwnerName() : "Thành viên CLB"));
                                gi.put("uploadedAt", rawMap.get("uploadedAt") != null ? rawMap.get("uploadedAt").toString() : LocalDateTime.now().toString());
                                galleryItems.add(gi);
                            }
                        }
                    }
                }
            } catch (Exception ignored) {}
        }
        m.put("galleryUrls", gallery);
        m.put("galleryItems", galleryItems);
        m.put("ownerEmail", club.getOwnerEmail());
        m.put("ownerName", club.getOwnerName());
        m.put("maxMembers", club.getMaxMembers());
        m.put("createdAt", club.getCreatedAt());
        m.put("memberCount", approvedMembers.size());
        m.put("memberList", approvedMembers.stream().map(x -> {
            Map<String, Object> mm = new LinkedHashMap<>();
            mm.put("id", x.getId());
            mm.put("email", x.getMemberEmail());
            mm.put("name", x.getMemberName());
            mm.put("phone", x.getMemberPhone());
            mm.put("position", x.getPosition());
            mm.put("jerseyNumber", x.getJerseyNumber());
            mm.put("status", x.getStatus() != null ? x.getStatus() : "APPROVED");
            mm.put("isRepresentative", Boolean.TRUE.equals(x.getIsRepresentative()));
            mm.put("joinedAt", x.getJoinedAt());
            return mm;
        }).toList());
        m.put("pendingMembers", rep ? pendingMembers.stream().map(x -> {
            Map<String, Object> mm = new LinkedHashMap<>();
            mm.put("id", x.getId());
            mm.put("email", x.getMemberEmail());
            mm.put("name", x.getMemberName());
            mm.put("phone", x.getMemberPhone());
            mm.put("position", x.getPosition());
            mm.put("jerseyNumber", x.getJerseyNumber());
            mm.put("joinNote", x.getJoinNote());
            mm.put("status", "PENDING");
            mm.put("joinedAt", x.getJoinedAt());
            return mm;
        }).toList() : java.util.Collections.emptyList());
        // Chỉ đại diện mới thấy danh sách đầy đủ; thành viên thường chỉ thấy tên CLB.
        m.put("canManage", rep);
        // Khi không phải thành viên thì chỉ trả danh sách công khai (ẩn email & SĐT).
        if (!(isMember || rep)) {
            m.put("memberList", approvedMembers.stream().map(x -> {
                Map<String, Object> mm = new LinkedHashMap<>();
                mm.put("id", x.getId());
                mm.put("name", x.getMemberName());
                mm.put("position", x.getPosition());
                mm.put("jerseyNumber", x.getJerseyNumber());
                mm.put("isRepresentative", Boolean.TRUE.equals(x.getIsRepresentative()));
                mm.put("joinedAt", x.getJoinedAt());
                return mm;
            }).toList());
        }
        return m;
    }

    // ---------------- API ----------------

    /** Danh sách CLB mà tôi là đại diện. */
    @GetMapping("/mine")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> myClubs(@AuthenticationPrincipal User me) {
        User u = require(me);
        String email = norm(u.getEmail());
        List<Club> owned = clubRepository.findByOwnerEmailOrderByCreatedAtDesc(email);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Club c : owned) {
            if (isRepresentative(c.getId(), email)) {
                out.add(toDto(c, email));
            }
        }
        // CLB ma toi la dai dien (kể ca CLB toi KHONG so huu - vi du: tao moi CLB sau do duoc bo nhiem).
        List<Long> ownedIds = owned.stream().map(Club::getId).toList();
        List<Club> repClubs = clubMemberRepository.findByMemberEmailOrderByJoinedAtDesc(email).stream()
                .filter(m -> Boolean.TRUE.equals(m.getIsRepresentative()))
                .map(ClubMember::getClubId)
                .distinct()
                .map(clubRepository::findById)
                .filter(java.util.Optional::isPresent)
                .map(java.util.Optional::get)
                .filter(c -> !ownedIds.contains(c.getId()))
                .toList();
        for (Club c : repClubs) {
            out.add(toDto(c, email));
        }
        // CLB mà tôi là thành viên đã duyệt (không phải đại diện) — trả DTO đầy đủ để xem đội hình & ảnh CLB.
        List<Map<String, Object>> memberOf = clubMemberRepository.findByMemberEmailOrderByJoinedAtDesc(email).stream()
                .filter(m -> !Boolean.TRUE.equals(m.getIsRepresentative()))
                .filter(m -> m.getStatus() == null || "APPROVED".equalsIgnoreCase(m.getStatus()))
                .map(m -> clubRepository.findById(m.getClubId()).orElse(null))
                .filter(Objects::nonNull)
                .map(c -> toDto(c, email))
                .toList();
        out.addAll(memberOf);
        return ResponseEntity.ok(out);
    }

    /** Tìm kiếm và khám phá các CLB công khai trên hệ thống (ẩn SĐT/email thành viên và inviteCode). */
    @GetMapping("/discover")
    public ResponseEntity<?> discoverClubs(
            @RequestParam(required = false) String query,
            @AuthenticationPrincipal User me
    ) {
        String q = query == null ? "" : query.trim().toLowerCase();
        String viewerEmail = me != null ? norm(me.getEmail()) : "";
        List<Club> all = clubRepository.findAll();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Club c : all) {
            String name = c.getName() != null ? c.getName() : "";
            String area = c.getArea() != null ? c.getArea() : "";
            String desc = c.getDescription() != null ? c.getDescription() : "";
            if (!q.isEmpty()
                    && !name.toLowerCase().contains(q)
                    && !area.toLowerCase().contains(q)
                    && !desc.toLowerCase().contains(q)) {
                continue;
            }
            Map<String, Object> dto = toDto(c, viewerEmail);
            if (!Boolean.TRUE.equals(dto.get("canManage"))) {
                dto.remove("inviteCode");
            }
            dto.remove("ownerEmail");
            out.add(dto);
            if (out.size() >= 30) break;
        }
        return ResponseEntity.ok(out);
    }

    /** Tra cứu CLB của một người đại diện theo SĐT hoặc Email (dùng khi BTC/Chủ sân thêm đội thủ công). */
    @GetMapping("/lookup")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> lookupByContact(@RequestParam String contact) {
        String raw = contact == null ? "" : contact.trim();
        if (raw.isEmpty()) {
            return ResponseEntity.ok(Map.of("found", false, "clubs", List.of()));
        }
        User targetUser = userRepository.findByEmailOrPhone(raw.toLowerCase(), raw).orElse(null);
        if (targetUser == null) {
            return ResponseEntity.ok(Map.of("found", false, "clubs", List.of()));
        }
        String targetEmail = norm(targetUser.getEmail());
        java.util.Set<Long> seenIds = new java.util.LinkedHashSet<>();
        List<Club> matched = new ArrayList<>();
        for (Club c : clubRepository.findByOwnerEmailOrderByCreatedAtDesc(targetEmail)) {
            if (seenIds.add(c.getId())) matched.add(c);
        }
        for (ClubMember cm : clubMemberRepository.findByMemberEmailOrderByJoinedAtDesc(targetEmail)) {
            if (Boolean.TRUE.equals(cm.getIsRepresentative())) {
                clubRepository.findById(cm.getClubId()).ifPresent(c -> {
                    if (seenIds.add(c.getId())) matched.add(c);
                });
            }
        }
        List<Map<String, Object>> clubDtos = new ArrayList<>();
        for (Club c : matched) {
            List<ClubMember> mems = clubMemberRepository.findByClubIdOrderByIsRepresentativeDescJoinedAtAsc(c.getId());
            List<String> memberNames = mems.stream()
                    .map(ClubMember::getMemberName)
                    .filter(n -> n != null && !n.isBlank())
                    .toList();
            Map<String, Object> dto = new LinkedHashMap<>();
            dto.put("id", c.getId());
            dto.put("name", c.getName());
            dto.put("area", c.getArea());
            dto.put("phone", c.getPhone());
            dto.put("memberCount", mems.size());
            dto.put("memberNames", memberNames);
            clubDtos.add(dto);
        }
        return ResponseEntity.ok(Map.of(
                "found", true,
                "userName", targetUser.getFullName() != null ? targetUser.getFullName() : "",
                "userEmail", targetEmail,
                "userPhone", targetUser.getPhone() != null ? targetUser.getPhone() : "",
                "clubs", clubDtos
        ));
    }

    /** Tạo CLB — người tạo tự động là đại diện. */
    @PostMapping
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> createClub(@RequestBody Map<String, Object> body,
                                       @AuthenticationPrincipal User me) {
        User u = require(me);
        String name = body.get("name") != null ? body.get("name").toString().trim() : "";
        if (name.length() < 3 || name.length() > 100) {
            return ResponseEntity.badRequest().body(Map.of("message", "Tên CLB phải từ 3 đến 100 ký tự."));
        }
        Club club = Club.builder()
                .name(name)
                .slug(uniqueSlug(slugify(name)))
                .inviteCode(uniqueInviteCode())
                .description(body.get("description") != null ? body.get("description").toString().trim() : null)
                .area(body.get("area") != null ? body.get("area").toString().trim() : u.getArea())
                .phone(body.get("phone") != null ? body.get("phone").toString().trim() : u.getPhone())
                .logoUrl(body.get("logoUrl") != null ? body.get("logoUrl").toString().trim() : null)
                .ownerEmail(norm(u.getEmail()))
                .ownerName(u.getFullName())
                .maxMembers(parseMaxMembers(body.get("maxMembers")))
                .createdAt(LocalDateTime.now())
                .updatedAt(LocalDateTime.now())
                .build();
        Club saved = clubRepository.save(club);
        clubMemberRepository.save(ClubMember.builder()
                .clubId(saved.getId())
                .memberEmail(norm(u.getEmail()))
                .memberName(u.getFullName())
                .memberPhone(u.getPhone())
                .status("APPROVED")
                .isRepresentative(true)
                .isActive(true)
                .joinedAt(LocalDateTime.now())
                .build());
        refreshClubRepFlag(u.getEmail());
        return ResponseEntity.ok(Map.of(
                "message", "Đã tạo CLB \"" + saved.getName() + "\". Bạn là đại diện CLB.",
                "club", toDto(saved, norm(u.getEmail()))));
    }

    /** Chi tiết 1 CLB. */
    @GetMapping("/{id}")
    public ResponseEntity<?> getClub(@PathVariable Long id, @AuthenticationPrincipal User me) {
        Club club = findClub(id);
        if (club == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy CLB"));
        }
        String email = me != null ? norm(me.getEmail()) : "";
        return ResponseEntity.ok(toDto(club, email));
    }

    /** Sửa thông tin CLB — chỉ đại diện. */
    @PutMapping("/{id}")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> updateClub(@PathVariable Long id, @RequestBody Map<String, Object> body,
                                       @AuthenticationPrincipal User me) {
        User u = require(me);
        Club club = findClub(id);
        if (club == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy CLB"));
        }
        if (!isRepresentative(id, norm(u.getEmail()))) {
            return ResponseEntity.status(403).body(Map.of("message", "Chỉ đại diện CLB mới sửa được thông tin CLB."));
        }
        if (body.get("name") != null) {
            String name = body.get("name").toString().trim();
            if (name.length() < 3 || name.length() > 100) {
                return ResponseEntity.badRequest().body(Map.of("message", "Tên CLB phải từ 3 đến 100 ký tự."));
            }
            String oldName = club.getName();
            club.setName(name);
            // Dat lai slug tu ten moi (neu client khong cung cap slug).
            if (body.get("slug") == null && (oldName == null || !name.equals(oldName))) {
                club.setSlug(uniqueSlug(slugify(name), club.getId()));
            }
        }
        if (body.get("description") != null) club.setDescription(body.get("description").toString().trim());
        if (body.get("area") != null) club.setArea(body.get("area").toString().trim());
        if (body.get("phone") != null) club.setPhone(body.get("phone").toString().trim());
        if (body.get("logoUrl") != null) club.setLogoUrl(body.get("logoUrl").toString().trim());
        if (body.get("coverUrl") != null) club.setCoverUrl(body.get("coverUrl").toString().trim());
        if (body.get("galleryItems") instanceof List<?> rawItems) {
            try {
                List<Map<String, Object>> cleanItems = new ArrayList<>();
                java.util.Set<String> seenUrls = new java.util.LinkedHashSet<>();
                for (Object obj : rawItems) {
                    if (obj instanceof Map<?, ?> rm) {
                        Object uObj = rm.get("url");
                        String uStr = uObj != null ? uObj.toString().trim() : "";
                        if (!uStr.isEmpty() && seenUrls.add(uStr)) {
                            Map<String, Object> gi = new LinkedHashMap<>();
                            gi.put("url", uStr);
                            gi.put("uploadedBy", rm.get("uploadedBy") != null ? rm.get("uploadedBy").toString() : (u.getFullName() != null ? u.getFullName() : u.getEmail()));
                            gi.put("uploadedAt", rm.get("uploadedAt") != null ? rm.get("uploadedAt").toString() : LocalDateTime.now().toString());
                            cleanItems.add(gi);
                        }
                    }
                    if (cleanItems.size() >= 24) break;
                }
                club.setGalleryJson(new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(cleanItems));
            } catch (Exception ignored) {}
        } else if (body.get("galleryUrls") instanceof List<?> rawGallery) {
            try {
                List<String> clean = rawGallery.stream()
                        .filter(Objects::nonNull)
                        .map(Object::toString)
                        .map(String::trim)
                        .filter(s -> !s.isEmpty())
                        .distinct()
                        .limit(24)
                        .toList();
                club.setGalleryJson(new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(clean));
            } catch (Exception ignored) {}
        }
        if (body.get("maxMembers") != null) {
            club.setMaxMembers(parseMaxMembers(body.get("maxMembers")));
        }
        club.setUpdatedAt(LocalDateTime.now());
        Club saved = clubRepository.save(club);
        return ResponseEntity.ok(Map.of(
                "message", "Đã cập nhật thông tin CLB.",
                "club", toDto(saved, norm(u.getEmail()))));
    }

    /** Xóa CLB — chỉ đại diện. */
    @DeleteMapping("/{id}")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> deleteClub(@PathVariable Long id, @AuthenticationPrincipal User me) {
        User u = require(me);
        Club club = findClub(id);
        if (club == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy CLB"));
        }
        if (!isRepresentative(id, norm(u.getEmail()))) {
            return ResponseEntity.status(403).body(Map.of("message", "Chỉ đại diện CLB mới xóa được CLB."));
        }
        String deletedClubName = club.getName();
        List<String> memberEmails = clubMemberRepository.findByClubId(id).stream()
                .map(ClubMember::getMemberEmail).distinct().toList();
        clubMemberRepository.deleteByClubId(id);
        clubRepository.deleteById(id);
        for (String e : memberEmails) {
            refreshClubRepFlag(e);
            userRepository.findByEmail(norm(e)).ifPresent(mu -> {
                if (deletedClubName != null && deletedClubName.equalsIgnoreCase(mu.getCurrentClub())) {
                    mu.setCurrentClub(null);
                    userRepository.save(mu);
                }
            });
        }
        refreshClubRepFlag(u.getEmail());
        return ResponseEntity.ok(Map.of("message", "Đã xóa CLB \"" + deletedClubName + "\"."));
    }

    /** Thêm thành viên bằng email — chỉ đại diện. */
    @PostMapping("/{id}/members")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> addMember(@PathVariable Long id, @RequestBody Map<String, Object> body,
                                      @AuthenticationPrincipal User me) {
        User u = require(me);
        Club club = findClub(id);
        if (club == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy CLB"));
        }
        if (!isRepresentative(id, norm(u.getEmail()))) {
            return ResponseEntity.status(403).body(Map.of("message", "Chỉ đại diện CLB mới thêm được thành viên."));
        }
        String email = norm(body.get("email") != null ? body.get("email").toString() : "");
        if (email.isEmpty() || !email.contains("@")) {
            return ResponseEntity.badRequest().body(Map.of("message", "Email không hợp lệ."));
        }
        if (clubMemberRepository.existsByClubIdAndMemberEmail(id, email)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Người này đã là thành viên của CLB."));
        }
        if (club.getMaxMembers() != null && club.getMaxMembers() > 0
                && countApprovedMembers(id) >= club.getMaxMembers()) {
            return ResponseEntity.badRequest().body(Map.of("message", "CLB đã đủ số thành viên tối đa."));
        }
        // Lấy tên/điện thoại từ hồ sơ nếu tài khoản tồn tại
        String name = body.get("name") != null ? body.get("name").toString().trim() : null;
        String phone = body.get("phone") != null ? body.get("phone").toString().trim() : null;
        Optional<User> target = userRepository.findByEmail(email);
        if (target.isPresent()) {
            if (name == null || name.isBlank()) name = target.get().getFullName();
            if (phone == null || phone.isBlank()) phone = target.get().getPhone();
            if (target.get().getCurrentClub() == null || target.get().getCurrentClub().isBlank()) {
                target.get().setCurrentClub(club.getName());
                userRepository.save(target.get());
            }
        }
        clubMemberRepository.save(ClubMember.builder()
                .clubId(id)
                .memberEmail(email)
                .memberName(name)
                .memberPhone(phone)
                .status("APPROVED")
                .isRepresentative(false)
                .isActive(true)
                .joinedAt(LocalDateTime.now())
                .build());
        return ResponseEntity.ok(Map.of(
                "message", "Đã thêm " + email + " vào CLB.",
                "club", toDto(club, norm(u.getEmail()))));
    }

    /** Gỡ thành viên — chỉ đại diện (không gỡ được chính mình). */
    @DeleteMapping("/{id}/members/{email}")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> removeMember(@PathVariable Long id, @PathVariable String email,
                                         @AuthenticationPrincipal User me) {
        User u = require(me);
        Club club = findClub(id);
        if (club == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy CLB"));
        }
        if (!isRepresentative(id, norm(u.getEmail()))) {
            return ResponseEntity.status(403).body(Map.of("message", "Chỉ đại diện CLB mới gỡ được thành viên."));
        }
        String target = norm(email);
        if (target.equals(norm(u.getEmail()))) {
            return ResponseEntity.badRequest().body(Map.of("message", "Bạn không thể tự gỡ mình khỏi CLB."));
        }
        clubMemberRepository.deleteByClubIdAndMemberEmail(id, target);
        refreshClubRepFlag(target);
        userRepository.findByEmail(target).ifPresent(mu -> {
            if (club.getName() != null && club.getName().equalsIgnoreCase(mu.getCurrentClub())) {
                mu.setCurrentClub(null);
                userRepository.save(mu);
            }
        });
        return ResponseEntity.ok(Map.of(
                "message", "Đã gỡ " + target + " khỏi CLB.",
                "club", toDto(club, norm(u.getEmail()))));
    }

    /** Bổ nhiệm / thu hồi vai trò đại diện — chỉ đại diện. */
    @PatchMapping("/{id}/members/{email}/representative")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> setRepresentative(@PathVariable Long id, @PathVariable String email,
                                             @RequestBody Map<String, Object> body,
                                             @AuthenticationPrincipal User me) {
        User u = require(me);
        Club club = findClub(id);
        if (club == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy CLB"));
        }
        if (!isRepresentative(id, norm(u.getEmail()))) {
            return ResponseEntity.status(403).body(Map.of("message", "Chỉ đại diện CLB mới đổi được vai trò."));
        }
        String target = norm(email);
        Optional<ClubMember> found = clubMemberRepository.findByClubIdAndMemberEmail(id, target);
        if (found.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Người này không phải thành viên của CLB."));
        }
        if ("PENDING".equalsIgnoreCase(found.get().getStatus())) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không thể bổ nhiệm thành viên đang chờ duyệt làm đại diện CLB."));
        }
        boolean makeRep = body.get("isRepresentative") != null
                && Boolean.parseBoolean(body.get("isRepresentative").toString());
        boolean currentlyRep = Boolean.TRUE.equals(found.get().getIsRepresentative());
        if (makeRep && !currentlyRep && clubMemberRepository.countByClubIdAndIsRepresentativeTrue(id) >= 3) {
            return ResponseEntity.badRequest().body(Map.of("message", "Mỗi CLB tối đa 3 đại diện."));
        }
        if (!makeRep && target.equals(norm(u.getEmail()))) {
            return ResponseEntity.badRequest().body(Map.of("message", "Bạn không thể tự thu hồi vai trò đại diện của mình."));
        }
        // Không cho thu hồi vai trò của đại diện cuối cùng -> CLB sẽ mất nổi quyền sửa/xóa.
        if (!makeRep && Boolean.TRUE.equals(found.get().getIsRepresentative())
                && clubMemberRepository.countByClubIdAndIsRepresentativeTrue(id) <= 1) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không thể thu hồi vai trò của đại diện cuối cùng của CLB."));
        }
        found.get().setIsRepresentative(makeRep);
        clubMemberRepository.save(found.get());
        refreshClubRepFlag(target);
        return ResponseEntity.ok(Map.of(
                "message", makeRep
                        ? "Đã bổ nhiệm " + target + " làm đại diện CLB."
                        : "Đã thu hồi vai trò đại diện của " + target + ".",
                "club", toDto(club, norm(u.getEmail()))));
    }

    /** Người dùng nhập mã CLB hoặc chọn CLB từ danh sách để gửi yêu cầu xin gia nhập (chờ đại diện CLB duyệt). */
    @PostMapping("/join-by-code")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> joinByCode(@RequestBody Map<String, Object> body, @AuthenticationPrincipal User me) {
        User u = require(me);
        Long clubId = null;
        if (body != null && body.get("clubId") != null && !body.get("clubId").toString().trim().isEmpty()) {
            try {
                clubId = Long.parseLong(body.get("clubId").toString().trim());
            } catch (NumberFormatException ignored) {}
        }
        String code = body != null && body.get("inviteCode") != null
                ? body.get("inviteCode").toString().trim().toUpperCase()
                : "";
        Club club = null;
        if (clubId != null) {
            club = clubRepository.findById(clubId).orElse(null);
        } else if (code.length() >= 4) {
            club = clubRepository.findByInviteCodeIgnoreCase(code).orElse(null);
        } else {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng chọn CLB hoặc nhập mã CLB hợp lệ."));
        }
        if (club == null) {
            return ResponseEntity.status(404).body(Map.of("message", "Không tìm thấy CLB tương ứng."));
        }
        String email = norm(u.getEmail());
        Optional<ClubMember> existing = clubMemberRepository.findByClubIdAndMemberEmail(club.getId(), email);
        if (existing.isPresent()) {
            String st = existing.get().getStatus();
            if ("PENDING".equalsIgnoreCase(st)) {
                return ResponseEntity.badRequest().body(Map.of("message", "Bạn đã gửi yêu cầu gia nhập CLB \"" + club.getName() + "\" và đang chờ duyệt."));
            }
            return ResponseEntity.badRequest().body(Map.of("message", "Bạn đã là thành viên của CLB \"" + club.getName() + "\"."));
        }
        if (club.getMaxMembers() != null && club.getMaxMembers() > 0
                && countApprovedMembers(club.getId()) >= club.getMaxMembers()) {
            return ResponseEntity.badRequest().body(Map.of("message", "CLB \"" + club.getName() + "\" đã đủ số thành viên tối đa."));
        }
        String pos = body.get("position") != null ? body.get("position").toString().trim() : (u.getPosition() != null ? u.getPosition() : "MF");
        Integer jersey = null;
        if (body.get("jerseyNumber") != null && !body.get("jerseyNumber").toString().trim().isEmpty()) {
            try {
                int j = Integer.parseInt(body.get("jerseyNumber").toString().trim());
                if (j < 0 || j > 99) {
                    return ResponseEntity.badRequest().body(Map.of("message", "Số áo phải từ 0 đến 99."));
                }
                jersey = j;
            } catch (NumberFormatException e) {
                return ResponseEntity.badRequest().body(Map.of("message", "Số áo không hợp lệ."));
            }
        }
        String note = body.get("note") != null ? body.get("note").toString().trim() : "";

        clubMemberRepository.save(ClubMember.builder()
                .clubId(club.getId())
                .memberEmail(email)
                .memberName(u.getFullName() != null ? u.getFullName() : email)
                .memberPhone(u.getPhone())
                .isRepresentative(false)
                .isActive(false)
                .status("PENDING")
                .position(pos)
                .jerseyNumber(jersey)
                .joinNote(note)
                .joinedAt(LocalDateTime.now())
                .build());

        final String clubNameFinal = club.getName();
        final String requesterName = u.getFullName() != null && !u.getFullName().isBlank() ? u.getFullName() : email;
        final Long clubIdFinal = club.getId();
        clubMemberRepository.findByClubId(clubIdFinal).stream()
                .filter(m -> Boolean.TRUE.equals(m.getIsRepresentative()) && m.getMemberEmail() != null && !m.getMemberEmail().isBlank())
                .forEach(rep -> notificationService.notify(
                        "PLAYER",
                        rep.getMemberEmail().trim().toLowerCase(),
                        "Yêu cầu gia nhập CLB: " + clubNameFinal,
                        requesterName + " đã gửi yêu cầu gia nhập CLB \"" + clubNameFinal + "\". Vui lòng vào mục Duyệt thành viên để xét duyệt.",
                        "CLUB",
                        "/cau-lac-bo"
                ));

        return ResponseEntity.ok(Map.of(
                "message", "Đã gửi yêu cầu gia nhập CLB \"" + club.getName() + "\". Vui lòng chờ đội trưởng duyệt.",
                "clubName", club.getName()));
    }

    /** Đại diện CLB duyệt yêu cầu gia nhập. */
    @PostMapping("/{id}/members/approve")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> approveMember(@PathVariable Long id, @RequestBody Map<String, Object> body,
                                           @AuthenticationPrincipal User me) {
        User u = require(me);
        Club club = findClub(id);
        if (club == null) return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy CLB"));
        if (!isRepresentative(id, norm(u.getEmail()))) {
            return ResponseEntity.status(403).body(Map.of("message", "Chỉ đại diện CLB mới được duyệt thành viên."));
        }
        String target = norm(body != null && body.get("memberEmail") != null ? body.get("memberEmail").toString() : "");
        if (target.isEmpty()) return ResponseEntity.badRequest().body(Map.of("message", "Thiếu email thành viên."));
        Optional<ClubMember> found = clubMemberRepository.findByClubIdAndMemberEmail(id, target);
        if (found.isEmpty()) return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy yêu cầu gia nhập."));
        ClubMember cm = found.get();
        if (!"PENDING".equalsIgnoreCase(cm.getStatus())) {
            return ResponseEntity.badRequest().body(Map.of("message", "Thành viên này đã được duyệt trước đó."));
        }
        if (club.getMaxMembers() != null && club.getMaxMembers() > 0
                && countApprovedMembers(club.getId()) >= club.getMaxMembers()) {
            return ResponseEntity.badRequest().body(Map.of("message", "CLB \"" + club.getName() + "\" đã đủ số thành viên tối đa, không thể duyệt thêm."));
        }
        cm.setStatus("APPROVED");
        cm.setIsActive(true);
        cm.setJoinedAt(LocalDateTime.now());
        clubMemberRepository.save(cm);
        userRepository.findByEmail(target).ifPresent(targetUser -> {
            if (targetUser.getCurrentClub() == null || targetUser.getCurrentClub().isBlank()) {
                targetUser.setCurrentClub(club.getName());
                userRepository.save(targetUser);
            }
        });
        notificationService.notify(
                "PLAYER",
                target,
                "Đã được duyệt vào CLB: " + club.getName(),
                "Đội trưởng đã chấp nhận yêu cầu gia nhập CLB \"" + club.getName() + "\" của bạn.",
                "CLUB",
                "/cau-lac-bo"
        );
        return ResponseEntity.ok(Map.of(
                "message", "Đã duyệt " + (cm.getMemberName() != null ? cm.getMemberName() : target) + " vào CLB.",
                "club", toDto(club, norm(u.getEmail()))));
    }

    /** Đại diện CLB từ chối yêu cầu gia nhập (chỉ áp dụng với đơn PENDING). */
    @PostMapping("/{id}/members/reject")
    @org.springframework.transaction.annotation.Transactional
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> rejectMember(@PathVariable Long id, @RequestBody Map<String, Object> body,
                                          @AuthenticationPrincipal User me) {
        User u = require(me);
        Club club = findClub(id);
        if (club == null) return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy CLB"));
        if (!isRepresentative(id, norm(u.getEmail()))) {
            return ResponseEntity.status(403).body(Map.of("message", "Chỉ đại diện CLB mới được từ chối yêu cầu."));
        }
        String target = norm(body != null && body.get("memberEmail") != null ? body.get("memberEmail").toString() : "");
        if (target.isEmpty()) return ResponseEntity.badRequest().body(Map.of("message", "Thiếu email thành viên."));
        Optional<ClubMember> found = clubMemberRepository.findByClubIdAndMemberEmail(id, target);
        if (found.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy yêu cầu gia nhập."));
        }
        if (!"PENDING".equalsIgnoreCase(found.get().getStatus())) {
            return ResponseEntity.badRequest().body(Map.of("message", "Chỉ có thể từ chối yêu cầu đang chờ duyệt (PENDING). Hãy dùng chức năng gỡ thành viên nếu muốn xóa thành viên chính thức."));
        }
        clubMemberRepository.deleteByClubIdAndMemberEmail(id, target);
        notificationService.notify(
                "PLAYER",
                target,
                "Yêu cầu gia nhập CLB bị từ chối: " + club.getName(),
                "Yêu cầu gia nhập CLB \"" + club.getName() + "\" của bạn chưa được chấp nhận.",
                "CLUB",
                "/cau-lac-bo"
        );
        return ResponseEntity.ok(Map.of(
                "message", "Đã từ chối yêu cầu gia nhập của " + target + ".",
                "club", toDto(club, norm(u.getEmail()))));
    }

    /** Đại diện CLB tạo lại mã mời mới. */
    @PostMapping("/{id}/regenerate-code")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> regenerateCode(@PathVariable Long id, @AuthenticationPrincipal User me) {
        User u = require(me);
        Club club = findClub(id);
        if (club == null) return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy CLB"));
        if (!isRepresentative(id, norm(u.getEmail()))) {
            return ResponseEntity.status(403).body(Map.of("message", "Chỉ đại diện CLB mới được đổi mã mời."));
        }
        club.setInviteCode(uniqueInviteCode());
        club.setUpdatedAt(LocalDateTime.now());
        Club saved = clubRepository.save(club);
        return ResponseEntity.ok(Map.of(
                "message", "Đã tạo mã CLB mới: " + saved.getInviteCode(),
                "club", toDto(saved, norm(u.getEmail()))));
    }
}
