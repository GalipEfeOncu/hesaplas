import { encode } from "uqr";

/** Light modules a scanner needs around the code. */
const QUIET_ZONE = 4;

/** Dark modules as one SVG path in a `size` x `size` box that includes the quiet zone. Import on demand; it brings the QR library. */
export function qrPath(text: string) {
  const { data, size } = encode(text, { ecc: "M", border: QUIET_ZONE });
  let path = "";
  data.forEach((row, y) => {
    for (let x = 0; x < size; x += 1) {
      if (!row[x]) continue;
      const start = x;
      while (row[x + 1]) x += 1;
      const width = x - start + 1;
      path += `M${start} ${y}h${width}v1h-${width}z`;
    }
  });
  return { path, size };
}
