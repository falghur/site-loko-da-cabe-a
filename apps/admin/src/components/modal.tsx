import { X } from "lucide-react";
import { useEffect, useId, useRef, type PointerEvent, type ReactNode } from "react";

export function Modal({ title, close, busy, drawer, children }: {
  title: string; close: () => void; busy?: boolean; drawer?: boolean; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const start = useRef<number | null>(null);
  const closing = useRef(false);
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  function slide(dismiss: boolean) {
    const element = dialog.current;
    if (!element || closing.current) return;
    if (busy) dismiss = false;
    closing.current = dismiss;
    const from = getComputedStyle(element).transform;
    element.style.transform = "";
    if (!drawer || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (dismiss) close();
      return;
    }
    const animation = element.animate([{ transform: from }, { transform: dismiss ? "translateX(100%)" : "none" }],
      { duration: 180, easing: "ease-out" });
    if (dismiss) animation.onfinish = close;
  }

  function release(event: PointerEvent<HTMLElement>) {
    if (start.current === null) return;
    const distance = event.clientX - start.current;
    start.current = null;
    slide(event.type === "pointerup" && distance > Math.min(120, event.currentTarget.offsetWidth * .25));
  }

  return <dialog ref={dialog} className={drawer ? "stock-dialog editor-drawer" : "stock-dialog"} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); if (!busy) slide(true); }}>
    {drawer ? <header className="editor-heading"
      onPointerDown={event => {
        if (busy || closing.current || !event.isPrimary || event.button !== 0 || (event.target as Element).closest("button")) return;
        start.current = event.clientX;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (start.current !== null && dialog.current) dialog.current.style.transform = "translateX(" + Math.max(0, event.clientX - start.current) + "px)";
      }}
      onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
      <h2 id={titleId}>{title}</h2>
      <button type="button" aria-label="Fechar" className="button icon-button" disabled={busy} onClick={() => slide(true)}><X size={18} /></button>
    </header> : <h2 id={titleId}>{title}</h2>}
    {children}
  </dialog>;
}
