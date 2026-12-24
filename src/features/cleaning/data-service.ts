import { createClient } from "@/lib/supabase/client";
import { readAllPages } from "@/lib/supabase/pagination";

export type CleaningArea = { id: string; name: string; preset_group: string | null };
export type CleaningLog = { id: string; area_name: string; cleaner_name: string; cleaned_on: string; recorded_by_name: string | null };

export function loadCleaningAreas(householdId: string, signal: AbortSignal) {
  const supabase = createClient();
  return readAllPages<CleaningArea>((from, to) => supabase.from("cleaning_areas")
    .select("id,name,preset_group")
    .or(`household_id.is.null,household_id.eq.${householdId}`)
    .order("id").range(from, to).abortSignal(signal));
}

export async function loadCleaningHistory(householdId: string, limit: number, signal: AbortSignal) {
  const supabase = createClient();
  const logs = await readAllPages<CleaningLog>(async (from, to) => {
    if (from > limit) return { data: [], error: null };
    return supabase.from("cleaning_logs")
      .select("id,area_name,cleaner_name,cleaned_on,recorded_by_name").eq("household_id", householdId)
      .order("cleaned_on", { ascending: false }).order("created_at", { ascending: false })
      .order("id", { ascending: false }).range(from, Math.min(to, limit)).abortSignal(signal);
  });
  return { logs: logs.slice(0, limit), hasMore: logs.length > limit };
}

export type CleaningInput = {
  householdId: string;
  cleanerId: string;
  cleanedOn: string;
  areaId: string | null;
  areaName: string | null;
  saveArea: boolean;
};

export async function recordCleaning(id: string, input: CleaningInput) {
  const { error } = await createClient().rpc("record_cleaning", {
    p_id: id,
    p_household_id: input.householdId,
    p_cleaner_id: input.cleanerId,
    p_cleaned_on: input.cleanedOn,
    p_area_id: input.areaId,
    p_area_name: input.areaName,
    p_save_area: input.saveArea,
  });
  if (error) throw error;
}

export async function deleteCleaningLog(householdId: string, logId: string) {
  const { error } = await createClient().rpc("delete_cleaning_log", {
    p_household_id: householdId,
    p_log_id: logId,
  });
  if (error) throw error;
}
