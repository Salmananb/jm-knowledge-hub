---
name: officemcp-setup
description: Set up (or re-run the setup of) the OfficeMCP MCP server for OpenCode on Windows — installs uv if missing, works around OfficeMCP's hard-coded D:\ work-folder crash, and registers the stdio server in OpenCode's global config so Word/Excel/PowerPoint/OneNote automation tools become available. Use this whenever the user says "set up OfficeMCP", "setup this repo", "auto run all of it", "run the office setup", "make Office tools available in OpenCode", or pastes the officemcp GitHub URL — even if they never name the skill. Also use it when OfficeMCP tools are missing from the tool catalog after a config change.
---

# OfficeMCP Setup

OfficeMCP is a Windows-only MCP server that drives Microsoft Office through COM automation. Once registered, OpenCode gets tools like `AvailableApps`, `Launch`, `Visible`, `Quit`, `ScreenShot`, `RunPython`, and others.

## When to use this skill

Run the setup whenever the user asks to set up OfficeMCP, wants the Office automation tools, says to "auto run all of it", or reports that the OfficeMCP tools are not showing up. The script is idempotent: re-running it repairs a broken config, adds a missing `uv`, and leaves unrelated MCP servers untouched.

## The one-shot setup

From this skill's directory, run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\setup.ps1"
```

Absolute path for reference: `C:\Users\Yan\.claude\skills\officemcp-setup\scripts\setup.ps1`.

Optional parameters:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\setup.ps1" -Folder "C:\Users\Yan\OfficeMCP" -Scope Global
```

- `-Folder` — work folder for downloaded/generated files (default `%USERPROFILE%\OfficeMCP`).
- `-Scope Global` (default) writes `~/.config/opencode/opencode.json`; `-Scope Project` writes `opencode.json` in the current directory.

The script does all of this in order:

1. Finds `uvx`; if absent, installs `uv` with the official installer into `%USERPROFILE%\.local\bin`.
2. Creates the work folder and verifies its drive exists.
3. Adds or replaces the `mcp.servers.OfficeMCP` entry in the chosen OpenCode config, preserving every other setting.
4. Smoke-tests that the server starts in stdio mode.

Report back the config path, the work folder, and whether the smoke test passed. OpenCode watches config files, so the tools appear without restarting; the user can check with `/mcps`.

## Critical gotchas (why the script is written this way)

- **No `D:` drive**: OfficeMCP defaults to `D:\@OfficeMCP` and crashes on machines without a `D:` drive. Always pass an absolute `--folder` on an existing drive.
- **Argument order matters**: the server's parser treats the *first* argument as the transport. `--folder <path>` alone silently switches it to SSE mode. Use `officemcp stdio --folder <path>` to stay on stdio. This is why the config command is `uvx officemcp stdio --folder <path>`.
- **Use the absolute `uvx.exe` path** in the config, not bare `uvx`, so OpenCode can launch it regardless of its own PATH.
- **Windows + Office required**: COM automation does not work on Linux/macOS. Office must be installed. On this machine the available apps are Word, Excel, PowerPoint, and OneNote.
- **Security**: OfficeMCP exposes `RunPython`, which executes arbitrary Python. Only use it with a model you trust and keep sensitive files out of the work folder.

## Manual fallback (if the script cannot run)

1. Install uv: `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`
2. Add to `~/.config/opencode/opencode.json` under `mcp.servers`:

```json
"OfficeMCP": {
  "type": "local",
  "protocol": "2026-07-28",
  "command": [
    "C:\\Users\\Yan\\.local\\bin\\uvx.exe",
    "officemcp",
    "stdio",
    "--folder",
    "C:\\Users\\Yan\\OfficeMCP"
  ]
}
```

3. Confirm with `/mcps` in OpenCode.

## Using it once installed

Call the `tools.OfficeMCP.*` tools (in Code Mode) or the MCP tools in the TUI. Typical flow: `AvailableApps()` → `Launch({app_name:"Excel"})` → `RunPython({code:"...", data:"..."})`. Inside `RunPython`, the `Officer` object exposes `Officer.Excel`, `Officer.Word`, `Officer.Powerpoint`, etc., and assigning to `output` sets the tool's return value. Close apps with `Quit({app_name:"Excel"})` when done.

**Important:** OfficeMCP's worker thread does not call `CoInitialize`, so `Launch` and any direct COM call fail with `com_error(-2147221008, 'CoInitialize has not been called.')`. Work around it at the top of every `RunPython` script:

```python
import pythoncom
pythoncom.CoInitialize()
app = win32.Dispatch("Word.Application")  # or Officer.__dict__["_word"] if cached
app.Visible = True
```

Cache the app on `Officer.__dict__` to reuse it across COM calls, but re-attach with `Dispatch`/`GetActiveObject` at the start of each `RunPython` call — the server uses a different thread per call, so cached COM objects go stale with `Object is not connected to server`.

**Formula syntax via COM:** Excel's UI in this locale uses `;` as the list separator, but `Range.Formula` set from Python requires US syntax with **commas**; semicolons throw `0x800A03EC`. `FormulaLocal` with semicolons also fails. Write formulas with commas, and bulk-write in chunks of ~50 rows to avoid `E_OUTOFMEMORY`.

Also note `IsFileExists` is broken in v1.0.5 (`'TheOfficer' object has no attribute 'IsFileExists'`); check files with a normal shell command instead. If OfficeMCP tools vanish from the catalog, run `opencode mcp list` — a protocol mismatch reports `server supports 2026-07-28`; add `"protocol": "2026-07-28"` to the server entry in `opencode.json`.
