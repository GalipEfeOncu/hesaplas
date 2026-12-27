import { createClient } from "@/lib/supabase/client";
import { readAllPages } from "@/lib/supabase/pagination";

export type CleaningArea = { id: string; name: string; preset_group: string | null };
export type CleaningLog = { id: string; area_name: string; cleaner_name: string; cleaned_on: string; recorded_by_name: string | null };

export function loadCleaningAreas(householdId: string, signal: AbortSignal) {
  const supabase = createClient();
  return readAllPages<CleaningArea>((from, to) => supabase.from("cleaning_areas")
    .select("id,name,preset_group", { count: "exact" })
    .or(`household_id.is.null,household_id.eq.${householdId}`)
    .order("id").range(from, to).abortSignal(signal));
}

export async function loadCleaningHistory(householdId: string, limit: number, signal: AbortSignal) {
  const { data, error } = await createClient().from("cleaning_logs")
    .select("id,area_name,cleaner_name,cleaned_on,recorded_by_name").eq("household_id", householdId)
    .order("cleaned_on", { ascending: false }).order("created_at", { ascending: false })
    .order("id", { ascending: false }).limit(limit + 1).abortSignal(signal)
    .overrideTypes<CleaningLog[], { merge: false }>();
  if (error) throw error;
  return { logs: data.slice(0, limit), hasMore: data.length > limit };
}

/** `month` is YYYY-MM. */
export async function countCleanings(householdId: string, month: string, signal: AbortSignal) {
  const [year, number] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const { count, error } = await createClient().from("cleaning_logs")
    .select("id", { count: "exact", head: true }).eq("household_id", householdId)
    .gte("cleaned_on", `${month}-01`).lte("cleaned_on", `${month}-${lastDay}`).abortSignal(signal);
  if (error) throw error;
  return count ?? 0;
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

/** Members are in order; the first one is on turn. */
export type CleaningRota = {
  id: string;
  areaId: string;
  areaName: string;
  everyDays: number;
  dueOn: string;
  active: boolean;
  members: { id: string; name: string }[];
};

type RotaRow = {
  id: string; area_id: string; every_days: number; due_on: string; active: boolean;
  area: { name: string };
  turns: { member: { id: string; name: string } }[];
};

export async function loadCleaningRotas(householdId: string): Promise<CleaningRota[]> {
  const { data, error } = await createClient().from("cleaning_rotas")
    .select("id,area_id,every_days,due_on,active,area:cleaning_areas(name),turns:cleaning_rota_members(member:members(id,name))")
    .eq("household_id", householdId)
    .order("active", { ascending: false }).order("due_on").order("id")
    .order("position", { referencedTable: "turns" })
    .overrideTypes<RotaRow[], { merge: false }>();
  if (error) throw error;
  return data.map((row) => ({
    id: row.id, areaId: row.area_id, areaName: row.area.name, everyDays: row.every_days, dueOn: row.due_on,
    active: row.active, members: row.turns.map((turn) => turn.member),
  }));
}

export type CleaningRotaInput = {
  id: string;
  householdId: string;
  areaId: string;
  everyDays: number;
  dueOn: string;
  active: boolean;
  memberIds: string[];
  /** The rota as it was opened, when an existing one is edited. A turn passed meanwhile refuses the save. */
  seen?: CleaningRota;
};

export async function saveCleaningRota(input: CleaningRotaInput) {
  const { error } = await createClient().rpc("save_cleaning_rota", {
    p_id: input.id,
    p_household_id: input.householdId,
    p_area_id: input.areaId,
    p_every_days: input.everyDays,
    p_due_on: input.dueOn,
    p_active: input.active,
    p_member_ids: input.memberIds,
    ...(input.seen && { p_seen_due_on: input.seen.dueOn, p_seen_member_ids: input.seen.members.map((member) => member.id) }),
  });
  if (error) throw error;
}

/** Passes the turn only if this member is still on turn. */
export async function skipCleaningTurn(householdId: string, rotaId: string, memberId: string) {
  const { error } = await createClient().rpc("skip_cleaning_turn", {
    p_household_id: householdId,
    p_rota_id: rotaId,
    p_member_id: memberId,
  });
  if (error) throw error;
}

export async function deleteCleaningRota(householdId: string, rotaId: string) {
  const { error } = await createClient().rpc("delete_cleaning_rota", {
    p_household_id: householdId,
    p_rota_id: rotaId,
  });
  if (error) throw error;
}
