package com.turfzone.model;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "site_config")
public class SiteConfig {

    @Id
    private Long id;

    @Lob
    @Column(columnDefinition = "LONGTEXT")
    private String configJson;

    private LocalDateTime updatedAt;

    private String updatedBy;
}
