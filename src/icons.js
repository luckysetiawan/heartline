/* Shared outline icons for editor controls and field labels. */
const icon = (() => {
  const paths = {
    lock: '<rect x="5" y="10" width="14" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    external: '<path d="M5 19 19 5M7 5h12v12"/>',
    up: '<path d="M12 21V3M4.5 10.5 12 3l7.5 7.5"/>',
    help: '<circle cx="12" cy="12" r="9.3"/><path d="M9.3 9.2a2.8 2.8 0 1 1 4.4 2.3Q12 12.6 12 14m0 3h.01"/>',
    reset: '<path d="M3 4v6h6M3.5 10a8.5 8.5 0 1 1 1.6 7"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
    upload: '<path d="M12 15V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
    image:
      '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="1.5"/><path d="m21 15-4-4q-1-1-2 0l-9 10"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    expand: '<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
    shrink: '<path d="M9 4v5H4m11-5v5h5M4 15h5v5m6 0v-5h5"/>',
    checker:
      '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M4 4h8v8H4zm8 8h8v8h-8z" stroke="none" fill="currentColor"/>',
    play: '<path fill="currentColor" stroke="none" d="M6.2 4Q6.2 1.8 8.3 3l13 7.6q2 1.4 0 2.8l-13 7.6q-2.1 1.2-2.1-1Z"/>',
    pause: '<path stroke-width="4.5" d="M8 5v14m8-14v14"/>',
    replay: '<path d="M4 9a8.5 8.5 0 1 0 2.5-3.8L4 8m0-5v6h6"/>',
    shuffle:
      '<path d="M3 6h2c6 0 8 12 14 12h2M18 15l3 3-3 3M3 18h2c2 0 4-2 5-3.5M14 9c1-1.5 2.5-3 5-3h2m-3-3 3 3-3 3"/>',
    plus: '<path d="M4 12h16M12 4v16"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    grip: '<path stroke-width="3.3" d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"/>',
    heart:
      '<path d="M20.2 5.4a5.5 5.5 0 0 0-7.7 0l-.5.6-.5-.6a5.5 5.5 0 0 0-7.7 7.8l8.2 7.6 8.2-7.6a5.5 5.5 0 0 0 0-7.8Z"/>',
    cake: '<path d="M4 20v-7q0-3 3-3h10q3 0 3 3v7M2 20h20M7 10V7m5 3V7m5 3V7M4 14q2 3 4 1t4 0 4 0 4-1M7 4V3m5 1V2m5 2V3"/>',
    ruler: '<path d="M2 15 15 2l7 7L9 22zM6 11l2 2m1-5 3 3m0-6 2 2"/>',
    weight:
      '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M6.5 8q5.5-4 11 0L15 12.5q-3-1.6-6 0zM12 11l1-2"/>',
    work: '<rect x="2" y="7" width="20" height="14" rx="3"/><path d="M8 7V5q0-2 2-2h4q2 0 2 2v2M2 12q10 4 20 0m-10 1v3"/>',
    globe:
      '<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.2" ry="9.5"/><path d="M3 12h18"/>',
    ring: '<circle cx="12" cy="14.5" r="7"/><path d="m12 8-5-5h10z"/>',
    letter: '<path d="M3 19 9 5h1l6 14M5 14h9m7-9v14"/>',
    star: '<path d="M12 2q1 9 10 10-9 1-10 10-1-9-10-10 9-1 10-10Z"/>',
    edit: '<path d="m4 15 12-12q1-1 2 0l3 3q1 1 0 2L9 20l-6 1zM14 5l5 5"/>',
    pipette: '<path d="m11 7 6 6M13 9l6-6q1-1 2 0t0 2l-6 6m-3-3-9 9v4h4l9-9"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
  };
  return (name) =>
    '<svg aria-hidden="true" class="icon" viewBox="0 0 24 24">' + paths[name] + '</svg>';
})();
document.querySelectorAll('[data-icon]').forEach((el) => {
  el.outerHTML = icon(el.dataset.icon);
});
