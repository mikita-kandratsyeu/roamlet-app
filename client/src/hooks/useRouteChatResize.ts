import { useRef, useState, type CSSProperties, type HTMLAttributes } from 'react';

const MAX_EXTRA_WIDTH = 120;
const KEYBOARD_STEP = 20;

export function useRouteChatResize() {
  const [extraWidth, setExtraWidth] = useState(0);
  const drag = useRef<{ pointerId: number; x: number; width: number } | null>(null);

  function clamp(width: number) {
    return Math.max(0, Math.min(MAX_EXTRA_WIDTH, width));
  }

  const handle: HTMLAttributes<HTMLDivElement> = {
    role: 'separator',
    tabIndex: 0,
    'aria-orientation': 'vertical',
    'aria-controls': 'ai-route-chat',
    'aria-valuemin': 0,
    'aria-valuemax': MAX_EXTRA_WIDTH,
    'aria-valuenow': extraWidth,
    onPointerDown(event) {
      if (!event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { pointerId: event.pointerId, x: event.clientX, width: extraWidth };
    },
    onPointerMove(event) {
      const start = drag.current;
      if (start?.pointerId === event.pointerId) {
        setExtraWidth(clamp(start.width + start.x - event.clientX));
      }
    },
    onLostPointerCapture(event) {
      if (drag.current?.pointerId === event.pointerId) drag.current = null;
    },
    onKeyDown(event) {
      switch (event.key) {
        case 'ArrowLeft':
          setExtraWidth((width) => clamp(width + KEYBOARD_STEP));
          break;
        case 'ArrowRight':
          setExtraWidth((width) => clamp(width - KEYBOARD_STEP));
          break;
        case 'Home':
          setExtraWidth(0);
          break;
        case 'End':
          setExtraWidth(MAX_EXTRA_WIDTH);
          break;
        default:
          return;
      }
      event.preventDefault();
    },
  };
  const style: CSSProperties & { '--route-chat-extra-width': string } = {
    '--route-chat-extra-width': `${extraWidth}px`,
  };

  return { handle, style };
}
