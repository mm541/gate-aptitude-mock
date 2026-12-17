/**
 * Image zoom lightbox and reusable confirmation/input dialog modals.
 */

export function initModals() {
  const zoomModal = document.getElementById("zoom-modal");
  const zoomImg = document.getElementById("zoom-img");
  const zoomClose = document.getElementById("zoom-close");
  const zoomPaperToggle = document.getElementById("zoom-paper-toggle");
  const dialogOverlay = document.getElementById("dialog-overlay");
  const dialogCard = document.getElementById("dialog-card");
  let onZoomPaperToggle = null;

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

  function closeDialog() {
    dialogOverlay.classList.add("hidden");
    dialogCard.innerHTML = "";
  }

  function showDialog({ title, bodyHtml, actions }) {
    dialogCard.innerHTML = `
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
    isZoomOpen: () => !zoomModal.classList.contains("hidden"),
    isDialogOpen: () => !dialogOverlay.classList.contains("hidden"),
    getDialogCard: () => dialogCard,
  };
}
