const SVG_NS = "http://www.w3.org/2000/svg";

export type PosterPaperSize = "A2" | "A1" | "A0";
export type PrintablePerson = { id: string; display_name: string };

const POSTER_SIZES: Record<PosterPaperSize, { width: number; height: number }> = {
  A2: { width: 594, height: 420 },
  A1: { width: 841, height: 594 },
  A0: { width: 1189, height: 841 },
};

function wrapName(value: string, limit = 22): string[] {
  const words = value.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (line && (line + " " + word).length > limit) {
      lines.push(line);
      line = word;
    } else line = line ? line + " " + word : word;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [value];
}

function replaceNameLabel(label: SVGTextElement, name: string) {
  const lines = wrapName(name);
  const fontSize = lines.length > 3 ? 9 : 11.5;
  const lineHeight = lines.length > 3 ? 9.5 : 12;
  const firstY = lines.length === 1 ? 75 : Math.max(59, 75 - (lines.length - 1) * lineHeight / 2);
  label.replaceChildren();
  label.setAttribute("font-size", String(fontSize));
  label.setAttribute("fill", "#111111");
  lines.forEach((line, index) => {
    const span = document.createElementNS(SVG_NS, "tspan");
    span.setAttribute("x", "80");
    span.setAttribute("y", String(firstY + index * lineHeight));
    span.textContent = line;
    label.appendChild(span);
  });
}

async function embedPortrait(image: SVGImageElement): Promise<boolean> {
  const exportUrl = image.getAttribute("data-tree-export-image");
  if (!exportUrl) return false;
  const response = await fetch(exportUrl, { credentials: "include", headers: { Accept: "image/jpeg,image/png,image/webp" } });
  if (!response.ok) return false;
  const blob = await response.blob();
  if (blob.size === 0 || blob.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(blob.type.split(";")[0].toLowerCase())) return false;
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return false;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    image.setAttribute("href", canvas.toDataURL("image/jpeg", 0.88));
    image.removeAttribute("crossorigin");
    image.removeAttribute("data-tree-export-image");
    return true;
  } finally {
    bitmap.close();
  }
}

