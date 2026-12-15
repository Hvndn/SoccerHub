package com.turfzone.model;

import jakarta.persistence.*;
import lombok.*;
import java.time.LocalDateTime;

/**
 * Lịch sử các gói nhật ký quá 30 ngày đã được nén (.json.gz) và đẩy lên Cloud Storage
 * (Supabase Storage miễn phí) hoặc lưu trữ cục bộ để giải phóng dung lượng PostgreSQL.
 */
@Entity
@Table(name = "log_archive_records")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class LogArchiveRecord {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 140)
    private String fileName;

    @Column(nullable = false)
    private Integer recordCount;

    @Column(nullable = false)
    private Long sizeBytes;

    /** SUPABASE_STORAGE hoặc LOCAL_ARCHIVE */
    @Column(nullable = false, length = 40)
    private String storageProvider;

    @Column(length = 400)
    private String cloudUrl;

    private LocalDateTime cutoffDate;

    @Builder.Default
    private LocalDateTime archivedAt = LocalDateTime.now();
}
