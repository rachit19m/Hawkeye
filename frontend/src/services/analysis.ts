
export type DetectionPoint = {
  frame: number;
  x: number;
  y: number;
  width?: number;
  height?: number;
  confidence: number;
};

export type TrackResult = {
  rawId?: string;
  id: string;
  detections: DetectionPoint[];
};

export type AssessmentResult = {
  status: string;
  persistent: boolean;
  detectedFrames: number;
  thresholdFrames: number;
  explanation?: string;
};

export type AnalysisEvent = {
  segmentId?: string;
  id: string;
  timestamp: string;
  videoTime: string;
  video: string;
  trackId: string;
  confidence: number;
  frames: number;
  status: string;
  verification: string;
  source: "analysis";
  evidence?: string;
};

export type AnalysisResult = {
  usedDistantModel?: boolean;
  id: string;
  videoName: string;
  processedAt: string;
  frameCount: number;
  analysisOptions: Pick<AnalysisSettings, "confidenceThreshold" | "persistenceFrames">;
  annotatedVideoUrl?: string;
  movementCsvUrl?: string;
  frameTimes?: number[];
  motionEstimates?: import("./motion").MotionEstimate[];
  fps?: number;
  auditCsvUrl?: string;
  trajectoryImageUrl?: string;
  tracks: TrackResult[];
  reidLinks?: Record<string, number>;
  assessment?: AssessmentResult;
  events: AnalysisEvent[];
};

export type AnalysisSettings = {
  confidenceThreshold: number;
  persistenceFrames: number;
  autoExportCsv: boolean;
};

export type AnalysisStage = "uploading" | "processing" | "loading";

export type AnalysisRequest = {
  video: File;
  settings: AnalysisSettings;
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
  onStage?: (stage: AnalysisStage) => void;
  previousUpload?: UploadResponse;
};

type UploadResponse = {
  message?: string;
  filename?: string;
  saved_as?: string;
  size_bytes?: number;
};

export class AnalysisBusyError extends Error {
  constructor(public readonly upload: UploadResponse) {
    super("Another video is being analyzed. Try again shortly.");
  }
}

type BackendTrack = {
  raw_id?: string | number;
  track_id?: string | number;
  detections?: number;
  mean_confidence?: number;
  average_displacement_pixels?: number;
  assessment?: string;
};

type ProcessResponse = {
  status?: string;
  analysis_options?: { confidence_threshold: number; persistence_frames: number };
  frames_processed?: number;
  detections?: number;
  tracks?: BackendTrack[];
  reid_links?: Record<string, number>;
  annotated_video?: string;
  movement_csv?: string;
  audit_csv?: string;
  fps?: number;
  trajectory_plot?: string | null;
  note?: string;
};

const apiBaseUrl = (
  import.meta.env.VITE_ANALYSIS_API_URL as string | undefined
)?.replace(/\/+$/, "");

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = body?.detail;
    if (typeof detail === "string") throw new Error(detail);
    if (response.status === 422) throw new Error("Check the selected video and analysis settings.");
    throw new Error(`API request failed (${response.status}).`);
  }

  return response.json() as Promise<T>;
}

