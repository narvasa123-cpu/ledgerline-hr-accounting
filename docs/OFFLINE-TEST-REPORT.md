# Offline and verification report

## Intended offline behavior

The shipped app keeps the UI, SQLite data, payroll logic, reports and documents on the local computer. Electron navigation and external requests are blocked by the main process; there is no cloud API or remote database configured. The build itself requires internet access once to download npm/Electron dependencies.

## Verification status

- TypeScript type-check: passed (`npm run typecheck`).
- Electron/Vite production build: passed (`npm run build`).
- Backup payload Buffer serialization round-trip: passed using a local Node.js check.
- Windows installer: not produced. `npm run dist:win` reached Electron native dependency preparation and stopped because Visual Studio C++ Build Tools are not installed (`Could not find any Visual Studio installation to use`). The npm install `postinstall` rebuild hit the same blocker.
- Application runtime and disconnected-machine checks: not run. The Electron-specific `better-sqlite3` native addon was not built, so the app could not be launched here.
- No statutory values are included by default.

Compilation checks do not establish payroll correctness or disconnected-machine behavior.

## Manual test checklist

- [ ] Launch while disconnected from Wi-Fi/Ethernet; confirm sign-in, employee records, attendance, leave, accounting and report screens remain available.
- [ ] Create a test-only administrator, HR user, accountant and employee; confirm restricted roles cannot read payroll or another employee's payslip.
- [ ] Add synthetic employee and salary history. Confirm salary changes respect effective dates.
- [ ] Configure synthetic statutory rules clearly marked as test inputs. Calculate a test payroll; verify each line, adjustments, approval separation, balanced journal and payslip against hand calculations.
- [ ] Test missing statutory rule, invalid date range, and incorrectly balanced journal are rejected.
- [ ] Export synthetic CSV, XLSX and PDF files and inspect their contents.
- [ ] Create a password-protected backup, restore it, confirm records, and verify the pre-restore backup is retained.
- [ ] Review audit log entries and check that the app makes no outbound requests while disconnected.

## Remaining manual checks

Run the checklist above after installing the SQLite addon and launching the Windows build. Physical network-disconnection testing requires running the built application on a disconnected machine and is not inferred from source inspection.
