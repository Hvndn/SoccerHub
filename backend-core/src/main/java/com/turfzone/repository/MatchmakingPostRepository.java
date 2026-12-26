package com.turfzone.repository;

import com.turfzone.model.MatchmakingPost;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface MatchmakingPostRepository extends JpaRepository<MatchmakingPost, Long> {
    List<MatchmakingPost> findByStatusOrderByCreatedAtDesc(String status);
    List<MatchmakingPost> findAllByOrderByCreatedAtDesc();

    /** Khoá bi quan khi nhận kèo / rút kèo / chốt tỷ số để tránh race condition. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM MatchmakingPost p WHERE p.id = :id")
    Optional<MatchmakingPost> findByIdForUpdate(@Param("id") Long id);
}
