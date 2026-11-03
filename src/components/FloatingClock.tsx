import { useEffect, useRef, useState } from "react";

const positions = [
  { top: "12%", left: "8%" },
  { top: "13%", right: "8%" },
  { bottom: "14%", left: "9%" },
  { bottom: "15%", right: "9%" },
  { top: "18%", left: "12%" },
];

function formatTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export default function FloatingClock({ enabled }: { enabled: boolean }) {
  const [visible, setVisible] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [position, setPosition] = useState(0);
  const previousPosition = useRef(-1);

  useEffect(() => {
    if (!enabled) {
      setVisible(false);
      return;
    }
    let cancelled = false;
    let timeout = 0;

    const scheduleHidden = () => {
      timeout = window.setTimeout(show, 38000 + Math.random() * 57000);
    };
    const show = () => {
      if (cancelled) return;
      let next = Math.floor(Math.random() * positions.length);
      if (next === previousPosition.current) next = (next + 1) % positions.length;
      previousPosition.current = next;
      setPosition(next);
      setNow(new Date());
      setVisible(true);
      timeout = window.setTimeout(() => {
        if (cancelled) return;
        setVisible(false);
        scheduleHidden();
      }, 13000 + Math.random() * 4500);
    };

    timeout = window.setTimeout(show, 6500 + Math.random() * 8500);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [enabled]);

  useEffect(() => {
    if (!visible) return;
    setNow(new Date());
    const interval = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(interval);
  }, [visible]);

  return (
    <div
      className={`floating-clock ${visible && enabled ? "is-visible" : ""}`}
      style={positions[position]}
      aria-hidden={!visible}
      aria-label={visible ? `Local time ${formatTime(now)}` : undefined}
    >
      <span>{formatTime(now)}</span>
      <i />
    </div>
  );
}
