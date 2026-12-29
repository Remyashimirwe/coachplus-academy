"use client";

import { useEffect, useRef, useState } from "react";
import { FiCheckCircle, FiAlertCircle, FiLoader, FiUpload, FiSave, FiVideo } from "react-icons/fi";
import { deriveVideoThumbnailUrl } from "@/app/lib/video-thumbnail";

const DELIVERY_MODES = ["Online", "Home coaching", "Physical class"] as const;
const LANGUAGE_LEVELS = ["Native", "Fluent", "Conversational", "Beginner"] as const;

interface TeachingProfile {
  headline: string;
  bio: string;
  qualifications: string;
  subjects: string[];
  specialties: string[];
  languages: Array<{ name: string; level: string }>;
  experienceYears: number;
  experienceLabel: string;
  pricePerLesson: number;
  lessonDurationMinutes: number;
  deliveryModes: string[];
  introVideoUrl: string;
  introVideoThumbnail?: string;
  introVideoDuration: string;
}

type Status = { success: boolean; text: string } | null;

function parseList(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(",")) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

function formatLanguages(languages: Array<{ name: string; level: string }>): string {
  return languages.map((language) => `${language.name}:${language.level}`).join(", ");
}

function parseLanguages(raw: string): Array<{ name: string; level: string }> {
  const seen = new Set<string>();
  const result: Array<{ name: string; level: string }> = [];
  for (const part of raw.split(",")) {
    const [rawName, rawLevel] = part.split(":");
    const name = (rawName ?? "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const levelCandidate = (rawLevel ?? "").trim();
    const level = (LANGUAGE_LEVELS as readonly string[]).includes(levelCandidate)
      ? levelCandidate
      : "Fluent";
    result.push({ name, level });
  }
  return result;
}

export default function TeacherTeachingProfileSettings() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadingThumbnail, setUploadingThumbnail] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [videoStatus, setVideoStatus] = useState<Status>(null);
  const [thumbnailStatus, setThumbnailStatus] = useState<Status>(null);

  const [headline, setHeadline] = useState("");
  const [bio, setBio] = useState("");
  const [qualifications, setQualifications] = useState("");
  const [subjects, setSubjects] = useState("");
  const [specialties, setSpecialties] = useState("");
  const [languages, setLanguages] = useState("");
  const [experienceYears, setExperienceYears] = useState("0");
  const [experienceLabel, setExperienceLabel] = useState("");
  const [pricePerLesson, setPricePerLesson] = useState("0");
  const [lessonDurationMinutes, setLessonDurationMinutes] = useState("50");
  const [deliveryModes, setDeliveryModes] = useState<string[]>(["Online"]);
  const [introVideoUrl, setIntroVideoUrl] = useState("");
  const [introVideoThumbnail, setIntroVideoThumbnail] = useState("");
  const [introVideoDuration, setIntroVideoDuration] = useState("1:24");
  const videoInputRef = useRef<HTMLInputElement>(null);
  const thumbnailInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/teacher/profile");
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || "Could not load your teaching profile.");
        if (cancelled) return;
        const profile = data as TeachingProfile;
        setHeadline(profile.headline || "");
        setBio(profile.bio || "");
        setQualifications(profile.qualifications || "");
        setSubjects((profile.subjects || []).join(", "));
        setSpecialties((profile.specialties || []).join(", "));
        setLanguages(formatLanguages(profile.languages || []));
        setExperienceYears(String(profile.experienceYears ?? 0));
        setExperienceLabel(profile.experienceLabel || "");
        setPricePerLesson(String(profile.pricePerLesson ?? 0));
        setLessonDurationMinutes(String(profile.lessonDurationMinutes ?? 50));
        setDeliveryModes(
          profile.deliveryModes?.length ? profile.deliveryModes : ["Online"],
        );
        setIntroVideoUrl(profile.introVideoUrl || "");
        setIntroVideoThumbnail(profile.introVideoThumbnail || "");
        setIntroVideoDuration(profile.introVideoDuration || "1:24");
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "Could not load your teaching profile.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function toggleMode(mode: string) {
    setDeliveryModes((current) =>
      current.includes(mode)
        ? current.filter((item) => item !== mode)
        : [...current, mode],
    );
  }

  async function handleVideoFile(file: File) {
    if (uploadingVideo) return;
    setVideoStatus(null);
    if (!file.type.startsWith("video/") && !/\.(mp4|mov|m4v|webm)$/i.test(file.name)) {
      setVideoStatus({ success: false, text: "Choose an MP4, MOV or WebM video file." });
      return;
    }
    if (file.size > 60 * 1024 * 1024) {
      setVideoStatus({ success: false, text: "The video must be 60 MB or smaller." });
      return;
    }
    setUploadingVideo(true);
    try {
      const signatureRes = await fetch("/api/teacher/profile/video-upload", {
        method: "POST",
      });
      const signature = await signatureRes.json();
      if (!signatureRes.ok) {
        throw new Error(signature.message || "Video uploads are not available right now.");
      }
      const form = new FormData();
      form.append("api_key", String(signature.apiKey));
      form.append("timestamp", String(signature.timestamp));
      form.append("folder", String(signature.folder));
      form.append("signature", String(signature.signature));
      form.append("file", file);
      const uploadRes = await fetch(String(signature.uploadUrl), {
        method: "POST",
        body: form,
      });
      const uploaded = await uploadRes.json();
      const url = String(uploaded.secure_url || uploaded.url || "");
      if (!uploadRes.ok || !/^https?:\/\//i.test(url)) {
        throw new Error(
          uploaded?.error?.message || "Could not upload the video. Please try again.",
        );
      }
      setIntroVideoUrl(url);
      setVideoStatus({ success: true, text: "Video uploaded. Save changes to publish it on your profile." });
    } catch (error) {
      setVideoStatus({
        success: false,
        text: error instanceof Error ? error.message : "Could not upload the video. Please try again.",
      });
    } finally {
      setUploadingVideo(false);
      if (videoInputRef.current) videoInputRef.current.value = "";
    }
  }

  async function handleThumbnailFile(file: File) {
    if (uploadingThumbnail) return;
    setThumbnailStatus(null);
    if (!file.type.startsWith("image/")) {
      setThumbnailStatus({ success: false, text: "Choose an image file (JPG, PNG or WebP)." });
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setThumbnailStatus({ success: false, text: "The thumbnail must be 4 MB or smaller." });
      return;
    }
    setUploadingThumbnail(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("folder", "teacher-video-thumbnails");
      const res = await fetch("/api/uploads", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        throw new Error(data.error || data.message || "Could not upload the thumbnail.");
      }
      setIntroVideoThumbnail(String(data.url));
      setThumbnailStatus({
        success: true,
        text: "Thumbnail uploaded. Save changes to publish it on your profile.",
      });
    } catch (error) {
      setThumbnailStatus({
        success: false,
        text: error instanceof Error ? error.message : "Could not upload the thumbnail.",
      });
    } finally {
      setUploadingThumbnail(false);
      if (thumbnailInputRef.current) thumbnailInputRef.current.value = "";
    }
  }

  async function handleSave() {
    if (saving || uploadingVideo || uploadingThumbnail) return;
    setStatus(null);

    const subjectList = parseList(subjects);
    const years = Number.parseInt(experienceYears, 10);
    const price = Number.parseInt(pricePerLesson, 10);
    const duration = Number.parseInt(lessonDurationMinutes, 10);

    if (headline.trim().length < 2) {
      setStatus({ success: false, text: "Enter a headline (at least 2 characters)." });
      return;
    }
    if (subjectList.length === 0) {
      setStatus({ success: false, text: "Add at least one subject." });
      return;
    }
    if (!Number.isFinite(years) || years < 0 || years > 60) {
      setStatus({ success: false, text: "Enter years of experience between 0 and 60." });
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setStatus({ success: false, text: "Enter a valid lesson price." });
      return;
    }
    if (!Number.isFinite(duration) || duration < 15 || duration > 480) {
      setStatus({ success: false, text: "Lesson duration must be between 15 and 480 minutes." });
      return;
    }
    if (deliveryModes.length === 0) {
      setStatus({ success: false, text: "Choose at least one delivery method." });
      return;
    }
    const trimmedVideo = introVideoUrl.trim();
    if (trimmedVideo && !/^https?:\/\//i.test(trimmedVideo)) {
      setStatus({ success: false, text: "Enter a valid http(s) video link." });
      return;
    }
    const trimmedThumbnail = introVideoThumbnail.trim();
    if (trimmedThumbnail && !/^https?:\/\//i.test(trimmedThumbnail)) {
      setStatus({ success: false, text: "Upload a valid thumbnail image." });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/teacher/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          headline: headline.trim(),
          bio: bio.trim(),
          qualifications: qualifications.trim(),
          subjects: subjectList,
          specialties: parseList(specialties),
          languages: parseLanguages(languages),
          experienceYears: years,
          experienceLabel: experienceLabel.trim(),
          pricePerLesson: price,
          lessonDurationMinutes: duration,
          deliveryModes,
          introVideoUrl: trimmedVideo,
          introVideoThumbnail: trimmedThumbnail,
          introVideoDuration: introVideoDuration.trim() || "1:24",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const firstError =
          data.errors?.fieldErrors &&
          Object.values(data.errors.fieldErrors).flat().find(Boolean);
        throw new Error(
          typeof firstError === "string" ? firstError : data.message || "Could not save your teaching profile.",
        );
      }
      setStatus({ success: true, text: "Teaching profile updated. Students will see the changes on your public profile." });
    } catch (error) {
      setStatus({
        success: false,
        text: error instanceof Error ? error.message : "Could not save your teaching profile.",
      });
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 outline-none transition focus:border-[#E91E63] focus:ring-2 focus:ring-[#E91E63]/15 disabled:opacity-60";

  return (
    <div className="rounded-2xl bg-white border border-slate-100 shadow-sm overflow-hidden">
      <div className="p-5 border-b border-slate-100">
        <h2 className="font-bold text-slate-800">Teaching profile</h2>
        <p className="text-slate-500 text-sm mt-1">
          This is what students see on your public tutor profile: your bio, subjects,
          pricing and intro video.
        </p>
      </div>

      {loading ? (
        <div className="p-10 flex justify-center">
          <FiLoader className="size-6 animate-spin text-slate-400" />
        </div>
      ) : loadError ? (
        <div className="p-5 text-sm text-rose-600 flex items-center gap-2">
          <FiAlertCircle className="size-4 shrink-0" />
          {loadError}
        </div>
      ) : (
        <div className="p-5 space-y-4">
          {status && (
            <div
              className={`flex items-start gap-2 rounded-xl px-4 py-3 text-sm ${
                status.success
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-rose-50 text-rose-700"
              }`}
            >
              {status.success ? (
                <FiCheckCircle className="size-4 mt-0.5 shrink-0" />
              ) : (
                <FiAlertCircle className="size-4 mt-0.5 shrink-0" />
              )}
              <span>{status.text}</span>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-xs font-bold text-slate-600">Headline</span>
              <input
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                disabled={saving}
                placeholder="e.g. Patient Mathematics & English tutor"
                className={inputClass}
              />
            </label>

            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-xs font-bold text-slate-600">Bio (shown to students)</span>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                disabled={saving}
                rows={4}
                maxLength={3000}
                placeholder="Describe how you help students succeed"
                className={inputClass}
              />
            </label>

            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-xs font-bold text-slate-600">Qualifications</span>
              <textarea
                value={qualifications}
                onChange={(e) => setQualifications(e.target.value)}
                disabled={saving}
                rows={2}
                maxLength={2000}
                placeholder="Degrees, certifications and training"
                className={inputClass}
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-bold text-slate-600">Subjects (comma separated)</span>
              <input
                value={subjects}
                onChange={(e) => setSubjects(e.target.value)}
                disabled={saving}
                placeholder="Mathematics, English, Sciences"
                className={inputClass}
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-bold text-slate-600">Specialties (comma separated)</span>
              <input
                value={specialties}
                onChange={(e) => setSpecialties(e.target.value)}
                disabled={saving}
                placeholder="Algebra, Essay Writing, Exam Preparation"
                className={inputClass}
              />
            </label>

            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-xs font-bold text-slate-600">
                Languages (name:level, e.g. English:Native, French:Fluent)
              </span>
              <input
                value={languages}
                onChange={(e) => setLanguages(e.target.value)}
                disabled={saving}
                placeholder="English:Fluent, French:Conversational"
                className={inputClass}
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-bold text-slate-600">Years of experience</span>
              <input
                type="number"
                min={0}
                max={60}
                value={experienceYears}
                onChange={(e) => setExperienceYears(e.target.value)}
                disabled={saving}
                className={inputClass}
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-bold text-slate-600">Experience summary</span>
              <input
                value={experienceLabel}
                onChange={(e) => setExperienceLabel(e.target.value)}
                disabled={saving}
                placeholder="Optional label"
                className={inputClass}
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-bold text-slate-600">Price per lesson (RWF)</span>
              <input
                type="number"
                min={0}
                value={pricePerLesson}
                onChange={(e) => setPricePerLesson(e.target.value)}
                disabled={saving}
                className={inputClass}
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-bold text-slate-600">Lesson duration (minutes)</span>
              <input
                type="number"
                min={15}
                max={480}
                value={lessonDurationMinutes}
                onChange={(e) => setLessonDurationMinutes(e.target.value)}
                disabled={saving}
                className={inputClass}
              />
            </label>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-bold text-slate-600">Delivery methods</span>
            <div className="flex flex-wrap gap-2">
              {DELIVERY_MODES.map((mode) => {
                const selected = deliveryModes.includes(mode);
                return (
                  <button
                    key={mode}
                    type="button"
                    disabled={saving}
                    onClick={() => toggleMode(mode)}
                    className={`rounded-full border px-4 py-2 text-xs font-semibold transition ${
                      selected
                        ? "border-[#E91E63] bg-[#E91E63]/10 text-[#E91E63]"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-700 flex items-center gap-2">
                  <FiVideo className="size-4 text-[#E91E63]" />
                  Introduction video
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Upload a short MP4 or MOV (up to 60 MB) or paste a video link. Students
                  can play it from your public profile.
                </p>
              </div>
              {introVideoUrl && (
                <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-[9.9px] font-semibold text-emerald-700">
                  Ready
                </span>
              )}
            </div>
            {videoStatus && (
              <div
                className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${
                  videoStatus.success
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-rose-50 text-rose-700"
                }`}
              >
                {videoStatus.success ? (
                  <FiCheckCircle className="size-4 shrink-0" />
                ) : (
                  <FiAlertCircle className="size-4 shrink-0" />
                )}
                <span>{videoStatus.text}</span>
              </div>
            )}
            <div className="grid sm:grid-cols-[1fr_auto] gap-2">
              <input
                value={introVideoUrl}
                onChange={(e) => setIntroVideoUrl(e.target.value)}
                disabled={saving || uploadingVideo}
                placeholder="https://..."
                className={inputClass}
              />
              <div className="flex gap-2">
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleVideoFile(file);
                  }}
                />
                <button
                  type="button"
                  disabled={saving || uploadingVideo}
                  onClick={() => videoInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                >
                  {uploadingVideo ? (
                    <FiLoader className="size-4 animate-spin" />
                  ) : (
                    <FiUpload className="size-4" />
                  )}
                  {uploadingVideo ? "Uploading..." : "Upload video"}
                </button>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative h-[86px] w-[150px] shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                  {introVideoThumbnail || deriveVideoThumbnailUrl(introVideoUrl) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={introVideoThumbnail || deriveVideoThumbnailUrl(introVideoUrl) || ""}
                      alt="Video thumbnail preview"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="grid h-full w-full place-items-center text-[10px] font-medium text-slate-400">
                      No thumbnail yet
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-700">Video thumbnail</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                    Upload a 16:9 image (JPG, PNG or WebP, max 4 MB). If you don’t upload one, a
                    frame from your video is used automatically as the thumbnail.
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <input
                      ref={thumbnailInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleThumbnailFile(file);
                      }}
                    />
                    <button
                      type="button"
                      disabled={saving || uploadingThumbnail || uploadingVideo}
                      onClick={() => thumbnailInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                    >
                      {uploadingThumbnail ? (
                        <FiLoader className="size-3.5 animate-spin" />
                      ) : (
                        <FiUpload className="size-3.5" />
                      )}
                      {uploadingThumbnail ? "Uploading..." : introVideoThumbnail ? "Replace thumbnail" : "Upload thumbnail"}
                    </button>
                    {introVideoThumbnail && (
                      <button
                        type="button"
                        disabled={saving || uploadingThumbnail || uploadingVideo}
                        onClick={() => {
                          setIntroVideoThumbnail("");
                          setThumbnailStatus(null);
                        }}
                        className="text-xs font-semibold text-rose-600 hover:underline disabled:opacity-60"
                      >
                        Remove thumbnail
                      </button>
                    )}
                  </div>
                </div>
              </div>
              {thumbnailStatus && (
                <div
                  className={`mt-2 flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${
                    thumbnailStatus.success
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-50 text-rose-700"
                  }`}
                >
                  {thumbnailStatus.success ? (
                    <FiCheckCircle className="size-4 shrink-0" />
                  ) : (
                    <FiAlertCircle className="size-4 shrink-0" />
                  )}
                  <span>{thumbnailStatus.text}</span>
                </div>
              )}
            </div>

            <div className="grid sm:grid-cols-[200px_1fr] gap-3 items-center">
              <label className="space-y-1.5">
                <span className="text-xs font-bold text-slate-600">Video length</span>
                <input
                  value={introVideoDuration}
                  onChange={(e) => setIntroVideoDuration(e.target.value)}
                  disabled={saving || uploadingVideo}
                  placeholder="e.g. 1:24"
                  className={inputClass}
                />
              </label>
              {introVideoUrl && (
                <button
                  type="button"
                  disabled={saving || uploadingVideo}
                  onClick={() => {
                    setIntroVideoUrl("");
                    setVideoStatus(null);
                  }}
                  className="justify-self-start text-xs font-semibold text-rose-600 hover:underline disabled:opacity-60"
                >
                  Remove intro video
                </button>
              )}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || uploadingVideo || uploadingThumbnail}
              className="inline-flex items-center gap-2 rounded-xl bg-[#E91E63] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#d1185a] disabled:opacity-60"
            >
              {saving ? (
                <FiLoader className="size-4 animate-spin" />
              ) : (
                <FiSave className="size-4" />
              )}
              {saving ? "Saving..." : "Save teaching profile"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
