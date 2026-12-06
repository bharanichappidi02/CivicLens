"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Camera, LocateFixed } from "lucide-react";
import { submitReport } from "@/app/dashboard/reports/new/actions";
import { buttonVariants } from "@/components/ui/button";
import { photoExtensions, reportCategories, type ReportFormState } from "@/lib/reports/fields";
import { photoFileError } from "@/lib/reports/validation";
import { detectDevicePosition, DeviceLocationError } from "@/lib/reports/device-location";
import { severityLabels, severityLevels, suggestedReportCategory, type Finding } from "@/lib/reports/intelligence";
import { cn } from "@/lib/utils";
import { PhotoAnalysis, usePhotoAnalysis } from "./photo-analysis";
import { PossibleDuplicates } from "./possible-duplicates";
import { LocationSearch, type LocationSuggestion } from "./location-search";

const fieldStyle = "min-h-11 w-full rounded-lg border border-border bg-card px-3 py-2 text-base aria-invalid:border-red-700";

function FieldError({ id, message }: { id: string; message?: string }) {
  return message && <p id={id} role="alert" className="text-sm text-red-800">{message}</p>;
}

export function ReportForm({ submissionKey, photoAnalysisProvider }: {
  submissionKey: string;
  photoAnalysisProvider: "openai" | "gemini";
}) {
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [locationAccuracy, setLocationAccuracy] = useState<number | null>(null);
  const [mapCoordinates, setMapCoordinates] = useState(false);
  const [locationStatus, setLocationStatus] = useState("");
  const [locating, setLocating] = useState(false);
  const locationRequest = useRef<AbortController | null>(null);
  const [severity, setSeverity] = useState("");
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [analyzePhoto, setAnalyzePhoto] = useState(photoAnalysisProvider === "openai");
  const analysis = usePhotoAnalysis(photo, analyzePhoto, photoAnalysisProvider);
  const [lastSubmittedPhoto, setLastSubmittedPhoto] = useState<File | null>(null);
  const [localPhotoError, setLocalPhotoError] = useState("");
  const [state, submit, pending] = useActionState(
    async (previous: ReportFormState, formData: FormData) => {
      if (localPhotoError) return previous;
      setLastSubmittedPhoto(photo?.file ?? null);
      if (photo) formData.set("photo", photo.file);
      if (analysis.result?.receipt) formData.set("analysisReceipt", analysis.result.receipt);
      return submitReport(submissionKey, previous, formData);
    },
    {},
  );

  useEffect(() => {
    if (photo) return () => URL.revokeObjectURL(photo.url);
  }, [photo]);

  useEffect(() => () => locationRequest.current?.abort(), []);

  function selectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    event.currentTarget.value = "";
    const error = photoFileError(file);
    setLocalPhotoError(error ?? "");
    setPhoto(error ? null : { file, url: URL.createObjectURL(file) });
  }

  function applySuggestions(finding: Finding) {
    const suggested = suggestedReportCategory(finding.category);
    if (suggested) setCategory(suggested);
    setDescription(finding.description);
    setSeverity(finding.severity);
    document.getElementById("category")?.focus();
  }

  function cancelLocationLookup() {
    if (!locationRequest.current) return;
    locationRequest.current.abort();
    locationRequest.current = null;
    setLocating(false);
    setLocationStatus("");
  }

  async function useDeviceLocation() {
    if (!navigator.geolocation) {
      setLocationStatus("Device location isn’t available. You can enter coordinates below.");
      return;
    }

    cancelLocationLookup();
    const controller = new AbortController();
    locationRequest.current = controller;
    setLocating(true);
    setLocationStatus("Finding your device location…");
    try {
      const { coords } = await detectDevicePosition(navigator.geolocation, controller.signal);
      if (controller.signal.aborted) return;
      setMapCoordinates(false);
      setLatitude(String(coords.latitude));
      setLongitude(String(coords.longitude));
      setLocationAccuracy(Number.isFinite(coords.accuracy) ? Math.min(coords.accuracy, 100000) : null);
      setLocationStatus("Coordinates found. Looking up the nearest address…");

      let label: string | undefined;
      try {
        const response = await fetch("/api/reports/locations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ latitude: coords.latitude, longitude: coords.longitude }),
          signal: controller.signal,
        });
        if (response.ok) {
          const result = await response.json();
          if (typeof result.label === "string") label = result.label;
        }
      } catch {
        // Preserve the GPS fix when address lookup fails.
      }
      if (controller.signal.aborted) return;

      locationRequest.current = null;
      setLocating(false);
      if (label) {
        setLocation(label);
        setMapCoordinates(true);
        setLocationStatus("Current location added. Check that the address matches the issue.");
      } else {
        setLocationStatus("Coordinates added. Enter or confirm the address manually.");
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      locationRequest.current = null;
      setLocating(false);
      setLocationStatus(error instanceof DeviceLocationError && error.code === 1
        ? "Your browser blocked location access. Allow it for this site, or choose a result in the Location search."
        : "Your device did not provide a position. Check that Location services are on, or choose a result in the Location search to fill the coordinates.");
    }
  }

  function changeLocation(value: string) {
    cancelLocationLookup();
    setLocation(value);
    if (mapCoordinates) {
      setLatitude("");
      setLongitude("");
      setLocationAccuracy(null);
      setMapCoordinates(false);
      setLocationStatus("");
    }
  }

  function chooseLocation(suggestion: LocationSuggestion) {
    cancelLocationLookup();
    setLocation(suggestion.label);
    setLatitude(String(suggestion.latitude));
    setLongitude(String(suggestion.longitude));
    setLocationAccuracy(null);
    setMapCoordinates(true);
    setLocationStatus("Coordinates added from the map.");
  }

  const fields = state.fields;
  const photoError = localPhotoError || (photo?.file === lastSubmittedPhoto ? fields?.photo : undefined);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || locating || localPhotoError) return;
    const formData = new FormData(event.currentTarget);
    // Keep the form and preview intact when the server returns an error.
    startTransition(() => submit(formData));
  }

  return (
    <form method="post" onSubmit={handleSubmit} className="grid gap-6">
      <fieldset disabled={pending} className="grid min-w-0 gap-6">
        <div className="grid gap-2">
          <label htmlFor="category" className="text-sm font-semibold">Issue category</label>
          <select
            id="category" name="category" required value={category} onChange={(event) => setCategory(event.target.value)}
            className={fieldStyle} aria-invalid={Boolean(fields?.category)}
            aria-describedby={fields?.category ? "category-error" : undefined}
          >
            <option value="" disabled>Select a category</option>
            {Object.entries(reportCategories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <FieldError id="category-error" message={fields?.category} />
        </div>

        <div className="grid gap-3">
          <LocationSearch value={location} onChange={changeLocation} onSelect={chooseLocation} error={fields?.location} className={fieldStyle} />
          <button type="button" disabled={locating} onClick={useDeviceLocation} className={buttonVariants({
            variant: "outline", className: "w-fit cursor-pointer disabled:cursor-wait",
          })}>
            <LocateFixed aria-hidden="true" size={17} /> Use current location
          </button>
          {locationStatus && <p role="status" className="text-sm text-muted-foreground">{locationStatus}</p>}
        </div>

        <div className="grid gap-2">
          <label htmlFor="description" className="text-sm font-semibold">Description</label>
          <textarea
            id="description" name="description" rows={5} required minLength={10} maxLength={2000}
            value={description} onChange={(event) => setDescription(event.target.value)}
            className={cn(fieldStyle, "resize-y")} aria-invalid={Boolean(fields?.description)}
            aria-describedby={fields?.description ? "description-hint description-error" : "description-hint"}
          />
          <p id="description-hint" className="text-sm text-muted-foreground">Describe what you saw and where to find it. Use at least 10 characters.</p>
          <FieldError id="description-error" message={fields?.description} />
        </div>

        <div className="grid gap-2">
          <label htmlFor="severity" className="text-sm font-semibold">Severity <span className="font-normal text-muted-foreground">(optional)</span></label>
          <select id="severity" name="severity" value={severity} onChange={(event) => setSeverity(event.target.value)}
            aria-invalid={Boolean(fields?.severity)} aria-describedby={fields?.severity ? "severity-hint severity-error" : "severity-hint"}
            className={fieldStyle}>
            <option value="">Leave unassigned</option>
            {severityLevels.map((level) => <option key={level} value={level}>{severityLabels[level]}</option>)}
          </select>
          <p id="severity-hint" className="text-sm text-muted-foreground">Your estimate helps prioritize review. You can edit any suggested severity.</p>
          <FieldError id="severity-error" message={fields?.severity} />
        </div>

        <div className="grid min-w-0 gap-3 rounded-xl border border-dashed border-border bg-muted/40 p-4 sm:p-5">
          <p id="photo-label" className="flex items-center gap-2 text-sm font-semibold">
            <Camera aria-hidden="true" size={18} /> Photo <span className="font-normal text-muted-foreground">(optional)</span>
          </p>
          <p id="photo-hint" className="text-sm text-muted-foreground">Choose one JPEG, PNG, or WebP up to 5 MB.</p>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={analyzePhoto} onChange={(event) => setAnalyzePhoto(event.target.checked)}
              className="mt-1 size-4 shrink-0 accent-primary" />
            <span>Get AI suggestions from this photo <span className="text-muted-foreground">
              (sends a copy to {photoAnalysisProvider === "gemini" ? "Google Gemini" : "OpenAI"})
            </span></span>
          </label>
          {photoAnalysisProvider === "gemini" && (
            <p className="text-sm text-muted-foreground">
              For free-tier testing, use sample photos without people, license plates, or other personal information.
              Google may use submitted content to improve its products.
            </p>
          )}
          <input
            id="photo" type="file" accept={Object.keys(photoExtensions).join(",")} onChange={selectPhoto}
            aria-labelledby="photo-label photo-action"
            aria-invalid={Boolean(photoError)} aria-describedby={photoError ? "photo-hint photo-error" : "photo-hint"}
            className="peer sr-only"
          />
          <label id="photo-action" htmlFor="photo" className={buttonVariants({
            variant: "outline",
            className: "w-fit cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-ring",
          })}>
            {photo ? "Replace photo" : "Choose photo"}
          </label>
          {photo && (
            <figure className="grid min-w-0 gap-2">
              <Image
                src={photo.url} unoptimized width={640} height={360} alt="Preview of your report photo"
                className="h-52 w-full rounded-lg bg-card object-contain"
                onError={() => {
                  setPhoto(null);
                  setLocalPhotoError("This photo couldn’t be opened. Choose another file.");
                }}
              />
              <figcaption className="break-all text-sm text-muted-foreground">{photo.file.name}</figcaption>
            </figure>
          )}
          <FieldError id="photo-error" message={photoError} />
          {(photo || localPhotoError) && (
            <button
              type="button" className="min-h-11 w-fit cursor-pointer rounded font-semibold text-primary underline underline-offset-4"
              onClick={() => { setPhoto(null); setLocalPhotoError(""); }}
            >
              {photo ? "Remove photo" : "Continue without a photo"}
            </button>
          )}
        </div>
        <PhotoAnalysis analysis={analysis} onApply={applySuggestions} />

        <div className="grid gap-3">
          <h2 className="text-sm font-semibold">Issue coordinates <span className="font-normal text-muted-foreground">(optional)</span></h2>
          {locationAccuracy !== null && <input type="hidden" name="locationAccuracy" value={locationAccuracy} />}
          <p id="coordinates-hint" className="text-sm text-muted-foreground">
            Add coordinates to check for nearby matches. Other signed-in citizens can see the approximate issue location, category, and status.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-2 text-sm font-semibold">
              Latitude
              <input name="latitude" inputMode="decimal" value={latitude} onChange={(event) => { cancelLocationLookup(); setLocationAccuracy(null); setLatitude(event.target.value); }}
                aria-invalid={Boolean(fields?.coordinates)} aria-describedby={fields?.coordinates ? "coordinates-hint coordinates-error" : "coordinates-hint"}
                className={fieldStyle} />
            </label>
            <label className="grid gap-2 text-sm font-semibold">
              Longitude
              <input name="longitude" inputMode="decimal" value={longitude} onChange={(event) => { cancelLocationLookup(); setLocationAccuracy(null); setLongitude(event.target.value); }}
                aria-invalid={Boolean(fields?.coordinates)} aria-describedby={fields?.coordinates ? "coordinates-hint coordinates-error" : "coordinates-hint"}
                className={fieldStyle} />
            </label>
          </div>
          <FieldError id="coordinates-error" message={fields?.coordinates} />
        </div>
        <PossibleDuplicates category={category} latitude={latitude} longitude={longitude} />
      </fieldset>

      {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{state.error}</p>}
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-5">
        <button type="submit" disabled={pending || locating} className={cn(buttonVariants(), "cursor-pointer disabled:cursor-wait disabled:opacity-70")}>
          {pending ? "Submitting…" : "Submit report"} <ArrowRight aria-hidden="true" size={17} />
        </button>
        <Link href="/dashboard" className={buttonVariants({ variant: "outline" })}>Cancel</Link>
        <span role="status" className="sr-only">{pending ? "Submitting your report" : ""}</span>
      </div>
    </form>
  );
}
