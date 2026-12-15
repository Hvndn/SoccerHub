package com.turfzone.repository;

import com.turfzone.model.LogArchiveRecord;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface LogArchiveRecordRepository extends JpaRepository<LogArchiveRecord, Long> {
    List<LogArchiveRecord> findTop30ByOrderByArchivedAtDesc();
}
