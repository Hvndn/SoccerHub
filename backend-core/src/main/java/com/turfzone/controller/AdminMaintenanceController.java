package com.turfzone.controller;

import com.turfzone.model.Booking;
import com.turfzone.model.Notification;
import com.turfzone.model.User;
import com.turfzone.repository.*;
import com.turfzone.service.AdminAuditService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import javax.sql.DataSource;
import java.lang.management.ManagementFactory;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.sql.Connection;
import java.sql.Statement;
import java.time.LocalDateTime;
import java.util.*;

@RestController
@RequestMapping("/api/v1/admin/maintenance")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class AdminMaintenanceController {

    private final DataSource dataSource;
    private final UserRepository userRepository;
    private final PitchRepository pitchRepository;
    private final BookingRepository bookingRepository;
    private final TournamentRepository tournamentRepository;
    private final NotificationRepository notificationRepository;
    private final AdminAuditService auditService;

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> getSystemHealth() {
        // 1. MySQL real latency check
        String dbStatus = "ONLINE";
        long dbLatencyMs = 0;
        String dbVersion = "MySQL 8.0";
        long t0 = System.currentTimeMillis();
        try (Connection conn = dataSource.getConnection();
             Statement st = conn.createStatement()) {
            st.execute("SELECT 1");
            dbLatencyMs = Math.max(1, System.currentTimeMillis() - t0);
            if (conn.getMetaData() != null) {
                dbVersion = conn.getMetaData().getDatabaseProductName() + " " + conn.getMetaData().getDatabaseProductVersion();
            }
        } catch (Exception e) {
            dbStatus = "OFFLINE";
            dbLatencyMs = -1;
        }

        // 2. AI Service port 8000 check
        String aiStatus = "OFFLINE";
        long aiLatencyMs = -1;
        long aiStart = System.currentTimeMillis();
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress("127.0.0.1", 8000), 500);
            aiStatus = "ONLINE";
            aiLatencyMs = Math.max(1, System.currentTimeMillis() - aiStart);
        } catch (Exception ignored) {
            aiStatus = "OFFLINE";
        }

        // 3. Real JVM metrics
        Runtime rt = Runtime.getRuntime();
        long heapUsedMb = Math.max(1, (rt.totalMemory() - rt.freeMemory()) / (1024 * 1024));
        long heapMaxMb = Math.max(heapUsedMb, rt.maxMemory() / (1024 * 1024));
        double uptimeHours = Math.round((ManagementFactory.getRuntimeMXBean().getUptime() / 3600000.0) * 100.0) / 100.0;
        int threadCount = Thread.activeCount();

        Map<String, Object> mysql = new LinkedHashMap<>();
        mysql.put("status", dbStatus);
        mysql.put("latencyMs", dbLatencyMs);
        mysql.put("poolActive", 1);
        mysql.put("poolMax", 10);
        mysql.put("version", dbVersion);

        Map<String, Object> aiService = new LinkedHashMap<>();
        aiService.put("status", aiStatus);
        aiService.put("latencyMs", aiLatencyMs);
        aiService.put("port", 8000);
        aiService.put("algorithms", List.of("Haversine Geo-Search", "ELO Dynamic K-Factor", "Matchmaking Form Scoring"));

        Map<String, Object> jvm = new LinkedHashMap<>();
        jvm.put("heapUsedMb", heapUsedMb);
        jvm.put("heapMaxMb", heapMaxMb);
        jvm.put("uptimeHours", uptimeHours);
        jvm.put("threadCount", threadCount);

        Map<String, Object> frontend = new LinkedHashMap<>();
        frontend.put("status", "ONLINE");
        frontend.put("port", 3000);
        frontend.put("mode", "Next.js App Router Native");

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("mysql", mysql);
        result.put("aiService", aiService);
        result.put("jvm", jvm);
        result.put("frontend", frontend);
        return ResponseEntity.ok(result);
    }

    @PostMapping("/purge-expired")
    public ResponseEntity<Map<String, Object>> purgeExpiredBookings(@AuthenticationPrincipal User me) {
        LocalDateTime cutoff = LocalDateTime.now().minusMinutes(15);
        List<Booking> all = bookingRepository.findAll();
        List<Booking> expired = new ArrayList<>();
        for (Booking b : all) {
            String st = b.getStatus() != null ? b.getStatus().toUpperCase() : "";
            boolean isPending = "PENDING".equals(st) || "PENDING_PAYMENT".equals(st);
            if (isPending && b.getCreatedAt() != null && b.getCreatedAt().isBefore(cutoff)) {
                b.setStatus("CANCELLED");
                expired.add(b);
            }
        }
        if (!expired.isEmpty()) {
            bookingRepository.saveAll(expired);
        }

        if (me != null) {
            auditService.log(
                    me.getEmail(),
                    me.getFullName() != null ? me.getFullName() : me.getEmail(),
                    "MAINTENANCE",
                    "PURGE_EXPIRED_BOOKINGS",
                    "bookings",
                    "Giải phóng " + expired.size() + " ca chờ cọc quá hạn 15 phút"
            );
        }

        return ResponseEntity.ok(Map.of(
                "message", "Đã quét và giải phóng " + expired.size() + " ca chờ cọc quá hạn 15 phút.",
                "expiredCount", expired.size()
        ));
    }

    @DeleteMapping("/prune-notifications")
    public ResponseEntity<Map<String, Object>> pruneOldNotifications(
            @RequestParam(defaultValue = "30") int days,
            @AuthenticationPrincipal User me) {
        int safeDays = Math.max(1, days);
        LocalDateTime cutoff = LocalDateTime.now().minusDays(safeDays);
        List<Notification> oldList = notificationRepository.findAll().stream()
                .filter(n -> n.getCreatedAt() != null && n.getCreatedAt().isBefore(cutoff))
                .toList();
        if (!oldList.isEmpty()) {
            notificationRepository.deleteAll(oldList);
        }

        if (me != null) {
            auditService.log(
                    me.getEmail(),
                    me.getFullName() != null ? me.getFullName() : me.getEmail(),
                    "MAINTENANCE",
                    "PRUNE_NOTIFICATIONS",
                    "notifications",
                    "Xoá " + oldList.size() + " thông báo cũ hơn " + safeDays + " ngày"
            );
        }

        return ResponseEntity.ok(Map.of(
                "message", "Đã dọn dẹp " + oldList.size() + " thông báo cũ hơn " + safeDays + " ngày.",
                "prunedCount", oldList.size()
        ));
    }

    @GetMapping("/snapshot")
    public ResponseEntity<Map<String, Object>> exportSnapshot(@AuthenticationPrincipal User me) {
        Map<String, Object> snap = new LinkedHashMap<>();
        snap.put("snapshotTimestamp", LocalDateTime.now().toString());
        snap.put("platform", "TurfZone Sports Management Platform");
        snap.put("totalUsers", userRepository.count());
        snap.put("totalPitches", pitchRepository.count());
        snap.put("totalTournaments", tournamentRepository.count());
        snap.put("totalBookings", bookingRepository.count());
        snap.put("totalNotifications", notificationRepository.count());
        snap.put("pitches", pitchRepository.findAll());

        if (me != null) {
            auditService.log(
                    me.getEmail(),
                    me.getFullName() != null ? me.getFullName() : me.getEmail(),
                    "MAINTENANCE",
                    "EXPORT_SNAPSHOT",
                    "system",
                    "Xuất bản sao lưu snapshot toàn hệ thống"
            );
        }

        return ResponseEntity.ok(snap);
    }
}
