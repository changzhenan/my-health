import { createElement, type ReactElement, type SVGProps } from "react";
import { iconArtwork, iconCategories } from "./artwork";
import type { IconNode } from "./types";

export type IconName = keyof typeof iconArtwork;
export type MetricIconName = (typeof iconCategories.metrics)[number];
export type IconProps = Omit<SVGProps<SVGSVGElement>, "name"> & { size?: number | string };

function renderNode(node: IconNode, index: number): ReactElement {
  return createElement(
    node.tag,
    { ...node.attributes, key: index },
    ...node.children.map(renderNode),
  );
}

export function AppIcon({
  name,
  active = false,
  size = 24,
  ...props
}: IconProps & { name: IconName; active?: boolean }) {
  const variants: IconNode[][] = iconArtwork[name];
  const nodes = variants[active && variants.length > 1 ? 1 : 0];
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      {...props}
    >
      {nodes.map(renderNode)}
    </svg>
  );
}

export function createIcon(name: IconName) {
  return function Icon(props: IconProps) {
    return <AppIcon name={name} {...props} />;
  };
}

const sportNames = new Set<string>(iconCategories.sports);

export function SportIcon({ sport, ...props }: IconProps & { sport: string }) {
  const name = sport === "pool_swim" ? "lap_swimming" : sport;
  return <AppIcon name={sportNames.has(name) ? name as IconName : "other"} {...props} />;
}

export function MetricIcon({ name, ...props }: IconProps & { name: MetricIconName }) {
  return <AppIcon name={name} {...props} />;
}
