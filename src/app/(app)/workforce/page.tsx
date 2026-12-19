"use client";

import { useState } from "react";
import { api, ApiClientError } from "@/lib/client";
import { useList, useOptions } from "@/lib/hooks";
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Modal, PageHeader, Pagination, Select } from "@/components/ui";
import { DataTable, type Column } from "@/components/data";
import { useToast } from "@/components/Toast";
import { Clock, Plus } from "lucide-react";
import { formatDateTime } from "@/lib/format";

interface Branch { id: string; name: string }
interface Employee { id: string; name: string; email: string }
interface Attendance { id: string; userId: string; branchId: string; clockIn: string; clockOut: string | null; note: string | null }
interface Shift { id: string; userId: string; branchId: string; startsAt: string; endsAt: string; status: string; note: string | null }

export default function WorkforcePage() {
  const { toast } = useToast();
  const branches = useOptions<Branch>("/api/branches?all=1");
  const employees = useOptions<Employee>("/api/users?pageSize=100");
  const [attendancePage, setAttendancePage] = useState(1);
  const [shiftPage, setShiftPage] = useState(1);
  const attendance = useList<Attendance>("/api/attendance", { page: attendancePage });
  const shifts = useList<Shift>("/api/shifts", { page: shiftPage });
  const [clockOpen, setClockOpen] = useState(false);
  const [clockAction, setClockAction] = useState<"CLOCK_IN" | "CLOCK_OUT">("CLOCK_IN");
  const [clockBranch, setClockBranch] = useState("");
  const [clockNote, setClockNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [shiftOpen, setShiftOpen] = useState(false);
  const [shiftUser, setShiftUser] = useState("");
  const [shiftBranch, setShiftBranch] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");

  async function submitClock() {
    setSaving(true);
    try {
      await api.post("/api/attendance", {
        action: clockAction,
        branchId: clockBranch || null,
        note: clockNote || null,
      });
      toast(clockAction === "CLOCK_IN" ? "Clocked in" : "Clocked out", "success");
      setClockOpen(false);
      setClockNote("");
      attendance.reload();
    } catch (error) {
      toast(error instanceof ApiClientError ? error.message : "Attendance update failed", "error");
    } finally {
      setSaving(false);
    }
  }

  async function submitShift() {
    if (!shiftUser || !shiftBranch || !startsAt || !endsAt) {
      toast("Complete all shift fields", "error");
      return;
    }
    setSaving(true);
    try {
      await api.post("/api/shifts", {
        userId: shiftUser,
        branchId: shiftBranch,
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
      });
      toast("Shift scheduled", "success");
      setShiftOpen(false);
      setStartsAt("");
      setEndsAt("");
      shifts.reload();
    } catch (error) {
      toast(error instanceof ApiClientError ? error.message : "Shift scheduling failed", "error");
    } finally {
      setSaving(false);
    }
  }

  const attendanceColumns: Column<Attendance>[] = [
    { key: "clockIn", header: "Clock in", render: (row) => formatDateTime(row.clockIn) },
    { key: "clockOut", header: "Clock out", render: (row) => row.clockOut ? formatDateTime(row.clockOut) : <Badge tone="green">Open</Badge> },
    { key: "note", header: "Note", render: (row) => row.note ?? "—" },
  ];
  const shiftColumns: Column<Shift>[] = [
    { key: "startsAt", header: "Starts", render: (row) => formatDateTime(row.startsAt) },
    { key: "endsAt", header: "Ends", render: (row) => formatDateTime(row.endsAt) },
    { key: "status", header: "Status", render: (row) => <Badge tone={row.status === "COMPLETED" ? "green" : row.status === "CANCELLED" ? "gray" : "amber"}>{row.status}</Badge> },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Workforce" description="Attendance, clocking, employee shifts and activity." action={
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => { setClockAction("CLOCK_IN"); setClockOpen(true); }}><Clock className="h-4 w-4" /> Clock in</Button>
          <Button onClick={() => setShiftOpen(true)}><Plus className="h-4 w-4" /> Schedule shift</Button>
        </div>
      } />
      <Card>
        <CardHeader title="Attendance" description="Branch-scoped employee clock records." action={
          <Button size="sm" variant="secondary" onClick={() => { setClockAction("CLOCK_OUT"); setClockOpen(true); }}>Clock out</Button>
        } />
        <DataTable columns={attendanceColumns} rows={attendance.data} loading={attendance.loading} error={attendance.error} rowKey={(row) => row.id} emptyTitle="No attendance records" />
        {attendance.data.length > 0 && <Pagination page={attendance.page} totalPages={attendance.totalPages} total={attendance.total} onChange={setAttendancePage} />}
      </Card>
      <Card>
        <CardHeader title="Shifts" description="Scheduled shifts for employees." />
        <DataTable columns={shiftColumns} rows={shifts.data} loading={shifts.loading} error={shifts.error} rowKey={(row) => row.id} emptyTitle="No shifts scheduled" />
        {shifts.data.length > 0 && <Pagination page={shifts.page} totalPages={shifts.totalPages} total={shifts.total} onChange={setShiftPage} />}
      </Card>

      <Modal open={clockOpen} onClose={() => setClockOpen(false)} title={clockAction === "CLOCK_IN" ? "Clock in" : "Clock out"} footer={<><Button variant="secondary" onClick={() => setClockOpen(false)}>Cancel</Button><Button onClick={submitClock} loading={saving}>{clockAction === "CLOCK_IN" ? "Clock in" : "Clock out"}</Button></>}>
        <div className="space-y-4">
          <Field label="Branch"><Select value={clockBranch} onChange={(event) => setClockBranch(event.target.value)}><option value="">Assigned branch</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</Select></Field>
          <Field label="Note"><Input value={clockNote} onChange={(event) => setClockNote(event.target.value)} /></Field>
        </div>
      </Modal>
      <Modal open={shiftOpen} onClose={() => setShiftOpen(false)} title="Schedule shift" footer={<><Button variant="secondary" onClick={() => setShiftOpen(false)}>Cancel</Button><Button onClick={submitShift} loading={saving}>Schedule</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Employee"><Select value={shiftUser} onChange={(event) => setShiftUser(event.target.value)}><option value="">Select employee</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}</Select></Field>
          <Field label="Branch"><Select value={shiftBranch} onChange={(event) => setShiftBranch(event.target.value)}><option value="">Select branch</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</Select></Field>
          <Field label="Starts"><Input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></Field>
          <Field label="Ends"><Input type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  );
}
