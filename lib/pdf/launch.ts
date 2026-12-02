//lib/pdf/launch.ts

import type { Browser } from "puppeteer-core";

// Chromium is downloaded at runtime instead of shipped in the bundle,
// to stay under Amplify's 220 MB build output limit.
// Must match the installed @sparticuz/chromium-min version (149.0.0).
const CHROMIUM_PACK =
    "https://github.com/Sparticuz/chromium/releases/download/v149.0.0/chromium-v149.0.0-pack.x64.tar";

/**
 * Launch a headless Chromium that works in two environments:
 *   - Production / serverless (AWS Lambda, Amplify SSR, Vercel): uses
 *     @sparticuz/chromium-min, which downloads the Lambda-compatible binary
 *     into /tmp on the first launch after a cold start and reuses it after.
 *   - Local dev: uses a Chrome already installed on your machine. Set
 *     CHROME_PATH in .env.local to override the auto-detected path.
 */
export async function launchBrowser(): Promise<Browser> {
  const puppeteer = await import("puppeteer-core");
  const isProd = process.env.NODE_ENV === "production";

  if (isProd) {
    const chromium = (await import("@sparticuz/chromium-min")).default;
    return puppeteer.launch({
      args: chromium.args,
      defaultViewport: { width: 1240, height: 1754, deviceScaleFactor: 2 },
      executablePath: await chromium.executablePath(CHROMIUM_PACK),
      headless: "shell",
    });
  }

  return puppeteer.launch({
    headless: true,
    executablePath: localChromePath(),
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
    defaultViewport: { width: 1240, height: 1754, deviceScaleFactor: 2 },
  });
}

function localChromePath(): string {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  switch (process.platform) {
    case "darwin":
      return "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
    case "win32":
      return "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
    default:
      return "/usr/bin/google-chrome";
  }
}