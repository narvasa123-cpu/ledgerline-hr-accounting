export const roles = [
  'Super Administrator', 'HR Manager', 'HR Staff', 'Accounting Manager',
  'Payroll Officer', 'Accounting Staff', 'Department Supervisor', 'Employee'
] as const
export type Role = typeof roles[number]

export interface User { id: number; username: string; displayName: string; role: Role; employeeId: number | null }
export interface UserAccount extends User { active:number }
export interface Employee {
  id: number; employeeNo: string; firstName: string; lastName: string; email: string | null;
  phone: string | null; address: string | null; emergencyContact: string | null; governmentIds: string | null; contractDetails: string | null;
  departmentId: number | null; departmentName: string | null;
  positionId: number | null; positionName: string | null; status: string; employmentType: string;
  classification: 'Rank-and-file'|'Managerial'|'Unspecified'; dateHired: string | null; monthlySalary: number | null; archivedAt: string | null
}
export interface Department { id: number; name: string; code: string; active: number }
export interface Position { id: number; departmentId: number | null; name: string; active: number }
export interface SalaryRecord { employeeId:number; employeeNo:string; employeeName:string; monthlySalary:number|null; effectiveFrom:string|null }
export interface EmployeeDocument { id:number; employeeId:number; filename:string; category:string; uploadedAt:string }
export interface OrganizationInfo { name:string; address:string; phone:string; email:string; taxId:string }
export interface Attendance {
  id: number; employeeId: number; employeeNo: string; employeeName: string; workDate: string;
  timeIn: string | null; timeOut: string | null; status: string; overtimeMinutes: number; note: string | null
}
export interface LeaveRequest {
  id: number; employeeId: number; employeeNo: string; employeeName: string; startDate: string;
  endDate: string; leaveType: string; days: number; reason: string; status: string; createdAt: string
}
export interface PayrollPeriod {
  id: number; label: string; startDate: string; endDate: string; payDate: string;
  frequency: 'Monthly' | 'Semi-monthly' | 'Weekly'; status: string; createdBy: number;
  createdByName: string; approvedByName: string | null; grossTotal: number; netTotal: number; deductionsTotal: number; employerContributionsTotal: number
}
export interface PayrollLine {
  id: number; employeeId: number; employeeNo: string; employeeName: string; basicPay: number;
  additionalEarnings: number; grossPay: number; employeeDeductions: number;
  employerContributions: number; netPay: number; notes: string | null
}
export interface PayrollAdjustment { label:string; kind:'earning'|'deduction'|'employer_contribution'; amount:number; source:string }
export interface PayslipSummary { periodId:number; label:string; startDate:string; endDate:string; payDate:string; status:string; line:PayrollLine }
export interface ThirteenthMonthLine { employeeId:number; employeeNo:string; employeeName:string; classification:string; basicSalaryEarned:number; minimumBenefit:number|null; payrollPeriods:number }
export interface Account { id: number; code: string; name: string; type: string; active: number }
export interface JournalEntry {
  id: number; entryDate: string; description: string; source: string; status: string;
  debitTotal: number; creditTotal: number; createdByName: string; createdAt: string
}
export interface AuditEvent { id: number; createdAt: string; username: string; action: string; entity: string; entityId: number | null; details: string | null }
export interface DashboardData {
  employeeCount?: number; activeEmployees?: number; pendingLeave?: number; todayPresent?: number;
  attendanceRate?: number; latestEmployees?: Employee[]; currentPeriod?: PayrollPeriod | null;
  pendingApproval?: number; unpaidPayroll?: number; recentJournals?: JournalEntry[];
  totalUsers?: number; recentAudit?: AuditEvent[]
}
export interface StatutoryRule {
  id: number; code: string; label: string; effectiveFrom: string; effectiveTo: string | null;
  periodType: 'Monthly' | 'Semi-monthly' | 'Weekly'; sourceReference: string;
  entries: Array<{ min: number; max: number | null; employeeFixed: number; employerFixed: number; employeeRate?: number; employerRate?: number; taxRate?: number; baseDeduction?: number }>
}

