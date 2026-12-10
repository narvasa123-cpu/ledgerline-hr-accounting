import { app } from 'electron'
import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

let database: Database.Database | null = null

export function getDatabase(): Database.Database {
  if (!database) throw new Error('Database is not initialized')
  return database
}

export function initializeDatabase(): Database.Database {
  const directory = app.getPath('userData')
  mkdirSync(directory, { recursive: true })
  database = new Database(join(directory, 'ledgerline.sqlite'))
  database.pragma('journal_mode = WAL')
  database.pragma('foreign_keys = ON')
  database.pragma('busy_timeout = 5000')
  migrate(database)
  seedAccounts(database)
  return database
}

function migrate(db: Database.Database) {
  const version = Number(db.pragma('user_version', { simple: true }))
  if (version >= 1) return
  db.exec(`
    BEGIN IMMEDIATE;
    CREATE TABLE users (
      id INTEGER PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE,
      display_name TEXT NOT NULL, password_salt TEXT NOT NULL, password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('Super Administrator','HR Manager','HR Staff','Accounting Manager','Payroll Officer','Accounting Staff','Department Supervisor','Employee')),
      employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
      failed_logins INTEGER NOT NULL DEFAULT 0, locked_until TEXT, active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE departments (
      id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL UNIQUE,
      active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE positions (
      id INTEGER PRIMARY KEY, department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, UNIQUE(department_id, name)
    );
    CREATE TABLE employees (
      id INTEGER PRIMARY KEY, employee_no TEXT NOT NULL UNIQUE, first_name TEXT NOT NULL,
      last_name TEXT NOT NULL, email TEXT, phone TEXT, address TEXT, emergency_contact TEXT,
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      position_id INTEGER REFERENCES positions(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'Active', employment_type TEXT NOT NULL DEFAULT 'Regular',
      classification TEXT NOT NULL DEFAULT 'Unspecified' CHECK(classification IN ('Rank-and-file','Managerial','Unspecified')),
      date_hired TEXT, monthly_salary REAL CHECK(monthly_salary IS NULL OR monthly_salary >= 0),
      salary_basis TEXT NOT NULL DEFAULT 'Monthly', government_ids TEXT, contract_details TEXT,
      archived_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX employees_name_idx ON employees(last_name, first_name);
    CREATE TABLE employment_records (
      id INTEGER PRIMARY KEY, employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      position_id INTEGER REFERENCES positions(id) ON DELETE SET NULL,
      status TEXT NOT NULL, effective_from TEXT NOT NULL, effective_to TEXT, note TEXT
    );
    CREATE TABLE salary_history (
      id INTEGER PRIMARY KEY, employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      monthly_salary REAL NOT NULL CHECK(monthly_salary >= 0), salary_basis TEXT NOT NULL DEFAULT 'Monthly',
      effective_from TEXT NOT NULL, effective_to TEXT, changed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(employee_id,effective_from)
    );
    CREATE INDEX salary_history_effective_idx ON salary_history(employee_id,effective_from,effective_to);
    CREATE TABLE employee_documents (
      id INTEGER PRIMARY KEY, employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      filename TEXT NOT NULL, stored_name TEXT NOT NULL UNIQUE, category TEXT NOT NULL,
      uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL, uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE attendance (
      id INTEGER PRIMARY KEY, employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      work_date TEXT NOT NULL, scheduled_start TEXT, scheduled_end TEXT, time_in TEXT, time_out TEXT,
      status TEXT NOT NULL DEFAULT 'Present', overtime_minutes INTEGER NOT NULL DEFAULT 0 CHECK(overtime_minutes >= 0),
      note TEXT, adjusted_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(employee_id, work_date)
    );
    CREATE INDEX attendance_date_idx ON attendance(work_date);
    CREATE TABLE leave_policies (
      id INTEGER PRIMARY KEY, leave_type TEXT NOT NULL UNIQUE, annual_days REAL NOT NULL CHECK(annual_days >= 0),
      carry_over INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE leave_requests (
      id INTEGER PRIMARY KEY, employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      start_date TEXT NOT NULL, end_date TEXT NOT NULL, leave_type TEXT NOT NULL,
      days REAL NOT NULL CHECK(days > 0), reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Pending'
        CHECK(status IN ('Pending','Approved','Rejected')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, decided_by INTEGER REFERENCES users(id),
      decided_at TEXT, decision_note TEXT
    );
    CREATE TABLE statutory_rules (
      id INTEGER PRIMARY KEY, code TEXT NOT NULL, label TEXT NOT NULL, effective_from TEXT NOT NULL,
      effective_to TEXT, period_type TEXT NOT NULL CHECK(period_type IN ('Monthly','Semi-monthly','Weekly')),
      source_reference TEXT NOT NULL, entries_json TEXT NOT NULL,
      created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(code, effective_from)
    );
    CREATE TABLE payroll_periods (
      id INTEGER PRIMARY KEY, label TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL,
      pay_date TEXT NOT NULL, frequency TEXT NOT NULL CHECK(frequency IN ('Monthly','Semi-monthly','Weekly')),
      status TEXT NOT NULL DEFAULT 'Draft' CHECK(status IN ('Draft','Calculated','Approved','Finalized','Disbursed')),
      created_by INTEGER NOT NULL REFERENCES users(id), approved_by INTEGER REFERENCES users(id),
      finalized_by INTEGER REFERENCES users(id), disbursed_at TEXT, disbursement_method TEXT, disbursement_reference TEXT,
      gross_total REAL NOT NULL DEFAULT 0, deductions_total REAL NOT NULL DEFAULT 0,
      employer_contributions_total REAL NOT NULL DEFAULT 0, net_total REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(start_date, end_date)
    );
    CREATE TABLE payroll_lines (
      id INTEGER PRIMARY KEY, period_id INTEGER NOT NULL REFERENCES payroll_periods(id) ON DELETE CASCADE,
      employee_id INTEGER NOT NULL REFERENCES employees(id), basic_pay REAL NOT NULL DEFAULT 0,
      additional_earnings REAL NOT NULL DEFAULT 0, gross_pay REAL NOT NULL DEFAULT 0,
      employee_deductions REAL NOT NULL DEFAULT 0, employer_contributions REAL NOT NULL DEFAULT 0,
      net_pay REAL NOT NULL DEFAULT 0, notes TEXT, UNIQUE(period_id, employee_id)
    );
    CREATE TABLE payroll_adjustments (
      id INTEGER PRIMARY KEY, line_id INTEGER NOT NULL REFERENCES payroll_lines(id) ON DELETE CASCADE,
      label TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('earning','deduction','employer_contribution')),
      amount REAL NOT NULL CHECK(amount >= 0), source TEXT NOT NULL DEFAULT 'Manual'
    );
    CREATE TABLE chart_of_accounts (
      id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, type TEXT NOT NULL
        CHECK(type IN ('Asset','Liability','Equity','Revenue','Expense')),
      active INTEGER NOT NULL DEFAULT 1, system_account INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE journal_entries (
      id INTEGER PRIMARY KEY, entry_date TEXT NOT NULL, description TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'Manual', source_id INTEGER, status TEXT NOT NULL DEFAULT 'Posted'
        CHECK(status IN ('Posted','Reversed')), created_by INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE journal_lines (
      id INTEGER PRIMARY KEY, entry_id INTEGER NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
      account_id INTEGER NOT NULL REFERENCES chart_of_accounts(id), debit REAL NOT NULL DEFAULT 0 CHECK(debit >= 0),
      credit REAL NOT NULL DEFAULT 0 CHECK(credit >= 0), CHECK(NOT(debit > 0 AND credit > 0)), CHECK(debit + credit > 0)
    );
    CREATE INDEX journal_date_idx ON journal_entries(entry_date);
    CREATE TABLE payment_records (
      id INTEGER PRIMARY KEY, period_id INTEGER NOT NULL REFERENCES payroll_periods(id), paid_on TEXT NOT NULL,
      method TEXT NOT NULL, reference TEXT, recorded_by INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE accounting_periods (
      id INTEGER PRIMARY KEY, start_date TEXT NOT NULL, end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open' CHECK(status IN ('Open','Closed')), closed_by INTEGER REFERENCES users(id),
      UNIQUE(start_date,end_date)
    );
    CREATE TABLE system_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_by INTEGER REFERENCES users(id), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE audit_logs (
      id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL, entity TEXT NOT NULL, entity_id INTEGER, details TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX audit_created_idx ON audit_logs(created_at DESC);
    CREATE TABLE notifications (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message TEXT NOT NULL, read_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    PRAGMA user_version = 1;
    COMMIT;
  `)
}

function seedAccounts(db: Database.Database) {
  const rows: Array<[string, string, string]> = [
    ['1000', 'Cash and cash equivalents', 'Asset'],
    ['2100', 'Employee statutory deductions payable', 'Liability'],
    ['2110', 'Net payroll payable', 'Liability'],
    ['2120', 'Employer contributions payable', 'Liability'],
    ['5000', 'Salaries and wages expense', 'Expense'],
    ['5010', 'Employer contributions expense', 'Expense']
  ]
  const insert = db.prepare('INSERT OR IGNORE INTO chart_of_accounts(code,name,type,system_account) VALUES (?,?,?,1)')
  db.transaction(() => rows.forEach(row => insert.run(...row)))()
}
