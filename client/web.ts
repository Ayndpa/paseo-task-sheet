import { Platform } from "react-native";

/**
 * Triggers a browser/Electron CSV file download on web surfaces.
 * Returns false on native platforms so callers can fall back to clipboard copy.
 */
export function downloadCsvOnWeb(filename: string, csvContent: string): boolean {
  if (Platform.OS !== "web") return false;
  try {
    const g = globalThis as unknown as {
      document?: {
        createElement: (tag: string) => {
          href: string;
          download: string;
          style: { display: string };
          click: () => void;
          remove: () => void;
        };
        body?: {
          appendChild: (node: unknown) => void;
        };
      };
      URL?: {
        createObjectURL: (blob: unknown) => string;
        revokeObjectURL: (url: string) => void;
      };
      Blob?: new (parts: string[], options?: { type?: string }) => unknown;
    };
    if (!g.document || !g.URL || !g.Blob || !g.document.body) return false;
    const blob = new g.Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = g.URL.createObjectURL(blob);
    const anchor = g.document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = "none";
    g.document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => {
      g.URL?.revokeObjectURL(url);
    }, 1000);
    return true;
  } catch {
    return false;
  }
}