export interface DesktopApi {
  auth: {
    status(): Promise<{ needsSetup: boolean; user: User | null }>;
    setup(input: { username: string; displayName: string; password: string }): Promise<User>;
    login(input: { username: string; password: string }): Promise<User>;
    logout(): Promise<void>;
  };
  dashboard(): Promise<DashboardData>;
  employees: {
    list(query?: string): Promise<Employee[]>;
    save(input: Partial<Employee> & { employeeNo: string; firstName: string; lastName: string }): Promise<Employee>;
    archive(id: number): Promise<void>;
    departments(): Promise<Department[]>;
    saveDepartment(input: { id?: number; name: string; code: string }): Promise<void>;
    positions(): Promise<Position[]>;
    savePosition(input: { id?:number; departmentId:number|null; name:string }): Promise<void>;
    documents(employeeId:number): Promise<EmployeeDocument[]>;
    addDocument(employeeId:number,category:string): Promise<void>;
    exportDocument(documentId:number): Promise<string|null>;
  };
  attendance: {
    list(from?: string, to?: string): Promise<Attendance[]>;
    save(input: { employeeId: number; workDate: string; timeIn?: string; timeOut?: string; status?: string; overtimeMinutes?: number; note?: string }): Promise<void>;
  };
  leave: {
    list(): Promise<LeaveRequest[]>;
    save(input: { employeeId: number; startDate: string; endDate: string; leaveType: string; days: number; reason: string }): Promise<void>;
    decide(input: { id: number; decision: 'Approved' | 'Rejected'; note?: string }): Promise<void>;
  };
  users: {
    list(): Promise<UserAccount[]>;
    create(input: { username: string; displayName: string; password: string; role: Role; employeeId?: number | null }): Promise<void>;
    update(input:{id:number;role:Role;employeeId:number|null;active:boolean;password?:string}):Promise<void>;
  };
  payroll: {
    list(): Promise<PayrollPeriod[]>;
    lines(periodId: number): Promise<PayrollLine[]>;
    adjustments(periodId:number,employeeId:number):Promise<PayrollAdjustment[]>;
    myPayslips():Promise<PayslipSummary[]>;
    myAdjustments(periodId:number):Promise<PayrollAdjustment[]>;
    salaryRoster(): Promise<SalaryRecord[]>;
    setSalary(input:{employeeId:number;monthlySalary:number;effectiveFrom:string}):Promise<void>;
    thirteenthMonth(year:number):Promise<ThirteenthMonthLine[]>;
    create(input: { label: string; startDate: string; endDate: string; payDate: string; frequency: 'Monthly' | 'Semi-monthly' | 'Weekly' }): Promise<number>;
    calculate(periodId: number): Promise<void>;
    approve(periodId: number): Promise<void>;
    finalize(periodId: number): Promise<void>;
    disburse(input: { periodId: number; date: string; method: string; reference?: string }): Promise<void>;
    adjustment(input: { periodId: number; employeeId: number; label: string; kind: 'earning'|'deduction'|'employer_contribution'; amount: number }): Promise<void>;
    rules(): Promise<StatutoryRule[]>;
    saveRule(input: Omit<StatutoryRule, 'id'> & { id?: number }): Promise<void>;
  };
  accounting: {
    accounts(): Promise<Account[]>;
    saveAccount(input: { id?: number; code: string; name: string; type: string }): Promise<void>;
    journals(): Promise<JournalEntry[]>;
    createJournal(input: { entryDate: string; description: string; lines: Array<{ accountId: number; debit: number; credit: number }> }): Promise<void>;
    trialBalance(): Promise<Array<{ code: string; name: string; type: string; debit: number; credit: number }>>;
  };
  organization: { get():Promise<OrganizationInfo>; save(input:OrganizationInfo):Promise<void> };
  reports: {
    csv(input: { name: string; scope:'hr'|'accounting'|'self'; headers: string[]; rows: Array<Array<string | number | null>> }): Promise<string | null>;
    excel(input: { name: string; scope:'hr'|'accounting'|'self'; headers: string[]; rows: Array<Array<string | number | null>> }): Promise<string | null>;
    pdf(input: { name: string; scope:'hr'|'accounting'|'self'; headers: string[]; rows: Array<Array<string | number | null>> }): Promise<string | null>;
    print(input: { name: string; scope:'hr'|'accounting'|'self'; headers: string[]; rows: Array<Array<string | number | null>> }): Promise<boolean>;
  };
  backups: { create(password: string): Promise<string | null>; restore(password: string): Promise<string | null>; history(): Promise<string[]> };
  audit(): Promise<AuditEvent[]>;
}
