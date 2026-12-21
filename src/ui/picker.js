/**
 * Custom Satin-Obsidian Popover / iOS Bottom-Sheet Select Picker
 * Ported directly from gemini-page-translator/src/ui/picker.js & primitives.js.
 * - Desktop: anchored floating popover with auto flip-up, live filter, keyboard nav.
 * - Mobile (<= 640px): draggable iOS bottom sheet with grabber pill & grouped card.
 */

import { checkIconSvg, chevronUpDownIconSvg, closeIconSvg, searchIconSvg } from "./icons.js";

let activeState = null;

export function closeGlassPicker({ immediate = false } = {}) {
  if (!activeState) return false;
  const state = activeState;
  activeState = null;

  document.body.classList.remove("gpt-sheet-stacked");
  document.removeEventListener("keydown", state.onKeyDown, true);
  window.removeEventListener("resize", state.onResize);

  if (state.triggerEl) {
    state.triggerEl.classList.remove("open");
    state.triggerEl.setAttribute("aria-expanded", "false");
  }
  const bd = state.backdrop;
  if (!bd) return true;
  if (immediate) {
    bd.remove();
    return true;
  }
  bd.classList.remove("open");
  bd.classList.add("closing");
  bd.style.pointerEvents = "none";
  setTimeout(() => bd.remove(), 240);
  return true;
}

