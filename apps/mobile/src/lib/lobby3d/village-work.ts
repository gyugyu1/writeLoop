/** 유휴 프레임은 한 조각만, 먼저 진입한 화면은 같은 반복자의 남은 조각만 실행한다. */
export function villageWork<T>(build: () => Generator<void, T>) {
  let steps: Generator<void, T> | undefined;
  let result: IteratorResult<void, T> | undefined;
  function step() {
    if (result?.done) return result;
    steps ??= build();
    try {
      result = steps.next();
      return result;
    } catch (error) {
      // 예외가 난 반복자는 닫혔다. 다음 시도에서 미완성 값을 반환하지 않도록 새로 시작한다.
      steps = undefined;
      throw error;
    }
  }
  return {
    step,
    finish() {
      let next = step();
      while (!next.done) next = step();
      return next.value;
    }
  };
}