export async function makePrintableSvg(source: SVGSVGElement, people: PrintablePerson[], generations: number, familyName: string): Promise<SVGSVGElement> {
  const svg = source.cloneNode(true) as SVGSVGElement;
  const viewBox = source.viewBox.baseVal;
  const contentWidth = viewBox.width;
  const titleFontSize = 68;
  const width = Math.max(contentWidth, 620, familyName.length * titleFontSize * 0.58 + 84);
  const height = viewBox.height;
  const titleHeight = 120;
  const legendHeight = 44;
  const horizontalOffset = (width - contentWidth) / 2;

  svg.setAttribute("xmlns", SVG_NS);
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height + titleHeight + legendHeight));
  svg.setAttribute("viewBox", `0 0 ${width} ${height + titleHeight + legendHeight}`);
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.setAttribute("font-family", "Georgia, 'Times New Roman', serif");

  // Fetch through the authorized API and embed small data URLs so PNG/PDF output
  // is self-contained and cannot be tainted by cross-origin portrait hosts.
  const portraitImages = [...svg.querySelectorAll<SVGImageElement>("image[data-tree-export-image]")];
  let nextPortrait = 0;
  let missingPortraits = 0;
  const workers = Array.from({ length: Math.min(6, portraitImages.length) }, async () => {
    while (nextPortrait < portraitImages.length) {
      const image = portraitImages[nextPortrait++];
      try {
        if (!await embedPortrait(image)) { image.remove(); missingPortraits++; }
      } catch {
        image.remove();
        missingPortraits++;
      }
    }
  });
  await Promise.all(workers);
  if (missingPortraits) svg.setAttribute("data-tree-print-missing-portraits", String(missingPortraits));
  svg.querySelectorAll("[role=button]").forEach(node => {
    node.removeAttribute("role");
    node.removeAttribute("tabindex");
    node.removeAttribute("aria-pressed");
    node.removeAttribute("aria-label");
  });
  svg.querySelectorAll("[data-tree-person-id]").forEach(node => {
    const personId = node.getAttribute("data-tree-person-id");
    const person = people.find(item => item.id === personId);
    const label = node.querySelector<SVGTextElement>("[data-tree-name-label]");
    if (person && label) replaceNameLabel(label, person.display_name);
    node.removeAttribute("opacity");
    node.querySelectorAll("[opacity]").forEach(child => child.removeAttribute("opacity"));
  });
  svg.querySelectorAll("[data-tree-date-label]").forEach(label => {
    const name = label.parentElement?.querySelector("[data-tree-name-label]");
    const lineCount = name?.querySelectorAll("tspan").length ?? 1;
    label.setAttribute("y", lineCount > 1 ? "110" : "91");
    label.setAttribute("font-size", "10.5");
  });
  svg.querySelectorAll("[data-tree-node-dot]").forEach(node => node.remove());
  svg.querySelectorAll("[style]").forEach(node => node.removeAttribute("style"));

  const content = document.createElementNS(SVG_NS, "g");
  content.setAttribute("transform", `translate(${horizontalOffset} ${titleHeight})`);
  [...svg.childNodes].forEach(child => {
    if (child.nodeType === Node.ELEMENT_NODE && (child as Element).tagName.toLowerCase() === "defs") return;
    content.appendChild(child);
  });
  svg.appendChild(content);

  const heading = document.createElementNS(SVG_NS, "text");
  heading.setAttribute("x", "42");
  heading.setAttribute("y", "76");
  heading.setAttribute("font-size", String(titleFontSize));
  heading.setAttribute("font-weight", "700");
  heading.setAttribute("fill", "#111111");
  heading.setAttribute("data-tree-print-title", "true");
  heading.textContent = familyName;
  svg.appendChild(heading);

  const subtitle = document.createElementNS(SVG_NS, "text");
  subtitle.setAttribute("x", "42");
  subtitle.setAttribute("y", "101");
  subtitle.setAttribute("font-size", "10");
  subtitle.setAttribute("fill", "#5c685d");
  subtitle.textContent = `${people.length} profiles · ${generations} generations · landscape poster`;
  svg.appendChild(subtitle);

  const legend = document.createElementNS(SVG_NS, "g");
  const legendWidth = 310;
  const legendBoxHeight = 30;
  const legendX = Math.max(16, width - legendWidth - 16);
  const legendY = height + titleHeight + 6;
  legend.setAttribute("transform", `translate(${legendX} ${legendY})`);
  const legendBox = document.createElementNS(SVG_NS, "rect");
  legendBox.setAttribute("width", String(legendWidth));
  legendBox.setAttribute("height", String(legendBoxHeight));
  legendBox.setAttribute("rx", "8");
  legendBox.setAttribute("fill", "none");
  legendBox.setAttribute("stroke", "#a99863");
  legendBox.setAttribute("stroke-opacity", ".7");
  legend.appendChild(legendBox);
  const legendEntries = [
    { label: "Parent / child", color: "#a99863", dash: "" },
    { label: "Spouse / partner", color: "#c8a653", dash: "" },
    { label: "Sibling", color: "#9b9a70", dash: "4 4" },
  ];
  const legendEntryOffsets = [12, 112, 222];
  legendEntries.forEach((entry, index) => {
    const x = legendEntryOffsets[index];
    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", String(x));
    line.setAttribute("x2", String(x + 16));
    line.setAttribute("y1", "15");
    line.setAttribute("y2", "15");
    line.setAttribute("stroke", entry.color);
    line.setAttribute("stroke-width", "3");
    if (entry.dash) line.setAttribute("stroke-dasharray", entry.dash);
    legend.appendChild(line);
    const text = document.createElementNS(SVG_NS, "text");
    text.setAttribute("x", String(x + 21));
    text.setAttribute("y", "18");
    text.setAttribute("font-size", "9");
    text.setAttribute("fill", "#566257");
    text.textContent = entry.label;
    legend.appendChild(text);
  });
  svg.appendChild(legend);
  return svg;
}

function svgMarkup(svg: SVGSVGElement): string {
  return new XMLSerializer().serializeToString(svg);
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function familyFilename(familyName: string, extension: string): string {
  const safeName = familyName.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, "").replace(/\s+/g, " ");
  return `${safeName || "Family"}.${extension}`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;").replace(/'/g, "&#39;");
}

export async function downloadPrintablePng(svg: SVGSVGElement): Promise<void> {
  const width = svg.viewBox.baseVal.width;
  const height = svg.viewBox.baseVal.height;
  const pixelScale = Math.min(3, 12000 / width, 12000 / height, Math.sqrt(48_000_000 / (width * height)));
  const pixelWidth = Math.max(1, Math.floor(width * pixelScale));
  const pixelHeight = Math.max(1, Math.floor(height * pixelScale));
  const serialized = svgMarkup(svg);
  const source = URL.createObjectURL(new Blob([serialized], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("The family tree could not be rendered as an image."));
      image.src = source;
    });
    const canvas = document.createElement("canvas");
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not prepare the PNG image.");
    context.drawImage(image, 0, 0, pixelWidth, pixelHeight);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Your browser could not create the PNG file.");
    const familyName = svg.querySelector("[data-tree-print-title]")?.textContent?.trim() || "Family";
    downloadBlob(blob, familyFilename(familyName, "png"));
  } finally {
    URL.revokeObjectURL(source);
  }
}

