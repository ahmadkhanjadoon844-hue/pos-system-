"use client";

import { useEffect, useState } from "react";
import { api, ApiClientError } from "@/lib/client";
import { useFetch } from "@/lib/hooks";
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, LoadingState, PageHeader } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { createRequestId } from "@/lib/request-id";
import { formatCents } from "@/lib/money";

interface RegisterSession {
  id: string;
  status: string;
  openingCash: number;
  closingCash: number | null;
  expectedCash: number | null;
  difference: number | null;
  openedAt: string;
  closedAt: string | null;
  note: string | null;
}

interface RegisterData {
  openSession: RegisterSession | null;
  history: RegisterSession[];
}

export default function CashRegisterPage() {
  const { toast } = useToast();
  const register = useFetch<RegisterData>("/api/cash-register");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(action: "open" | "close") {
    const cents = Math.round(Number(amount) * 100);
    if (!Number.isFinite(cents) || cents < 0) {
      toast("Enter a valid cash amount", "error");
      return;
    }
    setBusy(true);
    try {
      await api.post("/api/cash-register", {
        action,
        openingCash: action === "open" ? cents : undefined,
        closingCash: action === "close" ? cents : undefined,
        clientRequestId: createRequestId(),
        note: note || null,
      });
      toast(action === "open" ? "Cash register opened" : "Cash register closed", "success");
      setAmount("");
      setNote("");
      register.reload();
    } catch (error) {
      toast(error instanceof ApiClientError ? error.message : "Cash register update failed", "error");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!register.data) return;
  }, [register.data]);

  return (
    <div className="space-y-5">
      <PageHeader title="Cash Register" description="Open, count and reconcile the branch cash drawer." />
      {register.loading && <LoadingState />}
      {register.error && <Card><CardBody><p className="text-sm text-red-600">{register.error}</p></CardBody></Card>}
      {register.data && (
        <>
          <Card>
            <CardHeader
              title={register.data.openSession ? "Register open" : "Register closed"}
              description={register.data.openSession ? "Cash movements are recorded for this session." : "Open the drawer before beginning sales."}
            />
            <CardBody className="space-y-4">
              {register.data.openSession ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div><p className="text-xs text-slate-500">Opening cash</p><p className="text-lg font-semibold">{formatCents(register.data.openSession.openingCash)}</p></div>
                    <div><p className="text-xs text-slate-500">Opened</p><p className="text-sm font-medium">{new Date(register.data.openSession.openedAt).toLocaleString()}</p></div>
                    <div><Badge tone="green">OPEN</Badge></div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Counted closing cash"><Input type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
                    <Field label="Closing note"><Input value={note} onChange={(event) => setNote(event.target.value)} /></Field>
                  </div>
                  <div className="flex justify-end"><Button onClick={() => void submit("close")} loading={busy} disabled={!amount}>Close register</Button></div>
                </>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Opening cash"><Input type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
                    <Field label="Opening note"><Input value={note} onChange={(event) => setNote(event.target.value)} /></Field>
                  </div>
                  <div className="flex justify-end"><Button onClick={() => void submit("open")} loading={busy} disabled={!amount}>Open register</Button></div>
                </>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Recent sessions" description="Opening, counted, expected and difference amounts." />
            <CardBody className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-left text-slate-500"><th className="py-2">Opened</th><th>Status</th><th className="text-right">Opening</th><th className="text-right">Expected</th><th className="text-right">Counted</th><th className="text-right">Difference</th></tr></thead>
                <tbody>
                  {register.data.history.map((session) => (
                    <tr key={session.id} className="border-b last:border-0">
                      <td className="py-3">{new Date(session.openedAt).toLocaleString()}</td>
                      <td><Badge tone={session.status === "OPEN" ? "green" : "gray"}>{session.status}</Badge></td>
                      <td className="text-right">{formatCents(session.openingCash)}</td>
                      <td className="text-right">{session.expectedCash === null ? "—" : formatCents(session.expectedCash)}</td>
                      <td className="text-right">{session.closingCash === null ? "—" : formatCents(session.closingCash)}</td>
                      <td className="text-right">{session.difference === null ? "—" : formatCents(session.difference)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}
