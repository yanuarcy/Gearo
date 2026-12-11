import { woTax, type WorkOrder } from "./types";

type W = Pick<WorkOrder, "discount" | "work_order_items" | "tax_rate" | "tax_inclusive">;

/** Revenue, gross profit and net profit of closed notas, with PPN kept out of the shop's income. */
export function profitOf(wos: W[], cost: number) {
  let jasa = 0, part = 0, hpp = 0, disc = 0, tax = 0, taxIncl = 0;
  for (const w of wos) {
    for (const i of w.work_order_items ?? []) {
      const amt = i.qty * i.unit_price;
      if (i.kind === "jasa") jasa += amt;
      else {
        part += amt;
        hpp += i.qty * (i.unit_cost ?? 0);
      }
    }
    disc += w.discount ?? 0;
    const t = woTax(w);
    tax += t;
    if (w.tax_inclusive) taxIncl += t;
  }
  const revenue = jasa + part - disc - taxIncl;
  const gross = revenue - hpp;
  const net = gross - cost;
  const pct = (a: number) => (revenue > 0 ? Math.round((a / revenue) * 1000) / 10 : 0);
  return { jasa, part, hpp, disc, tax, taxIncl, revenue, gross, cost, net, marginGross: pct(gross), marginNet: pct(net), count: wos.length };
}
