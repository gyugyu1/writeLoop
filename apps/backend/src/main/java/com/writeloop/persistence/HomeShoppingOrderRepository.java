package com.writeloop.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface HomeShoppingOrderRepository extends JpaRepository<HomeShoppingOrderEntity, Long> {

    /** 종류마다 산 개수. */
    @Query("select o.furnitureType as type, count(o) as count from HomeShoppingOrderEntity o where o.userId = :userId group by o.furnitureType")
    List<TypeCount> countByType(@Param("userId") Long userId);

    /** 계정의 산 기록(산 차례). 가구 주문의 itemId는 보관함에 더한 가구 id다(옷 주문은 옷 종류). */
    List<HomeShoppingOrderEntity> findAllByUserIdOrderByIdAsc(Long userId);

    void deleteAllByUserId(Long userId);

    interface TypeCount {
        String getType();

        long getCount();
    }
}
