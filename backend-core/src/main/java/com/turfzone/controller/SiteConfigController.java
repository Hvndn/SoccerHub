package com.turfzone.controller;

import com.turfzone.model.SiteConfig;
import com.turfzone.model.User;
import com.turfzone.repository.SiteConfigRepository;
import com.turfzone.service.AdminAuditService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;

@RestController
@RequiredArgsConstructor
public class SiteConfigController {

    private static final Long SINGLETON_ID = 1L;

    private final SiteConfigRepository siteConfigRepository;
    private final AdminAuditService auditService;

    @GetMapping("/api/v1/public/site-config")
    public ResponseEntity<Map<String, Object>> getPublicSiteConfig() {
        SiteConfig cfg = siteConfigRepository.findById(SINGLETON_ID).orElse(null);
        Map<String, Object> body = new HashMap<>();
        body.put("configJson", cfg != null ? cfg.getConfigJson() : null);
        body.put("updatedAt", cfg != null && cfg.getUpdatedAt() != null ? cfg.getUpdatedAt().toString() : null);
        body.put("updatedBy", cfg != null ? cfg.getUpdatedBy() : null);
        return ResponseEntity.ok(body);
    }

    @PutMapping("/api/v1/admin/site-config")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> updateSiteConfig(
            @AuthenticationPrincipal User me,
            @RequestBody Map<String, String> payload) {
        String configJson = payload.get("configJson");
        if (configJson == null || configJson.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Nội dung cấu hình không được để trống"));
        }

        String actor = me != null
                ? (me.getFullName() != null ? me.getFullName() : me.getEmail())
                : "Admin";

        SiteConfig saved = siteConfigRepository.save(
                SiteConfig.builder()
                        .id(SINGLETON_ID)
                        .configJson(configJson)
                        .updatedAt(LocalDateTime.now())
                        .updatedBy(actor)
                        .build()
        );

        if (me != null) {
            auditService.log(
                    me.getEmail(),
                    actor,
                    "SYSTEM",
                    "UPDATE_SITE_CONFIG",
                    "site_config#1",
                    "Cập nhật cấu hình giao diện & banner toàn sàn"
            );
        }

        Map<String, Object> body = new HashMap<>();
        body.put("configJson", saved.getConfigJson());
        body.put("updatedAt", saved.getUpdatedAt() != null ? saved.getUpdatedAt().toString() : null);
        body.put("updatedBy", saved.getUpdatedBy());
        return ResponseEntity.ok(body);
    }
}
