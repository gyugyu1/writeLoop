import { useSearchParams } from "react-router-dom";
import { PageHeader, Tabs } from "../../components/ui";
import { DiaryReviews } from "./DiaryReviews";
import { NowReviews } from "./NowReviews";
import { SentenceReviews } from "./SentenceReviews";

type Tab = "sentence" | "diary" | "now";

export function ReviewsPage() {
  const [params, setParams] = useSearchParams();
  const requested = params.get("tab");
  const tab: Tab = requested === "diary" || requested === "now" ? requested : "sentence";

  const change = (next: Tab) => {
    // 탭마다 조건이 달라서 기간만 이어 간다.
    const kept = new URLSearchParams({ tab: next });
    for (const key of ["from", "to"]) {
      const value = params.get(key);
      if (value) kept.set(key, value);
    }
    setParams(kept, { replace: true });
  };

  return (
    <>
      <PageHeader title="피드백 검수 & 이행 여부" description="학습자가 받은 피드백과 다시쓰기 결과를 확인해요." />
      <Tabs
        label="검수 종류"
        value={tab}
        onChange={change}
        options={[
          { value: "sentence", label: "문장 피드백" },
          { value: "diary", label: "영어일기" },
          { value: "now", label: "Now in English" }
        ]}
      />
      {tab === "sentence" ? <SentenceReviews /> : tab === "diary" ? <DiaryReviews /> : <NowReviews />}
    </>
  );
}
