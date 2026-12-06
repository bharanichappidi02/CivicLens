const monthPattern = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function heatmapPeriod(first: string, last: string) {
  const start = monthPattern.exec(first);
  const end = monthPattern.exec(last);
  if (!start || !end || start[1] === "0000" || end[1] === "0000") return null;
  const span = (Number(end[1]) - Number(start[1])) * 12 + Number(end[2]) - Number(start[2]);
  if (span < 0 || span >= 12) return null;
  return { first_month: first + "-01", last_month: last + "-01" };
}
