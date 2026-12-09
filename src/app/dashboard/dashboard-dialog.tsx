"use client";

import { useEffect, useRef, type ReactNode } from "react";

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
