// Modern overlay helpers: <dialog> exit fallback, [popover] fallback, View Transitions
let displayTransitionSupport;

export function canTransitionDisplay() {
  if (displayTransitionSupport !== undefined) return displayTransitionSupport;
  if (!window.CSS?.supports?.("transition-behavior", "allow-discrete") || !document.body) {
    return false;
  }
  const probe = document.createElement("div");
  probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = "none";
  displayTransitionSupport = getComputedStyle(probe).display === "block";
  probe.remove();
  return displayTransitionSupport;
}

function supportsTopLayerExit() {
  return window.CSS?.supports?.("overlay", "auto") && canTransitionDisplay();
}

export async function closeDialogSmooth(dlg) {
  if (!dlg?.open) return;
  if (!supportsTopLayerExit()) {
    dlg.setAttribute("data-closing", "");
    const anims = dlg.getAnimations({ subtree: true });
    if (anims.length > 0) {
      await Promise.race([
        Promise.allSettled(anims.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 400)),
      ]);
    }
    if (!dlg.hasAttribute("data-closing")) return;
    dlg.removeAttribute("data-closing");
  }
  dlg.close();
}

export function wireDialogLightDismiss(dlg) {
  dlg.addEventListener("cancel", (e) => {
    e.preventDefault();
    closeDialogSmooth(dlg);
  });
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) closeDialogSmooth(dlg);
  });
}

export function initPopoverFallback() {
  if ("showPopover" in HTMLElement.prototype) return;
  document.addEventListener("click", (e) => {
    const trigger = e.target.closest("[popovertarget]");
    if (trigger) {
      const pop = document.getElementById(trigger.getAttribute("popovertarget"));
      if (pop) {
        const open = pop.hasAttribute("data-popover-open");
        document.querySelectorAll("[data-popover-open]").forEach((n) => n.removeAttribute("data-popover-open"));
        if (!open) pop.setAttribute("data-popover-open", "");
      }
      return;
    }
    if (!e.target.closest(".app-popover")) {
      document.querySelectorAll("[data-popover-open]").forEach((n) => n.removeAttribute("data-popover-open"));
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll("[data-popover-open]").forEach((n) => n.removeAttribute("data-popover-open"));
    }
  });
}

export function runViewTransition(updateFn, focusSelector = null) {
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const finishFocus = () => {
    if (focusSelector) document.querySelector(focusSelector)?.focus?.();
  };
  if (!document.startViewTransition || reduced) {
    updateFn();
    finishFocus();
    return;
  }
  const vt = document.startViewTransition(() => updateFn());
  vt.finished.finally(finishFocus);
}
