/* Draw in full HD coordinates. Preview media stays outside the renderer. */
const Overlay = (() => {
  const fontFamily = getComputedStyle(document.documentElement).fontFamily;
  const widths = { fullHD: 1080, hd: 720 };
  const heightFor = (width) => (width * 16) / 9;
  const width = widths.fullHD;
  const height = heightFor(width);
  const center = width / 2;
  const presets = {
    heart: { color: '#ff3979', position: 30, showTitle: true },
    vertical: { color: '#ffd400', position: 28, showTitle: false },
    zigzag: { color: '#fb1438', position: 52, showTitle: true },
  };
  const examples = [
    ['Gender', 'Male', 'heart', 'Male, Female, Nonbinary'],
    ['Age', '25', 'cake', '21, 23, 24, 25, 27, 29, 30, 36, 42, 65'],
    [
      'Height',
      '183 cm',
      'ruler',
      '155 cm, 163 cm, 172 cm, 178 cm, 180 cm, 183 cm, 191 cm, 205 cm',
    ],
    ['Weight', '75 kg', 'weight', '52 kg, 60 kg, 68 kg, 72 kg, 75 kg, 80 kg, 90 kg'],
    [
      'Job',
      'Architect',
      'work',
      'Pilot, DJ, Architect, Chef, Doctor, Content creator, Barista, Detective, Astronaut, Unemployed',
    ],
    [
      'Nationality',
      'Italian',
      'globe',
      'Italian, Japanese, Brazilian, Indonesian, Dutch, Korean, Australian, Thai, French',
    ],
    [
      'Status',
      'Single',
      'ring',
      'Single, Divorced, It\'s complicated, Secretly engaged, Just ghosted',
    ],
    ['First letter', 'J', 'letter', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').join(', ')],
  ];
  const extraFields = [
    [
      'Personality',
      'Romantic',
      'heart',
      'Romantic, Shy, Chaotic, Funny, Confident, Introverted',
    ],
    ['Hobby', 'Cooking', 'star', 'Cooking, Gaming, Knitting, Hiking, Singing, Sleeping'],
    ['Compatibility', '83%', 'ring', '5%, 32%, 50%, 71%, 83%, 98%, 100%'],
  ];
  function project(preset = 'heart') {
    const zigzag = preset === 'zigzag';
    const fields = zigzag
      ? [
          examples[0],
          examples[1],
          examples[3],
          examples[2],
          extraFields[0],
          examples[4],
          ...extraFields.slice(1),
        ]
      : examples;
    const interval = { heart: 2, vertical: 4, zigzag: 1.8 }[preset];
    return {
      title: zigzag ? 'Your Next Relationship' : 'My Next Relationship',
      preset,
      ...presets[preset],
      scale: 100,
      delay: 1.5,
      interval,
      hold: zigzag ? 0.6 : 0,
      rows: fields.map(([label, value, icon, options]) => ({ label, value, icon, options })),
    };
  }
  const clamp = (n, min = 0, max = 1) => Math.max(min, Math.min(n, max));
  const round = (n) => Math.round(n * 10) / 10;
  function schedule(model) {
    let t = model.delay;
    const times = model.rows.map((_, i) => {
      if (i) t += model.rows[i - 1].seconds ?? model.interval;
      return round(t);
    });
    // Custom gaps apply only between reveals, never to the final hold.
    return { times, duration: round(t + model.interval + model.hold) };
  }

  // A marker travels between consecutive points. Pauses and the small bounce
  // at each stop are derived from absolute time, so seeking never rerolls.
  function sample(model, { times, duration }, time) {
    let index = times.length - 1;
    while (index >= 0 && times[index] > time) index--;
    // Point -1 starts the track without adding a field or revealing an answer.
    if (index < 0) return { index, offset: time / times[0] - 1, pop: 0 };
    const span = (times[index + 1] ?? duration) - times[index];
    const age = time - times[index];
    const hit = clamp(age / Math.min(0.32, span * 0.32));
    const pop = Math.sin(Math.PI * hit) * (1 - hit);
    let step = 0;
    if (index < times.length - 1) {
      const travel = model.preset === 'heart' ? Math.min(0.86, span * 0.48) : span * 0.82;
      const phase = clamp((age - span + travel) / travel);
      step = model.preset === 'heart' ? phase * phase * (3 - 2 * phase) : phase;
    }
    return { index, offset: index + step, pop };
  }

  function label(ctx, text, x, y, size, maxWidth, align = 'center', color = '#fff', title = false) {
    if (!text) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.font = `${title ? 1000 : 850} ${size}px ${fontFamily}`;
    const ratio = Math.min(1, maxWidth / Math.max(1, ctx.measureText(text).width));
    ctx.scale(ratio, Math.max(0.75, ratio));
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * (title ? 0.18 : 0.14);
    ctx.strokeStyle = title ? '#fff' : 'rgba(19,11,21,.9)';
    ctx.fillStyle = color;
    ctx.shadowColor = 'rgba(20,8,14,.40)';
    ctx.shadowOffsetY = title ? 6 : 3;
    ctx.shadowBlur = title ? 7 : 4;
    ctx.strokeText(text, 0, 0);
    ctx.shadowColor = 'transparent';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  function node(ctx, x, y, radius, color, heart = false, filled = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.shadowColor = '#17041255';
    ctx.shadowBlur = 7;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    if (!filled) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 9;
      ctx.stroke();
    }
    if (heart) {
      ctx.scale(radius / 50, radius / 50);
      ctx.beginPath();
      ctx.moveTo(0, 28);
      ctx.bezierCurveTo(-62, -10, -20, -45, 0, -20);
      ctx.bezierCurveTo(20, -45, 62, -10, 0, 28);
      ctx.fillStyle = '#fff';
      ctx.fill();
    }
    ctx.restore();
  }
  function line(ctx, points, start) {
    ctx.save();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 10;
    ctx.lineJoin = 'round';
    ctx.shadowColor = '#19081366';
    ctx.shadowBlur = 4;
    ctx.beginPath();
    if (start) ctx.moveTo(...start);
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.stroke();
    ctx.restore();
    if (start) node(ctx, ...start, 26, '#969499');
  }

  function upright(ctx, model, state) {
    const heart = model.preset === 'heart';
    const gap = heart ? 312 : 525;
    const x = (width / 100) * model.position;
    const anchor = heart ? 1055 : 810;
    const radius = heart ? 43 : 50;
    const yFor = (index) => Math.round(anchor + gap * (index - state.offset));
    const font = ((heart ? 51 : 46) * model.scale) / 100;
    const start = model.delay > 0 ? [x, yFor(-1)] : null;
    line(ctx, [[x, yFor(0)], [x, yFor(model.rows.length - 1)]], start);
    model.rows.forEach((row, i) => {
      const y = yFor(i);
      if (y < -80 || y > height + 80) return;
      const revealed = i <= state.index;
      const hit = i === state.index ? state.pop : 0;
      node(
        ctx,
        x,
        y,
        radius * (1 + hit * 0.32),
        revealed ? model.color : '#9a969d',
        heart && revealed,
      );
      label(ctx, row.label, x - radius - 29, y + 2, font, x - radius - 48, 'right');
      if (revealed || heart) {
        label(
          ctx,
          revealed ? row.value : '?',
          x + radius + 30,
          y + 2,
          font * (1 + hit * 0.18),
          width - x - radius - 51,
          'left',
        );
      }
    });
    if (state.index < 0 || state.offset !== state.index) {
      node(ctx, x, anchor, radius, model.color, heart, !heart);
    }
    // Fade scrolling rows before they can obscure a fixed title.
    if (model.showTitle && model.title) {
      const mask = ctx.createLinearGradient(0, 240, 0, 360);
      mask.addColorStop(0, 'transparent');
      mask.addColorStop(1, 'black');
      ctx.fillStyle = mask;
      ctx.globalCompositeOperation = 'destination-in';
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
  function sideways(ctx, model, state) {
    const { index, offset, pop } = state;
    const pointAt = (i) => [
      Math.round(center + (i - offset) * 463),
      Math.round((height / 100) * model.position + (i % 2 ? 72 : -72)),
    ];
    const points = model.rows.map((_, i) => pointAt(i));
    line(ctx, points, model.delay > 0 ? pointAt(-1) : null);
    model.rows.forEach((row, i) => {
      const [x, y] = points[i];
      if (x < -240 || x > width + 240) return;
      const revealed = i <= index;
      const scale = index === i ? 1 + pop * 0.25 : 1;
      node(ctx, x, y, 53 * scale, revealed ? model.color : '#969499');
      const final = revealed && i === model.rows.length - 1;
      const text = row.label + ': ' + (revealed ? row.value : '?');
      label(
        ctx,
        text,
        x,
        y - 107,
        ((49 * model.scale) / 100) * scale,
        446,
        'center',
        final ? model.color : '#fff',
        final,
      );
    });
    if (index < 0 || offset !== index) {
      const fromY = pointAt(index)[1];
      const y = fromY + (points[index + 1][1] - fromY) * (offset - index);
      node(ctx, center, y, 51, model.color);
    }
  }
  function draw(ctx, model, state) {
    ctx.save();
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.scale(ctx.canvas.width / width, ctx.canvas.height / height);
    if (model.preset === 'zigzag') sideways(ctx, model, state);
    else upright(ctx, model, state);
    if (model.showTitle) {
      label(ctx, model.title, center, 164, (85 * model.scale) / 100, 967, 'center', model.color, true);
    }
    ctx.restore();
  }
  return { project, presets, widths, heightFor, schedule, sample, draw, clamp, round };
})();
