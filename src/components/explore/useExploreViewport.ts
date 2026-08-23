import { useEffect, useState, type RefObject } from "react";

type ViewportSize = {
    width: number;
    height: number;
};

export const useExploreViewport = (ref: RefObject<HTMLElement | null>): ViewportSize => {
    const [size, setSize] = useState<ViewportSize>(() =>
        typeof window === "undefined"
            ? { width: 1280, height: 760 }
            : { width: Math.max(320, window.innerWidth), height: Math.max(1, window.innerHeight) },
    );
    useEffect(() => {
        const element = ref.current;
        if (!element) return;
        const update = () => {
            setSize({
                width: Math.max(320, element.clientWidth),
                height: Math.max(1, element.clientHeight),
            });
        };
        update();
        const observer = new ResizeObserver(update);
        observer.observe(element);
        return () => observer.disconnect();
    }, [ref]);
    return size;
};
