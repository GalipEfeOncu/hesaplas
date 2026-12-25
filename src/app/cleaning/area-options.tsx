import type { CleaningArea } from "@/features/cleaning/data-service";

const AREA_GROUPS = ["Mutfak", "Banyo ve tuvalet", "Ortak alanlar", null];

export default function AreaOptions({ areas }: { areas: CleaningArea[] }) {
  return AREA_GROUPS.map((group) => {
    const options = areas.filter((area) => area.preset_group === group)
      .sort((left, right) => left.name.localeCompare(right.name, "tr"));
    if (!options.length) return null;
    return <optgroup key={group ?? "custom"} label={group ?? "Eve özel alanlar"}>
      {options.map((area) => <option value={area.id} key={area.id}>{area.name}</option>)}
    </optgroup>;
  });
}
