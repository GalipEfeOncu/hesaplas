"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";

/** Call the returned function before opening a dialog. Closing it returns focus there, or to `fallback` if that control is gone. */
export function useReturnFocus(open: boolean, fallback: RefObject<HTMLElement | null>) {
  const trigger = useRef<HTMLElement | null>(null);

  // Runs after the dialog has closed; the rest of the page cannot take focus before that.
  useEffect(() => {
    const target = trigger.current;
    if (open || !target) return;
    trigger.current = null;
    (target.isConnected ? target : fallback.current)?.focus({ preventScroll: true });
  }, [fallback, open]);

  return () => { trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; };
}

export default function DashboardDialog({ children, className, labelledBy, describedBy, onDismiss, alert }: {
  children: ReactNode;
  className: string;
  labelledBy: string;
  describedBy?: string;
  onDismiss: () => void;
  alert?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const viewport = window.visualViewport;
    const previousOverflow = document.body.style.overflow;
    function fitViewport() {
      if (!dialog || !viewport || viewport.scale !== 1) return;
      dialog.style.setProperty("--dialog-visible-height", `${viewport.height}px`);
      dialog.style.setProperty("--dialog-visible-top", `${viewport.offsetTop}px`);
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && dialog.contains(focused) && focused.matches("input, select, textarea")) {
        window.requestAnimationFrame(() => {
          if (dialog.open && document.activeElement === focused) focused.scrollIntoView({ block: "nearest" });
        });
      }
    }

    document.body.style.overflow = "hidden";
    fitViewport();
    viewport?.addEventListener("resize", fitViewport);
    viewport?.addEventListener("scroll", fitViewport);
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-dialog-focus]")?.focus({ preventScroll: true });

    return () => {
      dialog.close();
      viewport?.removeEventListener("resize", fitViewport);
      viewport?.removeEventListener("scroll", fitViewport);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={`dashboard-dialog ${className}`}
      role={alert ? "alertdialog" : undefined}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={(event) => { event.preventDefault(); onDismiss(); }}
    >
      {children}
    </dialog>
  );
}
