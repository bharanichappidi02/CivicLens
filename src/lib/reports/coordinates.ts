export function parseCoordinates(latitude: unknown, longitude: unknown) {
  const parse = (value: unknown) => {
    if (typeof value === "number") return value;
    return typeof value === "string" && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())
      ? Number(value)
      : NaN;
  };
  const lat = parse(latitude);
  const lon = parse(longitude);
  if (Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lon) && Math.abs(lon) <= 180) {
    return { latitude: lat, longitude: lon };
  }
  return null;
}
