/**
 * Image zoom lightbox and reusable confirmation/input dialog modals.
 */

export function initModals() {
  const zoomModal = document.getElementById("zoom-modal");
  const zoomImg = document.getElementById("zoom-img");
  const zoomClose = document.getElementById("zoom-close");
  const dialogOverlay = document.getElementById("dialog-overlay");
  const dialogCard = document.getElementById("dialog-card");

  function closeZoom() {
    zoomModal.classList.add("hidden");
  }

  function openZoom(src) {
    zoomImg.src = src;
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

  zoomModal.addEventListener("click", closeZoom);
  zoomClose?.addEventListener("click", closeZoom);
  dialogOverlay.addEventListener("click", (e) => {
    if (e.target === dialogOverlay) closeDialog();
  });

  return {
    openZoom,
    closeZoom,
    showDialog,
    closeDialog,
    isZoomOpen: () => !zoomModal.classList.contains("hidden"),
    isDialogOpen: () => !dialogOverlay.classList.contains("hidden"),
    getDialogCard: () => dialogCard,
  };
}
