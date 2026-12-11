import { useCallback, useEffect, useRef, useState } from "react";
import {
  generateWeeklyLearningReport,
  getLearningReport,
  getWeeklyLearningReport,
  openWeeklyLearningReport
} from "@/lib/api";
import type { LearningReport, WeeklyLearningReport } from "@/lib/types";
import { isCurrentOwner, type SessionStorageOwner } from "@/lib/storage-owner";

type Owned<T> = { owner: SessionStorageOwner; value: T } | null;
type LoadState = { data: LearningReport | null; isLoading: boolean; error: string; needsLogin: boolean };
type PublishState = { isPublishing: boolean; error: string };
type DetailState = { weekStartDate: string; report: WeeklyLearningReport | null; error: string };
type LoadRequest = { owner: SessionStorageOwner; updates: WeeklyLearningReport[] };

const INITIAL_LOAD: LoadState = { data: null, isLoading: true, error: "", needsLogin: false };
const GUEST_LOAD: LoadState = { ...INITIAL_LOAD, isLoading: false, needsLogin: true };

// ApiError의 status. 클래스 비교 대신 값으로 본다.
function errorStatus(error: unknown) {
  return (error as { status?: number } | null)?.status;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

/** 발행·읽음 결과를 목록과 지난주 상태에 바로 반영한다(다시 불러오지 않는다). */
function applyWeeklyReport(data: LearningReport, report: WeeklyLearningReport): LearningReport {
  const known = data.weeklyReports.find((item) => item.weekStartDate === report.weekStartDate);
  const summary = {
    weekStartDate: report.weekStartDate,
    weekEndDate: report.weekEndDate,
    reportVersion: report.reportVersion,
    activityCount: report.metrics.activities.totalCount,
    opened: known?.opened || report.opened
  };
  const weeklyReports = known
    ? data.weeklyReports.map((item) => (item.weekStartDate === report.weekStartDate ? summary : item))
    : [summary, ...data.weeklyReports].sort((left, right) => right.weekStartDate.localeCompare(left.weekStartDate));

  let unreadCount = data.weeklyStatus.unreadCount;
  if (!known && !summary.opened) {
    unreadCount += 1;
  } else if (known && !known.opened && summary.opened) {
    unreadCount = Math.max(0, unreadCount - 1);
  }

  const isLastWeek = data.weeklyStatus.weekStartDate === report.weekStartDate;
  return {
    ...data,
    weeklyReports,
    weeklyStatus: {
      ...data.weeklyStatus,
      unreadCount,
      ...(isLastWeek ? { generated: true, opened: summary.opened, activityCount: summary.activityCount } : {})
    }
  };
}

export function useLearningReport(owner: SessionStorageOwner | null | undefined) {
  const [load, setLoad] = useState<Owned<LoadState>>(null);
  const [publishing, setPublishing] = useState<Owned<PublishState>>(null);
  const [detail, setDetail] = useState<Owned<DetailState>>(null);

  // 세션 소유권과 리포트 요청 중 받은 401을 모두 확인한다.
  const generationRef = useRef(0);
  const loadRequestRef = useRef<LoadRequest | null>(null);
  const detailRequestRef = useRef(0);
  const publishingRef = useRef<SessionStorageOwner | null>(null);
  // 자동 발행은 사용자·주마다 한 번만 시도한다. 실패하면 버튼으로 다시 한다.
  const autoPublishedRef = useRef(new WeakMap<SessionStorageOwner, Set<string>>());

  const current =
    owner === undefined
      ? INITIAL_LOAD
      : owner === null
        ? GUEST_LOAD
        : load?.owner === owner
          ? load.value
          : INITIAL_LOAD;
  const publishState = owner && publishing?.owner === owner ? publishing.value : null;
  const detailState = owner && detail?.owner === owner ? detail.value : null;

  const requireLogin = useCallback((owner: SessionStorageOwner) => {
    generationRef.current += 1;
    loadRequestRef.current = null;
    publishingRef.current = null;
    setPublishing(null);
    setDetail(null);
    setLoad({ owner, value: GUEST_LOAD });
  }, []);

  const reload = useCallback(async () => {
    if (!owner || !isCurrentOwner(owner) || loadRequestRef.current?.owner === owner) {
      return;
    }
    const request: LoadRequest = { owner, updates: [] };
    loadRequestRef.current = request;
    const isCurrent = () => request === loadRequestRef.current && isCurrentOwner(owner);
    const keep = (previous: Owned<LoadState>) =>
      previous?.owner === owner ? previous.value : INITIAL_LOAD;

    setLoad((previous) => ({ owner, value: { ...keep(previous), isLoading: true, error: "" } }));
    try {
      const data = await getLearningReport();
      if (isCurrent()) {
        // 조회 중 확정된 발행·읽음 상태를 늦게 도착한 목록 응답 위에 반영한다.
        const updatedData = request.updates.reduce(applyWeeklyReport, data);
        setLoad({ owner, value: { data: updatedData, isLoading: false, error: "", needsLogin: false } });
        setPublishing((previous) => (previous?.owner === owner && previous.value.error ? null : previous));
      }
    } catch (caughtError) {
      if (!isCurrent()) {
        return;
      }
      if (errorStatus(caughtError) === 401) {
        requireLogin(owner);
        return;
      }
      setLoad((previous) => ({
        owner,
        value: {
          data: keep(previous).data,
          isLoading: false,
          error: errorMessage(caughtError, "학습 리포트를 불러오지 못했어요."),
          needsLogin: false
        }
      }));
    } finally {
      if (loadRequestRef.current === request) loadRequestRef.current = null;
    }
  }, [owner, requireLogin]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const mergeReport = useCallback(
    (report: WeeklyLearningReport) => {
      const request = loadRequestRef.current;
      if (owner && request && request.owner === owner) request.updates.push(report);
      setLoad((previous) =>
        owner && previous?.owner === owner && previous.value.data
          ? { owner: previous.owner, value: { ...previous.value, data: applyWeeklyReport(previous.value.data, report) } }
          : previous
      );
    },
    [owner]
  );

  const publish = useCallback(
    async (weekStartDate: string) => {
      if (!owner || !isCurrentOwner(owner) || publishingRef.current === owner) {
        return;
      }
      const generation = generationRef.current;
      const isCurrent = () => generation === generationRef.current && isCurrentOwner(owner);
      publishingRef.current = owner;
      setPublishing({ owner, value: { isPublishing: true, error: "" } });
      try {
        const report = await generateWeeklyLearningReport(weekStartDate);
        if (isCurrent()) {
          mergeReport(report);
          setPublishing({ owner, value: { isPublishing: false, error: "" } });
        }
      } catch (caughtError) {
        if (!isCurrent()) {
          return;
        }
        const status = errorStatus(caughtError);
        if (status === 401) {
          requireLogin(owner);
          return;
        }
        setPublishing({
          owner,
          value: { isPublishing: false, error: errorMessage(caughtError, "주간 리포트를 발행하지 못했어요.") }
        });
        // 409는 서버의 지난주 상태가 화면과 다르다는 뜻이라(주가 바뀜, 활동 삭제) 다시 불러온다.
        if (status === 409) {
          void reload();
        }
      } finally {
        if (isCurrent()) {
          publishingRef.current = null;
        }
      }
    },
    [mergeReport, owner, reload, requireLogin]
  );

  const status = current.data?.weeklyStatus;
  const publishableWeek = status && status.eligible && !status.generated ? status.weekStartDate : null;

  const autoPublish = useCallback(() => {
    if (!owner || !isCurrentOwner(owner) || !publishableWeek || current.isLoading) return;
    const attempts = autoPublishedRef.current.get(owner) ?? new Set<string>();
    if (attempts.has(publishableWeek)) return;
    attempts.add(publishableWeek);
    autoPublishedRef.current.set(owner, attempts);
    void publish(publishableWeek);
  }, [current.isLoading, owner, publish, publishableWeek]);

  const openDetail = useCallback(
    async (weekStartDate: string) => {
      if (!owner || !isCurrentOwner(owner)) {
        return;
      }
      const generation = generationRef.current;
      const request = detailRequestRef.current + 1;
      detailRequestRef.current = request;
      const isSessionCurrent = () => generation === generationRef.current && isCurrentOwner(owner);
      const isCurrent = () => isSessionCurrent() && request === detailRequestRef.current;
      setDetail({ owner, value: { weekStartDate, report: null, error: "" } });

      let report: WeeklyLearningReport;
      try {
        report = await getWeeklyLearningReport(weekStartDate);
      } catch (caughtError) {
        if (!isCurrent()) {
          return;
        }
        if (errorStatus(caughtError) === 401) {
          requireLogin(owner);
          return;
        }
        const error = errorMessage(caughtError, "주간 리포트를 불러오지 못했어요.");
        setDetail({ owner, value: { weekStartDate, report: null, error } });
        return;
      }
      if (!isCurrent()) {
        return;
      }
      setDetail({ owner, value: { weekStartDate, report, error: "" } });
      mergeReport(report);
      if (report.opened) {
        return;
      }
      try {
        const opened = await openWeeklyLearningReport(weekStartDate);
        // 시트를 이미 닫았어도 읽음은 목록과 알림 점에 반영한다.
        if (isSessionCurrent()) {
          mergeReport(opened);
          if (isCurrent()) setDetail({ owner, value: { weekStartDate, report: opened, error: "" } });
        }
      } catch (caughtError) {
        if (isSessionCurrent() && errorStatus(caughtError) === 401) {
          requireLogin(owner);
        }
        // 그 외 읽음 처리 실패는 미읽음으로 남겨 다음에 열 때 다시 한다.
      }
    },
    [mergeReport, owner, requireLogin]
  );

  const closeDetail = useCallback(() => {
    detailRequestRef.current += 1;
    setDetail(null);
  }, []);

  return {
    autoPublish,
    closeDetail,
    data: current.data,
    detail: detailState,
    error: current.error,
    isLoading: current.isLoading,
    isPublishing: publishState?.isPublishing ?? false,
    needsLogin: current.needsLogin,
    openDetail,
    publish,
    publishError: publishState?.error ?? "",
    reload
  };
}

export type LearningReportState = ReturnType<typeof useLearningReport>;
