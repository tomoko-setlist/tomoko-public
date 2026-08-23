import { useEffect, useRef, useState } from "react";

const COUNT_ANIMATION_DURATION_MS = 360;

type CountDirection = "steady" | "up" | "down";

type AnimatedResultCountProps = {
    value: number;
    className?: string;
};

const normalizeCount = (value: number) =>
    Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;

const prefersReducedMotion = () =>
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function AnimatedResultCount({ value, className = "" }: AnimatedResultCountProps) {
    const targetValue = normalizeCount(value);
    const [displayValue, setDisplayValue] = useState(targetValue);
    const displayValueRef = useRef(targetValue);
    const frameRef = useRef<number | null>(null);

    useEffect(() => {
        const startValue = displayValueRef.current;

        if (frameRef.current !== null && typeof window.cancelAnimationFrame === "function") {
            window.cancelAnimationFrame(frameRef.current);
            frameRef.current = null;
        }

        if (startValue === targetValue) return;

        if (
            prefersReducedMotion() ||
            typeof window.requestAnimationFrame !== "function"
        ) {
            const timeoutId = window.setTimeout(() => {
                displayValueRef.current = targetValue;
                setDisplayValue(targetValue);
            }, 0);
            return () => window.clearTimeout(timeoutId);
        }

        const startedAt = window.performance.now();
        const tick = (timestamp: number) => {
            const progress = Math.min(
                1,
                Math.max(0, (timestamp - startedAt) / COUNT_ANIMATION_DURATION_MS),
            );
            const easedProgress = 1 - Math.pow(1 - progress, 4);
            const nextValue = Math.round(
                startValue + (targetValue - startValue) * easedProgress,
            );

            if (displayValueRef.current !== nextValue) {
                displayValueRef.current = nextValue;
                setDisplayValue(nextValue);
            }

            if (progress < 1) {
                frameRef.current = window.requestAnimationFrame(tick);
                return;
            }
            frameRef.current = null;
        };

        frameRef.current = window.requestAnimationFrame(tick);

        return () => {
            if (
                frameRef.current !== null &&
                typeof window.cancelAnimationFrame === "function"
            ) {
                window.cancelAnimationFrame(frameRef.current);
                frameRef.current = null;
            }
        };
    }, [targetValue]);

    const canAnimate =
        typeof window !== "undefined" &&
        typeof window.requestAnimationFrame === "function" &&
        !prefersReducedMotion();
    const visibleValue = canAnimate ? displayValue : targetValue;
    const direction: CountDirection =
        !canAnimate || visibleValue === targetValue
            ? "steady"
            : targetValue > visibleValue
              ? "up"
              : "down";
    const isMoving = direction !== "steady";

    return (
        <span
            className={`relative inline-block min-w-9 text-center align-baseline tabular-nums ${className}`}
            data-count-direction={direction}
            aria-label={targetValue.toLocaleString()}
        >
            <span
                key={`number-${targetValue}`}
                aria-hidden="true"
                className={
                    isMoving
                        ? `search-result-count-number search-result-count-number--${direction}`
                        : undefined
                }
            >
                {visibleValue.toLocaleString()}
            </span>
        </span>
    );
}
