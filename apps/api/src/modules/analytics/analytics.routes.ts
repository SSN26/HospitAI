import { Router } from "express";
import PDFDocument from "pdfkit";
import ExcelJS from "exceljs";
import { withTenantContext } from "../../config/prisma.js";
import { authenticate, requirePermission, requireTenantScope } from "../../middleware/auth.js";

export const analyticsRouter = Router();
analyticsRouter.use(authenticate, requireTenantScope);

export async function buildCommandCentreSnapshot(tenantId: string, role: string, days = 30) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfPrevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const endOfPrevMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
  const periodStart = new Date(now.getTime() - days * 86_400_000);

  return withTenantContext(tenantId, role, async (tx) => {
    const [
      hospital,
      invoices,
      payments,
      purchaseOrders,
      departments,
      patientsCount,
      appointmentsToday,
      admissionsActive,
      dischargesToday,
      queueEntries,
      beds,
      wards,
      medicines,
      labRequests,
      insuranceClaims,
      employees,
      pendingApprovals,
    ] = await Promise.all([
      tx.tenant.findUnique({ where: { id: tenantId } }),
      tx.invoice.findMany({ where: { tenantId }, include: { lineItems: { include: { department: true } } } }),
      tx.payment.findMany({ where: { tenantId } }),
      tx.purchaseOrder.findMany({ where: { tenantId }, include: { supplier: true } }),
      tx.department.findMany({ where: { tenantId } }),
      tx.patient.count({ where: { tenantId } }),
      tx.appointment.count({ where: { tenantId, scheduledStart: { gte: startOfToday } } }),
      tx.admission.findMany({ where: { tenantId, status: { in: ["ADMITTED", "TRANSFERRED", "DISCHARGE_PLANNED"] } } }),
      tx.admission.count({ where: { tenantId, status: "DISCHARGED", dischargedAt: { gte: startOfToday } } }),
      tx.queueEntry.findMany({ where: { tenantId, checkedInAt: { gte: periodStart } }, include: { department: true } }),
      tx.bed.findMany({ where: { tenantId } }),
      tx.ward.findMany({ where: { tenantId }, include: { beds: true } }),
      tx.medicine.findMany({ where: { tenantId }, include: { batches: true } }),
      tx.labRequest.findMany({ where: { tenantId }, include: { result: true } }),
      tx.insuranceClaim.findMany({ where: { tenantId }, include: { provider: true } }),
      tx.employee.findMany({ where: { tenantId, status: "ACTIVE" } }),
      tx.aiApprovalRequest.findMany({ where: { tenantId, status: "PENDING" }, orderBy: { createdAt: "desc" } }),
    ]);

    // Financial Overview
    const totalRevenue = payments.reduce((s, p) => s + Number(p.amount), 0);
    const revenueThisMonth = payments
      .filter((p) => p.paidAt >= startOfMonth)
      .reduce((s, p) => s + Number(p.amount), 0);
    const revenueLastMonth = payments
      .filter((p) => p.paidAt >= startOfPrevMonth && p.paidAt <= endOfPrevMonth)
      .reduce((s, p) => s + Number(p.amount), 0);

    const revenueChangePercent =
      revenueLastMonth > 0
        ? Number((((revenueThisMonth - revenueLastMonth) / revenueLastMonth) * 100).toFixed(1))
        : 0;

    const deptRevMap = new Map<string, number>();
    for (const inv of invoices) {
      for (const li of inv.lineItems) {
        const name = li.department?.name ?? li.category;
        deptRevMap.set(name, (deptRevMap.get(name) ?? 0) + Number(li.lineTotal));
      }
    }
    const revenueByDepartment = Array.from(deptRevMap.entries())
      .map(([department, revenue]) => ({ department, revenue: Number(revenue.toFixed(2)) }))
      .sort((a, b) => b.revenue - a.revenue);

    const poExpenditure = purchaseOrders
      .filter((po) => po.status !== "REJECTED" && po.status !== "CANCELLED")
      .reduce((s, po) => s + Number(po.totalAmount), 0);
    const payrollExpenditure = employees.reduce((s, e) => s + Number(e.baseSalary), 0);
    const totalExpenditure = Number((poExpenditure + payrollExpenditure).toFixed(2));
    const outstandingPatientBalances = Number(
      invoices.reduce((s, i) => s + Number(i.balanceDue), 0).toFixed(2)
    );

    const pendingClaims = insuranceClaims.filter((c) => ["SUBMITTED", "UNDER_REVIEW", "DRAFT"].includes(c.status));
    const pendingClaimsAmount = pendingClaims.reduce((s, c) => s + Number(c.claimedAmount), 0);

    // Budget Check per department
    const poThisMonthTotal = purchaseOrders
      .filter((po) => po.createdAt >= startOfMonth)
      .reduce((s, po) => s + Number(po.totalAmount), 0);
    const departmentBudgets = departments.map((d) => {
      const deptRev = deptRevMap.get(d.name) ?? 0;
      const estimatedSpend = Number((Number(d.monthlyBudget) > 0 ? deptRev * 0.45 + poThisMonthTotal * 0.1 : 0).toFixed(2));
      return {
        department: d.name,
        monthlyBudget: Number(d.monthlyBudget),
        actualOrAllocatedSpend: estimatedSpend,
        exceedingBudget: Number(d.monthlyBudget) > 0 && estimatedSpend > Number(d.monthlyBudget),
      };
    });

    // Cash Flow series by day (last 14 days)
    const cashFlowMap = new Map<string, { date: string; inflow: number; outflow: number }>();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86_400_000);
      const key = d.toISOString().slice(0, 10);
      cashFlowMap.set(key, { date: key, inflow: 0, outflow: 0 });
    }
    for (const p of payments) {
      const key = p.paidAt.toISOString().slice(0, 10);
      const row = cashFlowMap.get(key);
      if (row) row.inflow += Number(p.amount);
    }
    for (const po of purchaseOrders) {
      const key = po.createdAt.toISOString().slice(0, 10);
      const row = cashFlowMap.get(key);
      if (row) row.outflow += Number(po.totalAmount);
    }

    // Patient & Operations Overview
    const emergencyPatients = queueEntries.filter((q) => q.priority === "EMERGENCY" && q.status !== "COMPLETED").length;
    const waitValues = queueEntries.filter((q) => typeof q.waitMinutes === "number").map((q) => q.waitMinutes!);
    const averageWaitMinutes =
      waitValues.length > 0 ? Math.round(waitValues.reduce((a, b) => a + b, 0) / waitValues.length) : 0;

    const deptWaitMap = new Map<string, number[]>();
    for (const q of queueEntries) {
      if (typeof q.waitMinutes === "number") {
        const name = q.department?.name ?? "General OPD";
        const arr = deptWaitMap.get(name) ?? [];
        arr.push(q.waitMinutes);
        deptWaitMap.set(name, arr);
      }
    }
    const departmentWaitTimes = Array.from(deptWaitMap.entries())
      .map(([department, waits]) => ({
        department,
        avgWaitMinutes: Math.round(waits.reduce((a, b) => a + b, 0) / waits.length),
        visits: waits.length,
      }))
      .sort((a, b) => b.avgWaitMinutes - a.avgWaitMinutes);

    const totalBeds = beds.length;
    const occupiedBeds = beds.filter((b) => b.status === "OCCUPIED").length;
    const availableBeds = beds.filter((b) => b.status === "AVAILABLE").length;
    const cleaningBeds = beds.filter((b) => b.status === "CLEANING").length;
    const bedOccupancyPercent = totalBeds > 0 ? Number(((occupiedBeds / totalBeds) * 100).toFixed(1)) : 0;

    const wardOccupancy = wards.map((w) => {
      const occ = w.beds.filter((b) => b.status === "OCCUPIED").length;
      const tot = w.beds.length;
      return {
        wardName: w.name,
        wardType: w.wardType,
        occupied: occ,
        total: tot,
        occupancyPercent: tot > 0 ? Number(((occ / tot) * 100).toFixed(1)) : 0,
      };
    });

    // Pharmacy
    const in60Days = new Date(now.getTime() + 60 * 86_400_000);
    let totalMedicineUnits = 0;
    const lowStockMedicines: Array<{ sku: string; genericName: string; stock: number; reorderThreshold: number }> = [];
    const expiringMedicines: Array<{ genericName: string; batchNumber: string; expiryDate: string; qtyOnHand: number }> = [];

    for (const m of medicines) {
      const stock = m.batches.reduce((s, b) => s + b.qtyOnHand, 0);
      totalMedicineUnits += stock;
      if (stock <= m.reorderThreshold) {
        lowStockMedicines.push({
          sku: m.sku,
          genericName: m.genericName,
          stock,
          reorderThreshold: m.reorderThreshold,
        });
      }
      for (const b of m.batches) {
        if (b.qtyOnHand > 0 && b.expiryDate <= in60Days) {
          expiringMedicines.push({
            genericName: m.genericName,
            batchNumber: b.batchNumber,
            expiryDate: b.expiryDate.toISOString().slice(0, 10),
            qtyOnHand: b.qtyOnHand,
          });
        }
      }
    }

    // Laboratory
    const testsPerformed = labRequests.length;
    const pendingTests = labRequests.filter((l) => ["REQUESTED", "SAMPLE_COLLECTED", "IN_PROCESS"].includes(l.status)).length;
    const delayedTests = labRequests.filter(
      (l) => ["REQUESTED", "SAMPLE_COLLECTED", "IN_PROCESS"].includes(l.status) && now.getTime() - l.requestedAt.getTime() > 4 * 3600_000
    ).length;
    const verifiedResults = labRequests.filter((l) => ["VERIFIED", "RELEASED"].includes(l.status)).length;
    const abnormalResults = labRequests.filter((l) => l.result?.isAbnormal).length;

    // Procurement
    const outstandingDeliveries = purchaseOrders.filter((po) => ["APPROVED", "ORDERED", "PARTIALLY_RECEIVED"].includes(po.status));

    return {
      hospitalName: hospital?.name ?? "HospitAI Hospital",
      currency: hospital?.defaultCurrency ?? "USD",
      dataTimestamp: now.toISOString(),
      reportingPeriodDays: days,
      financialOverview: {
        totalRevenue: Number(totalRevenue.toFixed(2)),
        revenueThisMonth: Number(revenueThisMonth.toFixed(2)),
        revenueLastMonth: Number(revenueLastMonth.toFixed(2)),
        revenueChangePercent,
        totalExpenditure,
        operatingExpenses: Number(poExpenditure.toFixed(2)),
        payrollExpenditure: Number(payrollExpenditure.toFixed(2)),
        outstandingPatientBalances,
        pendingInsuranceClaimsCount: pendingClaims.length,
        pendingInsuranceClaimsAmount: Number(pendingClaimsAmount.toFixed(2)),
        revenueByDepartment,
        cashFlowSeries: Array.from(cashFlowMap.values()),
        departmentBudgets,
      },
      patientOverview: {
        totalRegisteredPatients: patientsCount,
        patientsTreatedToday: appointmentsToday,
        currentAdmissions: admissionsActive.length,
        dischargesToday,
        emergencyPatients,
        averageWaitMinutes,
        departmentWaitTimes,
      },
      hospitalOperations: {
        totalBeds,
        availableBeds,
        occupiedBeds,
        cleaningBeds,
        bedOccupancyPercent,
        wardOccupancy,
        activeStaffCount: employees.length,
        waitingQueueCount: queueEntries.filter((q) => q.status === "WAITING").length,
      },
      pharmacyOverview: {
        totalMedicineUnits,
        lowStockCount: lowStockMedicines.length,
        lowStockMedicines,
        expiringSoonCount: expiringMedicines.length,
        expiringMedicines,
      },
      laboratoryOverview: {
        testsPerformed,
        pendingTests,
        delayedTests,
        verifiedResults,
        abnormalResults,
      },
      procurementOverview: {
        outstandingDeliveriesCount: outstandingDeliveries.length,
        outstandingDeliveries: outstandingDeliveries.map((po) => ({
          poNumber: po.poNumber,
          supplier: po.supplier.name,
          totalAmount: Number(po.totalAmount),
          status: po.status,
          expectedDelivery: po.expectedDelivery,
        })),
      },
      pendingExecutiveApprovals: pendingApprovals,
    };
  });
}

