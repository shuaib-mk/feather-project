import { useEffect, useRef, useState } from "react";
import lottie, { type AnimationItem } from "lottie-web";

export type PipMood = "idle" | "wave" | "listening" | "thinking" | "success" | "celebration" | "empty" | "error" | "loading" | "sleepy" | "welcome" | "proud";

export function PipAnimation({ mood = "idle", className = "", label = "" }: { mood?: PipMood; className?: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update(); media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (reduced || !ref.current) return;
    const player: AnimationItem = lottie.loadAnimation({ container: ref.current, renderer: "svg", loop: true, autoplay: true, path: `/motion/pip-${mood}.json` });
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting ? player.play() : player.pause());
    observer.observe(ref.current);
    return () => { observer.disconnect(); player.destroy(); };
  }, [mood, reduced]);
  return <div className={`fe4-pip ${className}`} role={label ? "img" : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : true}>
    {reduced ? <img src="/motion/pip-poster.svg" alt="" /> : <div ref={ref} className="fe4-pip-player" />}
  </div>;
}
