package com.turfzone.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.turfzone.model.AdminAuditLog;
import com.turfzone.model.LogArchiveRecord;
import com.turfzone.repository.AdminAuditLogRepository;
import com.turfzone.repository.LogArchiveRecordRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.zip.GZIPOutputStream;

/**
 * Tự động nén (.json.gz) và đẩy nhật ký quá 30 ngày lên Supabase Storage (miễn phí 1GB),
 * sau đó xóa khỏi PostgreSQL để giữ cơ sở dữ liệu nhẹ.
 * Nếu chưa cấu hình SUPABASE_URL / SUPABASE_SERVICE_KEY thì lưu dự phòng cục bộ tại archives/logs/.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class LogArchiveService {

    private static final int DEFAULT_RETENTION_DAYS = 30;

    private final AdminAuditLogRepository auditLogRepository;
    private final LogArchiveRecordRepository archiveRecordRepository;
    private final ObjectMapper objectMapper;

    @Value("${supabase.url:${SUPABASE_URL:}}")
    private String supabaseUrl;

    @Value("${supabase.service-key:${SUPABASE_SERVICE_KEY:}}")
    private String supabaseServiceKey;

    @Value("${supabase.log-bucket:${SUPABASE_LOG_BUCKET:log-archives}}")
    private String supabaseLogBucket;

    public boolean isCloudConfigured() {
        return supabaseUrl != null && !supabaseUrl.isBlank()
                && supabaseServiceKey != null && !supabaseServiceKey.isBlank();
    }

    public String getBucketName() {
        return supabaseLogBucket != null && !supabaseLogBucket.isBlank() ? supabaseLogBucket : "log-archives";
    }

    public long countPendingLogs() {
        return auditLogRepository.countByCreatedAtBefore(LocalDateTime.now().minusDays(DEFAULT_RETENTION_DAYS));
    }

    public List<LogArchiveRecord> recentArchives() {
        return archiveRecordRepository.findTop30ByOrderByArchivedAtDesc();
    }

    /** Chạy tự động lúc 02:00 sáng mỗi ngày để đẩy log quá 30 ngày lên Cloud. */
    @Scheduled(cron = "0 0 2 * * *")
    @Transactional
    public void scheduledArchive() {
        try {
            LogArchiveRecord record = archiveOldLogs(DEFAULT_RETENTION_DAYS);
            if (record != null) {
                log.info("Đã archive {} log quá {} ngày -> {} ({})",
                        record.getRecordCount(), DEFAULT_RETENTION_DAYS, record.getStorageProvider(), record.getFileName());
            }
        } catch (Exception e) {
            log.warn("Lỗi archive log định kỳ: {}", e.getMessage());
        }
    }

    @Transactional
    public LogArchiveRecord archiveOldLogs(int retentionDays) throws Exception {
        LocalDateTime cutoff = LocalDateTime.now().minusDays(retentionDays);
        List<AdminAuditLog> oldLogs = auditLogRepository.findByCreatedAtBeforeOrderByCreatedAtAsc(cutoff);
        if (oldLogs.isEmpty()) {
            return null;
        }

        byte[] jsonBytes = objectMapper.writeValueAsString(oldLogs).getBytes(StandardCharsets.UTF_8);
        byte[] gzipBytes;
        try (ByteArrayOutputStream baos = new ByteArrayOutputStream();
             GZIPOutputStream gzip = new GZIPOutputStream(baos)) {
            gzip.write(jsonBytes);
            gzip.finish();
            gzipBytes = baos.toByteArray();
        }

        String stamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss"));
        String fileName = "audit-logs-" + stamp + ".json.gz";
        String provider = "LOCAL_ARCHIVE";
        String cloudUrl = null;

        if (isCloudConfigured()) {
            String baseUrl = supabaseUrl.replaceAll("/+$", "");
            String bucket = getBucketName();
            String objectEndpoint = baseUrl + "/storage/v1/object/" + bucket + "/" + fileName;

            HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(objectEndpoint))
                    .timeout(Duration.ofSeconds(20))
                    .header("Authorization", "Bearer " + supabaseServiceKey)
                    .header("apikey", supabaseServiceKey)
                    .header("Content-Type", "application/gzip")
                    .header("x-upsert", "true")
                    .POST(HttpRequest.BodyPublishers.ofByteArray(gzipBytes))
                    .build();

            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() >= 200 && response.statusCode() < 300) {
                provider = "SUPABASE_STORAGE";
                cloudUrl = baseUrl + "/storage/v1/object/authenticated/" + bucket + "/" + fileName;
            } else {
                log.warn("Upload Supabase Storage thất bại (HTTP {}): {}. Chuyển sang lưu cục bộ.",
                        response.statusCode(), response.body());
            }
        }

        if ("LOCAL_ARCHIVE".equals(provider)) {
            Path dir = Paths.get("archives", "logs");
            Files.createDirectories(dir);
            Path target = dir.resolve(fileName);
            Files.write(target, gzipBytes);
            cloudUrl = "archives/logs/" + fileName;
        }

        LogArchiveRecord saved = archiveRecordRepository.save(LogArchiveRecord.builder()
                .fileName(fileName)
                .recordCount(oldLogs.size())
                .sizeBytes((long) gzipBytes.length)
                .storageProvider(provider)
                .cloudUrl(cloudUrl)
                .cutoffDate(cutoff)
                .build());

        auditLogRepository.deleteAllInBatch(oldLogs);
        return saved;
    }
}
