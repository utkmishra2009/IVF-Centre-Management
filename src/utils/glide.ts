/**
 * Sliding selection indicators ("glide").
 *
 * One small observer for the whole app. Every tab strip, segmented control, the
 * sidebar and the mobile tab bar gets an indicator that slides to the selected item
 * instead of jumping. JS only measures and writes four CSS variables on the
 * container (--gx, --gy, --gw, --gh); the indicator itself is drawn in CSS
 * (styles/motion.css), so no component had to change. Without JS the controls keep
 * their static selected styling.
 */

/** Containers that get an indicator. */
const BOX = '.segmented, .psrc__mode, .tabs, .emr__tabs, .tabbar, .sidebar__nav, .palette__list';
/** The selected item inside a container. */
const ACTIVE = '[aria-pressed="true"], [aria-selected="true"], [aria-checked="true"], [aria-current="true"], [aria-current="page"]';

function place(box: HTMLElement) {
  const item = box.querySelector<HTMLElement>(ACTIVE);
  // A part of the item can be the visual target (the icon pill in the tab bar).
  const target = item?.querySelector<HTMLElement>('[data-glide-part]') ?? item;
  const o = target ? offsetIn(box, target) : null;
  if (!item || !o || o.w === 0 || box.clientWidth === 0) {
    box.removeAttribute('data-glide-on');
    return;
  }
  const s = box.style;
  s.setProperty('--gx', `${o.x}px`);
  s.setProperty('--gy', `${o.y}px`);
  s.setProperty('--gw', `${o.w}px`);
  s.setProperty('--gh', `${o.h}px`);
  const tint = item.style.getPropertyValue('--tile');
  if (tint) s.setProperty('--gt', tint);
  box.setAttribute('data-glide-on', '');
  // First placement lands without travelling from the corner; later moves slide.
  if (box.dataset.glide !== 'on') {
    box.dataset.glide = 'init';
    afterPaint(() => { box.dataset.glide = 'on'; });
  }
}

let installed = false;

export function installGlide() {
  if (installed || typeof window === 'undefined' || !('ResizeObserver' in window)) return;
  installed = true;
  const seen = new WeakSet<HTMLElement>();
  const ro = new ResizeObserver((entries) => entries.forEach((e) => place(e.target as HTMLElement)));
  let queued = false;
  const scan = () => {
    queued = false;
    document.querySelectorAll<HTMLElement>(BOX).forEach((box) => {
      if (!seen.has(box)) { seen.add(box); ro.observe(box); }
      place(box);
    });
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(scan); } };
  new MutationObserver(queue).observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['aria-pressed', 'aria-selected', 'aria-checked', 'aria-current'],
  });
  window.addEventListener('resize', queue);
  document.fonts?.ready.then(queue);
  queue();
}

/** An element's box inside a container's scrolling content, in px. */
export function offsetIn(box: HTMLElement, el: HTMLElement) {
  const b = box.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return {
    x: r.left - b.left - box.clientLeft + box.scrollLeft,
    y: r.top - b.top - box.clientTop + box.scrollTop,
    w: r.width,
    h: r.height,
  };
}

/** Run after the next paint — for "place now, animate from here on" switches. */
export function afterPaint(fn: () => void) {
  requestAnimationFrame(() => requestAnimationFrame(fn));
}
