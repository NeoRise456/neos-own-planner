/**
 * The scroll view of a sheet or a form. A field that opens a list under it asks for its block to
 * be held in sight: when the keyboard takes its room, or the list grows, it scrolls to it.
 */
import { createContext, type ReactNode, type RefObject, useContext, useEffect, useMemo, useRef } from "react";
import { type HostInstance, ScrollView, type ScrollViewInstance, type ScrollViewProps } from "react-native";
import { GestureDetector, useNativeGesture, usePanGesture, useSimultaneousGestures } from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";

type Hold = (block: HostInstance | null) => void;
const HoldContext = createContext<Hold>(() => {});

const MARGIN = 12;

/** What follows the finger when it drags the content down and there's nothing above to scroll to. Worklets. */
export interface Pull {
  move: (dy: number) => void;
  end: (dy: number, speed: number) => void;
}

/** More than a wheel or a list inside needs to start: they go first. */
const PULL_AFTER = 14;

export function FormScroll({ children, pull, ...props }: Omit<ScrollViewProps, "onScroll" | "onLayout" | "onContentSizeChange" | "ref"> & { children: ReactNode; pull?: Pull }) {
  const scroll = useRef<ScrollViewInstance>(null);
  const top = useRef(0);
  const height = useRef(0);
  const held = useRef<HostInstance | null>(null);
  /** Where the held block was when it was last looked at. */
  const place = useRef({ y: -1, h: -1 });

  const { hold, reveal } = useMemo(() => {
    /** `ifMoved`: something else growing under it isn't a reason to go back to it. */
    function reveal(ifMoved = false) {
      const inner = scroll.current?.getInnerViewRef();
      if (!held.current || !inner) return;
      held.current.measureLayout(inner, (_x, y, _w, h) => {
        const still = place.current.y === y && place.current.h === h;
        place.current = { y, h };
        if (ifMoved && still) return;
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

  /** The same as `top`, for the gesture. */
  const offset = useSharedValue(0);
  const fromTop = useSharedValue(false);
  const scrolling = useNativeGesture({});
  const pulling = usePanGesture({
    maxPointers: 1,
    activeOffsetY: PULL_AFTER,
    failOffsetY: -PULL_AFTER,
    failOffsetX: [-24, 24],
    onBegin: () => {
      fromTop.value = offset.value <= 0;
    },
    onUpdate: (e) => {
      if (fromTop.value) pull?.move(e.translationY - PULL_AFTER);
    },
    onDeactivate: (e) => {
      if (fromTop.value) pull?.end(e.canceled ? 0 : e.translationY - PULL_AFTER, e.canceled ? 0 : e.velocityY);
    },
  });
  const gesture = useSimultaneousGestures(scrolling, pulling);

  const view = (
    <ScrollView
      ref={scroll}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      overScrollMode={pull ? "never" : "auto"}
      {...props}
      onScroll={(e) => {
        top.current = e.nativeEvent.contentOffset.y;
        offset.value = top.current;
      }}
      onLayout={(e) => {
        height.current = e.nativeEvent.layout.height;
        reveal();
      }}
      onContentSizeChange={() => reveal(true)}
    >
      {children}
    </ScrollView>
  );
  return <HoldContext value={hold}>{pull ? <GestureDetector gesture={gesture}>{view}</GestureDetector> : view}</HoldContext>;
}

/** While `on`, that block (the field with its open list) stays in sight inside its `<FormScroll>`. `moved`: anything that changes when it goes somewhere else. */
export function useHoldInSight(block: RefObject<HostInstance | null>, on: boolean, moved?: unknown) {
  const hold = useContext(HoldContext);
  useEffect(() => {
    if (!on) return;
    hold(block.current);
    return () => hold(null);
  }, [hold, block, on, moved]);
}
