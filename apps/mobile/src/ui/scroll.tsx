/**
 * The scroll view of a sheet or a form. A field that opens a list under it asks for its block to
 * be held in sight: when the keyboard takes its room, or the list grows, it scrolls to it.
 */
import { createContext, type ReactNode, type RefObject, useContext, useEffect, useMemo, useRef } from "react";
import { type HostInstance, ScrollView, type ScrollViewInstance, type ScrollViewProps } from "react-native";

type Hold = (block: HostInstance | null) => void;
const HoldContext = createContext<Hold>(() => {});

const MARGIN = 12;

export function FormScroll({ children, ...props }: Omit<ScrollViewProps, "onScroll" | "onLayout" | "onContentSizeChange" | "ref"> & { children: ReactNode }) {
  const scroll = useRef<ScrollViewInstance>(null);
  const top = useRef(0);
  const height = useRef(0);
  const held = useRef<HostInstance | null>(null);

  const { hold, reveal } = useMemo(() => {
    function reveal() {
      const inner = scroll.current?.getInnerViewRef();
      if (!held.current || !inner) return;
      held.current.measureLayout(inner, (_x, y, _w, h) => {
        const lowest = y - MARGIN;
        const needed = y + h + MARGIN - height.current;
        // Its top wins when the whole block doesn't fit.
        const to = Math.min(lowest, Math.max(top.current, needed));
        if (to !== top.current) scroll.current?.scrollTo({ y: Math.max(0, to), animated: true });
      });
    }
    const hold: Hold = (block) => {
      held.current = block;
      reveal();
    };
    return { hold, reveal };
  }, []);

  return (
    <HoldContext value={hold}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        {...props}
        onScroll={(e) => {
          top.current = e.nativeEvent.contentOffset.y;
        }}
        onLayout={(e) => {
          height.current = e.nativeEvent.layout.height;
          reveal();
        }}
        onContentSizeChange={reveal}
      >
        {children}
      </ScrollView>
    </HoldContext>
  );
}

/** While `on`, that block (the field with its open list) stays in sight inside its `<FormScroll>`. */
export function useHoldInSight(block: RefObject<HostInstance | null>, on: boolean) {
  const hold = useContext(HoldContext);
  useEffect(() => {
    if (!on) return;
    hold(block.current);
    return () => hold(null);
  }, [hold, block, on]);
}
