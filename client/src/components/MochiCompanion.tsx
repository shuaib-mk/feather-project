import React, { useEffect, useRef, useState } from "react";
import lottie, { type AnimationItem } from "lottie-web";

export type MochiMood =
  | "idle"
  | "wave"
  | "happy"
  | "laugh"
  | "love"
  | "proud"
  | "celebrate"
  | "excited"
  | "thinking"
  | "confused"
  | "surprised"
  | "shy"
  | "wink"
  | "cool"
  | "sad"
  | "cry"
  | "scared"
  | "angry"
  | "dizzy"
  | "sleepy"
  | "bored"
  | "goodbye";

export interface MochiCompanionProps {
  mood?: MochiMood;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
  interactive?: boolean;
  speechText?: string;
  showSpeech?: boolean;
  disableSpeechBubble?: boolean;
  onClick?: () => void;
  loop?: boolean;
  autoplay?: boolean;
}

const SIZE_MAP = {
  xs: "w-8 h-8",
  sm: "w-12 h-12",
  md: "w-20 h-20 sm:w-24 sm:h-24",
  lg: "w-32 h-32 sm:w-40 sm:h-40",
  xl: "w-48 h-48 sm:w-56 sm:h-56",
};

const DUO_QUOTES = [
  "Mochi says: Hydrate and take care today! ✨",
  "Mochi is cheering you on! 🌸",
  "Squish! Mochi is your cycle companion. 🌊🐰",
  "Feeling moody? Mochi understands completely! 💜",
  "Don't forget to rest if you have cramps! ☕",
  "Streak on! Tracking your body is self-love. 💖",
  "Mochi is proud of you! Keep going! ⭐",
];

export function MochiCompanion({
  mood = "idle",
  size = "md",
  className = "",
  interactive,
  speechText,
  showSpeech = false,
  disableSpeechBubble = false,
  onClick,
  loop = true,
  autoplay = true,
}: MochiCompanionProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<AnimationItem | null>(null);
  const [currentMood, setCurrentMood] = useState<MochiMood>(mood);
  const [bubbleText, setBubbleText] = useState<string | null>(speechText || null);
  const [isBouncing, setIsBouncing] = useState(false);

  const isInteractive = interactive !== undefined ? interactive : size !== "xs";
  const canShowSpeech = !disableSpeechBubble && showSpeech && Boolean(bubbleText);

  useEffect(() => {
    setCurrentMood(mood);
  }, [mood]);

  useEffect(() => {
    if (speechText !== undefined) {
      setBubbleText(speechText);
    }
  }, [speechText]);

  useEffect(() => {
    if (!containerRef.current) return;

    if (animRef.current) {
      animRef.current.destroy();
      animRef.current = null;
    }

    try {
      const anim = lottie.loadAnimation({
        container: containerRef.current,
        renderer: "svg",
        loop,
        autoplay,
        path: `/mochi/mochi_${currentMood}.json`,
      });
      animRef.current = anim;
    } catch (err) {
      console.warn("Failed to load Mochi animation:", currentMood, err);
    }

    return () => {
      if (animRef.current) {
        animRef.current.destroy();
        animRef.current = null;
      }
    };
  }, [currentMood, loop, autoplay]);

  const handleTap = () => {
    if (!isInteractive) return;
    setIsBouncing(true);
    setTimeout(() => setIsBouncing(false), 400);

    // Duo-style playful reaction
    const reactions: MochiMood[] = ["wink", "laugh", "excited", "celebrate", "love", "wave"];
    const nextMood = reactions[Math.floor(Math.random() * reactions.length)];
    setCurrentMood(nextMood);

    if (!disableSpeechBubble && size !== "xs") {
      const randomQuote = DUO_QUOTES[Math.floor(Math.random() * DUO_QUOTES.length)];
      setBubbleText(randomQuote);
    }

    // Return to previous mood after 2.5s
    setTimeout(() => {
      setCurrentMood(mood);
    }, 2500);

    onClick?.();
  };

  const sizeClasses = SIZE_MAP[size] || SIZE_MAP.md;

  return (
    <div className={`relative inline-flex flex-col items-center select-none ${className}`}>
      {/* Duo-style speech bubble */}
      {canShowSpeech && (
        <div
          className="absolute -top-11 sm:-top-12 left-1/2 -translate-x-1/2 z-20 whitespace-normal text-center liquid-glass-pill px-2.5 py-1 text-[10px] sm:text-[11px] font-sans font-medium text-stone-800 shadow-md animate-in fade-in slide-in-from-bottom-2 duration-200 border border-white/80 max-w-[200px] sm:max-w-[260px] pointer-events-none"
        >
          <span className="line-clamp-2 block leading-tight">{bubbleText}</span>
          <div className="absolute left-1/2 -bottom-1 -translate-x-1/2 w-2 h-2 rotate-45 bg-white/90 border-r border-b border-stone-200/50" />
        </div>
      )}

      {/* Animation wrapper with interactive click effect */}
      <div
        ref={containerRef}
        onClick={handleTap}
        className={`${sizeClasses} shrink-0 transition-transform duration-200 ${
          isInteractive ? "cursor-pointer hover:scale-105 active:scale-95" : ""
        } ${isBouncing ? "scale-110 -translate-y-0.5" : ""}`}
        title="Mochi the Sea Bunny — Feather's companion"
        role={isInteractive ? "button" : "img"}
        aria-label={`Mochi companion: ${currentMood}`}
      />
    </div>
  );
}

/** Helper to infer Mochi's mood from message content or system state */
export function inferMochiMood(message: string, isProcessing: boolean = false): MochiMood {
  if (isProcessing) return "thinking";

  const lower = (message || "").toLowerCase();
  if (lower.includes("talk to a doctor") || lower.includes("important safety notice") || lower.includes("seek urgent")) {
    return "scared";
  }
  if (lower.includes("saved") || lower.includes("logged your") || lower.includes("confirm & save") || lower.includes("period 1")) {
    return "celebrate";
  }
  if (lower.includes("which date") || lower.includes("didn't catch") || lower.includes("couldn't find") || lower.includes("?")) {
    return "confused";
  }
  if (lower.includes("cramp") || lower.includes("headache") || lower.includes("pain") || lower.includes("nausea") || lower.includes("tired")) {
    return "love"; // comfort with love
  }
  if (lower.includes("welcome") || lower.includes("hello") || lower.includes("hi!") || lower.includes("i'm feather")) {
    return "wave";
  }
  if (lower.includes("updated") || lower.includes("flow is now")) {
    return "happy";
  }
  if (lower.includes("overlap") || lower.includes("calendar")) {
    return "proud";
  }
  return "idle";
}
