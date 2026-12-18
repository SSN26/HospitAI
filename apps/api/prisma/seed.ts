import { PrismaClient, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function hashPw(pw: string) {
  return bcrypt.hash(pw, 10);
}

async function main() {
  console.log("Seeding HospitAI multi-tenant database...");

  // 1. Subscription Plans
  const starterPlan = await prisma.subscriptionPlan.upsert({
    where: { code: "CLINIC_PRO" },
    update: {},
    create: {
      code: "CLINIC_PRO",
      name: "Clinic Pro",
      description: "Ideal for private clinics and day medical centres",
      monthlyPriceUsd: 490,
      annualPriceUsd: 4900,
      trialDays: 14,
      includedModules: ["PATIENTS", "APPOINTMENTS", "EMR", "PHARMACY", "BILLING", "PORTAL"],
      aiMonthlyQueries: 2500,
      maxUsers: 50,
      maxBranches: 2,
    },
  });

  const enterprisePlan = await prisma.subscriptionPlan.upsert({
    where: { code: "ENTERPRISE" },
    update: {},
    create: {
      code: "ENTERPRISE",
      name: "Hospital Enterprise AI",
      description: "Full multi-branch Hospital Operating System with CEO Command Centre & 10 AI Agents",
      monthlyPriceUsd: 1850,
      annualPriceUsd: 18500,
      trialDays: 30,
      includedModules: [
        "PATIENTS", "APPOINTMENTS", "EMR", "NURSING", "INPATIENT", "LAB", "RADIOLOGY",
        "PHARMACY", "BILLING", "INSURANCE", "HR", "PROCUREMENT", "TELEMEDICINE", "PORTAL", "CEO_COMMAND_CENTRE",
      ],
      aiMonthlyQueries: 25000,
      maxUsers: 500,
      maxBranches: 15,
    },
  });

  // 2. SaaS Super Admin
  const demoPass = await hashPw("HospitAI@2026!");
  await prisma.user.upsert({
    where: { email: "superadmin@hospitai.co.zw" },
    update: { username: "superadmin", phone: "+263771000001" },
    create: {
      username: "superadmin",
      email: "superadmin@hospitai.co.zw",
      phone: "+263771000001",
      passwordHash: demoPass,
      firstName: "Tendai",
      lastName: "Mupfumi",
      role: UserRole.SAAS_SUPER_ADMIN,
      emailVerifiedAt: new Date(),
    },
  });

  // 3. Hospital Tenant A: Avenues Premier Private Hospital (Harare)
  const tenantA = await prisma.tenant.upsert({
    where: { slug: "avenues-premier" },
    update: {},
    create: {
      code: "APPH",
      slug: "avenues-premier",
      name: "Avenues Premier Private Hospital",
      legalName: "Avenues Premier Healthcare Group (Pvt) Ltd",
      facilityType: "PRIVATE_HOSPITAL",
      registrationNumber: "ZW-MOH-2021-884",
      healthCouncilNumber: "MDPCZ-4410",
      primaryColor: "#0F766E",
      secondaryColor: "#0F172A",
      accentColor: "#0284C7",
      motto: "Precision Clinical Excellence Across Zimbabwe",
      address: "114 Baines Avenue, Avenues",
      city: "Harare",
      country: "Zimbabwe",
      defaultCurrency: "USD",
      supportedCurrencies: ["USD", "ZiG", "ZAR"],
      contactEmail: "info@avenuespremier.co.zw",
      contactPhone: "+263 242 701 884",
      status: "ACTIVE",
      onboardingApprovedAt: new Date(),
    },
  });

  // 4. Hospital Tenant B: Bulawayo Specialist Medical Centre (strict isolation verification tenant)
  const tenantB = await prisma.tenant.upsert({
    where: { slug: "bulawayo-specialist" },
    update: {},
    create: {
      code: "BSMC",
      slug: "bulawayo-specialist",
      name: "Bulawayo Specialist Medical Centre",
      facilityType: "MEDICAL_CENTRE",
      primaryColor: "#1D4ED8",
      secondaryColor: "#0F172A",
      accentColor: "#0EA5E9",
      address: "42 Josiah Tongogara Street",
      city: "Bulawayo",
      country: "Zimbabwe",
      defaultCurrency: "USD",
      contactEmail: "admin@bulawayospecialist.co.zw",
      contactPhone: "+263 292 614 220",
      status: "ACTIVE",
      onboardingApprovedAt: new Date(),
    },
  });

  // Subscriptions for both hospitals
  const existingSubA = await prisma.hospitalSubscription.findFirst({ where: { tenantId: tenantA.id } });
  if (!existingSubA) {
    await prisma.hospitalSubscription.create({
      data: {
        tenantId: tenantA.id,
        planId: enterprisePlan.id,
        cycle: "MONTHLY",
        status: "ACTIVE",
        enabledModules: enterprisePlan.includedModules,
        aiQueryLimit: 25000,
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      },
    });
  }
  const existingSubB = await prisma.hospitalSubscription.findFirst({ where: { tenantId: tenantB.id } });
  if (!existingSubB) {
    await prisma.hospitalSubscription.create({
      data: {
        tenantId: tenantB.id,
        planId: starterPlan.id,
        cycle: "MONTHLY",
        status: "ACTIVE",
        enabledModules: starterPlan.includedModules,
        aiQueryLimit: 2500,
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      },
    });
  }

  // Branches & Departments for Tenant A
  const branchA = await prisma.branch.upsert({
    where: { tenantId_code: { tenantId: tenantA.id, code: "HRE-MAIN" } },
    update: {},
    create: {
      tenantId: tenantA.id,
      code: "HRE-MAIN",
      name: "Harare Main Campus",
      address: "114 Baines Avenue",
      city: "Harare",
      isMain: true,
    },
  });

  const deptConfigs = [
    { code: "OPD", name: "Outpatient & Emergency", category: "CLINICAL", monthlyBudget: 18000 },
    { code: "CARDIO", name: "Cardiology & Internal Medicine", category: "CLINICAL", monthlyBudget: 24000 },
    { code: "SURG", name: "General & Orthopaedic Surgery", category: "CLINICAL", monthlyBudget: 30000 },
    { code: "LAB", name: "Pathology & Diagnostics Lab", category: "DIAGNOSTIC", monthlyBudget: 15000 },
    { code: "PHARM", name: "Central Pharmacy", category: "SUPPORT", monthlyBudget: 28000 },
    { code: "RAD", name: "Radiology & Imaging", category: "DIAGNOSTIC", monthlyBudget: 14000 },
  ];

  const depts: Record<string, string> = {};
  for (const d of deptConfigs) {
    const dept = await prisma.department.upsert({
      where: { tenantId_code: { tenantId: tenantA.id, code: d.code } },
      update: {},
      create: { tenantId: tenantA.id, branchId: branchA.id, ...d },
    });
    depts[d.code] = dept.id;
  }

  // All Hospital Staff Roles for Tenant A
  const staffSpecs: Array<{
    email: string;
    firstName: string;
    lastName: string;
    role: UserRole;
    deptCode?: string;
    specialty?: string;
    salary: number;
  }> = [
    { email: "ceo@avenuespremier.co.zw", firstName: "Dr. Rumbidzai", lastName: "Chigwida", role: UserRole.HOSPITAL_CEO, salary: 8500 },
    { email: "admin@avenuespremier.co.zw", firstName: "Farai", lastName: "Ncube", role: UserRole.HOSPITAL_ADMIN, salary: 4200 },
    { email: "meddir@avenuespremier.co.zw", firstName: "Dr. Tapiwa", lastName: "Moyo", role: UserRole.MEDICAL_DIRECTOR, deptCode: "CARDIO", salary: 7200 },
    { email: "finance@avenuespremier.co.zw", firstName: "Chipo", lastName: "Mutasa", role: UserRole.FINANCE_MANAGER, salary: 4800 },
    { email: "accountant@avenuespremier.co.zw", firstName: "Tatenda", lastName: "Zinyama", role: UserRole.ACCOUNTANT, salary: 2800 },
    { email: "doctor@avenuespremier.co.zw", firstName: "Dr. Munyaradzi", lastName: "Gumbo", role: UserRole.DOCTOR, deptCode: "OPD", specialty: "Family Medicine", salary: 5200 },
    { email: "specialist@avenuespremier.co.zw", firstName: "Dr. Nyasha", lastName: "Katsande", role: UserRole.SPECIALIST_DOCTOR, deptCode: "CARDIO", specialty: "Interventional Cardiology", salary: 6800 },
    { email: "nurse@avenuespremier.co.zw", firstName: "Sr. Rutendo", lastName: "Dube", role: UserRole.NURSE, deptCode: "OPD", salary: 1900 },
    { email: "headnurse@avenuespremier.co.zw", firstName: "Matron Tsitsi", lastName: "Sibanda", role: UserRole.HEAD_NURSE, deptCode: "SURG", salary: 2900 },
    { email: "pharmacist@avenuespremier.co.zw", firstName: "Kudakwashe", lastName: "Chirwa", role: UserRole.PHARMACIST, deptCode: "PHARM", salary: 3200 },
    { email: "lab@avenuespremier.co.zw", firstName: "Tinashe", lastName: "Banda", role: UserRole.LAB_TECHNICIAN, deptCode: "LAB", salary: 2400 },
    { email: "radiologist@avenuespremier.co.zw", firstName: "Dr. Sekai", lastName: "Marufu", role: UserRole.RADIOLOGIST, deptCode: "RAD", specialty: "Diagnostic Radiology", salary: 6100 },
    { email: "reception@avenuespremier.co.zw", firstName: "Vimbai", lastName: "Makoni", role: UserRole.RECEPTIONIST, deptCode: "OPD", salary: 1200 },
    { email: "records@avenuespremier.co.zw", firstName: "Blessing", lastName: "Ndlovu", role: UserRole.MEDICAL_RECORDS_OFFICER, salary: 1700 },
    { email: "hr@avenuespremier.co.zw", firstName: "Precious", lastName: "Mupanduki", role: UserRole.HR_MANAGER, salary: 3400 },
    { email: "procurement@avenuespremier.co.zw", firstName: "Tafadzwa", lastName: "Chikwanda", role: UserRole.PROCUREMENT_OFFICER, salary: 2600 },
    { email: "ward@avenuespremier.co.zw", firstName: "Grace", lastName: "Matongo", role: UserRole.WARD_MANAGER, deptCode: "SURG", salary: 2300 },
    { email: "insurance@avenuespremier.co.zw", firstName: "Simbarashe", lastName: "Hove", role: UserRole.INSURANCE_ADMINISTRATOR, salary: 2400 },
  ];

  const createdUsers: Record<string, string> = {};
  for (let i = 0; i < staffSpecs.length; i++) {
    const s = staffSpecs[i];
    const uname = s.email.split("@")[0];
    const staffPhone = `+263771100${String(i + 10).padStart(3, "0")}`;
    const u = await prisma.user.upsert({
      where: { email: s.email },
      update: { username: uname, phone: staffPhone },
      create: {
        tenantId: tenantA.id,
        branchId: branchA.id,
        departmentId: s.deptCode ? depts[s.deptCode] : null,
        username: uname,
        email: s.email,
        phone: staffPhone,
        passwordHash: demoPass,
        firstName: s.firstName,
        lastName: s.lastName,
        role: s.role,
        specialty: s.specialty,
        emailVerifiedAt: new Date(),
      },
    });
    createdUsers[s.role] = u.id;
    await prisma.employee.upsert({
      where: { tenantId_employeeCode: { tenantId: tenantA.id, employeeCode: `EMP-${100 + i}` } },
      update: {},
      create: {
        tenantId: tenantA.id,
        userId: u.id,
        departmentId: s.deptCode ? depts[s.deptCode] : null,
        employeeCode: `EMP-${100 + i}`,
        jobTitle: s.role.replace(/_/g, " "),
        hireDate: new Date("2024-01-15"),
        baseSalary: s.salary,
      },
    });
  }

  // CEO & Doctor for Tenant B (to test cross-tenant isolation & multi-city AI booking)
  await prisma.user.upsert({
    where: { email: "ceo@bulawayospecialist.co.zw" },
    update: {},
    create: {
      tenantId: tenantB.id,
      email: "ceo@bulawayospecialist.co.zw",
      passwordHash: demoPass,
      firstName: "Dr. Bongani",
      lastName: "Nkomo",
      role: UserRole.HOSPITAL_CEO,
      emailVerifiedAt: new Date(),
    },
  });
  await prisma.user.upsert({
    where: { email: "doctor@bulawayospecialist.co.zw" },
    update: {},
    create: {
      tenantId: tenantB.id,
      email: "doctor@bulawayospecialist.co.zw",
      passwordHash: demoPass,
      firstName: "Dr. Sibusiso",
      lastName: "Khumalo",
      role: UserRole.SPECIALIST_DOCTOR,
      specialty: "General & Paediatric Medicine",
      emailVerifiedAt: new Date(),
    },
  });

  // Wards & Beds for Tenant A
  const wardGen = await prisma.ward.upsert({
    where: { tenantId_code: { tenantId: tenantA.id, code: "WARD-A" } },
    update: {},
    create: {
      tenantId: tenantA.id,
      branchId: branchA.id,
      departmentId: depts["SURG"],
      code: "WARD-A",
      name: "Baines Surgical Ward",
      wardType: "SURGICAL",
      floor: "2nd Floor",
      capacity: 6,
      dailyRate: 180,
    },
  });
  const wardIcu = await prisma.ward.upsert({
    where: { tenantId_code: { tenantId: tenantA.id, code: "ICU-1" } },
    update: {},
    create: {
      tenantId: tenantA.id,
      branchId: branchA.id,
      departmentId: depts["CARDIO"],
      code: "ICU-1",
      name: "Intensive Care Unit",
      wardType: "ICU",
      floor: "3rd Floor",
      capacity: 4,
      dailyRate: 450,
    },
  });

  const bedIds: string[] = [];
  for (let b = 1; b <= 6; b++) {
    const bed = await prisma.bed.upsert({
      where: { tenantId_wardId_bedNumber: { tenantId: tenantA.id, wardId: wardGen.id, bedNumber: `A-${b}` } },
      update: {},
      create: {
        tenantId: tenantA.id,
        wardId: wardGen.id,
        bedNumber: `A-${b}`,
        status: b <= 4 ? "OCCUPIED" : b === 5 ? "CLEANING" : "AVAILABLE",
      },
    });
    bedIds.push(bed.id);
  }
  for (let b = 1; b <= 4; b++) {
    const bed = await prisma.bed.upsert({
      where: { tenantId_wardId_bedNumber: { tenantId: tenantA.id, wardId: wardIcu.id, bedNumber: `ICU-${b}` } },
      update: {},
      create: {
        tenantId: tenantA.id,
        wardId: wardIcu.id,
        bedNumber: `ICU-${b}`,
        status: b <= 3 ? "OCCUPIED" : "AVAILABLE",
      },
    });
    bedIds.push(bed.id);
  }

  // Patients + Portal User Account for Patient 1
  const patientUser = await prisma.user.upsert({
    where: { email: "patient@avenuespremier.co.zw" },
    update: { username: "patient", phone: "+263772100200" },
    create: {
      tenantId: tenantA.id,
      username: "patient",
      email: "patient@avenuespremier.co.zw",
      passwordHash: demoPass,
      firstName: "Tariro",
      lastName: "Mushonga",
      phone: "+263772100200",
      role: UserRole.PATIENT,
      emailVerifiedAt: new Date(),
    },
  });

  const patient1 = await prisma.patient.upsert({
    where: { tenantId_mrn: { tenantId: tenantA.id, mrn: "MRN-APPH-0001" } },
    update: {},
    create: {
      tenantId: tenantA.id,
      userId: patientUser.id,
      mrn: "MRN-APPH-0001",
      firstName: "Tariro",
      lastName: "Mushonga",
      dateOfBirth: new Date("1989-05-14"),
      gender: "FEMALE",
      nationalId: "63-1482901-F-42",
      phone: "+263772100200",
      email: "patient@avenuespremier.co.zw",
      address: "18 Ridgeway North, Highlands",
      city: "Harare",
      bloodGroup: "O+",
      nextOfKinName: "Kudzanai Mushonga",
      nextOfKinPhone: "+263772100201",
      nextOfKinRelation: "Spouse",
    },
  });

  const patient2 = await prisma.patient.upsert({
    where: { tenantId_mrn: { tenantId: tenantA.id, mrn: "MRN-APPH-0002" } },
    update: {},
    create: {
      tenantId: tenantA.id,
      mrn: "MRN-APPH-0002",
      firstName: "Chiedza",
      lastName: "Mawere",
      dateOfBirth: new Date("1976-11-02"),
      gender: "MALE",
      nationalId: "63-0923411-M-18",
      phone: "+263712334455",
      city: "Harare",
      bloodGroup: "A+",
    },
  });

  // Patient inside Tenant B (must never leak to Tenant A)
  await prisma.patient.upsert({
    where: { tenantId_mrn: { tenantId: tenantB.id, mrn: "MRN-BSMC-0001" } },
    update: {},
    create: {
      tenantId: tenantB.id,
      mrn: "MRN-BSMC-0001",
      firstName: "Thabo",
      lastName: "Mpofu",
      dateOfBirth: new Date("1984-03-21"),
      gender: "MALE",
      phone: "+263773555666",
      city: "Bulawayo",
    },
  });

  // Insurance Providers (Zimbabwe Medical Aid)
  const cimas = await prisma.insuranceProvider.upsert({
    where: { tenantId_code: { tenantId: tenantA.id, code: "CIMAS" } },
    update: {},
    create: {
      tenantId: tenantA.id,
      code: "CIMAS",
      name: "CIMAS Medical Aid Society",
      contactEmail: "claims@cimas.co.zw",
      contactPhone: "+263 242 777 300",
    },
  });
  await prisma.insuranceProvider.upsert({
    where: { tenantId_code: { tenantId: tenantA.id, code: "PSMAS" } },
    update: {},
    create: {
      tenantId: tenantA.id,
      code: "PSMAS",
      name: "Premier Service Medical Aid Society (PSMAS)",
      contactEmail: "claims@psmas.co.zw",
    },
  });

  // Lab Catalog & Medicines
  const fbcTest = await prisma.labTestCatalog.upsert({
    where: { tenantId_code: { tenantId: tenantA.id, code: "FBC" } },
    update: {},
    create: {
      tenantId: tenantA.id,
      code: "FBC",
      name: "Full Blood Count (FBC)",
      category: "HEMATOLOGY",
      sampleType: "WHOLE_BLOOD_EDTA",
      normalRange: "WBC 4.0-11.0 x10^9/L",
      unit: "x10^9/L",
      turnaroundMin: 60,
      price: 25,
    },
  });

  const medAmox = await prisma.medicine.upsert({
    where: { tenantId_sku: { tenantId: tenantA.id, sku: "MED-AMOX-500" } },
    update: {},
    create: {
      tenantId: tenantA.id,
      sku: "MED-AMOX-500",
      genericName: "Amoxicillin",
      brandName: "Amoxil 500mg",
      category: "ANTIBIOTIC",
      dosageForm: "CAPSULE",
      strength: "500mg",
      unitPrice: 0.45,
      reorderThreshold: 200,
    },
  });

  const medInsulin = await prisma.medicine.upsert({
    where: { tenantId_sku: { tenantId: tenantA.id, sku: "MED-INS-100" } },
    update: {},
    create: {
      tenantId: tenantA.id,
      sku: "MED-INS-100",
      genericName: "Insulin Glargine",
      brandName: "Lantus 100IU/mL",
      category: "ENDOCRINE",
      dosageForm: "PEN_INJECTION",
      strength: "100IU/mL",
      unitPrice: 24.0,
      reorderThreshold: 40,
    },
  });

  await prisma.medicineBatch.upsert({
    where: { tenantId_medicineId_batchNumber: { tenantId: tenantA.id, medicineId: medAmox.id, batchNumber: "AMX-2601" } },
    update: {},
    create: {
      tenantId: tenantA.id,
      medicineId: medAmox.id,
      batchNumber: "AMX-2601",
      expiryDate: new Date("2027-06-30"),
      qtyReceived: 500,
      qtyOnHand: 420,
      costPrice: 0.2,
    },
  });

  // Low stock + near-expiry batch so CEO & Pharmacy AI surface real actionable alerts
  await prisma.medicineBatch.upsert({
    where: { tenantId_medicineId_batchNumber: { tenantId: tenantA.id, medicineId: medInsulin.id, batchNumber: "INS-2511" } },
    update: {},
    create: {
      tenantId: tenantA.id,
      medicineId: medInsulin.id,
      batchNumber: "INS-2511",
      expiryDate: new Date(Date.now() + 25 * 86_400_000),
      qtyReceived: 30,
      qtyOnHand: 18,
      costPrice: 14.0,
    },
  });

  // Financial Invoices, Payments, Insurance Claim, Suppliers & PO Approval
  const invCount = await prisma.invoice.count({ where: { tenantId: tenantA.id } });
  if (invCount === 0) {
    const inv1 = await prisma.invoice.create({
      data: {
        tenantId: tenantA.id,
        patientId: patient1.id,
        invoiceNumber: "INV-2026-001",
        currency: "USD",
        subtotal: 480,
        totalAmount: 480,
        paidAmount: 300,
        balanceDue: 180,
        status: "PARTIAL",
        issuedById: createdUsers[UserRole.ACCOUNTANT],
        lineItems: {
          create: [
            { tenantId: tenantA.id, departmentId: depts["CARDIO"], category: "CONSULTATION", description: "Specialist Cardiology Consult", quantity: 1, unitPrice: 120, lineTotal: 120 },
            { tenantId: tenantA.id, departmentId: depts["LAB"], category: "LAB", description: "Full Blood Count & Lipid Panel", quantity: 1, unitPrice: 85, lineTotal: 85 },
            { tenantId: tenantA.id, departmentId: depts["RAD"], category: "RADIOLOGY", description: "Chest X-Ray & Echocardiogram", quantity: 1, unitPrice: 275, lineTotal: 275 },
          ],
        },
      },
    });
    await prisma.payment.create({
      data: {
        tenantId: tenantA.id,
        invoiceId: inv1.id,
        patientId: patient1.id,
        receiptNumber: "RCP-2026-001",
        amount: 300,
        currency: "USD",
        method: "ECOCASH",
        reference: "EC261218991",
        recordedById: createdUsers[UserRole.RECEPTIONIST],
      },
    });

    const policy1 = await prisma.insurancePolicy.create({
      data: {
        tenantId: tenantA.id,
        patientId: patient1.id,
        providerId: cimas.id,
        memberNumber: "CIM-883421-01",
        planName: "CIMAS MedExec",
        validFrom: new Date("2026-01-01"),
        verifiedAt: new Date(),
      },
    });

    await prisma.insuranceClaim.create({
      data: {
        tenantId: tenantA.id,
        invoiceId: inv1.id,
        patientId: patient1.id,
        providerId: cimas.id,
        policyId: policy1.id,
        claimNumber: "CLM-2026-001",
        claimedAmount: 180,
        status: "SUBMITTED",
        submittedAt: new Date(),
      },
    });

    const inv2 = await prisma.invoice.create({
      data: {
        tenantId: tenantA.id,
        patientId: patient2.id,
        invoiceNumber: "INV-2026-002",
        currency: "USD",
        subtotal: 1240,
        totalAmount: 1240,
        paidAmount: 1240,
        balanceDue: 0,
        status: "PAID",
        issuedById: createdUsers[UserRole.ACCOUNTANT],
        lineItems: {
          create: [
            { tenantId: tenantA.id, departmentId: depts["SURG"], category: "PROCEDURE", description: "Orthopaedic Surgical Procedure", quantity: 1, unitPrice: 950, lineTotal: 950 },
            { tenantId: tenantA.id, departmentId: depts["PHARM"], category: "PHARMACY", description: "Post-Op Analgesics & Antibiotics", quantity: 1, unitPrice: 290, lineTotal: 290 },
          ],
        },
      },
    });
    await prisma.payment.create({
      data: {
        tenantId: tenantA.id,
        invoiceId: inv2.id,
        patientId: patient2.id,
        receiptNumber: "RCP-2026-002",
        amount: 1240,
        currency: "USD",
        method: "BANK_TRANSFER",
        reference: "ZB-RTGS-55410",
        recordedById: createdUsers[UserRole.ACCOUNTANT],
      },
    });

    // Queue entries & Lab request & Admission
    await prisma.queueEntry.createMany({
      data: [
        {
          tenantId: tenantA.id,
          departmentId: depts["OPD"],
          patientId: patient1.id,
          tokenNumber: "Q-101",
          priority: "NORMAL",
          status: "COMPLETED",
          waitMinutes: 18,
          calledAt: new Date(Date.now() - 2 * 3600_000),
          completedAt: new Date(Date.now() - 3600_000),
        },
        {
          tenantId: tenantA.id,
          departmentId: depts["CARDIO"],
          patientId: patient2.id,
          tokenNumber: "Q-102",
          priority: "URGENT",
          status: "WAITING",
          waitMinutes: 34,
        },
      ],
    });

    await prisma.labRequest.create({
      data: {
        tenantId: tenantA.id,
        patientId: patient1.id,
        testCatalogId: fbcTest.id,
        orderedById: createdUsers[UserRole.DOCTOR],
        status: "RELEASED",
        completedAt: new Date(),
        result: {
          create: {
            tenantId: tenantA.id,
            enteredById: createdUsers[UserRole.LAB_TECHNICIAN],
            verifiedById: createdUsers[UserRole.LAB_TECHNICIAN],
            resultValue: "WBC 7.4, Hb 13.1 g/dL, Platelets 245",
            unit: "x10^9/L",
            referenceRange: "Normal adult reference",
            verifiedAt: new Date(),
            releasedToPatientAt: new Date(),
          },
        },
      },
    });

    await prisma.admission.create({
      data: {
        tenantId: tenantA.id,
        branchId: branchA.id,
        patientId: patient2.id,
        wardId: wardGen.id,
        bedId: bedIds[0],
        admittingDocId: createdUsers[UserRole.SPECIALIST_DOCTOR],
        admissionReason: "Post-operative orthopaedic monitoring",
      },
    });

    const supplier = await prisma.supplier.create({
      data: {
        tenantId: tenantA.id,
        code: "SUP-NATPHARM",
        name: "NatPharm & Zimbabwe Medical Supplies",
        category: "PHARMACEUTICAL",
        contactPerson: "R. Chikowore",
        email: "orders@natpharm-supplies.co.zw",
        phone: "+263 242 621 900",
        rating: 4.6,
        onTimeDelivery: 92.0,
      },
    });

    const po = await prisma.purchaseOrder.create({
      data: {
        tenantId: tenantA.id,
        supplierId: supplier.id,
        poNumber: "PO-2026-014",
        status: "PENDING_APPROVAL",
        totalAmount: 4200,
        expectedDelivery: new Date(Date.now() + 5 * 86_400_000),
        createdById: createdUsers[UserRole.PROCUREMENT_OFFICER],
        items: {
          create: [
            { tenantId: tenantA.id, itemName: "Insulin Glargine 100IU Pens (Box x5)", category: "PHARMACY", quantity: 100, unitCost: 28 },
            { tenantId: tenantA.id, itemName: "Sterile Surgical Gloves & IV Cannulas", category: "MEDICAL_CONSUMABLE", quantity: 200, unitCost: 7 },
          ],
        },
      },
    });

    await prisma.aiApprovalRequest.create({
      data: {
        tenantId: tenantA.id,
        requesterId: createdUsers[UserRole.PROCUREMENT_OFFICER],
        agentKey: "procurement",
        actionType: "PURCHASE_APPROVAL",
        title: "Urgent Insulin Replenishment PO-2026-014",
        description: "Insulin Glargine is below reorder threshold (18 units remaining, batch expiring within 25 days). Recommend CEO sign-off.",
        amount: 4200,
        currency: "USD",
        payloadJson: { purchaseOrderId: po.id, poNumber: po.poNumber },
      },
    });
  }

  console.log("HospitAI seed completed successfully!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
