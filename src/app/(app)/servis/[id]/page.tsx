"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import {
  Button,
  Card,
  Chip,
  Dialog,
  Empty,
  ErrorNote,
  Field,
  Input,
  Seg,
  Select,
  Textarea,
  btn,
  cn,
} from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { ServicePicker, PartPicker } from "@/components/pickers";
import { useLoad, must } from "@/lib/use-load";
import { useWorkOrderLive } from "@/lib/realtime";
import { useAuth, can } from "@/lib/auth";
import { usePin } from "@/components/pin";
import { sb, errText } from "@/lib/supabase";
import {
  rp,
  num,
  parseRp,
  dateTime,
  time,
  waLink,
  isoDate,
  addDays,
  dateIso,
} from "@/lib/format";
import {
  STATUS,
  PAY_LABEL,
  itemsTotal,
  paidSum,
  woSub,
  woTax,
  woTotal,
  type Mechanic,
  type Part,
  type PayMethod,
  type Service,
  type Settings,
  type WoItem,
  type WorkOrder,
  type WoStatus,
} from "@/lib/types";

/** "Hasil cek mekanik" card on the cashier's nota. Hidden for now; set to true to bring it back. */
const SHOW_CHECK_NOTES = false;

const FLOW: WoStatus[] = [
  "cek",
  "menunggu_setuju",
  "dikerjakan",
  "selesai",
  "lunas",
];
const STEP_LABEL: Record<string, string> = {
  cek: "Cek motor",
  menunggu_setuju: "Penjelasan ke pelanggan",
  dikerjakan: "Dikerjakan",
  selesai: "Siap diambil",
  lunas: "Lunas",
};

