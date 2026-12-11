// Event posters: flat geometric artwork drawn from the event address, so each event keeps its own cover on every screen.
const namespace = "http://www.w3.org/2000/svg";
const width = 400;
const height = 225;

// [background, shade, tint, highlight]. Backgrounds stay dark enough for white cover text.
const palettes = {
  cobalt: ["#274bdb", "#1a36ab", "#a5b8ff", "#fffaf5"],
  ink: ["#15214c", "#274bdb", "#8ea6ff", "#eef2ff"],
  violet: ["#4a2b9b", "#351b78", "#b9a3f7", "#f3edff"],
  pine: ["#15533b", "#0c3b29", "#8fd0a5", "#f0faf0"],
  teal: ["#0f5561", "#083d47", "#86ced6", "#eefafa"],
  plum: ["#6f2149", "#521434", "#eda9c6", "#fff1f6"],
};
const kindPalettes = {
  music: ["violet", "plum", "cobalt"],
  sport: ["teal", "pine"],
  workshop: ["cobalt", "teal", "ink", "plum"],
  event: ["ink", "cobalt", "violet"],
};

function shape(name, attributes) {
  const element = document.createElementNS(namespace, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

function randomFrom(seed) {
  let state = seed * 2_654_435_761 >>> 0;
  return () => {
    state = state + 0x6d2b79f5 | 0;
    let value = Math.imul(state ^ state >>> 15, 1 | state);
    value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value;
    return ((value ^ value >>> 14) >>> 0) / 4_294_967_296;
  };
}

// A record rising over the lower edge, or the levels of an equalizer.
function musicArt([background, shade, tint, highlight], random) {
  if (random() < .5) {
    const x = 250 + random() * 60;
    const y = 205 + random() * 30;
    return [[196, shade], [158, background], [132, shade], [104, tint], [66, background], [40, highlight]]
      .map(([r, fill]) => shape("circle", { cx: x, cy: y, r, fill }));
  }
  const phase = random() * Math.PI;
  return Array.from({ length: 13 }, (_, index) => {
    const level = 34 + index * 6.5 + Math.abs(Math.sin(index * .85 + phase)) * (44 + index * 4);
    return shape("rect", {
      x: 12 + index * 30, y: height - level, width: 20, height: level + 20, rx: 10,
      fill: index % 4 === 2 ? highlight : index % 2 ? tint : shade,
    });
  });
}

// Mown stripes, the centre circle and a ball in flight.
function sportArt([, shade, tint, highlight], random) {
  const x = 236 + random() * 40;
  const line = { fill: "none", stroke: tint, "stroke-width": 3 };
  const stripes = [0, 1, 2, 3].map((index) => shape("path", { d: `M${index * 120 - 40} 0h60l-70 ${height}h-60z`, fill: shade }));
  return [...stripes,
    shape("path", { d: `M${x} 0V${height}`, ...line }),
    shape("circle", { cx: x, cy: 112, r: 74, ...line }),
    shape("circle", { cx: x, cy: 112, r: 6, fill: tint }),
    shape("circle", { cx: x + 74, cy: 112 - 22 - random() * 14, r: 26, fill: highlight })];
}

// Quarter circles, half circles and dots on a square grid.
function workshopArt([, shade, tint, highlight], random) {
  const size = 75;
  const shapes = [];
  for (let column = 1; column < 6; column++) {
    for (let row = 0; row < 3; row++) {
      const x = column * size - 40;
      const y = row * size;
      const pick = random();
      const color = pick > .86 ? highlight : pick > .5 ? tint : shade;
      // The hairline stroke closes the seams that scaling opens between neighbouring tiles.
      const paint = { fill: color, stroke: color, "stroke-width": .6 };
      const turn = `rotate(${Math.floor(random() * 4) * 90} ${x + size / 2} ${y + size / 2})`;
      // Leave the corner behind the date quiet, and fill up towards the right.
      if ((column < 3 && row < 2) || random() > .55 + column * .1) continue;
      const form = Math.floor(random() * 4);
      if (form < 2) shapes.push(shape("path", { d: `M${x} ${y}h${size}a${size} ${size} 0 0 1 ${-size} ${size}z`, ...paint, transform: turn }));
      else if (form === 2) shapes.push(shape("path", { d: `M${x} ${y}h${size}a${size / 2} ${size / 2} 0 0 1 ${-size} 0z`, ...paint, transform: turn }));
      else shapes.push(shape("circle", { cx: x + size / 2, cy: y + size / 2, r: size / 2, ...paint }));
    }
  }
  return shapes;
}

// Overlapping admission tickets.
function ticketArt([, shade, tint, highlight], random) {
  const outline = "M18 0H222a18 18 0 0 1 18 18V42a18 18 0 0 0 0 36V102a18 18 0 0 1-18 18H18a18 18 0 0 1-18-18V78a18 18 0 0 0 0-36V18A18 18 0 0 1 18 0Z";
  const tilt = -22 + random() * 10;
  return [[shade, -14, 130, 110], [tint, 0, 178, 92], [highlight, 13, 232, 80]].map(([fill, turn, x, y]) =>
    shape("path", { d: outline, fill, transform: `translate(${x} ${y}) rotate(${tilt + turn})` }));
}

const artists = { music: musicArt, sport: sportArt, workshop: workshopArt, event: ticketArt };

export function eventPoster(kind, address) {
  const seed = [...address.slice(2, 12)].reduce((total, char) => (total * 31 + parseInt(char, 16)) % 100_003, 7);
  const names = kindPalettes[kind];
  const palette = palettes[names[seed % names.length]];
  const art = shape("svg", { class: "poster-art", viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: "xMidYMid slice", "aria-hidden": "true" });
  art.append(shape("rect", { width, height, fill: palette[0] }), ...artists[kind](palette, randomFrom(seed)));
  return { art, background: palette[0] };
}
