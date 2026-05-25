import { useEffect, useRef } from "react";
import mermaid from "mermaid";

mermaid.initialize({ startOnLoad: false, securityLevel: "loose", theme: "default" });

let counter = 0;

export default function MermaidView({ chart }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current || !chart) return;
    const id = `mmd-${++counter}`;
    let cancelled = false;
    mermaid
      .render(id, chart)
      .then(({ svg }) => {
        if (!cancelled && ref.current) ref.current.innerHTML = svg;
      })
      .catch((e) => {
        if (!cancelled && ref.current) ref.current.innerHTML = `<pre style="color:#cf1322">渲染失败：${e.message}</pre>`;
      });
    return () => { cancelled = true; };
  }, [chart]);
  return <div ref={ref} style={{ overflow: "auto", textAlign: "center" }} />;
}
