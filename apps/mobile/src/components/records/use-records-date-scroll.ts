import { createElement, useCallback, useEffect, useRef, useState } from "react";
import { type CellRendererProps, FlatList, type LayoutChangeEvent, View } from "react-native";
import type { HistorySession } from "@/lib/types";

// 작문 기록 탭의 날짜 묶음 행 key 앞부분(buildHistoryBoard가 만든다).
const HISTORY_ROW_PREFIX = "history:";

// FlatList 행의 위치를 알려 주는 셀. 날짜 묶음의 y는 행 안의 위치라 행의 y를 더해야 한다.
function createRowCellRenderer(onRowLayout: (rowKey: string, event: LayoutChangeEvent) => void) {
  return function RecordsRowCell({ cellKey, children, onFocusCapture, onLayout, style }: CellRendererProps<unknown>) {
    return createElement(
      View,
      {
        style,
        onFocusCapture,
        onLayout: (event: LayoutChangeEvent) => {
          onLayout?.(event);
          onRowLayout(cellKey, event);
        }
      } as never,
      children
    );
  };
}

// 기록 화면의 고른 날짜로 스크롤: 목록 ref, 날짜 행·묶음 위치 기록, 날짜가 바뀌면 다시 스크롤할 수 있게(E7),
// 열린 고른 날짜로 스크롤(E8).
// 날짜 묶음의 onLayout y는 그 행 안의 위치라, 행(셀)의 위치를 더해 스크롤 내용 전체의 위치로 쓴다.
// 스크롤 예약은 아래 효과 한 곳에서만 하므로 고른 날짜 하나에 한 번만 스크롤한다.
export function useRecordsDateScroll<Item>({
  groupedHistoryEntries,
  openDates,
  renderedDateKeys,
  selectedDateKey
}: {
  groupedHistoryEntries: { dateKey: string; sessions: HistorySession[] }[];
  openDates: Record<string, boolean>;
  // 지금 화면의 목록에 있는 날짜 묶음(작문 기록 탭이 아니거나 불러오는 중이면 빈 목록).
  renderedDateKeys: string[];
  selectedDateKey: string;
}) {
  const listRef = useRef<FlatList<Item> | null>(null);
  const dateGroupOffsetsRef = useRef<Record<string, number>>({});
  const dateRowOffsetsRef = useRef<Record<string, number>>({});
  const selectedDateKeyRef = useRef(selectedDateKey);
  selectedDateKeyRef.current = selectedDateKey;
  const lastScrolledDateRef = useRef("");
  // 고른 날짜의 위치를 알게 되거나 바뀌면 늘려 스크롤 효과를 다시 돌린다.
  const [layoutVersion, setLayoutVersion] = useState(0);

  useEffect(() => {
    lastScrolledDateRef.current = "";
  }, [selectedDateKey]);

  // 목록에서 빠진 날짜 묶음(목록에서 없어짐, 모두 보기를 접음, 다른 탭, 불러오는 중)의 옛 위치는 지운다.
  // 다시 그려지면 onLayout이 새 위치를 알린다.
  const renderedDateKeysValue = renderedDateKeys.join("|");
  useEffect(() => {
    const rendered = new Set(renderedDateKeysValue ? renderedDateKeysValue.split("|") : []);
    for (const offsets of [dateGroupOffsetsRef.current, dateRowOffsetsRef.current]) {
      for (const dateKey of Object.keys(offsets)) {
        if (!rendered.has(dateKey)) {
          delete offsets[dateKey];
        }
      }
    }
  }, [renderedDateKeysValue]);

  useEffect(() => {
    if (!selectedDateKey) {
      return;
    }

    if (!groupedHistoryEntries.some((entry) => entry.dateKey === selectedDateKey)) {
      return;
    }

    if (!(openDates[selectedDateKey] ?? false)) {
      return;
    }

    const groupOffset = dateGroupOffsetsRef.current[selectedDateKey];
    if (typeof groupOffset !== "number" || lastScrolledDateRef.current === selectedDateKey) {
      return;
    }

    const targetOffset = (dateRowOffsetsRef.current[selectedDateKey] ?? 0) + groupOffset;
    const timeoutId = setTimeout(() => {
      listRef.current?.scrollToOffset({
        offset: Math.max(targetOffset - 12, 0),
        animated: true
      });
      lastScrolledDateRef.current = selectedDateKey;
    }, 80);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [groupedHistoryEntries, layoutVersion, openDates, selectedDateKey]);

  const recordOffset = useCallback((offsets: Record<string, number>, dateKey: string, nextOffset: number) => {
    if (offsets[dateKey] === nextOffset) {
      return;
    }
    offsets[dateKey] = nextOffset;
    if (dateKey === selectedDateKeyRef.current) {
      setLayoutVersion((current) => current + 1);
    }
  }, []);

  const handleDateGroupLayout = useCallback(
    (dateKey: string, event: LayoutChangeEvent) => {
      recordOffset(dateGroupOffsetsRef.current, dateKey, event.nativeEvent.layout.y);
    },
    [recordOffset]
  );

  // 셀 컴포넌트는 한 번만 만든다. 다시 만들면 목록의 모든 행이 새로 그려진다.
  const [CellRenderer] = useState(() =>
    createRowCellRenderer((rowKey, event) => {
      if (rowKey.startsWith(HISTORY_ROW_PREFIX)) {
        const dateKey = rowKey.slice(HISTORY_ROW_PREFIX.length);
        recordOffset(dateRowOffsetsRef.current, dateKey, event.nativeEvent.layout.y);
      }
    })
  );

  return {
    CellRenderer,
    handleDateGroupLayout,
    listRef
  };
}
