package com.turfzone.controller;

import com.turfzone.model.Pitch;
import com.turfzone.model.PitchReview;
import com.turfzone.model.User;
import com.turfzone.repository.PitchRepository;
import com.turfzone.repository.PitchReviewRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/pitches")
@RequiredArgsConstructor
public class PitchReviewController {

    private final PitchReviewRepository pitchReviewRepository;
    private final PitchRepository pitchRepository;

    @GetMapping("/{id}/reviews")
    public ResponseEntity<?> listReviews(@PathVariable Long id) {
        Pitch pitch = pitchRepository.findById(id).orElse(null);
        if (pitch == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Không tìm thấy cụm sân."));
        }
        List<PitchReview> reviews = pitchReviewRepository.findByPitchIdOrderByUpdatedAtDesc(id);
        int count = reviews.size();
        double rating = count > 0
                ? Math.round(reviews.stream().mapToInt(PitchReview::getStars).average().orElse(5.0) * 10.0) / 10.0
                : (pitch.getRating() != null ? pitch.getRating() : 5.0);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("pitchId", id);
        res.put("rating", rating);
        res.put("reviewCount", count);
        res.put("reviews", reviews);
        return ResponseEntity.ok(res);
    }

    @PostMapping("/{id}/reviews")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> submitReview(
            @PathVariable Long id,
            @AuthenticationPrincipal User currentUser,
            @RequestBody Map<String, Object> body
    ) {
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("message", "Vui lòng đăng nhập để đánh giá sân."));
        }
        Pitch pitch = pitchRepository.findById(id).orElse(null);
        if (pitch == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Không tìm thấy cụm sân."));
        }

        int stars = 0;
        if (body != null && body.get("stars") != null) {
            try {
                stars = Integer.parseInt(body.get("stars").toString());
            } catch (NumberFormatException ignored) {
                stars = 0;
            }
        }
        if (stars < 1 || stars > 5) {
            return ResponseEntity.badRequest()
                    .body(Map.of("message", "Số sao đánh giá phải từ 1 đến 5."));
        }

        String comment = body != null && body.get("comment") != null
                ? body.get("comment").toString().trim()
                : "";
        if (comment.length() > 1000) {
            return ResponseEntity.badRequest()
                    .body(Map.of("message", "Nhận xét tối đa 1000 ký tự."));
        }

        String reviewerName = currentUser.getFullName() != null && !currentUser.getFullName().isBlank()
                ? currentUser.getFullName().trim()
                : (currentUser.getEmail() != null ? currentUser.getEmail().split("@")[0] : "Người chơi");

        PitchReview review = pitchReviewRepository
                .findByPitchIdAndUserId(id, currentUser.getId())
                .orElseGet(() -> PitchReview.builder()
                        .pitchId(id)
                        .userId(currentUser.getId())
                        .createdAt(LocalDateTime.now())
                        .build());

        review.setReviewerName(reviewerName);
        review.setReviewerEmail(currentUser.getEmail());
        review.setStars(stars);
        review.setComment(comment);
        review.setUpdatedAt(LocalDateTime.now());
        PitchReview saved = pitchReviewRepository.save(review);

        List<PitchReview> allReviews = pitchReviewRepository.findByPitchIdOrderByUpdatedAtDesc(id);
        int count = allReviews.size();
        double avgRating = count > 0
                ? Math.round(allReviews.stream().mapToInt(PitchReview::getStars).average().orElse(5.0) * 10.0) / 10.0
                : 5.0;

        pitch.setRating(avgRating);
        pitch.setReviewCount(count);
        pitchRepository.save(pitch);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("pitchId", id);
        res.put("rating", avgRating);
        res.put("reviewCount", count);
        res.put("review", saved);
        res.put("reviews", allReviews);
        return ResponseEntity.ok(res);
    }
}
