import { getTheme } from "@/features/appearance/appearance-catalog";
import { BRAND_NAME, SITE_URL } from "@/lib/brand";
import { CARD_HEIGHT, CARD_WIDTH, layoutMonthCard, type MonthCard } from "./month-card";

const FONT = '"Host Grotesk Variable"';
const font = (size: number, weight: number) => `${weight} ${size}px ${FONT}, sans-serif`;

/** Draws the card on this device. The colors are the default light palette, because the image is read in a chat. */
export async function drawMonthCard(card: MonthCard) {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Bu tarayıcı görsel hazırlayamıyor.");

  const logo = new Image();
  logo.src = "/icon-192.png";
  // The text picks which files of the font are needed; ₺ and ş are in a separate one. Without the font the card is still readable.
  const fontReady = document.fonts.load(font(40, 700), `aşığ₺ ${JSON.stringify(card)}`).catch(() => []);
  await Promise.all([logo.decode(), fontReady]);

  const { boxes, texts, description } = layoutMonthCard(card, new URL(SITE_URL).host, (text, size, weight) => {
    context.font = font(size, weight);
    return context.measureText(text).width;
  });
  const { tokens } = getTheme("ev-hesap-light");
  const colors = {
    text: tokens["--text"], muted: tokens["--text-muted"], accent: tokens["--accent-text"],
    onAccent: tokens["--on-accent"],
    surface: tokens["--surface-soft"], border: tokens["--border-subtle"], accentFill: tokens["--accent"],
  };

  context.fillStyle = tokens["--bg"];
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  context.drawImage(logo, 80, 80, 84, 84);
  context.fillStyle = colors.text;
  context.font = font(60, 750);
  context.fillText(BRAND_NAME, 184, 142);
  for (const box of boxes) {
    context.fillStyle = colors[box.color];
    context.beginPath();
    if (box.radius) context.roundRect(box.x, box.y, box.width, box.height, box.radius);
    else context.rect(box.x, box.y, box.width, box.height);
    context.fill();
  }
  for (const { text, x, y, size, weight, color } of texts) {
    context.fillStyle = colors[color];
    context.font = font(size, weight);
    context.fillText(text, x, y);
  }

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Görsel hazırlanamadı.");
  return { blob, description };
}
