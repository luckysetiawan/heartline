/* Draw in full HD coordinates. Preview media stays outside the renderer. */
const Overlay = (() => {
  const fontFamily = getComputedStyle(document.documentElement).fontFamily;
  const widths = { fullHD: 1080, hd: 720 };
  const heightFor = (width) => (width * 16) / 9;
  const width = widths.fullHD;
  const height = heightFor(width);
  const center = width / 2;
  const presets = {
    heart: { color: '#ff3979', position: 30 },
    vertical: { color: '#ffd400', position: 28 },
    zigzag: { color: '#fb1438', position: 52 },
  };
  const examples = [
    ['Gender', 'Female', 'heart', 'Male, Female'],
    ['Age', '22', 'cake', '18–65'],
    ['Height', '150 cm', 'ruler', '150–200 cm'],
    ['Weight', '45 kg', 'weight', '40–120 kg'],
    [
      'Job',
      'Advocate',
      'work',
      [
        'Accountant, Actor, Advocate, Animator, Architect, Artist, Astronaut, Author, Baker, Barista',
        'Carpenter, Chef, Civil engineer, Coach, Content creator, Counselor, Dentist, Detective, DJ, Doctor',
        'Electrician, Entrepreneur, Farmer, Fashion designer, Filmmaker, Firefighter, Florist',
        'Graphic designer, Journalist, Librarian, Mechanic, Missionary, Musician, Nurse, Paramedic',
        'Pastor, Pharmacist, Photographer, Pilot, Police officer, Professor, Psychologist, Researcher',
        'Social worker, Software developer, Teacher, Translator, Unemployed, Veterinarian, Youth leader',
      ].join(', '),
    ],
    [
      'Nationality',
      'Indonesian',
      'globe',
      [
        'American, Argentine, Australian, Austrian, Belgian, Brazilian, British, Cambodian, Canadian',
        'Chilean, Chinese, Colombian, Costa Rican, Danish, Dutch, Egyptian, Ethiopian, Filipino, Finnish',
        'French, German, Ghanaian, Greek, Indian, Indonesian, Irish, Italian, Jamaican, Japanese, Kenyan',
        'Korean, Lebanese, Malaysian, Mexican, Moroccan, Nepalese, New Zealander, Nigerian, Norwegian',
        'Peruvian, Polish, Portuguese, Romanian, Singaporean, South African, Spanish, Sri Lankan',
        'Swedish, Swiss, Thai, Turkish, Ugandan, Ukrainian, Vietnamese, Zimbabwean',
      ].join(', '),
    ],
    ['Status', 'Single', 'ring', "Single, Divorced, It's complicated, Widowed, Single parent"],
    ['First letter', 'A', 'letter', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').join(', ')],
  ];
  const extraFields = [
    [
      'Personality',
      'Extroverted',
      'heart',
      [
        'Adventurous, Affectionate, Ambitious, Calm, Caring, Chaotic, Cheerful, Compassionate',
        'Confident, Creative, Curious, Dependable, Easygoing, Encouraging, Extroverted, Faithful',
        'Friendly, Funny, Generous, Gentle, Honest, Humble, Introverted, Kind, Loyal, Optimistic',
        'Patient, Playful, Prayerful, Reflective, Romantic, Shy, Spontaneous, Thoughtful, Witty',
      ].join(', '),
    ],
    [
      'Hobby',
      'Photography',
      'star',
      [
        'Badminton, Baking, Basketball, Bible study, Birdwatching, Board games, Camping, Chess',
        'Choir, Cooking, Crochet, Cycling, Dancing, Drawing, Fishing, Gaming, Gardening, Guitar',
        'Hiking, Journaling, Knitting, Learning languages, Painting, Photography, Piano, Picnics',
        'Pottery, Reading, Running, Sewing, Singing, Sleeping, Soccer, Stargazing, Swimming',
        'Table tennis, Tennis, Traveling, Video editing, Volunteering, Woodworking, Writing',
      ].join(', '),
    ],
    ['Compatibility', '99%', 'ring', '0–100%'],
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
      showTitle: true,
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

  // For a fixed project, only these three values can change a frame.
  function frameChanged(previous, state) {
    return !previous || previous.index !== state.index ||
      previous.offset !== state.offset || previous.pop !== state.pop;
  }

  const labelFont = (size, title) => `${title ? 1000 : 850} ${size}px ${fontFamily}`;
  function label(ctx, text, x, y, size, maxWidth, align = 'center', color = '#fff', title = false) {
    if (!text) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.font = labelFont(size, title);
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

  const fadeStart = 240;
  const nodeScale = (hit) => 1 + hit * 0.32;
  const answerScale = (hit) => 1 + hit * 0.18;
  function uprightLayout(model) {
    const heart = model.preset === 'heart';
    const x = (width / 100) * model.position;
    const radius = heart ? 43 : 50;
    const font = ((heart ? 51 : 46) * model.scale) / 100;
    const gap = heart ? 312 : 525;
    const anchor = heart ? 1055 : 810;
    const rowY = (index, offset) => Math.round(anchor + gap * (index - offset));
    return { heart, x, radius, font, anchor, rowY, labelX: x - radius - 29, answerX: x + radius + 30 };
  }
  function upright(ctx, model, state) {
    const { heart, x, radius, font, anchor, rowY, labelX, answerX } = uprightLayout(model);
    const yFor = (index) => rowY(index, state.offset);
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
        radius * nodeScale(hit),
        revealed ? model.color : '#9a969d',
        heart && revealed,
      );
      label(ctx, row.label, labelX, y + 2, font, x - radius - 48, 'right');
      if (revealed || heart) {
        label(
          ctx,
          revealed ? row.value : '?',
          answerX,
          y + 2,
          font * answerScale(hit),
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
      // Clip destination-in so pixels below the fade are left untouched.
      const fadeEnd = 360;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, fadeEnd);
      ctx.clip();
      const mask = ctx.createLinearGradient(0, fadeStart, 0, fadeEnd);
      mask.addColorStop(0, 'transparent');
      mask.addColorStop(1, 'black');
      ctx.fillStyle = mask;
      ctx.globalCompositeOperation = 'destination-in';
      ctx.fillRect(0, 0, width, fadeEnd);
      ctx.restore();
    }
  }

  const zigzag = {
    rise: 72,
    radius: 53,
    labelLift: 107,
    y: (model) => (height / 100) * model.position,
    size: (model) => (49 * model.scale) / 100,
    bounce: (pop) => 1 + pop * 0.25,
    text: (row, revealed) => row.label + ': ' + (revealed ? row.value : '?'),
  };

  // Upright tracks scroll vertically, but the labels and answers stay in
  // fixed columns. Measure at maximum bounce before any text compression.
  function uprightBounds(ctx, model) {
    const { heart, font, radius, anchor, rowY, labelX, answerX } = uprightLayout(model);
    let left = labelX, right = answerX;
    let extent = Math.max(radius * nodeScale(1), font * answerScale(1));
    function measure(value, x) {
      if (!value) return;
      const text = ctx.measureText(value);
      left = Math.min(left, x - text.actualBoundingBoxLeft, x === labelX ? x - text.width : x);
      right = Math.max(right, x + text.actualBoundingBoxRight, x === answerX ? x + text.width : x);
      extent = Math.max(extent, text.actualBoundingBoxAscent, text.actualBoundingBoxDescent);
    }
    ctx.font = labelFont(font);
    ctx.textAlign = 'right';
    for (const row of model.rows) measure(row.label, labelX);
    ctx.font = labelFont(font * answerScale(1));
    ctx.textAlign = 'left';
    if (heart) measure('?', answerX);
    for (const row of model.rows) measure(row.value, answerX);
    // During a bounce only the current row changes. While scrolling, cover
    // both positions of the track, including the optional starting marker.
    const first = model.delay > 0 ? -1 : 0;
    const last = model.rows.length - 1;
    function span(previous, state) {
      if (previous.offset === state.offset) return [anchor - extent, anchor + extent];
      return [rowY(first, state.offset) - extent, rowY(last, previous.offset) + extent];
    }
    const top = model.showTitle && model.title ? fadeStart : 0;
    return { left, right, top, bottom: height, span: Number.isFinite(extent) ? span : null };
  }

  function zigzagBounds(ctx, model) {
    const size = zigzag.size(model) * zigzag.bounce(1);
    let above = size, below = size;
    model.rows.forEach((row, i) => {
      for (const revealed of [false, true]) {
        const final = revealed && i === model.rows.length - 1;
        ctx.font = labelFont(size, final);
        const metrics = ctx.measureText(zigzag.text(row, revealed));
        above = Math.max(above, metrics.actualBoundingBoxAscent);
        below = Math.max(below, metrics.actualBoundingBoxDescent);
      }
    });
    const { rise, radius, labelLift } = zigzag;
    const y = zigzag.y(model);
    const top = y - rise - labelLift - above;
    const extent = Math.max(radius * zigzag.bounce(1), below - labelLift);
    return { left: 0, right: width, top, bottom: y + rise + extent };
  }

  // Include shadows, outlines and font rounding in output pixels. Fall back
  // to the full frame when the browser cannot measure the glyph bounds.
  function motionBounds(ctx, model) {
    const canvas = ctx.canvas;
    ctx.save();
    ctx.textBaseline = 'middle';
    const { left, right, top, bottom, span } = model.preset === 'zigzag'
      ? zigzagBounds(ctx, model) : uprightBounds(ctx, model);
    ctx.restore();
    if (!Number.isFinite(left + right + top + bottom))
      return { x: 0, y: 0, width: canvas.width, height: canvas.height };
    const scale = canvas.height / height;
    const padding = 48;
    const x = Math.max(0, Math.floor(left * scale) - padding);
    const w = Math.min(canvas.width, Math.ceil(right * scale) + padding) - x;
    function region(start, end) {
      const y = Math.max(0, Math.floor(start * scale) - padding);
      const h = Math.min(canvas.height, Math.ceil(end * scale) + padding) - y;
      return { x, y, width: w, height: h };
    }
    const bounds = region(top, bottom);
    if (span) {
      bounds.changes = (previous, state) => {
        const [start, end] = span(previous, state);
        return region(Math.max(start, top), Math.min(end, bottom));
      };
    }
    return bounds;
  }

  function sideways(ctx, model, state) {
    const { index, offset, pop } = state;
    const trackY = zigzag.y(model);
    const pointAt = (i) => [
      Math.round(center + (i - offset) * 463),
      Math.round(trackY + (i % 2 ? zigzag.rise : -zigzag.rise)),
    ];
    const points = model.rows.map((_, i) => pointAt(i));
    line(ctx, points, model.delay > 0 ? pointAt(-1) : null);
    model.rows.forEach((row, i) => {
      const [x, y] = points[i];
      if (x < -240 || x > width + 240) return;
      const revealed = i <= index;
      const scale = index === i ? zigzag.bounce(pop) : 1;
      node(ctx, x, y, zigzag.radius * scale, revealed ? model.color : '#969499');
      const final = revealed && i === model.rows.length - 1;
      label(
        ctx,
        zigzag.text(row, revealed),
        x,
        y - zigzag.labelLift,
        zigzag.size(model) * scale,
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
  return { project, presets, widths, heightFor, schedule, sample, frameChanged, motionBounds, draw, clamp, round };
})();
