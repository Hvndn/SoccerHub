package com.turfzone.repository;

import com.turfzone.model.CanteenItem;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CanteenItemRepository extends JpaRepository<CanteenItem, Long> {

    /** Danh sách món của một cụm sân (cụm sân của chủ sân đang đăng nhập). */
    List<CanteenItem> findByPitchIdOrderByNameAsc(Long pitchId);

    /** Tất cả món của một chủ sân (dùng cho ADMIN xem toàn hệ thống). */
    List<CanteenItem> findByOwnerIdOrderByNameAsc(Long ownerId);

    /** Khoá bi quan khi trừ tồn kho bán hàng tại quầy để tránh race condition. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT c FROM CanteenItem c WHERE c.id = :id")
    Optional<CanteenItem> findByIdForUpdate(@Param("id") Long id);
}
