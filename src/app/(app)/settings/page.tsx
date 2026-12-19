"use client";

import { useEffect, useState } from "react";
import { ImagePlus, Save, Settings2, Trash2, Upload } from "lucide-react";
import { useFetch, useOptions } from "@/lib/hooks";
import { api, ApiClientError } from "@/lib/client";
import { Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingState, PageHeader, Select } from "@/components/ui";
import { useToast } from "@/components/Toast";
import type { SessionUser } from "@/types";

interface BusinessSettings {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  logoUrl: string | null;
}

interface BranchOption {
  id: string;
  name: string;
}

interface Subscription {
  businessName: string;
  plan: string;
  status: string;
  trialEndsAt: string | null;
  expiresAt: string | null;
  licenseKey: string | null;
  restricted: boolean;
}

interface BackupFile {
  name: string;
  size: number;
  createdAt: string;
}

export default function PosSettingsPage() {
  const { toast } = useToast();
  const { data: meData } = useFetch<{ user: SessionUser }>("/api/auth/me");
  const canViewBranches = Boolean(meData?.user.permissions.includes("branches.view"));
  const canUpdate = Boolean(meData?.user.permissions.includes("branches.update"));
  const branches = useOptions<BranchOption>("/api/branches", canViewBranches);
  const [branchId, setBranchId] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [backups, setBackups] = useState<BackupFile[]>([]);
  const [backupBusy, setBackupBusy] = useState(false);
  const query = branchId ? `?branchId=${encodeURIComponent(branchId)}` : "";
  const { data, loading, error, reload } = useFetch<BusinessSettings>(
    branchId ? `/api/settings/business${query}` : null,
  );

  useEffect(() => {
    if (!branchId && meData?.user.branchId) setBranchId(meData.user.branchId);
  }, [branchId, meData?.user.branchId]);

  useEffect(() => {
    if (!data) return;
    setName(data.name);
    setAddress(data.address ?? "");
    setPhone(data.phone ?? "");
  }, [data]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!meData?.user.permissions.includes("subscription.manage")) return;
    api.get<Subscription>("/api/subscription").then(setSubscription).catch((err) => {
      toast(err instanceof ApiClientError ? err.message : "Could not load subscription", "error");
    });
  }, [meData?.user.permissions, toast]);

  useEffect(() => {
    if (!meData?.user.permissions.includes("backups.manage")) return;
    api.get<{ data: BackupFile[] }>("/api/backups").then((result) => setBackups(result.data)).catch((err) => {
      toast(err instanceof ApiClientError ? err.message : "Could not load backups", "error");
    });
  }, [meData?.user.permissions, toast]);

  async function saveSettings() {
    if (!branchId || !name.trim()) return;
    setSaving(true);
    try {
      await api.patch<BusinessSettings>(`/api/settings/business${query}`, {
        name,
        address: address || null,
        phone: phone || null,
      });
      toast("POS business details saved", "success");
      reload();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Could not save POS settings", "error");
    } finally {
      setSaving(false);
    }
  }

  async function uploadLogo() {
    if (!branchId || !selectedFile) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.set("branchId", branchId);
      form.set("logo", selectedFile);
      await api.upload<{ logoUrl: string }>("/api/settings/business/logo", form);
      toast("Business logo uploaded", "success");
      setSelectedFile(null);
      setPreviewUrl(null);
      reload();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Could not upload business logo", "error");
    } finally {
      setUploading(false);
    }
  }

  function chooseFile(file: File | undefined) {
    if (!file) return;
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function createBackup() {
    setBackupBusy(true);
    try {
      await api.post<{ message: string }>("/api/backups", { action: "create" });
      toast("Encrypted database backup created", "success");
      const result = await api.get<{ data: BackupFile[] }>("/api/backups");
      setBackups(result.data);
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Backup failed", "error");
    } finally {
      setBackupBusy(false);
    }
  }

  async function restoreBackup(fileName: string) {
    if (!window.confirm(`Validate and restore ${fileName} to a separate database copy? The live database will not be overwritten.`)) {
      return;
    }
    setBackupBusy(true);
    try {
      const result = await api.post<{ restoredTo: string }>("/api/backups", {
        action: "restore",
        fileName,
      });
      toast(`Backup validated and restored to ${result.restoredTo}`, "success");
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Backup validation/restoration failed", "error");
    } finally {
      setBackupBusy(false);
    }
  }

  if (!meData && !error) return <LoadingState />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="POS Settings"
        description="Set the business identity printed on bills, receipts, and invoices."
      />

      {canViewBranches && (branches.length > 1 || !meData?.user.branchId) && (
        <Card>
          <CardBody>
            <Field label="Business branch">
              <Select value={branchId} onChange={(event) => setBranchId(event.target.value)}>
                <option value="">Select branch</option>
                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </Select>
            </Field>
          </CardBody>
        </Card>
      )}

      {!canUpdate && <ErrorState message="You need branch update permission to change POS business settings." />}
      {!branchId && canUpdate && <ErrorState message="Your user must be assigned to a branch to load POS settings." />}
      {loading && <LoadingState />}
      {error && <ErrorState message={error} />}

      {data && canUpdate && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.75fr)]">
          <Card>
            <CardHeader title="Receipt business details" description="These details appear at the top of printed receipts." />
            <CardBody className="space-y-4">
              <Field label="Business name" required>
                <Input value={name} maxLength={120} onChange={(event) => setName(event.target.value)} />
              </Field>
              <Field label="Phone number">
                <Input value={phone} maxLength={200} onChange={(event) => setPhone(event.target.value)} />
              </Field>
              <Field label="Business address">
                <Input value={address} maxLength={200} onChange={(event) => setAddress(event.target.value)} />
              </Field>
              <div className="flex justify-end">
                <Button onClick={saveSettings} loading={saving} disabled={!name.trim()}>
                  <Save className="h-4 w-4" /> Save business details
                </Button>
              </div>
            </CardBody>
          </Card>

          <div className="space-y-5">
            <Card>
              <CardHeader title="Business logo" description="PNG, JPEG, or WebP · maximum 1 MB" />
              <CardBody className="space-y-4">
                <div className="flex min-h-40 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5">
                  {(previewUrl || data.logoUrl) ? (
                    <img
                      src={previewUrl ?? data.logoUrl ?? ""}
                      alt="Business logo preview"
                      className="max-h-32 max-w-full object-contain"
                    />
                  ) : (
                    <div className="text-center text-slate-400">
                      <ImagePlus className="mx-auto h-8 w-8" />
                      <p className="mt-2 text-xs">Logo preview</p>
                    </div>
                  )}
                </div>
                <Field label="Choose logo">
                  <Input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(event) => chooseFile(event.target.files?.[0])}
                  />
                </Field>
                <div className="flex flex-wrap justify-end gap-2">
                  {data.logoUrl && !selectedFile && (
                    <Button variant="secondary" onClick={async () => {
                      try {
                        await api.patch(`/api/settings/business${query}`, { name, address: address || null, phone: phone || null, logoUrl: null });
                        toast("Business logo removed", "success");
                        reload();
                      } catch (err) {
                        toast(err instanceof ApiClientError ? err.message : "Could not remove logo", "error");
                      }
                    }}>
                      <Trash2 className="h-4 w-4" /> Remove logo
                    </Button>
                  )}
                  <Button onClick={uploadLogo} loading={uploading} disabled={!selectedFile}>
                    <Upload className="h-4 w-4" /> Upload logo
                  </Button>
                </div>
                <div className="rounded-lg bg-indigo-50 p-3 text-xs leading-5 text-indigo-900">
                  <Settings2 className="mr-1 inline h-3.5 w-3.5" />
                  The logo is saved with this branch and cached on the POS device for offline billing and printing.
                </div>
              </CardBody>
            </Card>

            {subscription && (
              <Card>
                <CardHeader title="Subscription and licensing" description="Commercial distribution status for this POS installation." />
                <CardBody className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="font-semibold text-slate-900">{subscription.businessName}</p>
                    <p className="mt-1 text-sm text-slate-500">{subscription.plan} · {subscription.status}</p>
                    {subscription.restricted && <p className="mt-2 text-sm font-medium text-red-600">Subscription restrictions are active.</p>}
                  </div>
                  {subscription.licenseKey && <code className="rounded-lg bg-slate-100 px-3 py-2 text-xs">{subscription.licenseKey}</code>}
                </CardBody>
              </Card>
            )}

            {meData?.user.permissions.includes("backups.manage") && (
              <Card>
                <CardHeader title="Encrypted database backups" description="Create and validate backups. Restore produces a separate validated SQLite file for administrator deployment." />
                <CardBody className="space-y-3">
                  <div className="flex justify-end">
                    <Button onClick={createBackup} loading={backupBusy}>Create encrypted backup</Button>
                  </div>
                  {backups.length === 0 ? (
                    <p className="text-sm text-slate-500">No encrypted backups found.</p>
                  ) : (
                    <div className="space-y-2">
                      {backups.map((backup) => (
                        <div key={backup.name} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
                          <div><p className="text-sm font-medium">{backup.name}</p><p className="text-xs text-slate-500">{Math.round(backup.size / 1024)} KB</p></div>
                          <Button size="sm" variant="secondary" onClick={() => void restoreBackup(backup.name)} loading={backupBusy}>Validate & restore copy</Button>
                        </div>
                      ))}
                    </div>
                  )}
                </CardBody>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
