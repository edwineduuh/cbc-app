/* Several pictures become one, one under the other on white, so they show
   everywhere a question's picture already shows. `sources`: files or links. */
const WIDE = 1200;
const TALL = 7000;
const GAP = 28;

function load(source) {
  return new Promise((done, fail) => {
    const img = new Image();
    const local = typeof source !== "string";
    const url = local ? URL.createObjectURL(source) : `${source}${source.includes("?") ? "&" : "?"}join=1`;
    if (!local) img.crossOrigin = "anonymous";
    img.onload = () => done(img);
    img.onerror = () => fail(new Error("One of the pictures could not be opened."));
    img.src = url;
  });
}

export async function joinPictures(sources) {
  const imgs = await Promise.all(sources.map(load));
  let sizes = imgs.map((i) => {
    const s = Math.min(1, WIDE / i.naturalWidth);
    return [i.naturalWidth * s, i.naturalHeight * s];
  });
  const total = sizes.reduce((n, [, h]) => n + h, 0);
  if (total > TALL) sizes = sizes.map(([w, h]) => [w * TALL / total, h * TALL / total]);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(Math.max(...sizes.map(([w]) => w)));
  canvas.height = Math.ceil(sizes.reduce((n, [, h]) => n + h, 0) + GAP * (imgs.length - 1));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let y = 0;
  imgs.forEach((img, i) => {
    const [w, h] = sizes[i];
    ctx.drawImage(img, (canvas.width - w) / 2, y, w, h);
    y += h + GAP;
  });
  const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.92));
  if (!blob) throw new Error("The pictures could not be joined.");
  return new File([blob], "pictures.jpg", { type: "image/jpeg" });
}
