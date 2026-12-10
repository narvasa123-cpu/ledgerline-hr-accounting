# Database and local data

## Storage and access

The application database is `ledgerline.sqlite` in Electron's per-user `userData` folder (normally `%APPDATA%\ledgerline-desktop`). SQLite foreign keys and write-ahead logging are enabled. Employee documents are copied to a sibling local documents folder. No application feature uploads or synchronizes database records.

Renderer JavaScript has no Node.js integration. It calls a narrow preload API; main-process handlers validate inputs with Zod, verify the IPC sender, check role permissions and write audit events. Authentication uses salted scrypt hashes; one active local session is maintained in memory. Windows safeStorage protects the key used for automatic backups.

## Tables

The schema contains local users; departments; positions; employee profiles; employment and salary history; employee documents; attendance; leave policies and requests; statutory rules; payroll periods, lines and adjustments; chart accounts; journals and journal lines; payments; accounting periods; system settings; audit events; and notifications. Some schema areas (notably leave policy/accrual and payments) are foundations rather than complete user-facing workflows.

Schema version is stored in SQLite `user_version` and is currently version 1. Backups include a SQLite snapshot and the employee document folder, wrapped in a versioned AES-256-GCM envelope. Manual backup keys are derived with scrypt from a user password; automatic backup keys are encrypted by Windows DPAPI through Electron safeStorage. The restore flow validates the database and stages document paths inside the local data folder before replacing the current files.

## Confidentiality

Database files and employee documents are local files, not encrypted at rest by this application. Protect the Windows account with a strong sign-in password, disk encryption, and access controls. Manual backup files are encrypted; exports created from reports are ordinary files and should be protected accordingly. Do not share employee or payroll data in unapproved locations.

## Maintenance

Use the in-app backup and restore controls. Close the application before copying the live database for any other purpose. Do not hand-edit the schema. A future schema upgrade may require a migration and should include a verified backup first.
