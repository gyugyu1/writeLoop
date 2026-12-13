import { View } from "react-native";
import { useLayoutEffect } from "react";
import { HudEdge, useActivityHudHidden } from "./activity-hud";
import HudRoundButton from "@/components/lobby-hud/hud-round-button";
import { HudMenuBackdrop, HudMenuPanel, HudMenuRow, HudMenuSeparator, HudMenuSwitchRow } from "@/components/lobby-hud/hud-menu";
import { formatBalance } from "@/lib/lobby-top-row";
import { setSoundSetting, useSoundSettings } from "@/lib/audio/sound-settings";
import type { LobbyArea } from "@/lib/lobby3d/engine";
import { type HudMenuId, type LobbyProfileMenuItem, type Store, type CameraDistance } from "./types";
import { styles } from "./styles";
import { HUD_ICONS, HUD_MENU_RIGHT, HUD_MENU_WIDTH } from "./constants";
import { CameraDistanceControls } from "./camera-distance-controls";

interface HudMenusProps {
  area: LobbyArea;
  openHudMenu: HudMenuId | null;
  setHudMenu: (id: HudMenuId | null) => void;
  hudColumnShown: boolean;
  hudColumnTop: number;
  hudVisible: boolean;
  decorateAvailable: boolean;
  profileMenu: readonly LobbyProfileMenuItem[] | undefined;
  onOpenPostcard: (() => void) | undefined;
  postcardUnopened: boolean;
  weeklyLetterUnopened?: boolean;
  onOpenShop: (() => void) | undefined;
  menuBalance: ReturnType<typeof formatBalance> | null;
  hudSlotTop: (id: HudMenuId) => number;
  toggleHudMenu: (id: HudMenuId) => void;
  chooseHudItem: (run: () => void) => void;
  startEdit: () => void;
  startOutdoorEdit: () => void;
  reduceMotion: boolean;
  cameraDistance: Store<CameraDistance>;
  sound: ReturnType<typeof useSoundSettings>;
}

/** 메뉴가 열리면 어두운 막(바깥을 누르면 닫힘) 위에 둥근 버튼 줄과 메뉴 판을 그린다. */
export function HudMenus({
  area,
  openHudMenu,
  setHudMenu,
  hudColumnShown,
  hudColumnTop,
  hudVisible,
  decorateAvailable,
  profileMenu,
  onOpenPostcard,
  postcardUnopened,
  weeklyLetterUnopened,
  onOpenShop,
  menuBalance,
  hudSlotTop,
  toggleHudMenu,
  chooseHudItem,
  startEdit,
  startOutdoorEdit,
  reduceMotion,
  cameraDistance,
  sound
}: HudMenusProps) {
  const hidden = useActivityHudHidden();
  useLayoutEffect(() => {
    if (hidden && openHudMenu) setHudMenu(null);
  }, [hidden, openHudMenu, setHudMenu]);
  return (
    <>
      {/* 메뉴가 열리면 어두운 막(바깥을 누르면 닫힘) 위에 둥근 버튼 줄과 메뉴 판을 그린다 */}
      {openHudMenu && !hidden ? <HudMenuBackdrop onClose={() => setHudMenu(null)} /> : null}
      {hudColumnShown ? (
        <HudEdge edge="right" style={[styles.hudColumn, { top: hudColumnTop }]}>
          {profileMenu && profileMenu.length > 0 ? (
            <HudRoundButton label="내정보" icon={HUD_ICONS.profile} active={openHudMenu === "profile"} onPress={() => toggleHudMenu("profile")} />
          ) : null}
          {decorateAvailable ? (
            <HudRoundButton label="꾸미기" icon={HUD_ICONS.decorate} active={openHudMenu === "decorate"} onPress={() => toggleHudMenu("decorate")} />
          ) : null}
          <HudRoundButton label="옵션" icon={HUD_ICONS.options} active={openHudMenu === "options"} onPress={() => toggleHudMenu("options")} />
          {onOpenPostcard ? (
            <HudRoundButton
              label={weeklyLetterUnopened ? "우체통, 주간 편지가 도착했어요" : postcardUnopened ? "우체통, 새 엽서가 도착했어요" : "우체통"}
              icon={HUD_ICONS.mailbox}
              active={false}
              badge={postcardUnopened || weeklyLetterUnopened}
              onPress={() => chooseHudItem(onOpenPostcard)}
              testID="lobby-postcard-button"
            />
          ) : null}
        </HudEdge>
      ) : null}
      {hudVisible && !hidden && profileMenu && profileMenu.length > 0 && (!openHudMenu || openHudMenu === "profile") ? (
        <HudMenuPanel visible={openHudMenu === "profile"} label="내정보 메뉴" top={hudSlotTop("profile")} right={HUD_MENU_RIGHT} width={HUD_MENU_WIDTH} reduceMotion={reduceMotion}>
          {profileMenu.map((item, index) => (
            <View key={item.key}>
              {/* 작문 기록·내 계정과 의견 보내기·이용 안내 사이를 나눈다(시안 v3) */}
              {index === 2 ? <HudMenuSeparator /> : null}
              <HudMenuRow
                icon={item.icon}
                label={item.label}
                onPress={() => chooseHudItem(item.onPress)}
              />
            </View>
          ))}
        </HudMenuPanel>
      ) : null}
      {hudVisible && !hidden && decorateAvailable && (!openHudMenu || openHudMenu === "decorate") ? (
        <HudMenuPanel visible={openHudMenu === "decorate"} label="꾸미기 메뉴" top={hudSlotTop("decorate")} right={HUD_MENU_RIGHT} width={HUD_MENU_WIDTH} reduceMotion={reduceMotion}>
          {area === "village" ? (
            <HudMenuRow
              icon={HUD_ICONS.brush}
              label="마을 꾸미기"
              sub="소품을 옮기고 놓아요"
              onPress={() => chooseHudItem(startOutdoorEdit)}
            />
          ) : (
            <>
              <HudMenuRow
                icon={HUD_ICONS.brush}
                label="방 꾸미기"
                sub="가구를 옮기고 놓아요"
                onPress={() => chooseHudItem(startEdit)}
              />
              {onOpenShop ? (
                <>
                  <HudMenuSeparator />
                  <HudMenuRow
                    icon={HUD_ICONS.bag}
                    label="홈쇼핑"
                    sub={menuBalance ? `${menuBalance.text} 있어요` : "룹으로 가구·옷을 사요"}
                    accessibilityHint={menuBalance?.accessibilityLabel}
                    onPress={() => chooseHudItem(onOpenShop)}
                  />
                </>
              ) : null}
            </>
          )}
        </HudMenuPanel>
      ) : null}
      {hudVisible && !hidden && (!openHudMenu || openHudMenu === "options") ? (
        <HudMenuPanel visible={openHudMenu === "options"} label="옵션 메뉴" top={hudSlotTop("options")} right={HUD_MENU_RIGHT} width={HUD_MENU_WIDTH} reduceMotion={reduceMotion}>
          <CameraDistanceControls store={cameraDistance} />
          <HudMenuSeparator />
          <HudMenuSwitchRow icon={HUD_ICONS.music} label="배경음악" value={sound.bgm} onChange={(next) => setSoundSetting("bgm", next)} />
          <HudMenuSwitchRow icon={HUD_ICONS.sfx} label="효과음" value={sound.sfx} onChange={(next) => setSoundSetting("sfx", next)} />
        </HudMenuPanel>
      ) : null}
    </>
  );
}
