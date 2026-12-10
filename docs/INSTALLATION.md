# Installation and first run

## Build and install

The supported distributable is a per-user x64 NSIS installer for Windows 10/11. Building from source requires Node.js 22+, npm, Visual Studio Build Tools with the C++ desktop workload and Windows SDK, and registry access to download dependencies. The C++ toolchain builds the SQLite addon for Electron. On a development machine:

1. Open PowerShell in the project folder.
2. Run `npm install` while the npm registry is reachable.
3. Run `npm run typecheck` and `npm run build`.
4. Run `npm run dist:win`.
5. Launch the generated installer from `release/` and choose an installation folder.

The build downloads Electron and packages native SQLite binaries. Once installed, ordinary application use does not require a network connection. Never install a build obtained from an untrusted source.

## First sign-in

On first launch, enter the organization name and create a Super Administrator username, display name, and password (minimum 12 characters). The password is stored as a salted scrypt hash. There is no password recovery flow: preserve administrator credentials securely and keep a backup available.

The app stores its SQLite database and employee document copies under Electron's per-user `userData` folder (normally `%APPDATA%\ledgerline-desktop`). Do not manually edit or move the live database while the app is open.

## Backups and restore

- Create a manual backup from **Backups** using a unique password of at least 12 characters. The encrypted file includes the database and employee document copies. Store its password separately from the `.hrbackup` file.
- Automatic daily backups use Windows-protected local encryption and retain up to 30 daily files. They are tied to the Windows user profile and machine; copy an independently password-encrypted manual backup for migration or disaster recovery.
- Restore validates the encrypted payload, SQLite integrity, foreign keys and schema version, saves a pre-restore copy, then signs users out. Confirm the correct organization and backup before proceeding.
- Test recovery on a separate Windows profile or test machine before relying on backups.

## Uninstall

Windows uninstall removes the program files. It does not intentionally erase the per-user records or backups. To remove those, first export any records needed, then close the app and remove its `userData` folder from `%APPDATA%`.
