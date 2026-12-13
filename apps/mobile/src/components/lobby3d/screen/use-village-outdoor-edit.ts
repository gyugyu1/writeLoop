import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { playSfx } from "@/lib/audio/sfx";
import type { LobbySim } from "@/lib/lobby3d/engine";
import type { OutdoorPropId } from "@/lib/lobby3d/outdoor-prop-catalog";
import { villageSceneOf, withVillagePlayerProps, type VillageData } from "@/lib/lobby3d/village";
import { VillageOutdoorEditor } from "@/lib/lobby3d/village-outdoor-edit";
import {
  loadVillageOutdoorProps,
  saveVillageOutdoorProps,
  villageOutdoorOwnerNow,
  type PlayerOutdoorProp
} from "@/lib/lobby3d/village-outdoor-storage";
import { activeStorageOwnerScopeNow, getActiveStorageOwnerScope } from "@/lib/storage-owner";
import type { VillageOutdoorPreview } from "@/components/lobby3d/canvas/types";
import {
  OUTDOOR_EDIT_INVALID,
  OUTDOOR_EDIT_LIMIT,
  OUTDOOR_EDIT_RED_FINISH,
  OUTDOOR_EDIT_RED_FIRST
} from "./constants";

export interface OutdoorEditView {
  count: number;
  limit: number;
  selectedId: string | null;
  selectedPart: OutdoorPropId | null;
  selectedValid: boolean;
  canFinish: boolean;
  committed: readonly PlayerOutdoorProp[];
  preview: VillageOutdoorPreview | null;
}

function samePropsList(a: readonly PlayerOutdoorProp[], b: readonly PlayerOutdoorProp[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const p = a[i], q = b[i];
    if (p.id !== q.id || p.part !== q.part || p.x !== q.x || p.z !== q.z || p.rotationY !== q.rotationY) return false;
  }
  return true;
}

function previewOf(editor: VillageOutdoorEditor, data: VillageData): VillageOutdoorPreview | null {
  const sel = editor.selection;
  if (!sel) return null;
  const { prop, valid } = sel;
  return {
    part: prop.part,
    x: prop.x,
    y: data.getTerrainHeight(prop.x, prop.z),
    z: prop.z,
    rotationY: prop.rotationY,
    valid
  };
}

async function resolveOutdoorOwner(): Promise<string> {
  const sync = activeStorageOwnerScopeNow();
  if (sync) return sync;
  try {
    return await getActiveStorageOwnerScope();
  } catch {
    return villageOutdoorOwnerNow();
  }
}

