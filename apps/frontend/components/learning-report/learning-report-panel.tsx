"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import type { LearningReport } from "../../lib/types";
import pageStyles from "../auth-page.module.css";
import {
  ActivityList,
  formatWeekRange,
  GroupTrendList,
  ImprovementList,
  RewriteSummary,
  WeaknessList
} from "./learning-report-sections";
import styles from "./learning-report.module.css";
import type { LearningReportState, WeeklyReportDetail } from "./use-learning-report";

function LoginRequired() {
  const router = useRouter();

  return (
    <div className={pageStyles.writingPanelEmpty}>
      <p>로그인이 필요해요. 다시 로그인하면 학습 리포트를 볼 수 있어요.</p>
      <button type="button" className={pageStyles.primaryButton} onClick={() => router.push("/login")}>
        로그인
      </button>
    </div>
  );
}

function WeeklyPublishStatus({ state, report }: { state: LearningReportState; report: LearningReport }) {
  const status = report.weeklyStatus;

  if (status.generated) {
    return null;
  }

  if (!status.eligible) {
    return (
      <p className={styles.callout}>
        {`지난주 활동을 ${status.requiredCount}건 이상 남기면 주간 리포트가 발행돼요 (현재 ${status.activityCount}/${status.requiredCount}건)`}
      </p>
    );
  }

  if (state.isPublishing) {
    return (
      <p className={styles.callout} role="status">
        지난주 리포트를 발행하고 있어요.
      </p>
    );
  }

  return (
    <div className={styles.callout}>
      {state.publishFailure ? (
        <p className={pageStyles.error} role="alert">
          {state.publishFailure.message}
        </p>
      ) : null}
      <button
        type="button"
        className={pageStyles.primaryButton}
        onClick={() => void state.publish(status.weekStartDate)}
      >
        지난주 리포트 발행하기
      </button>
    </div>
  );
}

