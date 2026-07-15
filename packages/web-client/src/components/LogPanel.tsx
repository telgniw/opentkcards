import { useEffect, useRef } from "react";

export function LogPanel({ lines }: { lines: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  // follow new lines only while the reader is at (or near) the bottom;
  // never yank someone who scrolled up to read history
  const atBottom = useRef(true);
  useEffect(() => {
    if (atBottom.current) ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [lines]);
  const onScroll = () => {
    const el = ref.current;
    if (el) atBottom.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 8;
  };
  return (
    <div className="log" ref={ref} onScroll={onScroll}>
      {lines.map((l, i) => (
        <div key={i}>{l}</div>
      ))}
    </div>
  );
}
