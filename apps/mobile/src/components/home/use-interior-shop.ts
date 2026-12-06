import { useCallback, useRef, useState } from "react";

// 인테리어 공방 창(집 증축·잔금·외관 리모델링·벽지·바닥재, Part 4B UI)을 여닫는 상태. 3D 로비에서 브루노나 상담대를 눌러
// 대화창의 '집 꾸미기'를 누르면 로비가 open(onClosed)을 부른다(Lobby3dScreen의 onOpenInteriorShop).
// 홈은 isOpen인 동안 로비의 paused·inputBlocked를 켜 대화 카메라를 붙들고(거울 창과 같다), 창이 닫히면 close(changed)를 부른다.
// changed는 창에서 증축·납부·구매·장착으로 무언가 바꿨는지다(브루노가 놀라며 반긴다).

export interface InteriorShopController {
  isOpen: boolean;
  /** 창을 연다. onClosed는 창이 닫힐 때 한 번 부른다. 이미 열려 있으면 앞 onClosed를 바꾼다. */
  open: (onClosed: (changed: boolean) => void) => void;
  /** 창을 닫는다. */
  close: (changed?: boolean) => void;
}

export function useInteriorShop(beforeOpen?: () => void): InteriorShopController {
  const [isOpen, setIsOpen] = useState(false);
  const onClosedRef = useRef<((changed: boolean) => void) | null>(null);
  const beforeOpenRef = useRef(beforeOpen);
  beforeOpenRef.current = beforeOpen;
  const open = useCallback((onClosed: (changed: boolean) => void) => {
    beforeOpenRef.current?.();
    onClosedRef.current = onClosed;
    setIsOpen(true);
  }, []);
  const close = useCallback((changed = false) => {
    const onClosed = onClosedRef.current;
    onClosedRef.current = null;
    setIsOpen(false);
    onClosed?.(changed);
  }, []);
  return { isOpen, open, close };
}