function WeeklyDetailModal({
  detail,
  onClose,
  onRetry
}: {
  detail: WeeklyReportDetail;
  onClose: () => void;
  onRetry: (weekStartDate: string) => Promise<void>;
}) {
  const router = useRouter();
  const { report: weekly, failure, weekStartDate } = detail;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className={pageStyles.writingSessionModalOverlay}
      role="dialog"
      aria-modal="true"
      aria-label="주간 리포트 상세"
      onClick={onClose}
    >
      <div className={pageStyles.writingSessionModalDialog} onClick={(event) => event.stopPropagation()}>
        <div className={pageStyles.writingSessionModalHeader}>
          <div className={pageStyles.writingSessionModalTitleBlock}>
            <span>주간 리포트</span>
            <h2>
              {weekly
                ? formatWeekRange(weekly.weekStartDate, weekly.weekEndDate)
                : "주간 리포트"}
            </h2>
          </div>
          <button type="button" className={pageStyles.writingSessionModalCloseButton} onClick={onClose}>
            닫기
          </button>
        </div>

        {failure ? (
          <div className={pageStyles.writingPanelEmpty}>
            <p className={pageStyles.error} role="alert">
              {failure.message}
            </p>
            <button
              type="button"
              className={pageStyles.primaryButton}
              onClick={failure.unauthorized ? () => router.push("/login") : () => void onRetry(weekStartDate)}
            >
              {failure.unauthorized ? "로그인" : "다시 시도"}
            </button>
          </div>
        ) : !weekly ? (
          <p className={styles.muted} role="status">
            리포트를 불러오고 있어요.
          </p>
        ) : (
          <div className={pageStyles.writingSessionModalContent}>
            <section className={styles.card}>
              <h3>{`이 주의 활동 ${weekly.metrics.activities.totalCount}건`}</h3>
              <ActivityList activities={weekly.metrics.activities} />
            </section>
            <section className={styles.card}>
              <h3>4가지 영역의 오류율</h3>
              <GroupTrendList trends={weekly.metrics.groupTrends} />
            </section>
            <section className={styles.card}>
              <h3>자주 틀린 습관 TOP 3</h3>
              <WeaknessList weaknesses={weekly.metrics.weaknesses} />
            </section>
            <section className={styles.card}>
              <h3>이번 주 나아진 습관</h3>
              <ImprovementList improvements={weekly.metrics.improvements} />
            </section>
            <section className={styles.card}>
              <h3>다시 쓰기 해결</h3>
              <RewriteSummary stats={weekly.metrics.rewriteStats} />
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

function AnalysisSection({ report }: { report: LearningReport }) {
  const { summary } = report;

  if (!summary.analysisUnlocked) {
    const done = Math.min(summary.recent28dDraftCount, summary.requiredDraftCount);

    return (
      <section className={styles.card}>
        <h3>나만의 약점 분석</h3>
        <p className={styles.lockedMessage}>
          {`앞으로 ${summary.draftsNeededForAnalysis}편 더 쓰면 나만의 약점 분석이 열려요`}
        </p>
        <div
          className={styles.progressTrack}
          role="progressbar"
          aria-label="약점 분석까지 모은 글"
          aria-valuemin={0}
          aria-valuemax={summary.requiredDraftCount}
          aria-valuenow={done}
        >
          <span style={{ width: `${(done / Math.max(1, summary.requiredDraftCount)) * 100}%` }} />
        </div>
        <p className={styles.muted}>{`최근 28일 첫 답변 ${done}/${summary.requiredDraftCount}편`}</p>
      </section>
    );
  }

  return (
    <>
      <section className={styles.card}>
        <h3>나만의 약점 분석</h3>
        <p className={styles.muted}>최근 4주의 첫 답변에서 영역별 오류율이 어떻게 달라졌는지 보여 줘요.</p>
        <GroupTrendList trends={report.groupTrends} />
      </section>
      <section className={styles.card}>
        <h3>자주 틀리는 습관 TOP 5</h3>
        <WeaknessList weaknesses={report.weaknesses} />
      </section>
      <section className={styles.card}>
        <h3>최근 나아진 습관</h3>
        <ImprovementList improvements={report.improvements} />
      </section>
      <section className={styles.card}>
        <h3>다시 쓰기 해결</h3>
        <p className={styles.muted}>최근 28일 기준이에요.</p>
        <RewriteSummary stats={report.rewriteStats} />
      </section>
    </>
  );
}

export function LearningReportPanel({ state }: { state: LearningReportState }) {
  const { report, loadFailure } = state;

  function renderBody() {
    if (loadFailure?.unauthorized || state.publishFailure?.unauthorized) {
      return <LoginRequired />;
    }

    if (!report) {
      if (loadFailure && !state.isLoading) {
        return (
          <div className={pageStyles.writingPanelEmpty}>
            <p role="alert">{loadFailure.message}</p>
            <button type="button" className={pageStyles.primaryButton} onClick={() => void state.reload()}>
              다시 시도
            </button>
          </div>
        );
      }

      return (
        <div className={pageStyles.writingPanelEmpty}>
          <p role="status">학습 리포트를 불러오고 있어요.</p>
        </div>
      );
    }

    return (
      <div className={styles.stack}>
        <section className={styles.card}>
          <h3>주간 리포트</h3>
          <WeeklyPublishStatus state={state} report={report} />
          {report.weeklyReports.length === 0 ? (
            <p className={styles.muted}>아직 발행된 주간 리포트가 없어요.</p>
          ) : (
            <ul className={styles.archive}>
              {report.weeklyReports.map((weekly) => (
                <li key={weekly.weekStartDate}>
                  <button type="button" onClick={() => void state.openReport(weekly.weekStartDate)}>
                    <strong>{formatWeekRange(weekly.weekStartDate, weekly.weekEndDate)}</strong>
                    <span className={styles.muted}>{`활동 ${weekly.activityCount}건`}</span>
                    {weekly.opened ? null : <span className={styles.unreadBadge}>새 리포트</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={styles.card}>
          <h3>{`이번 주 활동 ${report.summary.currentWeekActivities.totalCount}건`}</h3>
          <ActivityList activities={report.summary.currentWeekActivities} />
        </section>

        <AnalysisSection report={report} />
      </div>
    );
  }

  return (
    <section className={pageStyles.writingHistoryBoard}>
      <div className={pageStyles.writingPanelHeader}>
        <div>
          <h2>학습 리포트</h2>
          <p>내가 쓴 글을 바탕으로 정리한 성장 기록이에요.</p>
        </div>
      </div>
      {renderBody()}
      {state.detail ? (
        <WeeklyDetailModal detail={state.detail} onClose={state.closeDetail} onRetry={state.openReport} />
      ) : null}
    </section>
  );
}
