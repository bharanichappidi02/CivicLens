export function isDemoDeployment() {
  return process.env.CIVICLENS_DEPLOYMENT_MODE === "demo";
}

export function demoEntryUrl() {
  if (isDemoDeployment()) return null;
  const live = httpsOrigin(process.env.CIVICLENS_LIVE_ORIGIN);
  const demo = httpsOrigin(process.env.CIVICLENS_DEMO_ORIGIN);
  if (live && demo && live !== demo) return demo + "/demo";
  return process.env.NODE_ENV === "development" ? "/demo" : null;
}

function httpsOrigin(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password && url.pathname === "/"
      && !url.search && !url.hash) return url.origin;
  } catch {
    return null;
  }
  return null;
}
