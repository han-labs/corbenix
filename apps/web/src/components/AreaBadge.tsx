import { useLocale } from "../i18n/LocaleContext";
import { LIFE_AREA_LABELS, LIFE_AREA_LABELS_EN, type LifeArea } from "../types/corbenix";

const AREA_STYLES: Record<LifeArea, string> = {
  work: "border-olive/55 bg-olive-tint text-olive-ink",
  study: "border-plum/55 bg-plum-tint text-plum-ink",
  personal_project: "border-ochre/55 bg-ochre-tint text-ochre-ink",
  life: "border-slate-blue/55 bg-slate-tint text-slate-ink",
};

interface AreaBadgeProps {
  area: LifeArea;
}

export function AreaBadge({ area }: AreaBadgeProps) {
  const { locale } = useLocale();
  const labels = locale === "en" ? LIFE_AREA_LABELS_EN : LIFE_AREA_LABELS;
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[13px] font-medium leading-tight ${AREA_STYLES[area]}`}
    >
      {labels[area]}
    </span>
  );
}
