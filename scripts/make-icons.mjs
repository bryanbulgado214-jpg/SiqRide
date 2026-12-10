// Builds the app icons from the logo (public/brand/siqride-logo.png).
// Only the round scooter mark is used: the "SiqRide" text is unreadable at
// icon sizes. Run `npm run icons` after changing the logo.
import sharp from "sharp";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const LOGO = `${root}public/brand/siqride-logo.png`;
// The circle in the 1254×1254 logo, as a square around it (above the wordmark)
const MARK = { left: 250, top: 97, width: 752, height: 752 };
const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };

const mark = await sharp(LOGO).extract(MARK).flatten({ background: WHITE }).png().toBuffer();

/** `scale`: how much of the icon the mark fills. `radius`: rounded corners (0 = square). */
async function icon(size, file, { scale = 0.86, radius = 0 } = {}) {
  const inner = Math.round(size * scale);
  const art = await sharp(mark).resize(inner, inner).png().toBuffer();
  let img = await sharp({ create: { width: size, height: size, channels: 4, background: WHITE } })
    .composite([{ input: art, gravity: "centre" }])
    .png()
    .toBuffer();
  if (radius) {
    const shape = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size * radius}" fill="#fff"/></svg>`
    );
    img = await sharp(img).composite([{ input: shape, blend: "dest-in" }]).png().toBuffer();
  }
  await sharp(img).toFile(`${root}${file}`);
  console.log("wrote", file);
}

await icon(192, "public/icons/icon-192.png", { radius: 0.22 });
await icon(512, "public/icons/icon-512.png", { radius: 0.22 });
// Android crops maskable icons to a circle or squircle: keep the mark inside the middle 80%
await icon(512, "public/icons/maskable-512.png", { scale: 0.72 });
// iOS rounds the corners itself (Next serves src/app/apple-icon.png as the apple-touch-icon)
await icon(180, "src/app/apple-icon.png", { scale: 0.82 });
// Browser tab icon (Next serves src/app/icon.png as the favicon)
await icon(96, "src/app/icon.png", { scale: 0.96 });