export function useVillageOutdoorEdit({
  baseVillageData,
  villageLayoutKey,
  signedIn,
  sim,
  syncView,
  setCameraOpen,
  showToast
}: {
  baseVillageData: VillageData;
  villageLayoutKey?: string;
  signedIn: boolean;
  sim: LobbySim;
  syncView: () => void;
  setCameraOpen: (open: boolean) => void;
  showToast: (message: string) => void;
}) {
  const baseScene = villageSceneOf(baseVillageData);
  const [savedProps, setSavedProps] = useState<PlayerOutdoorProp[]>([]);
  const ownerRef = useRef<string>(villageOutdoorOwnerNow());
  const outdoorEditorRef = useRef<VillageOutdoorEditor | null>(null);
  const [outdoorView, setOutdoorView] = useState<OutdoorEditView | null>(null);
  const outdoorPreviewLive = useRef<VillageOutdoorPreview | null>(null);
  const committedRef = useRef<readonly PlayerOutdoorProp[]>([]);

  // 주인(계정·게스트)별 기기 저장소에서 야외 소품을 불러온다
  useEffect(() => {
    let alive = true;
    void resolveOutdoorOwner().then(async (owner) => {
      if (!alive) return;
      ownerRef.current = owner;
      const loaded = await loadVillageOutdoorProps(owner);
      if (!alive) return;
      setSavedProps((prev) => (samePropsList(prev, loaded) ? prev : loaded));
    });
    return () => {
      alive = false;
    };
  }, [signedIn, villageLayoutKey]);

  // 기본 마을 데이터가 바뀌면 열려 있는 편집기에도 새 장면을 연결한다
  useEffect(() => {
    outdoorEditorRef.current?.setData(baseScene);
  }, [baseScene]);

  const effectiveProps = outdoorView ? outdoorView.committed : savedProps;
  const activeVillageData = useMemo(
    () => withVillagePlayerProps(baseVillageData, effectiveProps),
    [baseVillageData, effectiveProps]
  );

  const refreshOutdoor = useCallback(() => {
    const editor = outdoorEditorRef.current;
    if (!editor) {
      outdoorPreviewLive.current = null;
      committedRef.current = [];
      setOutdoorView(null);
      return;
    }
    const nextCommitted = editor.committed;
    if (!samePropsList(committedRef.current, nextCommitted)) {
      committedRef.current = nextCommitted;
    }
    const preview = previewOf(editor, baseScene);
    outdoorPreviewLive.current = preview;
    const sel = editor.selection;
    setOutdoorView({
      count: editor.count,
      limit: editor.limit,
      selectedId: editor.selectedId,
      selectedPart: sel?.prop.part ?? null,
      selectedValid: sel?.valid ?? true,
      canFinish: editor.canFinish,
      committed: committedRef.current,
      preview
    });
  }, [baseScene]);

  const startOutdoorEdit = useCallback(() => {
    if (outdoorEditorRef.current) return;
    sim.pointerCancel();
    sim.cancelScene();
    syncView();
    setCameraOpen(false);
    committedRef.current = savedProps;
    outdoorEditorRef.current = new VillageOutdoorEditor(baseScene, savedProps);
    refreshOutdoor();
  }, [baseScene, savedProps, sim, syncView, setCameraOpen, refreshOutdoor]);

  const cancelOutdoorEdit = useCallback(() => {
    if (!outdoorEditorRef.current) return;
    outdoorEditorRef.current = null;
    outdoorPreviewLive.current = null;
    committedRef.current = [];
    setCameraOpen(false);
    setOutdoorView(null);
  }, [setCameraOpen]);

  const finishOutdoorEdit = useCallback(() => {
    const editor = outdoorEditorRef.current;
    if (!editor) return;
    if (!editor.canFinish) {
      showToast(OUTDOOR_EDIT_RED_FINISH);
      return;
    }
    const next = [...editor.props];
    const owner = activeStorageOwnerScopeNow() ?? ownerRef.current;
    ownerRef.current = owner;
    setSavedProps(next);
    void saveVillageOutdoorProps(owner, next);
    playSfx("furniturePlace");
    outdoorEditorRef.current = null;
    outdoorPreviewLive.current = null;
    committedRef.current = [];
    setCameraOpen(false);
    setOutdoorView(null);
  }, [setCameraOpen, showToast]);

  const takeOutOutdoor = useCallback((part: OutdoorPropId) => {
    const editor = outdoorEditorRef.current;
    if (!editor) return;
    const anchorX = sim.x + Math.sin(sim.heading) * 1.8;
    const anchorZ = sim.z + Math.cos(sim.heading) * 1.8;
    const notice = editor.takeOut(part, anchorX, anchorZ);
    if (notice === "red-first") {
      showToast(OUTDOOR_EDIT_RED_FIRST);
      return;
    }
    if (notice === "limit") {
      showToast(OUTDOOR_EDIT_LIMIT);
      return;
    }
    if (notice === "invalid") {
      showToast(OUTDOOR_EDIT_INVALID);
      return;
    }
    sim.pointerCancel();
    playSfx("furniturePlace");
    refreshOutdoor();
  }, [sim, showToast, refreshOutdoor]);

  const confirmOutdoor = useCallback(() => {
    const editor = outdoorEditorRef.current;
    if (!editor || !editor.selectedId) return;
    const notice = editor.confirmSelected();
    if (notice === "invalid") {
      showToast(OUTDOOR_EDIT_INVALID);
      return;
    }
    playSfx("furniturePlace");
    refreshOutdoor();
  }, [showToast, refreshOutdoor]);

  const rotateOutdoor = useCallback(() => {
    const editor = outdoorEditorRef.current;
    if (!editor || !editor.selectedId) return;
    editor.rotateSelected();
    playSfx("furnitureRotate");
    refreshOutdoor();
  }, [refreshOutdoor]);

  const removeOutdoor = useCallback(() => {
    const editor = outdoorEditorRef.current;
    if (!editor || !editor.selectedId) return;
    if (editor.removeSelected()) {
      playSfx("furnitureRemove");
      refreshOutdoor();
    }
  }, [refreshOutdoor]);

  const moveOutdoor = useCallback((x: number, z: number) => {
    const editor = outdoorEditorRef.current;
    if (!editor || !editor.selectedId) return;
    const before = editor.version;
    editor.moveSelected(x, z);
    if (editor.version !== before) refreshOutdoor();
  }, [refreshOutdoor]);

  const selectOutdoorAt = useCallback((x: number, z: number): boolean => {
    const editor = outdoorEditorRef.current;
    if (!editor) return false;
    const result = editor.selectAt(x, z);
    if (result.notice === "red-first") {
      showToast(OUTDOOR_EDIT_RED_FIRST);
      return true;
    }
    if (result.id) {
      sim.pointerCancel();
      refreshOutdoor();
      return true;
    }
    return false;
  }, [sim, showToast, refreshOutdoor]);

  return {
    outdoorEditorRef,
    outdoorView,
    outdoorEditing: outdoorView !== null,
    outdoorPreviewLive,
    activeVillageData,
    savedProps,
    startOutdoorEdit,
    cancelOutdoorEdit,
    finishOutdoorEdit,
    takeOutOutdoor,
    confirmOutdoor,
    rotateOutdoor,
    removeOutdoor,
    moveOutdoor,
    selectOutdoorAt
  };
}