export function openGlassPicker({ selectEl, triggerEl, title = "Select", onSelect }) {
  if (!selectEl || !triggerEl) return;

  if (activeState && activeState.triggerEl === triggerEl) {
    closeGlassPicker();
    return;
  }
  closeGlassPicker({ immediate: true });

  const backdrop = document.createElement("div");
  backdrop.className = "gpt-picker-backdrop";

  const menu = document.createElement("div");
  menu.className = "gpt-picker-menu";
  menu.setAttribute("role", "listbox");
  menu.setAttribute("aria-label", title);

  const grabber = document.createElement("div");
  grabber.className = "gpt-picker-grabber";
  grabber.setAttribute("aria-hidden", "true");

  const head = document.createElement("div");
  head.className = "gpt-picker-head";
  const headTitle = document.createElement("div");
  headTitle.className = "gpt-picker-title";
  headTitle.textContent = title;
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "gpt-picker-close";
  closeBtn.setAttribute("aria-label", "Close menu");
  closeBtn.innerHTML = closeIconSvg();
  closeBtn.addEventListener("click", () => closeGlassPicker());
  head.append(headTitle, closeBtn);

  const listEl = document.createElement("div");
  listEl.className = "gpt-picker-list";

  const optionBtns = [];
  let selectedBtn = null;
  const currentVal = selectEl.value;

  const buildOptionBtn = (opt) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gpt-picker-option";
    btn.setAttribute("role", "option");
    btn.dataset.value = opt.value;
    if (opt.disabled) btn.disabled = true;

    const isSelected = opt.value === currentVal;
    btn.setAttribute("aria-selected", isSelected ? "true" : "false");
    if (isSelected) {
      btn.classList.add("selected", "focused");
      selectedBtn = btn;
    }

    const lbl = document.createElement("span");
    lbl.className = "gpt-picker-opt-label";
    lbl.textContent = opt.textContent || opt.label || opt.value;

    const right = document.createElement("span");
    right.className = "gpt-picker-opt-right";

    const metaText = opt.dataset ? opt.dataset.meta : "";
    if (metaText) {
      const meta = document.createElement("span");
      meta.className = "gpt-picker-opt-meta mono";
      meta.textContent = metaText;
      right.appendChild(meta);
    }

    const chk = document.createElement("span");
    chk.className = "gpt-picker-opt-check";
    chk.setAttribute("aria-hidden", "true");
    chk.innerHTML = checkIconSvg();
    right.appendChild(chk);

    btn.append(lbl, right);
    btn.addEventListener("click", () => {
      selectEl.value = opt.value;
      closeGlassPicker();
      if (typeof onSelect === "function") onSelect(opt.value);
    });

    optionBtns.push(btn);
    return btn;
  };

  const groupEntries = [];
  let looseCard = null;
  const flushLooseOption = (opt) => {
    if (!looseCard) {
      looseCard = document.createElement("div");
      looseCard.className = "gpt-picker-group-card";
      listEl.appendChild(looseCard);
      groupEntries.push({ wrap: looseCard, options: [] });
    }
    const btn = buildOptionBtn(opt);
    looseCard.appendChild(btn);
    groupEntries[groupEntries.length - 1].options.push(btn);
  };

  for (const child of Array.from(selectEl.children || [])) {
    const tag = (child.tagName || "").toUpperCase();
    if (tag === "OPTGROUP") {
      looseCard = null;
      const groupWrap = document.createElement("div");
      groupWrap.className = "gpt-picker-group";
      if (child.label) {
        const grpLabel = document.createElement("div");
        grpLabel.className = "gpt-picker-group-label";
        grpLabel.textContent = child.label;
        groupWrap.appendChild(grpLabel);
      }
      const groupCard = document.createElement("div");
      groupCard.className = "gpt-picker-group-card";
      const grpBtns = [];
      for (const opt of Array.from(child.children || [])) {
        if ((opt.tagName || "").toUpperCase() === "OPTION") {
          const btn = buildOptionBtn(opt);
          groupCard.appendChild(btn);
          grpBtns.push(btn);
        }
      }
      groupWrap.appendChild(groupCard);
      listEl.appendChild(groupWrap);
      groupEntries.push({ wrap: groupWrap, options: grpBtns });
    } else if (tag === "OPTION") {
      if (child.dataset && child.dataset.sep === "after") {
        flushLooseOption(child);
        const div = document.createElement("div");
        div.className = "gpt-picker-divider";
        div.setAttribute("aria-hidden", "true");
        looseCard.appendChild(div);
      } else {
        flushLooseOption(child);
      }
    }
  }

  let searchInput = null;
  let searchWrap = null;
  const emptyEl = document.createElement("div");
  emptyEl.className = "gpt-picker-empty";
  emptyEl.textContent = "No matching options";
  emptyEl.hidden = true;
  listEl.appendChild(emptyEl);

  if (optionBtns.length >= 8) {
    searchWrap = document.createElement("div");
    searchWrap.className = "gpt-picker-search-wrap";
    searchWrap.innerHTML = searchIconSvg();
    searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.className = "gpt-picker-search";
    searchInput.placeholder = "Filter…";
    searchInput.setAttribute("aria-label", "Filter options");
    searchWrap.appendChild(searchInput);
  }

  menu.append(grabber, head);
  if (searchWrap) menu.appendChild(searchWrap);
  menu.appendChild(listEl);
  backdrop.appendChild(menu);

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeGlassPicker();
  });

  // Mobile swipe-down dismiss on grabber or sheet header
  let sheetDragging = false;
  let sheetPointerId = null;
  let sheetStartY = 0;
  let sheetDeltaY = 0;

  const onStartDrag = (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target?.closest?.("button")) return;
    sheetDragging = true;
    sheetPointerId = e.pointerId;
    sheetStartY = e.clientY;
    sheetDeltaY = 0;
  };
  const onMoveDrag = (e) => {
    if (!sheetDragging || e.pointerId !== sheetPointerId) return;
    const dy = e.clientY - sheetStartY;
    if (dy <= 0) {
      sheetDeltaY = 0;
      menu.style.transform = "";
      return;
    }
    if (dy > 6 && !menu.classList.contains("dragging")) {
      menu.classList.add("dragging");
    }
    sheetDeltaY = dy;
    menu.style.transform = `translateY(${dy}px)`;
  };
  const onEndDrag = (e) => {
    if (!sheetDragging || e.pointerId !== sheetPointerId) return;
    sheetDragging = false;
    sheetPointerId = null;
    menu.classList.remove("dragging");
    menu.style.transform = "";
    if (sheetDeltaY >= 64) closeGlassPicker();
    sheetDeltaY = 0;
  };
  for (const handle of [grabber, head]) {
    handle.addEventListener("pointerdown", onStartDrag);
  }
  menu.addEventListener("pointermove", onMoveDrag);
  menu.addEventListener("pointerup", onEndDrag);
  menu.addEventListener("pointercancel", onEndDrag);

  const positionMenu = () => {
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;
    if (vw <= 640) {
      menu.classList.remove("flip-up");
      menu.style.left = "";
      menu.style.top = "";
      menu.style.bottom = "";
      menu.style.width = "";
      menu.style.maxHeight = "";
      return;
    }

    const rect = triggerEl.getBoundingClientRect();
    const menuWidth = Math.min(Math.max(rect.width || 240, 260), Math.min(340, vw - 24));
    let left = rect.left + rect.width / 2 > vw / 2 ? rect.right - menuWidth : rect.left;
    left = Math.max(12, Math.min(vw - menuWidth - 12, left));

    const spaceBelow = Math.max(140, vh - rect.bottom - 14);
    const spaceAbove = Math.max(140, rect.top - 14);
    const flippedUp = spaceBelow < 230 && spaceAbove > spaceBelow;
    menu.classList.toggle("flip-up", flippedUp);

    menu.style.width = `${Math.round(menuWidth)}px`;
    menu.style.left = `${Math.round(left)}px`;

    if (flippedUp) {
      menu.style.top = "auto";
      menu.style.bottom = `${Math.round(vh - rect.top + 6)}px`;
      menu.style.maxHeight = `${Math.min(360, Math.round(spaceAbove))}px`;
    } else {
      menu.style.bottom = "auto";
      menu.style.top = `${Math.round(rect.bottom + 6)}px`;
      menu.style.maxHeight = `${Math.min(360, Math.round(spaceBelow))}px`;
    }
  };

  const getVisibleOptions = () => optionBtns.filter((b) => !b.hidden && !b.disabled);
  let focusedBtn = selectedBtn && !selectedBtn.hidden ? selectedBtn : getVisibleOptions()[0] || null;

  const setFocusedByOffset = (delta) => {
    const visible = getVisibleOptions();
    if (!visible.length) return;
    const curIdx = focusedBtn ? visible.indexOf(focusedBtn) : 0;
    const nextIdx =
      curIdx === -1 ? 0 : (((curIdx + delta) % visible.length) + visible.length) % visible.length;
    focusedBtn = visible[nextIdx];
    for (const btn of optionBtns) btn.classList.toggle("focused", btn === focusedBtn);
    focusedBtn?.scrollIntoView?.({ block: "nearest" });
  };

  if (searchInput) {
    searchInput.addEventListener("input", () => {
      const q = searchInput.value.trim().toLowerCase();
      let visibleCount = 0;
      for (const entry of groupEntries) {
        let groupVisible = 0;
        for (const btn of entry.options) {
          const hay = `${btn.textContent || ""} ${btn.dataset.value || ""}`.toLowerCase();
          const match = !q || hay.includes(q);
          btn.hidden = !match;
          if (match) {
            groupVisible += 1;
            visibleCount += 1;
          }
        }
        entry.wrap.hidden = groupVisible === 0;
      }
      emptyEl.hidden = visibleCount > 0;
      const visible = getVisibleOptions();
      focusedBtn = visible[0] || null;
      for (const btn of optionBtns) btn.classList.toggle("focused", btn === focusedBtn);
    });
  }

  const onKeyDown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeGlassPicker();
      triggerEl.focus?.();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setFocusedByOffset(1);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setFocusedByOffset(-1);
      return;
    }
    if (e.key === "Enter" && focusedBtn && !focusedBtn.hidden && !focusedBtn.disabled) {
      e.preventDefault();
      focusedBtn.click();
    }
  };

  const onResize = () => positionMenu();

  document.body.appendChild(backdrop);
  positionMenu();
  requestAnimationFrame(() => {
    backdrop.classList.add("open");
    if ((window.innerWidth || 1024) <= 640 && document.querySelector(".os-sidebar.open")) {
      document.body.classList.add("gpt-sheet-stacked");
    }
  });
  triggerEl.classList.add("open");
  triggerEl.setAttribute("aria-expanded", "true");

  selectedBtn?.scrollIntoView?.({ block: "nearest" });
  if (searchInput && (window.innerWidth || 1024) > 640) {
    searchInput.focus({ preventScroll: true });
  }

  document.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("resize", onResize, { passive: true });
  activeState = { backdrop, triggerEl, onKeyDown, onResize };
}

