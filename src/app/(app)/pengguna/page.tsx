"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PageHead } from "@/components/page-head";
import { SubNav } from "@/components/sub-nav";
import { Button, Card, Chip, Dialog, ErrorNote, Field, Input, Seg, Select } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { useLoad, must } from "@/lib/use-load";
import { useAuth, can } from "@/lib/auth";
import { sb, errText, accountLabel, isStaffEmail } from "@/lib/supabase";
import { EmailDialog, UsernameDialog, toUsername } from "@/components/account-dialogs";
import { PasswordDialog } from "@/components/password-dialog";
import { dateShort } from "@/lib/format";
import type { Mechanic, Profile, Role } from "@/lib/types";

const ROLES: { value: Role; label: string; hint: string }[] = [
  { value: "pemilik", label: "Pemilik", hint: "Semua akses" },
  { value: "kasir", label: "Kasir", hint: "Nota, persetujuan, bayar, belanja" },
  { value: "mekanik", label: "Mekanik", hint: "Isi hasil cek, centang pekerjaan" },
  { value: "pending", label: "Belum aktif", hint: "Tidak bisa membuka data" },
];

export default function AkunPage() {
  const { profile, session } = useAuth();
  const [reset, setReset] = useState<Profile | null>(null);
  const [adding, setAdding] = useState(false);
  const [naming, setNaming] = useState<Profile | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);

  // Coming back from the first of two email-change links: Supabase says so in the address bar.
  useEffect(() => {
    const h = new URLSearchParams(window.location.hash.slice(1));
    const msg = h.get("message");
    if (!msg) return;
    if (/confirmation link accepted/i.test(msg)) toast.info("Tautan pertama diterima. Buka juga tautan di email satunya untuk menyelesaikan ganti email.", { duration: 9000 });
    else toast.info(msg);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  const { data, loading, error, reload } = useLoad(async () => {
    const [p, m] = await Promise.all([sb().from("profiles").select("*").order("created_at"), sb().from("mechanics").select("id,name,profile_id,position")]);
    return { profiles: must(p) as Profile[], mechs: must(m) as Pick<Mechanic, "id" | "name" | "profile_id" | "position">[] };
  });

  if (!can.owner(profile)) return <ErrorNote>Halaman ini khusus pemilik.</ErrorNote>;

  async function setRole(p: Profile, role: Role) {
    if (p.id === profile?.id && role !== "pemilik") return toast.error("Kamu tidak bisa menurunkan peranmu sendiri.");
    const { error: err } = await sb().from("profiles").update({ role }).eq("id", p.id);
    if (err) return toast.error(errText(err));
    toast.success(`${p.full_name} sekarang ${ROLES.find((r) => r.value === role)?.label}`);
    void reload();
  }

  const pending = data?.profiles.filter((p) => p.role === "pending") ?? [];

  return (
    <>
      <PageHead eyebrow="Pengguna dan akses" title="Akun login" />
      <SubNav section="/pengguna" />
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data ? (
        <GearLoader label="Memuat akun" />
      ) : (
        <div className="flex flex-col gap-5">
          {profile && <MyAccount me={data?.profiles.find((p) => p.id === profile.id) ?? profile} pending={session?.user.new_email ?? null} onEmail={() => setEmailOpen(true)} onName={(p) => setNaming(p)} onPassword={() => setPwOpen(true)} />}
          <Card className="overflow-hidden p-0" delay={40} aria-labelledby="akun">
            <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-3 pt-4">
              <div className="min-w-0">
                <h2 id="akun" className="text-[17px] font-bold">
                  Siapa yang bisa masuk
                </h2>
                <p className="text-[13px] text-muted">
                  Kasir dan mekanik masuk pakai username yang kamu buat di sini, tanpa email.
                  {pending.length ? ` ${pending.length} akun belum aktif.` : ""}
                </p>
              </div>
              <Button variant="primary" onClick={() => setAdding(true)}>
                <Icon name="plus" size={18} />
                Tambah akun
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="tbl min-w-[860px]">
                <thead>
                  <tr>
                    <th scope="col">Nama</th>
                    <th scope="col">Masuk pakai</th>
                    <th scope="col">Pegawai</th>
                    <th scope="col">Terdaftar</th>
                    <th scope="col" className="w-48">
                      Peran
                    </th>
                    <th scope="col" className="w-40">
                      <span className="sr-only">Password</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data?.profiles.map((p) => {
                    const emp = data.mechs.find((m) => m.profile_id === p.id);
                    const me = p.id === profile?.id;
                    return (
                      <tr key={p.id} className={p.role === "pending" ? "bg-[#fff8d9]" : ""}>
                        <td>
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                            {p.full_name}
                            {me && <Chip tone="dark">Kamu</Chip>}
                            {p.must_change_password && <Chip tone="warn">Password sementara</Chip>}
                          </div>
                        </td>
                        <td>
                          <div className="font-mono text-[14px]">{accountLabel(p)}</div>
                          <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                            <span>{p.username ? (isStaffEmail(p.email) ? "Username" : `Username, atau ${p.email}`) : "Email"}</span>
                            {!me && (
                              <button type="button" onClick={() => setNaming(p)} className="-my-1.5 py-1.5 font-semibold text-ink underline-offset-2 hover:underline">
                                {p.username ? "Ubah" : "Beri username"}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="text-sm">{emp ? `${emp.name}, ${emp.position}` : <span className="text-muted">Belum ditautkan</span>}</td>
                        <td className="whitespace-nowrap">{dateShort(p.created_at)}</td>
                        <td>
                          <Select value={p.role} onChange={(e) => setRole(p, e.target.value as Role)} aria-label={`Peran ${p.full_name}`} title={ROLES.find((r) => r.value === p.role)?.hint}>
                            {ROLES.map((r) => (
                              <option key={r.value} value={r.value}>
                                {r.label}
                              </option>
                            ))}
                          </Select>
                        </td>
                        <td className="r">
                          {!me && (
                            <Button size="sm" variant="ghost" onClick={() => setReset(p)}>
                              <Icon name="key" size={16} />
                              Reset password
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card as="aside" className="flex flex-col gap-3" delay={80}>
            <h2 className="text-[17px] font-bold">Kalau pegawai lupa password</h2>
            <p className="text-[15px] text-[#3c4046]">Akun pegawai tidak pakai email, jadi resetnya lewat kamu:</p>
            <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[15px] text-[#3c4046]">
              <li>Tekan Reset password di baris akunnya, lalu buat password sementara.</li>
              <li>Beritahu password sementara itu langsung ke pegawai, jangan lewat grup.</li>
              <li>Saat pegawai masuk, aplikasi langsung meminta dia membuat password baru sendiri.</li>
            </ol>
            <p className="text-sm text-muted">Untuk akunmu sendiri, pakai tombol kunci di bawah menu samping. Kalau lupa, pakai Lupa password di halaman masuk, tautannya dikirim ke email pemilik.</p>
          </Card>
          <Card as="aside" className="flex flex-col gap-2" delay={110}>
            <h2 className="text-[17px] font-bold">Arti peran</h2>
            <dl className="flex flex-col">
              {ROLES.map((r) => (
                <div key={r.value} className="flex justify-between gap-4 border-t border-line2 py-2 first:border-t-0">
                  <dt className="font-semibold">{r.label}</dt>
                  <dd className="text-right text-sm text-muted">{r.hint}</dd>
                </div>
              ))}
            </dl>
            <p className="text-sm text-muted">Hubungkan akun dengan data pegawai di menu Pegawai, supaya mekanik bisa membuka Daftar kerja di HP.</p>
          </Card>
          </div>
        </div>
      )}
      {reset && <ResetDialog who={reset} onClose={() => setReset(null)} onDone={reload} />}
      {naming && data && <UsernameDialog who={naming} taken={data.profiles} onClose={() => setNaming(null)} onDone={reload} />}
      {emailOpen && <EmailDialog onClose={() => { setEmailOpen(false); void reload(); }} />}
      <PasswordDialog open={pwOpen} onOpenChange={setPwOpen} />
      {adding && data && <AddDialog mechs={data.mechs} taken={data.profiles} onClose={() => setAdding(false)} onDone={reload} />}
    </>
  );
}

function ResetDialog({ who, onClose, onDone }: { who: Profile; onClose: () => void; onDone: () => Promise<void> }) {
  const [pw, setPw] = useState(() => suggest());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return toast.error("Password sementara minimal 8 karakter");
    setBusy(true);
    const { error } = await sb().rpc("admin_set_password", { p_user: who.id, p_password: pw });
    setBusy(false);
    if (error) return toast.error(errText(error));
    setDone(true);
    void onDone();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={`Reset password ${who.full_name}`} description={`Masuk pakai ${accountLabel(who)}`}>
      {done ? (
        <div className="flex flex-col gap-3">
          <p className="text-[15px]">Password sementara sudah aktif. Beritahu ke {who.full_name}:</p>
          <p className="rounded-xl bg-soft px-4 py-3 text-center font-mono text-2xl font-bold tracking-wider">{pw}</p>
          <p className="text-sm text-muted">Saat masuk, {who.full_name} langsung diminta membuat password baru.</p>
          <Button variant="primary" className="self-end" onClick={onClose}>
            Selesai
          </Button>
        </div>
      ) : (
        <form onSubmit={save} className="flex flex-col gap-3.5">
          <Field label="Password sementara" htmlFor="tp" hint="Minimal 8 karakter. Boleh diganti.">
            <div className="flex gap-2">
              <Input id="tp" value={pw} onChange={(e) => setPw(e.target.value.trim())} className="font-mono text-lg" autoComplete="off" />
              <Button type="button" onClick={() => setPw(suggest())}>
                Acak
              </Button>
            </div>
          </Field>
          <p className="text-sm text-muted">Password lama langsung tidak berlaku.</p>
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" variant="primary" busy={busy}>
              Pasang password sementara
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

type MechLite = Pick<Mechanic, "id" | "name" | "profile_id" | "position">;

function AddDialog({ mechs, taken, onClose, onDone }: { mechs: MechLite[]; taken: Profile[]; onClose: () => void; onDone: () => Promise<void> }) {
  const free = mechs.filter((m) => !m.profile_id);
  const [name, setName] = useState("");
  const [user, setUser] = useState("");
  const [userTouched, setUserTouched] = useState(false);
  const [role, setRole] = useState<Role>("kasir");
  const [pw, setPw] = useState(() => suggest());
  const [mech, setMech] = useState("");
  const [mustChange, setMustChange] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const u = (userTouched ? user : toUsername(name)).toLowerCase();
  const formatOk = /^[a-z0-9][a-z0-9._]{2,23}$/.test(u);
  const dup = taken.some((p) => p.username === u);

  function pickMech(id: string) {
    setMech(id);
    const m = free.find((x) => x.id === id);
    if (!m) return;
    if (!name.trim()) setName(m.name);
    if (/kasir/i.test(m.position)) setRole("kasir");
    else if (/mekanik|teknisi/i.test(m.position)) setRole("mekanik");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError("Isi nama dulu.");
    if (!formatOk) return setError("Username 3 sampai 24 karakter: huruf kecil, angka, titik, atau garis bawah. Tanpa spasi.");
    if (dup) return setError(`Username ${u} sudah dipakai.`);
    if (pw.length < 8) return setError("Password sementara minimal 8 karakter.");
    setBusy(true);
    const { error: err } = await sb().rpc("admin_create_account", {
      p_username: u,
      p_name: name.trim(),
      p_password: pw,
      p_role: role,
      p_mechanic: mech || null,
      p_must_change: mustChange,
    });
    setBusy(false);
    if (err) return setError(errText(err));
    setUser(u);
    setDone(true);
    void onDone();
  }

  async function copy() {
    const text = `Akun GEARO kamu\nAlamat: ${window.location.origin}\nUsername: ${u}\nPassword sementara: ${pw}${mustChange ? "\nSetelah masuk, kamu diminta membuat password sendiri." : ""}`;
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Sudah disalin");
    } catch {
      toast.error("Tidak bisa menyalin di browser ini");
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={done ? `Akun ${name.trim()} siap` : "Tambah akun"} description={done ? undefined : "Untuk kasir atau mekanik. Tidak perlu email."}>
      {done ? (
        <div className="flex flex-col gap-3.5">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl bg-soft px-4 py-3.5">
            <dt className="text-sm text-muted">Username</dt>
            <dd className="font-mono text-lg font-bold">{u}</dd>
            <dt className="text-sm text-muted">Password</dt>
            <dd className="font-mono text-lg font-bold">{pw}</dd>
          </dl>
          <p className="text-sm text-muted">
            Berikan langsung ke {name.trim()}, jangan lewat grup.{mustChange ? " Saat pertama masuk, dia diminta membuat password sendiri." : ""}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={copy}>
              <Icon name="copy" size={16} />
              Salin info masuk
            </Button>
            <Button variant="primary" onClick={onClose}>
              Selesai
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={save} className="flex flex-col gap-3.5" noValidate>
          {free.length > 0 && (
            <Field label="Dari data pegawai" htmlFor="am" hint="Pilih kalau orangnya sudah ada di menu Pegawai, supaya langsung tertaut.">
              <Select id="am" value={mech} onChange={(e) => pickMech(e.target.value)}>
                <option value="">Tidak dihubungkan</option>
                {free.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.position ? `, ${m.position}` : ""}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Nama" htmlFor="an">
            <Input id="an" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" placeholder="Contoh: Rudi Hartono" />
          </Field>
          <Field label="Username" htmlFor="au" hint="Dipakai untuk masuk. Huruf kecil, angka, titik, atau garis bawah.">
            <Input
              id="au"
              value={u}
              onChange={(e) => {
                setUserTouched(true);
                setUser(e.target.value.toLowerCase().replace(/\s+/g, ""));
              }}
              className="font-mono"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={u.length > 0 && (!formatOk || dup)}
            />
          </Field>
          {u.length > 0 && dup && <p className="-mt-2 text-sm font-semibold text-bad">Username ini sudah dipakai.</p>}
          <div>
            <p className="mb-1.5 text-[13px] font-semibold">Peran</p>
            <Seg<Role>
              label="Peran"
              value={role}
              onChange={setRole}
              className="flex w-full"
              options={[
                { value: "kasir", label: "Kasir" },
                { value: "mekanik", label: "Mekanik" },
                { value: "pemilik", label: "Pemilik" },
              ]}
            />
            <p className="mt-1 text-xs text-muted">{ROLES.find((r) => r.value === role)?.hint}</p>
          </div>
          <Field label="Password sementara" htmlFor="ap" hint="Minimal 8 karakter.">
            <div className="flex gap-2">
              <Input id="ap" value={pw} onChange={(e) => setPw(e.target.value.trim())} className="font-mono text-lg" autoComplete="off" />
              <Button type="button" onClick={() => setPw(suggest())}>
                Acak
              </Button>
            </div>
          </Field>
          <label className="flex items-start gap-2.5">
            <input type="checkbox" className="mt-0.5 size-5 accent-[#16181b]" checked={mustChange} onChange={(e) => setMustChange(e.target.checked)} />
            <span>
              Wajib ganti password saat pertama masuk
              <span className="block text-sm text-muted">Disarankan, supaya hanya dia yang tahu passwordnya.</span>
            </span>
          </label>
          {error && <ErrorNote>{error}</ErrorNote>}
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" variant="primary" busy={busy}>
              Buat akun
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}


function MyAccount({ me, pending, onEmail, onName, onPassword }: { me: Profile; pending: string | null; onEmail: () => void; onName: (p: Profile) => void; onPassword: () => void }) {
  const realEmail = !isStaffEmail(me.email);
  return (
    <Card className="flex flex-col gap-4" delay={20} aria-labelledby="me">
      <div>
        <h2 id="me" className="text-[17px] font-bold">
          Akun kamu
        </h2>
        <p className="text-[13px] text-muted">{me.username && realEmail ? "Kamu bisa masuk pakai email atau username." : realEmail ? "Kamu masuk pakai email. Tambahkan username supaya tidak bergantung pada email." : "Kamu masuk pakai username."}</p>
      </div>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5 rounded-xl bg-soft px-4 py-3">
          <dt className="text-xs font-semibold text-muted">Email</dt>
          <dd className="min-w-0 break-all font-semibold">{realEmail ? me.email : "Belum ada"}</dd>
          {pending && <Chip tone="warn" className="self-start">Menunggu konfirmasi: {pending}</Chip>}
          <Button size="sm" className="mt-auto self-start" onClick={onEmail}>
            {realEmail ? "Ganti email" : "Tambah email"}
          </Button>
        </div>
        <div className="flex flex-col gap-1.5 rounded-xl bg-soft px-4 py-3">
          <dt className="text-xs font-semibold text-muted">Username</dt>
          <dd className="font-mono font-semibold">{me.username || <span className="font-sans font-normal text-muted">Belum ada</span>}</dd>
          <Button size="sm" className="mt-auto self-start" onClick={() => onName(me)}>
            {me.username ? "Ubah username" : "Buat username"}
          </Button>
        </div>
        <div className="flex flex-col gap-1.5 rounded-xl bg-soft px-4 py-3">
          <dt className="text-xs font-semibold text-muted">Password</dt>
          <dd className="font-semibold tracking-widest" aria-label="Tersembunyi">
            ••••••••
          </dd>
          <Button size="sm" className="mt-auto self-start" onClick={onPassword}>
            <Icon name="key" size={16} />
            Ganti password
          </Button>
        </div>
      </dl>
    </Card>
  );
}

function suggest() {
  const words = ["kunci", "baut", "rantai", "piston", "ring", "gear", "busi", "kampas"];
  const w = words[Math.floor(Math.random() * words.length)];
  const n = String(Math.floor(1000 + Math.random() * 9000));
  return `${w}${n}`;
}
