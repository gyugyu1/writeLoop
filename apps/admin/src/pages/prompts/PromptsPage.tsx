import { useSearchParams } from "react-router-dom";
import { PageHeader, Tabs } from "../../components/ui";
import { PromptEditor } from "./PromptEditor";
import { RecommendationMetrics } from "./RecommendationMetrics";

export function PromptsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "metrics" ? "metrics" : "edit";

  return (
    <>
      <PageHeader title="프롬프트 & 힌트 관리" description="질문과 힌트를 고치고 추천 성과를 확인해요." />
      <Tabs
        label="프롬프트 메뉴"
        value={tab}
        onChange={(next) => setParams(next === "metrics" ? { tab: next } : {}, { replace: true })}
        options={[
          { value: "edit", label: "프롬프트·힌트 편집" },
          { value: "metrics", label: "추천 성과 지표" }
        ]}
      />
      {tab === "edit" ? <PromptEditor /> : <RecommendationMetrics />}
    </>
  );
}
