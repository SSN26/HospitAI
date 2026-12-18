-- ============================================================================
-- HospitAI PostgreSQL Row-Level Security (RLS) Defense-in-Depth Policies
-- Uses session-local GUCs:
--   app.current_tenant_id : UUID of active hospital tenant (or '' for platform)
--   app.current_role      : Active UserRole
-- ============================================================================

DO $$
DECLARE
  tbl TEXT;
  tenant_tables TEXT[] := ARRAY[
    'Branch', 'Department', 'Ward', 'Bed', 'UserSession', 'LoginHistory',
    'UserInvitation', 'AuditLog', 'DataAccessLog', 'Patient', 'PatientIdentifier',
    'PatientAllergy', 'PatientCondition', 'EmergencyContact', 'PatientDocument',
    'PatientConsent', 'DoctorSchedule', 'Appointment', 'QueueEntry',
    'Consultation', 'ClinicalNote', 'ClinicalNoteVersion', 'VitalSign',
    'Diagnosis', 'Prescription', 'PrescriptionItem', 'MedicalCertificate',
    'ReferralLetter', 'DischargeSummary', 'NursingAssessment', 'NursingNote',
    'MedicationAdministration', 'ObservationSchedule', 'CarePlan',
    'ShiftHandover', 'NursingEscalation', 'LabTestCatalog', 'LabRequest',
    'LabSample', 'LabResult', 'LabInventoryItem', 'RadiologyRequest',
    'RadiologyReport', 'Medicine', 'MedicineBatch', 'DispenseRecord',
    'StockMovement', 'Admission', 'BedTransfer', 'BedCleaningLog',
    'Invoice', 'InvoiceLineItem', 'Payment', 'CreditNote',
    'InsuranceProvider', 'InsurancePolicy', 'InsuranceClaim', 'ClaimItem',
    'Employee', 'Shift', 'AttendanceRecord', 'LeaveRequest',
    'Supplier', 'PurchaseRequest', 'PurchaseOrder', 'PurchaseOrderItem',
    'GoodsReceivedNote', 'EquipmentItem', 'TelemedicineSession',
    'Notification', 'HospitalSubscription', 'SubscriptionInvoice',
    'SupportTicket', 'TenantUsageMetric', 'AiAgentConfig', 'AiConversation',
    'AiMessage', 'AiToolExecution', 'AiApprovalRequest', 'VoiceCommandLog',
    'MlPredictionLog', 'GeneratedReport'
  ];
  clinical_phi_tables TEXT[] := ARRAY[
    'Patient', 'PatientIdentifier', 'PatientAllergy', 'PatientCondition',
    'EmergencyContact', 'PatientDocument', 'PatientConsent', 'Consultation',
    'ClinicalNote', 'ClinicalNoteVersion', 'VitalSign', 'Diagnosis',
    'Prescription', 'PrescriptionItem', 'MedicalCertificate', 'ReferralLetter',
    'DischargeSummary', 'NursingAssessment', 'NursingNote',
    'MedicationAdministration', 'ObservationSchedule', 'CarePlan',
    'NursingEscalation', 'LabRequest', 'LabSample', 'LabResult',
    'RadiologyRequest', 'RadiologyReport', 'TelemedicineSession'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS hospitai_tenant_isolation ON %I;', tbl);
    IF tbl = ANY(clinical_phi_tables) THEN
      -- Clinical PHI tables: strictly scoped to active tenant AND blocked for SAAS_SUPER_ADMIN
      EXECUTE format(
        'CREATE POLICY hospitai_tenant_isolation ON %I
         USING (
           COALESCE(current_setting(''app.current_role'', true), '''') <> ''SAAS_SUPER_ADMIN''
           AND (
             current_setting(''app.current_tenant_id'', true) IS NULL
             OR current_setting(''app.current_tenant_id'', true) = ''''
             OR "tenantId" = current_setting(''app.current_tenant_id'', true)
           )
         )
         WITH CHECK (
           COALESCE(current_setting(''app.current_role'', true), '''') <> ''SAAS_SUPER_ADMIN''
           AND "tenantId" = current_setting(''app.current_tenant_id'', true)
         );',
        tbl
      );
    ELSE
      EXECUTE format(
        'CREATE POLICY hospitai_tenant_isolation ON %I
         USING (
           current_setting(''app.current_role'', true) = ''SAAS_SUPER_ADMIN''
           OR current_setting(''app.current_tenant_id'', true) IS NULL
           OR current_setting(''app.current_tenant_id'', true) = ''''
           OR "tenantId" = current_setting(''app.current_tenant_id'', true)
         )
         WITH CHECK (
           current_setting(''app.current_role'', true) = ''SAAS_SUPER_ADMIN''
           OR "tenantId" = current_setting(''app.current_tenant_id'', true)
         );',
        tbl
      );
    END IF;
  END LOOP;
END $$;
