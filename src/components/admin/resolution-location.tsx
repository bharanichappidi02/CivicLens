"use client";

import { useState } from "react";

export function ResolutionLocation() {
  const [mode, setMode] = useState<"gps" | "manual">("gps");
  const [reading, setReading] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  function capture() {
    setReading("");
    if (!navigator.geolocation) {
      setMessage("This browser cannot obtain GPS.");
      return;
    }
    setPending(true);
    setMessage("Requesting location…");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setReading(JSON.stringify({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy }));
      setMessage("Location captured. The server will check its accuracy and distance.");
      setPending(false);
    }, () => {
      setMessage("Location could not be obtained. Retry or explain why manual verification is needed.");
      setPending(false);
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
  }

  return <fieldset className="space-y-2">
    <legend className="font-medium">Resolution location</legend>
    <label className="block">Verification method
      <select value={mode} disabled={pending} className="ml-2 rounded border p-1" onChange={(event) => {
        setMode(event.target.value === "manual" ? "manual" : "gps");
        setReading("");
        setMessage("");
      }}>
        <option value="gps">Device location</option>
        <option value="manual">Manual exception</option>
      </select>
    </label>
    {mode === "gps" ? <>
      <p>Share your current location to compare it with the issue location. CivicLens keeps the distance and accuracy in the private audit record.</p>
      <button type="button" onClick={capture} disabled={pending} className="font-medium underline">
        Share current location
      </button>
      {reading && <>
        <input type="hidden" name="gps_consent" value="yes" />
        <input type="hidden" name="gps_reading" value={reading} />
      </>}
      <p role="status">{message}</p>
    </> : <label className="block">Why usable GPS could not be obtained
      <textarea name="manual_reason" required maxLength={2000} className="mt-1 block w-full rounded border p-2" />
    </label>}
  </fieldset>;
}
