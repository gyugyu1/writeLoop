"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  generateWeeklyLearningReport,
  getLearningReport,
  getWeeklyLearningReport,
  openWeeklyLearningReport
} from "../../lib/api";
import type { LearningReport, WeeklyLearningReport } from "../../lib/types";

export interface LearningReportFailure {
  message: string;
  unauthorized: boolean;
}

export interface WeeklyReportDetail {
  weekStartDate: string;
  report: WeeklyLearningReport | null;
  failure: LearningReportFailure | null;
}

// 서버가 준 안내(ApiError)만 보여 주고, 네트워크 오류 같은 원문은 감춘다.
function toFailure(error: unknown, fallback: string): LearningReportFailure {
  if (error instanceof ApiError) {
    const unauthorized = error.status === 401;
    return { message: unauthorized ? "로그인이 필요해요." : error.message, unauthorized };
  }
  return { message: fallback, unauthorized: false };
}

function applyPublished(current: LearningReport, weekly: WeeklyLearningReport): LearningReport {
  const existing = current.weeklyReports.find((item) => item.weekStartDate === weekly.weekStartDate);
  const summary = {
    weekStartDate: weekly.weekStartDate,
    weekEndDate: weekly.weekEndDate,
    reportVersion: weekly.reportVersion,
    activityCount: weekly.metrics.activities.totalCount,
    opened: weekly.opened
  };
  const isTargetWeek = current.weeklyStatus.weekStartDate === weekly.weekStartDate;

  return {
    ...current,
    weeklyStatus: {
      ...current.weeklyStatus,
      generated: isTargetWeek || current.weeklyStatus.generated,
      opened: isTargetWeek ? weekly.opened : current.weeklyStatus.opened,
      unreadCount: current.weeklyStatus.unreadCount + (!existing && !weekly.opened ? 1 : 0)
    },
    weeklyReports: [summary, ...current.weeklyReports.filter((item) => item !== existing)].sort((left, right) =>
      right.weekStartDate.localeCompare(left.weekStartDate)
    )
  };
}

function applyOpened(current: LearningReport, weekStartDate: string): LearningReport {
  const wasUnread = current.weeklyReports.some((item) => item.weekStartDate === weekStartDate && !item.opened);

  return {
    ...current,
    weeklyStatus: {
      ...current.weeklyStatus,
      opened: current.weeklyStatus.weekStartDate === weekStartDate || current.weeklyStatus.opened,
      unreadCount: Math.max(0, current.weeklyStatus.unreadCount - (wasUnread ? 1 : 0))
    },
    weeklyReports: current.weeklyReports.map((item) =>
      item.weekStartDate === weekStartDate ? { ...item, opened: true } : item
    )
  };
}

export function useLearningReport({ userId, isTabActive }: { userId: number | null; isTabActive: boolean }) {
  const [report, setReport] = useState<LearningReport | null>(null);
  const [loadFailure, setLoadFailure] = useState<LearningReportFailure | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [publishingWeek, setPublishingWeek] = useState<string | null>(null);
  const [publishFailure, setPublishFailure] = useState<(LearningReportFailure & { weekStartDate: string }) | null>(
    null
  );
  const [detail, setDetail] = useState<WeeklyReportDetail | null>(null);
  const loadSequenceRef = useRef(0);
  const detailSequenceRef = useRef(0);
  const publishingRef = useRef(false);
  // 자동 발행은 주마다 한 번만 시도한다. 실패하면 버튼으로 다시 누른다.
  const autoPublishedWeeksRef = useRef(new Set<string>());

  const reload = useCallback(async () => {
    const sequence = ++loadSequenceRef.current;
    setIsLoading(true);
    try {
      const next = await getLearningReport();
      if (sequence === loadSequenceRef.current) {
        setReport(next);
        setLoadFailure(null);
      }
    } catch (error) {
      if (sequence === loadSequenceRef.current) {
        setLoadFailure(toFailure(error, "학습 리포트를 불러오지 못했어요."));
      }
    } finally {
      if (sequence === loadSequenceRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadSequenceRef.current += 1;
    detailSequenceRef.current += 1;
    autoPublishedWeeksRef.current = new Set();
    setReport(null);
    setLoadFailure(null);
    setPublishFailure(null);
    setDetail(null);

    if (userId !== null) {
      void reload();
    }
  }, [userId, reload]);

  const publish = useCallback(
    async (weekStartDate: string) => {
      if (publishingRef.current) {
        return;
      }
      publishingRef.current = true;
      setPublishingWeek(weekStartDate);
      setPublishFailure(null);
      try {
        const weekly = await generateWeeklyLearningReport(weekStartDate);
        setReport((current) => (current ? applyPublished(current, weekly) : current));
      } catch (error) {
        setPublishFailure({ ...toFailure(error, "주간 리포트를 발행하지 못했어요."), weekStartDate });
        // 409는 주가 넘어갔거나 활동 수가 달라진 것이라 상태를 다시 받는다.
        if (error instanceof ApiError && error.status === 409) {
          void reload();
        }
      } finally {
        publishingRef.current = false;
        setPublishingWeek(null);
      }
    },
    [reload]
  );

  useEffect(() => {
    if (!isTabActive || !report) {
      return;
    }
    const { eligible, generated, weekStartDate } = report.weeklyStatus;
    if (!eligible || generated || autoPublishedWeeksRef.current.has(weekStartDate)) {
      return;
    }
    autoPublishedWeeksRef.current.add(weekStartDate);
    void publish(weekStartDate);
  }, [isTabActive, report, publish]);

  const openReport = useCallback(async (weekStartDate: string) => {
    const sequence = ++detailSequenceRef.current;
    setDetail({ weekStartDate, report: null, failure: null });
    let weekly: WeeklyLearningReport;
    try {
      weekly = await getWeeklyLearningReport(weekStartDate);
    } catch (error) {
      if (sequence === detailSequenceRef.current) {
        setDetail({ weekStartDate, report: null, failure: toFailure(error, "주간 리포트를 불러오지 못했어요.") });
      }
      return;
    }
    if (sequence !== detailSequenceRef.current) {
      return;
    }
    setDetail({ weekStartDate, report: weekly, failure: null });

    try {
      if (!weekly.opened) {
        await openWeeklyLearningReport(weekStartDate);
      }
      setReport((current) => (current ? applyOpened(current, weekStartDate) : current));
    } catch {
      // 읽음 처리에 실패해도 내용은 보여 준다. 미읽음 표시가 남아 다음에 다시 시도한다.
    }
  }, []);

  const closeDetail = useCallback(() => {
    detailSequenceRef.current += 1;
    setDetail(null);
  }, []);

  const status = report?.weeklyStatus;
  const hasNotice = Boolean(status && (status.unreadCount > 0 || (status.eligible && !status.generated)));

  return {
    report,
    loadFailure,
    isLoading,
    reload,
    publish,
    isPublishing: Boolean(status && publishingWeek === status.weekStartDate),
    publishFailure: publishFailure && publishFailure.weekStartDate === status?.weekStartDate ? publishFailure : null,
    hasNotice,
    detail,
    openReport,
    closeDetail
  };
}

export type LearningReportState = ReturnType<typeof useLearningReport>;
