@echo off
rem double-click = query and pause; with args = pass through
if "%~1"=="" (
  node "%~dp0glm-quota.mjs"
  echo.
  pause
) else (
  node "%~dp0glm-quota.mjs" %*
)
