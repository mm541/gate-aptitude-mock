import { attachSheetDrag } from "./sheet-drag.js";

/**
 * Image zoom lightbox, toast notifications, and reusable confirmation/input dialog modals.
 */

export function initModals() {
  const zoomModal = document.getElementById("zoom-modal");
  const zoomImg = document.getElementById("zoom-img");
  const zoomClose = document.getElementById("zoom-close");
  const zoomPaperToggle = document.getElementById("zoom-paper-toggle");
  const dialogOverlay = document.getElementById("dialog-overlay");
  const dialogCard = document.getElementById("dialog-card");
  const toastRack = document.getElementById("toast-rack");
  let onZoomPaperToggle = null;
  let onDialogDismiss = null;
  let dialogClearTimer = null;

  function showToast(message) {
    if (!toastRack) return;
    const pill = document.createElement("div");
    pill.className = "toast-pill";
    const dot = document.createElement("span");
    dot.className = "toast-dot";
    const txt = document.createElement("span");
    txt.textContent = message;
    pill.append(dot, txt);
    toastRack.appendChild(pill);
    setTimeout(() => {
      pill.classList.add("leaving");
      setTimeout(() => pill.remove(), 220);
    }, 2200);
  }

  function syncZoomPaper(useDarkPaper, canToggle = false, isDarkPaperPref = true) {
    zoomImg.classList.toggle("dark-paper", Boolean(useDarkPaper));
    if (zoomPaperToggle) {
      zoomPaperToggle.classList.toggle("hidden", !canToggle);
      zoomPaperToggle.textContent = isDarkPaperPref ? "Original Paper" : "Dark Paper";
    }
  }

  function closeZoom() {
    zoomModal.classList.add("hidden");
    onZoomPaperToggle = null;
  }

  function openZoom(src, { useDarkPaper = false, isDarkTheme = false, isDarkPaperPref = true, onTogglePaper = null } = {}) {
    zoomImg.src = src;
    onZoomPaperToggle = onTogglePaper;
    syncZoomPaper(useDarkPaper, isDarkTheme && typeof onTogglePaper === "function", isDarkPaperPref);
    zoomModal.classList.remove("hidden");
  }

  function closeDialog({ silent = false } = {}) {
    const dismissCb = onDialogDismiss;
    onDialogDismiss = null;
    dialogOverlay.classList.add("hidden");
    clearTimeout(dialogClearTimer);
    dialogClearTimer = setTimeout(() => {
      if (dialogOverlay.classList.contains("hidden")) {
        dialogCard.innerHTML = "";
      }
    }, 220);
    if (!silent && typeof dismissCb === "function") dismissCb();
  }

  function showDialog({ title, bodyHtml, actions, onDismiss = null }) {
    clearTimeout(dialogClearTimer);
    onDialogDismiss = typeof onDismiss === "function" ? onDismiss : null;
    dialogCard.innerHTML = `
      <div class="dialog-grabber" aria-hidden="true"></div>
      <h3 class="dialog-title">${title}</h3>
      <div class="dialog-body">${bodyHtml}</div>
      <div class="dialog-actions">
        ${actions
          .map(
            (a, i) =>
              `<button type="button" class="btn ${a.cls || ""}" data-dlg-act="${i}">${a.label}</button>`
          )
          .join("")}
      </div>
    `;
    attachSheetDrag({
      sheetEl: dialogCard,
      handleSelector: ".dialog-grabber, .dialog-title",
      maxWidth: 640,
      threshold: 64,
      onDismiss: () => closeDialog(),
    });
    dialogCard.querySelectorAll("[data-dlg-act]").forEach((btn) => {
      const act = actions[Number(btn.dataset.dlgAct)];
      btn.addEventListener("click", () => act.onClick());
    });
    dialogOverlay.classList.remove("hidden");
  }

  zoomModal.addEventListener("click", (e) => {
    if (e.target.closest(".zoom-toolbar")) return;
    closeZoom();
  });
  zoomClose?.addEventListener("click", closeZoom);
  zoomPaperToggle?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (onZoomPaperToggle) onZoomPaperToggle();
  });
  dialogOverlay.addEventListener("click", (e) => {
    if (e.target === dialogOverlay) closeDialog();
  });

  return {
    openZoom,
    closeZoom,
    syncZoomPaper,
    showDialog,
    closeDialog,
    showToast,
    isZoomOpen: () => !zoomModal.classList.contains("hidden"),
    isDialogOpen: () => !dialogOverlay.classList.contains("hidden"),
    getDialogCard: () => dialogCard,
  };
}
