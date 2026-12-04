import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert } from "react-native";
import {
  createAdminPrompt,
  createAdminPromptHint,
  deleteAdminPrompt,
  deleteAdminPromptHint,
  getAdminPromptTopicCatalog,
  getAdminPrompts,
  updateAdminPrompt,
  updateAdminPromptHint
} from "@/lib/api";
import type {
  AdminPrompt,
  AdminPromptHintRequest,
  AdminPromptRequest,
  AdminPromptTopicCatalogEntry,
  PromptCoachProfile
} from "@/lib/types";
import {
  emptyCoachProfile,
  emptyHintForm,
  emptyPromptForm,
  toHintForm,
  toPromptForm
} from "./admin-forms";

export function useAdminPrompts(enabled: boolean) {
  const [topicCatalog, setTopicCatalog] = useState<AdminPromptTopicCatalogEntry[]>([]);
  const [prompts, setPrompts] = useState<AdminPrompt[]>([]);
  const [promptForms, setPromptForms] = useState<Record<string, AdminPromptRequest>>({});
  const [hintForms, setHintForms] = useState<Record<string, AdminPromptHintRequest>>({});
  const [newHintForms, setNewHintForms] = useState<Record<string, AdminPromptHintRequest>>({});
  const [newPromptForm, setNewPromptForm] = useState<AdminPromptRequest>({
    ...emptyPromptForm,
    coachProfile: { ...emptyCoachProfile }
  });

  const [promptError, setPromptError] = useState("");
  const [notice, setNotice] = useState("");
  const [isLoadingPrompts, setIsLoadingPrompts] = useState(false);
  const [expandedPromptIds, setExpandedPromptIds] = useState<Record<string, boolean>>({});
  const [isCreatePromptOpen, setIsCreatePromptOpen] = useState(false);
  const [pendingActionKey, setPendingActionKey] = useState<string | null>(null);

  const isActionPending = useCallback(
    (actionKey: string) => pendingActionKey === actionKey,
    [pendingActionKey]
  );

  const applyPromptState = useCallback((adminPrompts: AdminPrompt[]) => {
    setPrompts(adminPrompts);
    setPromptForms(
      Object.fromEntries(adminPrompts.map((prompt) => [prompt.id, toPromptForm(prompt)]))
    );
    setHintForms(
      Object.fromEntries(
        adminPrompts.flatMap((prompt) =>
          prompt.hints.map((hint) => [hint.id, toHintForm(hint)] as const)
        )
      )
    );
    setNewHintForms(
      Object.fromEntries(
        adminPrompts.map((prompt) => [prompt.id, { ...emptyHintForm } as AdminPromptHintRequest])
      )
    );
    setExpandedPromptIds((current) => {
      const next: Record<string, boolean> = {};
      for (const prompt of adminPrompts) {
        next[prompt.id] = current[prompt.id] ?? false;
      }
      return next;
    });
  }, []);

  const loadPromptManagement = useCallback(async () => {
    try {
      setIsLoadingPrompts(true);
      setPromptError("");
      const [nextPrompts, nextTopicCatalog] = await Promise.all([
        getAdminPrompts(),
        getAdminPromptTopicCatalog()
      ]);
      setTopicCatalog(nextTopicCatalog);
      applyPromptState(nextPrompts);
    } catch (caughtError) {
      setPromptError(
        caughtError instanceof Error ? caughtError.message : "관리자 질문 데이터를 불러오지 못했어요."
      );
    } finally {
      setIsLoadingPrompts(false);
    }
  }, [applyPromptState]);

  const refreshPrompts = useCallback(
    async (successMessage?: string) => {
      await loadPromptManagement();
      if (successMessage) {
        setNotice(successMessage);
      }
    },
    [loadPromptManagement]
  );

  useEffect(() => {
    if (!enabled) {
      return;
    }

    void loadPromptManagement();
  }, [enabled, loadPromptManagement]);

  const activePromptCount = useMemo(
    () => prompts.filter((prompt) => prompt.active).length,
    [prompts]
  );
  const totalHintCount = useMemo(
    () => prompts.reduce((sum, prompt) => sum + prompt.hints.length, 0),
    [prompts]
  );
  const promptsByDifficulty = useMemo(
    () => ({
      I: prompts.filter((prompt) => prompt.difficulty === "I").length,
      A: prompts.filter((prompt) => prompt.difficulty === "A").length,
      B: prompts.filter((prompt) => prompt.difficulty === "B").length,
      C: prompts.filter((prompt) => prompt.difficulty === "C").length
    }),
    [prompts]
  );
  const sortedPrompts = useMemo(
    () =>
      [...prompts].sort((left, right) => {
        if (left.active !== right.active) {
          return left.active ? -1 : 1;
        }

        if (left.displayOrder !== right.displayOrder) {
          return left.displayOrder - right.displayOrder;
        }

        return left.questionEn.localeCompare(right.questionEn);
      }),
    [prompts]
  );

  function updatePromptForm(
    promptId: string,
    updater: (current: AdminPromptRequest) => AdminPromptRequest
  ) {
    setPromptForms((current) => ({
      ...current,
      [promptId]: updater(current[promptId] ?? { ...emptyPromptForm, coachProfile: { ...emptyCoachProfile } })
    }));
  }

  function updatePromptCoachProfile(
    promptId: string,
    updater: (current: PromptCoachProfile) => PromptCoachProfile
  ) {
    updatePromptForm(promptId, (current) => ({
      ...current,
      coachProfile: updater(current.coachProfile ?? { ...emptyCoachProfile })
    }));
  }

  function updateHintForm(
    hintId: string,
    updater: (current: AdminPromptHintRequest) => AdminPromptHintRequest
  ) {
    setHintForms((current) => ({
      ...current,
      [hintId]: updater(current[hintId] ?? { ...emptyHintForm })
    }));
  }

  function updateNewHintForm(
    promptId: string,
    updater: (current: AdminPromptHintRequest) => AdminPromptHintRequest
  ) {
    setNewHintForms((current) => ({
      ...current,
      [promptId]: updater(current[promptId] ?? { ...emptyHintForm })
    }));
  }

  function resetNewPromptForm() {
    setNewPromptForm({
      ...emptyPromptForm,
      coachProfile: { ...emptyCoachProfile }
    });
  }

  async function handleCreatePrompt() {
    try {
      setPendingActionKey("create-prompt");
      setPromptError("");
      setNotice("");
      await createAdminPrompt(newPromptForm);
      resetNewPromptForm();
      setIsCreatePromptOpen(false);
      await refreshPrompts("새 질문을 추가했어요.");
    } catch (caughtError) {
      setPromptError(
        caughtError instanceof Error ? caughtError.message : "질문을 추가하지 못했어요."
      );
    } finally {
      setPendingActionKey(null);
    }
  }

  async function handleSavePrompt(promptId: string) {
    try {
      setPendingActionKey(`save-prompt:${promptId}`);
      setPromptError("");
      setNotice("");
      await updateAdminPrompt(promptId, promptForms[promptId]);
      await refreshPrompts("질문을 저장했어요.");
    } catch (caughtError) {
      setPromptError(
        caughtError instanceof Error ? caughtError.message : "질문을 저장하지 못했어요."
      );
    } finally {
      setPendingActionKey(null);
    }
  }

  function handleDeactivatePrompt(promptId: string) {
    Alert.alert("질문 비활성화", "이 질문과 연결된 힌트를 비활성화할까요?", [
      { text: "취소", style: "cancel" },
      {
        text: "비활성화",
        style: "destructive",
        onPress: () => {
          void (async () => {
            try {
              setPendingActionKey(`delete-prompt:${promptId}`);
              setPromptError("");
              setNotice("");
              await deleteAdminPrompt(promptId);
              await refreshPrompts("질문을 비활성화했어요.");
            } catch (caughtError) {
              setPromptError(
                caughtError instanceof Error
                  ? caughtError.message
                  : "질문을 비활성화하지 못했어요."
              );
            } finally {
              setPendingActionKey(null);
            }
          })();
        }
      }
    ]);
  }

  async function handleCreateHint(promptId: string) {
    try {
      setPendingActionKey(`create-hint:${promptId}`);
      setPromptError("");
      setNotice("");
      await createAdminPromptHint(promptId, newHintForms[promptId] ?? { ...emptyHintForm });
      await refreshPrompts("힌트를 추가했어요.");
      setExpandedPromptIds((current) => ({
        ...current,
        [promptId]: true
      }));
    } catch (caughtError) {
      setPromptError(
        caughtError instanceof Error ? caughtError.message : "힌트를 추가하지 못했어요."
      );
    } finally {
      setPendingActionKey(null);
    }
  }

  async function handleSaveHint(promptId: string, hintId: string) {
    try {
      setPendingActionKey(`save-hint:${hintId}`);
      setPromptError("");
      setNotice("");
      await updateAdminPromptHint(promptId, hintId, hintForms[hintId]);
      await refreshPrompts("힌트를 저장했어요.");
      setExpandedPromptIds((current) => ({
        ...current,
        [promptId]: true
      }));
    } catch (caughtError) {
      setPromptError(
        caughtError instanceof Error ? caughtError.message : "힌트를 저장하지 못했어요."
      );
    } finally {
      setPendingActionKey(null);
    }
  }

  function handleDeactivateHint(promptId: string, hintId: string) {
    Alert.alert("힌트 비활성화", "이 힌트를 비활성화할까요?", [
      { text: "취소", style: "cancel" },
      {
        text: "비활성화",
        style: "destructive",
        onPress: () => {
          void (async () => {
            try {
              setPendingActionKey(`delete-hint:${hintId}`);
              setPromptError("");
              setNotice("");
              await deleteAdminPromptHint(promptId, hintId);
              await refreshPrompts("힌트를 비활성화했어요.");
              setExpandedPromptIds((current) => ({
                ...current,
                [promptId]: true
              }));
            } catch (caughtError) {
              setPromptError(
                caughtError instanceof Error
                  ? caughtError.message
                  : "힌트를 비활성화하지 못했어요."
              );
            } finally {
              setPendingActionKey(null);
            }
          })();
        }
      }
    ]);
  }

  return {
    topicCatalog,
    prompts,
    promptForms,
    hintForms,
    newHintForms,
    newPromptForm,
    setNewPromptForm,
    promptError,
    notice,
    isLoadingPrompts,
    expandedPromptIds,
    setExpandedPromptIds,
    isCreatePromptOpen,
    setIsCreatePromptOpen,
    isActionPending,
    loadPromptManagement,
    activePromptCount,
    totalHintCount,
    promptsByDifficulty,
    sortedPrompts,
    updatePromptForm,
    updatePromptCoachProfile,
    updateHintForm,
    updateNewHintForm,
    resetNewPromptForm,
    handleCreatePrompt,
    handleSavePrompt,
    handleDeactivatePrompt,
    handleCreateHint,
    handleSaveHint,
    handleDeactivateHint
  };
}

export type AdminPromptsController = ReturnType<typeof useAdminPrompts>;
