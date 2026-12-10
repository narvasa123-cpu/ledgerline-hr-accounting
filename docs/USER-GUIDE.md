# User guide

## Roles

The local roles are Super Administrator, HR Manager, HR Staff, Accounting Manager, Payroll Officer, Accounting Staff, Department Supervisor and Employee. Permissions are fixed in the application and checked in the Electron main process. The Super Administrator creates users, assigns roles, links employee accounts and can disable accounts. Employee and Supervisor accounts need an employee profile link. An employee can view only their own payslips and submit leave requests. HR screens do not return salary fields to ordinary HR roles.

Use a separate account for each person. Disable departing users promptly. Review the audit screen for sign-in, payroll, HR changes, user access, exports, and backup activity.

## Recommended setup

1. Complete the organization profile.
2. Add departments and positions.
3. Add active employee records and attach approved local documents.
4. Create user accounts and assign only the needed role.
5. Configure statutory brackets using current, organization-approved source material. Include the effective date, pay frequency, brackets and source citation. The app starts without statutory values.
6. Enter each employee's salary and effective date on Accounting > Payroll.
7. Create a payroll period, calculate it, review the lines and adjustments, approve it by a different user, finalize it, then mark payment as disbursed after payment is actually made.
8. Create journal entries and review the trial balance and exported reports.

## HR

Employee profiles include contact, emergency contact, department, position, employment classification, contract dates and government identifier fields. Do not enter unnecessary sensitive data. Uploaded documents are copied into the local app data folder and can be exported through a save dialog. Use the Attendance screen to record daily attendance. Leave can be submitted and approved or rejected; leave entitlement and remaining balances are not calculated by this version.

## Payroll

Payroll is in the Accounting area. Salary history is effective-dated. Configure all applicable SSS, PhilHealth, Pag-IBIG and BIR rules before calculating a period; each rule needs its source reference. The application does not supply contribution values or guarantee statutory interpretation. Review taxable bases, thresholds, pay frequency, employee classifications, manual earnings/deductions and employer contributions before approval.

Finalizing a period posts a payroll journal entry. Disbursement marks payment status; it does not send money to a bank. Payslips can be printed/exported after finalization. The 13th-month report estimates from finalized/disbursed basic-pay lines with pay dates in the selected year and labels employee classifications for review. Check periods crossing calendar years, eligibility, covered time, exclusions, prior advances and company policy before payment.

## Accounting and reports

The default chart of accounts is a generic starting point. Account codes/names and opening balances must be reviewed for the organization. Journal entries must balance before posting. Posted journals are immutable from the interface. Trial balance and report exports are provided; reconcile them to source documents and external records.

Reports may be exported to CSV, XLSX or PDF/print. Export only data the signed-in role is allowed to see and save exports to approved local storage.
