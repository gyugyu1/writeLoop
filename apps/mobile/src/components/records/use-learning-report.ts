import { useCallback, useEffect, useRef, useState } from "react";
import {
  generateWeeklyLearningReport,
  getLearningReport,
  getWeeklyLearningReport,
  openWeeklyLearningReport
} from "@/lib/api";
import type { LearningReport, WeeklyLearningReport } from "@/lib/types";

// 기록 > 리포트 탭의 상태: 실시간 리포트 불러오기(알림 점에도 쓰여 탭을 열기 전에 불러온다), 지난주 주간 리포트 자동·수동 발행,
// 발행본 상세 열기와 읽음 처리. 모든 상태에는 주인(userId)을 붙여, 계정이 바뀌면 앞 사람의 값과 늦게 온 응답을 버린다.

type Owned<T> = { owner: number | string; value: T } | null;
type LoadState = { data: LearningReport | null; isLoading: boolean; error: string; needsLogin: boolean };
type PublishState = { isPublishing: boolean; error: string };
type DetailState = { weekStartDate: string; report: WeeklyLearningReport | null; error: string };

const INITIAL_LOAD: LoadState = { data: null, isLoading: true, error: "", needsLogin: false };

// ApiError의 status. 클래스 비교 대신 값으로 본다.
function errorStatus(error: unknown) {
  return (error as { status?: number } | null)?.status;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

/** 발행·읽음 결과를 목록과 지난주 상태에 바로 반영한다(다시 불러오지 않는다). */
export function applyWeeklyReport(data: LearningReport, report: WeeklyLearningReport): LearningReport {
  const known = data.weeklyReports.find((item) => item.weekStartDate === report.weekStartDate);
  const summary = {
    weekStartDate: report.weekStartDate,
    weekEndDate: report.weekEndDate,
    reportVersion: report.reportVersion,
    activityCount: report.metrics.activities.totalCount,
    opened: report.opened
  };
  const weeklyReports = known
    ? data.weeklyReports.map((item) => (item.weekStartDate === report.weekStartDate ? summary : item))
    : [summary, ...data.weeklyReports].sort((left, right) => right.weekStartDate.localeCompare(left.weekStartDate));

  let unreadCount = data.weeklyStatus.unreadCount;
  if (!known && !report.opened) {
    unreadCount += 1;
  } else if (known && !known.opened && report.opened) {
    unreadCount = Math.max(0, unreadCount - 1);
  }

  const isLastWeek = data.weeklyStatus.weekStartDate === report.weekStartDate;
  return {
    ...data,
    weeklyReports,
    weeklyStatus: {
      ...data.weeklyStatus,
      unreadCount,
      ...(isLastWeek ? { generated: true, opened: report.opened, activityCount: summary.activityCount } : {})
    }
  };
}

export function useLearningReport(userId: number | string | null, isReportTabActive: boolean) {
  const [load, setLoad] = useState<Owned<LoadState>>(null);
  const [publishing, setPublishing] = useState<Owned<PublishState>>(null);
  const [detail, setDetail] = useState<Owned<DetailState>>(null);

  // 계정이 바뀌거나 인증이 만료되면 값을 늘려 이전 세션의 응답을 버린다.
  const generationRef = useRef(0);
  const userIdRef = useRef(userId);
  const loadRequestRef = useRef(0);
  const detailRequestRef = useRef(0);
  const publishingRef = useRef(false);
  // 자동 발행은 사용자·주마다 한 번만 시도한다. 실패하면 버튼으로 다시 한다.
  const autoPublishedRef = useRef(new Set<string>());

  const current = load && load.owner === userId ? load.value : INITIAL_LOAD;
  const publishState = publishing && publishing.owner === userId ? publishing.value : null;
  const detailState = detail && detail.owner === userId ? detail.value : null;

  const requireLogin = useCallback((owner: number | string) => {
    generationRef.current += 1;
    publishingRef.current = false;
    setPublishing(null);
    setDetail(null);
    setLoad({ owner, value: { data: null, isLoading: false, error: "", needsLogin: true } });
  }, []);

  const reload = useCallback(async () => {
    if (userId === null) {
      return;
    }
    const generation = generationRef.current;
    const request = loadRequestRef.current + 1;
    loadRequestRef.current = request;
    const isCurrent = () => generation === generationRef.current && request === loadRequestRef.current;
    const keep = (previous: Owned<LoadState>) =>
      previous && previous.owner === userId ? previous.value : INITIAL_LOAD;

    setLoad((previous) => ({ owner: userId, value: { ...keep(previous), isLoading: true, error: "" } }));
    try {
      const data = await getLearningReport();
      if (isCurrent()) {
        setLoad({ owner: userId, value: { data, isLoading: false, error: "", needsLogin: false } });
        setPublishing((previous) => (previous?.owner === userId && previous.value.error ? null : previous));
      }
    } catch (caughtError) {
      if (!isCurrent()) {
        return;
      }
      if (errorStatus(caughtError) === 401) {
        requireLogin(userId);
        return;
      }
      setLoad((previous) => ({
        owner: userId,
        value: {
          data: keep(previous).data,
          isLoading: false,
          error: errorMessage(caughtError, "학습 리포트를 불러오지 못했어요."),
          needsLogin: false
        }
      }));
    }
  }, [requireLogin, userId]);

  useEffect(() => {
    if (userIdRef.current !== userId) {
      userIdRef.current = userId;
      generationRef.current += 1;
      publishingRef.current = false;
    }
    void reload();
  }, [reload, userId]);

  const mergeReport = useCallback(
    (report: WeeklyLearningReport) => {
      setLoad((previous) =>
        previous && previous.owner === userId && previous.value.data
          ? { owner: previous.owner, value: { ...previous.value, data: applyWeeklyReport(previous.value.data, report) } }
          : previous
      );
    },
    [userId]
  );

  const publish = useCallback(
    async (weekStartDate: string) => {
      if (userId === null || publishingRef.current) {
        return;
      }
      const generation = generationRef.current;
      const isCurrent = () => generation === generationRef.current;
      publishingRef.current = true;
      setPublishing({ owner: userId, value: { isPublishing: true, error: "" } });
      try {
        const report = await generateWeeklyLearningReport(weekStartDate);
        if (isCurrent()) {
          mergeReport(report);
          setPublishing({ owner: userId, value: { isPublishing: false, error: "" } });
        }
      } catch (caughtError) {
        if (!isCurrent()) {
          return;
        }
        const status = errorStatus(caughtError);
        if (status === 401) {
          requireLogin(userId);
          return;
        }
        setPublishing({
          owner: userId,
          value: { isPublishing: false, error: errorMessage(caughtError, "주간 리포트를 발행하지 못했어요.") }
        });
        // 409는 서버의 지난주 상태가 화면과 다르다는 뜻이라(주가 바뀜, 활동 삭제) 다시 불러온다.
        if (status === 409) {
          void reload();
        }
      } finally {
        if (isCurrent()) {
          publishingRef.current = false;
        }
      }
    },
    [mergeReport, reload, requireLogin, userId]
  );

  const status = current.data?.weeklyStatus;
  const publishableWeek = status && status.eligible && !status.generated ? status.weekStartDate : null;

  useEffect(() => {
    if (!isReportTabActive || userId === null || !publishableWeek) {
      return;
    }
    const key = `${userId}:${publishableWeek}`;
    if (autoPublishedRef.current.has(key)) {
      return;
    }
    autoPublishedRef.current.add(key);
    void publish(publishableWeek);
  }, [isReportTabActive, publish, publishableWeek, userId]);

  const openDetail = useCallback(
    async (weekStartDate: string) => {
      if (userId === null) {
        return;
      }
      const generation = generationRef.current;
      const request = detailRequestRef.current + 1;
      detailRequestRef.current = request;
      const isCurrent = () => generation === generationRef.current && request === detailRequestRef.current;
      setDetail({ owner: userId, value: { weekStartDate, report: null, error: "" } });

      let report: WeeklyLearningReport;
      try {
        report = await getWeeklyLearningReport(weekStartDate);
      } catch (caughtError) {
        if (!isCurrent()) {
          return;
        }
        if (errorStatus(caughtError) === 401) {
          requireLogin(userId);
          return;
        }
        const error = errorMessage(caughtError, "주간 리포트를 불러오지 못했어요.");
        setDetail({ owner: userId, value: { weekStartDate, report: null, error } });
        return;
      }
      if (!isCurrent()) {
        return;
      }
      setDetail({ owner: userId, value: { weekStartDate, report, error: "" } });
      if (report.opened) {
        mergeReport(report);
        return;
      }
      try {
        const opened = await openWeeklyLearningReport(weekStartDate);
        // 시트를 이미 닫았어도 읽음은 목록과 알림 점에 반영한다.
        if (generation === generationRef.current) {
          mergeReport(opened);
        }
      } catch (caughtError) {
        if (generation === generationRef.current && errorStatus(caughtError) === 401) {
          requireLogin(userId);
        }
        // 그 외 읽음 처리 실패는 미읽음으로 남겨 다음에 열 때 다시 한다.
      }
    },
    [mergeReport, requireLogin, userId]
  );

  const closeDetail = useCallback(() => {
    detailRequestRef.current += 1;
    setDetail(null);
  }, []);

  return {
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
