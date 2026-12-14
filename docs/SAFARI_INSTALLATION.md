# WriteRight on Apple Safari — Conversion & Readiness Guide

> **Current Status:** **No Safari production package is available yet.** Building and signing a Safari Web Extension requires **macOS**, **Xcode 15+**, and an **Apple Developer account** (cannot be built on Windows).

## Converting on macOS with Xcode

1. Copy the verified `dist/chrome/` directory to a Mac with Xcode installed.
2. Run Apple's official Web Extension converter:
   ```bash
   xcrun safari-web-extension-converter dist/chrome \
     --project-location dist/safari-xcode \
     --app-name WriteRight \
     --bundle-identifier com.writeright.extension
   ```
3. Open the generated Xcode project, select your Apple Developer Team for signing, and build the host app.
4. Enable **WriteRight** in **Safari → Settings → Extensions** and grant website access as prompted.
5. Verify offline Built-in grammar, Personal Dictionary, and optional AI endpoints before distributing via the Mac App Store / TestFlight.
