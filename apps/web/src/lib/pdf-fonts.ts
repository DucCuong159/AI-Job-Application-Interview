import { Font } from "@react-pdf/renderer";

let fontsRegistered = false;

function registerFontVariants(family: string, filePrefix: string): void {
  Font.register({
    family,
    fonts: [
      { src: `/fonts/${filePrefix}-Regular.ttf`, fontWeight: 400, fontStyle: "normal" },
      { src: `/fonts/${filePrefix}-Bold.ttf`, fontWeight: 700, fontStyle: "normal" },
      { src: `/fonts/${filePrefix}-Italic.ttf`, fontWeight: 400, fontStyle: "italic" },
      { src: `/fonts/${filePrefix}-BoldItalic.ttf`, fontWeight: 700, fontStyle: "italic" }
    ]
  });
}

/**
 * Registers bundled Vietnamese static `.ttf` font families once per browser session
 * for `@react-pdf/renderer` documents (CV export & Interview Prep Vault export).
 */
export function ensurePdfFontsRegistered(): void {
  if (fontsRegistered) return;
  registerFontVariants("Roboto", "Roboto");
  registerFontVariants("Be Vietnam Pro", "BeVietnamPro");
  registerFontVariants("Tinos", "Tinos");
  Font.registerHyphenationCallback((word) => [word]);
  fontsRegistered = true;
}
