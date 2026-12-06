package com.writeloop.controller;

import com.writeloop.dto.HouseUpgradeDto;
import com.writeloop.service.AuthService;
import com.writeloop.service.HouseUpgradeCatalog;
import com.writeloop.service.HouseUpgradeService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/house-upgrade")
@RequiredArgsConstructor
public class HouseUpgradeController {
    private final HouseUpgradeService houses;
    private final AuthService auth;

    @GetMapping("/catalog")
    public HouseUpgradeCatalog catalog() {
        return HouseUpgradeCatalog.DEFAULT;
    }

    @GetMapping
    public HouseUpgradeDto state(HttpServletRequest request) {
        return houses.state(userId(request));
    }

    @PostMapping("/upgrades")
    public HouseUpgradeDto upgrade(@RequestBody HouseUpgradeDto.Upgrade order, HttpServletRequest request) {
        return houses.upgrade(userId(request), order);
    }

    @PostMapping("/repayments")
    public HouseUpgradeDto repay(@RequestBody HouseUpgradeDto.Repayment payment, HttpServletRequest request) {
        return houses.repay(userId(request), payment);
    }

    @PostMapping("/styles/purchases")
    public HouseUpgradeDto buy(@RequestBody HouseUpgradeDto.StyleSelection selection, HttpServletRequest request) {
        return houses.buyStyle(userId(request), selection.styleId());
    }

    @PutMapping("/styles/equipped")
    public HouseUpgradeDto equip(@RequestBody HouseUpgradeDto.StyleSelection selection, HttpServletRequest request) {
        return houses.equipStyle(userId(request), selection.styleId());
    }

    private long userId(HttpServletRequest request) {
        Long id = auth.getCurrentUserIdOrNull(request);
        if (id == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "로그인이 필요해요.");
        return id;
    }
}
