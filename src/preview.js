'use strict';

// Preview media lives in DOM layers. Only the overlay is drawn to the canvas.
function createPreview({ getProject, notify, $, all }) {
  const { clamp, schedule } = Overlay;
  const canvas = $('#picture');
  canvas.width = Overlay.widths.hd;
  canvas.height = Overlay.heightFor(canvas.width);
  const ctx = canvas.getContext('2d');
  const timeline = $('#timeline');
  const elapsed = $('#elapsed');
  const playButton = $('#play');
  const menu = $('#background-options');
  const photo = $('#photo');
  const video = $('#footage');

  let timing;
  let playhead = 0;
  let playback;
  let started, animation;
  let background = 'transparent';

  let mediaURL;
  // Preview and playback
  function timeLabel(n) {
    return Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0');
  }
  // Rebuild only when the field list or its timing changes.
  function updateTiming() {
    timing = schedule(getProject());
    const { duration } = timing;
    timeline.max = duration;
    $('#total').textContent = timeLabel(duration);
    $('.duration').textContent = duration + ' s';
  }
  function draw() {
    const model = getProject();
    playhead = clamp(playhead, 0, timing.duration);
    timeline.value = playhead;
    timeline.setAttribute('aria-valuetext', playhead.toFixed(1) + ' of ' + timing.duration + ' seconds');
    elapsed.textContent = timeLabel(playhead);
    fillRange(timeline);
    Overlay.draw(ctx, model, Overlay.sample(model, timing, playhead));
  }
  function syncVideo() {
    if (background === 'video' && video.readyState >= 1 && !Number.isNaN(video.duration)) {
      video.currentTime = Math.min(playhead, video.duration);
    }
  }
  function pause() {
    if (!playback) return;
    playback = null;
    cancelAnimationFrame(animation);
    video.pause();
    playButton.innerHTML = icon('play');
    playButton.setAttribute('aria-label', 'Play');
    playButton.title = 'Play';
  }
  function seek(t) {
    pause();
    playhead = t;
    draw();
    syncVideo();
  }
  function tick(now) {
    if (!playback) return;
    const before = playhead;
    if (playback.followVideo) {
      // Follow decoded footage through startup, seeking and buffering. Once
      // a shorter clip ends, keep its last frame and finish the animation.
      if (video.ended || playhead >= video.duration) {
        playback.followVideo = false;
        playhead = Math.max(playhead, video.duration);
        started = now - playhead * 1000;
      } else if (!video.seeking && video.readyState >= 2) {
        playhead = video.currentTime;
      }
    } else playhead = (now - started) / 1000;
    if (playhead !== before) draw();
    if (playhead >= timing.duration) pause();
    else animation = requestAnimationFrame(tick);
  }
  function play() {
    if (playback) return pause();
    if (playhead >= timing.duration - 0.01) seek(0);
    const followVideo = background === 'video' &&
      (Number.isNaN(video.duration) || playhead < video.duration);
    const session = { followVideo };
    playback = session;
    playButton.innerHTML = icon('pause');
    playButton.setAttribute('aria-label', 'Pause');
    playButton.title = 'Pause';
    started = performance.now() - playhead * 1000;
    if (followVideo) {
      // Start inside the user gesture even when metadata is still loading.
      syncVideo();
      video.play().catch((error) => {
        if (playback !== session || !session.followVideo) return;
        pause();
        if (error.name !== 'AbortError') notify('This video can\'t play in your browser.');
      });
    }
    animation = requestAnimationFrame(tick);
  }
  video.onpause = () => {
    if (playback?.followVideo && video.paused && !video.ended && playhead < video.duration) pause();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
  function showRow(i) {
    const { times } = timing;
    seek(times[clamp(i, 0, times.length - 1)] + 0.15);
  }
  timeline.oninput = () => seek(+timeline.value);
  playButton.onclick = play;
  $('#restart').onclick = () => {
    seek(0);
    play();
  };
  canvas.onclick = () => {
    if (!menu.hidden) closeMenu();
    else play();
  };
  // The fixed preview leaves the grid and shortens the page on phones.
  let editorScrollY;
  function expand() {
    if (!document.body.classList.contains('expanded')) editorScrollY = window.scrollY;
    const expanded = document.body.classList.toggle('expanded');
    const button = $('#expand');
    button.innerHTML = icon(expanded ? 'shrink' : 'expand');
    button.title = expanded ? 'Exit expanded preview' : 'Expand preview';
    button.setAttribute('aria-label', button.title);
    $('.editor').inert = expanded;
    $('header').inert = expanded;
    if (!expanded) window.scrollTo(0, editorScrollY);
  }
  $('#expand').onclick = expand;
  $('#quick-preview').onclick = () => {
    expand();
    $('#expand').focus({ preventScroll: true });
  };
  const previewObserver = new IntersectionObserver(
    ([entry]) => {
      $('header').classList.toggle('offscreen-preview', entry.intersectionRatio < 0.6);
    },
    { threshold: 0.6 },
  );
  previewObserver.observe($('.screen'));
  document.addEventListener('keydown', (e) => {
    if ($('dialog[open]')) return;
    if (e.code === 'Space' && (e.target === document.body || e.target === timeline)) {
      e.preventDefault();
      if (!e.repeat) play();
    }
    if (e.key === 'Escape') {
      if (!menu.hidden) closeMenu();
      else if (document.body.classList.contains('expanded')) expand();
    }
  });

  // Preview-only media never gets drawn to the canvas.
  function closeMenu() {
    menu.hidden = true;
    $('#background').setAttribute('aria-expanded', 'false');
  }
  $('#background').onclick = () => {
    menu.hidden = !menu.hidden;
    $('#background').setAttribute('aria-expanded', !menu.hidden);
    if (!menu.hidden) menu.scrollIntoView({ block: 'nearest' });
  };
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#background,#background-options')) closeMenu();
  });
  function setBackground(type, file, retry = false) {
    pause();
    background = type;
    if (mediaURL) URL.revokeObjectURL(mediaURL);
    mediaURL = file ? URL.createObjectURL(file) : null;
    video.onloadedmetadata = null;
    video.onerror = photo.onerror = null;
    video.removeAttribute('src');
    video.load();
    video.hidden = type !== 'video';
    photo.hidden = type !== 'photo';
    if (type === 'photo') photo.src = mediaURL;
    else photo.removeAttribute('src');
    if (type === 'video') {
      video.onloadedmetadata = syncVideo;
      video.src = mediaURL;
    }
    if (file) {
      const media = type === 'video' ? video : photo;
      media.onerror = () => {
        if (retry) return setBackground(type === 'video' ? 'photo' : 'video', file);
        setBackground('transparent');
        notify('This file could not be previewed. Try a different photo or video.');
      };
    }
    all('[data-bg]').forEach((btn) =>
      btn.classList.toggle('active', btn.dataset.bg === (file ? 'upload' : type)),
    );
  }
  all('[data-bg]').forEach(
    (btn) =>
      (btn.onclick = () => {
        closeMenu();
        if (btn.dataset.bg === 'upload') $('#media').click();
        else setBackground(btn.dataset.bg);
      }),
  );
  $('#media').onchange = (e) => {
    const [file] = e.target.files;
    if (file) {
      const known = /^(video|image)\//.test(file.type);
      const isVideo = file.type.startsWith('video/') ||
        (!known && /\.(mp4|mov|m4v|webm|ogv|3gp|mkv|avi)$/i.test(file.name));
      setBackground(isVideo ? 'video' : 'photo', file, !known);
    }
    e.target.value = '';
  };

  function resetPreview() {
    setBackground('transparent');
    seek(0);
  }
  return {
    draw,
    seek,
    pause,
    showRow,
    resetPreview,
    updateTiming,
    get timing() {
      return timing;
    },
    get time() {
      return playhead;
    },
  };
}

function fillRange(input) {
  const pct = ((+input.value - input.min) / (input.max - input.min)) * 100;
  input.style.setProperty('--fill', pct + '%');
}
