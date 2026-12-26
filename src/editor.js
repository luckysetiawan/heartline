(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const all = (selector) => [...document.querySelectorAll(selector)];
  const { round, clamp, presets, widths, heightFor } = Overlay;
  const dialog = $('#dialog');
  const maxRows = 16;
  let model = Overlay.project();
  const initialProject = JSON.stringify(model);
  const defaultStatusOptions = model.rows.find((row) => row.label === 'Status')?.options;
  let toastTimer, downloadURL, abort, exampleUndo;
  const preview = createPreview({ getProject: () => model, notify, $, all });
  const { redraw, seekAfterEdit, pause, showRow, resetPreview } = preview;
  const esc = (text) =>
    String(text).replace(
      /[&<>"']/g,
      (c) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[c],
    );
  function notify(message, undo) {
    clearTimeout(toastTimer);
    exampleUndo = false;
    const toast = $('#toast');
    toast.textContent = message;
    if (undo) {
      const button = document.createElement('button');
      button.textContent = 'Undo';
      button.onclick = () => {
        undo();
        toast.hidden = true;
      };
      toast.append(button);
    }
    toast.hidden = false;
    toastTimer = setTimeout(() => (toast.hidden = true), undo ? 6500 : 3400);
  }
  // Restoring a whole example would overwrite edits made after loading it.
  function invalidateExample() {
    if (!exampleUndo) return;
    exampleUndo = false;
    const toast = $('#toast');
    toast.hidden = true;
    toast.textContent = '';
  }
  const editor = $('.editor');
  editor.oninput = invalidateExample;
  editor.onchange = invalidateExample;

  // Use a normal overlay only on browsers without native modal dialogs.
  let backdrop, previousFocus;
  if (typeof dialog.showModal !== 'function') {
    backdrop = document.createElement('div');
    backdrop.hidden = true;
    backdrop.className = 'dialog-backdrop';
    document.body.append(backdrop);
    backdrop.append(dialog);
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    backdrop.onclick = (e) => {
      if (e.target === backdrop) dismiss();
    };
    document.addEventListener('keydown', (e) => {
      if (backdrop.hidden) return;
      if (e.key === 'Escape') dismiss();
      if (e.key === 'Tab') {
        const items = [...dialog.querySelectorAll('button, input, select, textarea, a[href]')]
          .filter((el) => !el.disabled);
        const first = items[0];
        const last = items[items.length - 1];
        if (e.target === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    });
  }
  function modal(title, html) {
    pause();
    $('#dialog-title').textContent = title;
    $('#dialog-content').innerHTML = html;
    if (!backdrop) return dialog.showModal();
    previousFocus = document.activeElement;
    backdrop.hidden = false;
    dialog.setAttribute('open', '');
    ($('dialog [autofocus]') || $('#close')).focus();
  }
  function dismiss() {
    if (abort) abort.abort();
    if (!backdrop) return dialog.close();
    dialog.removeAttribute('open');
    backdrop.hidden = true;
    dialog.onclose();
    previousFocus?.focus();
  }
  $('#close').onclick = dismiss;
  dialog.oncancel = (event) => {
    event.preventDefault();
    dismiss();
  };
  dialog.onclick = (event) => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (
      event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom
    )
      dismiss();
  };
  dialog.onclose = () => {
    if (downloadURL) {
      const url = downloadURL;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      downloadURL = null;
    }
  };

  // Reveal fields
  const rows = $('#rows');
  function renderFields() {
    invalidateExample();
    preview.updateTiming();
    // Undo can restore fields after the user has switched to Timing.
    if (!$('#timing').hidden) renderTimes();
    rows.innerHTML = model.rows
      .map((row) => {
        const name = esc(row.label);
        return `<div class="row">
        <button class="handle" aria-label="Reorder ${name}" title="Drag or use the up and down arrows to reorder">${icon('grip')}</button>
        <button class="row-label" title="Edit label and random choices" aria-label="Edit ${name} field">${icon(row.icon)}<span>${name}</span>${icon('edit')}</button>
        <input type="text" aria-label="${name}" value="${esc(row.value)}" placeholder="Your answer" maxlength="40" autocomplete="off">
        <button class="remove" aria-label="Remove ${name}" title="Remove field" ${model.rows.length === 1 ? 'disabled' : ''}>${icon('x')}</button>
      </div>`;
      })
      .join('');
    [...rows.children].forEach((node, i) => {
      node.querySelector('.row-label').onclick = () => editRow(i);
      node.querySelector('.remove').onclick = () => {
        const [removed] = model.rows.splice(i, 1);
        renderFields();
        showRow(i);
        notify(removed.label + ' removed', () => {
          if (model.rows.length >= maxRows) return;
          model.rows.splice(i, 0, removed);
          renderFields();
          showRow(i);
        });
      };
      const input = node.querySelector('input');
      input.onfocus = () => showRow(i);
      input.oninput = () => {
        model.rows[i].value = input.value;
        showRow(i, true);
      };
      const handle = node.querySelector('.handle');
      handle.onkeydown = (e) => {
        if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        move(i, clamp(i + (e.key === 'ArrowUp' ? -1 : 1), 0, model.rows.length - 1));
      };
      handle.onpointerdown = (e) => drag(e, node, handle, i);
    });
    $('#add').disabled = model.rows.length >= maxRows;
    $('#add').innerHTML =
      icon('plus') + ($('#add').disabled ? maxRows + ' field limit' : 'Add field');
  }
  function move(from, to) {
    if (from === to) {
      rows.children[from].classList.remove('dragging');
      for (const row of rows.children) row.style.transform = '';
      return;
    }
    const [item] = model.rows.splice(from, 1);
    model.rows.splice(to, 0, item);
    renderFields();
    showRow(to);
    rows.children[to].querySelector('.handle').focus({ preventScroll: true });
  }
  function drag(event, node, handle, i) {
    if (event.button !== 0 || event.isPrimary === false || model.rows.length < 2) return;
    const startY = event.clientY + window.scrollY;
    const height = node.getBoundingClientRect().height;
    const tabs = $('.tabs');
    let target = i, pointerY, animation;
    let last = performance.now();
    handle.setPointerCapture(event.pointerId);
    node.classList.add('dragging');
    function position() {
      const dy = clamp(
        pointerY + window.scrollY - startY,
        -height * i,
        (model.rows.length - i - 1) * height,
      );
      target = i + Math.round(dy / height);
      [...rows.children].forEach((sibling, j) => {
        let shift = 0;
        if (i < j && j <= target) shift = -height;
        if (i > j && j >= target) shift = height;
        sibling.style.transform = 'translateY(' + (i === j ? dy : shift) + 'px)';
      });
    }
    // Keep moving under a stationary finger, including below the sticky tabs.
    function scroll(now) {
      if (!node.isConnected) return;
      const top = Math.max(0, tabs.getBoundingClientRect().bottom);
      const bottom = window.innerHeight;
      const edge = clamp((bottom - top) / 4, 1, 64);
      const distance = pointerY - clamp(pointerY, top + edge, bottom - edge);
      const step = clamp(distance / edge, -1, 1) * clamp(now - last, 4, 32) * 0.6;
      const box = rows.getBoundingClientRect();
      const before = window.scrollY;
      if (step < 0 && box.top < top) window.scrollBy(0, Math.max(step, box.top - top));
      if (step > 0 && box.bottom > bottom) window.scrollBy(0, Math.min(step, box.bottom - bottom));
      last = now;
      animation = null;
      if (window.scrollY !== before) {
        position();
        animation = requestAnimationFrame(scroll);
      }
    }
    handle.onpointermove = (e) => {
      pointerY = e.clientY;
      position();
      if (animation == null) animation = requestAnimationFrame(scroll);
    };
    handle.onpointercancel = () => {
      cancelAnimationFrame(animation);
      target = i;
    };
    handle.onlostpointercapture = () => {
      cancelAnimationFrame(animation);
      handle.onpointermove = null;
      move(i, target);
    };
  }
  // Only a standalone range uses numeric sampling. Lists keep their literal entries.
  function choiceRange(options) {
    const match = options.trim().match(/^(\d+)\s*[-–]\s*(\d+)\s*(cm|kg|%)?$/i);
    if (!match) return null;
    const [, start, end, unit = ''] = match;
    const suffix = unit && unit !== '%' ? ' ' + unit.toLowerCase() : unit;
    return { min: Number(start), max: Number(end), suffix };
  }

  function randomAnswer({ label, options }) {
    const range = choiceRange(options);
    if (range) {
      const { min, max, suffix } = range;
      const next = min + Math.floor(Math.random() * (max - min + 1));
      return next + suffix;
    }
    const choices = options
      .split(/[,\n]/)
      .map((s) => s.trim().slice(0, 40))
      .filter(Boolean);
    if (!choices.length) return;
    const draw = Math.random();
    if (label === 'Status' && options === defaultStatusOptions) {
      // Reserve half the draws for Single and split the rest evenly.
      if (draw < 0.5) return 'Single';
      const others = choices.filter((choice) => choice !== 'Single');
      return others[Math.floor((draw * 2 - 1) * others.length)];
    }
    return choices[Math.floor(draw * choices.length)];
  }

  function editRow(i) {
    const adding = i === model.rows.length;
    const row = model.rows[i] ?? {
      label: '',
      value: '',
      options: '',
      icon: 'star',
    };
    modal(
      adding ? 'Add field' : 'Edit field',
      `
      <form id="field-form">
        <label>Field label<input type="text" name="label" maxlength="22" required pattern=".*\\S.*" placeholder="Hobby" value="${esc(row.label)}" autofocus></label>
        <label>Answer<input type="text" name="answer" maxlength="40" placeholder="Cooking" value="${esc(row.value)}"></label>
        <label>Random choices<textarea name="options" maxlength="800" placeholder="Cooking, Gaming, Sleeping">${esc(row.options)}</textarea></label>
        <p class="note">Separate choices with commas or enter one whole-number range, like 18–65, 150–200 cm, 40–120 kg or 0–100%. Answers can repeat. Leave blank to keep the current answer.</p>
        <button type="submit" class="primary">${adding ? 'Add field' : 'Save changes'}</button>
      </form>`,
    );
    const options = $('#field-form textarea');
    options.oninput = () => {
      const range = choiceRange(options.value);
      const invalid = range && (range.min > range.max || !Number.isSafeInteger(range.max + 1));
      options.setCustomValidity(invalid ? 'Enter a valid range from the smaller number to the larger one.' : '');
    };
    $('#field-form').onsubmit = (e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      model.rows[i] = {
        ...row,
        label: data.get('label').trim(),
        value: data.get('answer').trim(),
        options: data.get('options'),
      };
      dismiss();
      renderFields();
      rows.children[i].querySelector('input').focus({ preventScroll: true });
    };
  }
  $('#add').onclick = () => editRow(model.rows.length);
  function syncAnswers() {
    model.rows.forEach((row, i) => {
      rows.children[i].querySelector('input').value = row.value;
    });
  }
  $('#randomize').onclick = () => {
    const previous = new Map();
    let hasChoices = false;
    for (const row of model.rows) {
      const next = randomAnswer(row);
      if (next === undefined) continue;
      hasChoices = true;
      if (next === row.value) continue;
      previous.set(row, { next, old: row.value });
      row.value = next;
    }
    if (!hasChoices) return notify('Click a field label to add more random choices.');
    if (!previous.size) return notify('The same answers came up again.');
    syncAnswers();
    showRow(2);
    notify('Answers randomized', () => {
      previous.forEach(({ next, old }, row) => {
        if (row.value === next) row.value = old;
      });
      syncAnswers();
      redraw();
    });
  };

  // Style and timing share the same range control presentation.
  function syncRange(input) {
    input.value = model[input.id];
    const range = input.nextElementSibling;
    range.style.setProperty('--steps', Math.round((input.max - input.min) / (input.step || 1)));
    range.style.setProperty('--progress', rangeProgress(input));
    const unit = ['position', 'scale'].includes(input.id) ? '%' : ' s';
    $('output[for=' + input.id + ']').textContent = input.value + unit;
  }
  function renderStyle() {
    all('[data-preset]').forEach((el) =>
      el.setAttribute('aria-pressed', el.dataset.preset === model.preset),
    );
    const example = Overlay.project(model.preset);
    $('#example').textContent =
      'Load example fields and timing (' + Overlay.schedule(example).duration + ' s)';
    $('#title').value = model.title;
    $('#title').disabled = !model.showTitle;
    $('#show-title').checked = model.showTitle;
    const zigzag = model.preset === 'zigzag';
    const position = $('#position');
    position.min = zigzag ? 25 : 23;
    position.max = zigzag ? 85 : 73;
    $('label[for=position]').textContent = zigzag ? 'Vertical position' : 'Horizontal position';
    syncRange(position);
    syncRange($('#scale'));
    syncColor();
  }
  function syncColor() {
    $('#color').value = model.color;
    all('[data-color]').forEach((el) =>
      el.setAttribute('aria-pressed', el.dataset.color === model.color),
    );
    const custom = $('.custom-color');
    custom.classList.toggle('active', !$('[data-color][aria-pressed=true]'));
    custom.style.setProperty('--swatch', model.color);
  }
  all('[data-preset]').forEach(
    (el) =>
      (el.onclick = () => {
        invalidateExample();
        model.preset = el.dataset.preset;
        Object.assign(model, presets[model.preset]);
        renderStyle();
        seekAfterEdit(0);
      }),
  );
  $('#example').onclick = () => {
    const previous = model;
    const time = preview.time;
    const { rows, delay, interval, hold, title } = Overlay.project(model.preset);
    model = { ...model, rows, delay, interval, hold, title };
    renderFields();
    selectTab(tabs[0]);
    seekAfterEdit(0);
    notify('Example loaded', () => {
      model = previous;
      renderFields();
      if (!$('#style').hidden) renderStyle();
      seekAfterEdit(time);
    });
    exampleUndo = true;
  };
  const swatches = {
    Pink: presets.heart.color,
    Red: presets.zigzag.color,
    Yellow: presets.vertical.color,
    Mint: '#11cba4',
    Blue: '#3991ff',
    Purple: '#a16afa',
    Black: '#211e27',
  };
  function setColor(color) {
    invalidateExample();
    model.color = color;
    syncColor();
    redraw();
  }
  for (const [name, color] of Object.entries(swatches)) {
    const button = document.createElement('button');
    button.title = name;
    button.setAttribute('aria-label', name);
    button.style.setProperty('--swatch', color);
    button.dataset.color = color;
    button.innerHTML = icon('check');
    button.onclick = () => setColor(color);
    $('#colors').insertBefore(button, $('.custom-color'));
  }
  $('#color').oninput = (e) => setColor(e.target.value);
  $('#title').oninput = (e) => {
    model.title = e.target.value;
    redraw();
  };
  $('#show-title').onchange = (e) => {
    model.showTitle = e.target.checked;
    $('#title').disabled = !model.showTitle;
    redraw();
  };
  function evenly() {
    model.rows.forEach((row) => delete row.seconds);
  }
  $('#even').onclick = () => {
    invalidateExample();
    evenly();
    preview.updateTiming();
    syncTimes();
    seekAfterEdit(0);
  };

  const tabList = $('[role=tablist]');
  const tabs = all('[role=tab]');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');

  function updateRange(input, time = input.id === 'delay' ? 0 : preview.time) {
    model[input.id] = input.valueAsNumber;
    syncRange(input);
    if (input.closest('#timing')) {
      preview.updateTiming();
      if (input.id !== 'hold') syncTimes();
    }
    seekAfterEdit(time, true);
  }

  // A cancelled interval drag must also restore individually edited reveal times.
  function rangeGesture(input, track) {
    const initial = input.value;
    const time = preview.time;
    let changed = false;
    const overrides = input.id === 'interval'
      ? model.rows.filter((row) => row.seconds != null).map((row) => [row, row.seconds])
      : [];
    const bounds = track.getBoundingClientRect();
    const center = bounds.left + bounds.width * rangeProgress(input);
    const radius = track.firstElementChild.offsetWidth / 2;
    return {
      adjust(x, tap) {
        if (tap && Math.abs(x - center) <= radius) return;
        const fraction = clamp((x - bounds.left) / bounds.width, 0, 1);
        // Let the native input apply its own min, max and step.
        input.valueAsNumber = +input.min + fraction * (input.max - input.min);
        if (input.valueAsNumber === model[input.id]) return;
        changed = true;
        // Defer invalidating undo until a real change is committed.
        input.dispatchEvent(new Event('input'));
      },
      finish(commit) {
        if (!changed) return;
        if (commit && input.value !== initial) {
          input.dispatchEvent(new Event('change', { bubbles: true }));
          return;
        }
        input.value = initial;
        for (const [row, seconds] of overrides) row.seconds = seconds;
        updateRange(input, time);
      },
    };
  }

  // Only settings sliders delegate value changes to their glass surface.
  // The playhead keeps native seeking and shares just the drag animation.
  function setupGlass(control, surface, input) {
    const isTabs = control === tabList;
    control.onpointerdown = (event) => {
      if (!event.isPrimary || event.button !== 0 || surface.classList.contains('held')) return;
      const touch = event.pointerType !== 'mouse';
      if (input && !touch) {
        event.preventDefault();
        input.focus({ preventScroll: true });
      }
      const range = input && rangeGesture(input, surface);
      const bounds = control.getBoundingClientRect();
      const distance = isTabs ? tabs[0].offsetWidth : bounds.width / 2;
      const endEvents = ['pointerup', 'pointercancel', 'blur', 'visibilitychange', 'resize'];
      let last = event.clientX, pull = 0, sliding = false, scrolling = false;
      surface.classList.add('held');
      if (input) {
        control.setPointerCapture(event.pointerId);
        if (!touch) range.adjust(event.clientX, true);
      }

      function tabPosition(x) {
        const offset = (x - bounds.left - bounds.width / 2) / distance;
        return clamp((tabs.length - 1) / 2 + offset, 0, tabs.length - 1);
      }
      function move(e) {
        if (e.pointerId !== event.pointerId || scrolling) return;
        if (!sliding) {
          const dx = Math.abs(e.clientX - event.clientX);
          const dy = Math.abs(e.clientY - event.clientY);
          if (touch && dy >= 8 && dy >= dx) {
            scrolling = true;
            return;
          }
          if (dx < (touch ? 8 : isTabs ? 4 : 1)) return;
          sliding = true;
          // Capture on the strip so a drag cannot also click the starting tab.
          if (isTabs) control.setPointerCapture(e.pointerId);
          surface.classList.add('sliding');
        }
        if (input) range.adjust(e.clientX, false);
        else if (isTabs) surface.style.setProperty('--drag', tabPosition(e.clientX));
        if (!motion.matches) return;
        // Ease toward the drag direction by distance, independent of event rate.
        const delta = (e.clientX - last) / distance;
        last = e.clientX;
        pull += (Math.sign(delta) - pull) * (1 - Math.exp(-4 * Math.abs(delta)));
        surface.style.setProperty('--pull', pull);
      }
      function release(e) {
        if (e.pointerId != null && e.pointerId !== event.pointerId) return;
        window.removeEventListener('pointermove', move);
        for (const type of endEvents) window.removeEventListener(type, release);
        surface.classList.remove('held', 'sliding');
        surface.style.removeProperty('--pull');
        surface.style.removeProperty('--drag');
        const commit = e.type === 'pointerup' && !scrolling;
        if (input) {
          if (commit) range.adjust(e.clientX, !sliding);
          range.finish(commit);
        } else if (isTabs && sliding && commit) {
          const next = tabs[Math.round(tabPosition(e.clientX))];
          selectTab(next);
          next.focus({ preventScroll: true });
        }
      }
      window.addEventListener('pointermove', move);
      for (const type of endEvents) window.addEventListener(type, release);
    };
  }
  setupGlass(tabList, tabList);
  const timeline = $('#timeline');
  setupGlass(timeline, timeline.nextElementSibling);
  all('.setting input[type=range]').forEach((input) => {
    input.insertAdjacentHTML(
      'afterend',
      '<span class="range" aria-hidden="true"><span class="track"><span class="glass"></span></span></span>',
    );
    const range = input.nextElementSibling;
    setupGlass(range, range.firstElementChild, input);
    input.oninput = () => {
      if (input.id === 'interval') evenly();
      updateRange(input);
    };
  });
  function syncTimes() {
    const { times } = preview.timing;
    const delay = $('#delay');
    all('#times input').forEach((input, i) => {
      input.min = i ? round(times[i - 1] + 0.4) : delay.min;
      input.max = i ? round(times[i - 1] + 12) : delay.max;
      input.value = times[i];
    });
    $('#even').disabled = !model.rows.some((row, i) => i < times.length - 1 && row.seconds != null);
  }
  function renderTimes() {
    all('#timing input[type=range]').forEach(syncRange);
    $('#times').innerHTML = model.rows
      .map(
        (row) => `
      <div class="line time-row">
        <button class="jump" title="Preview this reveal"><span>${esc(row.label)}</span></button>
        <input type="number" inputmode="decimal" aria-label="${esc(row.label)} reveal time in seconds" step=".1">
      </div>`,
      )
      .join('');
    all('.time-row').forEach((el, i) => {
      el.querySelector('button').onclick = () => showRow(i);
      el.querySelector('input').onchange = (e) => {
        const { times } = preview.timing;
        const input = e.target;
        const value =
          input.value === '' ? times[i] : round(clamp(+input.value, +input.min, +input.max));
        if (value !== +input.value) notify('Time adjusted to fit the reveal range.');
        if (i === 0) {
          model.delay = value;
          syncRange($('#delay'));
        } else model.rows[i - 1].seconds = round(value - times[i - 1]);
        preview.updateTiming();
        syncTimes();
        showRow(i);
      };
    });
    syncTimes();
  }
  function selectTab(tab) {
    const changed = tab.getAttribute('aria-selected') !== 'true';
    // Remember the sticky strip's position before the browser anchors the new content.
    const tabsTop = tabList.parentElement.getBoundingClientRect().top;
    tabList.style.setProperty('--selection', tabs.indexOf(tab));
    tabs.forEach((item) => {
      const active = item === tab;
      item.setAttribute('aria-selected', active);
      item.tabIndex = active ? 0 : -1;
      $('#' + item.getAttribute('aria-controls')).hidden = !active;
    });
    if (tab.id === 'tab-style') renderStyle();
    if (tab.id === 'tab-timing') renderTimes();
    if (changed) {
      const offset = editor.getBoundingClientRect().top - tabsTop;
      if (Math.abs(offset) >= 1) window.scrollBy(0, offset);
    }
  }
  tabs.forEach((tab, i) => {
    tab.onclick = () => selectTab(tab);
    tab.onkeydown = (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
      selectTab(next);
      next.focus();
    };
  });

  // Check the current project on departure so undo and reset clear the warning.
  for (const link of all('.portfolio-link')) {
    link.onclick = (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (!preview.hasBackground && JSON.stringify(model) === initialProject) return;
      event.preventDefault();
      modal(
        'Leave Heartline?',
        `<p>Leaving for the portfolio will discard your edits and clear any preview media.</p>
        <button id="stay" class="primary" autofocus>Keep editing</button>
        <button id="leave">Discard and leave</button>`,
      );
      $('#stay').onclick = dismiss;
      $('#leave').onclick = () => location.assign(link.href);
    };
  }
  $('#reset').onclick = () => {
    modal(
      'Reset overlay?',
      `<p>This will restore the original fields, answers, style and timing, and return the preview to a transparent background.</p>
      <button class="primary" id="confirm-reset">Reset overlay</button>`,
    );
    $('#confirm-reset').onclick = () => {
      dismiss();
      $('#toast').hidden = true;
      model = Overlay.project();
      renderFields();
      selectTab(tabs[0]);
      resetPreview();
    };
  };
  $('#help').onclick = () => {
    modal(
      'Help',
      `
    <p>Create a personalized reveal animation for your video.</p>
    <ol>
      <li><strong>Set your answers.</strong> Type directly into the fields. Click a label to rename it or edit its random choices. Drag the dots to change the order.</li>
      <li><strong>Choose a style.</strong> Pick Hearts, the yellow Vertical track or the red Zigzag track. Each has optional example fields and timing. Adjust the title, color, size and position.</li>
      <li><strong>Rehearse the reveals.</strong> Use Background to preview your own footage. In Timing, changing one reveal time shifts the following answers with it. Replay from the start with the circular arrow.</li>
      <li><strong>Layer the video.</strong> Export the overlay and place it on the track above your recording in a 9:16 project. Align the starts of both clips. Only the animation is exported.</li>
    </ol>
    <p class="note">Your files stay on this device. Reloading the page clears your edits.</p>
    <button class="primary" id="got-it">Got it</button>`,
    );
    $('#got-it').onclick = dismiss;
  };

  // Export an immutable snapshot on a separate transparent surface.
  const dimensions = (width) => width + ' x ' + heightFor(width);
  $('#export').onclick = () => {
    modal(
      'Export overlay',
      `
      <p>${preview.timing.duration} seconds - 9:16 portrait - ${VideoOutput.fps} fps</p>
      <label>Format<select id="format">
        <option value="mov">MOV - Transparent</option>
        <option value="webm">WebM - Transparent</option>
        <option value="mp4">MP4 - Green screen</option>
      </select></label>
      <p class="note" id="format-info"></p>
      <label>Resolution<select id="resolution">
        <option value="${widths.fullHD}">${dimensions(widths.fullHD)} - Full HD</option>
        <option value="${widths.hd}">${dimensions(widths.hd)} - HD</option>
      </select></label>
      <p class="note">Your preview background and audio are excluded.</p>
      <button class="primary" id="download">${icon('download')} Download overlay</button>`,
    );
    const format = $('#format');
    const resolution = $('#resolution');
    const hints = {
      mov: 'Lossless QuickTime Animation with alpha. Use this for editors that support MOV with transparency.',
      webm: 'A smaller VP9 file with alpha. If your editor shows a black background, try MOV or the green screen option.',
      mp4: 'For editors without alpha support. Use chroma key in your video editor to remove the green background.',
    };
    async function checkFormat() {
      const selected = format.value;
      const w = +resolution.value;
      const full = w === widths.fullHD;
      const threshold = (selected === 'mov' ? 25 : 60) * (full ? 1 : 2);
      const longExport = preview.timing.duration >= threshold;
      let hint = hints[selected];
      if (longExport) {
        hint += ' Long exports can use a lot of memory.';
        if (full) hint += ' Choose HD to reduce memory use.';
      }
      $('#format-info').textContent = hint;
      const button = $('#download');
      button.disabled = true;
      const supported = await VideoOutput.supported(selected, w);
      if (format.value !== selected || +resolution.value !== w || !button.isConnected) return;
      $('#format-info').classList.toggle('warning', longExport || !supported);
      if (!supported)
        $('#format-info').textContent =
          'This browser can\'t encode that format at this resolution. Choose MOV or try another browser.';
      button.disabled = !supported;
    }
    format.onchange = resolution.onchange = checkFormat;
    checkFormat();
    $('#download').onclick = () => download(format.value, +resolution.value);
  };
  async function download(type, width) {
    const project = { ...model, rows: model.rows.map((row) => ({ ...row })) };
    const controller = new AbortController();
    abort = controller;
    const signal = controller.signal;
    const content = $('#dialog-content');
    $('#dialog-title').textContent = 'Rendering overlay';
    content.innerHTML = `<p id="progress-label">Preparing frames...</p>
      <progress aria-labelledby="progress-label" max="1" value="0"></progress>
      <p class="note">Keep this tab open while the video is being created.</p>
      <button class="primary" id="cancel-export">Cancel</button>`;
    $('#cancel-export').onclick = dismiss;
    try {
      const blob = await VideoOutput.encode(project, type, width, signal, (progress) => {
        if (signal.aborted) return;
        $('progress').value = progress;
        $('#progress-label').textContent = 'Rendering ' + Math.round(progress * 100) + '%';
      });
      if (signal.aborted) return;
      downloadURL = URL.createObjectURL(blob);
      $('#dialog-title').textContent = 'Your overlay is ready';
      content.innerHTML = `<p>${type.toUpperCase()} - ${dimensions(width)} - ${(blob.size / 1048576).toFixed(1)} MB</p>
        <p>Place the overlay above your recording and align both clips at the start. ${type === 'mp4' ? 'Use chroma key to remove the green background.' : 'If the background looks black in your editor, try the other transparent format or use green screen MP4.'}</p>
        <a class="button primary" download="my-next-relationship.${type}" href="${downloadURL}">${icon('download')} Save again</a>`;
      content.querySelector('a').click();
    } catch (error) {
      if (signal.aborted) return;
      console.error(error);
      $('#dialog-title').textContent = 'Couldn\'t finish the export';
      content.innerHTML =
        `<p>Try MOV at ${dimensions(widths.hd)} or shorten the animation. Your edits are still here.</p><button id="retry" class="primary">Export options</button>`;
      $('#retry').onclick = () => {
        dismiss();
        $('#export').click();
      };
    } finally {
      if (controller === abort) abort = null;
    }
  }
  renderFields();
  resetPreview();
})();
