/** 점으로 나눈 숫자를 앞에서부터 비교한다. 백엔드의 업데이트 판정과 같은 순서다. */
export function compareVersions(a: string, b: string): number {
  const left = a.split(".");
  const right = b.split(".");
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (parseInt(left[i] ?? "0", 10) || 0) - (parseInt(right[i] ?? "0", 10) || 0);
    if (diff !== 0) return diff < 0 ? -1 : 1;
  }
  return 0;
}

export type UpdateKind = "forced" | "optional" | "none";

export function updateKind(installed: string, latest: string, minimumSupported: string): UpdateKind {
  if (compareVersions(installed, minimumSupported) < 0) return "forced";
  return compareVersions(installed, latest) < 0 ? "optional" : "none";
}