analyticsRouter.get("/command-centre", requirePermission("ceo:command_centre:read"), async (req, res) => {
  const days = Math.min(365, Math.max(1, Number(req.query.days ?? 30)));
  const snapshot = await buildCommandCentreSnapshot(req.auth!.tenantId!, req.auth!.role, days);
  res.json(snapshot);
});

analyticsRouter.get("/export/pdf", requirePermission("ceo:reports:export"), async (req, res) => {
  const snapshot = await buildCommandCentreSnapshot(req.auth!.tenantId!, req.auth!.role, 30);

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="hospitai-executive-report.pdf"`);

  const doc = new PDFDocument({ margin: 48 });
  doc.pipe(res);

  doc.fontSize(20).text(`${snapshot.hospitalName} — Executive Report`, { align: "left" });
  doc.fontSize(10).fillColor("#475569").text(`Generated by HospitAI | Timestamp: ${snapshot.dataTimestamp}`);
  doc.moveDown();

  doc.fillColor("#0f172a").fontSize(14).text("1. Financial Overview (Actual Verified Database Figures)");
  doc.fontSize(11)
    .text(`Currency: ${snapshot.currency}`)
    .text(`Revenue This Month: ${snapshot.currency} ${snapshot.financialOverview.revenueThisMonth.toFixed(2)}`)
    .text(`Total Collected Revenue: ${snapshot.currency} ${snapshot.financialOverview.totalRevenue.toFixed(2)}`)
    .text(`Total Expenditure (PO + Payroll): ${snapshot.currency} ${snapshot.financialOverview.totalExpenditure.toFixed(2)}`)
    .text(`Outstanding Patient Balances: ${snapshot.currency} ${snapshot.financialOverview.outstandingPatientBalances.toFixed(2)}`)
    .text(`Pending Insurance Claims (${snapshot.financialOverview.pendingInsuranceClaimsCount}): ${snapshot.currency} ${snapshot.financialOverview.pendingInsuranceClaimsAmount.toFixed(2)}`);
  doc.moveDown();

  doc.fontSize(14).text("2. Revenue By Department");
  for (const row of snapshot.financialOverview.revenueByDepartment) {
    doc.fontSize(10).text(`- ${row.department}: ${snapshot.currency} ${row.revenue.toFixed(2)}`);
  }
  doc.moveDown();

  doc.fontSize(14).text("3. Patient & Hospital Operations");
  doc.fontSize(11)
    .text(`Total Registered Patients: ${snapshot.patientOverview.totalRegisteredPatients}`)
    .text(`Current Admissions: ${snapshot.patientOverview.currentAdmissions}`)
    .text(`Bed Occupancy: ${snapshot.hospitalOperations.bedOccupancyPercent}% (${snapshot.hospitalOperations.occupiedBeds}/${snapshot.hospitalOperations.totalBeds} beds)`)
    .text(`Average Wait Time: ${snapshot.patientOverview.averageWaitMinutes} min`);
  doc.moveDown();

  doc.fontSize(14).text("4. Pharmacy & Laboratory Alerts");
  doc.fontSize(11)
    .text(`Low-Stock Medicines: ${snapshot.pharmacyOverview.lowStockCount}`)
    .text(`Expiring Medicines (<60d): ${snapshot.pharmacyOverview.expiringSoonCount}`)
    .text(`Lab Tests Performed: ${snapshot.laboratoryOverview.testsPerformed} (Pending: ${snapshot.laboratoryOverview.pendingTests}, Delayed: ${snapshot.laboratoryOverview.delayedTests})`);

  doc.end();
});

analyticsRouter.get("/export/excel", requirePermission("ceo:reports:export"), async (req, res) => {
  const snapshot = await buildCommandCentreSnapshot(req.auth!.tenantId!, req.auth!.role, 30);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "HospitAI Intelligence";
  workbook.created = new Date();

  const summarySheet = workbook.addWorksheet("Executive Summary");
  summarySheet.columns = [
    { header: "Metric", key: "metric", width: 38 },
    { header: "Value", key: "value", width: 24 },
  ];
  summarySheet.addRows([
    { metric: "Hospital", value: snapshot.hospitalName },
    { metric: "Data Timestamp", value: snapshot.dataTimestamp },
    { metric: "Currency", value: snapshot.currency },
    { metric: "Revenue This Month", value: snapshot.financialOverview.revenueThisMonth },
    { metric: "Total Collected Revenue", value: snapshot.financialOverview.totalRevenue },
    { metric: "Total Expenditure", value: snapshot.financialOverview.totalExpenditure },
    { metric: "Outstanding Patient Balances", value: snapshot.financialOverview.outstandingPatientBalances },
    { metric: "Pending Insurance Claims Amount", value: snapshot.financialOverview.pendingInsuranceClaimsAmount },
    { metric: "Bed Occupancy %", value: snapshot.hospitalOperations.bedOccupancyPercent },
    { metric: "Current Admissions", value: snapshot.patientOverview.currentAdmissions },
    { metric: "Average Wait Time (min)", value: snapshot.patientOverview.averageWaitMinutes },
  ]);

  const deptSheet = workbook.addWorksheet("Department Revenue");
  deptSheet.columns = [
    { header: "Department", key: "department", width: 30 },
    { header: "Billed Revenue", key: "revenue", width: 20 },
  ];
  deptSheet.addRows(snapshot.financialOverview.revenueByDepartment);

  const pharmSheet = workbook.addWorksheet("Low Stock Medicines");
  pharmSheet.columns = [
    { header: "SKU", key: "sku", width: 16 },
    { header: "Generic Name", key: "genericName", width: 30 },
    { header: "Current Stock", key: "stock", width: 16 },
    { header: "Reorder Threshold", key: "reorderThreshold", width: 20 },
  ];
  pharmSheet.addRows(snapshot.pharmacyOverview.lowStockMedicines);

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="hospitai-executive-report.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
});
