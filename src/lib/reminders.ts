import { sb } from "./supabase";
import { must } from "./use-load";
import { addDays, addMonths, startOfToday } from "./format";

export interface DueRow {
  vehicle_id: string;
  plate: string;
  model: string;
  customer: string;
  phone: string;
  last_at: Date;
  last_km: number | null;
  due_at: Date;
  due_km: number | null;
  sent_at: string | null;
}

/** Vehicles whose next oil change is due within a week, from the last closed service. Motors in the shop now are left out. */
export async function loadDue() {
  const [st, last, veh, open, rem] = await Promise.all([
    sb().from("settings").select("oil_interval_months,oil_interval_km,shop_name").order("id").limit(1).maybeSingle(),
    sb().from("vehicle_last_service").select("vehicle_id,closed_at,km"),
    sb().from("vehicles").select("id,plate,model,customers(name,phone)"),
    sb().from("work_orders").select("vehicle_id").in("status", ["cek", "menunggu_setuju", "dikerjakan", "selesai"]),
    sb().from("reminders").select("vehicle_id,sent_at").gte("sent_at", addDays(new Date(), -120).toISOString()).order("sent_at", { ascending: false }),
  ]);
  const s = (st.data as { oil_interval_months: number; oil_interval_km: number; shop_name: string } | null) ?? { oil_interval_months: 2, oil_interval_km: 2000, shop_name: "" };
  const months = s.oil_interval_months || 2;
  const km = s.oil_interval_km || 0;
  const vehicles = new Map((must(veh) as unknown as { id: string; plate: string; model: string; customers: { name: string; phone: string } | null }[]).map((v) => [v.id, v]));
  const inShop = new Set((must(open) as { vehicle_id: string | null }[]).map((w) => w.vehicle_id));
  const sentMap = new Map<string, string>();
  for (const r of must(rem) as { vehicle_id: string; sent_at: string }[]) if (!sentMap.has(r.vehicle_id)) sentMap.set(r.vehicle_id, r.sent_at);
  const horizon = addDays(startOfToday(), 7);
  const rows: DueRow[] = [];
  for (const l of must(last) as { vehicle_id: string; closed_at: string; km: number | null }[]) {
    const v = vehicles.get(l.vehicle_id);
    if (!v || inShop.has(l.vehicle_id)) continue;
    const lastAt = new Date(l.closed_at);
    const due = addMonths(lastAt, months);
    if (due > horizon) continue;
    const sent = sentMap.get(l.vehicle_id) ?? null;
    rows.push({
      vehicle_id: l.vehicle_id,
      plate: v.plate,
      model: v.model,
      customer: v.customers?.name ?? "",
      phone: v.customers?.phone ?? "",
      last_at: lastAt,
      last_km: l.km,
      due_at: due,
      due_km: l.km && km ? l.km + km : null,
      sent_at: sent && new Date(sent) > lastAt ? sent : null,
    });
  }
  rows.sort((a, b) => a.due_at.getTime() - b.due_at.getTime());
  return { rows, months, km, shop: s.shop_name || "GEARO" };
}
