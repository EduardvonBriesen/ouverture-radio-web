// The display's 5x7 dot font, ASCII 32-126 (the font of MAX7219 LED
// matrices): five columns per character, bit 0 at the top, as hex.
const GLYPHS = [
  "0000000000",
  "00005f0000",
  "0007000700",
  "147f147f14",
  "242a7f2a12",
  "2313086462", //  !"#$%
  "3649552250",
  "0005030000",
  "001c224100",
  "0041221c00",
  "082a1c2a08",
  "08083e0808", // &'()*+
  "0050300000",
  "0808080808",
  "0060600000",
  "00601c0300",
  "3e5149453e",
  "00427f4000", // ,-./01
  "4261514946",
  "2141454b31",
  "1814127f10",
  "2745454539",
  "3c4a494930",
  "0171090503", // 234567
  "3649494936",
  "064949291e",
  "0036360000",
  "0056360000",
  "0008142241",
  "1414141414", // 89:;<=
  "4122140800",
  "0201510906",
  "324979413e",
  "7e1111117e",
  "7f49494936",
  "3e41414122", // >?@ABC
  "7f4141221c",
  "7f49494941",
  "7f09090101",
  "3e41415132",
  "7f0808087f",
  "00417f4100", // DEFGHI
  "2040413f01",
  "7f08142241",
  "7f40404040",
  "7f0204027f",
  "7f0408107f",
  "3e4141413e", // JKLMNO
  "7f09090906",
  "3e4151215e",
  "7f09192946",
  "4649494931",
  "01017f0101",
  "3f4040403f", // PQRSTU
  "1f2040201f",
  "7f2018207f",
  "6314081463",
  "0304780403",
  "6151494543",
  "00007f4141", // VWXYZ[
  "0204081020",
  "41417f0000",
  "0402010204",
  "4040404040",
  "0001020400",
  "2054545478", // \]^_`a
  "7f48444438",
  "3844444420",
  "384444487f",
  "3854545418",
  "087e090102",
  "081454543c", // bcdefg
  "7f08040478",
  "00447d4000",
  "2040443d00",
  "007f102844",
  "00417f4000",
  "7c04180478", // hijklm
  "7c08040478",
  "3844444438",
  "7c14141408",
  "081414187c",
  "7c08040408",
  "4854545420", // nopqrs
  "043f444020",
  "3c4040207c",
  "1c2040201c",
  "3c4030403c",
  "4428102844",
  "0c5050503c", // tuvwxy
  "4464544c44",
  "0008364100",
  "00007f0000",
  "0041360800",
  "0201020402", // z{|}~
];

const SPACE = 32;

/** Text as the display shows it: ASCII only, in capitals. */
export function toDisplayText(text: string | null | undefined): string {
  return (text || "")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .replace(/ø/g, "o")
    .replace(/Ø/g, "O")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // accents off
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\x20-\x7e]/g, "?")
    .toUpperCase();
}

/** The dot columns of a display text: five per character and a blank one. */
export function textColumns(text: string): number[] {
  const columns: number[] = [];
  for (const ch of text) {
    const glyph = GLYPHS[ch.charCodeAt(0) - SPACE] || GLYPHS["?".charCodeAt(0) - SPACE];
    for (let k = 0; k < 5; k++) columns.push(parseInt(glyph.substr(2 * k, 2), 16));
    columns.push(0);
  }
  return columns;
}
