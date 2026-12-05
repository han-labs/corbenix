import { LIFE_AREA_LABELS, type LifeArea } from "../types/corbenix";

const AREA_STYLES: Record<LifeArea, string> = {
  work: "border-heraldic-teal/35 bg-heraldic-teal/10 text-heraldic-teal",
  study: "border-antique-gold/50 bg-gold-tint text-gold-ink",
  personal_project: "border-castle-slate/30 bg-parchment text-castle-slate",
  life: "border-verdigris/35 bg-verdigris-tint text-verdigris",
};

interface AreaBadgeProps {
  area: LifeArea;
}

export function AreaBadge({ area }: AreaBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-sm font-medium ${AREA_STYLES[area]}`}
    >
      {LIFE_AREA_LABELS[area]}
    </span>
  );
}
