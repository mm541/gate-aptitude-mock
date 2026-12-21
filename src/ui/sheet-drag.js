/**
 * Reusable iOS swipe-down dismiss gesture for mobile bottom sheets.
 * Uses delegated pointerdown on handleSelector so innerHTML swaps stay wired.
 */

export function attachSheetDrag({ sheetEl, handleSelector, maxWidth = 960, threshold = 68, onDismiss }) {
  if (!sheetEl || typeof onDismiss !== "function") return;
  if (sheetEl.dataset.sheetDragBound === "1") return;
  sheetEl.dataset.sheetDragBound = "1";

  let dragging = false;
  let pointerId = null;
  let startY = 0;
  let deltaY = 0;

  const isMobileSheet = () => (window.innerWidth || 1024) <= maxWidth;

  sheetEl.addEventListener("pointerdown", (e) => {
    if (!isMobileSheet()) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target?.closest?.("button, input, select, a, label")) return;
    if (handleSelector && !e.target?.closest?.(handleSelector)) return;
    dragging = true;
    pointerId = e.pointerId;
    startY = e.clientY;
    deltaY = 0;
  });

  window.addEventListener(
    "pointermove",
    (e) => {
      if (!dragging || e.pointerId !== pointerId) return;
      const dy = e.clientY - startY;
      if (dy <= 0) {
        deltaY = 0;
        sheetEl.style.transform = "";
        return;
      }
      if (dy > 5 && !sheetEl.classList.contains("sheet-dragging")) {
        sheetEl.classList.add("sheet-dragging");
      }
      deltaY = dy;
      sheetEl.style.transform = `translateY(${dy}px)`;
    },
    { passive: true }
  );

  const finish = (e) => {
    if (!dragging || e.pointerId !== pointerId) return;
    dragging = false;
    pointerId = null;
    sheetEl.classList.remove("sheet-dragging");
    sheetEl.style.transform = "";
    const dismissed = deltaY >= threshold;
    deltaY = 0;
    if (dismissed) onDismiss();
  };

  window.addEventListener("pointerup", finish, { passive: true });
  window.addEventListener("pointercancel", finish, { passive: true });
}