/**
 * Enhances an existing native <select> in-place with the custom satin-obsidian trigger
 * while keeping the native <select> value, ID, and change events fully intact.
 */
export function enhanceSelect(selectEl, { title = "Select" } = {}) {
  if (!selectEl || selectEl.dataset.gptEnhanced === "1") return null;
  selectEl.dataset.gptEnhanced = "1";

  const parent = selectEl.parentElement;
  if (!parent) return null;

  // Hide any legacy static chevron inside the old wrapper
  parent.querySelectorAll(".select-chevron").forEach((el) => el.remove());

  parent.classList.add("gpt-select-wrap");
  selectEl.classList.add("gpt-select-native");
  selectEl.tabIndex = -1;
  selectEl.setAttribute("aria-hidden", "true");

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "gpt-select-trigger";
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  const labelHint = title || selectEl.getAttribute("aria-label");
  if (labelHint) trigger.setAttribute("aria-label", labelHint);

  const valSpan = document.createElement("span");
  valSpan.className = "gpt-select-value";

  const chev = document.createElement("span");
  chev.className = "gpt-select-chevron";
  chev.setAttribute("aria-hidden", "true");
  chev.innerHTML = chevronUpDownIconSvg();

  trigger.append(valSpan, chev);

  const syncSelect = () => {
    const opts = Array.from(selectEl.querySelectorAll("option"));
    const match = selectEl.selectedOptions?.[0] || opts.find((o) => o.value === selectEl.value) || opts[0];
    valSpan.textContent = match ? match.textContent || match.label || match.value : "";
  };

  selectEl.addEventListener("change", syncSelect);
  trigger.addEventListener("click", () => {
    syncSelect();
    openGlassPicker({
      selectEl,
      triggerEl: trigger,
      title: labelHint || title,
      onSelect: () => {
        syncSelect();
        selectEl.dispatchEvent(new Event("change", { bubbles: true }));
      },
    });
  });

  syncSelect();
  parent.appendChild(trigger);
  return { trigger, syncSelect };
}
