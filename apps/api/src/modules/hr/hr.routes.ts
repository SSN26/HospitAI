import { Router } from "express";
import { z } from "zod";
import { withTenantContext } from "../../config/prisma.js";
import { authenticate, requirePermission, requireTenantScope } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/security.js";

export const hrRouter = Router();
hrRouter.use(authenticate, requireTenantScope);

hrRouter.get("/employees", requirePermission("hr:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const employees = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.employee.findMany({
      where: { tenantId },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true, role: true } },
        department: { select: { id: true, name: true } },
      },
      orderBy: { employeeCode: "asc" },
    })
  );
  res.json({ employees });
});

hrRouter.get("/shifts", requirePermission("hr:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const shifts = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.shift.findMany({
      where: { tenantId },
      include: {
        employee: { include: { user: { select: { firstName: true, lastName: true, role: true } } } },
      },
      orderBy: { shiftDate: "desc" },
      take: 100,
    })
  );
  res.json({ shifts });
});

hrRouter.post(
  "/shifts",
  requirePermission("hr:manage"),
  validateBody(
    z.object({
      employeeId: z.string().uuid(),
      shiftDate: z.string(),
      startTime: z.string(),
      endTime: z.string(),
      shiftType: z.enum(["DAY", "NIGHT", "ON_CALL"]).default("DAY"),
      location: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const shift = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.shift.create({
        data: {
          tenantId,
          employeeId: req.body.employeeId,
          shiftDate: new Date(req.body.shiftDate),
          startTime: req.body.startTime,
          endTime: req.body.endTime,
          shiftType: req.body.shiftType,
          location: req.body.location,
        },
      })
    );
    res.status(201).json({ shift });
  }
);

hrRouter.get("/leaves", requirePermission("hr:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const leaves = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.leaveRequest.findMany({
      where: { tenantId },
      include: {
        employee: { include: { user: { select: { firstName: true, lastName: true, role: true } } } },
      },
      orderBy: { createdAt: "desc" },
    })
  );
  res.json({ leaves });
});

hrRouter.post(
  "/leaves",
  requirePermission("hr:read"),
  validateBody(
    z.object({
      employeeId: z.string().uuid(),
      leaveType: z.string().default("ANNUAL"),
      startDate: z.string(),
      endDate: z.string(),
      reason: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const leave = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.leaveRequest.create({
        data: {
          tenantId,
          employeeId: req.body.employeeId,
          leaveType: req.body.leaveType,
          startDate: new Date(req.body.startDate),
          endDate: new Date(req.body.endDate),
          reason: req.body.reason,
        },
      })
    );
    res.status(201).json({ leave });
  }
);

hrRouter.patch(
  "/leaves/:id/decide",
  requirePermission("hr:manage"),
  validateBody(z.object({ status: z.enum(["APPROVED", "REJECTED"]) })),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const leave = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.leaveRequest.update({
        where: { id: String(req.params.id), tenantId },
        data: { status: req.body.status, approvedById: req.auth!.userId },
      })
    );
    res.json({ leave });
  }
);

hrRouter.get("/payroll-export", requirePermission("hr:manage"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const employees = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.employee.findMany({
      where: { tenantId, status: "ACTIVE" },
      include: { user: { select: { firstName: true, lastName: true, email: true } }, department: true },
    })
  );
  res.json({
    exportedAt: new Date().toISOString(),
    headcount: employees.length,
    totalMonthlyBasePayroll: employees.reduce((s, e) => s + Number(e.baseSalary), 0),
    rows: employees.map((e) => ({
      employeeCode: e.employeeCode,
      name: `${e.user.firstName} ${e.user.lastName}`,
      department: e.department?.name ?? "Unassigned",
      jobTitle: e.jobTitle,
      baseSalary: Number(e.baseSalary),
      leaveBalanceDays: e.leaveBalance,
    })),
  });
});
