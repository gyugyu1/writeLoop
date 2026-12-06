import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { type LobbyCanvasEdit } from "@/components/lobby3d/lobby3d-canvas";
import { LobbySim, activeLobbyLayout, applyLobbyLayout, applyRoom, roomFitViewWidth, type LobbySnapshot, type LobbyArea } from "@/lib/lobby3d/engine";
import { LobbyEditor, fitLayoutToRoomBounds } from "@/lib/lobby3d/lobby-edit";
import { currentRoom, houseRoom, houseRoomOfLevel } from "@/lib/lobby3d/room";
import type { HouseLevelSpec } from "@/lib/types/house-upgrade";
import { sameLobbyLayout, storedItems, withFixedPlacements, type LobbyLayout, type StoredItem } from "@/lib/lobby3d/lobby-layout";
import { playSfx } from "@/lib/audio/sfx";
import { type Lobby3dScreenProps, type Store, type CameraDistance, type EditView } from "./types";
import { EDIT_RED_FIRST, EDIT_NO_ROOM, EDIT_RED_FINISH, EDIT_SAVE_FAILED } from "./constants";

export function useLobbyEdit({
  sim,
  syncView,
  layout,
  onSaveLayout,
  onEditingChange,
  placeRequest,
  cameraDistance,
  setCameraOpen,
  screenWidth,
  screenHeight,
  showToast,
  settleRoom,
  startReturning,
  areaRef,
  travelRef,
  setCartOpen,
  houseLevel,
  houseSpec
}: Pick<Lobby3dScreenProps, "layout" | "onSaveLayout" | "onEditingChange" | "placeRequest"> & {
  sim: LobbySim;
  syncView: (given?: LobbySnapshot) => void;
  cameraDistance: Store<CameraDistance>;
  setCameraOpen: (open: boolean) => void;
  screenWidth: number;
  screenHeight: number;
  showToast: (message: string, itemId?: string) => void;
  settleRoom: () => void;
  startReturning: () => void;
  areaRef: MutableRefObject<LobbyArea>;
  travelRef: MutableRefObject<(next: LobbyArea, after?: () => void) => void>;
  setCartOpen: (open: boolean) => void;
  /** 완공한 집 단계(1~4). 방 크기·가구 상한이 따라간다. 없으면 지금 방을 그대로 둔다(개발 화면·시험용 방). */
  houseLevel?: number;
  /** 서버 응답의 집 규격(HouseUpgradeState.house). 있으면 houseLevel의 앱 기본 단계표보다 먼저 쓴다. */
  houseSpec?: Pick<HouseLevelSpec, "level" | "width" | "depth" | "capacity">;
}) {
  // 편집 모드('꾸미기'). editorRef가 편집 중인 배치와 고른 가구를 갖고, editView는 그릴 때 쓰는 그 모습이다(바뀔 때만 다시 그린다).
  const editorRef = useRef<LobbyEditor | null>(null);
  const [editView, setEditView] = useState<EditView | null>(null);
  const editing = editView !== null;
  const storedCount = editView ? editView.stored.length : 0;
  // 보관함 줄 머리(개발 빌드는 '보관함' 탭) 이름: 보관함 전체 개수, 0이면 개수 없이
  const storageTitle = storedCount > 0 ? `보관함 ${storedCount}` : "보관함";
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  savingRef.current = saving;
  // 3D 그리기가 매 프레임 직접 읽는 편집 모습. 끄는 동안 다시 그리기가 밀려도 가구가 바로 따라가게 한다
  const editLive = useRef<LobbyCanvasEdit | null>(null);
  const editShape = useRef<{ layout: LobbyLayout; selected: string | null; red: string | null; dragging: string | null } | null>(null);
  const refreshEdit = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) {
      editShape.current = null;
      editLive.current = null;
      setEditView(null);
      return;
    }
    const prev = editShape.current;
    if (prev && prev.layout === editor.layout && prev.selected === editor.selected && prev.red === editor.red && prev.dragging === editor.dragging) return;
    editShape.current = { layout: editor.layout, selected: editor.selected, red: editor.red, dragging: editor.dragging };
    const next: EditView = {
      layout: editor.layout,
      marks: editor.marks(),
      wallMarks: editor.wallMarks(),
      zone: editor.zone(),
      dragging: editor.dragging !== null,
      lifted: editor.selected,
      focus: editor.focus(),
      handle: editor.handle,
      canFinish: editor.canFinish,
      storable: editor.storable,
      stored: storedItems(editor.layout)
    };
    editLive.current = next;
    setEditView(next);
  }, []);

  // 가구 배치가 바뀌면 방에 적용하고, 라이트루프를 멈춰 막히지 않은 자리에 세운 뒤 3D를 다시 그린다.
  // 같은 배치를 다시 받았으면(홈에 들어올 때마다 불러온다) 아무것도 하지 않는다. 편집하는 동안 받은 배치는 나온 뒤 적용한다.
  // 꾸미기 '완료'로 저장한 배치는 3D를 다시 짓지 않는다(keepScene). 꾸미던 3D가 이미 그 배치로 그려져 있어, 3D 그리기가 가구 자리·이름표만 맞춘다.
  const [layoutKey, setLayoutKey] = useState(0);
  // 집 단계가 바뀌면(증축 완공·계정 전환) 방을 그 단계의 방으로 바꾸고, 지금 배치를 새 방에 맞춘 뒤 3D 방을 다시 짓는다.
  // 넓어질 때는 원점·벽 방향이 그대로라 가구 자리가 그대로이고, 좁아질 때(다른 계정으로 바뀜 등)만 방 밖 가구를 보관함에 넣는다.
  // 편집하는 동안 바뀌면 나온 뒤 바꾼다. 배치 효과보다 먼저 돌아 같은 렌더에서 받은 배치를 새 방에 맞춘다.
  // 맞추기는 받은 배치(서버·저장한 배치)에서 다시 한다: 집 단계를 늦게 알아 좁은 방에 맞추느라 보관함에 넣었던 가구도 넓은 방에서는 제자리로 돌아온다
  const receivedRef = useRef(layout);
  receivedRef.current = layout;
  // 서버 응답의 집 규격(houseSpec)을 우선하고, 없으면 앱 기본 단계표로 단계의 방을 쓴다. 같은 규격이면 같은 방 객체다(houseRoom 캐시)
  const room = houseSpec ? houseRoom(houseSpec) : houseLevel === undefined ? null : houseRoomOfLevel(houseLevel);
  useEffect(() => {
    if (!room || editing || currentRoom() === room) return;
    applyRoom(room);
    const received = receivedRef.current;
    const fitted = fitLayoutToRoomBounds(received ? withFixedPlacements(received) : activeLobbyLayout(), room);
    if (!sameLobbyLayout(fitted, activeLobbyLayout())) applyLobbyLayout(fitted);
    sim.relayout(Date.now());
    syncView();
    setLayoutKey((key) => key + 1);
  }, [room, editing, sim, syncView]);
  const applyLayout = useCallback(
    (received: LobbyLayout, keepScene = false, storedOnly = false) => {
      // 붙박이(창문)는 늘 제자리다(다른 자리로 저장된 옛 배치를 받아도 제자리에 둔다). 지금 방 밖의 가구는 방에 맞춘다(집 단계를 늦게 알았을 때 등)
      const next = fitLayoutToRoomBounds(withFixedPlacements(received), currentRoom());
      if (sameLobbyLayout(next, activeLobbyLayout())) return;
      applyLobbyLayout(next);
      // 보관함만 바뀌었으면(구매로 보관함에 가구가 더해짐) 방 자리가 그대로라 라룹이·아서의 동작을 멈추지 않는다
      if (!storedOnly) sim.relayout(Date.now());
      syncView();
      if (!keepScene) setLayoutKey((key) => key + 1);
    },
    [sim, syncView]
  );
  useEffect(() => {
    if (!layout || editing) return;
    // 보관함만 바뀐 배치(예: 홈쇼핑 주문으로 보관함에 가구가 더해짐)는 3D를 다시 짓지 않는다. 보관함 가구는 꺼낼 때 3D를 붙인다
    const current = activeLobbyLayout();
    const storedOnly = sameLobbyLayout({ ...layout, stored: storedItems(current) }, current);
    applyLayout(layout, storedOnly, storedOnly);
  }, [layout, editing, applyLayout]);

  // ---------- 편집 모드 ----------
  const aliveRef = useRef(true);
  useEffect(
    () => () => {
      aliveRef.current = false;
    },
    []
  );
  const startEdit = () => {
    if (editorRef.current) return;
    // 앞 '완료'의 로딩 표시가 남아 있으면 내린다(꾸미기에서 '취소'로 나올 때 남은 표시가 보이지 않게)
    settleRoom();
    // 걷기·'들어가기' 동작을 거두고 선다(편집하는 동안 라이트루프는 숨는다)
    sim.relayout(Date.now());
    syncView();
    setCameraOpen(false);
    editorRef.current = new LobbyEditor(activeLobbyLayout());
    const { viewWidth } = cameraDistance.get();
    const editViewWidth = Math.max(viewWidth, roomFitViewWidth(screenWidth / Math.max(1, screenHeight)));
    cameraDistance.set({ viewWidth, editViewWidth });
    refreshEdit();
  };
  /**
   * 편집 모드에서 나온다. saved가 있으면 그 배치를 적용한다(없으면 그동안 받은 배치를 위 효과가 적용한다).
   * '완료'로 나오면(done) 로딩 표시를 띄우고, 저장한 배치는 3D를 다시 짓지 않고 적용한다.
   */
  const finishEdit = (saved: LobbyLayout | null, done = false) => {
    editorRef.current = null;
    setSaving(false);
    const distance = cameraDistance.get();
    if (distance.editViewWidth !== null) cameraDistance.set({ ...distance, editViewWidth: null });
    refreshEdit();
    if (saved) applyLayout(saved, true);
    if (done) startReturning();
  };
  const cancelEdit = () => {
    if (!editorRef.current || savingRef.current) return;
    finishEdit(null);
  };
  const resetEdit = () => {
    const editor = editorRef.current;
    if (!editor || savingRef.current) return;
    editor.resetToDefault();
    refreshEdit();
  };
  const storeEdit = () => {
    const editor = editorRef.current;
    if (!editor || savingRef.current) return;
    const storable = editor.storable;
    editor.store();
    if (storable) playSfx("furnitureRemove");
    refreshEdit();
  };
  const takeOutEdit = (item: StoredItem) => {
    const editor = editorRef.current;
    if (!editor || savingRef.current) return;
    // 보관함 줄은 열린 채로 둔다(여러 개를 이어서 꺼낼 수 있고, 줄이 열린 채로도 꺼낸 가구를 끌 수 있다)
    const before = editor.layout;
    const notice = editor.takeOut(item.type, item.id);
    if (notice === "red-first") showToast(EDIT_RED_FIRST);
    else if (notice === "no-room") showToast(EDIT_NO_ROOM);
    else if (editor.layout !== before) playSfx("furniturePlace");
    refreshEdit();
  };
  const rotateEdit = () => {
    const editor = editorRef.current;
    if (!editor || savingRef.current) return;
    const handle = editor.handle;
    editor.rotate();
    if (handle) playSfx("furnitureRotate");
    refreshEdit();
  };
  const finishEditWithSave = async () => {
    const editor = editorRef.current;
    if (!editor || savingRef.current) return;
    if (!editor.canFinish) {
      showToast(EDIT_RED_FINISH);
      return;
    }
    if (!editor.changed || !onSaveLayout) {
      finishEdit(null, true);
      return;
    }
    setSaving(true);
    savingRef.current = true;
    try {
      const saved = await onSaveLayout(editor.result);
      if (aliveRef.current) finishEdit(saved, true);
    } catch {
      if (!aliveRef.current) return;
      setSaving(false);
      savingRef.current = false;
      showToast(EDIT_SAVE_FAILED);
    }
  };
  // 홈쇼핑 '바로 놓기': 꾸미기를 열고 산 가구를 보관함에서 꺼낸 채로 시작한다. 배치(layout)는 홈이 같은 렌더에서 먼저 넘겨, 위 효과가 먼저 적용한다
  const placeRequestKey = placeRequest?.key ?? null;
  // 로비가 새로 만들어질 때 이미 있던 요청은 처리하지 않는다(다시 마운트되어 꾸미기가 저절로 열리지 않게)
  const handledPlaceKey = useRef(placeRequestKey);
  const placeNowRef = useRef<(request: { itemId: string; type: string }) => void>(() => undefined);
  placeNowRef.current = (request) => {
    const place = () => {
      startEdit();
      if (editorRef.current) takeOutEdit({ id: request.itemId, type: request.type });
    };
    // 마을·가구점에 있으면 방으로 돌아온 뒤(어두워졌다 밝아진 뒤) 꾸미기를 연다
    if (areaRef.current !== "room") {
      setCartOpen(false);
      travelRef.current("room", place);
    }
    else place();
  };
  useEffect(() => {
    if (placeRequestKey === null || !placeRequest || placeRequestKey === handledPlaceKey.current) return;
    handledPlaceKey.current = placeRequestKey;
    placeNowRef.current({ itemId: placeRequest.itemId, type: placeRequest.type });
    // key가 바뀔 때만 한 번 한다
  }, [placeRequestKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const onEditingChangeRef = useRef(onEditingChange);
  onEditingChangeRef.current = onEditingChange;
  const editingSent = useRef(false);
  useEffect(() => {
    if (editingSent.current === editing) return;
    editingSent.current = editing;
    onEditingChangeRef.current?.(editing);
  }, [editing]);
  return {
    editorRef,
    editView,
    editing,
    storageTitle,
    saving,
    savingRef,
    editLive,
    refreshEdit,
    layoutKey,
    startEdit,
    cancelEdit,
    resetEdit,
    storeEdit,
    takeOutEdit,
    rotateEdit,
    finishEditWithSave
  };
}
