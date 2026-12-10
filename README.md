# Ledgerline HR & Accounting

An offline-first Windows desktop application built with Electron, React, TypeScript and SQLite. Human resources and accounting records are stored in the current Windows user's application data folder. The application contains no cloud service integration or remote synchronization.

## Development

Requirements: Windows 10/11 x64, Node.js 22 or later, npm, and a working package registry during dependency installation.

```powershell
npm install
npm run dev
npm run typecheck
npm run build
npm run dist:win
```

The Windows NSIS installer is written under `release/`. `npm install` needs network access to fetch build dependencies; the built application is designed to run without a network connection.

## First run

Create the initial Super Administrator on first launch. This password is local to this Windows user profile and cannot be recovered by the application. Keep an encrypted backup password separately from the backup file.

Read [Installation](docs/INSTALLATION.md), [User Guide](docs/USER-GUIDE.md), [Database Notes](docs/DATABASE.md), and [Offline Test Report](docs/OFFLINE-TEST-REPORT.md) before using real records.

## Current scope

Includes local authentication, role-checked IPC, employee records and documents, departments and positions, attendance, leave request decisions, payroll periods/calculation/adjustments/approval/finalization/disbursement, payslips, manually configured source-referenced statutory brackets, chart of accounts, balanced journal entries, trial balance, CSV/XLSX/PDF reports, audit log, and encrypted backups.

No statutory rates are preloaded. Payroll calculation stays blocked until the operator configures each needed statutory table with an effective date and source reference. Calculations and the 13th-month estimate require review by authorized personnel. Leave entitlement balances, accruals, overtime premiums, and full statutory interpretation are not automated. The 13th-month report estimates from finalized or disbursed basic-pay lines with pay dates in the selected year; cross-year coverage, eligibility, exclusions, and any manual adjustments need review before payment.

This version is an initial implementation, not a certified payroll or accounting package. Review output with the organization's accountant and HR/payroll lead before production use.
