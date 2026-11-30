import StampCardScreen from "@/components/stamp-card/stamp-card-screen";

// 작성 경로: 질문을 불러와 첫 답부터 쓴다. 작성과 피드백·다시 쓰기는 도장 카드 화면 하나에서 한다.
export default function PracticeWriteScreen() {
  return <StampCardScreen entry="write" />;
}
