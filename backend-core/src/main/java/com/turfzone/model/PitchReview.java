package com.turfzone.model;

import jakarta.persistence.*;
import lombok.*;
import java.time.LocalDateTime;

/**
 * User review and 1-5 star rating for a pitch cluster.
 */
@Entity
@Table(name = "pitch_reviews")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PitchReview {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long pitchId;

    @Column(nullable = false)
    private Long userId;

    @Column(nullable = false, length = 100)
    private String reviewerName;

    @Column(length = 120)
    private String reviewerEmail;

    @Column(nullable = false)
    private Integer stars;

    @Column(columnDefinition = "TEXT")
    private String comment;

    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Builder.Default
    private LocalDateTime updatedAt = LocalDateTime.now();

    @PreUpdate
    public void onUpdate() {
        this.updatedAt = LocalDateTime.now();
    }
}
