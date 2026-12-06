export class DeviceLocationError extends Error {
  constructor(readonly code: number) {
    super("Could not get a device position");
  }
}

function requestPosition(geolocation: Geolocation, options: PositionOptions, signal: AbortSignal) {
  return new Promise<GeolocationPosition>((resolve, reject) => {
    const timer = setTimeout(() => fail(new DeviceLocationError(3)), (options.timeout ?? 8000) + 5000);
    function cleanup() {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
    function fail(error: unknown) {
      cleanup();
      reject(error);
    }
    function abort() {
      fail(signal.reason);
    }
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    geolocation.getCurrentPosition(
      (position) => { cleanup(); resolve(position); },
      (error) => fail(new DeviceLocationError(error.code)),
      options,
    );
  });
}

export async function detectDevicePosition(geolocation: Geolocation, signal: AbortSignal) {
  try {
    return await requestPosition(geolocation, { timeout: 7000, maximumAge: 60000, enableHighAccuracy: false }, signal);
  } catch (error) {
    if (signal.aborted || !(error instanceof DeviceLocationError) || error.code === 1) throw error;
    return requestPosition(geolocation, { timeout: 8000, maximumAge: 0, enableHighAccuracy: true }, signal);
  }
}
