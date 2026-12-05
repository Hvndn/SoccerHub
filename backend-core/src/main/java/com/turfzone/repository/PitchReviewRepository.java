package com.turfzone.repository;

import com.turfzone.model.PitchReview;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface PitchReviewRepository extends JpaRepository<PitchReview, Long> {

    List<PitchReview> findByPitchIdOrderByUpdatedAtDesc(Long pitchId);

    Optional<PitchReview> findByPitchIdAndUserId(Long pitchId, Long userId);
}