export default function NotaDetail() {
  const { id } = useParams<{ id: string }>();
  const { profile } = useAuth();
  const desk = can.desk(profile);
  const need = usePin();
  const [finding, setFinding] = useState("");

  const { data, loading, error, reload } = useLoad(async () => {
    const [wo, services, parts, mechs, settings] = await Promise.all([
      sb()
        .from("work_orders")
        .select(
          "*, vehicles(plate,model,last_km), customers(name,phone), mechanics(name), work_order_items(*), payments(*)",
        )
        .eq("id", id)
        .single(),
      sb().from("services").select("*").order("name"),
      sb().from("parts").select("*").order("name"),
      sb().from("mechanics").select("*").eq("active", true).order("name"),
      sb().from("settings").select("*").eq("id", 1).maybeSingle(),
    ]);
    const w = must(wo) as unknown as WorkOrder;
    w.work_order_items = (w.work_order_items ?? []).sort(
      (a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name),
    );
    return {
      wo: w,
      services: must(services) as Service[],
      parts: must(parts) as Part[],
      mechs: must(mechs) as Mechanic[],
      settings: (settings.data as Settings | null) ?? null,
    };
  }, [id]);

  useWorkOrderLive(() => void reload(), id);

  const [pick, setPick] = useState<"jasa" | "part" | null>(null);
  const [notes, setNotes] = useState({
    check_notes: "",
    tools_needed: "",
    extra_findings: "",
  });
  const [notesDirty, setNotesDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  useEffect(() => {
    if (data && !notesDirty)
      setNotes({
        check_notes: data.wo.check_notes,
        tools_needed: data.wo.tools_needed,
        extra_findings: data.wo.extra_findings,
      });
  }, [data, notesDirty]);

  async function act(key: string, fn: () => Promise<unknown>, ok?: string) {
    setBusy(key);
    try {
      await fn();
      if (ok) toast.success(ok);
      await reload();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  }

  if (loading && !data) return <GearLoader label="Membuka nota" />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return null;

  const { wo, services, parts, mechs, settings } = data;
  const items = wo.work_order_items ?? [];
  const jasa = items.filter((i) => i.kind === "jasa");
  const part = items.filter((i) => i.kind === "part");
  const total = itemsTotal(items);
  const approved = ["dikerjakan", "selesai", "piutang", "lunas"].includes(
    wo.status,
  );
  const closed =
    wo.status === "lunas" || wo.status === "batal" || wo.status === "piutang";
  const grand = woTotal(wo);
  const taxNow = woTax(wo);
  const pickable = mechs.filter(
    (m) => m.takes_jobs !== false || m.id === wo.mechanic_id,
  );
  const paid = paidSum(wo);
  const editNotes = !approved && !closed;
  const canEditItems = !closed && (!approved || desk);
  const servis = wo.kind === "servis";
  const custName = wo.customers?.name ?? "pelanggan";
  const shop = settings?.shop_name || "GEARO";

  const addItem = (kind: "jasa" | "part", row: Service | Part) =>
    act("add", async () => {
      setPick(null);
      must(
        await sb()
          .from("work_order_items")
          .insert({
            work_order_id: wo.id,
            kind,
            service_id: kind === "jasa" ? row.id : null,
            part_id: kind === "part" ? row.id : null,
            name: row.name,
            unit_price:
              kind === "jasa"
                ? (row as Service).price
                : (row as Part).sell_price,
          }),
      );
    });

  const updateItem = (it: WoItem, patch: Partial<WoItem>) =>
    act("item", async () => {
      if (
        patch.unit_price !== undefined &&
        patch.unit_price !== it.unit_price &&
        !(await need("price", `ubah harga ${it.name}`))
      )
        return reload();
      must(await sb().from("work_order_items").update(patch).eq("id", it.id));
    });

  const sendFinding = () =>
    act(
      "finding",
      async () => {
        must(
          await sb()
            .from("work_orders")
            .update({ new_findings: finding.trim(), findings_pending: true })
            .eq("id", wo.id),
        );
        setFinding("");
      },
      "Temuan dikirim ke kasir",
    );
  const removeItem = (it: WoItem) =>
    act(
      "item",
      async () =>
        must(await sb().from("work_order_items").delete().eq("id", it.id)),
      "Dihapus dari nota",
    );

  const saveNotes = () =>
    act(
      "notes",
      async () => {
        must(await sb().from("work_orders").update(notes).eq("id", wo.id));
        setNotesDirty(false);
      },
      "Hasil cek disimpan",
    );

  const sendCheck = () =>
    act(
      "send",
      async () => {
        must(
          await sb()
            .from("work_orders")
            .update({
              ...notes,
              status: "menunggu_setuju",
              checked_at: new Date().toISOString(),
            })
            .eq("id", wo.id),
        );
        setNotesDirty(false);
      },
      "Hasil cek terkirim ke kasir",
    );

  const estimateText = () =>
    [
      `Halo ${custName}, estimasi servis ${wo.vehicles?.model ?? ""} ${wo.vehicles?.plate ?? ""} dari ${shop}:`,
      ...items.map(
        (i) =>
          `- ${i.name}${i.qty > 1 ? ` x${i.qty}` : ""}: ${rp(i.qty * i.unit_price)}`,
      ),
      Number(wo.tax_rate) > 0
        ? `PPN ${Number(wo.tax_rate)}%${wo.tax_inclusive ? " (sudah termasuk)" : ""}: ${rp(taxNow)}`
        : "",
      `Total ${rp(grand)}.`,
      wo.check_notes ? `Catatan mekanik: ${wo.check_notes}` : "",
      "Balas SETUJU kalau boleh dikerjakan. Terima kasih.",
    ]
      .filter(Boolean)
      .join("\n");

  const readyText = () =>
    `Halo ${custName}, motor ${wo.vehicles?.model ?? ""} ${wo.vehicles?.plate ?? ""} sudah selesai dan siap diambil. Total ${rp(grand)}. Terima kasih, ${shop}.`;

  const stepIdx =
    wo.status === "piutang" ? FLOW.length - 1 : FLOW.indexOf(wo.status);
  const billText = () =>
    `Halo ${custName}, mengingatkan tagihan servis ${wo.vehicles?.model ?? ""} ${wo.vehicles?.plate ?? ""} di ${shop}: sisa ${rp(grand - paid)}${wo.due_date ? `, janji bayar ${dateIso(wo.due_date)}` : ""}. Terima kasih.`;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link
            href="/servis"
            className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"
          >
            <Icon name="back" size={16} />
            Daftar servis
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="font-cond text-[38px] font-bold leading-none sm:text-[42px]">
              {servis ? wo.vehicles?.plate : "Jual barang"}
            </h1>
            <Chip
              tone={STATUS[wo.status].tone}
              pulse={
                wo.status === "dikerjakan" || wo.status === "menunggu_setuju"
              }
            >
              {STATUS[wo.status].label}
            </Chip>
          </div>
          <p className="mt-1 text-sm text-muted">
            <span className="num text-base text-[#4a4e54]">{wo.number}</span>,
            dibuat {dateTime(wo.created_at)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(wo.status === "lunas" || wo.status === "piutang") && (
            <a
              href={`/struk/${wo.id}`}
              target="_blank"
              rel="noreferrer"
              className={btn({ variant: "dark" })}
            >
              <Icon name="print" />
              {wo.status === "lunas" ? "Cetak struk" : "Cetak nota"}
            </a>
          )}
          {desk && !closed && (
            <Button variant="danger" onClick={() => setConfirmCancel(true)}>
              Batalkan nota
            </Button>
          )}
        </div>
      </div>

      {servis && wo.status !== "batal" && (
        <Card delay={30} aria-label="Tahap servis">
          <ol className="flex flex-wrap gap-y-3">
            {FLOW.map((s, i) => {
              const done = i < stepIdx || wo.status === "lunas";
              const now = i === stepIdx && wo.status !== "lunas";
              const sub =
                s === "cek"
                  ? wo.checked_at
                    ? `${time(wo.checked_at)}, ${wo.mechanics?.name ?? "mekanik"}`
                    : (wo.mechanics?.name ?? "Belum ada mekanik")
                  : s === "menunggu_setuju"
                    ? wo.approved_at
                      ? `${time(wo.approved_at)}, ${wo.approval_method === "wa" ? "lewat WA" : "langsung di kasir"}`
                      : "Kasir"
                    : s === "dikerjakan"
                      ? approved
                        ? `${items.filter((x) => x.done).length} dari ${items.length} selesai`
                        : "Belum"
                      : s === "selesai"
                        ? wo.finished_at
                          ? time(wo.finished_at)
                          : "Belum"
                        : wo.status === "piutang"
                          ? `Bayar nanti, janji ${wo.due_date ? dateIso(wo.due_date) : ""}`
                          : wo.paid_at
                            ? time(wo.paid_at)
                            : "Belum";
              return (
                <li
                  key={s}
                  className="flex min-w-[150px] flex-1 items-center gap-2.5"
                  aria-current={now ? "step" : undefined}
                >
                  <span
                    className={cn(
                      "grid size-[30px] shrink-0 place-items-center rounded-full font-cond text-sm font-bold",
                      done
                        ? "bg-ok text-white"
                        : now
                          ? "animate-pulse-dot bg-gear text-ink shadow-[0_0_0_5px_rgba(245,196,0,.28)]"
                          : "bg-greybg text-muted",
                    )}
                  >
                    {done ? (
                      <Icon name="check" size={15} strokeWidth={3} />
                    ) : (
                      i + 1
                    )}
                  </span>
                  <span className="min-w-0 leading-tight">
                    <strong className="block text-sm">
                      {s === "lunas" && wo.status === "piutang"
                        ? "Piutang"
                        : STEP_LABEL[s]}
                    </strong>
                    <small className="text-xs text-muted">{sub}</small>
                  </span>
                  {i < FLOW.length - 1 && (
                    <span
                      className={cn(
                        "mr-3 hidden h-0.5 min-w-3 flex-1 rounded sm:block",
                        done ? "bg-ok" : "bg-line",
                      )}
                    />
                  )}
                </li>
              );
            })}
          </ol>
        </Card>
      )}

      <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
        <div className="flex min-w-0 flex-col gap-5 xl:flex-[3]">
          {servis && (
            <Card
              className="flex flex-col gap-3.5"
              delay={60}
              aria-labelledby="mtr"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="mtr" className="text-[17px] font-bold">
                  Motor dan pelanggan
                </h2>
                {wo.customer_id && (
                  <Link
                    href={`/pelanggan?id=${wo.customer_id}`}
                    className="text-sm font-semibold underline-offset-4 hover:underline"
                  >
                    Riwayat pelanggan
                  </Link>
                )}
              </div>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Info
                  label="Motor"
                  value={wo.vehicles?.model || "Belum diisi"}
                />
                <KmInfo
                  km={wo.km}
                  canEdit={desk && wo.status !== "batal"}
                  onSave={(v) =>
                    act(
                      "km",
                      async () =>
                        must(
                          await sb()
                            .from("work_orders")
                            .update({ km: v })
                            .eq("id", wo.id),
                        ),
                      "Kilometer disimpan",
                    )
                  }
                />
                <Info
                  label="Pelanggan"
                  value={wo.customers?.name ?? "Belum diisi"}
                />
                <Info
                  label="WhatsApp"
                  value={wo.customers?.phone || "Belum diisi"}
                />
              </dl>
              <div className="flex flex-wrap items-end gap-3">
                <Field
                  label="Mekanik"
                  htmlFor="mk"
                  className="min-w-[200px] flex-1"
                >
                  <Select
                    id="mk"
                    value={wo.mechanic_id ?? ""}
                    disabled={!desk || closed}
                    onChange={(e) =>
                      act(
                        "mech",
                        async () =>
                          must(
                            await sb()
                              .from("work_orders")
                              .update({ mechanic_id: e.target.value || null })
                              .eq("id", wo.id),
                          ),
                        "Mekanik diganti",
                      )
                    }
                  >
                    <option value="">Belum ada</option>
                    {pickable.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <p className="rounded-xl bg-soft px-3.5 py-2.5 text-[15px]">
                <span className="font-semibold">Keluhan:</span>{" "}
                {wo.complaint || "Tidak diisi"}
              </p>
            </Card>
          )}

          {servis && SHOW_CHECK_NOTES && (
            <Card
              className="flex flex-col gap-3.5"
              delay={90}
              aria-labelledby="cek"
            >
              <div>
                <h2 id="cek" className="text-[17px] font-bold">
                  Hasil cek mekanik
                </h2>
                <p className="text-[13px] text-muted">
                  Kasir memakai ini saat menjelaskan ke pelanggan
                </p>
              </div>
              <Field label="Kondisi dan yang perlu dibongkar" htmlFor="cn">
                <Textarea
                  id="cn"
                  rows={3}
                  value={notes.check_notes}
                  disabled={!editNotes}
                  onChange={(e) => {
                    setNotes({ ...notes, check_notes: e.target.value });
                    setNotesDirty(true);
                  }}
                  placeholder="Misalnya roller aus dan CVT kotor, perlu bongkar CVT"
                />
              </Field>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <Field label="Perlu alat atau bahan khusus" htmlFor="tl">
                  <Input
                    id="tl"
                    value={notes.tools_needed}
                    disabled={!editNotes}
                    onChange={(e) => {
                      setNotes({ ...notes, tools_needed: e.target.value });
                      setNotesDirty(true);
                    }}
                    placeholder="Treker puli, sudah ada"
                  />
                </Field>
                <Field label="Temuan lain, belum ditagih" htmlFor="ex">
                  <Input
                    id="ex"
                    value={notes.extra_findings}
                    disabled={!editNotes}
                    onChange={(e) => {
                      setNotes({ ...notes, extra_findings: e.target.value });
                      setNotesDirty(true);
                    }}
                    placeholder="Ban belakang mulai tipis"
                  />
                </Field>
              </div>
              {editNotes && notesDirty && (
                <Button
                  className="self-start"
                  busy={busy === "notes"}
                  onClick={saveNotes}
                >
                  Simpan hasil cek
                </Button>
              )}
            </Card>
          )}

          <ItemsCard
            title={servis ? "Jasa servis" : "Jasa"}
            sub={
              servis
                ? "Ongkos kerja mekanik, tidak mengurangi stok"
                : "Kalau ada jasa pasang"
            }
            items={jasa}
            approved={approved}
            canEdit={canEditItems}
            canPrice={desk && !closed}
            onAdd={() => setPick("jasa")}
            addLabel="Tambah jasa"
            onUpdate={updateItem}
            onRemove={removeItem}
            delay={120}
          />
          <ItemsCard
            title="Suku cadang dari stok"
            sub={
              approved
                ? "Stok sudah dikurangi"
                : "Stok berkurang setelah pelanggan setuju"
            }
            items={part}
            parts={parts}
            approved={approved}
            canEdit={canEditItems}
            canPrice={desk && !closed}
            onAdd={() => setPick("part")}
            addLabel="Ambil dari stok"
            onUpdate={updateItem}
            onRemove={removeItem}
            delay={150}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-5 xl:sticky xl:top-4 xl:flex-[2]">
          {wo.findings_pending && (
            <Card
              className="flex flex-col gap-3 border-gear bg-[#fff8d9]"
              delay={60}
              aria-labelledby="temuan"
            >
              <h2 id="temuan" className="text-[17px] font-bold">
                Temuan baru dari mekanik
              </h2>
              <p className="text-[15px]">{wo.new_findings}</p>
              {desk ? (
                <>
                  <p className="text-sm text-[#4a4e54]">
                    Jelaskan ke pelanggan. Kalau setuju, tambahkan jasa atau
                    part di nota ini, lalu tandai sudah dijelaskan.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {wo.customers?.phone && (
                      <a
                        href={waLink(
                          wo.customers.phone,
                          `Halo ${custName}, saat mengerjakan ${wo.vehicles?.model ?? "motor"} ${wo.vehicles?.plate ?? ""}, mekanik menemukan: ${wo.new_findings}. Mau sekalian dikerjakan? Nanti kami kabari biayanya. ${shop}`,
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className={btn({ variant: "dark", size: "sm" })}
                      >
                        <Icon name="chat" size={16} />
                        Tanya lewat WA
                      </a>
                    )}
                    <Button
                      size="sm"
                      busy={busy === "clear"}
                      onClick={() =>
                        act(
                          "clear",
                          async () =>
                            must(
                              await sb()
                                .from("work_orders")
                                .update({ findings_pending: false })
                                .eq("id", wo.id),
                            ),
                          "Temuan sudah ditangani",
                        )
                      }
                    >
                      Sudah dijelaskan
                    </Button>
                  </div>
                </>
              ) : (
                <p className="text-sm text-[#4a4e54]">
                  Sudah di kasir. Kerjakan setelah ada tambahan di nota.
                </p>
              )}
            </Card>
          )}
          {servis && wo.status === "cek" && (
            <Card
              className="flex flex-col gap-3 border-gear bg-[#fff8d9]"
              delay={80}
            >
              <h2 className="text-[17px] font-bold">Selesai mengecek?</h2>
              <p className="text-sm text-[#4a4e54]">
                Isi hasil cek, jasa, dan part yang perlu. Lalu kirim ke kasir
                untuk dijelaskan ke pelanggan.
              </p>
              <Button
                variant="primary"
                size="lg"
                busy={busy === "send"}
                disabled={items.length === 0 && !notes.check_notes}
                onClick={sendCheck}
              >
                Kirim hasil cek ke kasir
              </Button>
            </Card>
          )}

          {servis &&
            (wo.status === "menunggu_setuju" ||
              (wo.status === "cek" && desk)) && (
              <Approval
                desk={desk}
                total={grand}
                phone={wo.customers?.phone ?? ""}
                estimateText={estimateText()}
                busy={busy}
                onApprove={(method) =>
                  act(
                    "approve",
                    async () =>
                      must(
                        await sb().rpc("approve_work_order", {
                          p_id: wo.id,
                          p_method: method,
                        }),
                      ),
                    "Persetujuan dicatat, mekanik bisa mulai",
                  )
                }
                disabled={items.length === 0}
              />
            )}

          {servis && wo.status === "dikerjakan" && (
            <Card className="flex flex-col gap-3" delay={80}>
              <h2 className="text-[17px] font-bold">Sedang dikerjakan</h2>
              <Progress
                done={items.filter((i) => i.done).length}
                total={items.length}
              />
              <p className="text-sm text-muted">
                Mekanik mencentang pekerjaan yang selesai. Temuan baru
                dijelaskan ke pelanggan dulu lewat kasir.
              </p>
              {!wo.findings_pending && (
                <form
                  className="flex flex-col gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (finding.trim()) sendFinding();
                  }}
                >
                  <Field label="Ada temuan baru?" htmlFor="tm">
                    <Input
                      id="tm"
                      value={finding}
                      onChange={(e) => setFinding(e.target.value)}
                      placeholder="Misalnya ban depan benjol"
                    />
                  </Field>
                  {finding.trim() && (
                    <Button
                      type="submit"
                      size="sm"
                      busy={busy === "finding"}
                      className="self-start"
                    >
                      Kirim temuan ke kasir
                    </Button>
                  )}
                </form>
              )}
              <Button
                variant="dark"
                busy={busy === "finish"}
                onClick={() =>
                  act(
                    "finish",
                    async () =>
                      must(
                        await sb()
                          .from("work_orders")
                          .update({
                            status: "selesai",
                            finished_at: new Date().toISOString(),
                          })
                          .eq("id", wo.id),
                      ),
                    "Motor siap diambil",
                  )
                }
              >
                Selesai, siap diambil
              </Button>
            </Card>
          )}

          {servis && wo.status === "selesai" && (
            <Card className="flex flex-col gap-3" delay={80}>
              <h2 className="text-[17px] font-bold">Motor siap diambil</h2>
              <p className="text-sm text-muted">
                Selesai {wo.finished_at ? time(wo.finished_at) : ""}. Kabari
                pelanggan supaya cepat diambil.
              </p>
              {wo.customers?.phone ? (
                <a
                  href={waLink(wo.customers.phone, readyText())}
                  target="_blank"
                  rel="noreferrer"
                  className={btn({ variant: "dark" })}
                >
                  <Icon name="chat" />
                  Kabari lewat WA
                </a>
              ) : (
                <p className="text-sm text-warn">
                  Nomor WA pelanggan belum diisi.
                </p>
              )}
              {desk && (
                <Button
                  variant="ghost"
                  size="sm"
                  busy={busy === "reopen"}
                  onClick={() =>
                    act("reopen", async () =>
                      must(
                        await sb()
                          .from("work_orders")
                          .update({ status: "dikerjakan", finished_at: null })
                          .eq("id", wo.id),
                      ),
                    )
                  }
                >
                  Buka lagi, masih ada yang dikerjakan
                </Button>
              )}
            </Card>
          )}

          {desk &&
            (wo.status === "dikerjakan" ||
              wo.status === "selesai" ||
              (!servis && !closed)) && (
              <Payment
                wo={wo}
                total={total}
                settings={settings}
                disabled={items.length === 0}
                onPaid={reload}
                canDefer={servis && !!wo.customer_id}
              />
            )}

          {wo.status === "piutang" && (
            <Card
              className="flex flex-col gap-2.5 border-gear"
              delay={80}
              aria-labelledby="piu"
            >
              <h2 id="piu" className="text-[17px] font-bold">
                Bayar nanti
              </h2>
              <div className="flex justify-between gap-2">
                <span>Total</span>
                <span className="num text-lg">{rp(grand)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Sudah dibayar</span>
                <span className="num text-lg">{rp(paid)}</span>
              </div>
              <div className="flex items-baseline justify-between gap-2 border-t-2 border-ink pt-2.5">
                <span className="font-bold">Sisa tagihan</span>
                <span className="num text-[32px] leading-none">
                  {rp(grand - paid)}
                </span>
              </div>
              <p className="text-sm text-muted">
                Janji bayar {wo.due_date ? dateIso(wo.due_date) : "belum diisi"}
              </p>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/piutang?id=${wo.id}`}
                  className={btn({ variant: "primary" })}
                >
                  Terima pembayaran
                </Link>
                {wo.customers?.phone && (
                  <a
                    href={waLink(wo.customers.phone, billText())}
                    target="_blank"
                    rel="noreferrer"
                    className={btn()}
                  >
                    <Icon name="chat" />
                    Tagih lewat WA
                  </a>
                )}
              </div>
            </Card>
          )}

          {wo.status === "lunas" && (
            <Card className="flex flex-col gap-2 bg-ink text-white" delay={80}>
              <h2 className="text-[17px] font-bold">Lunas</h2>
              <div className="flex justify-between gap-2 text-[#c9ccd1]">
                <span>Total</span>
                <span>{rp(grand)}</span>
              </div>
              {(wo.payments ?? []).length > 1 ? (
                (wo.payments ?? []).map((p) => (
                  <div
                    key={p.id}
                    className="flex justify-between gap-2 text-[#c9ccd1]"
                  >
                    <span>
                      {PAY_LABEL[p.method]}, {dateTime(p.paid_at)}
                    </span>
                    <span>{rp(p.amount)}</span>
                  </div>
                ))
              ) : (
                <div className="flex justify-between gap-2 text-[#c9ccd1]">
                  <span>
                    {wo.payment_method ? PAY_LABEL[wo.payment_method] : ""}
                  </span>
                  <span>{dateTime(wo.paid_at)}</span>
                </div>
              )}
              <a
                href={`/struk/${wo.id}`}
                target="_blank"
                rel="noreferrer"
                className={cn(btn({ variant: "primary" }), "mt-2")}
              >
                <Icon name="print" />
                Cetak struk
              </a>
            </Card>
          )}

          {wo.status === "batal" && (
            <Card delay={80}>
              <h2 className="text-[17px] font-bold">Nota dibatalkan</h2>
              <p className="mt-1 text-sm text-muted">
                Stok part yang sempat dikurangi sudah dikembalikan.
              </p>
            </Card>
          )}

          {!desk && !closed && approved && (
            <p className="text-sm text-muted">Pembayaran dicatat oleh kasir.</p>
          )}
        </div>
      </div>

      <ServicePicker
        open={pick === "jasa"}
        onOpenChange={(v) => setPick(v ? "jasa" : null)}
        services={services}
        onPick={(s) => addItem("jasa", s)}
      />
      <PartPicker
        open={pick === "part"}
        onOpenChange={(v) => setPick(v ? "part" : null)}
        parts={parts}
        onPick={(p) => addItem("part", p)}
      />
      <Dialog
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title="Batalkan nota ini?"
        description="Part yang sudah dikurangi dari stok akan dikembalikan. Nota tetap tersimpan dengan status batal."
      >
        <div className="flex justify-end gap-2">
          <Button onClick={() => setConfirmCancel(false)}>Tidak jadi</Button>
          <Button
            variant="danger"
            busy={busy === "cancel"}
            onClick={() =>
              act(
                "cancel",
                async () => {
                  if (!(await need("cancel", "membatalkan nota"))) return;
                  must(await sb().rpc("cancel_work_order", { p_id: wo.id }));
                  setConfirmCancel(false);
                },
                "Nota dibatalkan",
              )
            }
          >
            Ya, batalkan
          </Button>
        </div>
      </Dialog>
    </>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="mt-0.5 font-semibold">{value}</dd>
    </div>
  );
}

function KmInfo({
  km,
  canEdit,
  onSave,
}: {
  km: number | null;
  canEdit: boolean;
  onSave: (v: number | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(km ? num(km) : "");
  if (editing) {
    return (
      <div>
        <dt className="text-[13px] text-muted">Kilometer</dt>
        <dd className="mt-0.5 flex gap-1.5">
          <Input
            autoFocus
            value={v}
            onChange={(e) => setV(e.target.value)}
            inputMode="numeric"
            aria-label="Kilometer"
            className="min-h-10 w-28"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                setEditing(false);
                onSave(parseRp(v) || null);
              }
            }}
          />
          <Button
            size="sm"
            variant="dark"
            onClick={() => {
              setEditing(false);
              onSave(parseRp(v) || null);
            }}
          >
            Simpan
          </Button>
        </dd>
      </div>
    );
  }
  return (
    <div>
      <dt className="text-[13px] text-muted">Kilometer</dt>
      <dd className="mt-0.5 flex items-center gap-2 font-semibold">
        {km ? (
          num(km)
        ) : (
          <span className="font-normal text-muted">Belum diisi</span>
        )}
        {canEdit && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="rounded-md px-1.5 text-sm font-semibold text-info underline-offset-4 hover:underline"
          >
            {km ? "Ubah" : "Isi"}
          </button>
        )}
      </dd>
    </div>
  );
}

function Progress({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between text-sm font-semibold">
        <span>Pekerjaan</span>
        <span>
          {done} dari {total} selesai
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-line2">
        <div
          className="h-full rounded-full bg-ok transition-[width] duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function ItemsCard(props: {
  title: string;
  sub: string;
  items: WoItem[];
  parts?: Part[];
  approved: boolean;
  canEdit: boolean;
  canPrice: boolean;
  addLabel: string;
  onAdd: () => void;
  onUpdate: (it: WoItem, patch: Partial<WoItem>) => void;
  onRemove: (it: WoItem) => void;
  delay: number;
}) {
  const {
    title,
    sub,
    items,
    parts,
    approved,
    canEdit,
    canPrice,
    addLabel,
    onAdd,
    onUpdate,
    onRemove,
    delay,
  } = props;
  const sum = itemsTotal(items);
  return (
    <Card className="overflow-hidden p-0" delay={delay} aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-3 pt-4">
        <div>
          <h2 className="text-[17px] font-bold">{title}</h2>
          <p className="text-[13px] text-muted">{sub}</p>
        </div>
        {canEdit && (
          <Button size="sm" onClick={onAdd}>
            <Icon name="plus" size={16} strokeWidth={2.4} />
            {addLabel}
          </Button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="border-t border-line2 px-5 py-4 text-sm text-muted">
          Belum ada.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="tbl min-w-[520px]">
            <thead>
              <tr>
                {approved && (
                  <th scope="col" className="w-12">
                    Beres
                  </th>
                )}
                <th scope="col">Nama</th>
                <th scope="col" className="w-24">
                  Jumlah
                </th>
                <th scope="col" className="r w-36">
                  Harga
                </th>
                <th scope="col" className="r">
                  Subtotal
                </th>
                {canEdit && (
                  <th scope="col" className="w-12">
                    <span className="sr-only">Hapus</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {items.map((it) => {
                const p = parts?.find((x) => x.id === it.part_id);
                return (
                  <tr key={it.id}>
                    {approved && (
                      <td>
                        <input
                          type="checkbox"
                          checked={it.done}
                          onChange={(e) =>
                            onUpdate(it, { done: e.target.checked })
                          }
                          className="size-5 accent-[#1f7a45]"
                          aria-label={`${it.name} sudah dikerjakan`}
                        />
                      </td>
                    )}
                    <td>
                      <div
                        className={cn(
                          "font-semibold",
                          it.done && "text-muted line-through",
                        )}
                      >
                        {it.name}
                      </div>
                      {p && !approved && (
                        <div className="text-[13px] text-muted">
                          Stok sekarang {p.stock}
                        </div>
                      )}
                    </td>
                    <td>
                      {canEdit && (!approved || canPrice) ? (
                        <Input
                          key={`q-${it.id}-${it.qty}`}
                          defaultValue={it.qty}
                          inputMode="numeric"
                          className="min-h-10 w-20 text-center"
                          aria-label={`Jumlah ${it.name}`}
                          onBlur={(e) => {
                            const q = Math.max(
                              1,
                              parseInt(e.target.value, 10) || 1,
                            );
                            if (q !== it.qty) onUpdate(it, { qty: q });
                          }}
                        />
                      ) : (
                        it.qty
                      )}
                    </td>
                    <td className="r">
                      {canPrice ? (
                        <Input
                          key={`p-${it.id}-${it.unit_price}`}
                          defaultValue={num(it.unit_price)}
                          inputMode="numeric"
                          className="min-h-10 w-32 text-right"
                          aria-label={`Harga ${it.name}`}
                          onBlur={(e) => {
                            const v = parseRp(e.target.value);
                            if (v !== it.unit_price)
                              onUpdate(it, { unit_price: v });
                          }}
                        />
                      ) : (
                        rp(it.unit_price)
                      )}
                    </td>
                    <td className="r font-semibold">
                      {rp(it.qty * it.unit_price)}
                    </td>
                    {canEdit && (
                      <td>
                        <button
                          type="button"
                          onClick={() => onRemove(it)}
                          className="grid size-10 place-items-center rounded-lg text-muted hover:bg-soft hover:text-bad"
                          aria-label={`Hapus ${it.name}`}
                        >
                          <Icon name="x" size={16} strokeWidth={2.2} />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {items.length > 0 && (
        <div className="flex justify-between gap-3 border-t border-line px-5 py-3 font-bold">
          <span>Total {title.toLowerCase()}</span>
          <span className="num text-xl">{rp(sum)}</span>
        </div>
      )}
    </Card>
  );
}

function Approval({
  desk,
  total,
  phone,
  estimateText,
  busy,
  onApprove,
  disabled,
}: {
  desk: boolean;
  total: number;
  phone: string;
  estimateText: string;
  busy: string | null;
  onApprove: (m: "langsung" | "wa") => void;
  disabled: boolean;
}) {
  const [how, setHow] = useState<"langsung" | "wa">("langsung");
  return (
    <Card className="flex flex-col gap-3" delay={100} aria-labelledby="setuju">
      <div className="flex items-center justify-between gap-2">
        <h2 id="setuju" className="text-[17px] font-bold">
          Persetujuan pelanggan
        </h2>
        <span className="num text-2xl">{rp(total)}</span>
      </div>
      {!desk ? (
        <p className="rounded-xl bg-[#fff8d9] px-3.5 py-2.5 text-sm">
          Hasil cek sudah di kasir. Jangan dibongkar dulu sampai kasir mencatat
          pelanggan setuju.
        </p>
      ) : (
        <>
          <Seg
            label="Cara minta persetujuan"
            value={how}
            onChange={setHow}
            className="flex"
            options={[
              { value: "langsung", label: "Ada di bengkel" },
              { value: "wa", label: "Lewat WA" },
            ]}
          />
          {how === "langsung" ? (
            <>
              <p className="text-sm text-muted">
                Jelaskan hasil cek ke pelanggan di meja kasir sambil menunjukkan
                rincian nota ini. Kalau setuju, catat di sini.
              </p>
              <Button
                variant="primary"
                size="lg"
                busy={busy === "approve"}
                disabled={disabled}
                onClick={() => onApprove("langsung")}
              >
                Pelanggan setuju, mulai kerjakan
              </Button>
            </>
          ) : (
            <>
              <pre className="whitespace-pre-wrap rounded-[14px_14px_14px_4px] border border-line bg-soft p-3.5 font-sans text-sm leading-relaxed">
                {estimateText}
              </pre>
              {phone ? (
                <a
                  href={waLink(phone, estimateText)}
                  target="_blank"
                  rel="noreferrer"
                  className={btn({ variant: "dark" })}
                >
                  <Icon name="chat" />
                  Kirim estimasi lewat WA
                </a>
              ) : (
                <p className="text-sm text-warn">
                  Nomor WA pelanggan belum diisi.
                </p>
              )}
              <Button
                busy={busy === "approve"}
                disabled={disabled}
                onClick={() => onApprove("wa")}
              >
                Pelanggan sudah balas setuju
              </Button>
            </>
          )}
          {disabled && (
            <p className="text-xs text-muted">Tambahkan jasa atau part dulu.</p>
          )}
        </>
      )}
    </Card>
  );
}

function Payment({
  wo,
  total,
  settings,
  disabled,
  onPaid,
  canDefer,
}: {
  wo: WorkOrder;
  total: number;
  settings: Settings | null;
  disabled: boolean;
  onPaid: () => Promise<void>;
  canDefer: boolean;
}) {
  const need = usePin();
  const [mode, setMode] = useState<"now" | "later">("now");
  const [dueDate, setDueDate] = useState(isoDate(addDays(new Date(), 7)));
  const [down, setDown] = useState("");
  const [method, setMethod] = useState<PayMethod>("tunai");
  const [disc, setDisc] = useState(String(wo.discount || ""));
  const [cash, setCash] = useState("");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const taxWas = Number(wo.tax_rate ?? 0) > 0;
  const [taxOn, setTaxOn] = useState(taxWas);
  const taxChanged = taxOn !== taxWas;
  const showTax = !!settings?.tax_enabled || taxWas;
  const discount = parseRp(disc);
  const calc = {
    discount,
    work_order_items: wo.work_order_items,
    tax_rate: !taxOn
      ? 0
      : taxChanged
        ? Number(settings?.tax_rate ?? 0)
        : Number(wo.tax_rate),
    tax_inclusive: taxChanged ? !!settings?.tax_inclusive : wo.tax_inclusive,
  };
  const rate = Number(calc.tax_rate);
  const sub = woSub(calc);
  const tax = woTax(calc);
  const due = woTotal(calc);
  void total;
  const received = method === "tunai" ? parseRp(cash) : due;
  const change = received - due;
  const quick = useMemo(() => {
    const r = [due];
    for (const step of [10000, 50000, 100000]) {
      const v = Math.ceil(due / step) * step;
      if (v > due && !r.includes(v)) r.push(v);
    }
    return r.slice(0, 4);
  }, [due]);
  const ok = !disabled && (method === "tunai" ? received >= due : checked);

  async function pay() {
    if (
      discount > 0 &&
      discount !== (wo.discount ?? 0) &&
      !(await need("price", `potongan ${rp(discount)}`))
    )
      return;
    if (
      taxChanged &&
      !(await need("price", taxOn ? "memakai PPN" : "nota tanpa PPN"))
    )
      return;
    setBusy(true);
    const p_tax = taxChanged ? taxOn : null;
    const { error } =
      mode === "now"
        ? await sb().rpc("pay_work_order", {
            p_id: wo.id,
            p_method: method,
            p_amount: received,
            p_discount: discount,
            p_tax,
          })
        : await sb().rpc("defer_work_order", {
            p_id: wo.id,
            p_due: dueDate,
            p_down: parseRp(down),
            p_method: method,
            p_discount: discount,
            p_tax,
          });
    setBusy(false);
    if (error) return toast.error(errText(error));
    toast.success(
      mode === "now"
        ? "Lunas. Struk siap dicetak."
        : "Tercatat sebagai piutang. Nota siap dicetak.",
    );
    window.open(`/struk/${wo.id}`, "_blank");
    await onPaid();
  }
  const downV = parseRp(down);
  const okLater =
    !disabled &&
    !!dueDate &&
    downV < due &&
    (downV === 0 || method === "tunai" || checked);

  return (
    <Card
      as="aside"
      className="flex flex-col gap-3"
      delay={120}
      aria-labelledby="bayar"
    >
      <h2 id="bayar" className="text-[17px] font-bold">
        Pembayaran
      </h2>
      {canDefer && (
        <Seg
          label="Kapan dibayar"
          value={mode}
          onChange={setMode}
          className="flex"
          options={[
            { value: "now", label: "Bayar sekarang" },
            { value: "later", label: "Bayar nanti" },
          ]}
        />
      )}
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="disc">Potongan</label>
        <Input
          id="disc"
          value={disc}
          onChange={(e) => setDisc(e.target.value)}
          inputMode="numeric"
          placeholder="0"
          className="w-36 text-right"
        />
      </div>
      {showTax && (
        <label className="flex items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-2.5">
          <span className="flex items-center gap-2.5">
            <input
              type="checkbox"
              className="size-5 accent-[#16181b]"
              checked={taxOn}
              onChange={(e) => setTaxOn(e.target.checked)}
            />
            <span>
              PPN{" "}
              {Number(
                taxOn && !taxChanged
                  ? wo.tax_rate
                  : (settings?.tax_rate ?? wo.tax_rate),
              )}
              %
              <span className="block text-xs text-muted">
                {calc.tax_inclusive
                  ? "Sudah termasuk di harga"
                  : "Ditambahkan di atas harga"}
              </span>
            </span>
          </span>
          <span className="num text-lg">{taxOn ? rp(tax) : "Tidak"}</span>
        </label>
      )}
      {rate > 0 && (
        <div className="flex flex-col gap-0.5 text-sm text-[#4a4e54]">
          <div className="flex justify-between">
            <span>
              {calc.tax_inclusive ? "Harga sebelum PPN (DPP)" : "Subtotal"}
            </span>
            <span>{rp(calc.tax_inclusive ? sub - tax : sub)}</span>
          </div>
          <div className="flex justify-between">
            <span>PPN {rate}%</span>
            <span>{rp(tax)}</span>
          </div>
        </div>
      )}
      <div className="flex items-baseline justify-between gap-3 border-t-2 border-ink pt-3">
        <span className="text-[17px] font-bold">Total</span>
        <span className="num text-[38px] leading-none">{rp(due)}</span>
      </div>
      {mode === "later" && (
        <div className="flex flex-col gap-2.5 rounded-xl bg-soft p-3.5">
          <Field label="Janji bayar tanggal" htmlFor="due">
            <Input
              id="due"
              type="date"
              value={dueDate}
              min={isoDate()}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </Field>
          <Field label="Uang muka (boleh kosong)" htmlFor="dp">
            <Input
              id="dp"
              value={down}
              onChange={(e) => setDown(e.target.value)}
              inputMode="numeric"
              placeholder="0"
            />
          </Field>
          <p className="text-xs text-muted">
            Sisa {rp(Math.max(0, due - downV))} masuk ke Piutang dan bisa
            dicicil.
          </p>
        </div>
      )}
      {(mode === "now" || downV > 0) && (
        <Seg
          label="Cara bayar"
          value={method}
          onChange={(m) => {
            setMethod(m);
            setChecked(false);
          }}
          className="flex"
          options={[
            { value: "tunai", label: "Tunai" },
            { value: "transfer", label: "Transfer" },
            { value: "qris", label: "QRIS" },
          ]}
        />
      )}
      {mode === "now" && method === "tunai" && (
        <div className="flex flex-col gap-2.5">
          <Field label="Uang diterima" htmlFor="cash">
            <Input
              id="cash"
              value={cash}
              onChange={(e) => setCash(e.target.value)}
              inputMode="numeric"
              className="text-lg font-semibold"
              placeholder={num(due)}
            />
          </Field>
          <div className="flex flex-wrap gap-1.5">
            {quick.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setCash(num(v))}
                className="min-h-10 rounded-lg border border-line px-3 text-sm font-semibold hover:border-ink"
              >
                {v === due ? "Uang pas" : rp(v)}
              </button>
            ))}
          </div>
          <div className="flex justify-between">
            <span>Kembalian</span>
            <strong
              className={cn(
                "num text-[22px]",
                cash && change < 0 && "text-bad",
              )}
            >
              {!cash
                ? rp(0)
                : change < 0
                  ? `Kurang ${rp(-change)}`
                  : rp(change)}
            </strong>
          </div>
        </div>
      )}
      {(mode === "now" || downV > 0) && method === "transfer" && (
        <div className="flex flex-col gap-2.5">
          <div className="rounded-xl bg-soft px-3.5 py-3">
            {settings?.bank_account ? (
              <>
                {settings.bank_name}
                <br />
                <strong className="num text-xl">{settings.bank_account}</strong>
                <br />
                a.n. {settings.bank_holder}
              </>
            ) : (
              <span className="text-sm text-muted">
                Rekening belum diisi di menu Pembayaran.
              </span>
            )}
          </div>
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              className="mt-0.5 size-5 accent-[#16181b]"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
            />
            Transfer sudah dicek masuk
          </label>
        </div>
      )}
      {(mode === "now" || downV > 0) && method === "qris" && (
        <div className="flex flex-col gap-2.5">
          {settings?.qris_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={settings.qris_url}
              alt="QRIS bengkel"
              className="mx-auto w-[180px] rounded-lg border border-line bg-white p-1.5"
            />
          )}
          <p className="text-sm text-[#4a4e54]">
            Minta pelanggan scan QRIS di meja kasir, lalu cek notifikasi masuk.
          </p>
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              className="mt-0.5 size-5 accent-[#16181b]"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
            />
            Pembayaran QRIS sudah masuk
          </label>
        </div>
      )}
      <Button
        variant="primary"
        size="lg"
        busy={busy}
        disabled={mode === "now" ? !ok : !okLater}
        onClick={pay}
      >
        <Icon name="print" />
        {mode === "now" ? "Lunas, cetak struk" : "Simpan piutang, cetak nota"}
      </Button>
      {disabled && (
        <Empty title="Nota masih kosong">
          Tambahkan jasa atau barang dulu.
        </Empty>
      )}
    </Card>
  );
}
