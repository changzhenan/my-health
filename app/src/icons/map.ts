import { iconArtwork, iconCategories } from "./artwork";
import type { IconNode } from "./types";

type MapIconName = (typeof iconCategories.map)[number];

function attributeName(name: string) {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function serializeNode(node: IconNode): string {
  const attributes = Object.entries(node.attributes)
    .map(([name, value]) => `${attributeName(name)}="${value}"`)
    .join(" ");
  return `<${node.tag} ${attributes}>${node.children.map(serializeNode).join("")}</${node.tag}>`;
}

export function mapIconMarkup(name: MapIconName, size = 24) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" aria-hidden="true" style="display:block;color:#111114">${iconArtwork[name][0].map(serializeNode).join("")}</svg>`;
}

export function paintMapIcon(
  context: CanvasRenderingContext2D,
  name: MapIconName,
  center: { x: number; y: number },
  size: number,
) {
  context.save();
  context.translate(center.x - size / 2, center.y - size / 2);
  context.scale(size / 24, size / 24);
  context.globalAlpha = 1;
  context.lineCap = "butt";
  context.lineJoin = "miter";
  context.setLineDash([]);
  for (const node of iconArtwork[name][0]) {
    const attributes: Record<string, string> = node.attributes;
    const shape = new Path2D();
    if (node.tag === "circle") {
      shape.arc(Number(attributes.cx), Number(attributes.cy), Number(attributes.r), 0, Math.PI * 2);
    } else if (node.tag === "rect") {
      shape.roundRect(
        Number(attributes.x),
        Number(attributes.y),
        Number(attributes.width),
        Number(attributes.height),
        Number(attributes.rx ?? 0),
      );
    }
    const outline = node.tag === "path" ? new Path2D(attributes.d) : shape;
    if (attributes.fill && attributes.fill !== "none") {
      context.globalAlpha = Number(attributes.fillOpacity ?? 1);
      context.fillStyle = attributes.fill === "currentColor" ? "#111114" : attributes.fill;
      context.fill(outline);
    }
    if (attributes.stroke && attributes.stroke !== "none") {
      context.globalAlpha = Number(attributes.strokeOpacity ?? 1);
      context.strokeStyle = attributes.stroke;
      context.lineWidth = Number(attributes.strokeWidth ?? 1);
      context.stroke(outline);
    }
  }
  context.restore();
}
