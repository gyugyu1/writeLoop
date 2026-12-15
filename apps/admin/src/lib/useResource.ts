import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "./format";

/** key가 바뀌면 다시 불러온다. 늦게 도착한 이전 요청의 응답은 버린다. key가 null이면 부르지 않는다. */
export function useResource<T>(key: string | null, load: () => Promise<T>) {
  const [state, setState] = useState<{ key: string | null; data: T | null; error: string; loading: boolean }>({
    key,
    data: null,
    error: "",
    loading: key !== null
  });
  const latest = useRef(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  const reload = useCallback(async () => {
    if (key === null) return;
    const ticket = ++latest.current;
    setState((current) => ({ ...current, error: "", loading: true }));
    try {
      const data = await loadRef.current();
      if (ticket === latest.current) setState({ key, data, error: "", loading: false });
    } catch (error) {
      if (ticket === latest.current) {
        setState({ key, data: null, error: errorMessage(error), loading: false });
      }
    }
  }, [key]);

  useEffect(() => {
    void reload();
    return () => {
      latest.current += 1;
    };
  }, [reload]);

  const setData = useCallback((update: (current: T) => T) => {
    setState((current) => (current.data === null ? current : { ...current, data: update(current.data) }));
  }, []);

  return { data: state.data, error: state.error, loading: state.loading, reload, setData };
}