function makeFileUrl(path: string | undefined | null): string | undefined {
  if (!path) return undefined;

  // Convert the backend's Windows output path into a browser URL.
  const normalizedPath = path.replace(/\\/g, "/");
  const outputMarker = "/outputs/";

  const markerIndex = normalizedPath.toLowerCase().lastIndexOf(outputMarker);

  if (markerIndex === -1) {
    if (/^https?:\/\//i.test(path)) return path;
    return undefined;
  }

  const relativePath = normalizedPath.slice(
    markerIndex + outputMarker.length
  );

  const parts = relativePath.split("/").filter(Boolean);

  if (parts.length < 2) return undefined;

  return `${apiBaseUrl}/outputs/${parts
    .map((part) => encodeURIComponent(part))
    .join("/")}`;
}

export const analysisBackend = {
  isConfigured: Boolean(apiBaseUrl),
  label: apiBaseUrl
    ? "Python backend configured"
    : "On-device analysis",

  async submit({
    video,
    settings,
    signal,
    onStage,
    onProgress,
    previousUpload,
  }: AnalysisRequest): Promise<AnalysisResult> {
    if (!apiBaseUrl) {
      const {webAnalysis} = await import("./webAnalysis");
      return webAnalysis({video, settings, signal, onStage, onProgress});
    }

    let uploaded = previousUpload;
    if (!uploaded) {
      onStage?.("uploading");
      const form = new FormData();
      form.append("file", video);
      const uploadResponse = await fetch(`${apiBaseUrl}/upload`, {
        method: "POST",
        body: form,
        signal,
      });
      uploaded = await readJson<UploadResponse>(uploadResponse);
    }

    if (typeof uploaded.saved_as !== "string" || !/^[^/\\]+\.(mp4|mov|avi|mkv|webm)$/i.test(uploaded.saved_as)) {
      throw new Error(
        "The upload endpoint did not return saved_as. Check the /upload response in Swagger."
      );
    }

    // Step 2: Process the uploaded video.
    const filename = uploaded.saved_as;

    onStage?.("processing");
    const processResponse = await fetch(
      `${apiBaseUrl}/process/${encodeURIComponent(filename)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confidence_threshold: settings.confidenceThreshold,
          persistence_frames: settings.persistenceFrames,
        }),
        signal,
      }
    );

    if (processResponse.status === 503) throw new AnalysisBusyError(uploaded);
    const processed = await readJson<ProcessResponse>(processResponse);

    if (processed.status !== "completed") {
      throw new Error(
        `The backend did not complete processing. Status: ${processed.status}`
      );
    }

    const backendTracks = Array.isArray(processed.tracks)
      ? processed.tracks
      : [];

    const movementCsvUrl = makeFileUrl(processed.movement_csv);

    const detectionsByTrack = new Map<string, DetectionPoint[]>();

    if (movementCsvUrl) {
      onStage?.("loading");
      const csvResponse = await fetch(movementCsvUrl, { signal });

      if (!csvResponse.ok) {
        throw new Error("Analysis finished, but the movement CSV could not be loaded.");
      }

      const csvText = await csvResponse.text();
      const lines = csvText.trim().split(/\r?\n/);

      for (const line of lines.slice(1)) {
        if (!line.trim()) continue;

        const columns = line.split(",");
        if (columns.length < 7) continue;

        const [frameText, idText, xText, yText, widthText, heightText, confidenceText] =
          columns;

        const frame = Number(frameText);
        const x = Number(xText);
        const y = Number(yText);
        const width = Number(widthText);
        const height = Number(heightText);
        const confidence = Number(confidenceText);
        const id = idText.trim();

        if (
          !id ||
          ![frame, x, y, confidence].every(Number.isFinite)
        ) {
          continue;
        }

        const point: DetectionPoint = {
          frame,
          x,
          y,
          ...(Number.isFinite(width) ? { width } : {}),
          ...(Number.isFinite(height) ? { height } : {}),
          confidence,
        };

        const existing = detectionsByTrack.get(id) ?? [];
        existing.push(point);
        detectionsByTrack.set(id, existing);
      }
    }

    const tracks: TrackResult[] = [...detectionsByTrack.entries()]
      .map(([id, detections]) => ({
        id,
        detections: detections.sort((a, b) => a.frame - b.frame),
      }));

    // If the CSV is empty, preserve the backend's track summaries.
    // Do not invent frame coordinates.
    if (tracks.length === 0) {
      for (const track of backendTracks) {
        tracks.push({
          id: String(track.track_id ?? "unknown"),
          detections: [],
        });
      }
    }

    const rawIds = new Map(backendTracks.map(t => [String(t.track_id), t.raw_id]));
    for (const t of tracks) {
      const raw = rawIds.get(t.id);
      if (raw != null) t.rawId = String(raw);
    }
    const timestamp = new Date().toISOString();
    const primaryTrack = backendTracks.find(track => String(track.track_id) === tracks[0]?.id);
    const analysisOptions = {
      confidenceThreshold: processed.analysis_options?.confidence_threshold ?? settings.confidenceThreshold,
      persistenceFrames: processed.analysis_options?.persistence_frames ?? settings.persistenceFrames,
    };

    const events: AnalysisEvent[] = backendTracks.map((track, index) => ({
      id: `${filename}-track-${track.track_id ?? index}`,
      timestamp,
      videoTime: "—",
      video: uploaded.filename ?? video.name,
      segmentId: String(track.track_id ?? index + 1),
      trackId: `Track ${processed.reid_links?.[String(track.track_id)] ?? track.track_id ?? index + 1}`,
      confidence:
        typeof track.mean_confidence === "number"
          ? track.mean_confidence
          : 0,
      frames:
        typeof track.detections === "number" ? track.detections : 0,
      status: track.assessment ?? "Assessment unavailable",
      verification: "Unreviewed",
      source: "analysis",
      evidence:
        typeof track.average_displacement_pixels === "number"
          ? `Average recorded displacement: ${track.average_displacement_pixels.toFixed(
              2
            )} pixels. This is image-space movement, not real-world speed.`
          : "Track summary returned by the Python backend.",
    }));

    return {
      id: filename,
      videoName: uploaded.filename ?? video.name,
      processedAt: timestamp,
      frameCount:
        typeof processed.frames_processed === "number"
          ? processed.frames_processed
          : 0,
      annotatedVideoUrl: makeFileUrl(processed.annotated_video),
      movementCsvUrl,
      fps: processed.fps,
      auditCsvUrl: makeFileUrl(processed.audit_csv),
      trajectoryImageUrl: makeFileUrl(processed.trajectory_plot),
      tracks,
      reidLinks: processed.reid_links,
      analysisOptions,
      assessment: primaryTrack?.assessment && typeof primaryTrack.detections === "number"
        ? {
            status: primaryTrack.assessment,
            persistent: primaryTrack.assessment.startsWith("TRACK PERSISTENT"),
            detectedFrames: primaryTrack.detections,
            thresholdFrames: analysisOptions.persistenceFrames,
          }
        : undefined,
      events,
    };
  },
};