function openPrintDocument(title: string, styles: string, pages: string): Window {
  const printWindow = window.open("", "_blank");
  if (!printWindow) throw new Error("Allow pop-ups for Vansvriksh to print the family tree.");
  printWindow.document.open();
  printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${styles}</style></head><body>${pages}<script>window.addEventListener("load",()=>window.setTimeout(()=>window.print(),350),{once:true});</script></body></html>`);
  printWindow.document.close();
  printWindow.focus();
  return printWindow;
}

export function printPosterPdf(svg: SVGSVGElement, paperSize: PosterPaperSize): void {
  const { width, height } = POSTER_SIZES[paperSize];
  const poster = svg.cloneNode(true) as SVGSVGElement;
  poster.setAttribute("width", "100%");
  poster.setAttribute("height", "100%");
  const pages = `<main class="poster">${svgMarkup(poster)}</main>`;
  const styles = `@page{size:${width}mm ${height}mm;margin:0}*{box-sizing:border-box}html,body{margin:0;width:${width}mm;height:${height}mm;background:transparent!important}body{font-family:Arial,sans-serif}.poster{width:${width}mm;height:${height}mm;display:flex;align-items:center;justify-content:center;background:transparent}.poster svg{display:block;width:100%;height:100%;background:transparent}@media screen{body{background:#e8e8e8}.poster{margin:12px auto;box-shadow:0 2px 12px #0003}}`;
  const familyName = svg.querySelector("[data-tree-print-title]")?.textContent?.trim() || "Family tree";
  openPrintDocument(familyName, styles, pages);
}

export function printTiledA3Pdf(svg: SVGSVGElement): number {
  const width = svg.viewBox.baseVal.width;
  const height = svg.viewBox.baseVal.height;
  const printableWidthMm = 400;
  const printableHeightMm = 269;
  const scaleMmPerUnit = 0.5;
  const overlapMm = 8;
  const tileWidth = printableWidthMm / scaleMmPerUnit;
  const tileHeight = printableHeightMm / scaleMmPerUnit;
  const overlap = overlapMm / scaleMmPerUnit;
  const stepX = tileWidth - overlap;
  const stepY = tileHeight - overlap;
  const columns = Math.max(1, Math.ceil((width - overlap) / stepX));
  const rows = Math.max(1, Math.ceil((height - overlap) / stepY));
  const pageCount = rows * columns;
  if (pageCount > 120) throw new Error(`This poster would need ${pageCount} A3 sheets. Use an A0 landscape poster or export a smaller branch.`);

  const pages: string[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const tile = svg.cloneNode(true) as SVGSVGElement;
      tile.setAttribute("width", `${printableWidthMm}mm`);
      tile.setAttribute("height", `${printableHeightMm}mm`);
      tile.setAttribute("viewBox", `${column * stepX} ${row * stepY} ${tileWidth} ${tileHeight}`);
      pages.push(`<section class="sheet">${svgMarkup(tile)}<span>Sheet ${row * columns + column + 1} of ${pageCount} · row ${row + 1}, column ${column + 1} · ${overlapMm} mm overlap</span></section>`);
    }
  }
  const styles = `@page{size:A3 landscape;margin:10mm}*{box-sizing:border-box}html,body{margin:0;padding:0;background:transparent!important;font-family:Arial,sans-serif}.sheet{position:relative;width:${printableWidthMm}mm;height:277mm;page-break-after:always;break-after:page;background:transparent}.sheet:last-child{page-break-after:auto;break-after:auto}.sheet>svg{display:block;width:100%;height:${printableHeightMm}mm;background:transparent}.sheet span{position:absolute;right:2mm;bottom:1mm;padding:1mm 2mm;background:transparent;color:#334;font-size:8pt}@media screen{body{background:#ddd}.sheet{margin:10px auto;background:#fff;box-shadow:0 1px 8px #0003}}`;
  const familyName = svg.querySelector("[data-tree-print-title]")?.textContent?.trim() || "Family tree";
  openPrintDocument(familyName, styles, pages.join(""));
  return pageCount;
}
