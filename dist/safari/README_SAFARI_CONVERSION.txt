WriteRight Safari Web Extension Readiness
=========================================

Safari Web Extensions cannot be compiled or code-signed on Windows.
On macOS with Xcode installed, convert the verified Chrome build via:

  xcrun safari-web-extension-converter dist/chrome --project-location dist/safari-xcode --app-name WriteRight --bundle-identifier com.writeright.extension

See docs/PHASE_21_CROSS_BROWSER_REPORT.md for the full Apple Developer & Xcode migration plan.
